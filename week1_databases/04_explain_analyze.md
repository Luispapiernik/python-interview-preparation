# Day 4 — EXPLAIN and ANALYZE

> **The interviewer wrote this one down by name:** *"PostgreSQL: explain & analyze."* Expect to be handed a query plan and asked to read it aloud. This file makes that a strength.

**What you need before you start.** From `foundations/04_database_internals.md` §2: tables and indexes are stored in 8 KB *pages*, and pages are cached in memory. From `week1_databases/03_indexes.md`: what an index scan and a bitmap scan do. This chapter starts plan reading from zero and explains every field.

**Which version, and are the plans real?** The output format is that of PostgreSQL 18 and 19. Older versions print fewer lines (the differences are marked). The plans are illustrative: costs and page counts were calculated with PostgreSQL's cost formulas for the lab tables, and times are typical of a laptop. Yours will differ in the digits and should agree in the shape.

---

## 1. EXPLAIN vs EXPLAIN ANALYZE — get this right first

### 1.1 The problem: SQL doesn't say how

A dashboard query takes 12 seconds in production and 5 ms on your laptop. The SQL text is the same in both places. Reading it again won't help, because SQL describes *what* you want and not *how* to get it.

The *how* is decided by the **planner** (also called the optimizer), a component of PostgreSQL. For each query it considers several ways to get the same result: read the table or use an index, join in this order or that one. It estimates the cost of each way and picks the cheapest. The result is the **query plan** (or execution plan). `EXPLAIN` shows it to you.

### 1.2 The two commands

| Command | What it does |
|---|---|
| `EXPLAIN q` | Shows the planner's **chosen plan and its estimates**. Does *not* run the query. |
| `EXPLAIN ANALYZE q` | **Actually executes** the query and reports real row counts and timings alongside the estimates. |

You need both numbers. The estimates tell you *why* the planner chose this plan. The real numbers tell you *whether it was right*.

⚠️ `ANALYZE` has two unrelated meanings. `EXPLAIN ANALYZE SELECT …` runs a query and measures it. `ANALYZE orders;` as a command of its own collects statistics about a table (§2.10).

### 1.3 The dangers in production

**The trap:** `EXPLAIN ANALYZE` on an `UPDATE`/`DELETE`/`INSERT` **performs the write.** Wrap it:

```sql
BEGIN;
EXPLAIN ANALYZE UPDATE orders SET status='x' WHERE id=1;
ROLLBACK;
```

Mentioning it unprompted shows that you know the tool from practice. The `ROLLBACK` undoes the data change. It does not undo everything: the locks were held until the rollback, sequence numbers that were consumed stay consumed, and the dead row versions remain until vacuum removes them. For an update of one million rows, that matters.

**The second danger:** `EXPLAIN ANALYZE` runs the query **to completion**. The 40-minute report really takes 40 minutes and really loads the server. On production:

1. Try plain `EXPLAIN` first. It costs a few milliseconds.
2. Set a limit before you measure: `SET statement_timeout = '30s';`. The server then cancels any statement in your session after 30 seconds. (You get an error and no plan, but also no incident.)
3. Or measure on a replica. A read-only copy has the same data and statistics, but its cache content differs.

**A smaller effect:** measuring costs time. PostgreSQL reads the clock before and after each row in each node. A query with millions of cheap rows can look noticeably slower under `EXPLAIN ANALYZE` than it is. `EXPLAIN (ANALYZE, TIMING OFF)` keeps the row counts and the total time and skips the clock per node.

### 1.4 The options

**The form you should always use:**

```sql
EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT TEXT) SELECT ...;
```

- `ANALYZE`: real execution statistics.
- `BUFFERS`: how many 8 KB pages were touched, and **cache hits vs disk reads.** This is the option most people skip and it's often where the answer is (§2.7). Since PostgreSQL 18, `EXPLAIN ANALYZE` includes it by default. Write it anyway: it does no harm, and you may be on an older server.
- `VERBOSE`: adds the output columns of each node and the schema names. Useful to see that a node carries 40 columns when you need two. Leave it out for a first look.
- `FORMAT TEXT` is the default. `FORMAT JSON` is for tools.
- `SETTINGS` (PG 12+): lists planner settings that differ from their defaults. Use it when the same query has different plans in two environments.
- `WAL` (PG 13+): how much write-ahead log the statement produced. Use it for slow writes.
- `GENERIC_PLAN` (PG 16+, without `ANALYZE`): explains a query that contains `$1` placeholders, as copied from a log (§4.3).
- `IO` (PG 19+): details about asynchronous reads.

### 1.5 The section in one minute

`EXPLAIN` shows the plan the planner chose and its estimates, without running the query. `EXPLAIN ANALYZE` runs it and adds real times and row counts. So a write is really performed: wrap it in `BEGIN … ROLLBACK`. And a slow query really runs to the end: use `statement_timeout` or a replica. Always add `BUFFERS`.

---

## 2. How to read a plan

### 2.1 A plan is a tree of small machines

A plan is made of **nodes**. Each node does one job and produces rows: read a table, filter, sort, join two inputs. The rows of one node are the input of the node above it.

```text
              Sort                ← gives the final rows to the client
                │
            Hash Join             ← combines two inputs
             /      \
    Seq Scan        Hash          ← prepares a lookup table
    on orders         │
                  Seq Scan
                  on customers    ← reads pages
```

`EXPLAIN` prints this tree as indented text. `->` starts a node, and its children are the nodes indented one level deeper. **Plans are read inside-out and bottom-up**: the most indented nodes touch the data, and each parent consumes its children's output.

**One refinement that explains many plans.** Execution is driven from the top. A parent asks its child for *one row at a time*. So most nodes run interleaved, as a pipeline, and not one after the other. Two kinds of nodes behave differently:

- **Streaming nodes** pass on each row immediately: scans, `Nested Loop`, `Limit`.
- **Blocking nodes** must read *all* their input before they can return the first row: `Sort`, `Hash`, `HashAggregate`.

This is why `LIMIT 10` makes some plans fast and others not. Over an index scan, the pipeline stops after ten rows. Over a `Sort`, all rows were read before the first one came out.

### 2.2 One node, field by field

The smallest plan has one node. The table has 2 million rows (the lab table of Day 3):

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE tenant_id = 7;
```

```text
 Seq Scan on orders  (cost=0.00..41820.00 rows=40000 width=38) (actual time=0.018..121.400 rows=40052.00 loops=1)
   Filter: (tenant_id = 7)
   Rows Removed by Filter: 1959948
   Buffers: shared hit=16820
 Planning Time: 0.090 ms
 Execution Time: 122.900 ms
```

`Seq Scan on orders` is the job: read every page of `orders`. Then come two pairs of parentheses. The first contains **estimates**, made before the query ran. The second contains **measurements**.

```text
(cost=0.00..41820.00 rows=40000 width=38) (actual time=0.018..121.400 rows=40052.00 loops=1)
      │     │        │          │                      │      │       │             │
      │     │        │          │                      │      │       │             └ how often the node ran
      │     │        │          │                      │      │       └ rows it really returned
      │     │        │          │                      │      └ ms until its last row
      │     │        │          │                      └ ms until its first row
      │     │        │          └ estimated bytes per row
      │     │        └ estimated rows returned
      │     └ total cost: until the last row
      └ startup cost: before the first row
```

**Where does 41,820 come from?** You can calculate it. The planner knows that the table has 16,820 pages and 2,000,000 rows, and it uses these constants:

```text
seq_page_cost      1.0      reading one page in sequence
random_page_cost   4.0      reading one page at a random position
cpu_tuple_cost     0.01     processing one row
cpu_operator_cost  0.0025   evaluating one condition on one row

pages    16,820 × 1.0                       =  16,820
rows  2,000,000 × 0.01                      =  20,000
filter 2,000,000 × 0.0025                   =   5,000
                                               ───────
                                               41,820
```

So cost is an **arbitrary unit**: "one sequential page read = 1". It isn't milliseconds and it isn't money. It exists for one purpose: comparing plans *of the same query*. The planner chose the plan with the lowest total.

**The other lines:**

- `Filter` is a condition checked on each row *after* it was read. `Rows Removed by Filter: 1959948` rows were read and thrown away. That is 98% waste, and the first hint of a missing index.
- `Buffers: shared hit=16820` says how many pages were accessed (§2.7).
- `Planning Time` is the time to choose the plan. `Execution Time` is the time to run it, without sending the result over the network.

### 2.3 Costs and times include the children

A node's cost, time and buffers include everything below it. To find out what a node costs *by itself*, subtract its children.

```text
 Limit  (cost=42884.39..42884.44 rows=20 width=38) (actual time=128.300..128.306 rows=20.00 loops=1)
   ->  Sort  (cost=42884.39..42984.39 rows=40000 width=38) (actual time=128.299..128.302 rows=20.00 loops=1)
         Sort Key: created_at DESC
         Sort Method: top-N heapsort  Memory: 27kB
         ->  Seq Scan on orders  (cost=0.00..41820.00 rows=40000 width=38) (actual time=0.020..121.900 rows=40052.00 loops=1)
               Filter: (tenant_id = 7)
               Rows Removed by Filter: 1959948
