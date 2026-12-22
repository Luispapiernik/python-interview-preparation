# Day 4 — EXPLAIN and ANALYZE

> **The interviewer wrote this one down by name:** *"PostgreSQL: explain & analyze."* Expect to be handed a query plan and asked to read it aloud. This file makes that a strength.

---

## 1. EXPLAIN vs EXPLAIN ANALYZE — get this right first

| Command | What it does |
|---|---|
| `EXPLAIN q` | Shows the planner's **chosen plan and its estimates**. Does *not* run the query. |
| `EXPLAIN ANALYZE q` | **Actually executes** the query and reports real row counts and timings alongside the estimates. |

**The trap:** `EXPLAIN ANALYZE` on an `UPDATE`/`DELETE`/`INSERT` **performs the write.** Wrap it:

```sql
BEGIN;
EXPLAIN ANALYZE UPDATE orders SET status='x' WHERE id=1;
ROLLBACK;
```

Getting caught by this in production is a rite of passage. Mentioning it unprompted signals you've been there. The second danger: `EXPLAIN ANALYZE` runs the query **to completion** — the 40-minute report really takes 40 minutes and really loads the server. On production, try plain `EXPLAIN` first, add `SET statement_timeout`, or analyze on a replica.

**The form you should always use:**

```sql
EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT TEXT) SELECT ...;
```

- `ANALYZE` — real execution stats
- `BUFFERS` — **cache hits vs disk reads.** This is the option most people skip and it's often where the answer is. (Since Postgres 18, `EXPLAIN ANALYZE` includes buffer counts by default.)
- `VERBOSE` — output column lists, schema-qualified names
- `SETTINGS` (PG 12+) — non-default planner settings, useful when a plan differs between environments
- `WAL` (PG 13+) — WAL generated, for write-heavy analysis

---

## 2. How to read a plan

**Plans are trees, read inside-out and bottom-up.** The most indented node executes first; its parent consumes its output.

```
Sort  (cost=1250.00..1275.00 rows=10000 width=48) (actual time=45.2..47.1 rows=9998 loops=1)
  Sort Key: o.created_at DESC
  Sort Method: quicksort  Memory: 1105kB
  ->  Hash Join  (cost=340.00..980.00 rows=10000 width=48) (actual time=8.1..38.4 rows=9998 loops=1)
        Hash Cond: (o.customer_id = c.id)
        ->  Seq Scan on orders o  (cost=0.00..520.00 rows=20000 width=32) (actual time=0.01..12.3 rows=20000 loops=1)
        ->  Hash  (cost=215.00..215.00 rows=10000 width=16) (actual time=7.9..7.9 rows=10000 loops=1)
              ->  Seq Scan on customers c  (cost=0.00..215.00 rows=10000 width=16) (actual time=0.01..3.2 rows=10000 loops=1)
Planning Time: 0.31 ms
Execution Time: 48.9 ms
```

Order of execution: seq scan customers → build hash → seq scan orders → probe hash → sort.

### Decoding the numbers

```
(cost=340.00..980.00 rows=10000 width=48) (actual time=8.1..38.4 rows=9998 loops=1)
      ^startup  ^total    ^est rows  ^bytes        ^first row ^last row  ^real rows  ^times run
```

| Field | Meaning |
|---|---|
| **cost=A..B** | A = startup cost (before first row emitted), B = total cost. **Arbitrary units**, not milliseconds — relative to `seq_page_cost = 1.0`. |
| **rows** (in `cost=`) | The planner's *estimate* |
| **actual time=A..B** | Real milliseconds: A to first row, B to last row |
| **rows** (in `actual`) | The *real* row count |
| **loops** | How many times this node ran |

### 🔑 The three things to look at first

**1. Estimated rows vs actual rows.** This is the number one diagnostic.

```
rows=100 ... actual rows=2500000
```

A misestimate of 4+ orders of magnitude means the planner chose its whole strategy on bad information. **Cause is almost always stale statistics or correlated columns.** Fix: `ANALYZE table;` or raise the sample size:

```sql
ALTER TABLE orders ALTER COLUMN status SET STATISTICS 1000;  -- default 100
ANALYZE orders;

-- For correlated columns (planner assumes independence and multiplies selectivities):
CREATE STATISTICS orders_corr (dependencies, ndistinct)
  ON tenant_id, status FROM orders;
ANALYZE orders;
```

