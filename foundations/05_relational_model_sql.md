# Foundations 5 — The Relational Model and SQL, From Scratch

> Week 1 assumes you can *read* SQL; this chapter makes sure you could have *invented* it: what a relation actually is, what keys and constraints mean formally, what a join computes, why NULL behaves strangely, and where normalization's rules come from. With Foundations 4 you know how it's stored; here is what it *means*.
>
> Keep four things apart as you read: **logical design** (tables, keys, constraints), **query semantics** (which result a statement *means*), **physical design** (pages, indexes, WAL) and **query execution** (the plan). A query can be logically correct and slow, or fast and wrong — you'll be asked about both.
>
> **How to study it.** §1–§4 (the model, algebra, NULL, normalization) in one sitting; §5–§6 (the SQL patterns and the Python side) with a database open. The labs in §8 run on any PostgreSQL.

## 1. The relational model: sets of facts

### 1.1 Why did the relational model matter?

Before the relational model became influential, many database systems exposed data through structures closely tied to how it was physically organized: records connected through pointers, hierarchies, or navigational paths.

That creates a problem for application developers.

Imagine a maintenance platform with customers, assets, and work orders. If the application wants to find all work orders for a customer, should it need to know exactly how the database physically links the customer record to the work-order records? Should changing the storage layout force application code to change?

The relational model, introduced by Edgar F. Codd in 1970, offered a different abstraction:

**Represent data as relations, and ask questions about those relations declaratively.**

Instead of saying:

> Start at this record, follow this pointer, then follow another pointer, and retrieve the next record.

You say:

> Give me the work orders belonging to this customer.

The database is responsible for choosing an efficient physical route to the answer.

This separation is one of the most important ideas in database engineering. It allows the logical model and physical implementation to evolve somewhat independently.

### 1.2 What is a relation, exactly?

In the mathematical model, a relation is a set of tuples. A tuple assigns a value to each attribute in the relation.

For example, consider:

| id | customer_id | total |
|---:|---:|---:|
| 101 | 7 | 120.00 |
| 102 | 7 | 85.00 |
| 103 | 9 | 240.00 |

We can interpret each row as a fact:

- Order 101 belongs to customer 7 and has a total of 120.
- Order 102 belongs to customer 7 and has a total of 85.
- Order 103 belongs to customer 9 and has a total of 240.

A relation is therefore not just a rectangular file. It is a collection of statements about a domain.

That framing changes how we design tables. A table should represent a coherent kind of fact. If a table contains several unrelated facts mixed together, it becomes difficult to state its rules and maintain consistency.

#### Relation terminology

| Mathematical term | Common database term | Meaning |
|---|---|---|
| Relation | Table | A collection of tuples with the same attributes |
| Tuple | Row | One assignment of values to attributes |
| Attribute | Column | A named property in the relation |
| Domain | Data type / allowed value set | The set of values an attribute may take |

A SQL table is inspired by a mathematical relation, but SQL is not a perfectly pure implementation of relational theory.

### 1.3 Relations are sets; SQL tables usually behave like bags

In pure relational theory, a relation is a set:

- It has no intrinsic order.
- It contains no duplicate tuples.

SQL, however, generally uses **bag semantics** (also called multiset semantics) for query results. A bag allows duplicate rows.

For example:

```sql
SELECT department
FROM employees;
```

If 20 employees work in Engineering, the result can contain the word `Engineering` 20 times.

If you want distinct values, you must ask for them:

```sql
SELECT DISTINCT department
FROM employees;
```

Why does SQL allow duplicates? Because removing duplicates can require extra work, such as sorting or hashing. More importantly, duplicates often carry useful meaning. If a query counts events, two identical-looking events may still represent two separate occurrences.

This distinction is important:

- A **primary key** prevents duplicate identity in a base table.
- A **query result** may still contain duplicates because joins and projections can produce them.
- `DISTINCT` is not a universal correctness fix. It can hide a faulty join or incorrect data model.

#### No intrinsic row order

This query does not promise a stable order:

```sql
SELECT id, total
FROM orders;
```

The database may return rows in a different order after an index is created, statistics change, vacuum runs, or the execution plan changes.

If order matters, specify it:

```sql
SELECT id, total
FROM orders
ORDER BY created_at DESC, id DESC;
```

The second ordering column is useful because `created_at` may not be unique. A deterministic order needs enough columns to break ties.

**Rule:** Never depend on a table's physical order or on the order you happened to observe in development. Use `ORDER BY` whenever order is part of the requirement.

### 1.4 Atomic values and first normal form

The relational model treats each attribute as containing one value from its domain. This idea is commonly associated with first normal form.

Suppose we store customer phone numbers like this:

| customer_id | phone_numbers |
|---:|---|
| 7 | `+57-300..., +57-310...` |
| 8 | `+41-79...` |

This column is not a good representation if we need to search, validate, count, or independently update phone numbers.

A more relational design is:

**customers**

| id | name |
|---:|---|
| 7 | Acme |
| 8 | Alpine |

**customer_phones**

| id | customer_id | phone_number |
|---:|---:|---|
| 1 | 7 | +57-300... |
| 2 | 7 | +57-310... |
| 3 | 8 | +41-79... |

Now each row represents one phone-number fact.

A common objection is: “But PostgreSQL has arrays and JSON columns. Does that mean they are wrong?”

No. The point is not that arrays or JSON are forbidden. They are useful when the data is genuinely document-shaped, when the application treats the value as a unit, or when the database's JSON/array operators fit the access pattern.

The question is whether the values inside the column need to behave like independently addressable relational facts.

If you regularly need to:

- filter by individual members,
- join each member to another table,
- enforce uniqueness among members,
- update members independently,
- or attach metadata to each member,

then a separate relation is often a better model.

**Design test:** If a value inside a column starts behaving like an entity with its own identity, constraints, relationships, or lifecycle, consider giving it rows in its own table.

A database needs a way to distinguish one row from another and a way to express relationships between rows. Keys provide those mechanisms.

### 1.5 Superkeys and candidate keys

A **superkey** is any set of attributes that uniquely identifies a tuple.

Suppose an employee table contains:

| employee_id | email | national_id | name |
|---:|---|---|---|
| 10 | a@example.com | X-123 | Ana |
| 11 | b@example.com | X-456 | Ben |

If both `employee_id` and `email` are unique, then all of these sets may be superkeys:

- `{employee_id}`
- `{email}`
- `{employee_id, name}`
- `{email, national_id}`
- `{employee_id, email}`

Some superkeys contain unnecessary attributes. A **candidate key** is a minimal superkey: it uniquely identifies a row, and removing any attribute from it means it no longer does so.

Thus `{employee_id}` and `{email}` can be candidate keys, while `{employee_id, name}` is not minimal.

The word *minimal* matters. It does not mean the key with the fewest characters or the smallest numeric value. It means no proper subset still uniquely identifies a row.

### 1.6 Primary keys and alternate keys

A table may have multiple candidate keys. One is selected as the **primary key**. The others are often enforced using `UNIQUE` constraints and are called alternate keys.

Example:

```sql
CREATE TABLE employees (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    national_id TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL
);
```

Here:

- `id` is the chosen primary key.
- `email` and `national_id` are alternate candidate keys.
- The database enforces the uniqueness assumptions.

A primary key is not magical because it is called “primary.” The important properties are uniqueness and non-nullability. The designation gives the schema a conventional, explicit identifier for referencing the row.

### 1.7 Natural keys versus surrogate keys

A **natural key** has meaning in the business domain:

- a national identifier,
- an ISBN,
- a country code,
- a manufacturer's serial number,
- an externally assigned account number.

A **surrogate key** is an identifier created primarily for database identity:

- an integer generated by the database,
- a UUID,
- another opaque identifier.

Why are surrogate keys common?

#### Natural keys can change

An email address can change. A company can change its legal name. A product code may be replaced. If a changing business attribute is the primary key, every reference to it may need to change as well.

#### Natural keys can be semantically loaded

A key should identify a record, not encode a large collection of business assumptions. If the meaning of a key changes, the consequences can spread across the system.

#### Natural keys can be large

A long string key increases the size of foreign keys and indexes. Since indexes are stored structures, a larger key can increase storage and I/O costs.

#### External identifiers may not be globally unique

