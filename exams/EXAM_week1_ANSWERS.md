# Week 1 Exam — Answer Key

> Grade honestly. Partial credit where noted. If your answer was *correct but you hesitated*, mark it down — hesitation is what cost you points in the real interview.

---

## Section A (35 pts)

### A1 — ACID (10 pts) — 2 pts per property, 2 for the C insight

**Atomicity** — all-or-nothing; a transaction's effects are complete or absent. Postgres: MVCC + WAL. A rollback marks the transaction aborted in `pg_xact`; visibility checks then skip rows stamped with that XID. **Rollback is therefore O(1)**, not proportional to work done. *(Bonus point if you said this.)*

**Consistency** — the transaction leaves the DB satisfying all declared constraints (FK, CHECK, UNIQUE, NOT NULL).

**Isolation** — concurrent transactions don't interfere. Implemented via MVCC + snapshots; strictest level uses SSI.

**Durability** — committed data survives crash. Postgres: WAL fsynced to disk before COMMIT returns. Tunable via `synchronous_commit`; `off` risks losing recent commits but never consistency.

**The odd one out: Consistency.** A, I, D are engine guarantees. C depends entirely on which invariants *you* declared as constraints — the engine can't enforce a business rule you never wrote down. Kleppmann argues C was included largely to make the acronym work.

*Full marks require naming MVCC/WAL, not just reciting the four words.*

### A2 — CAP (10 pts)

- **(2)** During a network partition you cannot guarantee both consistency and availability.
- **(3) Why "pick two" is misleading:** partitions are not a design choice — networks fail. P is mandatory for any distributed system. The real statement is: *when* a partition occurs, choose C or A. "CA distributed system" is not a meaningful category.
- **(2) C in CAP = linearizability** (every read returns the latest completed write, system behaves as a single copy). **C in ACID = constraint satisfaction.** Unrelated properties sharing a letter.
- **(1) A guarantees** every request to a non-failing node gets a non-error response *in finite time*. **It says nothing about latency** — a 30-second response is "available."
- **(2) Examples:** CP — etcd, ZooKeeper, Consul, Spanner, MongoDB with majority write concern. AP — Cassandra, DynamoDB (default), Riak, CouchDB.

### A3 — PACELC (5 pts)

**(2)** If **P**artition → choose **A** or **C**; **E**lse → choose **L**atency or **C**onsistency.
**(1)** More useful because partitions are rare; the latency-vs-consistency trade-off is present on every single request.
**(2)** Postgres with async replicas = **PC/EL**. Under partition it chooses consistency for writes: there is exactly one primary, so clients cut off from it can't write (no split-brain) — though replicas on the other side keep serving possibly-stale reads. Normally it chooses latency over consistency — async replication means commits don't wait for replicas, so replicas serve stale reads. *(With synchronous replication — `synchronous_standby_names` — commits wait for a standby and it moves towards PC/EC.)*

### A4 — Anomalies (5 pts, 1 each)

| Anomaly | Definition | Example |
|---|---|---|
| **Dirty read** | Reading uncommitted data that may be rolled back | T1 updates balance to 500; T2 reads 500; T1 rolls back |
| **Non-repeatable read** | Same row read twice returns different values | T1 reads 100; T2 updates to 200 and commits; T1 re-reads → 200 |
| **Phantom read** | Same *range query* returns a different row set | T1 counts 5 rows; T2 inserts a matching row; T1 recounts → 6 |
| **Lost update** | Two read-modify-writes; one is silently overwritten | Both read 5, both write 6; one increment vanishes |
| **Write skew** | Two txns read an overlapping set, check an invariant, write *different* rows; jointly invalid | Both doctors see 2 on call, both go off call → 0 on call |

### A5 — Isolation levels (5 pts)

| Level | Dirty | Non-repeatable | Phantom | Write skew |
|---|---|---|---|---|
| Read Uncommitted | ✔ possible | ✔ | ✔ | ✔ |
| Read Committed | ✘ prevented | ✔ | ✔ | ✔ |
| Repeatable Read | ✘ | ✘ | ✔ *(per standard)* | ✔ |
| Serializable | ✘ | ✘ | ✘ | ✘ |

