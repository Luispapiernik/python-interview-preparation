# Week 1 Exam — Answer Key

> Grade honestly. Partial credit where noted. If your answer was *correct but you hesitated*, mark it down — hesitation is what cost you points in the real interview.
>
> Each answer has the same parts: a model answer you can say aloud, the reasoning, a **Marking** list that adds up to the points of the question, the usual wrong answers, and where to re-read. PostgreSQL output in this key is illustrative.

---

## Section A (35 pts)

### A1 — ACID (10 pts)

**Model answer.** "*Atomicity*: a transaction takes effect completely or not at all. PostgreSQL never overwrites a row, it writes new row versions stamped with the transaction's id. A rollback marks that id as aborted, and everybody ignores its versions. *Consistency*: every transaction leaves the database with all declared constraints satisfied. *Isolation*: concurrent transactions don't disturb each other, to a degree I choose with the isolation level. PostgreSQL uses MVCC, row versions plus snapshots, row locks between writers, and SSI at the Serializable level. *Durability*: once `COMMIT` returns, the data survives a crash, because the write-ahead log was flushed to disk with fsync first. The odd one out is consistency. The engine guarantees A, I and D. C depends on the rules *I* declared. If I never wrote a business rule as a constraint, no ACID database enforces it."

**Why it is right, step by step.** A transfer of 100 from A to B is two `UPDATE`s. Ask what can go wrong and which letter answers:

| What goes wrong | Letter | Mechanism in PostgreSQL |
|---|---|---|
| Crash after the debit, before the credit | A | No commit record in the log → the transaction id counts as aborted (`pg_xact` stores the status) → its row versions are invisible |
| The debit makes the balance −400 | C | `CHECK (balance >= 0)` rejects the statement |
| A report reads A after the debit and B before the credit | I | The report's snapshot does not contain the unfinished transaction |
| Power failure one second after "payment accepted" | D | The WAL was flushed before the answer; recovery replays it |

Two details that score in an interview:

- **Rollback is O(1).** Its time does not depend on how many rows were changed, because nothing is undone. The dead versions are removed later by vacuum.
- **Durability is adjustable.** `synchronous_commit = off` answers before the flush. A crash can then lose the last commits, up to about 600 ms with default settings, but never leaves half a transaction. And if the whole machine is lost, a flushed log on it does not help: that needs a synchronous standby.

**Marking (10 pts).**

- 2 pts for each property (8): 1 for the guarantee, 1 for the mechanism (A: aborted id + row versions; C: constraints; I: MVCC/snapshots; D: WAL flushed before the commit returns).
- 2 pts: C is the odd one out (1), because the engine can only enforce declared rules (1).
- Reciting the four guarantees without a mechanism gives at most 4 of the 8.

**Usual wrong answers.**

- *"Atomicity means that other transactions can't see half of it."* That is isolation. Atomicity is about failure and `ROLLBACK`.
- *"Consistency means that all replicas have the same data."* That is a different meaning of the word (question A2).
- *"Isolation means that transactions run one after the other."* Only Serializable promises a result *as if* they did. The default level does not.

**Re-read.** `week1_databases/01_acid_and_isolation.md` §2 and §5.1.

### A2 — CAP (10 pts)

**Model answer.** "CAP says: *while a network partition lasts*, a replicated system can't be both consistent and available. 'Pick two of three' is misleading, because partitions are not something I choose. Networks fail. The real decision is: when a partition happens, do I give up C or A? The C is linearizability: the system behaves like a single copy, and every read sees the latest completed write. It has nothing to do with the C in ACID, which means that declared constraints hold. The A means that every node that is running answers every request with a real result. It promises nothing about speed or about how fresh the answer is. CP examples are etcd and ZooKeeper: the minority side stops answering. AP examples are Cassandra with its default settings and Dynamo-style stores such as Riak: every node keeps answering, and differences are merged later."

**Why it is right, step by step.**

```text
        client 1: write x = 2                client 2: read x
               │                                    │
           ┌───▼───┐        link is cut        ┌────▼──┐
           │ node A│ ──────────✂────────────── │ node B│
           │  x=2  │                           │  x=1  │
           └───────┘                           └───────┘
```

Node B has two possible answers. It returns 1: available, but not linearizable, because the write had completed. Or it refuses: linearizable, but not available. It can't ask A, so there is no third answer.

- *Why "CA" is empty:* a system on several machines that "chooses no P" would need a network that never fails. A single PostgreSQL server has no partition to handle, so CAP says nothing about it.
- *The A is stricter and weaker than it sounds.* Stricter: one healthy node that refuses is enough to lose it. Weaker: an answer after ten minutes counts. So it is not the availability of your service level agreement.
- *The choice is per operation.* Cassandra sets the consistency level per query. The same shop can refuse a payment and still show the catalogue.

**About DynamoDB.** Many lists call it AP. The label belongs to *Dynamo*, the internal Amazon system of the 2007 paper. In DynamoDB, within one region, a leader confirms writes with a majority of the replicas; the default *read* may be stale, and `ConsistentRead=True` gives the latest value. Global tables in their default mode copy between regions asynchronously, and that part is AP. MongoDB with majority write concern (a write counts when a majority of nodes has it) is usually listed as CP.

**Marking (10 pts).**

- 2 pts: the statement: during a partition, not both.
- 3 pts: partitions are not optional (1½); the choice is C or A *when* one happens (1½).
- 2 pts: C = linearizability (1); C in ACID = declared constraints (1).
- 1 pt: A says nothing about latency (or about freshness).
- 2 pts: one CP and one AP example, with what each does during a partition (1 each).

**Usual wrong answers.**

- *"We use PostgreSQL, so we are CA."* See above. With replicas you do have a network between copies.
- *"AP systems are inconsistent."* They may return old values during a partition and repair the differences afterwards.
- *"CP means that the whole system is down."* The majority side keeps working. Only the nodes in the minority refuse.

**Re-read.** `week1_databases/02_cap_and_distributed.md` §1, §2 and §3.2.

### A3 — PACELC (5 pts)

**Model answer.** "PACELC extends CAP: if there is a **P**artition, choose **A** or **C**; **E**lse, choose **L**atency or **C**onsistency. It is more useful because partitions are rare, and the second choice is there on every request. PostgreSQL with asynchronous replicas is PC/EL. During a partition only one primary accepts writes, so the data can't fork: PC. In normal operation a commit does not wait for the replicas, so replicas may return old data: EL."

**Why it is right, step by step.**