```

The `Limit` says 128.3 ms, the `Sort` 128.3 ms, the `Seq Scan` 121.9 ms. They don't add up to 378 ms. The scan took 121.9 ms, the sort 128.3 − 121.9 = 6.4 ms, the limit almost nothing. The scan is the problem.

The startup numbers show the blocking behaviour. The scan's first row comes after 0.02 ms, but the sort's first row comes after 128.299 ms: it had to see all 40,052 rows first.

### 2.4 A tree with a join, step by step

```sql
SELECT o.id, o.total, o.created_at, c.name
FROM orders o JOIN customers c ON o.customer_id = c.id
WHERE c.country = 'CH'
ORDER BY o.created_at DESC;
```

This example uses small tables: 20,000 orders and 10,000 customers, half of them in Switzerland. The `Buffers` lines are left out to keep it short.

```text
 Sort  (cost=1478.89..1503.89 rows=10000 width=48) (actual time=17.100..17.700 rows=9998.00 loops=1)
   Sort Key: o.created_at DESC
   Sort Method: quicksort  Memory: 1105kB
   ->  Hash Join  (cost=271.50..814.50 rows=10000 width=48) (actual time=2.300..12.400 rows=9998.00 loops=1)
         Hash Cond: (o.customer_id = c.id)
         ->  Seq Scan on orders o  (cost=0.00..368.00 rows=20000 width=32) (actual time=0.010..2.900 rows=20000.00 loops=1)
         ->  Hash  (cost=209.00..209.00 rows=5000 width=24) (actual time=2.200..2.200 rows=5001.00 loops=1)
               Buckets: 8192  Batches: 1  Memory Usage: 338kB
               ->  Seq Scan on customers c  (cost=0.00..209.00 rows=5000 width=24) (actual time=0.010..1.400 rows=5001.00 loops=1)
                     Filter: (country = 'CH'::text)
                     Rows Removed by Filter: 4999
 Planning Time: 0.310 ms
 Execution Time: 18.300 ms
```

What happens, in order:

1. **Seq Scan on customers** reads all 10,000 customers and keeps 5,001.
2. **Hash** puts them into a **hash table** in memory: a lookup structure that finds a customer by `id` in one step, like a Python `dict`. It is a blocking node.
3. **Seq Scan on orders** starts now and delivers the orders one at a time.
4. **Hash Join** looks up the `customer_id` of each order in the hash table. If it is there, the joined row goes up. 9,998 of 20,000 orders match.
5. **Sort** collects all 9,998 rows, sorts them and returns them.

**The time each node used itself:**

| Node | Its time | Minus children | Own time |
|---|---|---|---|
| Seq Scan customers | 1.4 | — | 1.4 ms |
| Hash | 2.2 | 1.4 | 0.8 ms |
| Seq Scan orders | 2.9 | — | 2.9 ms |
| Hash Join | 12.4 | 2.9 + 2.2 | 7.3 ms |
| Sort | 17.7 | 12.4 | 5.3 ms |

All estimates are close to reality (10,000 and 9,998), and no time is wasted anywhere. This is a healthy plan.

### 2.5 Decoding the numbers

| Field | Meaning |
|---|---|
| **cost=A..B** | A = startup cost (before the first row is returned), B = total cost if all rows are read. **Arbitrary units**, not milliseconds, relative to `seq_page_cost = 1.0`. |
| **rows** (in `cost=`) | The planner's *estimate* of the rows this node returns, per execution |
| **width** | Estimated average size of a returned row in bytes. Rows × width is the memory a sort or hash needs, so `SELECT *` makes them larger. |
| **actual time=A..B** | Real milliseconds: A to the first row, B to the last row. **Average per loop.** |
| **rows** (in `actual`) | The *real* row count, **average per loop**. Since PostgreSQL 18 it has two decimals (`rows=0.35`), because an average is often not a whole number. |
| **loops** | How many times this node ran |
| **(never executed)** | The node was planned but not needed, for example because the other side of the join was empty |

Under a `Limit`, a node may show far fewer actual rows than estimated. That isn't an error of the estimate: the node was stopped early.

### 2.6 The `loops` multiplier

A nested loop runs its second child once for every row of the first. The plan prints that child only once, with averages:

```text
 Nested Loop  (actual time=0.030..41.800 rows=20031.00 loops=1)
   ->  Seq Scan on customers c  (actual time=0.010..9.100 rows=1002.00 loops=1)
         Filter: (city = 'Bern'::text)
   ->  Index Scan using idx_orders_customer on orders o  (actual time=0.004..0.030 rows=19.99 loops=1002)
         Index Cond: (customer_id = c.id)
```

The index scan shows 0.030 ms. It ran 1,002 times: 0.030 × 1,002 ≈ 30 ms. It returned 19.99 rows on average: 19.99 × 1,002 ≈ 20,030 rows in total.

**Total time of a node = second time number × loops. Total rows = rows × loops.** This is the most common reading error. The number that looks smallest on the page can be the whole problem.

`Buffers`, `Rows Removed by Filter` and `Index Searches` behave differently: `Buffers` and `Index Searches` are totals over all loops, and `Rows Removed by Filter` is an average per loop.

**Parallel plans use `loops` too**, but there it means *processes working at the same time*. `Parallel Seq Scan … (actual time=0.02..48.00 rows=666666.67 loops=3)` means three processes, each reading about 667,000 rows in 48 ms, side by side. Multiply the rows (2 million). Don't multiply the time: the wall clock shows about 48 ms.

### 2.7 Buffers: how many pages, and from where

A **buffer** is one 8 KB page in PostgreSQL's cache, which is called *shared buffers*. The line counts page accesses:

```text
Buffers: shared hit=1204 read=15616 dirtied=12 written=3, temp read=1310 written=1315
```

| Word | Meaning |
|---|---|
| `shared hit` | The page was already in PostgreSQL's cache |
| `shared read` | It was not, and PostgreSQL asked the operating system for it. It may come from the disk or from the operating system's own cache; the plan can't tell. |
| `dirtied` | Pages this query changed for the first time since they were last written |
| `written` | Pages this query had to write out itself, to make room in the cache |
| `temp read/written` | Temporary files, because a sort or a hash didn't fit in memory |

Pages × 8 KB is the volume: 16,820 pages are 131 MB.

**Why this is the most trustworthy number.** Time changes from run to run: the first run reads from disk, the second finds everything in the cache. The number of pages (`hit + read`) stays almost the same. If a new index reduces 16,820 pages to 23, the improvement is real, whatever the clock says on your laptop.

**How to use it.** Compare pages with rows returned. 23 pages for 20 rows is good. 16,820 pages for 20 rows means the query reads what it doesn't need. And if `read` is high in every run, the data you use doesn't fit in the cache: either read fewer pages (index, fewer columns, less history) or add memory.

To see the time spent on reads, switch on `track_io_timing` (`SET track_io_timing = on;`, superuser). The plan then adds a line such as `I/O Timings: shared read=812.400` in milliseconds.

### 2.8 Every other line you'll meet

| Line | Meaning | What to do with it |
|---|---|---|
| `Index Cond` | The condition used to *seek* in the index | This is the good kind: other entries were not read |
| `Filter` | A condition checked after the row was read | With many `Rows Removed by Filter`: could this condition be part of the index? |
| `Recheck Cond` | In a bitmap heap scan: the condition to check again if the bitmap remembered only pages | Normal; it is printed even if no recheck was needed |
| `Heap Blocks: exact=777` | The bitmap knew the exact rows on 777 pages | Fine |
| `Heap Blocks: … lossy=9000` | The bitmap outgrew `work_mem` and kept only page numbers, so all rows on those pages were checked again | Raise `work_mem`, or select fewer rows |
| `Heap Fetches: 38211` | In an index-only scan: rows that needed a visit to the table | `VACUUM` the table (`week1_databases/03_indexes.md` §4.3) |
| `Index Searches: 51` | How many times the scan descended the index (PG 18+) | High for `IN` lists, skip scans and nested loops |
| `Sort Method: quicksort  Memory: 1105kB` | Sorted in memory | Fine |
| `Sort Method: top-N heapsort` | Kept only the best N rows while reading, because of a `LIMIT` | Cheap memory, but all input was read |
| `Sort Method: external merge  Disk: 10480kB` | Didn't fit in `work_mem`, used temporary files | §5.5 |
| `Buckets: 8192  Batches: 1` | The hash table fitted in memory in one part | Fine |
| `Batches: 8` | It didn't fit: the join was split into 8 parts, 7 of them through temporary files | Raise `work_mem`, or hash fewer or narrower rows |
| `Join Filter` | A join condition checked for each pair of rows | With many removed rows, the join has no usable equality |
| `Workers Planned: 2`, `Launched: 2` | Parallel helper processes | Fewer launched than planned: all were busy |
| `Disabled: true` | You switched this node type off with `enable_… = off`, and there was no alternative (PG 18+) | Only in experiments |
| `Trigger for constraint …: time=…` | Time spent in foreign-key checks | Missing index on the referencing column (`week1_databases/03_indexes.md` §4.9) |
| `JIT: … Timing: …` | Time to compile parts of the query to machine code (just-in-time compilation) | Can dominate medium queries. Off by default since PG 19; try `SET jit = off;` before |

**`work_mem`** appears several times. It is the memory limit for *one* sort or hash operation, 4 MB by default. Hash operations may use twice that (`hash_mem_multiplier = 2`). It isn't a limit per query or per connection: a query with three sorts on 100 connections can use 300 × `work_mem`. So raise it for the statement that needs it, not globally:

```sql
BEGIN;
SET LOCAL work_mem = '64MB';   -- only until the end of this transaction
SELECT ...;
COMMIT;
```

### 2.9 🔑 The three things to look at first

**1. Estimated rows vs actual rows.** This is the number one diagnostic.

```text
rows=100 ... actual rows=2500000.00
```

A misestimate of 4+ orders of magnitude means the planner chose its whole strategy on bad information. A factor of 2 or 3 is normal. From a factor of 10 on, look for the reason. Start at the *lowest* node where the two numbers differ: errors multiply on the way up, and the upper ones are consequences. §2.10 explains the causes and the fixes.

**2. `actual time` × `loops`.** **The time shown is per loop, not total.** A node showing `actual time=0.05..0.06 loops=500000` consumed 0.06 ms × 500,000 = 30 seconds, not 0.06 ms. This trips up most candidates.

**3. `Buffers:`.** `shared hit` = served from PostgreSQL's cache. `shared read` = requested from the operating system. A plan with a small row count but enormous `read` counts is I/O-bound. First check whether it reads pages it doesn't need: an index or a narrower query can fix that. If it needs them all and they don't fit in memory, rewriting the SQL won't help. You need more memory, less data (partitioning, archiving) or a precomputed result.

### 2.10 Where estimates come from, and why they go wrong

The planner can't count rows without running the query, so it estimates from **statistics**. The command `ANALYZE orders;` reads a random sample of the table (30,000 rows by default) and stores a summary of each column. Autovacuum runs it automatically when about 10% of a table has changed. You can read the summary in the view `pg_stats`:

```sql
SELECT attname, n_distinct, null_frac, most_common_vals, most_common_freqs, correlation
FROM pg_stats
WHERE tablename = 'orders' AND attname IN ('tenant_id', 'status');
```

- `n_distinct`: number of different values. A negative number is a fraction of the row count: −1 means "every row is different".
- `null_frac`: fraction of NULLs.
- `most_common_vals` and `most_common_freqs`: the most frequent values (up to 100) and how frequent each one is.
- `histogram_bounds` (not selected above): for the remaining values, limits that divide them into groups of equal size. Used for ranges.
- `correlation`: how well the physical order follows the column.

**A calculation.** For `status = 'pending'`, the list says `pending` has frequency 0.02. Estimate: 2,000,000 × 0.02 = 40,000 rows. For `tenant_id = 7`: 0.02 as well, so 40,000 rows. For both together the planner assumes that the columns are **independent** and multiplies: 2,000,000 × 0.02 × 0.02 = 800. In our lab data they really are independent, so the result is right (795).

**Five ways it goes wrong:**

| Cause | Example | Fix |
|---|---|---|
| **Stale statistics** | You loaded 5 million rows a minute ago | `ANALYZE table;`, also as the last step of every bulk load |
| **Correlated columns** | `city = 'Medellín' AND country = 'Colombia'` | Extended statistics, below |
| **A function or expression on the column** | `date(created_at) = …` is assumed to match 0.5% of the rows | Rewrite as a range, or create an expression index and run `ANALYZE` |
| **Many distinct values, uneven distribution** | One merchant has 5 million rows but isn't in the list of common values | A larger sample |
| **Unknown value** | A generic plan for `merchant_id = $1` (§4.3) | `plan_cache_mode` |

**A larger sample** for one column:

```sql
ALTER TABLE orders ALTER COLUMN status SET STATISTICS 1000;  -- default 100
ANALYZE orders;
```

The number is the maximum length of the list of common values and of the histogram. The sample size grows with it (300 × the number, so 300,000 rows here). `ANALYZE` and planning get slower, so do it for the columns that need it.

**Correlated columns.** Everybody in Medellín is in Colombia. If 1% of the customers live in Medellín and 5% in Colombia, both conditions together match 1%. The planner multiplies the two selectivities as if independent: 0.01 × 0.05 = 0.05%, which is 20 times too low. With a third condition such as `currency = 'COP'` it gets worse. **Extended statistics** tell PostgreSQL to measure the columns together:

```sql
-- For correlated columns (planner assumes independence and multiplies selectivities):
CREATE STATISTICS customers_geo (dependencies, ndistinct, mcv)
  ON city, country, currency FROM customers;