**Postgres default: `READ COMMITTED`** — each *statement* gets its own snapshot.

**Deviations from the standard (either earns the point):**

- `READ UNCOMMITTED` behaves identically to `READ COMMITTED` — MVCC makes dirty reads structurally impossible.
- **`REPEATABLE READ` is snapshot isolation and DOES prevent phantoms**, which the standard permits. Postgres is stricter here.
- `SERIALIZABLE` uses **SSI**, not two-phase locking — optimistic, aborts on dangerous dependency structures rather than blocking.

---

## Section B (30 pts)

### B1 (5 pts)

**(2)** `EXPLAIN` shows the planner's chosen plan with *estimated* costs and row counts; it does not run the query. `EXPLAIN ANALYZE` **executes** the query and reports actual timings and row counts alongside the estimates.

**(3) Two hazards:**

1. **It actually runs the query.** On `UPDATE`/`DELETE`/`INSERT` it performs the write. Wrap in `BEGIN; ... ROLLBACK;`.
2. **A slow query is genuinely executed**, consuming resources and holding locks for its full duration — you can't use it to safely investigate a query that's already melting the database.
*(Also accepted: instrumentation overhead can skew timings on very fast plans; use `EXPLAIN (ANALYZE, TIMING OFF)`.)*

### B2 (10 pts)

**(a) (3)** `actual time=0.24..0.78` is **per loop**, and `loops=48210`. So ≈ 0.78 ms × 48,210 ≈ **37.6 seconds** — essentially the entire 38.2 s runtime. **The `loops` multiplier is the key insight.**

**(b) (2)** `rows=4` (estimated) versus `actual rows=1204331` — a **~300,000× misestimate**. The planner chose Nested Loop because it believed the result was 4 rows. Every downstream decision was made on wrong information.

**(c) (2)**

- Outer: `Rows Removed by Filter: 951790` vs 48,210 kept → sequential scan on `customers`, no index on `region`.
- Inner: `Rows Removed by Filter: 1180` vs 25 kept → the index gets to the right customer but the `created_at` predicate is applied *after* fetching. It reads ~1,205 rows per loop to keep 25. **The index is on the wrong columns.**

**(d) (3)**
```sql
CREATE INDEX idx_orders_cust_created ON orders (customer_id, created_at);
CREATE INDEX idx_customers_region    ON customers (region);
ANALYZE customers; ANALYZE orders;
```
The composite index lets `created_at` become an **Index Cond** rather than a post-fetch Filter, cutting inner-loop reads from ~1,205 to 25. The `region` index makes the outer side selective. With corrected statistics the planner will likely abandon the Nested Loop for a Hash Join entirely.
*Deduct if you answered `SET enable_nestloop = off` — that's a diagnostic, not a fix.*

### B3 (5 pts, 1 each)