1. *The else branch in numbers.* The primary is in Zurich, the standby in Frankfurt, 8 ms round trip. Synchronous: each commit costs about 8 ms more, and the standby has everything. Asynchronous: no extra time, and the standby is some milliseconds behind.
2. *PC:* clients that can't reach the primary can't write. No second writer appears, so there are no conflicting versions.
3. *Say the limits of the label.* Replicas on the other side of the partition still answer **reads**, possibly stale. For those reads the system behaves like an AP system. And a failover to an asynchronous replica can lose commits that were already confirmed.
4. With `synchronous_standby_names` set, commits wait for a standby and the label moves to PC/EC.

**Marking (5 pts).**

- 2 pts: both halves of the acronym (1 each).
- 1 pt: more useful because the else branch applies all the time.
- 2 pts: PC with the reason "one primary, no forked writes" (1); EL with the reason "commit does not wait, replicas may lag" (1). Full marks also for a different label, if you separate writes from replica reads and argue correctly.

**Usual wrong answers.**

- *"Asynchronous replicas make it PA."* The replicas don't accept writes. The A of the theorem needs every node to answer *every* request.
- *"Choosing async replicas is a CAP decision."* It is a decision of the else branch: you save a round trip on every write.

**Re-read.** `week1_databases/02_cap_and_distributed.md` §4.

### A4 — Anomalies (5 pts)

**Model answer** (say the definition, then the two transactions):

| Anomaly | Definition | Example |
|---|---|---|
| **Dirty read** | Reading data that another transaction has not committed | T1 sets the balance to 500; T2 reads 500; T1 rolls back. T2 used a value that never existed |
| **Non-repeatable read** | Reading the *same row* twice gives different values | T1 reads 100; T2 sets it to 200 and commits; T1 reads again → 200 |
| **Phantom read** | Running the *same condition* twice gives a different set of rows | T1 counts 5 open orders; T2 inserts an open order and commits; T1 counts again → 6 |
| **Lost update** | Two transactions read a value, compute, and write the *same row*; one change disappears | Both read stock 5, both write 4. Two items were sold, the stock went down by one |
| **Write skew** | Two transactions read overlapping data, check a rule, and write *different rows*; together they break the rule | Both doctors see "2 on call", each takes *themselves* off. Nobody is on call |

**Why it is right, step by step.** Two questions separate the five:

1. *Is only one transaction reading?* Dirty, non-repeatable and phantom read are about what a **reader** sees: uncommitted data, a changed row, a changed set.
2. *Do both write?* The same row → lost update. Different rows → write skew. That is why a row lock or a version column on the written row stops the first and not the second: in write skew there is no row that both write.

```text
write skew       T1 (Alice)                        T2 (Bob)
   1             SELECT count(*) on call → 2
   2                                               SELECT count(*) on call → 2
   3             UPDATE own row, off duty; COMMIT
   4                                               UPDATE own row, off duty; COMMIT   → 0 on call
```

**Marking (5 pts).** 1 pt per anomaly: ½ for the definition, ½ for an example with two transactions in a correct order.

**Usual wrong answers.**

- *Phantom explained as a changed value.* A changed value in a known row is a non-repeatable read. A phantom is a row that appears in or disappears from the result of a condition.
- *Lost update explained as a rollback.* Both transactions commit successfully. That is what makes it dangerous.

**Re-read.** `week1_databases/01_acid_and_isolation.md` §3.

### A5 — Isolation levels (5 pts)

**Model answer.** The table of the SQL standard, with write skew added:

| Level | Dirty | Non-repeatable | Phantom | Write skew |
|---|---|---|---|---|
| Read Uncommitted | possible | possible | possible | possible |
| Read Committed | ✘ prevented | possible | possible | possible |
| Repeatable Read | ✘ prevented | ✘ prevented | possible *(per standard)* | possible |
| Serializable | ✘ prevented | ✘ prevented | ✘ prevented | ✘ prevented |

"PostgreSQL's default is `READ COMMITTED`: each *statement* gets its own snapshot. It deviates from the standard in a good direction: its `REPEATABLE READ` is snapshot isolation and also prevents phantoms."

**Why it is right, step by step.**

- **Read Committed** takes a snapshot per statement. A snapshot contains only committed data → no dirty reads. The next statement has a new snapshot → the other two are possible.
- **Repeatable Read** takes one snapshot for the whole transaction. New rows of others are not in it → no phantoms either, although the standard would allow them.
- **Serializable** adds the tracking of read-write dependencies (SSI) and aborts a transaction when the pattern could produce a result that no serial order gives.
- *Lost update* is not in the table of the standard. In PostgreSQL it is possible in Read Committed. In Repeatable Read the second writer gets the error `40001`, and you retry the whole transaction.

**Each of these earns the point for the deviation:**

- `READ UNCOMMITTED` behaves like `READ COMMITTED`. Uncommitted versions are never visible to others.
- `REPEATABLE READ` prevents phantoms.
- `SERIALIZABLE` uses SSI, which detects conflicts and aborts. The classic textbook method, two-phase locking, blocks instead. (Strictly, the standard describes results and not methods, so this is a deviation from the usual implementation.)

**Marking (5 pts).**

- 3 pts: the table (1 for each of the levels Read Committed, Repeatable Read, Serializable).
- 1 pt: default Read Committed, with "snapshot per statement".
- 1 pt: one deviation.

**Usual wrong answers.**

- *"The default is Repeatable Read."* That is MySQL's InnoDB.
- *"Repeatable Read protects me from write skew."* It does not. Only Serializable, an explicit lock or a constraint does.

**Re-read.** `week1_databases/01_acid_and_isolation.md` §4.

---

## Section B (30 pts)

### B1 — EXPLAIN vs EXPLAIN ANALYZE (5 pts)

**Model answer.** "`EXPLAIN` shows the plan the optimizer chose, with *estimated* costs and row counts. It does not run the query. `EXPLAIN ANALYZE` *runs* the query and adds the real times, row counts and loops. Two hazards in production: it really performs the statement, so an `UPDATE` or `DELETE` changes data; I wrap it in `BEGIN … ROLLBACK`. And it runs to completion, so a 40-minute query takes 40 minutes and loads the server; I set `statement_timeout` first, or use plain `EXPLAIN` or a replica."

**Why it is right, step by step.**

```sql
BEGIN;
SET LOCAL statement_timeout = '30s';   -- only for this transaction; cancels a longer statement
EXPLAIN (ANALYZE, BUFFERS) UPDATE orders SET status = 'x' WHERE id = 1;
ROLLBACK;                              -- the change is undone
```

The `ROLLBACK` does not undo everything. Row locks were held until then, sequence numbers stay consumed, and the dead row versions remain until vacuum removes them. For one row nobody cares; for a million rows it matters.

