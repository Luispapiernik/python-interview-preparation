# Day 7b — The SQL You Write Live

> **Why this file exists:** payment and banking teams often run a SQL round — a shared editor, a small schema, "write me the query". ORM users get rusty here, and the mistakes are always the same handful: a join that silently multiplies rows, a `LEFT JOIN` that quietly became an inner join, a window function filtered in `WHERE`. This session gives you the mental model and ten problems that cover nearly every SQL interview question, all on a payments schema.

---

## 0. The schema used everywhere below

### 0.1 The tables

```sql
CREATE TABLE merchants (
  id          bigint PRIMARY KEY,
  name        text NOT NULL,
  country     char(2) NOT NULL
);

CREATE TABLE payments (
  id           bigint PRIMARY KEY,
  merchant_id  bigint NOT NULL REFERENCES merchants(id),
  card_hash    text NOT NULL,                 -- a token, never the card number
  amount_minor bigint NOT NULL,               -- CHF 42.50 → 4250
  status       text NOT NULL,                 -- 'captured' | 'declined' | …
  created_at   timestamptz NOT NULL
);

CREATE TABLE refunds (
  id           bigint PRIMARY KEY,
  payment_id   bigint NOT NULL REFERENCES payments(id),
  amount_minor bigint NOT NULL,
  created_at   timestamptz NOT NULL
);

CREATE TABLE attempts (                       -- used in §5: a chain of retries
  id           bigint PRIMARY KEY,
  retried_from bigint REFERENCES attempts(id),
  outcome      text NOT NULL
);
```

Three words from the payment world. **Captured** means that the money was taken. **Declined** means that the bank said no, so no money moved. A **refund** gives back all or part of a captured payment.

A payment can have **zero, one or several** refunds. Keep that in mind — it's the source of the most common wrong answer (§2).

### 0.2 The sample data

The set is small enough to check every answer by hand. That is the point: with 16 rows you can *see* why a query is wrong.

```sql
INSERT INTO merchants VALUES
  (1, 'Alpine Coffee', 'CH'), (2, 'Bern Books', 'CH'), (3, 'Lyon Velo', 'FR'), (4, 'Zug Tea', 'CH');

INSERT INTO payments VALUES
  ( 1, 1, 'card_a',  4250, 'captured', '2026-10-05 09:00:00+00'),
  ( 2, 1, 'card_b',  1200, 'captured', '2026-11-02 08:15:00+00'),
  ( 3, 1, 'card_c',  1200, 'captured', '2026-11-02 08:15:00+00'),
  ( 4, 1, 'card_a',  9900, 'captured', '2026-11-03 10:00:00+00'),
  ( 5, 1, 'card_d',   500, 'declined', '2026-11-03 11:00:00+00'),
  ( 6, 1, 'card_d',   500, 'declined', '2026-11-04 11:00:00+00'),
  ( 7, 1, 'card_d',   500, 'declined', '2026-11-05 11:05:00+00'),
  ( 8, 1, 'card_e',  1200, 'captured', '2026-11-05 23:30:00+00'),
  ( 9, 2, 'card_a',  3000, 'captured', '2026-10-20 14:00:00+00'),
  (10, 2, 'card_f',  3000, 'captured', '2026-11-02 12:00:00+00'),
  (11, 2, 'card_f',  3000, 'captured', '2026-11-02 12:00:40+00'),
  (12, 2, 'card_g',   800, 'declined', '2026-11-03 09:00:00+00'),
  (13, 2, 'card_b',  2500, 'captured', '2026-11-04 16:00:00+00'),
  (14, 2, 'card_g',   800, 'declined', '2026-11-05 09:00:00+00'),
  (15, 3, 'card_h', 15000, 'captured', '2026-10-10 10:00:00+00'),
  (16, 3, 'card_h',   700, 'declined', '2026-11-04 10:00:00+00');

INSERT INTO refunds VALUES
  (1, 4, 2000, '2026-11-10 09:00:00+00'),
  (2, 4, 1000, '2026-11-12 09:00:00+00'),
  (3, 9, 3000, '2026-10-25 09:00:00+00');

INSERT INTO attempts VALUES
  (1000, NULL, 'timeout'), (1001, 1000, 'declined'), (1002, 1001, 'captured'), (2000, NULL, 'captured');
```

The data contains the difficult cases on purpose:

- Merchant 4 has no payments at all.
- Payment 4 has **two** refunds.
- Payments 2 and 3 have the same time and the same amount.
- Payments 10 and 11 are the same card and amount, 40 seconds apart.
- Payment 8 happened at 23:30 UTC, which is already the next day in Zurich.

### 0.3 Run it yourself

You need Docker. Three steps:

1. Start PostgreSQL: `docker run --name sql-day -e POSTGRES_PASSWORD=lab -d postgres:18`
2. Wait about five seconds, then open the SQL shell inside the container: `docker exec -it sql-day psql -U postgres`. The prompt becomes `postgres=#`.
3. Run `SET timezone TO 'UTC';`, then paste §0.1 and §0.2. Check with `SELECT count(*) FROM payments;` → `16`.

If step 2 says that the server is not accepting connections, wait and repeat. Leave with `\q`. Remove everything with `docker rm -f sql-day`.

How to read the result tables below: an empty cell is `NULL`, as `psql` shows it. `psql` also prints the offset `+00` after each time, which is left out here to keep the tables narrow. "Today" is assumed to be **1 December 2026**. Where a real query would say `now()`, the text uses a fixed date, so that your results match.

---

## 1. The order a query is evaluated in

### 1.1 The nine logical steps

You write `SELECT … FROM … WHERE …`, but the database evaluates it in a different, *logical* order. Knowing it explains half the error messages you'll ever see.

```text
1. FROM / JOIN      build the combined rows
2. WHERE            filter individual rows
3. GROUP BY         collapse rows into groups
4. HAVING           filter groups
5. window functions compute over the remaining rows (OVER …)
6. SELECT           compute the output columns, assign aliases
7. DISTINCT         remove duplicate output rows
8. ORDER BY         sort (can use SELECT aliases)
9. LIMIT / OFFSET   cut
```

"Logical" means: the result must be *as if* these steps ran in this order. The planner may choose a faster physical way, such as using an index so that rejected rows are never read, but it may not change the result.

### 1.2 One query, traced through the steps

*Which merchant had the most declines since 1 November, among merchants with at least two?*

```sql
SELECT merchant_id, count(*) AS declines
FROM payments
WHERE status = 'declined' AND created_at >= '2026-11-01'
GROUP BY merchant_id
HAVING count(*) >= 2
ORDER BY declines DESC
LIMIT 1;
```

| Step | What is left |
|---|---|
| 1. `FROM` | 16 rows |
| 2. `WHERE` | 6 rows: payments 5, 6, 7 (merchant 1), 12, 14 (merchant 2), 16 (merchant 3) |
| 3. `GROUP BY` | 3 groups, with 3, 2 and 1 rows |
| 4. `HAVING` | 2 groups: merchants 1 and 2 |
| 6. `SELECT` | 2 rows; the count gets the name `declines` |
| 8. `ORDER BY` | 3 first, then 2 |
| 9. `LIMIT` | 1 row |

```text
merchant_id | declines
------------+---------
1           | 3
```

### 1.3 What the order forbids