A serial number may be unique only within a manufacturer. A customer number may be unique only within a company. A multi-tenant system may need a composite uniqueness rule such as `(company_id, customer_number)`.

A common design is therefore:

```sql
CREATE TABLE assets (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    manufacturer_serial TEXT,
    asset_name TEXT NOT NULL,
    UNIQUE (company_id, manufacturer_serial)
);
```

The UUID is the internal identity. The serial number remains a business attribute with a scoped uniqueness rule.

But surrogate keys are not automatically superior in every situation. Natural keys are useful when they are stable, compact, meaningful, and genuinely guaranteed by the domain. The key is to distinguish **identity** from **business attributes**, then choose deliberately.

### 1.8 Foreign keys: relationships enforced by the database

A foreign key says that a value in one table must refer to an existing key in another table.

```sql
CREATE TABLE customers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE orders (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id BIGINT NOT NULL REFERENCES customers(id),
    total NUMERIC(12, 2) NOT NULL
);
```

The foreign key protects a fact:

> Every order's customer reference must identify an existing customer.

Without the constraint, application code might insert an order with `customer_id = 999999` even though no such customer exists.

Why enforce this in the database rather than only in Python?

Because the database is the shared consistency boundary. Data can be written by:

- a Django application,
- a background worker,
- a management command,
- a data import,
- an admin script,
- another service,
- or a human using SQL directly.

If the invariant exists only in one code path, every other writer can violate it.

The database constraint protects the invariant regardless of which application path performs the write.

#### Foreign-key actions

A foreign key also forces a design decision about what happens when the referenced row is deleted or its key changes.

Common actions include:

- `RESTRICT` / `NO ACTION`: prevent a delete or update that would leave invalid references.
- `CASCADE`: propagate deletion or key updates to dependent rows.
- `SET NULL`: remove the reference by setting it to NULL, if allowed.
- `SET DEFAULT`: replace it with a configured default, if that value remains valid.

These actions encode lifecycle rules. `ON DELETE CASCADE` is not merely a convenience: it asserts that the child has no independent lifecycle once the parent is removed.

Be careful with cascading deletes in business systems. Deleting a customer should not necessarily delete invoices, audit history, or legally relevant records.

### 1.9 Constraints are executable domain invariants

Constraints make assumptions explicit and enforceable.

```sql
CREATE TABLE work_orders (
    id UUID PRIMARY KEY,
    status TEXT NOT NULL,
    estimated_cost NUMERIC(12, 2) NOT NULL,
    CHECK (estimated_cost >= 0),
    CHECK (status IN ('draft', 'scheduled', 'in_progress', 'completed', 'cancelled'))
);
```

This schema declares that:

- every work order has a status,
- estimated cost cannot be negative,
- status must belong to the allowed set.

Constraints do not replace all domain logic. A rule such as “a technician must hold a certification valid on the work-order date” may involve several entities and temporal conditions. But whenever an invariant can be expressed reliably as a database constraint, doing so provides a strong final line of defense.

This is the database version of the design principle:

**Make illegal states unrepresentable—or at least make the database reject them.**

#### Important distinction: CHECK and NULL

A SQL `CHECK` constraint generally rejects a row only when the expression is FALSE. If the expression evaluates to UNKNOWN because of NULL, it is not rejected.

Therefore:

```sql
CHECK (estimated_cost >= 0)
```

does not by itself guarantee that `estimated_cost` is present. Combine it with `NOT NULL` when absence is invalid:

```sql
estimated_cost NUMERIC(12, 2) NOT NULL CHECK (estimated_cost >= 0)
```

This is one reason understanding NULL is not optional.

### 1.10 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

The model (Codd, 1970) has one construct: the **relation** — a set of **tuples** (rows), each an assignment of values to named, typed **attributes** (columns). A table *approximates* a relation; the discipline the model asks of you:

- **Each row is a fact.** `orders(id=7, customer=3, total=40)` asserts "order 7, by customer 3, totals 40." A table is a set of true statements; querying is deriving new true statements.
- **Sets, not sequences**: no intrinsic row order (order exists only when you ask — `ORDER BY`), and no duplicate facts (in principle; SQL tables tolerate duplicates unless a key forbids them — one of SQL's deviations from the pure model).
- **Values are atomic** (first normal form is really this): no lists-in-cells; a many-valued fact is many rows in another table.

**Keys, formally.** A **candidate key** is a minimal set of attributes whose values uniquely identify a row — "minimal" meaning no attribute can be dropped. You designate one as the **primary key**; the rest become unique constraints. A **surrogate key** is a generated identifier (serial, UUID) standing in for a *natural key* (attributes with real-world meaning) — the standard practice, because natural keys change and leak semantics. A **foreign key** is the referential-integrity constraint: these values must exist as a key elsewhere; the database — not application discipline — enforces that facts never reference missing facts.

**Constraints are declared invariants**: NOT NULL, UNIQUE, CHECK, FK. This is ACID's C made concrete (and it's why Week 1 calls consistency "arguably your job": the engine defends exactly the invariants you thought to declare). The design stance that follows, which Week 5 will echo at the object level: **make illegal states undeclarable** — every invariant you push into the schema is a class of bug that cannot exist.

---

## 2. Queries as algebra

SQL is a declarative language. You describe the result you want; the database decides how to produce it.

Relational algebra provides a small set of operations for transforming relations into other relations. Thinking in these operations helps you reason about queries independently of syntax.

### 2.1 Selection: choose rows

Selection keeps the tuples that satisfy a predicate.

Relational algebra notation:

`σ status='completed' (work_orders)`

SQL:

```sql
SELECT *
FROM work_orders
WHERE status = 'completed';
```

The operation changes which rows are present, not which columns exist.

A useful mental translation:

- `WHERE` is row filtering.
- It does not summarize.
- It does not change the meaning of a row.

### 2.2 Projection: choose columns

Projection keeps only selected attributes.

Relational algebra:

`π name, email (customers)`

SQL:

```sql
SELECT name, email
FROM customers;
```

In pure relational algebra, projection over a set removes duplicate tuples. SQL normally preserves duplicates unless `DISTINCT` is specified.

That is another example of SQL's bag semantics.

### 2.3 Cartesian product and joins

The Cartesian product of relation A and relation B pairs every row of A with every row of B.

If A has 3 rows and B has 4 rows, the Cartesian product has 12 pairs.

A join is conceptually a Cartesian product followed by a condition that keeps relevant pairs.

For example:

**customers**

| id | name |
|---:|---|
| 1 | Acme |
| 2 | Alpine |

**orders**

| id | customer_id | total |
|---:|---:|---:|
| 100 | 1 | 50 |
| 101 | 1 | 70 |
| 102 | 2 | 90 |

An inner join:

```sql
SELECT c.name, o.id, o.total
FROM customers AS c
JOIN orders AS o
  ON o.customer_id = c.id;
```

produces:

| name | id | total |
|---|---:|---:|
| Acme | 100 | 50 |
| Acme | 101 | 70 |
| Alpine | 102 | 90 |

The join combines facts that share a relationship. It does not magically create one output row per customer. The output cardinality depends on how many matching rows exist.

### 2.4 Join cardinality: the source of many subtle bugs

Suppose you want each customer's total order value.

A tempting query is:

```sql
SELECT c.id, c.name, SUM(o.total)
FROM customers AS c
JOIN orders AS o
  ON o.customer_id = c.id
GROUP BY c.id, c.name;
```

This is correct if `orders` is the only one-to-many relation involved.

Now imagine customers also have multiple support tickets, and you join both:

```sql
SELECT
    c.id,
    SUM(o.total) AS order_total,
    COUNT(t.id) AS ticket_count
FROM customers AS c
LEFT JOIN orders AS o
  ON o.customer_id = c.id
LEFT JOIN tickets AS t
  ON t.customer_id = c.id
GROUP BY c.id;
```

Suppose a customer has 3 orders and 4 tickets. The joined intermediate result may contain 3 × 4 = 12 rows. Each order is repeated four times, and each ticket is repeated three times.

The sums and counts are inflated.

This is called **join multiplication** or a fan-out problem.

#### The reliable pattern: aggregate each relationship first