You need the real numbers because the most valuable information is the *difference* between estimated and actual rows. Plain `EXPLAIN` can't show it.

**Marking (5 pts).**

- 2 pts: estimates only, not executed (1); executed, with actual numbers (1).
- 3 pts: hazard 1: writes really happen (1), with the remedy `BEGIN … ROLLBACK` (½); hazard 2: full duration, load and locks (1), with a remedy (½).
- Also accepted as a hazard: reading the clock for every row makes plans with many cheap rows look slower. `EXPLAIN (ANALYZE, TIMING OFF)` avoids most of it.

**Usual wrong answers.**

- *"`EXPLAIN ANALYZE` updates the statistics."* That is the separate command `ANALYZE`. The two share only the word.
- *"The cost is in milliseconds."* Cost is an abstract unit. By default a sequential page read counts as 1.

**Re-read.** `week1_databases/04_explain_analyze.md` §1.

### B2 — Diagnose a plan (10 pts)

**Model answer.**

- **(a)** "The time on a node is an average *per loop*. The inner scan took 0.78 ms and ran 48,210 times: 0.78 × 48,210 ≈ 37,600 ms, so about 37.6 of the 38.2 seconds."
- **(b)** "Estimated `rows=4`, actual `rows=1204331`. That is wrong by a factor of 300,000. The planner chose this plan for a result of four rows."
- **(c)** "Outside: the scan read the whole `customers` table, a million rows, to keep 48,210. There is no index on `region`. Inside: the index finds the customer, but the date is checked *after* fetching the rows. It throws away 1,180 rows per loop to keep 25. The index doesn't fit the query."
- **(d)** "First a composite index on `orders (customer_id, created_at)`, so that the date becomes part of the index search. Second, an index on `customers (region)`, which can save at most the 88 ms of the outer scan. And I run `ANALYZE` on both tables, because of (b)."

```sql
CREATE INDEX CONCURRENTLY idx_orders_cust_created ON orders (customer_id, created_at);
CREATE INDEX CONCURRENTLY idx_customers_region    ON customers (region);
ANALYZE customers;      -- not DDL: refreshes the statistics behind the estimate
ANALYZE orders;
```

**Why it is right, step by step.**

1. *Check (a) with the rows:* 25 × 48,210 = 1,205,250, which matches the 1,204,331 rows of the join. `rows` is an average per loop too, and it is rounded.
2. *The work thrown away:* each loop reads 25 + 1,180 = 1,205 rows. In total 48,210 × 1,205 ≈ 58 million rows are fetched from the table, and 1.2 million are used.
3. *Why the composite index helps:* it is sorted by customer, and inside each customer by date. The seven recent days of one customer are 25 neighbouring entries. In the new plan both conditions stand in the `Index Cond` line, and `Rows Removed by Filter` disappears. With about 0.01 ms per loop, the inner side needs roughly half a second instead of 37.
4. *Does the nested loop have to go?* No. 48,210 cheap lookups are fine. A hash join would have to read all recent orders, and without an index that starts with `created_at` that means the whole table. With better statistics the planner may choose a different join. Let it decide, and measure again.
5. *Why `ANALYZE` is not enough by itself:* it corrects the estimate, but no index offers the two conditions together.

**Marking (10 pts).**

- (a) 3 pts: `actual time` is per loop (1), multiplied by `loops` (1), about 37 to 38 s (1).
- (b) 2 pts: the pair *estimated 4, actual 1.2 million*. ½ for `loops=48210` alone: it shows where the time goes, not that the planner was misinformed.
- (c) 2 pts: outer: full scan, no index on `region` (1); inner: the filter runs after the fetch, wrong index columns (1).
- (d) 3 pts: the composite index in the right column order (1½) with the reason (½); the index on `region` with the reason (1).

**Usual wrong answers.**

- *"The index scan is fast, 0.78 ms."* The most frequent reading error. Always multiply by `loops`.
- *"`SET enable_nestloop = off`."* This is a tool for diagnosis: you see what the alternative would cost. It is not a fix. Take off 1 pt.
- *"An index on `(created_at, customer_id)`."* The range column comes first, so the search inside one customer is impossible. Equality columns first.
- *"The sequential scan is the problem, because Seq Scan is always bad."* It costs 88 ms of 38,000.

**Re-read.** `week1_databases/04_explain_analyze.md` §2.6 and §5.2, which walks through nearly the same plan.

### B3 — Composite index (5 pts)

**Model answer.**

| Predicate | Verdict | Why |
|---|---|---|
| `WHERE a=1` | **Fully used** | seeks on the first column |
| `WHERE b=2` | **Unused** | no condition on `a`, so there is no place to start |
| `WHERE a=1 AND c=3` | **Partially** | seeks on `a`; `b` is missing, so `c` is checked on every entry with `a=1` |
| `WHERE a>1 AND b=2` | **Partially** | walks the whole range `a>1`; `b` is checked on each entry |
| `WHERE a=1 AND b=2 AND c=3` | **Fully used** | the complete prefix |

**Why it is right, step by step.** The index is sorted by `a`, inside equal `a` by `b`, inside equal `b` by `c`:

```text
(1,1,1) (1,1,2) (1,1,3) (1,2,1) (1,2,2) (1,2,3) (2,1,1) (2,1,2) (2,2,1) (2,2,2)
                        └────── a=1, b=2 ─────┘                 └── a=2, b=2 ─┘
└──────────────────── a=1 ────────────────────┘
```

`a=1` and `a=1 AND b=2` are each one connected block: jump to the start, read to the end. The entries with `b=2` are pieces in different places. The same holds for `a>1 AND b=2`: the matching entries are scattered inside the range.

**The exception worth naming.** Since PostgreSQL 18 a **skip scan** can answer `WHERE b=2` by jumping to `(1,2)`, `(2,2)`, `(3,2)` and so on, one jump per value of `a`. The planner uses it when `a` has few distinct values. Give the classic rule first, then this exception.

**Marking (5 pts).** 1 pt per row: ½ verdict, ½ reason. "Unused, except for a skip scan in PostgreSQL 18+" is the best answer for row 2, and "unused" also gets the full point.

**Usual wrong answers.**

- *"`a=1 AND c=3` can't use the index."* It can, for `a`.
- *"The order in the `WHERE` clause matters."* It doesn't. Only the column order in the index does.

**Re-read.** `week1_databases/03_indexes.md` §3.2 and §3.4.

### B4 — Why an index isn't used (5 pts)

**Model answer.** Any five of these:

1. **The condition matches too many rows.** Reading everything in sequence is cheaper than many jumps. "5 to 10% of the table" is a common rule of thumb, not a fixed limit.
2. **A function on the column.** `WHERE date(created_at) = '2026-01-01'`: the index is sorted by the timestamp and knows nothing about the function's result. Write a range on `created_at`.
3. **A type conversion on the column.** `WHERE id = 123.0` compares `id::numeric`. Fix the parameter's type.
4. **Stale statistics.** The planner believes something wrong about the table. Run `ANALYZE`.
5. **A leading wildcard.** `LIKE '%foo'` has no beginning to search for. A trigram index, which stores all groups of three letters, helps.
6. **Not a left prefix** of a composite index (B3).
7. **A small table.** Its few pages are read at once.
8. **`OR` over different columns,** when one side has no index.
9. **A partial index** whose condition the query does not contain, or an **`INVALID`** index after a failed concurrent build.

**Why it is right, step by step.** Sort them into two groups, and you can rebuild the list in the interview:

- *It can't:* 2, 3, 5, 6, 8, 9. The order of the index doesn't help this condition. Test: `SET enable_seqscan = off;` in your own session. If the plan still does not use the index, it can't.
- *It doesn't want to:* 1, 4, 7. It could, but the estimate says the scan is cheaper. For 1 and 7 the planner is right. For 4 its information is wrong.

The question says "correctly decline". Number 4 is the borderline case: the decision is right for the data the planner knows. Accept it.

**Marking (5 pts).** 1 pt per distinct reason: ½ for the name, ½ for the explanation. "Function" and "cast" count as two.

**Usual wrong answers.**

- *"PostgreSQL forgot the index" or "I should force it with a hint."* PostgreSQL has no hints in its core (version 19 ships an optional extension, `pg_plan_advice`). Find out which group you are in.
- *"The table is large, so it needs too long."* Large tables are where indexes help most.

**Re-read.** `week1_databases/03_indexes.md` §5.

### B5 — CREATE INDEX CONCURRENTLY (5 pts)

**Model answer.** "It builds an index without blocking writes. A plain `CREATE INDEX` takes a lock that lets reads continue but makes every `INSERT`, `UPDATE` and `DELETE` wait until the build is finished. On a large production table that is an outage. The price: it scans the table twice, waits for older transactions, takes two to three times as long, and can't run inside a transaction block. The failure mode: if it is cancelled, or finds a duplicate for a unique index, it leaves an `INVALID` index. Queries never use it, but writes may still have to maintain it. I look for it, drop it, fix the cause and build again."

**Why it is right, step by step.**

1. *Why two scans?* Writes continue during the first scan, so it misses rows. The second scan adds them.
2. *Why does it wait?* A transaction that is older than the index might still use a plan or a snapshot without it. One forgotten open transaction can hold up the build for hours. Look in `pg_stat_activity`.
3. *Why can't it be rolled back as a whole?* It commits several small transactions. That is also why it can't stand between `BEGIN` and `COMMIT`, and why migration tools need a special setting.
4. *Recovery:*

```sql
SELECT indexrelid::regclass AS index_name FROM pg_index WHERE NOT indisvalid;
DROP INDEX CONCURRENTLY idx_name;
-- fix the cause, for example the duplicates, then CREATE INDEX CONCURRENTLY again
```

`pg_index` is the catalog table with one row per index, and `::regclass` turns the internal number into the index name. A running build is also shown as invalid, so check first that none is in progress (`pg_stat_progress_create_index`).

**Marking (5 pts).**

- 2 pts: does not block writes (1); a plain build blocks all writes for its whole duration (1).
- 1 pt: one cost: longer, two scans, or no transaction block.
- 2 pts: an `INVALID` index remains (1); it costs writes and disk space, is never used, and must be dropped (1).

**Usual wrong answers.**

- *"A plain `CREATE INDEX` blocks reads too."* It doesn't. Reads continue, writes wait.
- *"Use `IF NOT EXISTS` to retry."* It checks only the *name*. If the invalid index is there, the command does nothing and reports success.

**Re-read.** `week1_databases/03_indexes.md` §4.7.

---

## Section C (15 pts)

### C1 — Normal forms (5 pts)

**Model answer.** "*First normal form*: every column holds one value, there are no repeating groups, and each row can be identified by a key. *Second*: first, and every non-key column depends on the *whole* of each candidate key, not on a part of it. *Third*: second, and no non-key column depends on another non-key column. Second normal form has no work to do when every candidate key is a single column, because a single column has no parts."

**Why it is right, step by step.** One table that breaks all three, with the key `(order_no, sku)`:

```text
order_items(order_no, sku, quantity, phones, product_name, customer_email, customer_city)
```

| Column | Problem | Form broken | Repair |
|---|---|---|---|
| `phones = '079…, 031…'` | several values in one column | 1NF | a table with one row per phone |
| `product_name` | depends on `sku` only, a part of the key | 2NF | `products(sku, product_name)` |
| `customer_email` | depends on `order_no` only, also a part of the key | 2NF | `orders(order_no, customer_email)` |
| `customer_city` | after that move: depends on `customer_email`, which is not a key of `orders` | 3NF | `customers(email, city)` |

The purpose is the same each time: store each fact once. If the product's name is written in 10,000 order lines, somebody will correct it in 9,999 of them.

Memory aid: every non-key column depends on *the key* (1NF), *the whole key* (2NF), *and nothing but the key* (3NF).

**Marking (5 pts).**

- 1 pt: 1NF: atomic values, no repeating groups.
- 2 pts: 2NF: depends on the *whole* key (1), partial dependency named or shown (1).
- 1 pt: 3NF: no dependency between non-key columns (transitive).
- 1 pt: 2NF is automatic when every candidate key has one column.

**Usual wrong answers.**

- *"I added an `id` column as the primary key, so 2NF is solved."* `(order_no, sku)` is still a candidate key, and `product_name` still depends on a part of it. The redundancy is still there.
- *"3NF means no duplicates."* Foreign key values repeat, and that is fine. *Facts* must not repeat.

**Re-read.** `week1_databases/05_schema_triggers_sp.md` §1.

### C2 — BEFORE vs AFTER triggers (6 pts)

**Model answer.**

| | BEFORE ROW | AFTER ROW |
|---|---|---|
| **Modify the row?** | ✅ Change `NEW` and return it | ❌ The row is already written |
| **Cancel the operation?** | ✅ `RETURN NULL` skips it for that row | ❌ Only by raising an exception, which aborts the whole statement |
| **Typical use** | Validation, default values, normalising | Audit log, rows in other tables, notifications |