| Predicate | Verdict |
|---|---|
| `WHERE a=1` | **Fully used** — leading column |
| `WHERE b=2` | **Unused** — not a left prefix *(the exception worth naming: Postgres 18's skip scan can use it when `a` has few distinct values)* |
| `WHERE a=1 AND c=3` | **Partial** — seeks on `a`, `c` applied as a filter (`b` gap) |
| `WHERE a>1 AND b=2` | **Partial** — range on `a` ends seekability; `b` becomes a filter |
| `WHERE a=1 AND b=2 AND c=3` | **Fully used** — complete prefix |

### B4 (5 pts, 1 each — any five)

1. **Low selectivity** — matches >5–10% of rows; seq scan is genuinely cheaper.
2. **Function on the column** — `WHERE date(created_at) = X` doesn't match an index on `created_at`.
3. **Type mismatch / implicit cast.**
4. **Stale statistics** — planner estimating from outdated `pg_statistic`. Fix: `ANALYZE`.
5. **Leading wildcard** — `LIKE '%foo'`.
6. **Not a left prefix** of a composite index.
7. **Table too small** for the index overhead to pay off.
8. **`OR` across different columns** — sometimes needs `UNION` instead.

### B5 (5 pts)

**(2)** Builds an index **without blocking writes** to the table. Plain `CREATE INDEX` takes a lock that blocks all writes for the entire build — on a large production table, that's an outage.
**(1)** Takes roughly twice as long; requires two table scans.
**(2) Failure mode:** it can fail (e.g. a unique-violation discovered late, or a cancelled session) and **leave behind an `INVALID` index** that consumes space and write overhead but is never used by the planner. You must find it and drop it:
```sql
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
```
Also: it cannot run inside a transaction block.

---

## Section C (15 pts)

### C1 (5 pts)

- **1NF (1)** — atomic column values, no repeating groups, rows uniquely identifiable.
- **2NF (2)** — in 1NF, and every non-key attribute depends on the *whole* primary key, not part of it.
- **3NF (1)** — in 2NF, and no non-key attribute depends on another non-key attribute (no transitive dependencies).
- **(1)** **2NF is vacuous unless a candidate key is composite.** If every candidate key is a single column, there are no partial dependencies possible.

### C2 (6 pts)

| | BEFORE | AFTER |
|---|---|---|
| **Modify the row?** | ✅ Return a modified `NEW` | ❌ Write already happened |
| **Cancel the operation?** | ✅ `RETURN NULL` skips it for that row | ❌ Only by raising an exception |
| **Typical use** | Validation, defaulting, normalising values | Auditing, cascades, notifications |

**(2) Returning `NULL` from a `BEFORE ROW` trigger silently skips the operation for that row.** Dangerous because **the statement reports success** — the client sees no error; only the row count in the command tag (`INSERT 0 0`) betrays it, and most application code never checks row counts, so rows vanish with no diagnostic. Raising an exception is almost always the better choice, because failure should be loud.

### C3 (4 pts)

**(2) Use a trigger when** the invariant must hold regardless of who writes — including a DBA at a psql prompt, a migration script, or a second service on the same database. **Right for:** audit logging (application-level auditing is bypassed by anything that bypasses the application), `updated_at` maintenance, integrity rules a CHECK constraint can't express.

**Wrong for:** anything with an external side effect — sending email, calling an API, publishing to a queue. It runs inside the caller's transaction, extends lock hold time, and is invisible in the application stack trace. Also wrong for business logic generally: hidden control flow and trigger chains are hard to debug.

**(2) FUNCTION vs PROCEDURE:** The defining difference is **transaction control** — a `PROCEDURE` can `COMMIT` and `ROLLBACK` internally; a `FUNCTION` cannot, because it runs inside the caller's transaction. That enables batched-commit patterns (archive 1000 rows, commit, repeat) so you don't hold one enormous transaction. Also: `CALL` vs `SELECT`; functions return values and can appear inside queries, procedures can't.

---

## Section D (20 pts)

### D1 (8 pts) — 1 pt per correctly-placed step, up to 8

1. **Measure first** — `pg_stat_statements` by **total** exec time (not mean), `pg_stat_user_tables` for seq scans, determine whether CPU/IO/lock bound.
2. **Query + index fixes** — composite indexes, N+1 elimination, unindexed FKs. Cheapest and usually the biggest win.
3. **Connection pooling** — PgBouncer transaction mode. Postgres is process-per-connection; this is a hard ceiling, acute with Lambda/K8s.
4. **Vertical scaling** — a bigger instance is one restart and buys real headroom.
5. **Caching** — Redis / materialized views, with awareness of stampede, penetration, avalanche.
6. **Read replicas** — with a routing strategy for replication lag.
7. **Partitioning** — for time-dimension data; also makes retention a `DROP TABLE`.
8. **Sharding last** — enumerate the costs before proposing it.

*Deduct heavily if sharding appeared before query optimization.*

### D2 (4 pts)

**(1)** **Read-your-writes consistency** violated (also acceptable: monotonic reads).
**(1)** Mechanical cause: the write went to the primary; the subsequent read was load-balanced to an **asynchronous replica** that hasn't yet applied the WAL for that commit.
**(2) Three fixes:**

1. **Primary pinning** — route this user's reads to the primary for N seconds after a write. Simple, slightly wasteful.
2. **LSN token** — capture `pg_current_wal_lsn()` at write time, pass it with the request, only serve from a replica whose `replay_lsn` ≥ that value.
3. **Sticky/session routing** — pin the session to one replica, guaranteeing at least monotonic reads.

### D3 (4 pts)

**(2) Four losses (any four):** cross-shard joins · cross-shard ACID transactions (no 2PC without blocking → Sagas) · global unique constraints and auto-increment IDs → need UUIDv7/Snowflake · cheap global aggregates (`COUNT(*)` becomes scatter-gather) · simple schema migrations (now N executions, partially-appliable) · easy rebalancing.

**(2)** `hash(key) % N` is poor because **changing N remaps almost every key** — adding one node forces a near-total data reshuffle. **Consistent hashing** (hash ring with virtual nodes) replaces it: only ~1/N of keys move when a node is added or removed.

### D4 (4 pts)

**(2)**
```sql
SET lock_timeout = '3s';
-- 1. the foreign key, without a long lock
ALTER TABLE orders ADD CONSTRAINT fk_cust
  FOREIGN KEY (customer_id) REFERENCES customers(id) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT fk_cust;

-- 2. NOT NULL, without a full scan under ACCESS EXCLUSIVE
ALTER TABLE orders ADD CONSTRAINT customer_id_nn CHECK (customer_id IS NOT NULL) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT customer_id_nn;
ALTER TABLE orders ALTER COLUMN customer_id SET NOT NULL;   -- PG 12+: proven by the valid CHECK, no scan
ALTER TABLE orders DROP CONSTRAINT customer_id_nn;
```
`NOT VALID` adds the constraint with only a brief lock and enforces it for *new* rows without scanning existing ones. `VALIDATE CONSTRAINT` then scans under a weaker `SHARE UPDATE EXCLUSIVE` lock that doesn't block reads or writes. The foreign key alone doesn't give you NOT NULL — a NULL `customer_id` passes the FK check — and a plain `SET NOT NULL` would scan 500 M rows under an `ACCESS EXCLUSIVE` lock; the validated `CHECK` lets Postgres 12+ skip that scan.
*Also required for full marks:* index the FK column (`CREATE INDEX CONCURRENTLY`) — not for the validation, which scans `orders` and probes the `customers` primary key, but because every later `DELETE`/`UPDATE` of a customer must find that customer's orders. And existing **orphans** make `VALIDATE` fail — clean them first (NULLs are fine: a NULL foreign key isn't checked).