```sql
WITH order_totals AS (
    SELECT customer_id, SUM(total) AS order_total
    FROM orders
    GROUP BY customer_id
),
ticket_counts AS (
    SELECT customer_id, COUNT(*) AS ticket_count
    FROM tickets
    GROUP BY customer_id
)
SELECT
    c.id,
    c.name,
    COALESCE(o.order_total, 0) AS order_total,
    COALESCE(t.ticket_count, 0) AS ticket_count
FROM customers AS c
LEFT JOIN order_totals AS o
  ON o.customer_id = c.id
LEFT JOIN ticket_counts AS t
  ON t.customer_id = c.id;
```

Each derived relation now has at most one row per customer. Joining them cannot multiply one customer's order rows by their ticket rows.

#### How to diagnose a fan-out bug

Before trusting an aggregate, ask:

1. What is the grain of each input relation? One row per customer? One row per order? One row per ticket?
2. How many matching rows can each join produce?
3. Does the join preserve the grain I intend to aggregate?
4. Should I aggregate before joining?

**Grain** means what one row represents. Being able to state the grain of every table and intermediate query is a powerful SQL skill.

### 2.5 Inner joins and outer joins

An **INNER JOIN** keeps only pairs with a match.

A **LEFT JOIN** keeps every row from the left relation. If there is no matching right-side row, the right-side columns are filled with NULL.

```sql
SELECT c.id, c.name, o.id AS order_id
FROM customers AS c
LEFT JOIN orders AS o
  ON o.customer_id = c.id;
```

This is useful when asking:

> Show all customers, including customers who have never placed an order.

#### The classic LEFT JOIN filtering trap

Consider:

```sql
SELECT c.id, c.name, o.id
FROM customers AS c
LEFT JOIN orders AS o
  ON o.customer_id = c.id
WHERE o.status = 'paid';
```

The unmatched customers have `o.status = NULL`. The predicate `NULL = 'paid'` evaluates to UNKNOWN, and `WHERE` keeps only TRUE rows. The unmatched customers disappear.

The query therefore behaves like an inner join for this condition.

If the requirement is “all customers, with paid orders when they exist,” put the right-side filter in the join condition:

```sql
SELECT c.id, c.name, o.id
FROM customers AS c
LEFT JOIN orders AS o
  ON o.customer_id = c.id
 AND o.status = 'paid';
```

Now the database preserves every customer and only matches paid orders.

The placement of a predicate is not just stylistic. With outer joins, it can change the meaning of the result.

### 2.6 Set operations

SQL supports operations corresponding to union, intersection, and difference.

```sql
SELECT email FROM customers
UNION
SELECT email FROM suppliers;
```

- `UNION` combines results and removes duplicates.
- `UNION ALL` combines results while preserving duplicates.
- `INTERSECT` keeps rows present in both results.
- `EXCEPT` keeps rows from the first result that do not appear in the second.

The queries must return compatible numbers of columns with compatible types.

`UNION ALL` is often cheaper because it does not need to remove duplicates. Use `UNION` only when set semantics are part of the requirement.

### 2.7 Grouping and aggregation

`GROUP BY` partitions rows into groups and calculates a summary for each group.

```sql
SELECT customer_id, COUNT(*) AS order_count, SUM(total) AS revenue
FROM orders
GROUP BY customer_id;
```

The output grain is now one row per customer represented in `orders`.

This is fundamentally different from a window function, which calculates across related rows while retaining the original rows. We will return to that distinction later.

### 2.8 Logical query processing order

A useful conceptual order for a typical SELECT query is:

1. `FROM` and `JOIN`
2. `WHERE`
3. `GROUP BY`
4. `HAVING`
5. `SELECT`
6. `ORDER BY`
7. `LIMIT` / `OFFSET`

This explains why a SELECT alias generally cannot be referenced in `WHERE`:

```sql
SELECT total * 1.19 AS total_with_tax
FROM orders
WHERE total_with_tax > 100;
```

The `WHERE` phase is logically evaluated before the SELECT list defines `total_with_tax`.

Write:

```sql
SELECT total * 1.19 AS total_with_tax
FROM orders
WHERE total * 1.19 > 100;
```

Or place the calculation in a subquery/CTE:

```sql
WITH priced_orders AS (
    SELECT id, total * 1.19 AS total_with_tax
    FROM orders
)
SELECT *
FROM priced_orders
WHERE total_with_tax > 100;
```

This order is a model for understanding semantics, not a promise that the database physically executes each operation in that exact sequence. The optimizer is free to reorder operations when it can preserve the query's meaning.

### 2.9 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Every SQL query is a composition of a few closed operations on relations (**relational algebra** — relations in, relations out, hence arbitrarily composable):

| Algebra | SQL | Meaning |
|---|---|---|
| selection σ | WHERE | keep rows satisfying a predicate |
| projection π | SELECT cols | keep columns |
| join ⋈ | JOIN | combine rows from two relations on a condition |
| union / intersection / difference | UNION / INTERSECT / EXCEPT | set operations |
| grouping + aggregation | GROUP BY + SUM/COUNT/… | partition rows, summarize each part |

**The join, precisely.** A join is a *filtered Cartesian product*: conceptually pair every row of A with every row of B, keep pairs satisfying the condition. An **inner join** keeps only matching pairs. **LEFT OUTER** additionally keeps unmatched left rows, padding the right side with NULL (RIGHT/FULL by symmetry). Two consequences people learn the hard way: joins **multiply** rows when matches aren't unique (join a table to a to-many table and your SUM double-counts — the classic aggregation bug; aggregate first in a subquery/CTE, then join), and a WHERE clause on the right table's columns after a LEFT JOIN silently turns it into an inner join (the NULL-padded rows fail the predicate) — filter in the ON clause instead. The *implementations* of join (nested loop, hash, merge) belong to Foundations 4's planner; the *meaning* is this paragraph.