That extended-statistics feature is a genuinely senior thing to know. The classic case: `WHERE city = 'Medellín' AND country = 'Colombia'` — the planner multiplies the two selectivities as if independent and badly underestimates.

**2. `actual time` × `loops`.** **The time shown is per loop, not total.** A node showing `actual time=0.05..0.06 loops=500000` consumed ~30 seconds, not 0.06 ms. This trips up most candidates.

**3. `Buffers:`.** `shared hit` = served from cache. `shared read` = went to disk. A plan with a small row count but enormous `read` counts is I/O-bound, and no amount of query rewriting fixes a working set that doesn't fit in `shared_buffers`.

---

## 3. Node types you must recognise

### Scan nodes

| Node | Meaning | When it's right / wrong |
|---|---|---|
| **Seq Scan** | Read the whole table | Correct for small tables or low-selectivity predicates. Wrong when you expected an index and got this — check §5 of Day 3. |
| **Index Scan** | Walk the index, then fetch each row from the heap | Good for high selectivity. Expensive per row (random I/O). |
| **Index Only Scan** | Answer entirely from the index | Best case. Watch `Heap Fetches:` — nonzero means stale visibility map, run `VACUUM`. |
| **Bitmap Heap Scan** | Build a bitmap of matching pages, then read heap in **physical order** | The planner's middle ground: too many rows for index scan, too few for seq scan. Turns random I/O into sequential. Usually a good sign. |
| **Bitmap Index Scan** | Feeds the above; can combine multiple indexes with `BitmapAnd`/`BitmapOr` | This is how Postgres uses two indexes for one query. |

### Join nodes — **the highest-value thing on this page**

| Join | Algorithm | Best when | Cost |
|---|---|---|---|
| **Nested Loop** | For each outer row, scan inner | Outer side is *tiny*, inner side is indexed | O(n × m) — **catastrophic if the outer estimate is wrong** |
| **Hash Join** | Build hash table on smaller side, probe with larger | Large, unsorted, equality join | Needs memory; spills to disk if over `work_mem` |
| **Merge Join** | Sort both sides, walk in lockstep | Both inputs already sorted (e.g. by index) | Sort cost if not pre-sorted |

> 🎯 **The classic production failure, and a great story to tell:** the planner estimates 5 rows on the outer side, picks a Nested Loop, and the real count is 500,000. Now you have 500,000 index lookups instead of one hash build. The plan looks reasonable; the query takes 40 minutes. **The fix is fixing the estimate — `ANALYZE`, extended statistics, or rewriting the predicate — not forcing a join type.**

### Other nodes

- **Sort** — check `Sort Method:`. `quicksort  Memory: NkB` is in-memory (good). **`external merge  Disk: NkB` means it spilled to disk — raise `work_mem`.**
- **HashAggregate / GroupAggregate** — the latter requires sorted input
- **Gather / Gather Merge** — parallel workers. Check `Workers Launched` vs `Workers Planned`; fewer launched means you hit `max_parallel_workers`.
- **Materialize** — caches a subplan's output for reuse
- **Memoize** (PG 14+) — caches inner-side results in a nested loop; big win on skewed joins
- **CTE Scan** — see §4
- **SubPlan** — often a correlated subquery running per outer row. Frequently rewritable as a join.

---

## 4. The CTE optimization-fence change (a great "do you keep current?" answer)

**Before Postgres 12:** every `WITH` clause was an **optimization fence** — always materialized, never inlined, predicates never pushed down. People used `WITH` as a deliberate planner hint.

**Postgres 12 and later:** CTEs referenced exactly once and free of side effects are **inlined by default**. You control it explicitly:

```sql
WITH x AS MATERIALIZED     (SELECT ...)  -- force the old fence behaviour
WITH x AS NOT MATERIALIZED (SELECT ...)  -- force inlining
```

If you ever hear "CTEs are always slow in Postgres," that advice expired in 2019.

> **Current-version answer (Postgres 18, September 2025):** asynchronous I/O for sequential scans, bitmap heap scans and vacuum; native `uuidv7()` for time-ordered keys; skip scan on multicolumn B-tree indexes; virtual generated columns by default; `OLD`/`NEW` in `RETURNING`; and buffer counts in every `EXPLAIN ANALYZE`. Postgres 19 is due around the end of 2026. One sentence of this is enough to show you keep up.

### Prepared statements: generic vs custom plans