- **You can't use a `SELECT` alias in `WHERE`.** `SELECT amount_minor / 100.0 AS total … WHERE total > 100` fails with `column "total" does not exist`: the alias is created at step 6 and `WHERE` runs at step 2. Repeat the expression, or wrap the query. (`ORDER BY total` works — step 8.)
- **You can't filter on an aggregate in `WHERE`.** An **aggregate** is a function that turns many rows into one value, such as `count` or `sum`. PostgreSQL answers `aggregate functions are not allowed in WHERE`, because groups don't exist before step 3. That's what `HAVING` is for (step 4).
- **You can't filter on a window function in `WHERE` or `HAVING`**, because window functions run at step 5. Wrap the query in a CTE or subquery and filter outside (§4). Some other databases, such as Snowflake and BigQuery, have a `QUALIFY` clause for this; PostgreSQL does not.
- **`WHERE` runs before the window**, so `WHERE status = 'captured'` changes what `ROW_NUMBER()` counts. Usually that's what you want — make sure it is.
- **After `GROUP BY`, a single row's column no longer exists.** Selecting `status` in the query above fails with `column "payments.status" must appear in the GROUP BY clause or be used in an aggregate function`. A group has many statuses; which one should be shown?

`WHERE` or `HAVING`? If a condition is about a single row, put it in `WHERE`. It is applied before grouping, so there is less to group.

---

## 2. Joins, precisely — and the two traps

### 2.1 What a join does

A **join** combines each row of the left table with every row of the right table for which the `ON` condition is true. There is no rule that a row is used only once. If three right rows match, the left row appears three times. Both traps below come from forgetting this.

| Join | Keeps |
|---|---|
| `INNER JOIN` (or only `JOIN`) | only rows with a match on both sides |
| `LEFT JOIN` | every left row; right columns `NULL` where there's no match |
| `RIGHT JOIN` | the mirror image; most people write a `LEFT JOIN` with the tables exchanged |
| `FULL JOIN` | every row from both sides |
| `CROSS JOIN` | every combination (rarely intended — except with `generate_series` or `LATERAL`) |

With our data: `merchants INNER JOIN payments` gives 16 rows, because each payment has exactly one merchant. `LEFT JOIN` gives 17: the same 16, plus one row for Zug Tea with `NULL` in all payment columns. `CROSS JOIN` gives 4 × 16 = 64.

`FULL JOIN` is the tool for reconciliation: comparing our list with the bank's list. Rows that exist on one side only have `NULL` on the other, so `WHERE ours.id IS NULL OR bank.id IS NULL` shows exactly the differences.

### 2.2 Trap 1 — the `LEFT JOIN` that became an `INNER JOIN`

*Question: all merchants and their captured payments, including merchants without any.*

```sql
-- WRONG: merchants with no captured payments disappear
SELECT m.name, p.id
FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id
WHERE p.status = 'captured';          -- NULL = 'captured' is not true → row filtered out

-- RIGHT: conditions on the right-hand table go in the ON clause
SELECT m.name, p.id
FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured';
```

The wrong query returns 10 rows and no Zug Tea. The right one returns 11; this is its last part:

```text
name          | id
--------------+---
…
Lyon Velo     | 15
Zug Tea       |
```

Follow Zug Tea through the steps of §1. The `LEFT JOIN` (step 1) creates the row `Zug Tea, NULL`. In the wrong query, `WHERE` (step 2) then asks whether `NULL = 'captured'`. A comparison with `NULL` is neither true nor false but *unknown*, and `WHERE` keeps only rows that are true. The row that the `LEFT JOIN` saved is thrown away.

In the right query, the condition is part of deciding what *matches*. No payment matches, so the left row is kept with `NULL`.

**The rule:** in a `LEFT JOIN`, conditions about the right table go into `ON`; conditions about the left table go into `WHERE`. The one exception is `WHERE right.id IS NULL`, which is the anti-join (§2.4).

**Counting has the same trap.** With the right join, count a column of the right table:

```sql
SELECT m.name, count(*) AS count_star, count(p.id) AS count_id
FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured'
GROUP BY m.id, m.name
ORDER BY m.id;
```

```text
name          | count_star | count_id
--------------+------------+---------
Alpine Coffee | 5          | 5
Bern Books    | 4          | 4
Lyon Velo     | 1          | 1
Zug Tea       | 1          | 0
```

`count(*)` counts rows, and Zug Tea has one row (full of `NULL`). `count(p.id)` counts only values that are not `NULL`.

### 2.3 Trap 2 — fan-out: joining before aggregating multiplies rows

*Question: captured volume and refunded volume per merchant.*

```sql
-- WRONG
SELECT p.merchant_id, sum(p.amount_minor) AS volume, sum(r.amount_minor) AS refunded
FROM payments p LEFT JOIN refunds r ON r.payment_id = p.id
WHERE p.status = 'captured'
GROUP BY p.merchant_id
ORDER BY p.merchant_id;
```

```text
merchant_id | volume | refunded
------------+--------+---------
1           | 27650  | 3000
2           | 11500  | 3000
3           | 15000  |
```

Merchant 1 really captured 4250 + 1200 + 1200 + 9900 + 1200 = **17750**. The query says 27650. Look at the rows before the grouping:

```text
payment_id | amount_minor | refund_id | refund
-----------+--------------+-----------+-------
1          | 4250         |           |
2          | 1200         |           |
3          | 1200         |           |
4          | 9900         | 1         | 2000
4          | 9900         | 2         | 1000
8          | 1200         |           |
```

Payment 4 has two refunds, so it appears twice, and its 9900 is added twice: 17750 + 9900 = 27650. This multiplication is called **fan-out**. Merchant 2 also has a refund, but only one, so its number is right by luck. That is why this bug survives tests.

The fix is about **grain**. The grain of a result is what one row stands for. `payments` has one row per payment, `refunds` one row per refund. Bring both to the same grain, one row per payment, and then join:

```sql
-- RIGHT: aggregate each side to the join grain first, then join
WITH refunded AS (
  SELECT payment_id, sum(amount_minor) AS refunded_minor
  FROM refunds
  GROUP BY payment_id                             -- now one row per payment
)
SELECT p.merchant_id,
       sum(p.amount_minor)                      AS volume,
       coalesce(sum(r.refunded_minor), 0)       AS refunded
FROM payments p LEFT JOIN refunded r ON r.payment_id = p.id
WHERE p.status = 'captured'
GROUP BY p.merchant_id
ORDER BY p.merchant_id;
```

```text
merchant_id | volume | refunded
------------+--------+---------
1           | 17750  | 3000
2           | 11500  | 3000
3           | 15000  | 0
```

`WITH refunded AS (…)` gives a name to an intermediate result, so that it can be used like a table (§5). `coalesce(a, b)` returns the first argument that is not `NULL`: here it turns "no refunds" into 0.

⚠️ `sum(DISTINCT p.amount_minor)` is a tempting wrong fix. It removes equal *amounts*, not repeated *payments*. Merchant 1 has three real payments of 1200, and two of them would vanish.

> 🎯 **Say this while writing it:** "Payments to refunds is one-to-many, so if I join first, a payment with two refunds shows up twice and I'd double-count its amount. I'll pre-aggregate refunds per payment, then join." Interviewers set this trap on purpose.

### 2.4 Semi-join and anti-join: "has one" and "has none"

Sometimes you don't want columns from the other table, only a yes or no.

- **Semi-join**, "merchants with at least one refund": `WHERE EXISTS (SELECT 1 FROM …)`. Each merchant appears at most once, so there is no fan-out.
- **Anti-join**, "merchants with no payment": `WHERE NOT EXISTS (…)`, or `LEFT JOIN … WHERE right.id IS NULL`.