**(2) Why `lock_timeout`:** DDL requests a strong lock. If a long-running query holds a conflicting lock, the `ALTER` **queues** — and **every subsequent query on that table queues behind it**, because lock requests are FIFO. A migration that should take milliseconds becomes a full outage. `lock_timeout` makes the migration fail fast and retry instead of building a queue.

---

## Section E (10 bonus pts)

### E1 (5 pts) — graded on reasoning, not one right answer

Strong answer includes:

- **Payment state (auth/void/reversion) → relational (Postgres).** Multi-row ACID, FK integrity, a state machine with invariants. **Isolation: at minimum `READ COMMITTED` with `SELECT ... FOR UPDATE` on the payment row**; `REPEATABLE READ` or `SERIALIZABLE` where an invariant spans rows (e.g. "sum of captures ≤ authorized amount"), with **retry on SQLSTATE 40001**.
- **Idempotency** — a unique constraint on `(idempotency_key)`, with unique-violation treated as success. Prevents duplicate charges on retry.
- **Telemetry → append-only, high-volume.** Time-partitioned Postgres/Timescale, or DynamoDB/Cassandra if volume genuinely exceeds one node. Retention via `DROP TABLE` on old partitions.
- **Outbox pattern** for webhook delivery — write the event to an outbox table *in the same transaction* as the state change, then a relay publishes it. Guarantees the notification and the state change are atomic without distributed transactions.
- **Audit trail** — `AFTER` trigger to `audit_log`, so it can't be bypassed.
- **Explicit CAP reasoning:** authorization path is CP (decline rather than risk a double charge); notification path is AP (at-least-once with consumer-side idempotency).

