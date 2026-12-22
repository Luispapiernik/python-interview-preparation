# Day 7b — The SQL You Write Live

> **Why this file exists:** payment and banking teams often run a SQL round — a shared editor, a small schema, "write me the query". ORM users get rusty here, and the mistakes are always the same handful: a join that silently multiplies rows, a `LEFT JOIN` that quietly became an inner join, a window function filtered in `WHERE`. This session gives you the mental model and ten problems that cover nearly every SQL interview question, all on a payments schema.

---

## 0. The schema used everywhere below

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
  status       text NOT NULL,                 -- 'captured' | 'declined' | 'refunded' …
  created_at   timestamptz NOT NULL
);

CREATE TABLE refunds (
  id           bigint PRIMARY KEY,
  payment_id   bigint NOT NULL REFERENCES payments(id),
  amount_minor bigint NOT NULL,
  created_at   timestamptz NOT NULL
);
```

A payment can have **zero, one or several** refunds. Keep that in mind — it's the source of the most common wrong answer (§2).

---

## 1. The order a query is evaluated in

You write `SELECT … FROM … WHERE …`, but the database evaluates it in a different, *logical* order. Knowing it explains half the error messages you'll ever see.

```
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

Consequences:

- **You can't use a `SELECT` alias in `WHERE`** — `WHERE total > 100` fails if `total` is defined in `SELECT`; the alias doesn't exist yet at step 2. (`ORDER BY total` works — step 8.)
- **You can't filter on an aggregate in `WHERE`** — that's what `HAVING` is for (step 4).
- **You can't filter on a window function in `WHERE` or `HAVING`** — window functions run at step 5. Wrap the query in a CTE or subquery and filter outside (§4).
- **`WHERE` runs before the window**, so `WHERE status = 'captured'` changes what `ROW_NUMBER()` counts. Usually that's what you want — make sure it is.

---

## 2. Joins, precisely — and the two traps

| Join | Keeps |
|---|---|
| `INNER JOIN` | only rows with a match on both sides |
| `LEFT JOIN` | every left row; right columns `NULL` where there's no match |
| `FULL JOIN` | every row from both sides |
| `CROSS JOIN` | every combination (rarely intended — except with `generate_series` or `LATERAL`) |

**Trap 1 — the `LEFT JOIN` that became an `INNER JOIN`.**

```sql
-- "all merchants and their captured payments" — WRONG: merchants with no captured payments disappear
SELECT m.name, p.id
FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id
WHERE p.status = 'captured';          -- NULL = 'captured' is not true → row filtered out

-- RIGHT: conditions on the right-hand table go in the ON clause
SELECT m.name, p.id
FROM merchants m LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured';
```

**Trap 2 — fan-out: joining before aggregating multiplies rows.**

```sql
-- "captured volume and refunded volume per merchant" — WRONG
SELECT p.merchant_id, sum(p.amount_minor) AS volume, sum(r.amount_minor) AS refunded
FROM payments p LEFT JOIN refunds r ON r.payment_id = p.id
GROUP BY p.merchant_id;
-- a payment with 2 refunds appears twice → its amount is counted twice in `volume`
```

```sql
-- RIGHT: aggregate each side to the join grain first, then join
WITH refunded AS (
  SELECT payment_id, sum(amount_minor) AS refunded_minor
  FROM refunds GROUP BY payment_id                -- now one row per payment
)
SELECT p.merchant_id,
       sum(p.amount_minor)                      AS volume,
       coalesce(sum(r.refunded_minor), 0)       AS refunded
FROM payments p LEFT JOIN refunded r ON r.payment_id = p.id
GROUP BY p.merchant_id;
```

> 🎯 **Say this while writing it:** "Payments to refunds is one-to-many, so if I join first, a payment with two refunds shows up twice and I'd double-count its amount. I'll pre-aggregate refunds per payment, then join." Interviewers set this trap on purpose.

**Anti-join** — "rows with no match": use `NOT EXISTS` (or `LEFT JOIN … WHERE right.id IS NULL`). Avoid `NOT IN (subquery)`: one `NULL` in the subquery makes it return nothing (Day 5, §6).

---

## 3. Aggregation

```sql
SELECT merchant_id,
       count(*)                                              AS payments,          -- rows
       count(*) FILTER (WHERE status = 'declined')           AS declines,          -- conditional count
       sum(amount_minor) FILTER (WHERE status = 'captured')  AS captured_minor,
       round(100.0 * count(*) FILTER (WHERE status = 'declined') / count(*), 2) AS decline_pct
FROM payments
WHERE created_at >= now() - interval '30 days'
GROUP BY merchant_id
HAVING count(*) >= 100                                       -- only merchants with enough traffic
ORDER BY decline_pct DESC;
```