Drivers and ORMs often send **prepared statements** (`WHERE merchant_id = $1`). For the first five executions Postgres plans with the actual parameter value (a **custom plan**). After that it compares against a **generic plan** — one plan for any value, built from average statistics — and switches to it if it isn't estimated to be worse. That's usually a CPU saving, but with **skewed data** it bites: a generic plan that suits the typical merchant (100 payments) is terrible for the one merchant with 5 million, and the query that was fast in testing becomes slow only for your biggest customer.

Diagnose by comparing `EXPLAIN EXECUTE stmt(<hot value>)` against a cold value; fix per session or role with `SET plan_cache_mode = force_custom_plan` (or `force_generic_plan` to reproduce the problem). psycopg 3 prepares a statement automatically after it has run five times on a connection (`prepare_threshold`), so this happens in Python apps even if you never wrote `PREPARE`.

---

## 5. Worked example — a slow query, diagnosed

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.name, count(*) AS order_count
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE o.created_at > now() - interval '7 days'
  AND c.region = 'LATAM'
GROUP BY c.name;
```

**Bad plan:**
```
HashAggregate  (actual time=41230.1..41235.0 rows=8421 loops=1)
  ->  Nested Loop  (actual time=0.3..40890.2 rows=1204331 loops=1)
        ->  Seq Scan on customers c  (actual time=0.1..95.4 rows=48210 loops=1)
              Filter: (region = 'LATAM'::text)
              Rows Removed by Filter: 951790
        ->  Index Scan using idx_orders_cust on orders o
              (cost=..) (actual time=0.28..0.83 rows=25 loops=48210)
              Index Cond: (customer_id = c.id)
              Filter: (created_at > (now() - '7 days'::interval))
              Rows Removed by Filter: 1180
Planning Time: 0.4 ms
Execution Time: 41236.8 ms
```

**Read it out loud like this — this is the skill being tested:**

1. **41 seconds. The Nested Loop owns nearly all of it** (40.9s of 41.2s).
2. **The inner side ran 48,210 times** (`loops=48210`). Per-loop cost is only 0.83 ms, which looks harmless — but 48,210 × 0.83 ms ≈ 40 seconds. *The `loops` multiplier is the whole story.*
3. **The inner scan is discarding almost everything it fetches:** `rows=25` kept, `Rows Removed by Filter: 1180`. So it reads ~1,205 rows per loop to keep 25. The index on `customer_id` alone can't apply the date predicate.
4. **The outer Seq Scan is also wasteful:** 48,210 kept, 951,790 removed. No index on `region`.

**Two fixes, in priority order:**

```sql
-- 1. Let the inner scan apply both predicates from the index
CREATE INDEX idx_orders_cust_created ON orders (customer_id, created_at);

-- 2. Make the outer side selective
CREATE INDEX idx_customers_region ON customers (region);
ANALYZE customers; ANALYZE orders;
```

With `(customer_id, created_at)` the date filter becomes an index condition rather than a post-filter, so the inner loop fetches 25 rows instead of 1,205 — and with better estimates the planner will likely switch to a Hash Join entirely.

**Result: ~41s → ~200ms.**

### The same thing as a repeatable procedure

When a query is slow:

1. Capture the exact SQL and representative parameter values.
2. Run `EXPLAIN (ANALYZE, BUFFERS)` in a safe environment; remember that `ANALYZE` executes the query.
3. Find the most expensive nodes and examine their actual rows, loops, and buffers.
4. Compare estimated rows with actual rows.
5. Determine whether the problem is too many rows, too many pages, repeated work, sorting, hashing, or lock/wait time outside the plan.
6. Check whether the predicates match existing index definitions.
7. Check statistics and data distribution.
8. Change one thing at a time and measure again.

Do not start by forcing a particular join algorithm or disabling sequential scans. First understand why the optimizer chose the plan it did.

---

## 6. Where to find the slow queries in the first place

`EXPLAIN` tells you *why* a query is slow. `pg_stat_statements` tells you *which* query to look at.

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;   -- needs shared_preload_libraries

-- Highest total time = biggest win, even if each call is fast
SELECT substring(query, 1, 80) AS query,
       calls,
       round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2)  AS mean_ms,
       rows
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;
```

> **Say this:** "I optimise by total time, not mean time. A 5 ms query called 2 million times is a bigger problem than a 30-second report that runs nightly, and people consistently look at the wrong one."

