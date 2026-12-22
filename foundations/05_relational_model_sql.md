# Foundations 5 — The Relational Model and SQL, From Scratch

> Week 1 assumes you can *read* SQL; this chapter makes sure you could have *invented* it: what a relation actually is, what keys and constraints mean formally, what a join computes, why NULL behaves strangely, and where normalization's rules come from. With Foundations 4 you know how it's stored; here is what it *means*.

---

## 1. The relational model: sets of facts

The model (Codd, 1970) has one construct: the **relation** — a set of **tuples** (rows), each an assignment of values to named, typed **attributes** (columns). A table *approximates* a relation; the discipline the model asks of you:

- **Each row is a fact.** `orders(id=7, customer=3, total=40)` asserts "order 7, by customer 3, totals 40." A table is a set of true statements; querying is deriving new true statements.
- **Sets, not sequences**: no intrinsic row order (order exists only when you ask — `ORDER BY`), and no duplicate facts (in principle; SQL tables tolerate duplicates unless a key forbids them — one of SQL's deviations from the pure model).
- **Values are atomic** (first normal form is really this): no lists-in-cells; a many-valued fact is many rows in another table.

**Keys, formally.** A **candidate key** is a minimal set of attributes whose values uniquely identify a row — "minimal" meaning no attribute can be dropped. You designate one as the **primary key**; the rest become unique constraints. A **surrogate key** is a generated identifier (serial, UUID) standing in for a *natural key* (attributes with real-world meaning) — the standard practice, because natural keys change and leak semantics. A **foreign key** is the referential-integrity constraint: these values must exist as a key elsewhere; the database — not application discipline — enforces that facts never reference missing facts.

**Constraints are declared invariants**: NOT NULL, UNIQUE, CHECK, FK. This is ACID's C made concrete (and it's why Week 1 calls consistency "arguably your job": the engine defends exactly the invariants you thought to declare). The design stance that follows, which Week 5 will echo at the object level: **make illegal states undeclarable** — every invariant you push into the schema is a class of bug that cannot exist.

---

## 2. Queries as algebra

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

NULL is not a value; it is the marked *absence* of one ("unknown"). Comparisons with unknown yield neither true nor false but **UNKNOWN**, and SQL's logic is three-valued: WHERE keeps only rows where the predicate is *true* — UNKNOWN rows are dropped. Everything surprising about NULL follows mechanically:

- `x = NULL` is UNKNOWN for every x — hence `IS [NOT] NULL` exists.
- `NOT IN (subquery)` with one NULL in the subquery returns *no rows* (every comparison contaminated to UNKNOWN) — the classic production mystery; use `NOT EXISTS`.
- Aggregates *ignore* NULLs (`COUNT(col)` counts non-null; `COUNT(*)` counts rows — the difference is a favorite quick question); `AVG` divides by non-null count.
- NULLs and UNIQUE: standard SQL treats NULLs as distinct, so a unique column admits many NULLs (Postgres 15+ offers NULLS NOT DISTINCT).

Design stance: constrain NULL out (`NOT NULL` + defaults) wherever absence isn't a real domain state; where it is, handle it explicitly (`COALESCE`).

---

## 4. Normalization, derived rather than recited

Redundancy is the enemy: the same fact stored twice can be updated once — now the database contradicts itself (update anomaly), and facts can be lost or unrepresentable (deletion/insertion anomalies). Normalization removes redundancy by decomposing tables until **every fact is stored exactly once**.

The tool is the **functional dependency**: X → Y means "X's value determines Y's value" (department_id → department_name). The normal forms are increasingly strict rules about which dependencies a table may contain:

- **1NF**: atomic values (no lists-in-cells).
- **2NF**: no attribute depends on *part* of a composite key. (In `order_items(order_id, product_id, product_name)`, product_name depends on product_id alone — it repeats per order; move it out.)
- **3NF**: no attribute depends on a *non-key* attribute (no transitive dependencies: order → customer_id → customer_city means city is stored per order — move it out). Slogan: *every non-key attribute depends on the key, the whole key, and nothing but the key.*

**Denormalization** is then a *precise* term: deliberately reintroducing a redundancy — for read performance, with the update anomaly consciously accepted and managed (triggers, application discipline, or acceptance of staleness). It's the same trade Foundations 4's LSM section and Week 1's NoSQL section make at larger scales: copies for speed, consistency work to pay for them.

---

## 5. The SQL you must produce cold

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

Three rules bridge this chapter to application code, each expanded later: **parameterize always** (`cur.execute(sql, (arg,))` — the injection story of Week 7 (OWASP A05:2025, Injection) starts with string-built SQL); **transactions are explicit units** (group related writes; in psycopg the connection context manages commit/rollback; autocommit means every statement is its own transaction); **ORMs generate this chapter** (Week 1/tooling: the N+1 problem is a loop of σ's that should have been one ⋈; `select_related` *is* a join; lazy loading is deferred algebra — you can now read what the ORM emits and know if it's reasonable).

---

## 7. Self-check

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

**Q: "How do you decide what your schema should look like?"**
→ "I start from facts: each table holds one kind of fact, stated once — that's normalization to 3NF, driven by functional dependencies, and it buys me update integrity by construction. I push every invariant I can into declared constraints — not null, unique, checks, foreign keys — because an invariant in the schema is a bug class removed, the same 'make illegal states unrepresentable' idea I apply in domain code. Keys: surrogate primary keys, natural keys as unique constraints. Then, and only then, I denormalize *by measurement*: where a read path demonstrably hurts, I introduce a specific redundancy — a materialized rollup, a cached count — and name the mechanism that keeps it honest. Schema-first, constraints-as-invariants, denormalization-as-exception is the order."