**Logical evaluation order** (why aliases from SELECT can't be used in WHERE): FROM/JOIN → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT. WHERE filters rows before grouping; HAVING filters groups after.

---

## 3. NULL: three-valued logic

NULL is one of the most important sources of SQL bugs because it does not behave like an ordinary value.

### 3.1 What does NULL mean?

A NULL marker represents missing, unknown, or inapplicable information, depending on the domain.

For example, a `completed_at` field may be NULL because a work order has not yet been completed.

NULL is not the same as:

- zero,
- an empty string,
- false,
- an empty collection,
- the string `"NULL"`.

Those are values. NULL marks the absence of a known value.

One difficulty is that SQL uses the same NULL marker for several possible meanings. The application and schema must make the intended meaning clear.

If the domain needs to distinguish “not provided yet” from “not applicable” from “withheld,” a single nullable column may be insufficient. Separate status fields or explicit domain states may be needed.

### 3.2 Why ordinary comparisons do not work

Suppose:

```sql
SELECT *
FROM work_orders
WHERE completed_at = NULL;
```

This does not find rows with NULL `completed_at`.

Why? Because NULL means the value is unknown. Comparing an unknown value to NULL does not produce TRUE. It produces UNKNOWN.

Use:

```sql
SELECT *
FROM work_orders
WHERE completed_at IS NULL;
```

And:

```sql
SELECT *
FROM work_orders
WHERE completed_at IS NOT NULL;
```

### 3.3 Three truth values

SQL predicates can evaluate to:

- TRUE
- FALSE
- UNKNOWN

A simplified truth table:

| A | NOT A |
|---|---|
| TRUE | FALSE |
| FALSE | TRUE |
| UNKNOWN | UNKNOWN |

For AND:

| A | B | A AND B |
|---|---|---|
| TRUE | TRUE | TRUE |
| TRUE | UNKNOWN | UNKNOWN |
| FALSE | UNKNOWN | FALSE |
| UNKNOWN | UNKNOWN | UNKNOWN |

For OR:

| A | B | A OR B |
|---|---|---|
| TRUE | UNKNOWN | TRUE |
| FALSE | UNKNOWN | UNKNOWN |
| TRUE | FALSE | TRUE |
| FALSE | FALSE | FALSE |

The critical filtering rule:

**WHERE keeps rows for which the predicate is TRUE. FALSE and UNKNOWN are both discarded.**

That one rule explains several common surprises.

### 3.4 The NOT IN trap

Consider:

```sql
SELECT c.*
FROM customers AS c
WHERE c.id NOT IN (
    SELECT o.customer_id
    FROM orders AS o
);
```

If the subquery returns even one NULL, the comparison logic can become UNKNOWN for values that otherwise appear not to match. The result may unexpectedly return no rows.

A safer anti-join pattern is:

```sql
SELECT c.*
FROM customers AS c
WHERE NOT EXISTS (
    SELECT 1
    FROM orders AS o
    WHERE o.customer_id = c.id
);
```

`NOT EXISTS` asks whether there is no matching row. It does not depend on comparing the candidate value against a set containing NULL.

This is a particularly important distinction in production because nullable foreign-key columns and imperfect imported data can make `NOT IN` behave unexpectedly.

### 3.5 Aggregates and NULL

Most SQL aggregate functions ignore NULL inputs.

```sql
SELECT
    COUNT(*) AS all_rows,
    COUNT(completed_at) AS rows_with_completion,
    AVG(duration_minutes) AS average_duration
FROM work_orders;
```

- `COUNT(*)` counts rows.
- `COUNT(completed_at)` counts non-NULL values in that column.
- `AVG(duration_minutes)` averages the non-NULL duration values.

If there are 10 rows but only 6 known durations, `AVG` divides by 6, not 10.

That is often exactly what you want, but it must be intentional. If missing values should be treated as zero, express that explicitly:

```sql
AVG(COALESCE(duration_minutes, 0))
```

Be careful: this changes the meaning of the metric. “Average among records with known duration” and “average after treating unknown duration as zero” are different business questions.

### 3.6 NULL and UNIQUE

In PostgreSQL, a normal UNIQUE constraint treats NULL values as distinct. This means multiple rows can have NULL in a unique column:

```sql
CREATE TABLE external_accounts (
    id BIGINT PRIMARY KEY,
    external_reference TEXT UNIQUE
);
```

Many rows can have `external_reference = NULL`, while non-NULL references must be unique.

PostgreSQL 15 and later also support `NULLS NOT DISTINCT`, which makes NULLs compare as not distinct for the unique constraint:

```sql
CREATE TABLE external_accounts (
    id BIGINT PRIMARY KEY,
    external_reference TEXT UNIQUE NULLS NOT DISTINCT
);
```

Now only one NULL is allowed.

This is database-specific behavior worth knowing when writing portable SQL or designing uniqueness rules.

### 3.7 Should we avoid NULL?

Not categorically.

NULL is appropriate when absence is a real state in the domain. A `completed_at` timestamp is naturally NULL before completion.

But if every work order must have a customer, `customer_id` should be `NOT NULL`.

A useful design process:

1. Ask whether absence is a legitimate state.
2. Identify what absence means.
3. If absence is invalid, use `NOT NULL`.
4. If absence is valid, make every query and application path handle it intentionally.
5. If multiple kinds of absence matter, model them explicitly instead of overloading NULL.

`COALESCE(value, fallback)` is useful, but it should not be used to conceal an unclear data model.

### 3.8 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

NULL is not a value; it is the marked *absence* of one ("unknown"). Comparisons with unknown yield neither true nor false but **UNKNOWN**, and SQL's logic is three-valued: WHERE keeps only rows where the predicate is *true* — UNKNOWN rows are dropped. Everything surprising about NULL follows mechanically:

- `x = NULL` is UNKNOWN for every x — hence `IS [NOT] NULL` exists.
- `NOT IN (subquery)` with one NULL in the subquery returns *no rows* (every comparison contaminated to UNKNOWN) — the classic production mystery; use `NOT EXISTS`.
- Aggregates *ignore* NULLs (`COUNT(col)` counts non-null; `COUNT(*)` counts rows — the difference is a favorite quick question); `AVG` divides by non-null count.
- NULLs and UNIQUE: standard SQL treats NULLs as distinct, so a unique column admits many NULLs (Postgres 15+ offers NULLS NOT DISTINCT).

Design stance: constrain NULL out (`NOT NULL` + defaults) wherever absence isn't a real domain state; where it is, handle it explicitly (`COALESCE`).

---

## 4. Normalization, derived rather than recited

Normalization is often taught as a list of normal forms to memorize. The motivation is more useful than the labels.

The central problem is **redundancy**: storing the same fact in multiple places creates opportunities for those copies to disagree.

### 4.1 A table with too many kinds of facts

Imagine:

| order_id | customer_id | customer_name | customer_city | product_id | product_name | quantity |
|---:|---:|---|---|---:|---|---:|
| 100 | 7 | Acme | Bogotá | 31 | Pump | 2 |
| 101 | 7 | Acme | Bogotá | 45 | Detector | 5 |
| 102 | 9 | Alpine | Bern | 31 | Pump | 1 |

This table contains facts about:

- orders,
- customers,
- products,
- order lines.

The customer name and city repeat for every order. Product names repeat for every order line.

What happens when Acme moves from Bogotá to Medellín?

Every row representing Acme must be updated. If one row is missed, the database now claims Acme lives in two cities.

This is an **update anomaly**.

Other anomalies:

- **Insertion anomaly:** You cannot record a new product until an order exists, even though products should exist independently.
- **Deletion anomaly:** Deleting the only order containing a product may accidentally remove the only stored copy of the product's information.

These anomalies are symptoms of mixing facts with different identities and lifecycles.

### 4.2 Functional dependencies

Normalization uses the concept of a **functional dependency**.

`X → Y` means:

> Whenever two rows agree on the value(s) of X, they must also agree on the value(s) of Y.

For example:

`customer_id → customer_name, customer_city`

If a customer ID determines the customer's name and city, those attributes should not vary between rows with the same customer ID.

Similarly:

`product_id → product_name`

And:

`(order_id, product_id) → quantity`

The last dependency assumes each product appears at most once per order. If an order can contain multiple separate lines for the same product, the key needs a line identifier or another attribute.

Functional dependencies are about the rules of the domain, not just patterns observed in today's data. A dataset where every customer happens to have a different city does not prove that `city → customer_id`.

### 4.3 Decomposing the example

A normalized design could use:

**customers**

| id | name | city |
|---:|---|---|
| 7 | Acme | Bogotá |
| 9 | Alpine | Bern |

**products**

| id | name |
|---:|---|
| 31 | Pump |
| 45 | Detector |

**orders**

| id | customer_id |
|---:|---:|
| 100 | 7 |
| 101 | 7 |
| 102 | 9 |

**order_items**

| order_id | product_id | quantity |
|---:|---:|---:|
| 100 | 31 | 2 |
| 101 | 45 | 5 |
| 102 | 31 | 1 |

Now each kind of fact has a natural home:

- Customer facts live in `customers`.
- Product facts live in `products`.
- Order facts live in `orders`.
- The relationship between an order and a product, including quantity, lives in `order_items`.

This is not merely aesthetic. It makes updates and constraints easier to reason about.

### 4.4 First normal form (1NF)

The practical idea: each attribute contains one value from its intended domain, not a repeating group or a list of independent facts.

Bad design:

```text
order_id | product_ids
---------+------------
100      | "31,45,52"
```

Better:

```text
order_id | product_id
---------+-----------
100      | 31
100      | 45
100      | 52
```

The phrase “atomic value” is relative to the domain. A full address may be stored as one text value if the application treats it as an indivisible value. If the application needs to query postal code, city, and country independently, the address may need a richer structure.

Do not turn 1NF into a simplistic rule that every string must be split into its smallest imaginable pieces.

### 4.5 Second normal form (2NF)

2NF addresses partial dependencies on a composite candidate key.

Suppose:

`order_items(order_id, product_id, product_name, quantity)`

Assume `(order_id, product_id)` is the key.

But:

`product_id → product_name`

The product name depends on only part of the composite key, not on the whole key.

That means product names repeat every time the product appears in a different order.

Move product information into a `products` table:

```text
products(product_id, product_name)
order_items(order_id, product_id, quantity)
```

A subtlety: 2NF is relevant when candidate keys are composite. If all candidate keys consist of a single attribute, there can be no partial dependency on part of a key.

### 4.6 Third normal form (3NF)

3NF removes certain transitive dependencies of non-key attributes on keys.

Imagine:

`orders(order_id, customer_id, customer_city)`

And the domain says:

- `order_id → customer_id`
- `customer_id → customer_city`

Therefore, by transitivity:

- `order_id → customer_city`

But customer city is really a customer fact. Storing it on every order repeats information.

Move it to `customers`.

The familiar slogan is:

> Every non-key attribute depends on the key, the whole key, and nothing but the key.

This is a useful memory aid, but it is not the complete formal definition of 3NF. Formally, for every non-trivial functional dependency `X → A`, either X must be a superkey or A must be a prime attribute (an attribute that belongs to some candidate key).

That nuance matters in advanced database design, especially when candidate keys overlap.

### 4.7 Normalization is about dependencies, not table count

A common mistake is to think that a normalized database simply has many small tables.

That is not the goal.

The goal is to represent facts according to their dependencies so that each fact is maintained in one appropriate place.

A badly decomposed design can be harder to query without improving correctness. A single table can be perfectly reasonable if its attributes describe one coherent fact and satisfy the relevant dependencies.

Normalization is not “split everything.” It is “separate facts when their determinants and lifecycles differ.”

### 4.8 Denormalization: deliberately paying for redundancy

Normalization improves integrity, but a normalized schema may require joins to answer some read-heavy questions.

Sometimes a measured performance problem justifies storing a redundant value.

Examples:

- `orders.total_amount` stores a total derived from order lines.
- A reporting table stores daily revenue per customer.
- A materialized view stores an expensive aggregate.
- A cached counter stores the number of active tasks.

This is **denormalization**: intentionally introducing redundancy for a specific benefit.

But redundancy creates a new responsibility: keeping copies consistent.

For an order total, what happens when:

- a line is added,
- a line is removed,
- quantity changes,
- unit price changes,
- a discount changes,
- a transaction is retried?

Possible maintenance strategies include:

- calculate the value at read time,
- update it transactionally whenever source data changes,
- use a database trigger,
- refresh a materialized view,
- recompute asynchronously and accept bounded staleness.

Each choice has different consistency and operational properties.

**Senior-level rule:** Normalize as the correctness baseline. Denormalize only to solve a measured problem, and document how the redundant data is maintained and what staleness is acceptable.

**See it applied.** `week1_databases/05_schema_triggers_sp.md` §3b takes a page of business requirements and turns it, step by step, into tables, keys and constraints.

### 4.9 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Redundancy is the enemy: the same fact stored twice can be updated once — now the database contradicts itself (update anomaly), and facts can be lost or unrepresentable (deletion/insertion anomalies). Normalization removes redundancy by decomposing tables until **every fact is stored exactly once**.

The tool is the **functional dependency**: X → Y means "X's value determines Y's value" (department_id → department_name). The normal forms are increasingly strict rules about which dependencies a table may contain:

- **1NF**: atomic values (no lists-in-cells).
- **2NF**: no attribute depends on *part* of a composite key. (In `order_items(order_id, product_id, product_name)`, product_name depends on product_id alone — it repeats per order; move it out.)
- **3NF**: no attribute depends on a *non-key* attribute (no transitive dependencies: order → customer_id → customer_city means city is stored per order — move it out). Slogan: *every non-key attribute depends on the key, the whole key, and nothing but the key.*

**Denormalization** is then a *precise* term: deliberately reintroducing a redundancy — for read performance, with the update anomaly consciously accepted and managed (triggers, application discipline, or acceptance of staleness). It's the same trade Foundations 4's LSM section and Week 1's NoSQL section make at larger scales: copies for speed, consistency work to pay for them.

---

## 5. The SQL you must produce cold

Three shapes cover most live SQL questions: aggregate-then-join, top-N-per-group, and anti-join. Practice them until you can derive them from the business question.

### 5.1 Aggregate then join

Question:

> For every customer who has placed at least one order, show the number of orders and the total amount.

```sql
SELECT
    c.id,
    c.name,
    o.order_count,
    o.order_total
FROM customers AS c
JOIN (
    SELECT
        customer_id,
        COUNT(*) AS order_count,
        SUM(total) AS order_total
    FROM orders
    GROUP BY customer_id
) AS o
  ON o.customer_id = c.id;
```

Why this works:

1. The inner query groups orders by customer.
2. It produces one row per customer with orders.
3. The outer query joins those summaries to customers.
4. Since the summary has one row per customer, it does not multiply customer rows.

If you need customers with zero orders too, use `LEFT JOIN` and `COALESCE`:

```sql
SELECT
    c.id,
    c.name,
    COALESCE(o.order_count, 0) AS order_count,
    COALESCE(o.order_total, 0) AS order_total
FROM customers AS c
LEFT JOIN (
    SELECT
        customer_id,
        COUNT(*) AS order_count,
        SUM(total) AS order_total
    FROM orders
    GROUP BY customer_id
) AS o
  ON o.customer_id = c.id;
```

### 5.2 Top N rows per group with window functions

Question:

> Return the three highest-paid employees in each department.

A normal `GROUP BY` cannot solve this because it collapses each department to a summary. We need to rank individual employees while preserving their rows.

```sql
WITH ranked_employees AS (
    SELECT
        id,
        name,
        department_id,
        salary,
        ROW_NUMBER() OVER (
            PARTITION BY department_id
            ORDER BY salary DESC, id
        ) AS position
    FROM employees
)
SELECT *
FROM ranked_employees
WHERE position <= 3;
```

The window function is evaluated for each row in a partition:

- `PARTITION BY department_id` creates an independent ranking group per department.
- `ORDER BY salary DESC, id` defines the order inside each group.
- `ROW_NUMBER()` assigns a unique sequential number to each row.

The `id` tie-breaker makes the result deterministic when employees have equal salaries.

#### ROW_NUMBER, RANK, and DENSE_RANK

Suppose salaries are:

| Employee | Salary |
|---|---:|
| A | 100 |
| B | 90 |
| C | 90 |
| D | 80 |

Results:

| Employee | ROW_NUMBER | RANK | DENSE_RANK |
|---|---:|---:|---:|
| A | 1 | 1 | 1 |
| B | 2 | 2 | 2 |
| C | 3 | 2 | 2 |
| D | 4 | 4 | 3 |

- `ROW_NUMBER()` gives every row a unique position.
- `RANK()` gives ties the same rank and leaves gaps afterward.
- `DENSE_RANK()` gives ties the same rank without gaps.

The business requirement determines which function is correct.

If “top three employees” means exactly three employees at most, `ROW_NUMBER` is usually appropriate.

If “top three salary ranks, including everyone tied at the third rank” is required, `RANK` or `DENSE_RANK` may be appropriate depending on the meaning of rank.

### 5.3 Window functions versus GROUP BY

`GROUP BY` reduces the number of rows.

```sql
SELECT department_id, AVG(salary)
FROM employees
GROUP BY department_id;
```

The result has one row per department.

A window function adds a value while preserving the rows:

```sql
SELECT
    id,
    name,
    department_id,
    salary,
    AVG(salary) OVER (
        PARTITION BY department_id
    ) AS department_average
FROM employees;
```

Now every employee remains in the output, with the department average attached.

This distinction is fundamental:

- Use `GROUP BY` when you want summaries.
- Use window functions when you want row-level detail plus calculations over related rows.

### 5.4 LAG and LEAD

Window functions can compare a row to a previous or next row.

For example, daily revenue changes:

```sql
WITH daily_revenue AS (
    SELECT
        created_at::date AS day,
        SUM(total) AS revenue
    FROM orders
    GROUP BY created_at::date
)
SELECT
    day,
    revenue,
    LAG(revenue) OVER (ORDER BY day) AS previous_day_revenue,
    revenue - LAG(revenue) OVER (ORDER BY day) AS change
FROM daily_revenue
ORDER BY day;
```

`LAG` retrieves a value from a preceding row in the window order. `LEAD` looks forward.

This is useful for:

- day-over-day changes,
- comparing current and previous status events,
- detecting gaps,
- calculating time-series deltas.

Be aware that missing calendar dates are not automatically generated. If there are no orders on Tuesday, the query may jump from Monday to Wednesday. If the business question requires every calendar day, generate a date series and left join the aggregates to it.

### 5.5 Running totals and window frames

```sql
SELECT
    account_id,
    created_at,
    amount,
    SUM(amount) OVER (
        PARTITION BY account_id
        ORDER BY created_at, id
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS running_balance
FROM transactions;
```

The frame defines which rows contribute to the calculation for the current row.

The explicit `ROWS` frame and deterministic ordering help make the intended behavior clear. Default frames can have peer-group behavior that surprises people when ordering values are tied.

### 5.6 Anti-joins: finding records with no related row

Question:

> Find customers who have never placed an order.

```sql
SELECT c.*
FROM customers AS c
WHERE NOT EXISTS (
    SELECT 1
    FROM orders AS o
    WHERE o.customer_id = c.id
);
```

This is an anti-join: return left-side rows for which no matching right-side row exists.

An alternative is a LEFT JOIN and NULL test:

```sql
SELECT c.*
FROM customers AS c
LEFT JOIN orders AS o
  ON o.customer_id = c.id
WHERE o.id IS NULL;
```

Both can be correct. `NOT EXISTS` often communicates the intent more directly and avoids the NULL issue associated with `NOT IN`.

### 5.7 CTEs: naming intermediate relations

A Common Table Expression gives a name to a query result:

```sql
WITH customer_totals AS (
    SELECT customer_id, SUM(total) AS revenue
    FROM orders
    GROUP BY customer_id
)
SELECT *
FROM customer_totals
WHERE revenue > 10000;
```

CTEs can improve readability by turning a large query into named steps.

They can also support recursive queries:

```sql
WITH RECURSIVE descendants AS (
    SELECT id, parent_id, name, 0 AS depth
    FROM categories
    WHERE id = 10

    UNION ALL

    SELECT c.id, c.parent_id, c.name, d.depth + 1
    FROM categories AS c
    JOIN descendants AS d
      ON c.parent_id = d.id
)
SELECT *
FROM descendants
ORDER BY depth, id;
```

This walks a hierarchy from a starting category through its descendants.

#### Are CTEs optimization fences?

Historically, PostgreSQL versions before 12 commonly materialized CTEs, which could prevent some optimizations across the CTE boundary.

Since PostgreSQL 12, eligible CTEs are generally inlined by default. `MATERIALIZED` and `NOT MATERIALIZED` can influence the behavior.

The practical lesson is not to memorize “CTEs are slow” or “CTEs are always free.” Inspect the plan and understand the behavior of the database version you use.

### 5.8 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Sixty percent of live SQL rounds is this shape — top-N-per-group, aggregation with a join, or a window comparison:

```sql
-- Aggregate-then-join (avoids join-multiplication):
SELECT c.name, o.cnt, o.total
FROM customers c
JOIN (SELECT customer_id, COUNT(*) AS cnt, SUM(total) AS total
      FROM orders GROUP BY customer_id) o
  ON o.customer_id = c.id;

-- Window functions: rank within groups without collapsing rows
SELECT name, department, salary,
       RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS r
FROM employees;          -- wrap in a subquery, WHERE r <= 3 → top-3 per dept

-- Anti-join (rows with no match) — NULL-safe, planner-friendly:
SELECT c.* FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

**Window functions** deserve their standard definition: aggregate-like computations over a *window* of rows related to the current row (`PARTITION BY` splits, `ORDER BY` orders within, ROWS/RANGE frames bound), **without collapsing rows** — GROUP BY summarizes away detail; windows annotate it. RANK/DENSE_RANK/ROW_NUMBER (know the tie-behavior differences), LAG/LEAD (previous/next row — day-over-day deltas), running SUM OVER (ORDER BY …).

**CTEs** (`WITH name AS (...)`) name subqueries for readability and recursion (`WITH RECURSIVE` walks trees/graphs — org charts, category trees: the SQL costume of Week 6's traversals). Since Postgres 12 CTEs inline by default (the old "optimization fence" folklore is stale — saying so is a currency signal).

---

## 6. Using it from Python, correctly

A database schema and SQL query are only part of the system. Application code decides when queries run, how values are passed, and how multiple changes form a transaction.

### 6.1 Parameterize values; never construct SQL by string concatenation

Unsafe:

```python
email = request.GET["email"]

sql = (
    "SELECT id, name FROM customers "
    f"WHERE email = '{email}'"
)
cursor.execute(sql)
```

If the value contains SQL syntax, it can change the structure of the query. This is the basis of SQL injection.

Safe with a DB-API driver such as psycopg:

```python
email = request.GET["email"]

cursor.execute(
    "SELECT id, name FROM customers WHERE email = %s",
    (email,),
)
```

The placeholder syntax is driver-specific. Psycopg uses `%s` placeholders even for values that are not strings. Other drivers may use `?` or named placeholders.

The important property is that SQL structure and user-supplied values are sent separately.

#### Parameters are for values, not arbitrary SQL syntax

You generally cannot parameterize a table name or column name as if it were a value:

```python
cursor.execute("SELECT * FROM %s", (table_name,))  # not valid identifier substitution
```

If a query needs a dynamic identifier, use the driver's safe identifier-composition API or a strict allowlist. Never insert arbitrary user input into SQL syntax.

### 6.2 Transactions are units of work

Suppose creating a work order requires:

1. inserting the work order,
2. reserving a technician,
3. writing an audit event.

If step 2 fails, should step 1 remain committed? Often not. These writes form one logical operation and should succeed or fail together.

Conceptually:

```python
with connection:
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO work_orders (...) VALUES (...)",
            (...,),
        )
        cursor.execute(
            "UPDATE technicians SET assigned = TRUE WHERE id = %s",
            (technician_id,),
        )
        cursor.execute(
            "INSERT INTO audit_events (...) VALUES (...)",
            (...,),
        )
