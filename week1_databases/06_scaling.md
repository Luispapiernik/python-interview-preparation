# Day 6 — Scaling Relational Databases

> **From your feedback:** *"Level up their knowledge of relational databases and best practices for scaling."* This is one of only two weaknesses written in the summary. Today is that item.

---

## 1. The scaling ladder — always answer in this order

Interviewers listen for whether you reach for sharding first. Don't. **Present the ladder and climb it in order**, because each rung is 10× cheaper than the next.

| # | Move | Typical gain | Cost |
|---|---|---|---|
| 1 | **Fix the queries** — indexes, N+1, `EXPLAIN` | 10–1000× | Hours |
| 2 | **Connection pooling** | Removes a hard ceiling | Hours |
| 3 | **Vertical scaling** — bigger box | 2–10× | Money, one restart |
| 4 | **Caching** — Redis, materialized views | 10–100× on read | Cache invalidation |
| 5 | **Read replicas** | N× read throughput | Replication lag |
| 6 | **Partitioning** — one node, many tables | Bounded index size | Schema rework |
| 7 | **Sharding** — many nodes | Unbounded | **Enormous** complexity |
| 8 | **CQRS / separate OLAP store** | Removes analytics load | Two systems to run |

> 🎯 **Say this:** "Most 'we need to shard' conversations end after step one. I've seen more capacity recovered from a single composite index than from any infrastructure change. So my first question is always: what does `EXPLAIN ANALYZE` say, and what's in `pg_stat_statements`?"

---

## 2. Connection pooling — the step people skip

**Postgres uses one OS process per connection.** Each costs ~5–10 MB. `max_connections = 100` is the default for a reason: at 500 concurrent connections, context-switching overhead alone can dominate. Meanwhile your Lambda fleet or Kubernetes pods happily open thousands.

**PgBouncer** sits between app and database and multiplexes.

| Mode | Connection returned to pool | Notes |
|---|---|---|
| **Session** | On client disconnect | Safest, least benefit |
| **Transaction** | On COMMIT/ROLLBACK | **The one you want.** ~100:1 ratios are normal. |
| **Statement** | After each statement | No multi-statement transactions |

**Sizing the pool.** Every app instance has its own pool, so the number that matters is the total: `instances × pool_size` (plus workers, cron jobs, migrations, your own psql) must stay below `max_connections` with headroom. When autoscaling doubles your pods, it doubles that total — the classic way a scale-out takes the database down. And more connections than the database can run in parallel (roughly a few per CPU core) don't add throughput; they add queueing inside Postgres. A small pool with a short wait is usually faster than a big one.

⚠️ **Transaction mode breaks:** session-level `SET`, `LISTEN`/`NOTIFY`, advisory locks held across statements, `WITH HOLD` cursors, and **server-side prepared statements** unless you're on PgBouncer 1.21+ with `max_prepared_statements` set. Naming one of these caveats proves you've actually deployed it.

**Serverless angle — very relevant to your Bold.co Lambda work:**

> "Lambda concurrency and Postgres connections are fundamentally at odds — every warm container holds a connection, so a traffic spike becomes a connection storm that takes down the database. The answers are RDS Proxy or PgBouncer in front, and making sure the client is created outside the handler so it's reused across invocations rather than reconnecting per request."

---

## 3. Replication

**Physical (streaming) replication** — WAL shipped to hot standbys, sync vs async, lag, LSNs and failover — is explained in Day 2, §6. The scaling view in one paragraph: replicas multiply **read** capacity (writes still all go to the primary), every replica adds lag you must route around, and with async replication a failover can lose acknowledged commits. Measure lag before you rely on replicas:

```sql
-- On the primary: bytes each replica is behind
SELECT client_addr, state, replay_lag,
       pg_wal_lsn_diff(sent_lsn, replay_lsn) AS lag_bytes
FROM pg_stat_replication;
```

### Logical replication
Ships *decoded row changes* via publications/subscriptions. Can replicate **individual tables**, across major versions, into a different schema, and the target is **writable**.

```sql
-- Primary
CREATE PUBLICATION pub_orders FOR TABLE orders;
-- Subscriber
CREATE SUBSCRIPTION sub_orders
  CONNECTION 'host=primary dbname=app'
  PUBLICATION pub_orders;
```