"Returning `NULL` from a `BEFORE ROW` trigger silently skips the operation for that row. That is dangerous because the statement still reports success. The client gets no error; only the row count, `INSERT 0 0`, shows it, and most code never checks that. If a row must be refused, I raise an exception."

**Why it is right, step by step.** For each row PostgreSQL runs: `BEFORE ROW` triggers → constraint checks → write → later the `AFTER ROW` triggers.

- `BEFORE` sees `NEW` while it exists only in memory, so changing it is free. It is not certain that the row will be written: a constraint can still refuse it. So it is the wrong place for an audit entry.
- `AFTER` sees the final row. The return value is ignored.

The usual accident:

```sql
CREATE FUNCTION normalise_email() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.email IS NULL THEN
    RETURN NULL;                 -- ❌ the author meant "do nothing"; the row disappears
  END IF;
  NEW.email := lower(NEW.email);
  RETURN NEW;                    -- ✅ always the row that shall be written
END; $$;
```

Correct for the first branch: `RETURN NEW`, or `RAISE EXCEPTION 'email is required'`. A related trap: in a `BEFORE DELETE` trigger, `NEW` is null, so `RETURN NEW` prevents every delete. Return `OLD` there.

**Marking (6 pts).**

- 3 pts: one per row of the table.
- 1 pt: `RETURN NULL` skips the operation *for that row*.
- 2 pts: dangerous because the statement reports success (1), only the row count shows it, better raise an exception (1).

**Usual wrong answers.**

- *"`RETURN NULL` inserts a row of NULLs."* It inserts nothing.
- *"`RETURN NULL` rolls the transaction back."* It doesn't. Everything else in the statement and the transaction continues.
- *"An AFTER trigger runs after the commit."* It runs after the row change, inside the same transaction. A rollback also removes what the trigger wrote.

**Re-read.** `week1_databases/05_schema_triggers_sp.md` §4.2 to §4.8.

### C3 — When to use a trigger; FUNCTION vs PROCEDURE (4 pts)

**Model answer.** "I use a trigger when a rule must hold *whoever* writes: the application, a migration script, a second service, or a person at `psql`. An audit log is clearly right: if it lived in the application, every other path would bypass it. Sending an e-mail or calling an API is clearly wrong. The trigger runs inside the caller's transaction: it holds the locks while the mail server answers, and if the transaction rolls back, the e-mail is already sent. Business logic in general belongs in the application, where I can see, test and debug it. PostgreSQL has both kinds of routine because of transaction control. A `FUNCTION` runs inside the query that calls it and can't commit. A `PROCEDURE`, called with `CALL`, can commit and roll back inside its body, so it can process a large job in small batches."

**Why it is right, step by step.**

- *Why can't a function commit?* You can write `SELECT f(id) FROM orders`. If `f` committed at row 500, the running `SELECT` would lose its transaction in the middle. A procedure is a statement of its own, so there is no surrounding query.
- *What are batches good for?* Archiving two million rows in one transaction holds locks for minutes, prevents vacuum from cleaning, and loses everything on an error at 95%. A procedure that commits every 1,000 rows has none of these problems.
- *The condition:* the `CALL` itself must not be inside an open transaction. After `BEGIN; CALL …` the first `COMMIT` in the body fails with `invalid transaction termination`.
- *If a trigger must cause an external effect:* let it write a row to an outbox table in the same transaction. A worker sends the message later.

**Marking (4 pts).**

- 2 pts: right use, with the reason "every access path" (1); wrong use: external side effect, inside the caller's transaction (1).
- 2 pts: only a procedure can commit inside its body (1); batches, or `CALL` against use inside a query with a return value (1).

**Usual wrong answers.**

- *"Procedures are precompiled and therefore faster."* This is folklore from other database systems and not the difference here.
- *"Triggers can't be bypassed."* Almost true. `TRUNCATE` skips row triggers, and a table owner can disable them.

**Re-read.** `week1_databases/05_schema_triggers_sp.md` §4.12 and §5.

---

## Section D (20 pts)

### D1 — Scale a saturated PostgreSQL (8 pts)

**Model answer.** "First I measure: which resource is full, CPU, disk or locks, and which queries use it. `pg_stat_statements`, sorted by *total* time, shows them. Then I climb a ladder, from cheap and reversible to expensive and permanent. Fix queries and indexes. Pool the connections. Take a bigger machine. Cache hot reads. Add read replicas and handle their lag. Partition the large tables. Shard only when *writes* or data really no longer fit on one machine. I stop as soon as the measured load, times three, fits with some reserve."

**Why it is right, step by step.**

| # | Step | Why it comes before the next one |
|---|---|---|
| 1 | **Measure** | Every other step is a guess without it. Total time and not mean time: 1 ms × 50 million calls is more than 5 s × 10 calls |
| 2 | **Queries and indexes**, N+1 (one query per list item), missing foreign key indexes | Hours of work, often a factor of 10 to 1000 on the bad queries. Every later step would only multiply the waste |
| 3 | **Connection pooling**, for example PgBouncer in transaction mode | Each PostgreSQL connection is a process. Hundreds of them compete, also on a bigger machine. Urgent with many pods or Lambda functions |
| 4 | **Vertical scaling** | One restart, no code change, and it buys time for the rest |
| 5 | **Caching** (Redis; materialized views, which store the result of a query like a table) | Removes reads completely, but you must decide when an entry becomes invalid |
| 6 | **Read replicas** | More read capacity, but reads can be stale (question D2). No help for writes |
| 7 | **Partitioning** | Keeps indexes small, and old data goes away with `DROP TABLE` instead of a huge `DELETE`. It needs a change of the table design |
| 8 | **Sharding** | The only step that multiplies *write* capacity, and it costs joins, transactions and global uniqueness (question D3) |

*Do the arithmetic aloud.* Example: 2,500 queries per second at peak × 2 ms CPU each = 5 busy cores. Three times the traffic = 15 cores. That is one larger server, not a sharded cluster. If the average were 20 ms because of one bad query, it would be 150 cores: hence step 2 first.

The order is not a law. If a nightly report is what saturates the machine, move the report to a replica first. Say the measured reason.

**Marking (8 pts).** 1 pt for each step in a sensible place **with a reason**. Caching and replicas may be swapped. Sharding before query optimization: take off 3 pts. A list without any reason: at most 4.

**Usual wrong answers.**

- *"Move to a NoSQL database."* It does not fix the slow query, and the migration takes longer than the growth.
- *"Add replicas"* when the bottleneck is writes. Every replica must apply all writes too.
- *Raising `max_connections`* when connections run out. It increases the competition; a pool reduces it.