### E2 (5 pts)

**Steelman (2):** Their real pain is likely migration friction — `ALTER TABLE` on a large table feels risky, coordinating schema changes across services is slow, and heterogeneous event payloads genuinely don't fit a fixed column set. A document store removes that friction for rapidly-iterating, aggregate-shaped data. That's a real cost they're feeling.

**Counter (2):** The schema doesn't disappear — it moves into application code, enforced nowhere, at read time. Now you have implicit versioning: documents written by three deployments ago, all live, all needing handling. Postgres also has `jsonb` with GIN indexing and JSONPath, so you can have per-record flexibility *and* keep transactions, joins, and constraints for the parts that are stable. And `ADD COLUMN` with a default has been non-rewriting since Postgres 11 — the migration pain they're describing may be a tooling problem, not a database problem.

**The deciding question (1):** *"Which specific fields are changing, and how often?"* If it's a small, well-bounded set of variable attributes on otherwise-stable entities → a `jsonb` column. If entities are genuinely heterogeneous, always accessed by primary key, never joined → a document store is honestly the better fit. **The answer depends on data, and I'd want to see the actual change log before deciding.**

---

## Grading

| Range | Verdict |
|---|---|
| 90–100 | Databases is no longer your weakness. Move to Week 2. |
| 80–89 | Solid. Log the misses and re-drill them in Week 2's recall block. |
| 60–79 | Reread the source file for each miss. Retake in 3 days. |
| < 60 | **Redo Week 1.** Do not advance — this is the gap they told you about. |

**Hard rule:** any miss on **A1 (ACID)** or **A2 (CAP)** means redo those days regardless of total score. Those two questions have your name on them.

## Section F — The SQL you write (Bonus)

### F1 — Volume and refunds per merchant (5 pts)

```sql
WITH refunded AS (
  SELECT payment_id, sum(amount_minor) AS refunded_minor
  FROM refunds GROUP BY payment_id                     -- one row per payment: no fan-out
)
SELECT m.id, m.name,
       coalesce(sum(p.amount_minor), 0)     AS captured_minor,
       coalesce(sum(r.refunded_minor), 0)   AS refunded_minor
FROM merchants m
LEFT JOIN payments p ON p.merchant_id = m.id AND p.status = 'captured'   -- condition in ON, not WHERE
LEFT JOIN refunded r ON r.payment_id = p.id
GROUP BY m.id, m.name;
```

(2) **Fan-out:** payments→refunds is one-to-many; joining raw refunds duplicates each payment row per refund and double-counts `amount_minor` — pre-aggregate refunds per payment. (2) **LEFT JOIN turned INNER:** a `WHERE p.status = 'captured'` filter removes merchants without payments (NULL ≠ 'captured') — put it in the `ON` clause. (1) `coalesce` because `sum` over no rows is NULL.

### F2 — Top 3 per merchant (5 pts)

```sql
WITH ranked AS (
  SELECT p.*, row_number() OVER (PARTITION BY merchant_id ORDER BY amount_minor DESC, id) AS rn
  FROM payments p WHERE status = 'captured'
)
SELECT * FROM ranked WHERE rn <= 3;
```

(3) Correct query. (1) Ties included → `rank()` (or `dense_rank()` for "the top 3 distinct amounts"). (1) Window functions are evaluated **after** `WHERE`/`HAVING`, so their result can't be filtered there — compute in a CTE/subquery and filter outside. Bonus mention: `CROSS JOIN LATERAL (… ORDER BY amount_minor DESC LIMIT 3)` with an index on `(merchant_id, amount_minor)`.