**Use cases:** zero-downtime major-version upgrades, feeding a data warehouse, selective replication to a service. This is also what CDC tools (Debezium) tap into via the logical decoding slot.

### The replication-lag trap — **the #1 read-replica bug**

```
t=0   User POSTs an update  ──> primary
t=5ms User GETs the page    ──> replica (hasn't received the change yet)
      → "I just saved that and it's gone."
```

That's a **read-your-writes violation** (Day 2, §5). Three fixes, in increasing sophistication:

1. **Read-after-write pinning** — route this user's reads to the primary for N seconds after a write. Simple, effective, slightly wasteful.
2. **LSN token** — capture `pg_current_wal_lsn()` at write time, carry it with the session, and only read from a replica whose `pg_last_wal_replay_lsn()` has passed it (Day 2, §6).
3. **Sticky routing** — pin a session to one replica so at least you get monotonic reads.

And a rule that needs no cleverness: **reads that decide about money go to the primary.** A stale balance check is a double spend.

---

## 4. Partitioning (declarative, PG 10+)

**One database, one logical table, many physical child tables.** Not distribution — this is still a single node.

```sql
CREATE TABLE events (
  id bigserial, tenant_id int, created_at timestamptz NOT NULL, payload jsonb
) PARTITION BY RANGE (created_at);

CREATE TABLE events_2026_07 PARTITION OF events
  FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE events_2026_08 PARTITION OF events
  FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');
```