```

With psycopg's connection context manager, successful exit commits and an exception triggers rollback. Exact behavior should be checked against the driver and version in use.

A transaction is not merely a wrapper around SQL statements. It defines a consistency boundary.

#### Keep transactions appropriately short

Long-running transactions can:

- hold locks,
- increase contention,
- retain old MVCC row versions,
- delay vacuum cleanup,
- increase the chance of deadlocks,
- make operational recovery harder.

Do not keep a transaction open while waiting for a human, calling a slow external API, or performing unrelated long-running work.

A useful design is:

1. validate and prepare as much as possible before opening the transaction,
2. open a transaction,
3. perform the related database changes,
4. commit,
5. perform independent external work afterward, using an outbox or other reliable coordination pattern when necessary.

### 6.3 Autocommit and explicit transaction boundaries

In autocommit mode, each statement is committed independently unless an explicit transaction is started.

This can be convenient for isolated statements, but it is dangerous when several writes must be atomic.

For example:

```python
cursor.execute("INSERT INTO orders (...) VALUES (...)")
cursor.execute("INSERT INTO order_items (...) VALUES (...)")
```

If each statement autocommits independently, the order may exist without its line items if the second statement fails.

The correct transaction boundary should reflect the business operation, not merely the number of SQL statements.

### 6.4 ORMs are query generators

An ORM does not remove relational algebra. It generates SQL on your behalf.

For example, in Django:

```python
orders = Order.objects.filter(status="paid")
```

is a request to construct a relational query with a predicate.

A relationship access such as:

```python
for order in orders:
    print(order.customer.name)