ANALYZE customers;
```

- `dependencies` measures how strongly one column determines another ("city determines country"). It corrects `=` conditions.
- `ndistinct` counts the distinct *combinations*. It corrects the number of groups in `GROUP BY city, country`.
- `mcv` stores the most common combinations of values. It is the most precise, and it also helps with ranges and with combinations that never occur.

`CREATE STATISTICS` only defines what to measure. Nothing changes until the `ANALYZE`. The planner never creates these by itself, so knowing the feature is a genuinely senior thing. §5.4 shows a complete case.

### 2.11 The section in one minute

A plan is a tree. Read it from the most indented node up; each parent consumes its children's rows, and its cost, time and buffers include theirs. The first parentheses are estimates, the second are measurements. Cost has no unit you can translate to time. `actual time` and `rows` are averages per loop, so multiply by `loops`. Check three things in order: estimated against actual rows, time × loops, and buffers. Estimates come from a sample taken by `ANALYZE`. They fail when the sample is old, when columns depend on each other, or when a function hides the column.

---

## 3. Node types you must recognise

### 3.1 Scan nodes: how rows leave a table

| Node | Meaning | When it's right / wrong |
|---|---|---|
| **Seq Scan** | Read the whole table | Correct for small tables or low-selectivity predicates. Wrong when you expected an index and got this; work through `week1_databases/03_indexes.md` §5. |
| **Index Scan** | Walk the index, then fetch each row from the heap (the table's own pages) | Good when few rows match, or when the order of the index is needed (`ORDER BY … LIMIT`). Expensive per row (random I/O). |
| **Index Only Scan** | Answer entirely from the index | Best case. Watch `Heap Fetches:` — a high number means a stale visibility map: run `VACUUM`. |
| **Bitmap Heap Scan** | Build a bitmap of matching rows, then read the heap pages in **physical order** | The planner's middle ground: too many rows for an index scan, too few for a seq scan. Each page is read once. Usually a good sign. |
| **Bitmap Index Scan** | Feeds the above; can combine multiple indexes with `BitmapAnd`/`BitmapOr` | This is how Postgres uses two indexes for one query. |

**The difference between Index Scan and Bitmap Heap Scan**, for five matching rows on three pages:

```text
Index Scan          visits pages in index order:     9, 3, 9, 7, 3      5 visits, random
Bitmap Heap Scan    collects first: {3, 7, 9}        3, 7, 9            3 visits, ascending
```

The bitmap reads fewer pages in a better order. It pays with two properties: it must finish the index part before it returns the first row, and the rows come out in page order, not in index order. So with `ORDER BY created_at LIMIT 20`, a plain index scan is the better one.

**Index Cond and Filter in the same scan.** This is the most useful detail of an index scan:

```text
 Index Scan using idx_orders_customer on orders  (actual time=0.020..0.050 rows=2.00 loops=1)
   Index Cond: (customer_id = 500)
   Filter: (status = 'paid'::text)
   Rows Removed by Filter: 18
```

The index found 20 rows by customer. All 20 were fetched from the table, and 18 were discarded because of their status. The index brings you to the right customer, but not to the right rows. With 18 rows it doesn't matter. With 18,000 it is the reason to create `(customer_id, status)`.

### 3.2 Join nodes — **the highest-value thing on this page**

A join combines rows of two inputs. The first child in the plan is the **outer** side, the second the **inner** side. PostgreSQL has three algorithms:

| Join | Algorithm | Best when | Cost |
|---|---|---|---|
| **Nested Loop** | For each outer row, scan the inner side | Outer side is *tiny*, inner side is indexed | Outer rows × cost of one inner lookup. **Catastrophic if the outer estimate is wrong.** O(n × m) without an index. |
| **Hash Join** | Build a hash table on the smaller side, probe it with the larger | Large, unsorted inputs, equality join | Reads both sides once. Needs memory; spills to disk if over the memory limit. |
| **Merge Join** | Sort both sides, walk them in lockstep | Both inputs already sorted (e.g. by index) | Sort cost if not pre-sorted |

In Python terms, joining orders to customers:

```python
from collections.abc import Iterator

Row = tuple[int, str]


def nested_loop(outer: list[Row], inner: list[Row]) -> Iterator[tuple[str, str]]:
    for key, left in outer:  # an index on `inner` replaces the second loop by a lookup
        for other_key, right in inner:
            if key == other_key:
                yield left, right


def hash_join(outer: list[Row], inner: list[Row]) -> Iterator[tuple[str, str]]:
    table: dict[int, list[str]] = {}
    for key, right in inner:  # build
        table.setdefault(key, []).append(right)
    for key, left in outer:  # probe
        for right in table.get(key, []):
            yield left, right


def merge_join(outer: list[Row], inner: list[Row]) -> Iterator[tuple[str, str]]:
    outer, inner = sorted(outer), sorted(inner)  # free if an index delivers this order
    start = 0
    for key, left in outer:
        while start < len(inner) and inner[start][0] < key:
            start += 1
        position = start
        while position < len(inner) and inner[position][0] == key:
            yield left, inner[position][1]
            position += 1