**Strategies:** `RANGE` (time-series — the most common), `LIST` (tenant, region), `HASH` (even distribution when there's no natural range).

### Why it helps

1. **Partition pruning** — a query with `WHERE created_at > '2026-08-01'` only touches the relevant child table. Verify in `EXPLAIN`: look for `Subplans Removed: N`.
2. **Cheap bulk delete** — `DROP TABLE events_2026_01` is instant and reclaims disk immediately. Compare to `DELETE FROM events WHERE created_at < ...`, which generates enormous WAL, bloats the table, and needs a `VACUUM` afterwards. **This alone justifies partitioning on any table with a retention policy.**
3. **Smaller indexes per partition** → better cache locality, faster maintenance, faster `VACUUM`.

### The gotchas
- **The partition key must be in the primary key / unique constraints.** A global unique constraint across partitions isn't possible.
- Too many partitions (thousands) increases planning time.
- **Partitions aren't created automatically** — you need a scheduled job, `pg_partman`, or a `DEFAULT` partition as a safety net.
- Cross-partition queries can be slower than an unpartitioned table.

---

## 5. Sharding — horizontal, across nodes

**Different data on different database servers.** This is the rung where complexity explodes, and saying so is part of a good answer.

### Choosing a shard key — the decision that determines everything

| Key | Pro | Con |
|---|---|---|
| **Tenant / customer ID** | Natural isolation, most queries stay in one shard | **Hot shards** — one huge customer overloads a node |
| **Hash of entity ID** | Even distribution | Range queries hit every shard; rebalancing is painful |
| **Geography** | Data residency, low latency | Uneven load by region |

**Consistent hashing** limits how much data moves when you add or remove a node: with a naive `hash(key) % N`, changing N remaps nearly everything. With consistent hashing (a hash ring with virtual nodes), only ~1/N of keys move.

### What you lose — be able to list these fast
- **Cross-shard joins.** Either denormalize, or fan out and join in the application.
- **Cross-shard transactions.** No ACID across nodes without 2PC (and 2PC blocks — see Day 2). In practice: Sagas.
- **Global unique constraints** and `AUTO_INCREMENT`. You need UUIDv7 or a Snowflake-style ID generator.
- **Aggregates.** `COUNT(*)` becomes scatter-gather.
- **Rebalancing** is a project, not a command.
- **Schema migrations** now run N times and can be partially applied.

### Options
Application-level routing (most control, most work) · **Citus** (Postgres extension — distributed tables with a coordinator) · Vitess (MySQL) · CockroachDB / YugabyteDB (distributed SQL, sharding built in).

---

## 6. Caching

| Layer | Example | Invalidation difficulty |
|---|---|---|
| App-local memory | `functools.lru_cache` | Easy — dies with the process, but inconsistent across instances |
| **Distributed cache** | Redis / Memcached | The hard one |
| **Materialized view** | `REFRESH MATERIALIZED VIEW CONCURRENTLY` | Scheduled staleness |
| DB buffer cache | `shared_buffers` | Automatic |

**Patterns and failure modes, briefly** (the full treatment, with the fixes measured, is `tooling/11_scalability.md`): *cache-aside* (read cache → on miss read DB and populate) is the default; *write-through* and *write-behind* trade write latency for consistency or risk. The three ways caches hurt a database: a **stampede** (a hot key expires and thousands of requests hit the DB at once), **penetration** (lookups for keys that don't exist always miss), and an **avalanche** (many keys expire at the same moment).

For a relational database the first cache to reach for is often **inside** it:

```sql
-- Materialized view: precomputed, refreshable, indexable
CREATE MATERIALIZED VIEW daily_revenue AS
  SELECT date_trunc('day', created_at) AS day, sum(total) AS revenue
  FROM orders GROUP BY 1;
CREATE UNIQUE INDEX ON daily_revenue (day);   -- required for CONCURRENTLY
REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue;  -- doesn't block readers
```

---

## 7. Postgres-specific operational knowledge

### Vacuum and bloat — the thing that actually pages you at 3am

MVCC means an `UPDATE` writes a **new row version** and marks the old one dead. Dead tuples accumulate as **bloat** until `VACUUM` reclaims them.

**Transaction ID wraparound:** XIDs are 32-bit. If autovacuum can't freeze old tuples, Postgres will eventually **refuse all writes** to protect against wraparound. Causes: a long-running open transaction, an abandoned replication slot, or a stuck prepared transaction — all of which hold back the oldest XID.

```sql
-- Bloat and vacuum health
SELECT relname, n_live_tup, n_dead_tup,
       round(100.0*n_dead_tup/NULLIF(n_live_tup+n_dead_tup,0), 1) AS dead_pct,
       last_autovacuum
FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;

-- Wraparound risk
SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY 2 DESC;

-- Replication slots that are holding back WAL (a classic disk-full cause)
SELECT slot_name, active, pg_size_pretty(
  pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
FROM pg_replication_slots;
```

**`VACUUM` reclaims space for reuse; `VACUUM FULL` returns it to the OS but takes an `ACCESS EXCLUSIVE` lock** — that's an outage. Use `pg_repack` for online table rewrites.

### Production symptoms and the internals behind them

The mechanisms are in `foundations/04_database_internals.md`; this is how they show up on a dashboard.

| Symptom | Possible internal explanation | What to investigate |
|---|---|---|
| Query becomes slower as data grows | More pages touched; index no longer selective; cache working set no longer fits | `EXPLAIN (ANALYZE, BUFFERS)`, table size, cache behavior, index selectivity |
| Many buffer reads | Pages are not cached or access pattern touches many pages | Buffer metrics, working set, query plan, memory pressure |
| Writes slow after adding indexes | Every applicable index adds maintenance and WAL work | Index usage, write rate, redundant indexes, index size |
| Database disk usage keeps growing | Dead tuples, index bloat, retained versions, WAL retention, long transactions | Long-running transactions, vacuum progress, replication slots, WAL retention |
| Vacuum cannot reclaim old versions | Old snapshots or transaction horizons still need them | Long-running transactions, idle-in-transaction sessions, replication feedback |
| Standby falls behind | WAL generation or replay is faster than standby can process | WAL send/replay positions, network, standby I/O and query load |
| Unexpected serialization failures | Concurrent transactions formed a dangerous dependency pattern | Retry logic, isolation level, transaction design |
| Deadlock errors | Transactions acquired conflicting locks in inconsistent order | Deadlock logs, lock ordering, transaction duration |
| Planner chooses a surprising join | Estimated cardinalities or costs favor that plan | Estimated vs actual rows, statistics, loops, buffers |
| Commit latency spikes | WAL flush latency, checkpoint I/O, storage contention, synchronous replication | WAL sync metrics, storage latency, checkpoint behavior, replication configuration |

A symptom rarely proves one cause by itself. The point of understanding internals is to generate a disciplined list of hypotheses and then measure.

### Zero-downtime migrations (real senior signal)

| Operation | Lock | Safe? |
|---|---|---|
| `ADD COLUMN` nullable, no default | Brief | ✅ |
| `ADD COLUMN ... DEFAULT x` | Brief (PG 11+ — no table rewrite for a non-volatile default; `DEFAULT gen_random_uuid()` still rewrites) | ✅ on PG 11+, ❌ before |
| `ADD COLUMN ... NOT NULL` without default | — | ❌ fails outright on a non-empty table (existing rows would be NULL). Add it nullable → backfill in batches → `ADD CONSTRAINT … CHECK (col IS NOT NULL) NOT VALID` → `VALIDATE` → `SET NOT NULL` (PG 12+ uses the validated check and skips the scan) |
| `ALTER COLUMN TYPE` | Full rewrite | ❌ mostly |
| `CREATE INDEX` | Blocks writes | ❌ — use `CONCURRENTLY` |
| `ADD CONSTRAINT ... NOT VALID` then `VALIDATE` | Brief, then non-blocking | ✅ **the pattern to know** |

```sql
-- Two-step FK addition, no long lock
ALTER TABLE orders ADD CONSTRAINT fk_cust
  FOREIGN KEY (customer_id) REFERENCES customers(id) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT fk_cust;   -- takes only SHARE UPDATE EXCLUSIVE
```

**Always set `lock_timeout` before DDL** — otherwise a blocked `ALTER` queues behind a long query and *everything behind it queues too*, turning a fast migration into a total outage:

```sql
SET lock_timeout = '3s';
```

Expand–contract (parallel change) for column renames: add new → dual-write → backfill → switch reads → stop writing old → drop old.

---

## 8. 🎯 Interview answer

**Q: "Our database is slow and traffic is growing 3× this year. What do you do?"**

> "I'd resist jumping to infrastructure, because the cheapest wins are almost always in the queries. So, in order:
>
> **First, measure.** `pg_stat_statements` sorted by total execution time, `pg_stat_user_tables` for tables taking large sequential scans, and check whether we're CPU-bound, I/O-bound, or lock-bound. That determines everything downstream.
>
> **Then query and schema fixes.** Missing composite indexes, N+1 patterns from the ORM, unindexed foreign keys. I'd expect the majority of the problem to be here.
>
> **Then connection pooling** if we don't have it — PgBouncer in transaction mode. Postgres is process-per-connection, so this is a hard ceiling, and it's especially acute if we're on Lambda where every warm container holds a connection.
>
> **Then read replicas**, if the workload is read-heavy. But I'd flag the cost upfront: replication lag means read-your-writes violations, and we need a routing strategy — pin to primary for a few seconds after a write, or use an LSN token.
>
> **Then partitioning** if there's a time dimension. Beyond the query benefit, it makes retention a `DROP TABLE` instead of a giant `DELETE` that bloats the table.
>
> **Sharding last**, and only with a clear reason. It costs you cross-shard joins, cross-shard transactions, global uniqueness, and every schema migration from then on. And the shard key is nearly irreversible — pick tenant ID and one large customer becomes a hot shard you can't fix without a migration project.
>
> Running alongside all of that: caching where the access pattern justifies it, watching out for stampede and avalanche, and — operationally — autovacuum health, because bloat and XID wraparound will take you down independently of load."

---

## 9. Self-check

1. Name the scaling ladder in order and justify the ordering.
2. Why is Postgres particularly sensitive to connection count?
3. What breaks in PgBouncer transaction mode?
4. Physical vs logical replication — three differences and a use case for each.
5. A user saves a profile and sees stale data. Diagnose and give three fixes.
6. Two benefits of partitioning beyond query speed.
7. What must be true of a partitioned table's primary key?
8. Three things you lose when you shard.
9. Why is `hash(key) % N` a bad sharding function?
10. What is XID wraparound and what causes it?
11. How do you add a NOT NULL foreign key to a large table without an outage?
12. Your app runs 8 pods with a pool of 20 each, and `max_connections` is 200. What happens when autoscaling adds 4 pods?

**Tomorrow: NoSQL vs relational, ORM trade-offs, then the Week 1 exam.**