**Re-read.** `week1_databases/06_scaling.md` §1 and §2.

### D2 — "I just saved that and it's gone" (4 pts)

**Model answer.** "The violated guarantee is *read-your-writes*. The write went to the primary. The next read was sent to an asynchronous replica that had not yet replayed that commit. Three fixes. Simplest: send reads of data that the user is editing to the primary, or return the saved object in the response, so that no second read is needed. Next: after a write, send all reads of this user to the primary for some seconds. Precise: remember the WAL position of the write, the LSN, and read from a replica only when its replay position has passed it, otherwise from the primary."

**Why it is right, step by step.**

```text
t = 0 ms    PUT /profile   → primary, COMMIT at WAL position 0/3A2B1C8
t = 5 ms    GET /profile   → replica, has replayed up to 0/3A2B0F0   → old value
t = 40 ms   the replica has replayed 0/3A2B1C8                       → new value
```

**LSN** means *log sequence number*, a position in the write-ahead log.

| Fix | Correct when | Weak point |
|---|---|---|
| Critical reads from the primary | always, for these reads | you must know which reads are critical |
| Pin the user to the primary for N seconds | the lag is below N | fails exactly when the lag is large |
| LSN token | always | the token must travel with the session or the request |

For the token: after the commit, read `pg_current_wal_insert_lsn()` on the primary. On the replica, compare with `pg_last_wal_replay_lsn()`. PostgreSQL 19 can also wait: `WAIT FOR LSN '…'`.

**Marking (4 pts).**

- 1 pt: read-your-writes (also called read-your-own-writes).
- 1 pt: asynchronous replica, commit not replayed yet.
- 2 pts: three working fixes in increasing precision (1 pt for two).

**Usual wrong answers.**

- *Sticky routing: always the same replica for one user.* This gives **monotonic reads**: the user does not go *back* in time. But the chosen replica can still be behind the user's own write. It solves a different problem. No points as one of the three fixes.
- *"Eventual consistency is violated."* It isn't. The new value does arrive.
- *"Make replication synchronous."* With the default level the standby has only *stored* the log when the commit returns, and may not have *applied* it. You need `synchronous_commit = remote_apply`, and every commit then waits for the replica. Correct with that detail, but expensive.

**Re-read.** `week1_databases/06_scaling.md` §3.4 and §3.5; `week1_databases/02_cap_and_distributed.md` §6.4.

### D3 — What sharding costs (4 pts)

**Model answer.** "I lose joins across shards, transactions across shards, unique constraints and counters that are global, and cheap totals: a `COUNT(*)` must ask every shard. `hash(key) % N` is a poor function because the result depends on N. When I go from 4 to 5 servers, about 80% of the keys get a new place, so nearly all data moves. Consistent hashing replaces it: servers and keys are placed on a ring, a key belongs to the next server on the ring, and a new server takes over only about 1/N of the keys. In practice many systems use a fixed large number of logical shards and move whole shards."

**Why it is right, step by step.**

| Loss | Why | What you do instead |
|---|---|---|
| Joins across shards | the rows are on different machines | copy small tables to all shards; choose a shard key that keeps joined rows together |
| Transactions across shards | no common commit; two-phase commit can block | a *saga*: local transactions, with compensating steps for a failure |
| Global `UNIQUE`, global counters | each shard sees only its own rows | UUIDv7 or Snowflake ids: built from the time plus random bits or a machine number, so no coordination is needed |
| Cheap totals | every shard must answer (*scatter-gather*) | a separate analytics store, or prepared totals |
| Simple migrations and backups | N executions, some may fail; N slightly different moments | code that works with both schemas |

The modulo arithmetic: a key stays only if `h % 4 == h % 5`. In each block of 20 consecutive hash values that is true for 0, 1, 2 and 3, so 4 of 20 = 20% stay and 80% move. With a ring, the ideal is 1/5 = 20% moved.

**Marking (4 pts).**

- 2 pts: four different losses (½ each).
- 1 pt: changing N moves almost all keys.
- 1 pt: consistent hashing (or fixed logical shards) with "only about 1/N of the keys move".

**Usual wrong answers.**

- *"Modulo distributes the keys unevenly."* The distribution is fine. The problem is changing N.
- *"Consistent hashing prevents hot shards."* A single very large merchant is still on one shard. That is a question of the shard key.

**Re-read.** `week1_databases/06_scaling.md` §5.2 to §5.5.

### D4 — NOT NULL foreign key without an outage (4 pts)

**Model answer.** "I split each constraint into two steps: add it as `NOT VALID`, which needs a strong lock only for a moment and checks new rows, and then `VALIDATE` it, which reads the old rows under a weak lock that lets traffic continue."

```sql
SET lock_timeout = '3s';          -- run each statement in its own transaction (autocommit)

-- 1. the foreign key
ALTER TABLE orders ADD CONSTRAINT fk_cust
  FOREIGN KEY (customer_id) REFERENCES customers(id) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT fk_cust;

-- 2. NOT NULL
ALTER TABLE orders ADD CONSTRAINT customer_id_nn CHECK (customer_id IS NOT NULL) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT customer_id_nn;
ALTER TABLE orders ALTER COLUMN customer_id SET NOT NULL;   -- the valid CHECK proves it: no scan
ALTER TABLE orders DROP CONSTRAINT customer_id_nn;

-- 3. an index on the foreign key column
RESET lock_timeout;   -- a timeout during this build could leave an INVALID index (question B5)
CREATE INDEX CONCURRENTLY idx_orders_customer ON orders (customer_id);
```

"I set `lock_timeout` because DDL needs a strong lock. If a long query holds the table, my `ALTER` waits, and every later query on the table waits *behind* my `ALTER`. A statement of one millisecond becomes an outage. With the timeout it gives up after three seconds, and I try again."

**Why it is right, step by step.**

| Statement | Lock on `orders` | Duration | Traffic |
|---|---|---|---|
| `ADD FOREIGN KEY … NOT VALID` | `SHARE ROW EXCLUSIVE`, also on `customers` | moment | writes wait briefly |
| `ADD CHECK … NOT VALID` | `ACCESS EXCLUSIVE` | moment | everything waits briefly |
| `VALIDATE CONSTRAINT` | `SHARE UPDATE EXCLUSIVE` | minutes: reads 500 million rows | continues |
| `SET NOT NULL` with the valid `CHECK` (PostgreSQL 12+) | `ACCESS EXCLUSIVE` | moment | everything waits briefly |
| the naive `SET NOT NULL` | `ACCESS EXCLUSIVE` | minutes | **outage** |