orders: list[Row] = [(1, "order-10"), (2, "order-11"), (1, "order-12"), (3, "order-13")]
customers: list[Row] = [(1, "Ana"), (2, "Beat"), (4, "Chloé")]
results = [sorted(join(orders, customers)) for join in (nested_loop, hash_join, merge_join)]
print(results[0])
print(results[0] == results[1] == results[2])
```

```text
[('order-10', 'Ana'), ('order-11', 'Beat'), ('order-12', 'Ana')]
True
```

Same result, different work. With *n* outer and *m* inner rows, the nested loop without an index does n × m comparisons; with an index, n lookups. The hash join does m inserts and n lookups. It needs an equality condition, because a hash table can't answer "less than". The merge join needs one too. A nested loop works with any condition.

**When does a nested loop win?** Ten orders and their customers from a table of 10 million: ten index lookups of about 4 pages each. A hash join would first read all 10 million customers. For 500,000 orders it is the other way round.

> 🎯 **The classic production failure:** the planner estimates 5 rows on the outer side, picks a Nested Loop, and the real count is 500,000. Now you have 500,000 index lookups instead of one hash build. The plan looks reasonable; the query takes 40 minutes. **The fix is fixing the estimate — `ANALYZE`, extended statistics, or rewriting the predicate — not forcing a join type.**

The arithmetic: if each inner lookup must read a few pages from disk, it takes some milliseconds, for example 5 ms. For 5 rows that is 25 ms. For 500,000 rows it is 2,500 seconds, 42 minutes. The nested loop is the only one of the three whose cost grows in direct proportion to the outer row count with such a large factor. That is why a wrong estimate hurts most here.

### 3.3 Sorting, grouping and helper nodes

- **Sort** — check `Sort Method:`. `quicksort  Memory: NkB` is in-memory (good). **`external merge  Disk: NkB` means it spilled to disk.** Three fixes, in this order: sort fewer or narrower rows, let an index deliver the order, or raise `work_mem` for this statement.
- **Incremental Sort** (PG 13+) — the input is already sorted by the first sort column, and only groups with equal values are sorted by the rest. Good news: an index is doing half of the work.
- **HashAggregate / GroupAggregate** — both compute `GROUP BY`. The first keeps one entry per group in a hash table, and needs memory for all groups. It shows `Batches` and `Disk Usage` when it spills. The second requires sorted input and holds one group at a time.
- **Limit** — stops its child after N rows.
- **Append** — puts several inputs one after the other: `UNION ALL`, or the partitions of a partitioned table. If it lists all 36 monthly partitions for a query about one month, *partition pruning* (skipping partitions that can't match) didn't work: the query has no usable condition on the partition column.
- **Materialize** — keeps the output of its child in memory (or a temporary file), because the parent reads it several times.
- **Memoize** (PG 14+) — a cache on the inner side of a nested loop. If many outer rows have the same key, the lookup runs once per *different* key. `Hits: 95000  Misses: 5000` shows how well it works. Big win on skewed joins.
- **CTE Scan** — reads the stored result of a `WITH` clause (§4.1).
- **SubPlan** — a subquery that runs once per row of the outer query (a **correlated** subquery: it refers to the outer row). Check its `loops`. It can frequently be rewritten as a join:

```sql
-- runs the subquery once per customer
SELECT c.id, (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) AS order_count
FROM customers c;

-- reads orders once
SELECT c.id, count(o.id) AS order_count
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id;
```

`LEFT JOIN` keeps the customers without orders. `count(o.id)` counts only non-null values, so it gives them 0. (An `InitPlan` looks similar but is harmless: a subquery that doesn't depend on the outer row and runs once.)

### 3.4 Parallel plans

For large tables PostgreSQL can start helper processes, called **workers**, that share a scan. The original process, the *leader*, collects their results:

```text
 Finalize Aggregate  (cost=28236.89..28236.90 rows=1 width=32) (actual time=71.900..73.800 rows=1.00 loops=1)
   ->  Gather  (cost=28236.67..28236.88 rows=2 width=32) (actual time=71.700..73.700 rows=3.00 loops=1)
         Workers Planned: 2
         Workers Launched: 2
         ->  Partial Aggregate  (cost=27236.67..27236.68 rows=1 width=32) (actual time=69.000..69.001 rows=1.00 loops=3)
               ->  Parallel Seq Scan on orders  (cost=0.00..25153.33 rows=833333 width=6) (actual time=0.010..38.000 rows=666666.67 loops=3)
```

This is `SELECT sum(total) FROM orders`. Read it from the bottom: three processes (two workers and the leader, so `loops=3`) each read a third of the table. Each computes a partial sum. **Gather** collects the three partial sums, and **Finalize Aggregate** adds them. **Gather Merge** is the variant that keeps the inputs' sort order.

Check `Workers Launched` against `Workers Planned`. Fewer launched means the server-wide limit `max_parallel_workers` (8 by default) was reached: the query is slower than planned, because others were running. `max_parallel_workers_per_gather` (2 by default) limits one query. Web requests that run 500 times per second should not need workers at all. If they do, an index is probably missing.

### 3.5 The section in one minute

Scans: `Seq Scan` reads everything, `Index Scan` follows the index and visits the table per row, `Bitmap Heap Scan` collects addresses first and reads each page once, and `Index Only Scan` skips the table if the visibility map is fresh. Joins: nested loop for a few outer rows with an indexed inner side, hash join for large equality joins, merge join for inputs already sorted. The classic disaster is a nested loop chosen from an estimate that is far too low. Look for `external merge`, `Batches` above 1, and a `SubPlan` with many loops.

---

## 4. The CTE optimization-fence change (a great "do you keep current?" answer)

### 4.1 CTEs: fence or no fence

A **CTE** (common table expression) is a named subquery in a `WITH` clause. It makes long queries readable:

```sql
WITH recent AS (
    SELECT * FROM orders WHERE created_at >= '2026-11-01'
)
SELECT * FROM recent WHERE customer_id = 42;
```

There are two ways to run this:

- **Materialized:** compute `recent` completely (about 164,000 rows), store it, then search it for customer 42.
- **Inlined:** merge both parts into one query, `WHERE created_at >= … AND customer_id = 42`, and use an index on `(customer_id, created_at)`: a handful of rows.

**Before Postgres 12:** every `WITH` clause was an **optimization fence**. It was always materialized, and conditions from outside were never pushed down into it. Some people used `WITH` as a deliberate planner hint.

**Postgres 12 and later:** CTEs that are referenced exactly once, are not recursive and have no side effects are **inlined by default**. (A side effect is, for example, an `INSERT … RETURNING` or a volatile function such as `random()` inside the CTE.) A CTE that is referenced twice is still materialized, so that it is computed only once. You control it explicitly:

```sql
WITH x AS MATERIALIZED     (SELECT ...)  -- force the old fence behaviour
WITH x AS NOT MATERIALIZED (SELECT ...)  -- force inlining
```

In the plan, a materialized CTE appears as a node `CTE x` with its own subplan, and is read by `CTE Scan on x`. An inlined one has disappeared. If you see a `CTE Scan` with a high `Rows Removed by Filter`, the filter came too late: try `NOT MATERIALIZED`, or move the condition inside.

If you ever hear "CTEs are always slow in Postgres," that advice expired in 2019, when version 12 was released.

### 4.2 The current-version answer

> **Current-version answer (Postgres 18, September 2025):** asynchronous I/O for sequential scans, bitmap heap scans and vacuum; native `uuidv7()` for time-ordered keys; skip scan on multicolumn B-tree indexes; virtual generated columns by default; `OLD`/`NEW` in `RETURNING`; and buffer counts in every `EXPLAIN ANALYZE`.
>
> **Postgres 19 (19 November 2026):** `REPACK (CONCURRENTLY)` rebuilds a bloated table without blocking reads and writes; the `pg_plan_advice` extension can guide planner decisions; autovacuum can process a table's indexes in parallel; just-in-time compilation is off by default; and `EXPLAIN` has an `IO` option.

One sentence of this is enough to show you keep up. What the terms mean:

- **Asynchronous I/O:** the server requests many pages at once instead of waiting for each one, so large scans from disk get faster.
- **`uuidv7()`:** produces unique identifiers that start with a timestamp. New keys land at the end of the B-tree, not at random places as with `uuidv4`, so inserts touch fewer pages.
- **Virtual generated column:** a column computed from other columns when it is read, without being stored.
- **`OLD`/`NEW` in `RETURNING`:** an `UPDATE` can return the values before and after the change.
- **`pg_plan_advice`:** PostgreSQL never had built-in planner hints. This extension offers a controlled form of them. It doesn't replace good statistics.

### 4.3 Prepared statements: generic vs custom plans

**The problem.** An endpoint is fast for every merchant except the largest one. You copy the query into `psql` with that merchant's id, and there it is fast. Only the application is slow.

**The mechanism.** Drivers and ORMs often send **prepared statements**: the SQL text with placeholders (`WHERE merchant_id = $1`) is sent once, and later only the values are sent. The server saves the work of parsing. It can save the planning too, by reusing one plan. That gives two kinds of plan:

- A **custom plan** is made for the actual value. The planner looks up how frequent *this* merchant is.
- A **generic plan** is made once for any value, from average statistics: "a merchant has 100 payments on average".

For the first five executions Postgres makes custom plans. After that it compares their average estimated cost (including the cost of planning) with the cost of a generic plan, and switches to the generic plan if that isn't estimated to be worse.

**When it bites.** That's usually a CPU saving, but with **skewed data** (values with very different frequencies) it goes wrong. A generic plan that suits the typical merchant with 100 payments is terrible for the one merchant with 5 million. The query that was fast in testing becomes slow only for your biggest customer, and only after some executions on the same connection.

**How to diagnose it.** Reproduce it in `psql`:

```sql
PREPARE recent_payments (bigint) AS
SELECT * FROM payments WHERE merchant_id = $1 AND status = 'failed';

SET plan_cache_mode = force_generic_plan;     -- behave like the application after a while
EXPLAIN ANALYZE EXECUTE recent_payments(42);  -- 42 is the big merchant