```sql
SELECT m.name
FROM merchants m
WHERE NOT EXISTS (SELECT 1 FROM payments p WHERE p.merchant_id = m.id);
```

```text
name
-------
Zug Tea
```

The inner query mentions `m.id` from the outer one: for each merchant it asks whether a payment exists. The `1` has no meaning; only the existence of a row counts.

**Avoid `NOT IN (subquery)`.** If the subquery returns a single `NULL`, the result is empty. The reason: `4 NOT IN (1, 2, NULL)` means `4 <> 1 AND 4 <> 2 AND 4 <> NULL`, the last part is *unknown*, and so the whole condition is never true. `foundations/05_relational_model_sql.md` §3 explains three-valued logic in full.

### 2.5 Exercise: net revenue

*Net revenue per merchant name: captured volume minus refunds. Include merchants without payments, with 0.*

Expected result: Alpine Coffee 14750, Bern Books 8500, Lyon Velo 15000, Zug Tea 0.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
WITH refunded AS (
  SELECT payment_id, sum(amount_minor) AS refunded_minor
  FROM refunds
  GROUP BY payment_id
)
SELECT m.name,
       coalesce(sum(p.amount_minor), 0) - coalesce(sum(r.refunded_minor), 0) AS net_minor
FROM merchants m
LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured'
LEFT JOIN refunded r ON r.payment_id = p.id
GROUP BY m.id, m.name
ORDER BY m.id;
```

Both traps are present. The status condition is in `ON`, so Zug Tea survives. The refunds are aggregated first, so payment 4 counts once. Each `sum` needs its own `coalesce`: for Lyon Velo the refund sum is `NULL`, and 15000 − `NULL` would be `NULL`. Grouping by `m.id` as well as the name keeps two merchants with the same name apart.

</details>

### 2.6 The section in one minute

A join repeats a row once per match. In a `LEFT JOIN`, put right-table conditions in `ON`. Before you sum over a one-to-many join, aggregate the "many" side. Use `EXISTS` and `NOT EXISTS` for yes/no questions, and avoid `NOT IN` with a subquery (`week1_databases/05_schema_triggers_sp.md` §6 has the table of all join types).

---

## 3. Aggregation

### 3.1 From rows to groups

`GROUP BY merchant_id` puts the rows with the same `merchant_id` in one group and returns **one row per group**. Aggregate functions then turn each group into single values. This query is a small risk report: which merchants have an unusual share of declined payments since 1 November?

```sql
SELECT merchant_id,
       count(*)                                              AS payments,          -- rows
       count(*) FILTER (WHERE status = 'declined')           AS declines,          -- conditional count
       sum(amount_minor) FILTER (WHERE status = 'captured')  AS captured_minor,
       round(100.0 * count(*) FILTER (WHERE status = 'declined') / count(*), 2) AS decline_pct
FROM payments
WHERE created_at >= '2026-11-01'                             -- in production: now() - interval '30 days'
GROUP BY merchant_id
HAVING count(*) >= 2                                         -- only merchants with enough traffic
ORDER BY decline_pct DESC;
```

```text
merchant_id | payments | declines | captured_minor | decline_pct
------------+----------+----------+----------------+------------
1           | 7        | 3        | 13500          | 42.86
2           | 5        | 2        | 8500           | 40.00
```

Step by step, for merchant 1:

1. `WHERE` keeps payments 2 to 8: seven rows.
2. `count(*)` is 7.
3. `FILTER (WHERE …)` gives one aggregate its own condition. Payments 5, 6 and 7 are declined: 3. The other aggregates still see all seven rows. That is how one pass over the table answers several questions.
4. `100.0 * 3 / 7` = 42.857…, and `round(…, 2)` keeps two decimals.
5. `HAVING` removes merchant 3. It has one payment, declined, so its rate is 100%, which says nothing. A real report would use a higher limit, such as 100.

### 3.2 What to know cold

**Three ways to count.** On `payments p LEFT JOIN refunds r ON r.payment_id = p.id`, which has 17 rows because payment 4 appears twice:

| Expression | Counts | Result |
|---|---|---|
| `count(*)` | rows | 17 |
| `count(r.id)` | **non-NULL** values | 3 |
| `count(DISTINCT p.card_hash)` | different non-NULL values | 8 |

**NULL and empty groups.** `sum`, `avg`, `min` and `max` **ignore NULLs**. So `avg` divides by the number of known values, not by the number of rows. The `sum` of no rows is `NULL`, not 0 → wrap it in `coalesce(…, 0)`. (`count` of no rows is 0.)

**Conditional aggregation without `FILTER`.** `FILTER` is standard SQL, but some databases, such as MySQL, don't have it. The portable form is `sum(CASE WHEN status = 'captured' THEN amount_minor ELSE 0 END)`. `CASE` is the if/else of SQL: here each row contributes its amount or 0.

**Integer division truncates.** In PostgreSQL `7 / 2` is `3`, and `3 / 7` is `0`. Multiply by a decimal number first: `100.0 * a / b`.

**Division by zero is an error.** `a / nullif(b, 0)` avoids it: `nullif(b, 0)` returns `NULL` if `b` is 0, and a division by `NULL` gives `NULL`.

**Every non-aggregated column in `SELECT` must be in `GROUP BY`,** or be *functionally dependent* on the grouped primary key. That means: if you group by `merchants.id`, PostgreSQL knows that there is exactly one `name` per id and lets you select it.

### 3.3 Exercise: cards used at more than one merchant

*List each card token that was used at two or more merchants, with the number of merchants and of payments.*

```text
card_hash | merchants | payments
----------+-----------+---------
card_a    | 2         | 3
card_b    | 2         | 2
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
SELECT card_hash,
       count(DISTINCT merchant_id) AS merchants,
       count(*)                    AS payments
FROM payments
GROUP BY card_hash
HAVING count(DISTINCT merchant_id) >= 2
ORDER BY card_hash;
```

The condition is about the group, so it belongs in `HAVING`. `DISTINCT` matters: `card_d` has three payments, all at merchant 1, and `count(merchant_id) >= 2` would list it wrongly. `HAVING merchants >= 2` does not work, because the alias does not exist at step 4.

</details>

### 3.4 The section in one minute

`WHERE` filters rows, `HAVING` filters groups. `count(*)` counts rows and `count(col)` counts non-NULL values. Aggregates ignore NULLs, and the sum of nothing is NULL. Use `FILTER` for several conditional totals in one pass, `100.0 *` before a division, and `nullif(b, 0)` under it.

---

## 4. Window functions

### 4.1 The problem: keep the row *and* see its group

"Show each payment and the merchant's total next to it." `GROUP BY` can calculate the total, but it collapses the payments. A window function computes a value **for every row** from a set of related rows (*the window*), **without collapsing them**.

The word `OVER` makes a function a window function. Inside its parentheses:

- `PARTITION BY` = the groups (like `GROUP BY`, but rows stay). Without it, all rows form one group.
- `ORDER BY` = the order *within the group*. It does not sort the final result; for that you still need an `ORDER BY` at the end.

### 4.2 Ranking and totals

```sql
SELECT id, amount_minor,
       row_number()      OVER w  AS rn,          -- 1, 2, 3 … no ties
       rank()            OVER w  AS rnk,         -- 1, 2, 2, 4 … gaps after ties
       dense_rank()      OVER w  AS drnk,        -- 1, 2, 2, 3 … no gaps
       sum(amount_minor) OVER (PARTITION BY merchant_id) AS merchant_total