```

may trigger additional queries if the related customer was not loaded already.

This is the N+1 query problem:

- one query retrieves N orders,
- then one query per order retrieves its customer,
- total: 1 + N queries.

For a foreign-key relationship, Django's `select_related` commonly uses a SQL join:

```python
orders = (
    Order.objects
    .filter(status="paid")
    .select_related("customer")
)
```

For many-to-many or reverse foreign-key collections, `prefetch_related` commonly performs additional queries and combines results in Python:

```python
orders = (
    Order.objects
    .filter(status="paid")
    .prefetch_related("items")
)
```

The important point is not to memorize ORM methods in isolation. Understand the SQL shape they generate:

- Is it one query or many?
- Does it join a one-to-one or many-to-one relation?
- Can the join multiply rows?
- Is it loading columns the application does not need?
- Is it filtering in the database or filtering in Python?
- Does the query preserve the intended result grain?

Senior engineers should be comfortable inspecting generated SQL and using `EXPLAIN` when performance matters.

### 6.5 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Three rules bridge this chapter to application code, each expanded later: **parameterize always** (`cur.execute(sql, (arg,))` — the injection story of Week 7 (OWASP A05:2025, Injection) starts with string-built SQL); **transactions are explicit units** (group related writes; in psycopg the connection context manages commit/rollback; autocommit means every statement is its own transaction); **ORMs generate this chapter** (Week 1/tooling: the N+1 problem is a loop of σ's that should have been one ⋈; `select_related` *is* a join; lazy loading is deferred algebra — you can now read what the ORM emits and know if it's reasonable).

---

## 7. Common misconceptions

**❌ “A table is just a spreadsheet.”** A table is a representation of a relation: a set-like collection of facts with attributes and constraints. SQL adds practical behavior such as duplicate-preserving query results.

**❌ “Rows are returned in insertion order.”** No. Only `ORDER BY` establishes a result order.

**❌ “A primary key must be an integer.”** No. It can be a UUID, a natural key, or a composite key. Integer surrogate keys are common, not mandatory.

**❌ “A foreign key is only documentation.”** No. It is an executable integrity constraint enforced by the database.

**❌ “A JOIN returns one row per left-side row.”** Only if the matching relationship is at most one-to-one from the left side. One-to-many matches multiply rows.

**❌ “LEFT JOIN means unmatched left rows always remain.”** They remain only if later predicates do not filter them out. A WHERE condition on a NULL-padded right-side column often removes them.

**❌ “NULL equals NULL.”** Ordinary equality involving NULL evaluates to UNKNOWN. Use `IS NULL` or `IS NOT NULL` for NULL tests.

**❌ “NOT IN and NOT EXISTS are interchangeable.”** They are not always equivalent when NULL can appear in the subquery result. `NOT EXISTS` is usually the safer anti-join expression.

**❌ “GROUP BY and window functions are basically the same.”** Both can aggregate, but GROUP BY collapses rows into groups. Window functions annotate rows while preserving them.

**❌ “Normalization means more joins, so it is bad for performance.”** Normalization is primarily about correctness and avoiding anomalies. Joins are a normal part of relational querying and can be efficient with appropriate indexes and plans. Denormalize when measurement justifies the trade.

**❌ “A CTE is always materialized.”** Not in modern PostgreSQL by default for eligible CTEs. Understand the database version and inspect the plan.

**❌ “The ORM makes SQL knowledge unnecessary.”** The ORM generates SQL. Understanding relational operations lets you predict N+1 queries, fan-out, unnecessary joins, and poor query shapes.

---

## 8. Labs

Use PostgreSQL if available. Create a small disposable database and run the exercises. The purpose is to observe semantics, not to build a production application.

### 8.1 Set behavior versus bag behavior

```sql
CREATE TEMP TABLE departments (
    employee_id INT,
    department TEXT
);