SET plan_cache_mode = force_custom_plan;      -- plan for this value
EXPLAIN ANALYZE EXECUTE recent_payments(42);
```

`PREPARE` stores the statement under a name in this session, and `EXECUTE` runs it with a value. The plan tells you which kind it is: a generic plan prints the placeholder, `Index Cond: (merchant_id = $1)`, and a custom plan prints the value, `(merchant_id = '42'::bigint)`. If the two plans differ and the first is slow, you have found the cause.

**How to fix it.** `plan_cache_mode` has three values: `auto` (the default, described above), `force_custom_plan` and `force_generic_plan`. Set the custom one for the application's database role, so that nothing else changes:

```sql
ALTER ROLE payments_api SET plan_cache_mode = force_custom_plan;   -- for new connections
```

You pay the planning time on every execution, typically well under a millisecond for a simple query. A better index that is good for both kinds of merchant is the nicer fix, if one exists.

**In Python.** psycopg 3 prepares a statement automatically after it has run five times on a connection (`prepare_threshold=5`), so this happens in Python apps even if you never wrote `PREPARE`. asyncpg prepares every statement and caches it. With psycopg you can switch it off for a connection with `prepare_threshold=None`.

### 4.4 The section in one minute

Since PostgreSQL 12, a CTE that is used once and has no side effects is merged into the main query; `MATERIALIZED` and `NOT MATERIALIZED` override this. Prepared statements get custom plans for five executions and may then switch to one generic plan. With skewed data the generic plan can be bad for the biggest customer only. Prove it with `plan_cache_mode = force_generic_plan`, and fix it with `force_custom_plan` for the role.

---

## 5. Worked example — a slow query, diagnosed

This section goes from slow plan to fixed plan four times, for the four most common causes: an index that doesn't fit the filter, a missing order, a wrong estimate, and a sort on disk.

### 5.1 A repeatable procedure

When a query is slow:

1. Capture the exact SQL and representative parameter values. "Representative" includes the largest customer.
2. Run `EXPLAIN (ANALYZE, BUFFERS)` in a safe environment; remember that `ANALYZE` executes the query. Run it twice: the first run may read from disk.
3. Find the most expensive nodes and examine their actual rows, loops, and buffers.
4. Compare estimated rows with actual rows.
5. Determine whether the problem is too many rows, too many pages, repeated work, sorting, hashing, or lock/wait time outside the plan. The last one looks like this: the plan is fast, but the application still waits. Then look at locks (§6.3).
6. Check whether the predicates match existing index definitions.
7. Check statistics and data distribution.
8. Change one thing at a time and measure again.

Do not start by forcing a particular join algorithm or disabling sequential scans. First understand why the optimizer chose the plan it did.

### 5.2 Case 1: the index finds the customer, but not the rows

A report counts the orders of the last seven days for each customer in Latin America. The shop has 1 million customers and a very large `orders` table.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.name, count(*) AS order_count
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE o.created_at > now() - interval '7 days'
  AND c.region = 'LATAM'
GROUP BY c.name;
```

**Bad plan** (cost estimates and buffers left out, to concentrate on the times):

```text
HashAggregate  (actual time=41230.1..41235.0 rows=8421.00 loops=1)
  ->  Nested Loop  (actual time=0.3..40890.2 rows=1204331.00 loops=1)
        ->  Seq Scan on customers c  (actual time=0.1..95.4 rows=48210.00 loops=1)
              Filter: (region = 'LATAM'::text)
              Rows Removed by Filter: 951790
        ->  Index Scan using idx_orders_cust on orders o  (actual time=0.28..0.83 rows=24.98 loops=48210)
              Index Cond: (customer_id = c.id)
              Filter: (created_at > (now() - '7 days'::interval))
              Rows Removed by Filter: 1180
Planning Time: 0.4 ms
Execution Time: 41236.8 ms
```

**Read it out loud like this — this is the skill being tested:**

1. **41 seconds. The Nested Loop owns nearly all of it** (40.9 s of 41.2 s). The aggregate on top adds only 0.3 s.
2. **The inner side ran 48,210 times** (`loops=48210`). The cost per loop is only 0.83 ms, which looks harmless. But 48,210 × 0.83 ms ≈ 40 seconds. *The `loops` multiplier is the whole story.*
3. **The inner scan is discarding almost everything it fetches:** about 25 rows kept, `Rows Removed by Filter: 1180`. So it reads ~1,205 rows per loop to keep 25. In total that is 48,210 × 1,205 ≈ 58 million rows read for 1.2 million used. The index on `customer_id` alone can't apply the date predicate.
4. **The outer Seq Scan is also wasteful:** 48,210 kept, 951,790 removed. No index on `region`. But it costs 95 ms of 41,000. It can wait.

**Two fixes, in priority order:**

```sql
-- 1. Let the inner scan apply both predicates from the index
CREATE INDEX CONCURRENTLY idx_orders_cust_created ON orders (customer_id, created_at);

-- 2. Make the outer side selective (saves at most 95 ms: optional)
CREATE INDEX CONCURRENTLY idx_customers_region ON customers (region);
```

With `(customer_id, created_at)` the date filter becomes an index condition. The inner loop reads 25 entries instead of 1,205 rows. There is a second effect: the query needs only `customer_id` and `created_at` from `orders`, and both are in the index, so the table isn't visited at all.

**Plan after fix 1:**

```text
HashAggregate  (actual time=768.0..771.5 rows=8421.00 loops=1)
  ->  Nested Loop  (actual time=0.1..590.0 rows=1204331.00 loops=1)
        ->  Seq Scan on customers c  (actual time=0.1..95.4 rows=48210.00 loops=1)
              Filter: (region = 'LATAM'::text)
              Rows Removed by Filter: 951790
        ->  Index Only Scan using idx_orders_cust_created on orders o  (actual time=0.004..0.009 rows=24.98 loops=48210)
              Index Cond: ((customer_id = c.id) AND (created_at > (now() - '7 days'::interval)))
              Heap Fetches: 0
Execution Time: 772.6 ms
```

**Result: ~41 s → ~0.8 s.** Check it with the multiplier: 48,210 × 0.009 ms ≈ 0.43 s. There are still 48,210 loops. That is fine now, because each one is tiny.

⚠️ `Heap Fetches: 0` is the ideal. Orders of the last seven days are the newest rows, and the pages that vacuum has visited least. If you see many heap fetches here, let autovacuum run more often on this table (`week1_databases/03_indexes.md` §4.3).

**Is 0.8 s good enough?** The query still counts 1.2 million rows. For a report, yes. For a page that every user opens, no index will make it instant: store the daily counts in a summary table and read those.

💡 **And a bug that has nothing to do with speed:** `GROUP BY c.name` merges different customers who have the same name. 48,210 customers became 8,421 groups. If the report should have one line per customer, write `GROUP BY c.id, c.name`. Comparing row counts between nodes finds logical errors too.

### 5.3 Case 2: the "latest 20" page that reads everything

The next three cases use the lab tables of §7, so you can reproduce them.

```sql
SELECT * FROM orders WHERE tenant_id = 7 ORDER BY created_at DESC LIMIT 20;
```

**Without an index: 128 ms, 16,820 pages.** You saw this plan in §2.3: a sequential scan, then a sort. Someone adds an index on the filter column:

```sql
CREATE INDEX idx_orders_tenant ON orders (tenant_id);
```

```text
 Limit  (cost=18830.82..18830.87 rows=20 width=38) (actual time=53.100..53.106 rows=20.00 loops=1)
   Buffers: shared hit=15302
   ->  Sort  (cost=18830.82..18930.82 rows=40000 width=38) (actual time=53.099..53.102 rows=20.00 loops=1)
         Sort Key: created_at DESC
         Sort Method: top-N heapsort  Memory: 27kB
         Buffers: shared hit=15302
         ->  Bitmap Heap Scan on orders  (cost=446.43..17766.43 rows=40000 width=38) (actual time=5.200..46.300 rows=40052.00 loops=1)
               Recheck Cond: (tenant_id = 7)
               Heap Blocks: exact=15265
               Buffers: shared hit=15302
               ->  Bitmap Index Scan on idx_orders_tenant  (cost=0.00..436.43 rows=40000 width=0) (actual time=2.900..2.900 rows=40052.00 loops=1)
                     Index Cond: (tenant_id = 7)
                     Index Searches: 1
                     Buffers: shared hit=37
 Execution Time: 53.200 ms
```

**Reading.** The index is used, and still almost nothing is gained. Look at the buffers: 15,302 pages instead of 16,820. Tenant 7 owns only 2% of the rows, but they are scattered over 91% of the pages. And look at the rows: 40,052 go into the `Sort`, 20 come out. The database fetches 40,032 rows only to find out that they aren't the newest.

**Fix.** An index that delivers the order as well:

```sql
CREATE INDEX idx_orders_tenant_created ON orders (tenant_id, created_at);
```

```text
 Limit  (cost=0.43..34.73 rows=20 width=38) (actual time=0.022..0.049 rows=20.00 loops=1)
   Buffers: shared hit=23
   ->  Index Scan Backward using idx_orders_tenant_created on orders  (cost=0.43..68596.43 rows=40000 width=38) (actual time=0.021..0.046 rows=20.00 loops=1)
         Index Cond: (tenant_id = 7)
         Index Searches: 1
         Buffers: shared hit=23
 Execution Time: 0.065 ms
```

**Result: 53 ms → 0.07 ms, 15,302 pages → 23.** There is no `Sort` node. `Backward` means that the index is read from the end, because the query wants the newest first.

Two details to be able to explain:

- **The scan's total cost is 68,596, more than the bitmap's 17,766.** Why did the planner choose it? Because of the `Limit`. It expects to stop after 20 of 40,000 rows, so it pays only that fraction: 0.43 + 68,596 × 20 / 40,000 ≈ 34.73, the cost in the `Limit` line.
- **`rows=40000` estimated, `rows=20.00` actual** isn't a misestimate. The `Limit` stopped the scan.