FROM payments
WHERE merchant_id = 1 AND status = 'captured'
WINDOW w AS (PARTITION BY merchant_id ORDER BY amount_minor DESC)
ORDER BY rn;
```

```text
id | amount_minor | rn | rnk | drnk | merchant_total
---+--------------+----+-----+------+---------------
4  | 9900         | 1  | 1   | 1    | 17750
1  | 4250         | 2  | 2   | 2    | 17750
2  | 1200         | 3  | 3   | 3    | 17750
3  | 1200         | 4  | 3   | 3    | 17750
8  | 1200         | 5  | 3   | 3    | 17750
```

`WINDOW w AS (…)` gives a window a name, so that you write it once. The three rankings differ only for **ties**, rows with equal `ORDER BY` values:

- `row_number()` numbers them anyway, in an order that is not defined. The next run may exchange payments 2, 3 and 8. Add a unique column (`ORDER BY amount_minor DESC, id`) to make it stable.
- `rank()` gives equal rows the same number, then jumps. A next payment of 800 would be number 6.
- `dense_rank()` gives equal rows the same number and does not jump. The payment of 800 would be number 4.

### 4.3 The previous and the next row

`lag(x)` returns the value of `x` in the previous row of the window's order, `lead(x)` in the next one. At the edge there is no such row and the result is `NULL`; `lag(x, 1, 0)` means "one row back, 0 if there is none".

```sql
SELECT id, amount_minor,
       lag(amount_minor) OVER (ORDER BY created_at, id)                AS previous_amount,
       amount_minor - lag(amount_minor) OVER (ORDER BY created_at, id) AS difference