INSERT INTO departments VALUES
(1, 'Engineering'),
(2, 'Engineering'),
(3, 'Operations'),
(4, 'Engineering');

SELECT department FROM departments;
SELECT DISTINCT department FROM departments;
```

Questions:

1. Why can the first query return duplicate department names?
2. Why does the second remove them?
3. Does either query promise a particular order?

### 8.2 Join multiplication

```sql
CREATE TEMP TABLE customers_demo (
    id INT PRIMARY KEY,
    name TEXT
);

CREATE TEMP TABLE orders_demo (
    id INT PRIMARY KEY,
    customer_id INT,
    total NUMERIC(10, 2)
);

CREATE TEMP TABLE tickets_demo (
    id INT PRIMARY KEY,
    customer_id INT
);

INSERT INTO customers_demo VALUES (1, 'Acme');
INSERT INTO orders_demo VALUES
(10, 1, 100),
(11, 1, 200);

INSERT INTO tickets_demo VALUES
(20, 1),
(21, 1),
(22, 1);
```

Run:

```sql
SELECT
    c.id,
    SUM(o.total) AS total_orders,
    COUNT(t.id) AS ticket_count
FROM customers_demo AS c
LEFT JOIN orders_demo AS o
  ON o.customer_id = c.id
LEFT JOIN tickets_demo AS t
  ON t.customer_id = c.id
GROUP BY c.id;
```

Then fix it by aggregating orders and tickets separately before joining.

Questions:

1. How many intermediate joined rows are produced for Acme?
2. Why is the order total inflated?
3. What is the grain of each pre-aggregated result?

### 8.3 LEFT JOIN and predicate placement

Create one customer with no orders and one with a paid order.

Compare:

```sql
SELECT c.id, o.id
FROM customers_demo AS c
LEFT JOIN orders_demo AS o
  ON o.customer_id = c.id
WHERE o.total > 0;
```

with:

```sql
SELECT c.id, o.id
FROM customers_demo AS c
LEFT JOIN orders_demo AS o
  ON o.customer_id = c.id
 AND o.total > 0;
```

Explain why the output differs.

### 8.4 NULL logic

```sql
CREATE TEMP TABLE nullable_values (
    value INT
);

INSERT INTO nullable_values VALUES (1), (2), (NULL);

SELECT value, value = NULL AS equals_null
FROM nullable_values;

SELECT value
FROM nullable_values
WHERE value IS NULL;
```

Then test `NOT IN`:

```sql
SELECT 1
WHERE 1 NOT IN (2, NULL);
```

Compare with:

```sql
SELECT 1
WHERE NOT EXISTS (
    SELECT 1
    FROM (VALUES (2), (NULL)) AS candidates(value)
    WHERE candidates.value = 1
);
```

Explain the difference.

### 8.5 Window functions

```sql
CREATE TEMP TABLE employee_demo (
    id INT,
    department TEXT,
    name TEXT,
    salary INT
);

INSERT INTO employee_demo VALUES
(1, 'Engineering', 'Ana', 100),
(2, 'Engineering', 'Ben', 90),
(3, 'Engineering', 'Cam', 90),
(4, 'Engineering', 'Dee', 80),
(5, 'Operations', 'Eli', 95);

SELECT
    name,
    department,
    salary,
    ROW_NUMBER() OVER (
        PARTITION BY department
        ORDER BY salary DESC, id
    ) AS row_num,
    RANK() OVER (
        PARTITION BY department
        ORDER BY salary DESC
    ) AS salary_rank,
    DENSE_RANK() OVER (
        PARTITION BY department
        ORDER BY salary DESC
    ) AS dense_salary_rank
FROM employee_demo;
```

Explain the tie behavior and write a query for the top two distinct salary ranks per department.

### 8.6 Normalization by dependency

Start with:

```text
order_id, customer_id, customer_name, customer_city,
product_id, product_name, quantity
```

Assume:

- `order_id → customer_id`
- `customer_id → customer_name, customer_city`
- `product_id → product_name`
- `(order_id, product_id) → quantity`

Tasks:

1. Identify the likely key of the original relation.
2. Identify partial and transitive dependencies.
3. Decompose the relation into tables.
4. State the primary and foreign keys.
5. Explain which update, insertion, and deletion anomalies the decomposition prevents.

### 8.7 Inspect ORM-generated SQL

In a Django project, compare:

```python
orders = Order.objects.filter(status="paid")

for order in orders:
    print(order.customer.name)
```

with:

```python
orders = (
    Order.objects
    .filter(status="paid")
    .select_related("customer")
)

for order in orders:
    print(order.customer.name)