The index `idx_orders_tenant` is now redundant (same left prefix). Drop it.

### 5.4 Case 3: the wrong estimate

Marketing wants the total spent by each customer in Medellín:

```sql
SELECT c.id, sum(o.total) AS spent
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'CO' AND c.city = 'Medellín' AND c.currency = 'COP'
GROUP BY c.id;
```

There are 100,000 customers, and 10% of them match. In this data, every customer in Medellín is in Colombia and pays in pesos: the three columns say the same thing three times. There is an index on `orders (customer_id)`.

```text
 HashAggregate  (cost=10644.00..10645.00 rows=100 width=40) (actual time=352.000..356.100 rows=10012.00 loops=1)
   Group Key: c.id
   Buffers: shared hit=231110
   ->  Nested Loop  (cost=0.43..10634.00 rows=2000 width=14) (actual time=0.040..311.000 rows=200287.00 loops=1)
         Buffers: shared hit=231110
         ->  Seq Scan on customers c  (cost=0.00..2584.00 rows=100 width=8) (actual time=0.012..11.800 rows=10012.00 loops=1)
               Filter: ((country = 'CO'::text) AND (city = 'Medellín'::text) AND (currency = 'COP'::text))
               Rows Removed by Filter: 89988
               Buffers: shared hit=834
         ->  Index Scan using idx_orders_customer on orders o  (cost=0.43..80.30 rows=20 width=10) (actual time=0.004..0.027 rows=20.00 loops=10012)
               Index Cond: (customer_id = c.id)
               Index Searches: 10012
               Buffers: shared hit=230276
 Execution Time: 357.000 ms
```

**Reading.** Go to the lowest node where the estimate is wrong: `Seq Scan on customers`, `rows=100` estimated, `rows=10012` actual. A factor of 100. The planner calculated 100,000 × 0.1 × 0.1 × 0.1 = 100, as if the columns were independent. Everything above follows from that: for 100 customers a nested loop is the right choice (estimated cost 10,634). But it ran 10,012 loops and accessed 231,110 pages, in a table that has 16,820.

**Fix.** Tell PostgreSQL that the columns belong together:

```sql
CREATE STATISTICS customers_geo (dependencies, ndistinct, mcv)
  ON country, city, currency FROM customers;
ANALYZE customers;
```

```text
 HashAggregate  (cost=50029.00..50129.00 rows=10000 width=40) (actual time=338.000..341.900 rows=10012.00 loops=1)
   Group Key: c.id
   Buffers: shared hit=17654
   ->  Hash Join  (cost=2709.00..49029.00 rows=200000 width=14) (actual time=13.200..297.000 rows=200287.00 loops=1)
         Hash Cond: (o.customer_id = c.id)
         Buffers: shared hit=17654
         ->  Seq Scan on orders o  (cost=0.00..36820.00 rows=2000000 width=10) (actual time=0.008..118.000 rows=2000000.00 loops=1)
               Buffers: shared hit=16820
         ->  Hash  (cost=2584.00..2584.00 rows=10000 width=8) (actual time=12.900..12.900 rows=10012.00 loops=1)
               Buckets: 16384  Batches: 1  Memory Usage: 520kB
               Buffers: shared hit=834
               ->  Seq Scan on customers c  (cost=0.00..2584.00 rows=10000 width=8) (actual time=0.012..11.900 rows=10012.00 loops=1)
                     Filter: ((country = 'CO'::text) AND (city = 'Medellín'::text) AND (currency = 'COP'::text))
                     Rows Removed by Filter: 89988
                     Buffers: shared hit=834
 Execution Time: 342.700 ms
```

**Result.** The estimate is right, the join algorithm changed, and the plan accesses 17,654 pages instead of 231,110.

⚠️ **But the time is about the same.** Be honest about this when you present a result. In the lab, everything is in memory, where a page access costs well under a microsecond. So 13 times fewer accesses save little. The difference appears in two situations:

- **The data isn't cached.** The nested loop then reads the table's pages one by one at random positions: 16,820 reads × 0.1 ms on an SSD ≈ 1.7 s. The hash join reads the same 131 MB sequentially, in roughly 0.15 s.
- **The error is larger.** The nested loop's cost grows with the number of customers, the hash join's hardly does. §7 lets you measure it for all 100,000 customers.

The new plan's *estimated cost* is higher (50,129 against 10,645), and still it is the better plan. The first cost was calculated from a wrong row count. Costs are only as good as the estimates below them.

### 5.5 Case 4: the sort that goes to disk

An export sorts the orders of the first five tenants by amount:

```sql
SELECT * FROM orders WHERE tenant_id <= 5 ORDER BY total;
```

```text
 Sort  (cost=64900.14..65400.14 rows=200000 width=38) (actual time=268.000..301.000 rows=200114.00 loops=1)
   Sort Key: total
   Sort Method: external merge  Disk: 10480kB
   Buffers: shared hit=16820, temp read=1310 written=1315
   ->  Seq Scan on orders  (cost=0.00..41820.00 rows=200000 width=38) (actual time=0.015..131.000 rows=200114.00 loops=1)
         Filter: (tenant_id <= 5)
         Rows Removed by Filter: 1799886
 Execution Time: 309.000 ms
```

**Reading.** `external merge  Disk: 10480kB`: the rows didn't fit in `work_mem` (4 MB). PostgreSQL sorted them in portions, wrote each portion to a temporary file and merged the files. `temp written=1315` pages × 8 KB is the same 10 MB. The sort itself took 301 − 131 = 170 ms.

**Fix for this statement:** `SET LOCAL work_mem = '64MB';` in the transaction (§2.8).

```text
 Sort  (cost=59429.64..59929.64 rows=200000 width=38) (actual time=226.000..241.000 rows=200114.00 loops=1)
   Sort Key: total
   Sort Method: quicksort  Memory: 19873kB
```

**Why does 10 MB on disk need 20 MB in memory?** In memory each row carries additional pointers and headers, and the files are compact. So "the disk size" is not the `work_mem` you need. Expect two to three times as much.

Before raising memory, ask whether the sort is needed. Do you need all columns (`width`)? All rows, or the first 100? With `LIMIT 100` it becomes a `top-N heapsort` in a few kilobytes. To find spills on a whole server, set `log_temp_files = 0`: every temporary file is then written to the server log with its size and the statement.

### 5.6 The section in one minute

| You see | It means | Fix |
|---|---|---|
| Inner scan: small time, many `loops`, high `Rows Removed by Filter` | The index covers only a part of the condition | Composite index with the filter column |
| `Sort` over 40,000 rows under `Limit 20` | The order must be computed | Index on (equality columns, sort column) |
| Estimate 100, actual 10,000 at the lowest node, nested loop above | Correlated columns or stale statistics | `CREATE STATISTICS`, `ANALYZE` |
| `external merge  Disk:` | The sort exceeds `work_mem` | Fewer rows or columns, an index, or `SET LOCAL work_mem` |

Report results in pages and time, before and after, and change one thing at a time.

---

## 6. Where to find the slow queries in the first place

### 6.1 `pg_stat_statements`: which query costs the most

`EXPLAIN` tells you *why* a query is slow. `pg_stat_statements` tells you *which* query to look at.

It is an extension that ships with PostgreSQL. It counts, for every kind of statement, how often it ran and how long it took. Statements that differ only in their values are counted together: `WHERE id = 1` and `WHERE id = 2` both appear as `WHERE id = $1`.

**To switch it on**, the server must load it at startup: `shared_preload_libraries = 'pg_stat_statements'` in `postgresql.conf`, then a restart. The lab's `docker run` command does this. Managed services usually offer it as a setting. Then, once per database:

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;   -- needs shared_preload_libraries

-- Highest total time = biggest win, even if each call is fast
SELECT substring(query, 1, 80) AS query,
       calls,
       round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2)  AS mean_ms,
       round((100 * total_exec_time / sum(total_exec_time) OVER ())::numeric, 1) AS percent,
       rows
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;
```

`total_exec_time` is the sum over all calls in milliseconds, `mean_exec_time` the average, `rows` the total number of rows returned or changed. `sum(...) OVER ()` is the total over all statements, so `percent` is this statement's share of the server's query time.

```text
                 query                  |  calls  |  total_ms  | mean_ms  | percent |   rows
----------------------------------------+---------+------------+----------+---------+----------
 SELECT … FROM payments WHERE merchant… | 2000000 | 10000000.0 |     5.00 |    71.4 | 40000000
 SELECT … nightly settlement report …   |       1 |    30000.0 | 30000.00 |     0.2 |     1200