FROM payments
WHERE merchant_id = 1 AND status = 'captured'
ORDER BY created_at, id;
```

```text
id | amount_minor | previous_amount | difference
---+--------------+-----------------+-----------
1  | 4250         |                 |
2  | 1200         | 4250            | -3050
3  | 1200         | 1200            | 0
4  | 9900         | 1200            | 8700
8  | 1200         | 9900            | -8700
```

This replaces a self-join (joining a table to itself) for every "compared with the time before" question.

### 4.4 Running totals and the frame

With `ORDER BY` inside `OVER`, a `sum` becomes a **running total**: the total up to the current row. "Up to the current row" is the **frame**, the part of the partition that is visible from one row. There are two ways to define it, and the default is the surprising one:

```sql
SELECT id, created_at, amount_minor,
       sum(amount_minor) OVER (ORDER BY created_at) AS range_total,           -- the default frame
       sum(amount_minor) OVER (ORDER BY created_at, id
                               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS rows_total
FROM payments
WHERE merchant_id = 1 AND status = 'captured'
ORDER BY created_at, id;
```

```text
id | created_at          | amount_minor | range_total | rows_total
---+---------------------+--------------+-------------+-----------
1  | 2026-10-05 09:00:00 | 4250         | 4250        | 4250
2  | 2026-11-02 08:15:00 | 1200         | 6650        | 5450
3  | 2026-11-02 08:15:00 | 1200         | 6650        | 6650
4  | 2026-11-03 10:00:00 | 9900         | 16550       | 16550
8  | 2026-11-05 23:30:00 | 1200         | 17750       | 17750
```

Look at payment 2. The default frame is `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. `RANGE` works with *values*: all rows whose `ORDER BY` value equals the current one are **peers** and are included. Payments 2 and 3 have the same time, so both get the total *including each other*: 6650.

`ROWS` works with *positions*: from the first row (`UNBOUNDED PRECEDING`) to this one. Payment 2 gets 5450. Two changes together make a strict running total: `ROWS`, and a unique last sort column (`id`), so that the order of equal times is fixed.

Other frames follow the same grammar. A 7-row moving average is `avg(x) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)`. It counts rows, not days, so if a day is missing it reaches further back (§6.3 fills the gaps).

⚠️ `last_value(x) OVER (ORDER BY …)` surprises people for the same reason: the default frame ends at the current row, so "last" is the current value (or a peer). Use `first_value` with the opposite order.

### 4.5 Filtering on a window result

Window functions run after `WHERE` (§1), so you compute first and filter outside:

```sql
WITH ranked AS (
  SELECT merchant_id, id, amount_minor,
         row_number() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC, id) AS rn
  FROM payments
)
SELECT merchant_id, id, amount_minor
FROM ranked
WHERE rn = 1
ORDER BY merchant_id;
```

```text
merchant_id | id | amount_minor
------------+----+-------------
1           | 4  | 9900
2           | 9  | 3000
3           | 15 | 15000
```

This is "the largest payment of each merchant, with its id". `GROUP BY merchant_id` with `max(amount_minor)` gives the amount but cannot say *which* payment it was.

### 4.6 Exercise: share of the total

*Per status: number of payments and percentage of all payments.*

```text
status   | payments | pct
---------+----------+-----
captured | 10       | 62.5
declined | 6        | 37.5
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
SELECT status,
       count(*) AS payments,
       round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct
FROM payments
GROUP BY status
ORDER BY status;
```

`sum(count(*)) OVER ()` looks strange, but it follows from the order of steps. Grouping comes first (step 3) and leaves two rows, with counts 10 and 6. The window function (step 5) runs over those two rows. `OVER ()` with empty parentheses means "all rows": 10 + 6 = 16. So 100 × 10 / 16 = 62.5.

</details>

### 4.7 The section in one minute

`OVER (PARTITION BY … ORDER BY …)` computes over related rows and keeps every row. `row_number` ignores ties, `rank` leaves gaps, `dense_rank` does not. `lag` and `lead` read the neighbours. For running totals write `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` with a unique sort order. To filter on the result, wrap it in a CTE.

---

## 5. CTEs, subqueries, recursion

### 5.1 CTE: name the step

A **CTE** (common table expression, `WITH name AS (…)`) names an intermediate result. Use it for readability: one step per CTE, read top to bottom. You already saw it in §2.3 and §4.5. Several CTEs are separated by commas, and each can use the earlier ones.

What does it cost? Since PostgreSQL 12, a CTE that is used once, is not recursive and has no side effects is **inlined**: the planner treats it as if you had written the subquery in place, so it costs nothing. Before version 12, every CTE was calculated completely first (**materialized**), even if the outer query needed only one row. You can still demand either with `AS MATERIALIZED` or `AS NOT MATERIALIZED` (`week1_databases/04_explain_analyze.md` §4).

### 5.2 Subqueries: in `FROM`, and correlated

A subquery in `FROM` is the same thing without a name at the top: `SELECT … FROM (SELECT …) x WHERE x.rn = 1`.

A **correlated subquery** refers to the outer row and conceptually runs once per row:

```sql
SELECT m.name,
       (SELECT max(p.created_at) FROM payments p WHERE p.merchant_id = m.id) AS last_payment
FROM merchants m
ORDER BY m.id;
```

```text
name          | last_payment
--------------+--------------------
Alpine Coffee | 2026-11-05 23:30:00
Bern Books    | 2026-11-05 09:00:00
Lyon Velo     | 2026-11-04 10:00:00
Zug Tea       |
```

For four merchants with an index on `(merchant_id, created_at)`, this is four quick lookups. For a million merchants it is a million lookups, and one `LEFT JOIN` with `GROUP BY` is usually faster. A subquery used as a value must return at most one row; otherwise PostgreSQL stops with `more than one row returned by a subquery used as an expression`.

**`EXISTS`** is a correlated subquery that can stop at the first match, which makes it the right tool for "has at least one" (§2.4).

**`LATERAL`** is a correlated subquery in `FROM`, so it may return several columns and rows. §6.1 uses it.

### 5.3 Recursion: follow a chain of unknown length

Table `attempts` stores retries. Each row points to the attempt that it retried. *Starting from attempt 1002, show the whole history.* A normal join follows a fixed number of steps, and we don't know how many there are.

```sql
WITH RECURSIVE chain AS (
  SELECT id, retried_from, outcome, 1 AS depth        -- 1. the start
  FROM attempts
  WHERE id = 1002
  UNION ALL
  SELECT a.id, a.retried_from, a.outcome, c.depth + 1 -- 2. one more step
  FROM attempts a
  JOIN chain c ON a.id = c.retried_from
)
SELECT * FROM chain;
```

```text
id   | retried_from | outcome  | depth
-----+--------------+----------+------
1002 | 1001         | captured | 1
1001 | 1000         | declined | 2
1000 |              | timeout  | 3
```

A recursive CTE is a loop:

1. The first part runs once: row 1002.
2. The second part runs with `chain` meaning *the rows found in the previous round*. Row 1002 has `retried_from = 1001`, so the join finds row 1001.
3. Next round: 1001 leads to 1000.
4. Next round: 1000 has `NULL`, so nothing matches. An empty round ends the loop.

⚠️ If the data contains a cycle (A retried B, B retried A), this never ends. Protect it: add `WHERE c.depth < 100` to the second part, or use `UNION` instead of `UNION ALL`, which drops rows already seen (only useful if no column such as `depth` changes). PostgreSQL 14 and later also has a `CYCLE` clause that detects it.

The same form walks category trees, organisation charts and dependency graphs, and generates number sequences.

### 5.4 Exercise: how many attempts did each payment need?

*Go in the other direction: start from every first attempt (`retried_from IS NULL`) and return the length of its chain.*

```text
root_id | attempts
--------+---------
1000    | 3
2000    | 1
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
WITH RECURSIVE chain AS (
  SELECT id AS root_id, id, 1 AS attempt_no
  FROM attempts
  WHERE retried_from IS NULL
  UNION ALL
  SELECT c.root_id, a.id, c.attempt_no + 1
  FROM chain c
  JOIN attempts a ON a.retried_from = c.id
)
SELECT root_id, max(attempt_no) AS attempts
FROM chain
GROUP BY root_id
ORDER BY root_id;
```

The trick is to carry `root_id` through every round unchanged, so that each row still knows where its chain began. The join is reversed compared with §5.3: we look for attempts that point *to* the row we have.

</details>

### 5.5 The section in one minute

CTEs name steps, and since PostgreSQL 12 they are free when used once. A correlated subquery runs per outer row: fine for few rows. `EXISTS` for yes/no. A recursive CTE has a start, a step that joins to the previous round, and ends when a round finds nothing; think about cycles.

---

## 6. Ten problems that cover most SQL interviews

Try each before reading the answer. Say your clarifying question first — that's part of the score.

Each problem gives the question, what to clarify and the expected result on the sample data of §0. The solution is folded. If you are stuck for more than ten minutes, open it, close it again and write the query from your head.

### 6.1 Top 3 payments per merchant

*Return the three largest captured payments of each merchant.*

*Clarify:* ties? (If two payments tie for 3rd, do both count? `row_number` → no, `rank` → yes.) Here: exactly three rows, and the lower id wins a tie.

```text
merchant_id | id | amount_minor | rn
------------+----+--------------+---
1           | 4  | 9900         | 1
1           | 1  | 4250         | 2
1           | 2  | 1200         | 3
2           | 9  | 3000         | 1
2           | 10 | 3000         | 2
2           | 11 | 3000         | 3
3           | 15 | 15000        | 1
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
WITH ranked AS (
  SELECT merchant_id, id, amount_minor,
         row_number() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC, id) AS rn
  FROM payments
  WHERE status = 'captured'
)
SELECT merchant_id, id, amount_minor, rn
FROM ranked
WHERE rn <= 3
ORDER BY merchant_id, rn;
```

1. `WHERE` keeps the 10 captured payments.
2. The window numbers them inside each merchant, largest first. `id` decides ties, so the result is the same on every run.
3. The outer query keeps numbers 1 to 3. It must be outside, because window functions run after `WHERE`.

With `rank()` and no `id` in the order, merchant 1 returns **five** rows: 9900, 4250 and all three payments of 1200, which share rank 3. That is why you ask about ties.

A plain `LIMIT 3` is wrong: it cuts the whole result to three rows, not each merchant.

**PostgreSQL alternatives.** For **top 1** only, `DISTINCT ON` keeps the first row of each group in the given order:

```sql
SELECT DISTINCT ON (merchant_id) merchant_id, id, amount_minor
FROM payments
WHERE status = 'captured'
ORDER BY merchant_id, amount_minor DESC, id;     -- returns payments 4, 9 and 15
```

`LATERAL` runs a subquery once per merchant:

```sql
SELECT m.id AS merchant_id, t.id, t.amount_minor
FROM merchants m
CROSS JOIN LATERAL (
  SELECT p.id, p.amount_minor
  FROM payments p
  WHERE p.merchant_id = m.id AND p.status = 'captured'
  ORDER BY p.amount_minor DESC, p.id
  LIMIT 3
) t
ORDER BY m.id, t.amount_minor DESC, t.id;
```

It returns the same seven rows (Zug Tea has none, and `CROSS JOIN` drops it). With an index on `(merchant_id, amount_minor DESC)` it can be much faster than the window version when merchants have many payments, because it reads about three index entries per merchant instead of numbering every payment.

</details>

### 6.2 Merchants with no captured payment in the last 30 days

*"Today" is 1 December 2026, so the window starts on 1 November.*

*Clarify:* do merchants that never had a payment count? Here: yes.

```text
id | name
---+----------
3  | Lyon Velo
4  | Zug Tea
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
SELECT m.id, m.name
FROM merchants m
WHERE NOT EXISTS (
  SELECT 1 FROM payments p
  WHERE p.merchant_id = m.id
    AND p.status = 'captured'
    AND p.created_at >= timestamptz '2026-12-01 00:00+00' - interval '30 days'
)
ORDER BY m.id;
```

In production, write `now() - interval '30 days'`. All three conditions are inside the subquery, because together they define the thing that must not exist. Lyon Velo has a captured payment in October (too old) and one in November (declined); neither satisfies all three.

The common wrong answer is `JOIN payments … WHERE p.created_at < …`: "merchants that have an old payment". It returns Alpine Coffee, which also has new ones, and never Zug Tea, which has none.

An index on `payments (merchant_id, status, created_at)` lets each check be one short lookup.

</details>

### 6.3 Daily captured volume, including days with zero

*One row per day from 1 to 7 November 2026.*

*Clarify:* which time zone defines a "day"? First answer in UTC, then for Zurich.

```text
day        | volume
-----------+-------
2026-11-01 | 0
2026-11-02 | 8400
2026-11-03 | 9900
2026-11-04 | 2500
2026-11-05 | 1200
2026-11-06 | 0
2026-11-07 | 0
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

A `GROUP BY` day has no row for a day without payments: a group exists only if a row falls into it. So generate the calendar and left-join the payments to it.

```sql
SELECT d::date AS day, coalesce(sum(p.amount_minor), 0) AS volume
FROM generate_series(date '2026-11-01', date '2026-11-07', interval '1 day') AS d
LEFT JOIN payments p
  ON p.created_at >= d AND p.created_at < d + interval '1 day' AND p.status = 'captured'
GROUP BY d
ORDER BY d;
```

1. `generate_series(start, end, step)` returns one row per day, both ends included: 7 rows. `d::date` converts the value to a date for display.
2. The join condition is a half-open interval: from the start of the day (included) to the start of the next (excluded). Every instant belongs to exactly one day. `BETWEEN` would include both ends, and a payment at exactly midnight would count twice.
3. The status condition is in `ON`; in `WHERE` it would remove the empty days (§2.2).
4. `coalesce` turns the `NULL` sum of an empty day into 0.

**The time zone.** Here `d` is midnight in the time zone of the *session*, which we set to UTC. `timestamptz` stores an instant, not a zone, so the same payment can belong to two different dates. Payment 8, at 23:30 UTC on 5 November, happened at 00:30 on 6 November in Zurich. For a Swiss merchant's report, say it explicitly:

```sql
SELECT c.day, coalesce(sum(p.amount_minor), 0) AS volume
FROM (
  SELECT d::date AS day
  FROM generate_series(date '2026-11-01', date '2026-11-07', interval '1 day') AS d
) c
LEFT JOIN payments p
  ON p.created_at >= (c.day::timestamp AT TIME ZONE 'Europe/Zurich')
 AND p.created_at <  ((c.day + 1)::timestamp AT TIME ZONE 'Europe/Zurich')
 AND p.status = 'captured'
GROUP BY c.day
ORDER BY c.day;
```

`c.day::timestamp` is midnight without a zone, and `AT TIME ZONE 'Europe/Zurich'` turns it into the instant when it was midnight in Zurich. The result moves 1200 from 5 to 6 November. This form is also right on the two days of the year that have 23 or 25 hours.

You may also see `WHERE (p.created_at AT TIME ZONE 'Europe/Zurich')::date = c.day`. It is correct, but it applies a function to the column, so a normal index on `created_at` cannot be used.

</details>

### 6.4 Running balance per merchant

*For each captured payment, show the merchant's cumulative volume so far.*

*Clarify:* are refunds included? First without them. What decides the order of equal times? The id.

```text
merchant_id | id | created_at          | amount_minor | running_volume
------------+----+---------------------+--------------+---------------
1           | 1  | 2026-10-05 09:00:00 | 4250         | 4250
1           | 2  | 2026-11-02 08:15:00 | 1200         | 5450
1           | 3  | 2026-11-02 08:15:00 | 1200         | 6650
1           | 4  | 2026-11-03 10:00:00 | 9900         | 16550
1           | 8  | 2026-11-05 23:30:00 | 1200         | 17750
2           | 9  | 2026-10-20 14:00:00 | 3000         | 3000
2           | 10 | 2026-11-02 12:00:00 | 3000         | 6000
2           | 11 | 2026-11-02 12:00:40 | 3000         | 9000
2           | 13 | 2026-11-04 16:00:00 | 2500         | 11500
3           | 15 | 2026-10-10 10:00:00 | 15000        | 15000
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
SELECT merchant_id, id, created_at, amount_minor,
       sum(amount_minor) OVER (PARTITION BY merchant_id ORDER BY created_at, id
                               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_volume
FROM payments
WHERE status = 'captured'
ORDER BY merchant_id, created_at, id;
```

`PARTITION BY` restarts the sum for each merchant. `ROWS` and the `id` in the order make payments 2 and 3 get different totals (§4.4).

**Follow-up: a real balance with refunds.** Payments and refunds are both *movements* of money, one positive and one negative. Put them in one list with `UNION ALL`, which appends one result to another and keeps duplicates, and then run the same window:

```sql
WITH movements AS (
  SELECT merchant_id, created_at, 'payment' AS kind, id, amount_minor
  FROM payments
  WHERE status = 'captured'
  UNION ALL
  SELECT p.merchant_id, r.created_at, 'refund', r.id, -r.amount_minor
  FROM refunds r
  JOIN payments p ON p.id = r.payment_id
)
SELECT created_at, kind, id, amount_minor,
       sum(amount_minor) OVER (ORDER BY created_at, kind, id
                               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS balance
FROM movements
WHERE merchant_id = 2
ORDER BY created_at, kind, id;
```

```text
created_at          | kind    | id | amount_minor | balance
--------------------+---------+----+--------------+--------
2026-10-20 14:00:00 | payment | 9  | 3000         | 3000
2026-10-25 09:00:00 | refund  | 3  | -3000        | 0
2026-11-02 12:00:00 | payment | 10 | 3000         | 3000
2026-11-02 12:00:40 | payment | 11 | 3000         | 6000
2026-11-04 16:00:00 | payment | 13 | 2500         | 8500
```

There is no fan-out problem here, because nothing is multiplied: each refund is its own row. This is the shape of a ledger.

</details>

### 6.5 Possible duplicate charges: same card, same amount, within 60 seconds

*Return the later payment of each suspicious pair, with the time of the earlier one.*

*Clarify:* must the merchant be the same? Do declined attempts count? Here: any merchant, any status.

```text
id | card_hash | amount_minor | prev_at             | created_at
---+-----------+--------------+---------------------+--------------------
11 | card_f    | 3000         | 2026-11-02 12:00:00 | 2026-11-02 12:00:40
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
WITH with_previous AS (
  SELECT id, card_hash, amount_minor, created_at,
         lag(created_at) OVER (PARTITION BY card_hash, amount_minor ORDER BY created_at, id) AS prev_at
  FROM payments
)
SELECT id, card_hash, amount_minor, prev_at, created_at
FROM with_previous
WHERE created_at - prev_at <= interval '60 seconds'
ORDER BY id;
```

1. The partition contains only payments with the same card and amount. So the previous row in time is the nearest candidate; no older one can be closer.
2. Subtracting two `timestamptz` values gives an `interval`, a length of time: 40 seconds for payment 11.
3. The first row of a partition has `prev_at = NULL`. The comparison is then *unknown*, and `WHERE` drops the row.

`card_d` has three equal amounts, but they are a day apart, so they are not reported.

The self-join version also works:

```sql
SELECT p.id, q.id AS earlier_id
FROM payments p
JOIN payments q
  ON q.card_hash = p.card_hash
 AND q.amount_minor = p.amount_minor
 AND q.id <> p.id
 AND q.created_at BETWEEN p.created_at - interval '60 seconds' AND p.created_at;
```

It returns `11 | 10`. It finds *all* earlier matches and not only the nearest one, and without an index it compares many pairs. The window version sorts once and reads each row once.

A result is a *suspicion*, not a proof: two people can each buy a coffee with one company card. The real prevention is an idempotency key sent with each payment attempt.

</details>

### 6.6 Remove duplicate rows, keeping the newest

*A nightly job imported the provider's report several times without a unique constraint. Keep the newest row per `provider_ref`.*

```sql
CREATE TABLE payment_import (
  id           bigint PRIMARY KEY,
  provider_ref text NOT NULL,
  amount_minor bigint NOT NULL,
  imported_at  timestamptz NOT NULL
);

INSERT INTO payment_import VALUES
  (1, 'ref-A', 4250, '2026-11-02 02:00+00'),
  (2, 'ref-B', 1200, '2026-11-02 02:00+00'),
  (3, 'ref-A', 4300, '2026-11-03 02:00+00'),
  (4, 'ref-C',  900, '2026-11-03 02:00+00'),
  (5, 'ref-A', 4300, '2026-11-04 02:00+00');
```

*Clarify:* which columns make two rows "the same"? This is the dangerous part of the question. On the `payments` table, "same card, amount and merchant" would delete a customer's second, real purchase.

Expected: rows 2, 4 and 5 remain.

<details markdown="1">
<summary><strong>Solution</strong></summary>

Look before you delete. Run the inner query alone:

```sql
SELECT id, provider_ref, imported_at,
       row_number() OVER (PARTITION BY provider_ref ORDER BY imported_at DESC, id DESC) AS rn
FROM payment_import
ORDER BY provider_ref, rn;
```

```text
id | provider_ref | imported_at      | rn
---+--------------+------------------+---
5  | ref-A        | 2026-11-04 02:00 | 1
3  | ref-A        | 2026-11-03 02:00 | 2
1  | ref-A        | 2026-11-02 02:00 | 3
2  | ref-B        | 2026-11-02 02:00 | 1
4  | ref-C        | 2026-11-03 02:00 | 1
```

Number 1 is the newest of each group; everything above 1 goes:

```sql
BEGIN;

DELETE FROM payment_import
WHERE id IN (
  SELECT id FROM (
    SELECT id, row_number() OVER (PARTITION BY provider_ref ORDER BY imported_at DESC, id DESC) AS rn
    FROM payment_import
  ) x
  WHERE rn > 1
);                                  -- psql answers: DELETE 2

SELECT * FROM payment_import ORDER BY id;   -- rows 2, 4, 5

COMMIT;                             -- or ROLLBACK, if the number is not what you expected
```

`BEGIN` opens a transaction, so you can check the count and still undo everything.

Then prevent it: `ALTER TABLE payment_import ADD CONSTRAINT payment_import_ref_key UNIQUE (provider_ref);`, and import with `ON CONFLICT (provider_ref) DO UPDATE` (`week1_databases/07_nosql_and_orm.md` §5). Without the constraint, the duplicates come back the next night.

</details>

### 6.7 The second-highest payment amount per merchant

*Captured payments only. Clarify:* the second *payment* or the second *distinct amount*? Here: the distinct amount.

```text
merchant_id | amount_minor
------------+-------------
1           | 4250
2           | 2500
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

`dense_rank()`, so that several payments sharing the highest amount don't push the "second highest" off the list:

```sql
SELECT merchant_id, amount_minor
FROM (
  SELECT merchant_id, amount_minor,
         dense_rank() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC) AS dr
  FROM payments
  WHERE status = 'captured'
) x
WHERE dr = 2
GROUP BY merchant_id, amount_minor
ORDER BY merchant_id;
```

Merchant 2 has amounts 3000, 3000, 3000, 2500. The three functions give:

| amount | `row_number` | `rank` | `dense_rank` |
|---|---|---|---|
| 3000 | 1 | 1 | 1 |
| 3000 | 2 | 1 | 1 |
| 3000 | 3 | 1 | 1 |
| 2500 | 4 | 4 | 2 |

`row_number = 2` returns 3000 (wrong), and `rank = 2` returns nothing (wrong). The final `GROUP BY` removes repeated rows when several payments share the second amount. Merchant 3 has only one captured amount, so it has no second and no row. If the interviewer wants `NULL` there, left-join the result to `merchants`.

</details>

### 6.8 Gaps and islands: streaks of consecutive days with at least one decline

*Find merchants with declines on three or more consecutive days.*

*Clarify:* time zone of the day (here UTC), and minimum length.

```text
merchant_id | streak_start | streak_end | days
------------+--------------+------------+-----
1           | 2026-11-03   | 2026-11-05 | 3
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

The name: consecutive values form an *island*, and missing values are the *gaps*. The trick: for consecutive dates, `date − row_number()` is constant within a streak. Both grow by 1 per row, so their difference does not change. When a day is missing, the date jumps by 2 or more while the row number grows by 1, and the difference changes.

First, only the helper columns:

```sql
WITH days AS (
  SELECT DISTINCT merchant_id, created_at::date AS day
  FROM payments
  WHERE status = 'declined'
)
SELECT merchant_id, day,
       row_number() OVER w AS rn,
       day - (row_number() OVER w)::int AS streak_key
FROM days
WINDOW w AS (PARTITION BY merchant_id ORDER BY day)
ORDER BY merchant_id, day;
```

```text
merchant_id | day        | rn | streak_key
------------+------------+----+-----------
1           | 2026-11-03 | 1  | 2026-11-02
1           | 2026-11-04 | 2  | 2026-11-02
1           | 2026-11-05 | 3  | 2026-11-02
2           | 2026-11-03 | 1  | 2026-11-02
2           | 2026-11-05 | 2  | 2026-11-03
3           | 2026-11-04 | 1  | 2026-11-03
```

Merchant 1 has one key for three days: one streak. Merchant 2 has two keys: two streaks of one day. The key itself has no meaning; only its equality matters.

Then group by it:

```sql
WITH days AS (
  SELECT DISTINCT merchant_id, created_at::date AS day
  FROM payments
  WHERE status = 'declined'
), grouped AS (
  SELECT merchant_id, day,
         day - (row_number() OVER (PARTITION BY merchant_id ORDER BY day))::int AS streak_key
  FROM days
)
SELECT merchant_id, min(day) AS streak_start, max(day) AS streak_end, count(*) AS days
FROM grouped
GROUP BY merchant_id, streak_key
HAVING count(*) >= 3
ORDER BY days DESC;
```

Two details matter. `DISTINCT` is necessary: two declines on one day would get two row numbers and break the arithmetic. The cast `::int` is necessary because PostgreSQL can subtract an `integer` from a `date`, but `row_number()` returns a `bigint`.

</details>

### 6.9 Month-over-month growth

*Captured volume per month, and the change against the previous month in percent.*

```text
month      | volume | growth_pct
-----------+--------+-----------
2026-10-01 | 22250  |
2026-11-01 | 22000  | -1.1
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
WITH monthly AS (
  SELECT date_trunc('month', created_at)::date AS month, sum(amount_minor) AS volume
  FROM payments
  WHERE status = 'captured'
  GROUP BY 1
), compared AS (
  SELECT month, volume, lag(volume) OVER (ORDER BY month) AS previous
  FROM monthly
)
SELECT month, volume,
       round(100.0 * (volume - previous) / nullif(previous, 0), 1) AS growth_pct
FROM compared
ORDER BY month;
```

- `date_trunc('month', x)` sets the time back to the first instant of its month. `GROUP BY 1` means "group by the first output column".
- Check: (22000 − 22250) / 22250 = −0.0112, so −1.1%.
- The first month has no previous one, so its growth is `NULL` — say so rather than inventing a number.
- `nullif(previous, 0)` avoids a division by zero.

⚠️ **The hidden trap:** a month without captured payments has *no row* in `monthly`. `lag` then takes the row before the gap, and January is compared with November as if they were neighbours. Generate the months with `generate_series` and left-join, as in §6.3. The empty month then has volume 0, and `nullif` protects the month after it.

Also ask whether the current month is included. Comparing 10 days of December with all of November always looks like a disaster.

</details>

### 6.10 Median and p95 payment amount per merchant

*The **median** is the value in the middle. **p95** is the value that 95% of the payments do not exceed.*

```text
merchant_id | median | p95
------------+--------+------
1           | 1200   | 8770
2           | 3000   | 3000
3           | 15000  | 15000
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```sql
SELECT merchant_id,
       percentile_cont(0.5)  WITHIN GROUP (ORDER BY amount_minor) AS median,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY amount_minor) AS p95
FROM payments
WHERE status = 'captured'
GROUP BY merchant_id
ORDER BY merchant_id;
```

These are aggregates that need an order, and `WITHIN GROUP (ORDER BY …)` supplies it.

Merchant 1 has the sorted amounts 1200, 1200, 1200, 4250, 9900. The median is the third value: 1200. The average would be 3550, pulled up by one large payment, which is why medians are used for amounts and response times.

`percentile_cont` ("continuous") **interpolates** between values. Position 0.95 × (5 − 1) = 3.8, counted from 0, lies between the 4th and the 5th value: 4250 + 0.8 × (9900 − 4250) = **8770**. No payment has this amount. `percentile_disc` ("discrete") returns an actual value from the data: 9900.

⚠️ You cannot combine percentiles. The average of the daily p95 values is not the p95 of the month. Calculate it from the raw rows.

</details>

---

## 7. How to behave in a SQL round

### 7.1 Five habits

1. **Restate the grain:** "one row per merchant per day" — before writing anything. If you cannot say what one row means, you cannot know whether the query is right.
2. **Ask the three questions** that change the answer: ties, time zone, what counts (captured only? refunds netted?).
3. **Build it in CTEs**, one step each, and run each step if you can.
4. **Check the row count** of every join against what you expect — fan-out shows up here first. Payments left-joined to refunds gave 17 rows instead of 16: stop and explain the extra one.
5. **Mention the index** that would make it fast, and the `EXPLAIN` you'd run (Day 4).

### 7.2 What it sounds like

*The task: "Show the refund rate per merchant for last month."*

> "One row per merchant, for November. Is the refund rate by number of payments or by amount? — By amount. — And a refund made in November for an October payment: does it belong to the payment's month or to its own month? — The payment's month. — Good, then I start from November's captured payments and attach their refunds.
>
> A payment can have several refunds, so I first sum the refunds per payment. Then I join, and the grain stays one row per payment. Now I group by merchant. Merchants without payments: I'd show them with an empty rate, because 0% would be a statement we can't make.
>
> Let me check with one merchant by hand. Alpine Coffee: 13500 captured in November, 3000 refunded, so 22.2%. For speed I'd want an index on `payments (status, created_at)` for the month filter and one on `refunds (payment_id)`: PostgreSQL does not create an index for a foreign key by itself."

That is about a minute of speaking, and it has already avoided three wrong answers.

### 7.3 Test your own query

Before you say "done", run through these cases, aloud:

| Case | Question to ask |
|---|---|
| No match | Does a merchant without payments appear, and with 0 or `NULL`? |
| Several matches | Does a payment with two refunds count once? |
| Ties | Is the order complete, or does it change between runs? |
| `NULL` | Which comparison becomes *unknown*? |
| Boundaries | Is midnight counted once? Is the last day complete? |
| Empty input | A sum of nothing, a division by zero |

If you get stuck, write the wrong or slow version first and say what is wrong with it. A visible intermediate result, such as the joined rows before grouping, helps you and shows the interviewer how you think.

---

## 8. Self-check

1. In what logical order are `WHERE`, `GROUP BY`, `HAVING`, window functions and `SELECT` evaluated, and what does that forbid?
2. Why does a `WHERE` condition on the right table of a `LEFT JOIN` drop rows, and where should the condition go?
3. Payments with refunds: why does joining before summing double-count, and what's the fix?
4. `count(*)` vs `count(col)` vs `count(DISTINCT col)`.
5. `row_number` vs `rank` vs `dense_rank` — when does the choice change the answer?
6. Why can a running total be wrong when two rows have the same timestamp, and how do you fix the frame?
7. How do you find streaks of consecutive days?
8. How do you include days with zero sales in a daily report?
9. Why can `NOT IN (subquery)` return nothing at all, and what do you use instead?
10. How does a recursive CTE work, and what stops it?
11. Your month-over-month query uses `lag`. What goes wrong if one month has no payments?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** `WHERE` → `GROUP BY` → `HAVING` → window functions → `SELECT`, then `DISTINCT`, `ORDER BY`, `LIMIT`. So `WHERE` cannot use a `SELECT` alias, an aggregate or a window function, and `HAVING` cannot use a window function. Filter aggregates in `HAVING`, and window results in an outer query.

**2.** For a left row without a match, the right columns are `NULL`. `NULL = 'captured'` is unknown, and `WHERE` keeps only true, so the row disappears and the join behaves like an inner join. The condition belongs in `ON`, where it decides what matches.

**3.** The join returns one row per (payment, refund) pair. A payment with two refunds appears twice, and its amount is added twice. Aggregate the refunds per payment in a CTE first, then join: the grain stays one row per payment.

**4.** Rows; rows where `col` is not `NULL`; different non-NULL values of `col`. After a `LEFT JOIN`, count a right-hand column, or empty groups count as 1.

**5.** Only when there are ties. `row_number` gives different numbers in an arbitrary order: use it for "exactly N rows", with a tie-breaker. `rank` gives equal numbers and leaves gaps: "everyone who is in the top 3". `dense_rank` leaves no gaps: "the second-highest amount".

**6.** The default frame is `RANGE … CURRENT ROW`, which includes all rows with an equal sort value, so both rows show the total with each other included. Write `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` and add a unique column to the `ORDER BY`.

**7.** Take the distinct days, calculate `day - row_number()` per merchant, and group by that value. It is constant while days are consecutive and changes after a gap. `min` and `max` of the day give the start and the end.

**8.** Generate the calendar with `generate_series`, `LEFT JOIN` the payments with a half-open day interval and the status condition in `ON`, group by the day, and use `coalesce(sum(…), 0)`. Ask which time zone defines the day.

**9.** If the subquery returns a `NULL`, the comparison `x <> NULL` is unknown, so the whole condition can never be true. Use `NOT EXISTS`, which only asks whether a matching row exists.

**10.** The first part runs once and gives the starting rows. The second part joins the table to the rows of the previous round and runs again and again. It stops when a round returns no rows. With a cycle in the data it would not stop, so limit the depth or use `CYCLE`.

**11.** The month has no row, so `lag` returns the last month that exists, and the growth compares two months that are not neighbours. Generate all months, left-join, and protect the division with `nullif(previous, 0)`.

</details>

**Next: the Week 1 practice day (`practice/U01_databases.md`), then the exam.**

```quiz
Q: You need "every merchant with its number of captured payments, including merchants with none". Which query is right?
- [ ] `SELECT m.id, count(p.id) FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id WHERE p.status = 'captured' GROUP BY m.id`
- [x] `SELECT m.id, count(p.id) FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured' GROUP BY m.id`
- [ ] `SELECT m.id, count(*) FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured' GROUP BY m.id`
> The `WHERE` version removes merchants without captured payments (their `p.status` is NULL). The `count(*)` version counts the NULL-extended row, so merchants with no payments get 1 instead of 0. `count(p.id)` counts only real matches.
```

```quiz
Q: Why can't you write `WHERE row_number() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC) <= 3`?
- [ ] Window functions only work with `GROUP BY`
- [x] Window functions are computed after `WHERE` (and after `HAVING`), so their result doesn't exist yet when rows are filtered — compute it in a CTE and filter outside
- [ ] `row_number()` needs a `LIMIT`
> Logical evaluation order: FROM → WHERE → GROUP BY → HAVING → window functions → SELECT → ORDER BY → LIMIT.
```

```quiz
Q: A payment has two refunds. `SELECT sum(p.amount_minor) FROM payments p LEFT JOIN refunds r ON r.payment_id = p.id` counts that payment's amount…
- [ ] once
- [x] twice
- [ ] zero times
> The join produces one row per (payment, refund) pair, so the payment row appears twice. Pre-aggregate refunds per payment before joining.
```