What to know cold:

- `count(*)` counts rows; `count(col)` counts **non-NULL** values; `count(DISTINCT col)` counts distinct non-NULL values.
- `sum`, `avg`, `min`, `max` **ignore NULLs**; `sum` of no rows is `NULL`, not 0 → wrap in `coalesce(…, 0)`.
- `FILTER (WHERE …)` is Postgres's clean form of *conditional aggregation*; the portable form is `sum(CASE WHEN status = 'captured' THEN amount_minor ELSE 0 END)`.
- `100.0 * a / b` — multiply by a decimal first, or integer division truncates (`7 / 2 = 3`).
- Every non-aggregated column in `SELECT` must be in `GROUP BY` (or functionally dependent on its primary key).

---

## 4. Window functions

A window function computes a value **for every row** from a set of related rows (*the window*), **without collapsing them** like `GROUP BY` does.

```sql
SELECT id, merchant_id, amount_minor, created_at,
       row_number()      OVER w                         AS rn,          -- 1, 2, 3 … no ties
       rank()            OVER w                         AS rnk,         -- 1, 2, 2, 4 … gaps after ties
       dense_rank()      OVER w                         AS drnk,        -- 1, 2, 2, 3 … no gaps
       sum(amount_minor) OVER (PARTITION BY merchant_id)                AS merchant_total,
       lag(amount_minor) OVER (PARTITION BY merchant_id ORDER BY created_at) AS previous_amount
FROM payments
WINDOW w AS (PARTITION BY merchant_id ORDER BY amount_minor DESC);
```

- `PARTITION BY` = the groups (like `GROUP BY`, but rows stay). `ORDER BY` inside `OVER` = order within the group.
- `lag(x)` / `lead(x)` = the value from the previous / next row in that order (`NULL` at the edges; `lag(x, 1, 0)` gives a default).
- **The running-total frame gotcha.** With `ORDER BY` inside `OVER`, an aggregate defaults to the frame `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` — and `RANGE` treats rows with **equal** `ORDER BY` values as one peer group, so two payments with the same timestamp both get the total *including each other*. For a strict row-by-row running total, say so:

```sql
sum(amount_minor) OVER (PARTITION BY merchant_id ORDER BY created_at, id
                        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_total
```

- A 7-row moving average: `avg(x) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)`.
- To **filter** on a window result, wrap it (§1): `WITH ranked AS (SELECT …, row_number() OVER (…) AS rn FROM …) SELECT * FROM ranked WHERE rn <= 3;`

---

## 5. CTEs, subqueries, recursion

- A **CTE** (`WITH name AS (…)`) names an intermediate result. Use it for readability: one step per CTE, read top to bottom. Since Postgres 12 a CTE used once is inlined, so it costs nothing (Day 4, §4).
- A **correlated subquery** refers to the outer row and conceptually runs once per row: `SELECT m.name, (SELECT max(created_at) FROM payments p WHERE p.merchant_id = m.id) FROM merchants m`. Fine for small outer sets; usually rewritable as a join + `GROUP BY`.
- **`EXISTS`** stops at the first match — the right tool for "has at least one".
- A **recursive CTE** walks hierarchies or generates sequences:

```sql
WITH RECURSIVE chain AS (            -- follow a payment's chain of retries: each row points to the attempt it retried
  SELECT id, retried_from, 1 AS depth FROM attempts WHERE id = 1001
  UNION ALL
  SELECT a.id, a.retried_from, c.depth + 1
  FROM attempts a JOIN chain c ON a.id = c.retried_from
)
SELECT * FROM chain;
```

---

## 6. Ten problems that cover most SQL interviews

Try each before reading the answer. Say your clarifying question first — that's part of the score.

### 6.1 Top 3 payments per merchant

*Clarify:* ties? (If two payments tie for 3rd, do both count? `row_number` → no, `rank` → yes.)

```sql
WITH ranked AS (
  SELECT p.*, row_number() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC, id) AS rn
  FROM payments p WHERE status = 'captured'
)
SELECT * FROM ranked WHERE rn <= 3;
```

Postgres alternatives: `DISTINCT ON (merchant_id) … ORDER BY merchant_id, amount_minor DESC` for **top 1** only; `CROSS JOIN LATERAL (SELECT … ORDER BY amount_minor DESC LIMIT 3)` per merchant (Day 5, §6) — fastest when there's an index on `(merchant_id, amount_minor)`.