- *Why two constraints?* A `NULL` in `customer_id` passes the foreign key check. A foreign key only says "if there is a value, it must exist".
- *Why its own transaction for each statement?* Locks are held until the *transaction* ends. `ADD` and `VALIDATE` in one transaction would keep the strong lock during the long scan.
- *Why the index?* Validation does not need it: it looks up `customers` through its primary key. But every later `DELETE` of a customer must find that customer's orders, and without the index it scans 500 million rows.
- *Before you validate:* look for orphans, orders whose customer does not exist. One of them makes `VALIDATE` fail.
- *Since PostgreSQL 18* step 2 is shorter: `ADD CONSTRAINT customer_id_nn NOT NULL customer_id NOT VALID`, then `VALIDATE CONSTRAINT customer_id_nn`.
- *If the column is new:* add it nullable, let the application write it, fill the old rows in small batches, and then do the steps above.

**Marking (4 pts).**

- 1 pt: foreign key with `NOT VALID` and `VALIDATE`.
- 1 pt: `NOT NULL` through a validated `CHECK`, or `NOT NULL … NOT VALID` in PostgreSQL 18+.
- 2 pts: a waiting DDL statement makes all later queries wait too (1½); `lock_timeout` limits the waiting, then retry (½).
- Index and orphans: mention both for a senior answer. Take off ½ pt if both are missing.

**Usual wrong answers.**

- *"`ADD CONSTRAINT` in one step at night."* The scan of 500 million rows blocks writes for its whole duration, at night too.
- *"`statement_timeout` is enough."* It limits the whole run time, so it would also kill the long, harmless `VALIDATE`. `lock_timeout` limits only the waiting for a lock.

**Re-read.** `week1_databases/06_scaling.md` §7.3 to §7.5.

---

## Section E (10 bonus pts)

### E1 — Data layer for a terminal system (5 pts)

**Model answer.** Graded on reasoning, not on one right design. A strong answer:

"Money first. **Payment state lives in PostgreSQL**: authorizations, voids and reversions are changes of one payment's state, and they need transactions, foreign keys and constraints. **Telemetry goes to a different place**: it is append-only, high in volume, read by terminal and time range, and losing one reading hurts nobody. I would start with a time-partitioned table or TimescaleDB, a PostgreSQL extension for time series, and take Cassandra or DynamoDB only if the measured write rate doesn't fit on one machine.

A void and a reversion can arrive at the same moment, so each state change is one guarded statement. Read Committed is enough for that. For a rule over several rows, such as 'the sum of captures must not exceed the authorized amount', I lock the payment row with `SELECT … FOR UPDATE` or use Serializable, and I retry on SQLSTATE `40001`. Each request carries an idempotency key under a unique constraint. Events for webhooks go to an outbox table in the same transaction. If the database is not reachable, I decline or hold the payment and don't guess."

**Why it is right, step by step.**

```sql
UPDATE payments SET state = 'voided', updated_at = now()
WHERE id = 981 AND state = 'authorized';      -- UPDATE 1: I won.  UPDATE 0: somebody was faster
```

If the void and the reversion run together, the second waits for the row lock, checks `state = 'authorized'` again on the new version, and changes nothing.

| Operation | Isolation level | Reason |
|---|---|---|
| Change the state of one payment | Read Committed | guarded `UPDATE`, one row |
| Capture against a limit (rule over several rows) | Read Committed + `FOR UPDATE` on the payment row, or Serializable + retry | otherwise two captures each see enough room: write skew |
| Insert with an idempotency key | Read Committed | the unique constraint decides. On a duplicate, return the stored result; if the same key comes with different data, reject it |
| Report | Repeatable Read | one snapshot for all its queries |
| Telemetry insert | not important | independent rows |

The *outbox* solves this: "commit the payment, then send the webhook" loses the webhook if the process dies in between. A row written in the same transaction can't be lost, and a worker sends it, at least once. So receivers must tolerate duplicates.

In CAP terms: the payment path is CP (refuse rather than charge twice), the notification path is AP (late or doubled is acceptable).

**Marking (5 pts).**

- 1 pt: relational store for payment state, with the reason.
- 1 pt: separate treatment of telemetry, partitioned by time, with retention.
- 1½ pts: concurrency: guarded update or row lock (½), a rule over several rows treated separately (½), retry on `40001` (½).
- 1 pt: idempotency key with a unique constraint.
- ½ pt: outbox, audit trail, or an explicit statement of what happens when the database is unreachable.

**Usual wrong answers.**

- *"Serializable for everything."* Correct and expensive: more aborts and retries than needed. Say which operation needs it.
- *"Put the telemetry into the same database, it is only more rows."* Thousands of inserts per second fill the cache and the log of the system that must answer the terminal.
- *No word about duplicates.* Terminals repeat requests on bad networks. This is the first follow-up question.

**Re-read.** `week1_databases/01_acid_and_isolation.md` §7; `week1_databases/07_nosql_and_orm.md` §3.6 and §5.3; `domain/01_card_payments.md` for void and reversal.

### E2 — "We should use MongoDB" (5 pts)

**Model answer.** "I understand the wish. If every small change needs a migration, a review and a deployment window, development gets slow, and if the records really have different fields, a fixed set of columns fits badly. A document store removes that step: you write the new field and you are done. But the schema doesn't disappear. It moves into the application. In a year there are documents from ten versions of the code, and every reader must handle all of them. PostgreSQL can do the flexible part too: a `jsonb` column with an index, next to normal columns with constraints for the stable part. And adding a column is cheap in PostgreSQL: with a constant default it has not rewritten the table since version 11. So I'd ask: *which fields* changed in the last six months, and how often?"

**Why it is right, step by step.**

1. *Steelman* means: state the other position in its strongest form, so that your colleague agrees with your summary. Then argue.
2. *The question decides:*

| Answer to "which fields change?" | Decision |
|---|---|
| A few optional attributes on stable entities | `jsonb` column in PostgreSQL |
| New columns now and then, same entities | normal migrations; improve the process and the tooling |
| Really different shapes, always read whole and by key, never joined | a document store fits well |

3. *Fair to MongoDB:* it has transactions over several documents, secondary indexes, and optional schema validation. "MongoDB loses data" is an argument about old defaults. Don't use it.
4. *The cost nobody mentions:* a second kind of database needs backups, monitoring, upgrades and people who know it.

**Marking (5 pts).**