**`auto_explain`** closes the loop: loaded via `shared_preload_libraries`, with `auto_explain.log_min_duration = '500ms'` it writes the plan of every slow statement to the server log — the plan *as it ran in production*, with production parameters, which is often different from what you get by re-running it by hand.

Also useful:

```sql
-- Currently running long queries
SELECT pid, now()-query_start AS duration, state, substring(query,1,60)
FROM pg_stat_activity
WHERE state != 'idle' AND now()-query_start > interval '5 seconds'
ORDER BY duration DESC;

-- Blocking chains
SELECT pid, pg_blocking_pids(pid), substring(query,1,60)
FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;

-- Seq scans on large tables → missing index candidates
SELECT relname, seq_scan, seq_tup_read, idx_scan
FROM pg_stat_user_tables
WHERE seq_scan > 0 ORDER BY seq_tup_read DESC LIMIT 10;
```

---

## 7. Lab

Use the 2M-row `orders` table from Day 3.

1. Run a join query with **no** indexes. Save the plan.
2. Add indexes one at a time; re-plan after each. Note which node types change.
3. Force a bad plan to see the difference — `SET enable_hashjoin = off;` then re-run. **This is a diagnostic tool, never a production fix.**
4. Trigger a disk sort: `SET work_mem = '64kB';` then `ORDER BY` a large result. Find `external merge  Disk:` in the output. Raise `work_mem` and watch it become `quicksort  Memory:`.
5. Save plans with `python harness/explain_diff.py capture before "…"` (practice harness) and compare before/after; optionally paste one into explain.dalibo.com for a visual tree.
6. **Rehearsal:** pick one plan and explain it out loud in English in under 60 seconds, following the §5 structure — total time, dominant node, loops multiplier, rows removed, fix.

---

## 8. 🎯 Interview answers

**Q: "How do you debug a slow query?"**

> "I work top-down. First, find *which* query — `pg_stat_statements` sorted by total execution time, not mean, because a 5 ms query called two million times matters more than a slow nightly report.
>
> Then `EXPLAIN (ANALYZE, BUFFERS)` on it. I look at three things in order. **One:** estimated rows versus actual rows — if those differ by orders of magnitude, the planner made every downstream decision on bad information, and the fix is statistics, not the query. **Two:** the `loops` count, because reported times are per-loop; a node at 0.8 ms with 50,000 loops is 40 seconds. **Three:** `Buffers` — `shared read` versus `shared hit` tells me whether I'm I/O bound, in which case query rewriting won't save me.
>
> Common findings: a Nested Loop chosen from a bad estimate that should have been a Hash Join; a `Rows Removed by Filter` count showing the index gets me to the right table but not the right rows, meaning I need a composite index; or a Sort spilling to disk with `external merge`, which is a `work_mem` problem.
>
> The thing I'm careful about is treating `enable_nestloop = off` as a fix. That's a diagnostic — it confirms the hypothesis. The actual fix is making the estimate correct."

**Q: "What's the difference between EXPLAIN and EXPLAIN ANALYZE?"** → Estimates vs. real execution. And ANALYZE actually runs the query, so wrap DML in a transaction and roll back.

**Q: "The plan says cost=1200. Is that milliseconds?"** → No. Arbitrary units relative to `seq_page_cost = 1.0`, only meaningful for comparing plans of the same query.

**Q: "When is a Seq Scan the right choice?"** → Small tables, or predicates matching more than ~5–10% of rows, where sequential I/O beats per-row random access. The planner is usually right; verify the estimate before overriding it.

---

## 9. Self-check

1. Two dangers of running `EXPLAIN ANALYZE` in production.
2. In `(actual time=0.28..0.83 rows=25 loops=48210)`, how much total time did this node consume?
3. Estimated rows 100, actual 2.5M — what do you do?
4. Difference between Index Scan, Index Only Scan, and Bitmap Heap Scan.
5. When does Nested Loop beat Hash Join, and what makes it catastrophic?
6. What does `Rows Removed by Filter` tell you about your indexes?
7. What does `Sort Method: external merge  Disk: 24000kB` mean and how do you fix it?
8. Why sort `pg_stat_statements` by total time rather than mean?
9. What changed about CTEs in Postgres 12?
10. A query is fast for most merchants but slow for your biggest one, only from the application. What's a likely cause and how do you confirm it?

**Tomorrow: normalization, constraints, and triggers — triggers were marked as a failed item on your scorecard.**