### 6.2 Merchants with no captured payment in the last 30 days

```sql
SELECT m.*
FROM merchants m
WHERE NOT EXISTS (
  SELECT 1 FROM payments p
  WHERE p.merchant_id = m.id AND p.status = 'captured'
    AND p.created_at >= now() - interval '30 days'
);
```

### 6.3 Daily captured volume, including days with zero

A `GROUP BY` day simply has no row for a day without payments. Generate the calendar and left-join to it:

```sql
SELECT d::date AS day, coalesce(sum(p.amount_minor), 0) AS volume
FROM generate_series(date '2026-11-01', date '2026-11-30', interval '1 day') AS d
LEFT JOIN payments p
  ON p.created_at >= d AND p.created_at < d + interval '1 day' AND p.status = 'captured'
GROUP BY d ORDER BY d;
```

*Clarify:* which time zone defines a "day"? `timestamptz` is stored in UTC; a Swiss merchant's day is `Europe/Zurich` — `(p.created_at AT TIME ZONE 'Europe/Zurich')::date`.

### 6.4 Running balance per merchant

```sql
SELECT id, merchant_id, created_at, amount_minor,
       sum(amount_minor) OVER (PARTITION BY merchant_id ORDER BY created_at, id
                               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_volume
FROM payments WHERE status = 'captured';
```

### 6.5 Possible duplicate charges: same card, same amount, within 60 seconds

```sql
SELECT p.*, prev_at
FROM (
  SELECT p.*,
         lag(created_at) OVER (PARTITION BY card_hash, amount_minor ORDER BY created_at) AS prev_at
  FROM payments p
) p
WHERE prev_at IS NOT NULL AND created_at - prev_at <= interval '60 seconds';
```

The self-join version (`JOIN payments q ON q.card_hash = p.card_hash AND q.amount_minor = p.amount_minor AND q.created_at BETWEEN p.created_at - interval '60 s' AND p.created_at AND q.id <> p.id`) also works; the window version reads each row once.

### 6.6 Remove duplicate rows, keeping the newest

```sql
DELETE FROM payments
WHERE id IN (
  SELECT id FROM (
    SELECT id, row_number() OVER (PARTITION BY card_hash, amount_minor, merchant_id
                                  ORDER BY created_at DESC, id DESC) AS rn
    FROM payments
  ) x WHERE rn > 1
);
```

Then prevent it: a unique constraint on whatever *should* be unique (often an idempotency key).

### 6.7 The second-highest payment amount per merchant

`dense_rank()` — so that several payments sharing the highest amount don't push the "second highest" off the list:

```sql
SELECT merchant_id, amount_minor
FROM (SELECT merchant_id, amount_minor,
             dense_rank() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC) AS dr
      FROM payments) x
WHERE dr = 2
GROUP BY merchant_id, amount_minor;
```

### 6.8 Gaps and islands: streaks of consecutive days with at least one decline

The trick: for consecutive dates, `date − row_number()` is constant within a streak.

```sql
WITH days AS (
  SELECT DISTINCT merchant_id, created_at::date AS day
  FROM payments WHERE status = 'declined'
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

### 6.9 Month-over-month growth

```sql
WITH monthly AS (
  SELECT date_trunc('month', created_at) AS month, sum(amount_minor) AS volume
  FROM payments WHERE status = 'captured' GROUP BY 1
)
SELECT month, volume,
       round(100.0 * (volume - lag(volume) OVER (ORDER BY month)) / lag(volume) OVER (ORDER BY month), 1) AS growth_pct
FROM monthly ORDER BY month;
```

(The first month's growth is `NULL` — say so rather than inventing a number. A month with zero volume would divide by zero: `nullif(lag(volume) OVER (…), 0)`.)

### 6.10 Median and p95 payment amount per merchant

```sql
SELECT merchant_id,
       percentile_cont(0.5)  WITHIN GROUP (ORDER BY amount_minor) AS median,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY amount_minor) AS p95
FROM payments WHERE status = 'captured'
GROUP BY merchant_id;
```

`percentile_cont` interpolates between values; `percentile_disc` returns an actual value from the data.

---

## 7. How to behave in a SQL round

1. **Restate the grain:** "one row per merchant per day" — before writing anything.
2. **Ask the three questions** that change the answer: ties, time zone, what counts (captured only? refunds netted?).
3. **Build it in CTEs**, one step each, and run each step if you can.
4. **Check the row count** of every join against what you expect — fan-out shows up here first.
5. **Mention the index** that would make it fast, and the `EXPLAIN` you'd run (Day 4).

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