```

> **Say this:** "I optimise by total time, not mean time. A 5 ms query called 2 million times is a bigger problem than a 30-second report that runs nightly, and people consistently look at the wrong one."

The arithmetic: 5 ms × 2,000,000 = 10,000 seconds, almost three hours of database time. The report takes 30 seconds. Making the small query 1 ms faster saves 2,000 seconds.

Two limits. The numbers accumulate since the last reset, so an old problem can hide a new one: call `SELECT pg_stat_statements_reset();` after a deployment, or let your monitoring store the differences. And an average hides extremes. Look at `max_exec_time` and `stddev_exec_time` (the standard deviation, a measure of how much the times vary) for the query that is fast for most merchants and slow for one.

### 6.2 `auto_explain`: the plan as it happened

**The problem.** A query was slow last night at 02:14. You run it by hand at 10:00 and it is fast: other data, other cache, other plan.

**`auto_explain`** closes the loop. It is a module that writes the plan of every slow statement to the server log, with the plan that was used in production. That is often different from what you get by re-running it by hand.

```text
# postgresql.conf
shared_preload_libraries = 'pg_stat_statements,auto_explain'
auto_explain.log_min_duration = '500ms'   # log the plan of statements slower than this
auto_explain.log_analyze = on             # with actual rows and times
auto_explain.log_buffers = on
auto_explain.log_timing = off             # no clock per node: much less overhead
```

⚠️ By default it logs only the *estimates*, like plain `EXPLAIN`. For actual row counts you need `log_analyze = on`, and that measures **every** statement, not only the slow ones, because nobody knows in advance which will be slow. `log_timing = off` removes the most expensive part and keeps the actual row counts, which are what you need most. `auto_explain.sample_rate = 0.1` limits it to 10% of the statements.

To try it in one session without a restart (superuser): `LOAD 'auto_explain';`, `SET auto_explain.log_min_duration = 0;`, and `SET client_min_messages = log;` to see the plans directly in `psql`.

### 6.3 What is happening right now

```sql
-- Currently running long queries
SELECT pid, now()-query_start AS duration, state, wait_event_type, wait_event, substring(query,1,60)
FROM pg_stat_activity
WHERE state != 'idle' AND now()-query_start > interval '5 seconds'
ORDER BY duration DESC;
```

`pg_stat_activity` has one row per connection. `pid` is its process number. `state` is `active` (running), `idle` (waiting for the next command) or `idle in transaction`: the application opened a transaction and does nothing. That last one is dangerous, because it keeps its locks and often stops vacuum from cleaning up (`week1_databases/01_acid_and_isolation.md` §5.1 says when). `wait_event_type = 'Lock'` means that the query isn't slow, it is waiting for somebody.

```sql
-- Blocking chains
SELECT pid, pg_blocking_pids(pid), substring(query,1,60)
FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

`pg_blocking_pids` returns the processes that hold the lock. The one at the start of the chain, which nobody blocks, is the cause. `SELECT pg_cancel_backend(pid);` cancels its current statement. For an `idle in transaction` session there is no statement to cancel, so you need `pg_terminate_backend(pid)`, which closes the connection and rolls back the transaction.

```sql
-- Seq scans on large tables → missing index candidates
SELECT relname, seq_scan, seq_tup_read, idx_scan, n_live_tup
FROM pg_stat_user_tables
WHERE seq_scan > 0 ORDER BY seq_tup_read DESC LIMIT 10;
```

`seq_tup_read` is the number of rows read by sequential scans. Divide it by `seq_scan` for the rows per scan. 50,000 scans of a 200-row table are harmless. 5,000 scans of a table with 2 million rows are a missing index.

### 6.4 The section in one minute

`pg_stat_statements` sorted by total time says where to work. `EXPLAIN (ANALYZE, BUFFERS)` says why the query is slow. `auto_explain` records the plan that was really used in production; it needs `log_analyze` for actual rows. `pg_stat_activity` and `pg_blocking_pids` show whether a query is slow or only waiting for a lock.

---

## 7. Lab

**Goal.** Produce each plan of §5 yourself, break a plan on purpose, and practise reading one aloud.

### 7.1 Setup

Use the 2M-row `orders` table from Day 3. If the container still exists, `docker start pg-plans` is enough. If not, do steps 1 to 4 of `week1_databases/03_indexes.md` §6.1; they are complete and take about a minute. Then open the shell:

```bash
docker exec -it pg-plans psql -U lab lab
```

Add a second table with 100,000 customers. Paste all of this:

```sql
SET timezone = 'UTC';
SET max_parallel_workers_per_gather = 0;   -- easier plans; repeat after each reconnect
SET jit = off;                             -- no compilation lines (the default since PG 19)
SELECT setseed(0.42);

CREATE TABLE customers (
  id       int PRIMARY KEY,
  name     text NOT NULL,
  country  text NOT NULL,
  city     text NOT NULL,
  currency text NOT NULL
);

INSERT INTO customers (id, name, country, city, currency)
SELECT n, 'Customer ' || n,
       (ARRAY['CO','CH','DE','BR','MX','GB','PL','SE','US','JP'])[k],
       (ARRAY['Medellín','Zürich','Berlin','São Paulo','Monterrey','London','Kraków','Stockholm','Chicago','Osaka'])[k],
       (ARRAY['COP','CHF','EUR','BRL','MXN','GBP','PLN','SEK','USD','JPY'])[k]
FROM (SELECT n, 1 + floor(random() * 10)::int AS k
      FROM generate_series(1, 100000) AS n) AS s;

VACUUM (ANALYZE) customers;
VACUUM (ANALYZE) orders;
\d orders
```

One random number `k` from 1 to 10 selects country, city and currency together. That makes the three columns perfectly correlated, which experiment 4 needs. `\d orders` describes the table: under `Indexes:` you should see only `orders_pkey`. Drop any others with `DROP INDEX name;`.

Compare node types, row counts and buffers with the expected outputs; your times will differ. If you did experiment 5 of Day 3, the table has about 340 pages more, so a full scan shows about 17,160 buffers instead of 16,820.

### 7.2 Experiment 1: a join with no indexes, then one index at a time

**1.** Run a join query with **no** indexes. Save the plan (copy it to a file, or use the tool in experiment 5).

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.name, o.id, o.total
FROM customers c JOIN orders o ON o.customer_id = c.id
WHERE c.id = 500;
```

```text
 Nested Loop  (cost=0.29..41828.51 rows=20 width=29) (actual time=6.100..124.000 rows=21.00 loops=1)
   Buffers: shared hit=16823
   ->  Index Scan using customers_pkey on customers c  (cost=0.29..8.31 rows=1 width=18) (actual time=0.020..0.022 rows=1.00 loops=1)
         Index Cond: (id = 500)
   ->  Seq Scan on orders o  (cost=0.00..41820.00 rows=20 width=17) (actual time=6.000..123.900 rows=21.00 loops=1)
         Filter: (customer_id = 500)
         Rows Removed by Filter: 1999979
 Execution Time: 124.100 ms
```

`customers` already uses its primary key. All the time is in the scan of `orders`: a foreign-key column without an index.

**2.** Add indexes one at a time; re-plan after each. Note which node types change.

```sql
CREATE INDEX idx_orders_customer ON orders (customer_id);
-- repeat the EXPLAIN
```

**Expect:** the `Seq Scan on orders` becomes an `Index Scan` or a `Bitmap Heap Scan` with `idx_orders_customer`, about 27 buffers in total, and well under 1 ms.

### 7.3 Experiment 2: force a bad plan

**3.** Force a bad plan to see the difference. First the natural plan for all customers:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT c.country, sum(o.total)
FROM customers c JOIN orders o ON o.customer_id = c.id
GROUP BY c.country;
```

**Expect** a `Hash Join` with about 17,650 buffers. Then take the alternatives away, one by one, and run the same `EXPLAIN` after each line:

```sql
SET enable_hashjoin = off;    -- expect a Merge Join: a slow sort or an index scan over all orders
SET enable_mergejoin = off;   -- expect a Nested Loop
```

In the nested loop, look at the inner scan of the table with the index: `loops=100000`, a tiny time per loop, and more than two million buffers in total. (If PostgreSQL puts `orders` outside and `customers` inside, `loops` is up to 2,000,000, or you see a `Memoize` node with its hit counts. The lesson is the same.) Expect several times the runtime of the hash join.

```sql
RESET enable_hashjoin;
RESET enable_mergejoin;
```

**Conclude:** the planner's choice was right, and now you know by how much. **This is a diagnostic tool, never a production fix.** The setting would apply to all queries, also those that need a hash join.

### 7.4 Experiment 3: a disk sort

**4.** Trigger a disk sort:

```sql
SET work_mem = '64kB';
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE tenant_id <= 5 ORDER BY total;
```

Find `external merge  Disk:` in the output, and `temp read=… written=…` in the buffers. 64 kB is the smallest allowed value. Now raise it and repeat the query each time:

```sql
SET work_mem = '4MB';     -- the default: still external merge
SET work_mem = '64MB';    -- quicksort  Memory:
RESET work_mem;
```

**Conclude:** between 4 MB and 64 MB there is a limit from which the sort fits in memory. If it still says `external` at 64 MB, try `128MB`.

### 7.5 Experiment 4: reproduce §5.3 and §5.4

For §5.3, run the "latest 20" query of tenant 7 three times: without an index, with `(tenant_id)`, and with `(tenant_id, created_at)`. Write down the buffers: about 16,820, 15,300 and 23.

For §5.4, run the Medellín query and look at the estimate of the `Seq Scan on customers`: about 100, against about 10,000 actual rows. Then run the `CREATE STATISTICS` statement and `ANALYZE customers;`, and repeat. The estimate should be close to 10,000 and the nested loop gone.

**If the estimate doesn't change:** you probably forgot the `ANALYZE`. Check that the object exists and has data:

```sql
SELECT statistics_name, attnames, dependencies FROM pg_stats_ext;
```

`dependencies` shows entries such as `"3 => 4": 1.000000` (the exact format depends on the version): column 3 (`country`) determines column 4 (`city`) completely.

### 7.6 Experiment 5: save and compare plans

**5.** The practice harness has a small tool that runs a query several times, stores the fastest plan and compares two of them. In a normal terminal (not in `psql`), from the root of the repo:

```bash
cd practice/harness
export DSN=postgresql://lab:lab@127.0.0.1:5445/lab
Q="SELECT * FROM orders WHERE customer_id = 500 AND status = 'paid'"

uv run --with "psycopg[binary]" explain_diff.py capture before "$Q"
docker exec pg-plans psql -U lab lab -c "CREATE INDEX idx_orders_customer_status ON orders (customer_id, status)"
uv run --with "psycopg[binary]" explain_diff.py capture after "$Q"
uv run --with "psycopg[binary]" explain_diff.py compare before after
```