- 2 pts: a steelman your colleague would accept (friction of migrations 1, heterogeneous data 1).
- 2 pts: the schema moves into the code and is enforced nowhere (1); `jsonb`, or cheap `ADD COLUMN`, as an alternative (1).
- 1 pt: a deciding question whose answer could change your mind.

**Usual wrong answers.**

- *"NoSQL doesn't scale" or "NoSQL scales better."* Nobody said anything about scale. Answer the argument that was made.
- *A question that only defends your view*, such as "Don't you want transactions?".

**Re-read.** `week1_databases/07_nosql_and_orm.md` §2.1, §3.5 and §3.7.

---

## Grading

| Range | Verdict |
|---|---|
| 90–100 | Databases is no longer your weakness. Move to Week 2. |
| 80–89 | Solid. Log the misses and re-drill them in Week 2's recall block. |
| 60–79 | Reread the source file for each miss. Retake in 3 days. |
| < 60 | **Redo Week 1.** Do not advance — this is the gap they told you about. |

Sections A to D add up to 100. Sections E and F are bonus points on top: they can lift a total, but they do not replace a miss in A1 or A2.

**Hard rule:** any miss on **A1 (ACID)** or **A2 (CAP)** means redo those days regardless of total score. Those two questions have your name on them.

## Section F — The SQL you write (Bonus)

### F1 — Volume and refunds per merchant (5 pts)

**Model answer.**

```sql
WITH refunded AS (
  SELECT payment_id, sum(amount_minor) AS refunded_minor
  FROM refunds
  GROUP BY payment_id                                  -- one row per payment: no fan-out
)
SELECT m.id, m.name,
       coalesce(sum(p.amount_minor), 0)     AS captured_minor,
       coalesce(sum(r.refunded_minor), 0)   AS refunded_minor
FROM merchants m
LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured'   -- condition in ON, not WHERE
LEFT JOIN refunded r ON r.payment_id = p.id
GROUP BY m.id, m.name
ORDER BY m.id;
```

On the sample data of `week1_databases/08_sql_you_write.md` §0:

```text
id | name          | captured_minor | refunded_minor
---+---------------+----------------+---------------
1  | Alpine Coffee | 17750          | 3000
2  | Bern Books    | 11500          | 3000
3  | Lyon Velo     | 15000          | 0
4  | Zug Tea       | 0              | 0
```

"The query avoids two traps. *Fan-out*: a payment can have several refunds. If I join the raw refunds, the payment appears once per refund and its amount is counted several times. So I aggregate the refunds to one row per payment first. *A LEFT JOIN that becomes an INNER JOIN*: the condition on the status must be in the `ON` clause. In the `WHERE` clause it would remove the merchants without payments."

**Why it is right, step by step.**

1. *Fan-out in numbers.* Payment 4 (9,900) has two refunds. With the raw join it appears twice, and merchant 1 shows 17,750 + 9,900 = **27,650**. Merchant 2 has one refund and looks right, so a small test does not find the bug.
2. *The WHERE trap.* For Zug Tea the `LEFT JOIN` produces a row in which all columns of `p` are `NULL`. `WHERE p.status = 'captured'` evaluates `NULL = 'captured'`, which is unknown and not true, so the row is dropped. In `ON` the condition decides only *which payments match*; the merchant stays.
3. *`coalesce`.* `sum` over no values is `NULL`, not 0. `coalesce(x, 0)` returns the first argument that is not `NULL`.

**Marking (5 pts).**

- 2 pts: fan-out avoided (1) and explained (1).
- 2 pts: merchants without payments kept (1), and the `ON`/`WHERE` difference explained (1).
- 1 pt: `coalesce`, and a correct `GROUP BY`.

**Usual wrong answers.**

- *`sum(DISTINCT p.amount_minor)` against the fan-out.* It merges different payments with the same amount. Merchant 1 has three payments of 1,200, and two would disappear.
- *`WHERE p.status = 'captured' OR p.id IS NULL`.* It looks right for Zug Tea and still drops a merchant that has only declined payments.

**Re-read.** `week1_databases/08_sql_you_write.md` §2.2 and §2.3.

### F2 — Top 3 per merchant (5 pts)

**Model answer.**

```sql
WITH ranked AS (
  SELECT merchant_id, id, amount_minor,
         row_number() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC, id) AS rn
  FROM payments
  WHERE status = 'captured'
)
SELECT merchant_id, id, amount_minor
FROM ranked
WHERE rn <= 3
ORDER BY merchant_id, rn;
```

"If ties must all be included, I use `rank()` and order by the amount only. A merchant can then have more than three rows. `WHERE row_number() OVER (…) <= 3` doesn't work because window functions are evaluated *after* `WHERE`. When the rows are filtered, the numbers don't exist yet. So I compute them in a CTE or subquery and filter outside."

**Why it is right, step by step.**

- `PARTITION BY merchant_id` starts the numbering again for each merchant. `, id` decides ties, so the result is the same on every run.
- The logical order is `FROM → WHERE → GROUP BY → HAVING → window functions → ORDER BY → LIMIT`.
- Merchant 1 has captured payments of 9900, 4250, 1200, 1200 and 1200:

| Function | Numbers | Rows with number ≤ 3 |
|---|---|---|
| `row_number()` | 1, 2, 3, 4, 5 | 3 |
| `rank()` | 1, 2, 3, 3, 3 | 5: all ties of the third place |
| `dense_rank()` | 1, 2, 3, 3, 3 | 5: the three highest *different amounts* |

`rank` and `dense_rank` differ when the tie is higher up. For merchant 2 (3000, 3000, 3000, 2500) `rank` gives 1, 1, 1, 4 and returns three rows. `dense_rank` gives 1, 1, 1, 2 and returns four.

**Bonus mention.** `CROSS JOIN LATERAL (… ORDER BY amount_minor DESC, id LIMIT 3)` runs a small query per merchant. With an index on `(merchant_id, amount_minor DESC)` it reads only a few entries for each, which is faster when merchants have many payments.

**Marking (5 pts).**

- 3 pts: partition (1), order with direction (1), filter outside (1).
- 1 pt: `rank()` for ties, without `id` in its `ORDER BY`.
- 1 pt: window functions run after `WHERE`.

**Usual wrong answers.**

- *`ORDER BY amount_minor DESC LIMIT 3`.* Three rows in total, not three per merchant.
- *`rank()` with `id` still in the `ORDER BY`.* Then there are no ties, and it behaves like `row_number()`.
- *Filtering in `HAVING`.* `HAVING` also runs before the window functions.

**Re-read.** `week1_databases/08_sql_you_write.md` §1 for the order, §4.2 and §4.5 for windows, §6.1 for this problem.