```

Use Django's query logging or the database query panel to observe the number of queries. Explain which relational operation `select_related` introduces.

---

## 9. Twelve principles to keep

Keep these principles available when designing schemas or reading SQL:

1. **A row is a fact.** Decide exactly what one row represents.
2. **A relation has no inherent order.** Use ORDER BY when order matters.
3. **Keys establish identity.** Candidate keys are minimal unique identifiers; a primary key is the chosen one.
4. **Constraints defend invariants.** Put integrity rules in the database when they can be expressed there.
5. **A join combines matching facts.** It can multiply rows; always reason about cardinality and grain.
6. **WHERE keeps only TRUE.** FALSE and UNKNOWN are discarded.
7. **NULL is not an ordinary value.** Use IS NULL and understand three-valued logic.
8. **Normalization separates facts by dependency.** It prevents contradictory copies and data anomalies.
9. **Denormalization buys a read advantage with a consistency cost.** Make that cost explicit.
10. **GROUP BY summarizes; windows annotate.** Choose based on whether row-level detail must remain.
11. **SQL is what the ORM generates.** Inspect it when correctness or performance is uncertain.
12. **Transactions represent business consistency boundaries.** Group related writes and keep the transaction short.

---

## 10. Self-check

1. What is a relation, formally? What three disciplines does "rows are facts in a set" impose?
2. Define candidate/primary/surrogate/natural/foreign key. Why do surrogate keys win in practice?
3. Name the algebra operations behind WHERE, SELECT-columns, JOIN, GROUP BY. Why does closure (relations in → relations out) matter?
4. Define inner and left join via the filtered Cartesian product. Reproduce both classic join bugs and their fixes.
5. Recite the logical evaluation order and one error it explains.
6. Why does `NOT IN` with a NULL return nothing, mechanically? `COUNT(*)` vs `COUNT(col)`?
7. Define functional dependency; state 1/2/3NF each in one sentence with a violation example; state the 3NF slogan.
8. Define denormalization precisely — what do you accept, and what must you then manage?
9. Write top-3-per-department from memory. GROUP BY vs window functions in one sentence.
10. The three Python-bridge rules, and what the ORM is really generating.

<details markdown="1"><summary><strong>20 quick questions for a second pass</strong></summary>

Answer these without looking back:

1. What is a relation, formally? How does SQL differ from pure relational theory?
2. Why is row order not guaranteed?
3. What is the difference between a superkey and a candidate key?
4. Why might a system use a UUID primary key while retaining a unique natural identifier?
5. What does a foreign key guarantee, and why is application-only validation weaker?
6. What are selection and projection? Which SQL clauses correspond to them?
7. Why is a join conceptually a filtered Cartesian product?
8. What does “grain” mean, and how does it help detect join multiplication?
9. Why can a WHERE predicate on the right side of a LEFT JOIN remove unmatched rows?
10. What are TRUE, FALSE, and UNKNOWN? Which values does WHERE retain?
11. Why is `NOT EXISTS` usually safer than `NOT IN` when NULLs are possible?
12. What is the difference between `COUNT(*)` and `COUNT(column)`?
13. What is a functional dependency?
14. What anomalies does normalization prevent?
15. What is the difference between 2NF and 3NF?
16. What consistency responsibility do you accept when denormalizing?
17. When should you use a window function instead of GROUP BY?
18. How do ROW_NUMBER, RANK, and DENSE_RANK differ?
19. Why are CTEs useful, and why is “CTEs are always materialized” outdated for modern PostgreSQL?
20. How does understanding relational algebra help you diagnose ORM performance problems?

</details>

### 10.1 Interview practice — answer aloud, then open

<details markdown="1"><summary><strong>What is the relational model?</strong></summary>

> The relational model represents data as relations: sets of tuples assigning values to named attributes. It separates the logical representation of facts from their physical storage. SQL is based on the model but differs in practical details, notably by allowing duplicate rows in query results unless DISTINCT is requested.

</details>

<details markdown="1"><summary><strong>What is the difference between a candidate key and a primary key?</strong></summary>

> A candidate key is a minimal set of attributes that uniquely identifies a tuple. A table can have several candidate keys. The primary key is the candidate key selected as the table's main identifier; other candidate keys can be enforced as unique constraints.

</details>

<details markdown="1"><summary><strong>Why use a surrogate key?</strong></summary>

> Surrogate keys separate internal identity from business attributes that may change, be large, or have limited uniqueness scope. They make references stable and often compact. I still preserve natural uniqueness rules with UNIQUE constraints because using a surrogate key must not discard business invariants.

</details>

<details markdown="1"><summary><strong>What does a foreign key guarantee?</strong></summary>

> It guarantees referential integrity: a non-NULL foreign-key value must match a referenced key, subject to the constraint's configuration. It protects the relationship regardless of which application or process writes the data.

</details>

<details markdown="1"><summary><strong>Why can joining two one-to-many relationships inflate aggregates?</strong></summary>

> The join produces combinations of matching rows. If a customer has three orders and four tickets, joining both relationships can produce twelve rows. Each order is repeated four times and each ticket three times. Aggregate each relationship to the intended grain before joining, or otherwise design the query to avoid fan-out.

</details>

<details markdown="1"><summary><strong>Why can a LEFT JOIN behave like an INNER JOIN?</strong></summary>

> A LEFT JOIN preserves unmatched left rows by filling right-side columns with NULL. If a WHERE predicate requires a right-side value, those rows evaluate to FALSE or UNKNOWN and are removed. Put the right-side filter in the ON clause when unmatched left rows must remain.

</details>

<details markdown="1"><summary><strong>Explain NULL and three-valued logic.</strong></summary>

> NULL represents missing or unknown information, not an ordinary value. Comparisons involving NULL generally produce UNKNOWN. WHERE retains only TRUE, so UNKNOWN rows are filtered out. This explains why IS NULL is required, why NOT IN can fail when the subquery contains NULL, and why COUNT(column) differs from COUNT(*).

</details>

<details markdown="1"><summary><strong>What problem does normalization solve?</strong></summary>

> It reduces redundant storage of facts that depend on different keys. Redundancy creates update, insertion, and deletion anomalies. Functional dependencies help identify which attributes belong together. Normalization decomposes the schema so each fact is maintained in an appropriate place.

</details>

<details markdown="1"><summary><strong>Explain 1NF, 2NF, and 3NF.</strong></summary>

> 1NF requires values to be represented atomically relative to their domains. 2NF removes partial dependencies of non-prime attributes on part of a candidate key, which matters for composite keys. 3NF removes certain transitive dependencies; formally, for every non-trivial dependency X → A, X is a superkey or A is prime.

</details>

<details markdown="1"><summary><strong>When would you denormalize?</strong></summary>

> When a measured read-performance or access-pattern requirement justifies a specific redundancy. I would define how the redundant value is maintained—transactionally, by trigger, materialized-view refresh, or asynchronous process—and document the consistency and staleness guarantees.

</details>

<details markdown="1"><summary><strong>GROUP BY versus window functions?</strong></summary>

> GROUP BY collapses input rows into one row per group. Window functions calculate over related rows but preserve the original row-level detail, allowing rankings, running totals, and previous/next-row comparisons.

</details>

<details markdown="1"><summary><strong>How do you find customers with no orders?</strong></summary>

> I would normally use NOT EXISTS with a correlated subquery. It expresses the anti-join directly and avoids the NULL pitfalls of NOT IN.

</details>

<details markdown="1"><summary><strong>What is the N+1 problem?</strong></summary>

> The application executes one query to load a collection and then another query for each related object. It is often caused by lazy relationship loading. In Django, select_related can join single-valued relationships, while prefetch_related commonly performs additional queries and combines the results in Python.

</details>

<details markdown="1"><summary><strong>How do you decide whether to solve a query problem in SQL or Python?</strong></summary>

> If the operation is filtering, joining, grouping, sorting, or aggregating data stored in the database, I generally want the database to perform it close to the data. Python is appropriate for application behavior and transformations that are not naturally relational. Pulling large datasets into Python just to filter or join them usually wastes network, memory, and database/application resources.

</details>

### 10.2 The interview answer

**Q: "How do you decide what your schema should look like?"**
→ "I start from facts: each table holds one kind of fact, stated once — that's normalization to 3NF, driven by functional dependencies, and it buys me update integrity by construction. I push every invariant I can into declared constraints — not null, unique, checks, foreign keys — because an invariant in the schema is a bug class removed, the same 'make illegal states unrepresentable' idea I apply in domain code. Keys: surrogate primary keys, natural keys as unique constraints. Then, and only then, I denormalize *by measurement*: where a read path demonstrably hurts, I introduce a specific redundancy — a materialized rollup, a cached count — and name the mechanism that keeps it honest. Schema-first, constraints-as-invariants, denormalization-as-exception is the order."

<details markdown="1"><summary><strong>The longer version — grain, cardinality and access patterns included</strong></summary>

> I start by identifying the facts the system needs to represent and the grain of each fact: what exactly does one row mean? Then I identify candidate keys and functional dependencies. I separate facts that have different determinants or lifecycles, usually aiming for a normalized design around 3NF. I choose stable internal identifiers where useful, but preserve business uniqueness with explicit constraints. I add foreign keys, NOT NULL, UNIQUE, and CHECK constraints so the database protects invariants regardless of which application path writes the data.
>
> I then derive the important queries from real access patterns and inspect their expected cardinality. I pay particular attention to one-to-many joins, aggregate fan-out, NULL behavior, and whether a query should preserve row-level detail or summarize it. I use the ORM as a query-generation tool, not as a reason to ignore SQL.
>
> Finally, I denormalize only when measurement shows that a read path needs it. For every redundant value, I define the maintenance mechanism and the consistency guarantee. My default is normalized facts and database-enforced invariants; denormalization is a deliberate optimization with an explicit operational cost.

</details>