`DSN` is the connection address. `uv run --with …` runs the script in a temporary environment that has the PostgreSQL driver psycopg installed. `capture` saves the plan as JSON in `results/explain/`. `compare` prints time and buffers side by side and marks suspicious things such as misestimates and disk sorts with ⚑.

**Expect** fewer buffers after the index: about 23 before (20 orders fetched, 18 discarded) and about 5 after. For a visual tree you can paste a plan into explain.dalibo.com. ⚠️ Plans contain table names and values from your queries. Don't paste plans from an employer's database into a public website.

### 7.7 Experiment 6: rehearsal

**6. Rehearsal:** pick one plan and explain it out loud in English in under 60 seconds, following the §5.2 structure: total time, dominant node, loops multiplier, rows removed, fix. Try it with this one first. You haven't seen it before:

```text
 Limit  (cost=0.43..1204.10 rows=10 width=120) (actual time=8840.200..8840.900 rows=3.00 loops=1)
   Buffers: shared hit=402118 read=1571204
   ->  Index Scan Backward using idx_payments_created on payments  (cost=0.43..2407341.00 rows=20000 width=120) (actual time=95.100..8840.880 rows=3.00 loops=1)
         Filter: ((merchant_id = 9120) AND (status = 'failed'::text))
         Rows Removed by Filter: 1999997
         Buffers: shared hit=402118 read=1571204
 Execution Time: 8841.000 ms
```

<details markdown="1">
<summary><strong>Model answer</strong></summary>

> "This query takes 8.8 seconds to return three rows. It wants the latest ten failed payments of one merchant. There is only one node that matters, an index scan that walks the index on `created_at` backwards, from the newest payment. The loops count is one, so there is no multiplier here.
>
> The problem is the filter. The index knows only the time, not the merchant or the status. So every payment is fetched and checked, and two million were discarded. The buffers confirm it: almost two million page accesses, and 1.5 million of them were not in PostgreSQL's cache.
>
> The planner chose this because of the `LIMIT`. It estimated 20,000 matching rows, so it expected to find ten of them early and stop. In reality there are only three, so it never reached ten and walked the whole index.
>
> The fix is an index that starts with the two equality columns and ends with the sort column: merchant, status, created_at. Then it reads three entries and stops. The wrong estimate also tells me to check the statistics: merchant and status are probably correlated."

This pattern, `ORDER BY … LIMIT` with a walk along the wrong index, is common in production. It is fast for merchants with many matches and very slow for those with few.

</details>

### 7.8 Clean up

```sql
DROP STATISTICS IF EXISTS customers_geo;
DROP INDEX IF EXISTS idx_orders_customer, idx_orders_customer_status, idx_orders_tenant, idx_orders_tenant_created;
```

`docker stop pg-plans` keeps the data for later. `docker rm -f -v pg-plans` deletes the container and its data.

---

## 8. 🎯 Interview answers

**Q: "How do you debug a slow query?"**

> "I work top-down. First, find *which* query — `pg_stat_statements` sorted by total execution time, not mean, because a 5 ms query called two million times matters more than a slow nightly report.
>
> Then `EXPLAIN (ANALYZE, BUFFERS)` on it. I look at three things in order. **One:** estimated rows versus actual rows — if those differ by orders of magnitude, the planner made every downstream decision on bad information, and the fix is statistics, not the query. **Two:** the `loops` count, because reported times are per-loop; a node at 0.8 ms with 50,000 loops is 40 seconds. **Three:** `Buffers` — how many pages it touches for the rows it returns, and `shared read` versus `shared hit`, which tells me whether I'm I/O bound.
>
> Common findings: a Nested Loop chosen from a bad estimate that should have been a Hash Join; a `Rows Removed by Filter` count showing the index gets me to the right table but not the right rows, meaning I need a composite index; or a Sort spilling to disk with `external merge`, which is a `work_mem` problem if I really need to sort all those rows.
>
> The thing I'm careful about is treating `enable_nestloop = off` as a fix. That's a diagnostic — it confirms the hypothesis. The actual fix is making the estimate correct."

**Q: "What's the difference between EXPLAIN and EXPLAIN ANALYZE?"**

> "`EXPLAIN` shows the chosen plan with estimates and doesn't run the query. `EXPLAIN ANALYZE` runs it and adds the real times and row counts. So a write is really executed: I wrap it in a transaction and roll back. And a slow query really takes its full time: in production I set a `statement_timeout` or use a replica."

**Q: "The plan says cost=1200. Is that milliseconds?"**

> "No. It's an arbitrary unit where reading one page sequentially costs 1.0. It's only meaningful for comparing plans of the same query. For milliseconds I need `ANALYZE` and the actual time."

**Q: "When is a Seq Scan the right choice?"**

> "When the table is small, or when the query needs a large part of it. Then one sequential pass is cheaper than jumping to a random page per row. The usual rule of thumb is above 5 to 10% of the rows, but there's no fixed number: it depends on how many rows fit on a page and whether they're stored in index order, and a bitmap scan moves the limit up. The planner is usually right, so I verify the row estimate before I try to override it."

**Q: "The estimate is 100 rows and the actual number is a million. What now?"**

> "I go to the lowest node where they differ, because errors multiply upwards. Then I look for the cause. Stale statistics: run `ANALYZE`. Several conditions on related columns, like city and country: the planner multiplies them as if independent, so I create extended statistics. A function around the column: I rewrite the condition. A generic plan from a prepared statement: I compare it with a custom plan. I only change the query or add an index after the estimate is right."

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
11. What is the difference between `Index Cond` and `Filter` in an index scan?
12. A parent node shows 128 ms and its only child 122 ms. How long did the parent take by itself?
13. The planner has perfect statistics for `city` and for `country`, but `WHERE city = … AND country = …` is estimated 20 times too low. Why, and what is the fix?
14. Your fix reduced the pages from 231,000 to 17,600, but the time didn't change on your laptop. Is the fix useless?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** It executes the statement, so an `UPDATE` or `DELETE` really changes data: use `BEGIN … ROLLBACK`. And it runs to the end, so a 40-minute query loads the server for 40 minutes: use `statement_timeout`, a replica, or plain `EXPLAIN` first. (§1.3)

**2.** 0.83 ms × 48,210 ≈ 40 seconds, and it returned 25 × 48,210 ≈ 1.2 million rows. Both values are averages per loop. (§2.6)

**3.** Don't touch the query yet. Find the lowest node where estimate and reality differ. Run `ANALYZE` on that table. If the estimate is still wrong, look for correlated columns (extended statistics), a function on the column (rewrite it), a skewed column (larger statistics target) or a generic plan. Then look at the new plan. (§2.10)

**4.** An Index Scan reads index entries and fetches each row from the table, in index order. An Index Only Scan takes the values from the index and visits the table only for pages that aren't marked all-visible. A Bitmap Heap Scan first collects all matching addresses and then reads each table page once, in physical order; it loses the index order. (§3.1)

**5.** It wins when the outer side has few rows and the inner side has an index: ten rows, ten lookups. It is catastrophic when the outer side was estimated at a few rows and has hundreds of thousands, because its cost grows in proportion to them. (§3.2)

**6.** That rows were read and then thrown away. If the number is large compared with the rows returned, the index (or the lack of one) doesn't cover this condition. Consider adding the filter column to the index. In an inner scan, the number is an average per loop, so multiply it. (§3.1, §5.2)

**7.** The sort didn't fit in `work_mem` and used 24 MB of temporary files. First try to sort less: fewer rows, fewer columns, a `LIMIT`, or an index that delivers the order. Otherwise raise `work_mem` for this statement with `SET LOCAL`, to two or three times the disk size. Not globally, because the limit applies to each sort of each connection. (§5.5)

**8.** The total is the load on the server: calls × mean. A 5 ms query with 2 million calls uses 10,000 seconds; a 30-second report that runs once uses 30. (§6.1)

**9.** Before version 12, a CTE was always computed separately, and conditions from outside couldn't reach inside. Since 12, a CTE that is used once, isn't recursive and has no side effects is merged into the main query. `MATERIALIZED` and `NOT MATERIALIZED` choose explicitly. (§4.1)

**10.** A generic plan of a prepared statement. After five executions PostgreSQL may use one plan for all values, built from average statistics, and it is wrong for the merchant with 5 million rows. Confirm it in `psql`: `PREPARE` the query, `SET plan_cache_mode = force_generic_plan`, `EXPLAIN ANALYZE EXECUTE` with the big merchant's id, and compare with `force_custom_plan`. (§4.3)

**11.** `Index Cond` is used to find the position in the index, so entries outside it are never read. `Filter` is checked after the row was fetched from the table. The work for the filtered rows has already been done. (§2.8, §3.1)

**12.** 6 ms. Times, costs and buffers of a node include its children. (§2.3)

**13.** The planner assumes that the columns are independent and multiplies their selectivities. A city determines its country, so the second condition removes nothing. `CREATE STATISTICS … (dependencies, mcv) ON city, country FROM …`, then `ANALYZE`. (§2.10, §5.4)

**14.** No. On the laptop all pages are in memory, where one access costs almost nothing. In production, with data larger than the cache and other queries competing for it, pages become disk reads. Page counts are the more stable measure. But say honestly that the time didn't change in your test, and measure on realistic data. (§2.7, §5.4)

</details>

**Tomorrow: normalization, constraints, and triggers — triggers were marked as a failed item on your scorecard.**
