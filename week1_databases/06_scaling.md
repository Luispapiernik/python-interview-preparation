# Day 6 — Scaling Relational Databases

> **From your feedback:** *"Level up their knowledge of relational databases and best practices for scaling."* This is one of only two weaknesses written in the summary. Today is that item.

**What this chapter gives you.** An order of moves for a database under growing load, the mechanism behind each move, and what each one costs. §1 finds the bottleneck. §2 to §6 are the moves: pooling, replicas, partitions, shards, caches. §7 is the daily operation that decides whether you sleep: vacuum, locks and migrations. The labs in §10 reproduce the classic failures on your laptop.

All SQL is PostgreSQL. It runs on version 15 or later unless a line says otherwise; the current release is 19 (November 2026). Outputs marked *illustrative* show the format, not numbers from a real system.

---

## 1. The scaling ladder — always answer in this order

### 1.1 The problem: "the database is slow" is not a diagnosis

Traffic at your shop doubled. Pages that took 100 ms now take two seconds. Somebody says "we need sharding". Nobody knows yet *which resource ran out*, and each resource has a different cure:

| What ran out | What you see | What helps |
|---|---|---|
| **Work per query** is too high | One or two queries use most of the total time | Index, rewritten query |
| **Connections** | `FATAL: sorry, too many clients already`, while the CPU is nearly idle | Pooling |
| **CPU** | All cores busy, many different small queries | Bigger machine, cache, replicas |
| **Memory** | The data in daily use no longer fits in RAM, so disk reads jump | More RAM, better indexes, partitioning |
| **Locks** | CPU idle, queries wait for each other | Shorter transactions, less contention |
| **Write throughput** of one machine | The disk or the WAL (the change log) is the limit | Batching, fewer indexes, and only then sharding |

Scaling means removing the *current* bottleneck. If you treat another one, you spend money and nothing changes.

### 1.2 The ladder

Interviewers listen for whether you reach for sharding first. Don't. **Present the ladder and climb it in order**, because each rung is usually far cheaper, and easier to undo, than the next.

| # | Move | Typical gain | Cost |
|---|---|---|---|
| 1 | **Fix the queries** — indexes, N+1, `EXPLAIN` | 10–1000× on the bad queries | Hours |
| 2 | **Connection pooling** | Removes a hard ceiling | Hours |
| 3 | **Vertical scaling** — bigger box | 2–10× | Money, one restart |
| 4 | **Caching** — Redis, materialized views | 10–100× on read | Cache invalidation |
| 5 | **Read replicas** | N× read throughput | Replication lag |
| 6 | **Partitioning** — one node, many tables | Bounded index size | Schema rework |
| 7 | **Sharding** — many nodes | Grows with the number of nodes | **Enormous** complexity |
| 8 | **CQRS / separate OLAP store** | Removes analytics load | Two systems to run |

Terms used in the table:

- **N+1**: code that loads a list with one query and then sends one more query per item (`week1_databases/07_nosql_and_orm.md` covers it).
- **Vertical scaling**: a bigger machine. **Horizontal scaling**: more machines.
- **OLTP** (online transaction processing) is the daily work: many short queries on a few rows. **OLAP** (online analytical processing) is reporting: few queries over millions of rows. A report on the main database pushes the hot data out of memory, which slows down everybody. So rung 8 moves reports to another system, often a *columnar* store such as ClickHouse or BigQuery, which reads only the columns it needs.
- **CQRS** (command query responsibility segregation) is the general idea of using one model for writes and another for reads.

The order is not a law. If a report hurts the shop today, moving that report to a replica or an OLAP store can come before everything else. The point is to have a *measured reason* for the rung you choose.

### 1.3 The first measurement: `pg_stat_statements`

`pg_stat_statements` is an extension that ships with PostgreSQL. It counts calls, time and rows for every query shape (the same query with different constants counts as one). It must be loaded when the server starts, so put this in `postgresql.conf` and restart. Managed services usually have it enabled.

```text
shared_preload_libraries = 'pg_stat_statements'
```

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;    -- once per database

SELECT calls,
       round(total_exec_time)                  AS total_ms,
       round(mean_exec_time::numeric, 2)       AS mean_ms,
       round((100 * total_exec_time / sum(total_exec_time) OVER ())::numeric, 1) AS pct,
       left(query, 60)                         AS query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 5;
```

```text
  calls   | total_ms | mean_ms | pct  | query
----------+----------+---------+------+--------------------------------------------------------------
  4200000 |  7560000 |    1.80 | 61.0 | SELECT * FROM payments WHERE merchant_id = $1 ORDER BY create
     1200 |  2880000 | 2400.00 | 23.2 | SELECT date_trunc($1, created_at), sum(amount) FROM payments
```

(Illustrative.) Sort by **total** time, not by mean time. The first query is fast, 1.8 ms, and still uses 61% of the database because it runs 4.2 million times. If an index brings it to 0.2 ms, more than half of the load disappears. Nobody would find it by looking for "slow queries". The second one is a report and a candidate for a replica or a precomputed table (§6).

> 🎯 **Say this:** "Most 'we need to shard' conversations end after step one. One composite index can recover more capacity than a new server. So my first question is always: what does `EXPLAIN ANALYZE` say, and what's in `pg_stat_statements`?"

### 1.4 Capacity arithmetic: can one machine do it?

Before you choose a rung, estimate. The estimate needs four steps and rough numbers. Take a payment platform with 3 million payments per day.

```text
1. Rate
   3,000,000 payments / 86,400 seconds         ≈ 35 payments/s on average
   peak = 5 × average (lunch time, campaigns)  ≈ 175 payments/s

2. Queries
   one payment = 4 writes + 10 reads           = 14 queries
   175 × 14                                    ≈ 2,450 queries/s at peak

3. CPU
   average CPU time per query, measured        = 2 ms
   2,450 × 0.002 s                             ≈ 4.9 cores busy at peak

4. Storage
   3,000,000 × 4 rows × 300 bytes (with indexes) ≈ 3.6 GB/day ≈ 1.3 TB/year
```

What the numbers *mean* is the interesting part:

- Five busy cores fit on one ordinary 16-core server. Growth of 3× gives 15 cores, which still fits on a larger one. **No sharding.**
- 1.3 TB per year doesn't fit in memory, and it doesn't have to. What must fit is the **working set**, the part that is used all the time. The last 30 days are about 108 GB. That is a reason for monthly **partitions** and a retention rule (§4).
- If one bad query costs 200 ms instead of 2 ms, step 3 gives 490 cores. That is why rung 1 comes first.

The multiplier 5 for the peak and the 300 bytes are assumptions. Say so, and say how you would measure them.

### 1.5 The section in one minute

Find the exhausted resource first: work per query, connections, CPU, memory, locks or writes. Then climb: queries, pooling, bigger machine, cache, replicas, partitions, shards. Estimate with *rate × cost per operation*, and compare with what one machine can do. One modern PostgreSQL server handles thousands of simple queries per second, and that is more than most companies need.

---

## 2. Connection pooling — the step people skip

### 2.1 The problem: a connection is a process

**Postgres uses one OS process per connection.** When a client connects, the server starts a new operating-system process (a *backend*) that serves only this client until it disconnects. Each costs ~5–10 MB of memory as a rough figure, more when it has touched many tables. `max_connections = 100` is the default for a reason: at 500 concurrent *active* connections, context switching (the CPU changing from one process to another) and competition for shared memory can dominate. Meanwhile your Lambda fleet or Kubernetes pods happily open thousands.

Opening a connection is also slow. It needs a TCP handshake, a TLS handshake, password authentication and a new process. That is several network round trips and typically takes some milliseconds to tens of milliseconds, often longer than the query itself.

When all places are taken, the next client gets SQLSTATE 53300:

```text
FATAL:  sorry, too many clients already
```

A **connection pool** solves both problems. It opens a few connections once, lends one to whoever needs it, and takes it back afterwards.

### 2.2 A pool inside the application

```python
import os

from psycopg_pool import ConnectionPool

pool = ConnectionPool(
    os.environ["DATABASE_URL"],
    min_size=2,             # kept open even when idle
    max_size=10,            # never more than this per process
    timeout=5.0,            # seconds to wait for a free connection, then PoolTimeout
    max_lifetime=1800.0,    # replace a connection after 30 minutes
    open=True,
)


def payment_status(payment_id: int) -> str | None:
    with pool.connection() as conn:                    # borrow; commit and give back at the end
        row = conn.execute(
            "SELECT status FROM payments WHERE id = %s", (payment_id,)
        ).fetchone()
    return row[0] if row else None
```

`psycopg_pool` is the pool package of the `psycopg` driver (`uv add "psycopg[binary,pool]"`). SQLAlchemy has a pool built in. Django keeps one connection per thread, reused between requests if `CONN_MAX_AGE` is set. Since version 5.1 it can also use the `psycopg` pool with `"OPTIONS": {"pool": True}`.

This is enough for one service with few processes. It stops working when there are many processes, because a pool can't be shared between them.

### 2.3 Sizing the pool

**Sizing the pool.** Every app instance has its own pool, so the number that matters is the total: `instances × pool_size` (plus workers, cron jobs, migrations, your own psql) must stay below `max_connections` with headroom. When autoscaling doubles your pods, it doubles that total — the classic way a scale-out takes the database down.

```text
max_connections = 200
3 are reserved for superusers (superuser_reserved_connections), so 197 for you

normal day    8 pods × pool of 20   = 160   + 10 workers/cron/psql = 170   OK
autoscaling  12 pods × pool of 20   = 240   + 10                   = 250   ✗ refused
deployment   if all old and new pods overlap:  16 × 20 = 320                 ✗ refused
```

If one pod runs 4 worker processes (Gunicorn or Uvicorn workers), each *process* has its own pool: multiply by 4 again.

**How large should the pool be?** Smaller than most people think. **Little's law** gives the average number of things in a system: *arrival rate × time each one stays*. If the service handles 175 transactions per second at peak and each holds a connection for 20 ms:

```text
175 per second × 0.020 s = 3.5 connections in use on average
```

Ten connections give a comfortable reserve for the *whole* service. More connections than the database can run in parallel (roughly a few per CPU core) don't add throughput; they add queueing inside Postgres. A small pool with a short wait is usually faster than a big one. Think of a post office with 8 counters: letting 300 people inside doesn't make the counters faster.

Little's law also shows the real danger, which is the holding time. If the code calls a payment provider (400 ms) while it holds the connection, the result is 175 × 0.42 = 74 connections. **Don't make HTTP calls inside a transaction.**

### 2.4 PgBouncer: a pool for everybody

**PgBouncer** sits between app and database and multiplexes: many client connections share few server connections. It is a small separate program that speaks the PostgreSQL protocol. The application connects to it exactly as to PostgreSQL, only on another port. A client connection costs PgBouncer a few kilobytes, not a process.

```text
 40 pods × 20 connections                               PostgreSQL
 = 800 client connections  ───►  PgBouncer  ───►  20 server connections
   (cheap, mostly idle)          :6432            (processes, mostly busy)
```

| Mode | Connection returned to pool | Notes |
|---|---|---|
| **Session** | On client disconnect | Safest, least benefit. The default |
| **Transaction** | On COMMIT/ROLLBACK | **The one you want.** One server connection can serve dozens of mostly idle clients |
| **Statement** | After each statement | No multi-statement transactions |

Session mode helps little with web applications, because an application pool never disconnects. Here is transaction mode, with two clients and one server connection:

```text
time   client A              client B              server connection S1
 1     BEGIN                                       given to A
 2     UPDATE …                                    works for A
 3                           BEGIN                 (B waits in the PgBouncer queue)
 4     COMMIT                                      taken back, given to B
 5     (idle, thinking)      SELECT …              works for B
 6                           COMMIT                taken back
```

At time 5, A is still connected to PgBouncer, but it holds nothing on the server.

A minimal configuration, `pgbouncer.ini`:

```ini
[databases]
app = host=10.0.0.5 port=5432 dbname=app

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt
pool_mode = transaction
default_pool_size = 20
max_client_conn = 2000
max_prepared_statements = 200
```

- `[databases]` maps the name that clients use to the real server.
- `auth_type` is the password method and `auth_file` the list of users.
- `default_pool_size` is the number of server connections **per pair of user and database**. Two users on one database can open 40.
- `max_client_conn` is how many clients may connect. The default is only 100, so raise it.
- `max_prepared_statements` is explained below. 200 is the current default; 0 disables the feature.

PgBouncer has an admin console. Connect with `psql -p 6432 pgbouncer` as a user listed in `admin_users` and run `SHOW POOLS;`:

```text
 database | user | cl_active | cl_waiting | sv_active | sv_idle | maxwait | pool_mode
----------+------+-----------+------------+-----------+---------+---------+-------------
 app      | app  |        20 |         37 |        20 |       0 |       2 | transaction
```

(Shortened, illustrative.) `cl_waiting` is the number of clients in the queue and `maxwait` the longest current wait in seconds. **Alert on `maxwait`.** Here the pool is full and somebody has waited two seconds. Before you increase the pool, look for the transactions that hold the 20 connections for too long. A client that waits longer than `query_wait_timeout` (120 seconds by default) is disconnected.

### 2.5 What transaction mode breaks

After each `COMMIT`, your next transaction may run on a *different* server connection. Everything that PostgreSQL stores **per session** is therefore lost, or worse, visible to another client.

| Feature | What goes wrong | Use instead |
|---|---|---|
| `SET timezone = …`, `SET search_path = …` | The setting stays on S1. Your next query runs on S2 without it, and another client gets S1 with it | `SET LOCAL` inside the transaction, or `ALTER ROLE app SET …` |
| `LISTEN` | Notifications arrive at a server connection that is no longer yours. (`NOTIFY` itself works) | A direct connection to PostgreSQL for the listener |
| Session advisory locks, `pg_advisory_lock()` | Lock taken on S1, unlock sent to S2: the lock stays forever | `pg_advisory_xact_lock()`, released at the end of the transaction |
| `WITH HOLD` cursors | They live longer than the transaction, on the wrong connection | Fetch within one transaction |
| Temporary tables | The next transaction doesn't find them | `ON COMMIT DROP`, all in one transaction |
| Prepared statements by SQL (`PREPARE` / `EXECUTE`) | `prepared statement "x" does not exist` | Protocol-level prepared statements, see below |

An **advisory lock** is a lock on a number that you choose, not on a row. Applications use it for "only one worker may run this job". A **cursor** is a query result that the client reads in portions.

**Server-side prepared statements.** The driver sends the text of a query once, gives it a name, and afterwards sends only name and parameters. This saves parsing. `psycopg` does it automatically for a query that it has seen five times. In transaction mode, the name was registered on S1 and the next execution lands on S2. For years this was the best-known PgBouncer problem. Since version 1.21, PgBouncer tracks the prepared statements that drivers send through the protocol and creates them on the right connection, if `max_prepared_statements` is greater than zero. `psycopg` is stricter: it needs version 3.2, PgBouncer 1.22 and `libpq` (the C client library under the driver) from PostgreSQL 17 or later. If you have anything older, switch them off in the driver with `prepare_threshold=None`.

⚠️ **Transaction mode breaks, in one breath:** session-level `SET`, `LISTEN`, advisory locks held across statements, `WITH HOLD` cursors, and **server-side prepared statements** unless you're on PgBouncer 1.21+ with `max_prepared_statements` set. Naming one of these caveats proves you've actually deployed it.

Two Django settings follow from this. Set `"DISABLE_SERVER_SIDE_CURSORS": True` for the database, because `QuerySet.iterator()` uses `WITH HOLD` cursors outside a transaction. And run migrations through a direct connection to PostgreSQL, because they use session settings and long statements.

### 2.6 Serverless

**Serverless angle — very relevant to your Bold.co Lambda work:**

> "Lambda concurrency and Postgres connections are fundamentally at odds — every warm container holds a connection, so a traffic spike becomes a connection storm that takes down the database. The answers are RDS Proxy or PgBouncer in front, and making sure the client is created outside the handler so it's reused across invocations rather than reconnecting per request."

AWS Lambda runs each concurrent request in its own container. A container that has finished a request is kept "warm" for the next one. 800 simultaneous requests are 800 containers, and an application pool can't help, because each container serves one request at a time. **RDS Proxy** is Amazon's managed equivalent of PgBouncer in transaction mode. When a client uses session state, the proxy *pins* it: that client keeps its server connection until it disconnects, and the benefit is lost for it.

"Outside the handler" means:

```python
import os
from typing import Any

import psycopg

_conn: psycopg.Connection | None = None           # survives between invocations of a warm container


def connection() -> psycopg.Connection:
    global _conn
    if _conn is None or _conn.closed:
        _conn = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
    return _conn


def handler(event: dict[str, Any], context: object) -> dict[str, Any]:
    with connection().transaction():              # BEGIN … COMMIT, the connection stays open
        connection().execute("SELECT 1")
    return {"statusCode": 200}
```

Also limit the damage: set *reserved concurrency* for the function, which is the maximum number of containers that may run at the same time.

### 2.7 The section in one minute

A PostgreSQL connection is a process, so connections are few and precious. Count the total: `pods × processes × pool size`, including the overlap during a deployment. Size by Little's law, which usually gives a small number. With many processes, put PgBouncer in transaction mode in front, and avoid session state: `SET LOCAL` instead of `SET`, transaction-level advisory locks, a direct connection for `LISTEN` and for migrations.

---

## 3. Replication

### 3.1 What a replica gives you, and what it doesn't

Your shop's product pages cause 90% of the queries, and all of them only read. One server can't keep up. Copies of the database on other machines could answer the reads.

**Physical (streaming) replication** — WAL shipped to hot standbys, sync vs async, lag, LSNs and failover — is explained in Day 2, §6 (`week1_databases/02_cap_and_distributed.md`). What you need here:

- The **primary** accepts writes. It records every change in the **WAL** (write-ahead log) before it confirms a commit.
- A **standby** or **replica** receives the WAL stream and replays it. It is a byte-for-byte copy of the whole server, and it can answer read-only queries (a *hot standby*).
- Every position in the WAL has an address, the **LSN** (log sequence number), such as `0/3A2B1C8`. A larger LSN means later.
- By default this is **asynchronous**: the primary confirms a commit without waiting for the replica. The delay until the replica has replayed the change is the **replication lag**.

The scaling view in one paragraph: replicas multiply **read** capacity (writes still all go to the primary), every replica adds lag you must route around, and with async replication a failover can lose acknowledged commits.

**Why replicas don't help with writes.** Every replica must replay *all* writes. Suppose one machine can do 10,000 units of work per second, and the writes cost 3,000:

```text
primary alone          10,000 − 3,000 = 7,000 left for reads
primary + 2 replicas   3 × (10,000 − 3,000) = 21,000 for reads
writes at 9,000        3 × (10,000 − 9,000) =  3,000 for reads   ← two more machines, almost no gain
```

(Replaying is somewhat cheaper than the original write, but the direction holds.) If writes are the bottleneck, replicas are the wrong rung.

### 3.2 Measure the lag

Measure lag before you rely on replicas:

```sql
-- On the primary: bytes each replica is behind
SELECT client_addr, state, replay_lag,
       pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes
FROM pg_stat_replication;
```

```text
 client_addr |   state   |   replay_lag    | lag_bytes
-------------+-----------+-----------------+-----------
 10.0.0.11   | streaming | 00:00:00.004213 |     18432
 10.0.0.12   | streaming | 00:00:41.870112 | 912345088
```

(Illustrative.) There is one row per connected replica. `state = streaming` means that it follows live. `pg_wal_lsn_diff` subtracts two LSNs and gives bytes. The first replica is 4 ms behind, which is normal. The second is 42 seconds and 870 MB behind.

⚠️ If a replica disconnects, its row disappears. So alert on "fewer rows than expected" too, not only on high values.

Typical causes of a large lag:

- **A burst of writes**, such as a nightly import or an unbatched `UPDATE` of a whole table. Replay uses one process, while the primary wrote with many.
- **A long query on the replica.** Replay wants to remove a row version that the query still needs. The replica first waits, up to `max_standby_streaming_delay` (30 seconds by default), and the lag grows. Then it cancels the query: `ERROR: canceling statement due to conflict with recovery`. The setting `hot_standby_feedback = on` avoids the cancellation by asking the primary to keep old versions, and the price is bloat on the primary (§7.1). A common solution is one replica for the application and another one for long reports.
- **A slow disk or network** on the replica.

### 3.3 Logical replication

Physical replication copies bytes. **Logical replication** ships *decoded row changes* ("in table orders, row 17 now has status paid") via publications/subscriptions. Can replicate **individual tables**, across major versions, into a different schema, and the target is **writable**.

```sql
-- Primary
CREATE PUBLICATION pub_orders FOR TABLE orders;
-- Subscriber
CREATE SUBSCRIPTION sub_orders
  CONNECTION 'host=primary dbname=app'
  PUBLICATION pub_orders;
```

A **publication** is a named list of tables to send. A **subscription** connects to it, first copies the existing rows, and then applies changes as they arrive. Before you start:

- The source needs `wal_level = logical`, so that the WAL contains enough detail. This requires a restart. Since PostgreSQL 19 the default level `replica` is enough: the server switches the extra detail on when it is needed.
- The table must already exist on the subscriber. `CREATE TABLE` and `ALTER TABLE` are **not** replicated. Change the schema on both sides yourself: add a column first on the subscriber, drop it first on the publisher.
- Each table needs a primary key, so that the subscriber can find the row to update. Without one (or another *replica identity*), inserts are replicated, but `UPDATE` and `DELETE` on the published table fail **on the primary**.
- Sequence values don't follow the row changes. After a switchover, set them by hand, or the new server generates ids that already exist. PostgreSQL 19 can publish sequences too and copies their current values on command: `ALTER SUBSCRIPTION … REFRESH SEQUENCES`.

**Use cases:** zero-downtime major-version upgrades, feeding a data warehouse, selective replication to a service. This is also what CDC tools (Debezium) tap into via the logical decoding slot. **CDC** (change data capture) means turning the changes of a database into a stream of events for other systems.

An upgrade with it works like this: build a new server with the new version, copy the schema, subscribe to all tables, wait until the lag is nearly zero, stop writes for a few seconds, copy the sequences, point the application to the new server.

**Replication slots** are the dangerous detail. A *slot* is a bookmark on the primary: "this consumer has read up to here". The primary keeps all later WAL, so that the consumer can continue after an interruption. If the consumer never comes back, the WAL grows until the disk is full, and then the database stops. Monitor slots with the query in §7.1, drop unused ones with `SELECT pg_drop_replication_slot('name');`, and set a limit with `max_slot_wal_keep_size`.

| | Physical | Logical |
|---|---|---|
| Unit | The whole server, byte by byte | Chosen tables, row by row |
| Major version | Must be the same | Can differ |
| Target | Read-only | Writable, own indexes, own extra tables |
| Schema changes | Included | Not included |
| Main use | Read scaling, failover | Upgrades, CDC, feeding other systems |

### 3.4 The replication-lag trap — **the #1 read-replica bug**

```text
t=0   User POSTs an update  ──> primary
t=5ms User GETs the page    ──> replica (hasn't received the change yet)
      → "I just saved that and it's gone."
```

That's a **read-your-writes violation** (Day 2, §5): users must at least see their *own* changes. Worse, a user who doesn't see the payment clicks again.

Three fixes, in increasing precision:

1. **Send the critical reads to the primary.** The confirmation page after a save, and everything a user reads about data they are editing. Simplest of all: return the saved object in the response to the `POST`, so that no second read is needed.
2. **Read-after-write pinning** — route this user's reads to the primary for N seconds after a write. Simple, effective, slightly wasteful. If the lag exceeds N seconds, the bug is back.
3. **LSN token** — read `pg_current_wal_insert_lsn()` right after the commit, carry it with the session, and only read from a replica whose `pg_last_wal_replay_lsn()` has passed it (Day 2, §6). Correct for any lag.

**Sticky routing** — pinning a session to one replica — is often listed here too, but it solves another problem. With several replicas, page 1 may come from a fast one and page 2 from a slow one, so data seems to go *back in time*. Always using the same replica prevents that. The guarantee is called **monotonic reads**. The user may still not see their own last write.

And a rule that needs no cleverness: **reads that decide about money go to the primary.** A stale balance check is a double spend. Even there, check and debit in one statement (`UPDATE … WHERE balance >= amount`), as in `week1_databases/05_schema_triggers_sp.md` §5.

### 3.5 A router with an LSN token

This program contains the whole decision. It needs no database, so you can run it and change the numbers:

```python
from dataclasses import dataclass, field


def lsn_to_int(lsn: str) -> int:
    """'0/3A2B1C8' -> an integer. Compare LSNs as numbers, never as strings."""
    high, low = lsn.split("/")
    return (int(high, 16) << 32) + int(low, 16)


@dataclass
class Replica:
    name: str
    replayed_lsn: str                      # refreshed every second by a background task


@dataclass
class Session:
    """Stored per user, for example in Redis or in a signed cookie."""
    last_write_lsn: str | None = None


@dataclass
class Router:
    replicas: list[Replica]
    _next: int = field(default=0)

    def for_read(self, session: Session) -> str:
        for _ in self.replicas:                              # round robin over the replicas
            replica = self.replicas[self._next % len(self.replicas)]
            self._next += 1
            if session.last_write_lsn is None:
                return replica.name                          # nothing written: any replica is fine
            if lsn_to_int(replica.replayed_lsn) >= lsn_to_int(session.last_write_lsn):
                return replica.name                          # this replica already has the write
        return "primary"                                     # nobody has caught up yet


router = Router([Replica("replica-1", "0/3A2B100"), Replica("replica-2", "0/3A2B200")])
ana, ben, cleo = Session(), Session("0/3A2B1C8"), Session("0/3A2B900")

print("ana ", [router.for_read(ana) for _ in range(2)])
print("ben ", [router.for_read(ben) for _ in range(2)])
print("cleo", [router.for_read(cleo) for _ in range(2)])
```

```text
ana  ['replica-1', 'replica-2']
ben  ['replica-2', 'replica-2']
cleo ['primary', 'primary']
```

Step by step:

- **Ana** has written nothing. She can read anywhere, so her reads alternate.
- **Ben** wrote at `0/3A2B1C8`. Replica 1 has replayed only up to `0/3A2B100`, which is before his write, so the router skips it. Replica 2 is far enough.
- **Cleo** has just written. No replica has her change yet, so the primary answers.

In the real service, two pieces are added. After each write, on the same connection, run `SELECT pg_current_wal_insert_lsn()` after the commit and store the result in the user's session. (This is the end of all WAL created so far, so your commit is certainly before it. `pg_current_wal_lsn()` can still be behind your commit if `synchronous_commit` is off.) A background task runs `SELECT pg_last_wal_replay_lsn()` on every replica each second and updates `replayed_lsn`. An old value is safe: it only sends some reads to the primary unnecessarily.

Since PostgreSQL 19, a replica can also do the waiting itself:

```sql
WAIT FOR LSN '0/3A2B1C8' WITH (TIMEOUT '200ms', NO_THROW);
```

It returns `success` when the replica has replayed this position, or `timeout` after 200 ms, and then you use the primary. It must be sent as its own statement, outside functions and not in a `REPEATABLE READ` transaction.

In Django, the decision goes into a *database router*: a class with `db_for_read` and `db_for_write` methods, listed in `DATABASE_ROUTERS`. ⚠️ Reads inside a write transaction must also use the primary, otherwise the code reads old data in the middle of its own change.

### 3.6 The section in one minute

Replicas scale reads, not writes, because each one replays all writes. Asynchronous means lag, and lag means that users may not see their own change. Fix it by reading critical data from the primary, by pinning after a write, or with an LSN token. Logical replication copies chosen tables as row changes; use it for upgrades and CDC, and watch its slots, because a forgotten slot fills the disk.

---

## 4. Partitioning (declarative, PG 10+)

### 4.1 The problem: a table that only grows

An `events` table gets 10 million rows per day, and the rule is "keep 12 months". After a year it has 3.6 billion rows.

- The index on `created_at` is hundreds of gigabytes, although everybody reads only the last week.
- Each month, 300 million old rows must go. `DELETE` marks every one as dead, writes each deletion to the WAL, and leaves the file as large as before. Then vacuum has to read through all of it.
- `VACUUM` of the table takes many hours, because it is one unit of work.

**Partitioning** cuts it into pieces: **one database, one logical table, many physical child tables.** Not distribution — this is still a single node. The application still uses one table name; PostgreSQL sends each row to the right child.

```text
                         events                    ← no rows of its own
        ┌───────────────────┼───────────────────┐
 events_2026_07       events_2026_08      events_2026_09     ← real tables, own indexes
```

### 4.2 Complete DDL

```sql
CREATE TABLE events (
  id         bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id  int         NOT NULL,
  created_at timestamptz NOT NULL,
  payload    jsonb       NOT NULL DEFAULT '{}',
  PRIMARY KEY (id, created_at)                    -- must contain the partition key
) PARTITION BY RANGE (created_at);

CREATE TABLE events_2026_07 PARTITION OF events
  FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE events_2026_08 PARTITION OF events
  FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');
CREATE TABLE events_2026_09 PARTITION OF events
  FOR VALUES FROM ('2026-09-01') TO ('2026-10-01');

CREATE INDEX ON events (tenant_id, created_at);   -- created on every partition, also future ones
```

`created_at` is the **partition key**: its value decides where a row goes. The start of a range is included and the end is excluded, so midnight on 1 August belongs to August only. `DDL` (data definition language) is the name for statements that define tables.

`GENERATED … AS IDENTITY` on a partitioned table needs PostgreSQL 17 or later. On older versions use `bigserial`.

```sql
INSERT INTO events (tenant_id, created_at) VALUES (1, '2026-08-15 10:00+00');
SELECT tableoid::regclass AS stored_in, id, created_at::date FROM events;
INSERT INTO events (tenant_id, created_at) VALUES (1, '2027-01-01 10:00+00');
```

```text
   stored_in    | id | created_at
----------------+----+------------
 events_2026_08 |  1 | 2026-08-15
(1 row)

ERROR:  no partition of relation "events" found for row
DETAIL:  Partition key of the failing row contains (created_at) = (2027-01-01 10:00:00+00).
```

`tableoid::regclass` shows the physical table of each row. The second insert is the classic incident: nobody created the January partition, and at midnight all inserts fail.

**Strategies:**

| Strategy | For | DDL of the parent | DDL of a partition |
|---|---|---|---|
| `RANGE` | Time series, the most common | `PARTITION BY RANGE (created_at)` | `FOR VALUES FROM ('2026-07-01') TO ('2026-08-01')` |
| `LIST` | A few known values: region, big tenants | `PARTITION BY LIST (region)` | `FOR VALUES IN ('CH', 'LI')` |
| `HASH` | Even distribution when there's no natural range | `PARTITION BY HASH (tenant_id)` | `FOR VALUES WITH (MODULUS 8, REMAINDER 0)`, … up to `REMAINDER 7` |

A partition can itself be partitioned, for example by month and then by hash of the tenant. Do that only with a measured reason.

### 4.3 Why it helps

1. **Partition pruning** — a query with `WHERE created_at > '2026-08-01'` only touches the relevant child tables. The planner compares the condition with the ranges and leaves out partitions that can't match. Verify in `EXPLAIN`:

```sql
EXPLAIN SELECT count(*) FROM events WHERE created_at >= '2026-08-01' AND created_at < '2026-09-01';
```

Shortened, without the costs:

```text
 Aggregate
   ->  Seq Scan on events_2026_08 events
         Filter: ((created_at >= '2026-08-01 …') AND (created_at < '2026-09-01 …'))
```

Only August appears. When the value is known only at execution time (`created_at > now() - interval '7 days'`, or a parameter of a prepared statement), pruning happens later, and the plan contains a line `Subplans Removed: N`. ⚠️ Pruning needs a condition on the partition key itself. `WHERE id = 17` must look into *every* partition, and so does `WHERE date(created_at) = '2026-08-15'`, because the key is hidden inside a function.

2. **Cheap bulk delete** — `DROP TABLE events_2026_01` takes milliseconds and reclaims disk immediately. Compare to `DELETE FROM events WHERE created_at < ...`, which generates enormous WAL, bloats the table, and needs a `VACUUM` afterwards. **This alone justifies partitioning on any table with a retention policy.**

3. **Smaller indexes per partition** → better cache locality, faster maintenance, faster `VACUUM`. New rows go to the current partition, so only its small indexes must be in memory. Autovacuum treats each partition separately, and old partitions no longer change.

What it does *not* do: make a query on a good index much faster. A B-tree over 3.6 billion rows is only about one level deeper than one over 300 million (`foundations/04_database_internals.md` §3). If retention isn't your problem and queries are selective, you may not need partitions. A common rule of thumb is to think about them when the table no longer fits in memory.

### 4.4 The gotchas

- **The partition key must be in the primary key / unique constraints.** A global unique constraint across partitions isn't possible. Each partition has its own index, and no index sees all rows. With `PRIMARY KEY (id, created_at)`, the database would accept id 5 in July and again in August. ⚠️ This hurts with idempotency keys: `UNIQUE (idempotency_key, created_at)` doesn't stop a retry that arrives with another timestamp. Keep such keys in a small separate table that isn't partitioned.
- Too many partitions (thousands) increases planning time and memory use. Monthly partitions for some years are fine; hourly ones usually aren't.
- **Partitions aren't created automatically** — you need a scheduled job, `pg_partman`, or a `DEFAULT` partition as a safety net.
- Cross-partition queries can be slower than an unpartitioned table, because every partition has to be searched.
- **Changing the partition key of a row moves it** to another partition (a delete plus an insert).

**The job that creates partitions.** Run it daily, and let it work several months ahead, so that a failure is not urgent:

```sql
CREATE OR REPLACE PROCEDURE ensure_event_partitions(months_ahead int)
LANGUAGE plpgsql AS $$
DECLARE
  m date;
BEGIN
  FOR i IN 0..months_ahead LOOP
    m := (date_trunc('month', now()) + i * interval '1 month')::date;
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS %I PARTITION OF events FOR VALUES FROM (%L) TO (%L)',
      'events_' || to_char(m, 'YYYY_MM'), m, (m + interval '1 month')::date
    );
  END LOOP;
END;
$$;

CALL ensure_event_partitions(3);
```

`format` builds the statement text: `%I` inserts a quoted name and `%L` a quoted value. `EXECUTE` runs it. **`pg_partman`** is an extension that does the same, and also drops old partitions according to a retention setting. `CREATE TABLE … PARTITION OF` takes an exclusive lock on the parent for a moment, so set a `lock_timeout` in the job (§7.3). (Creating a normal table first and then using `ATTACH PARTITION` needs a weaker lock that blocks neither reads nor writes.) Whichever tool you use, add an alert: "the partition for next month doesn't exist".

**A `DEFAULT` partition** (`CREATE TABLE events_default PARTITION OF events DEFAULT;`) catches rows that fit nowhere. It prevents the error, and creates another problem. If rows for January are already in it, you can't create the January partition until you have moved them, and PostgreSQL must scan the default partition to check. Use it only as a safety net, and alert when it isn't empty.

**Removing old data gently.** `DROP TABLE` on a partition needs an `ACCESS EXCLUSIVE` lock on the parent for a moment (§7.3 explains locks). On a busy table use two steps:

```sql
ALTER TABLE events DETACH PARTITION events_2026_07 CONCURRENTLY;   -- can't run inside a transaction
DROP TABLE events_2026_07;                                         -- now an independent table
```

Between the two steps, you can export the table to cheap storage. `DETACH … CONCURRENTLY` isn't available if the table has a default partition.

### 4.5 Partitioning a table that already exists

You can't turn a normal table into a partitioned one. But a normal table can *become a partition* of a new parent. Suppose the live table `events` is not partitioned and today is in November 2026:

```sql
-- 1. Prove, without blocking writes, that all rows are older than the limit
ALTER TABLE events ADD CONSTRAINT events_before_2027
  CHECK (created_at < '2027-01-01') NOT VALID;               -- instant; checks only new rows
ALTER TABLE events VALIDATE CONSTRAINT events_before_2027;   -- long scan, reads and writes continue

-- 2. Build the unique index that the new primary key needs, also without blocking
CREATE UNIQUE INDEX CONCURRENTLY events_id_created_idx ON events (id, created_at);

-- 3. Switch in one short transaction
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE events RENAME TO events_old;
CREATE TABLE events (LIKE events_old INCLUDING DEFAULTS)
  PARTITION BY RANGE (created_at);
ALTER TABLE events ATTACH PARTITION events_old
  FOR VALUES FROM (MINVALUE) TO ('2027-01-01');              -- no scan: the CHECK proves it
CREATE TABLE events_2027_01 PARTITION OF events
  FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');
COMMIT;
```

The old data stays in one large partition and disappears as a whole when its retention ends. New months get their own partition. The `CHECK` from step 1 is the important trick. Without it, `ATTACH` reads the whole table while it holds an exclusive lock. (`created_at` must also be declared `NOT NULL`, as it is here; otherwise PostgreSQL scans anyway to look for NULLs.)

Two things are left to do. First, the primary key: `events_old` still has `PRIMARY KEY (id)`. Replace it with one on `(id, created_at)` using the index of step 2 (`ALTER TABLE … ADD CONSTRAINT … PRIMARY KEY USING INDEX …`), and then declare the key on the parent. Second, ids: `INCLUDING DEFAULTS` copies a `bigserial` default, which keeps using the same sequence. An `IDENTITY` column is not copied by it and needs its own plan. Foreign keys in *other* tables that point to `events` also have to be recreated. Rehearse the whole procedure on a copy of production.

### 4.6 The section in one minute

Partitioning is one logical table and many physical ones on the same server. It pays off for data with a time dimension: old data is dropped in milliseconds instead of deleted row by row, and queries with a condition on the partition key touch few partitions. The price: the partition key must be part of every unique constraint, someone must create future partitions, and queries without the key search everywhere.

---

## 5. Sharding — horizontal, across nodes

### 5.1 What it is, and when you need it

**Different data on different database servers.** Each server is a complete, independent PostgreSQL that holds *some* of the rows. One such server is called a **shard**. This is the rung where complexity explodes, and saying so is part of a good answer.

```text
PARTITIONING: one server                 SHARDING: many servers

┌──────── PostgreSQL ────────┐           ┌─ shard 1 ─┐ ┌─ shard 2 ─┐ ┌─ shard 3 ─┐
│ events_07 events_08 …      │           │ merchants │ │ merchants │ │ merchants │
└────────────────────────────┘           │  1, 4, 7  │ │  2, 5, 8  │ │  3, 6, 9  │
 joins, transactions, unique             └───────────┘ └───────────┘ └───────────┘
 keys work as before                      they know nothing about each other
```

Replicas copy all data, so each one must handle all writes. Shards divide the data, so each one handles only its part of the *writes* as well. Sharding is the only rung that raises the limit for writes and for total size.

You need it when the numbers of §1.4 say that the writes no longer fit on the largest machine you can buy, after batching and after removing unused indexes. Another reason is not technical: a law or a contract that requires some customers' data to stay in a certain country.

### 5.2 Choosing a shard key — the decision that determines everything

The **shard key** is the column that decides on which shard a row lives. Two questions decide it: *do most queries contain this key?* and *does it spread the load evenly?*

| Key | Pro | Con |
|---|---|---|
| **Tenant / customer ID** | Natural isolation, most queries stay in one shard | **Hot shards** — one huge customer overloads a node |
| **Hash of entity ID** | Even distribution | Range queries hit every shard; rebalancing is painful |
| **Geography** | Data residency, low latency | Uneven load by region |

Take the payments table and two typical queries:

```text
Q1  payments of merchant 42, last 30 days        (99% of the traffic)
Q2  one payment by its id                        (support tool)

shard by merchant_id:  Q1 → 1 shard   ✅   Q2 → all shards, or the id must contain the merchant
shard by payment_id:   Q1 → all shards ❌  Q2 → 1 shard
```

`merchant_id` wins, because the frequent query stays on one server. Then store everything that belongs to a merchant (payments, refunds, payouts) on the same shard. This is called **co-location**, and it keeps joins and transactions *within* a merchant fully working.

A query that must ask all shards is called **scatter-gather**. It is as slow as the slowest shard. If one shard answers slowly in 1% of the cases, a query over 20 shards is slow in 1 − 0.99²⁰ ≈ 18% of the cases.

⚠️ Time is a bad shard key. All new rows go to the newest shard, so one server does all the writes and the others are idle.

**The hot tenant.** If one merchant makes 30% of all payments, its shard gets 30% of the load, however many shards exist. Give it a shard of its own. For that you need a routing table instead of a pure formula (§5.4).

### 5.3 From key to server: why not `hash(key) % N`

The simplest routing is `shard = hash(merchant_id) % N`. It is evenly distributed and works until you add a server. Then N changes, and with it nearly every result:

```text
hash = 23      N = 4 → 23 % 4 = 3        N = 5 → 23 % 5 = 3   stays
hash = 24      N = 4 → 24 % 4 = 0        N = 5 → 24 % 5 = 4   moves
hash = 25      N = 4 → 25 % 4 = 1        N = 5 → 25 % 5 = 0   moves
```

**Consistent hashing** limits how much data moves when you add or remove a node: with a naive `hash(key) % N`, changing N remaps nearly everything. With consistent hashing (a hash ring with virtual nodes), only ~1/N of keys move.

Imagine a circle with all possible hash values. Every server is placed on the circle at several points, given by `hash("a#0")`, `hash("a#1")` and so on. These points are the **virtual nodes**. A key belongs to the first point clockwise from its own hash. A new server takes over only the pieces just before its own points. All other keys stay where they are.

```python
import hashlib
from bisect import bisect_right


def h(text: str) -> int:
    """A stable 64-bit hash. Python's built-in hash() of a string changes at every start."""
    return int.from_bytes(hashlib.sha256(text.encode()).digest()[:8])


def modulo(key: str, nodes: list[str]) -> str:
    return nodes[h(key) % len(nodes)]


class Ring:
    def __init__(self, nodes: list[str], vnodes: int = 200) -> None:
        points = sorted((h(f"{node}#{i}"), node) for node in nodes for i in range(vnodes))
        self._hashes: list[int] = [p for p, _ in points]
        self._nodes: list[str] = [n for _, n in points]

    def node(self, key: str) -> str:
        i = bisect_right(self._hashes, h(key))       # first point clockwise from the key
        return self._nodes[i % len(self._nodes)]     # past the last point: wrap to the first


keys = [f"merchant-{i}" for i in range(100_000)]
four, five = ["a", "b", "c", "d"], ["a", "b", "c", "d", "e"]

moved = sum(modulo(k, four) != modulo(k, five) for k in keys)
print(f"modulo: {moved / len(keys):.0%} of keys move")

ring4, ring5 = Ring(four), Ring(five)
moved = sum(ring4.node(k) != ring5.node(k) for k in keys)
print(f"ring:   {moved / len(keys):.0%} of keys move")
```

```text
modulo: 80% of keys move
ring:   19% of keys move
```

With modulo, a key stays only if both formulas happen to agree, which is 1 case in 5. With the ring, the fifth server receives about a fifth of the keys and nothing else changes. The 200 virtual nodes per server make the pieces similar in size. With a single point per server, one could own half of the circle.

### 5.4 What people do in practice: logical shards

Moving *individual keys* between databases is awkward. The common design adds a level in between: a fixed, large number of **logical shards** (buckets), and a small table that says on which server each bucket lives.

```text
merchant_id ──hash % 1024──► bucket 417 ──lookup table──► server db-2

buckets   0–255  → db-1        256–511 → db-2 …
```

The number 1024 never changes, so a key always stays in its bucket. Adding a server means moving whole buckets and updating the lookup table. A hot tenant can get its own entry. Each bucket can be a PostgreSQL schema or a partition, so it can be moved as a unit.

**Resharding step by step**, for moving bucket 417 from db-2 to db-5 while the system runs:

1. Create the tables on db-5.
2. Start logical replication for the tables of bucket 417 (§3.3). It copies the existing rows and then follows the changes.
3. Wait until the lag is close to zero.
4. Stop writes for bucket 417 only. The application returns "try again" or waits. This takes a few seconds and affects 1 of 1024 buckets.
5. Wait until the last change has arrived. Compare row counts and sums on both sides.
6. Change the lookup table to db-5. Allow writes again.
7. Keep the old copy for some days, then delete it.

The dangerous moment is step 6: an application server with an old copy of the lookup table still writes to db-2. So db-2 itself must refuse writes for this bucket from step 4 on.

### 5.5 What you lose — be able to list these fast

- **Cross-shard joins.** Either denormalize, or fan out and join in the application. Small tables that rarely change (currencies, countries) are copied to every shard. These are called *reference tables*.
- **Cross-shard transactions.** No ACID across nodes without 2PC (and 2PC blocks — see Day 2). In practice: Sagas. **2PC** (two-phase commit) first asks all participants "can you commit?" and then tells them to do it. If the coordinator dies in between, the participants keep their locks and wait. A **saga** is a sequence of local transactions, each with an action that compensates for it if a later step fails.
- **Global unique constraints** and `AUTO_INCREMENT`. Each shard can only check its own rows. You need UUIDv7 or a Snowflake-style ID generator.
- **Aggregates.** `COUNT(*)` becomes scatter-gather. An average can't be combined from averages: ask each shard for sum and count.
- **Rebalancing** is a project, not a command.
- **Schema migrations** now run N times and can be partially applied. For a while shards have different schemas, so the code must work with both (§7.4).
- **Consistent backups.** N backups are taken at N slightly different moments.

A **Snowflake ID** (named after a Twitter project) is a 64-bit number built from three parts, so it needs no coordination and sorts by time:

```text
| 41 bits: milliseconds since a chosen start | 10 bits: machine | 12 bits: counter |
  ≈ 69 years                                   1,024 machines      4,096 ids per ms
```

**A money transfer between two shards** shows the cost. On one server, it is one transaction (`week1_databases/05_schema_triggers_sp.md` §5). Across shards: debit the sender on shard 1 and write an outbox event in the same transaction; a worker delivers the event to shard 2, which credits the receiver and remembers the event id to ignore duplicates; if the receiver's account is closed, a compensating credit goes back to shard 1. For some seconds the money has left one account and not reached the other. The books need a "money in transit" account to stay balanced during this time.

### 5.6 Options

| Option | What it is | Consider it when |
|---|---|---|
| **Application-level routing** | Your code picks the connection. Most control, most work | One clear key, few query types |
| **Citus** | PostgreSQL extension: distributed tables with a coordinator that routes and combines | You want to stay on PostgreSQL, multi-tenant or analytics |
| **Vitess** | A sharding layer for MySQL | You use MySQL |
| **CockroachDB / YugabyteDB** | Distributed SQL: sharding and cross-shard transactions built in, PostgreSQL-like protocol | New systems that need more than one node. Each write needs agreement between nodes, so single writes are slower |

In Citus, the DDL is ordinary PostgreSQL plus one function call per table:

```sql
CREATE TABLE payments (
  merchant_id bigint NOT NULL,
  id          uuid   NOT NULL,
  amount      bigint NOT NULL,
  PRIMARY KEY (merchant_id, id)                 -- the shard key must be in every unique key
);
SELECT create_distributed_table('payments', 'merchant_id');
SELECT create_reference_table('currencies');    -- an existing small table, copied to every node
```

The rule is the same as for partitions: uniqueness can only be checked where the rows live.

### 5.7 The section in one minute

Sharding is the only way to scale writes beyond one machine, and it takes away joins, transactions and uniqueness between shards. Choose the key that appears in almost every query and spreads the load, usually the tenant. Map keys to many fixed buckets and buckets to servers, so that adding a server moves whole buckets instead of nearly everything. Do it last.

---

## 6. Caching

### 6.1 The idea and the price

The home page shows "top 10 products", which takes the database 400 ms to compute. It is requested 200 times per second and changes perhaps once an hour. Computing it 720,000 times per hour to get the same answer is waste. A **cache** stores the result of expensive work in a place that is faster to read.

The number to know is the **hit ratio**: the share of reads answered by the cache. The load on the database is the rest.

```text
10,000 reads/s, hit ratio 90%  →  1,000 reads/s reach the database
10,000 reads/s, hit ratio 99%  →    100 reads/s
```

From 90% to 99% sounds like a small step, and it divides the database load by ten. It also works in the other direction: if the cache restarts empty, the database suddenly gets 100% of the reads. Can it survive that? If not, the cache is no longer an optimisation but a critical part of the system.

The price is that there are now two copies, and one may be old. For every cached value, ask: *how old may it be, and who notices?* A product description may be five minutes old. An account balance on which you decide may not be cached at all.

### 6.2 Where to cache

| Layer | Example | Invalidation difficulty |
|---|---|---|
| App-local memory | `functools.lru_cache` | No network, very fast. Each process has its own copy, so instances disagree, and `lru_cache` has no expiry time |
| **Distributed cache** | Redis / Memcached | The hard one: you must delete or update the entry at every write |
| **Materialized view** | `REFRESH MATERIALIZED VIEW CONCURRENTLY` | Scheduled staleness |
| DB buffer cache | `shared_buffers` | Automatic |

`shared_buffers` is the memory in which PostgreSQL keeps recently used 8 KB pages. It is always correct, because the database manages it. Before you add Redis, check whether the working set fits there and in the operating system's file cache. More RAM is sometimes the simplest cache.

### 6.3 Cache-aside, and its race

*Cache-aside* is the default pattern: read the cache; on a miss, read the database and store the result.

```python
import json
import random
from typing import Any

import psycopg
import redis

TTL_SECONDS = 300


def get_product(r: redis.Redis, conn: psycopg.Connection, product_id: int) -> dict[str, Any] | None:
    key = f"product:{product_id}"
    cached = r.get(key)
    if cached is not None:
        return json.loads(cached)                          # hit

    row = conn.execute(                                    # miss: ask the database
        "SELECT id, name FROM products WHERE id = %s", (product_id,)
    ).fetchone()
    product = {"id": row[0], "name": row[1]} if row else None
    ttl = TTL_SECONDS + random.randint(0, 60)              # spread the expiry times
    r.set(key, json.dumps(product), ex=ttl)                # also stores "null" for unknown ids
    return product


def rename_product(r: redis.Redis, conn: psycopg.Connection, product_id: int, name: str) -> None:
    with conn.transaction():
        conn.execute("UPDATE products SET name = %s WHERE id = %s", (name, product_id))
    r.delete(f"product:{product_id}")                      # after the commit, never before
```

**TTL** (time to live) is the number of seconds after which the cache forgets the entry. `conn` is in autocommit mode, so that `conn.transaction()` really commits at the end of the `with` block.

Why delete the entry *after* the commit? If you delete it before, another request can read the old row from the database in between and put it back into the cache. A small race remains even in the right order: a reader fetches the old row, the writer commits and deletes, and then the reader stores the old value. The TTL limits the damage to five minutes. That is why every entry needs a TTL, even with explicit deletion. If you read misses from a *replica*, the race becomes much more likely, because of the replication lag.

**Patterns and failure modes, briefly** (the full treatment, with the fixes measured, is `tooling/11_scalability.md` §4): *write-through* writes cache and database together, so writes are slower and the cache is fresh; *write-behind* writes only the cache and the database later, so writes are fast and can be lost. The three ways caches hurt a database:

- a **stampede**: a hot key expires and thousands of requests hit the DB at once. Fix: let one request rebuild the value while the others wait or get the old one.
- **penetration**: lookups for keys that don't exist always miss. Fix: store the negative result too, as the code above does.
- an **avalanche**: many keys expire at the same moment. Fix: a random part in the TTL, as above.

### 6.4 The cache inside the database

For a relational database the first cache to reach for is often **inside** it. A **materialized view** is a query whose result is stored like a table:

```sql
-- Materialized view: precomputed, refreshable, indexable
CREATE MATERIALIZED VIEW daily_revenue AS
  SELECT date_trunc('day', created_at) AS day, sum(total) AS revenue
  FROM orders GROUP BY 1;
CREATE UNIQUE INDEX ON daily_revenue (day);   -- required for CONCURRENTLY
REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue;  -- doesn't block readers
```

A normal view stores only the text of the query and runs it each time. The materialized view stores the rows, so reading it is as fast as reading a small table, and it shows the state of the last `REFRESH`. A plain `REFRESH` blocks all readers while it works. `CONCURRENTLY` computes the new result next to the old one and applies only the differences. It needs the unique index to match old and new rows, and it is slower.

A refresh always recomputes *everything*. If the query takes ten minutes, you can't refresh every minute. Then use a **summary table** that you update yourself. Past days never change, so only today is recomputed:

```sql
CREATE TABLE revenue_by_day (day date PRIMARY KEY, revenue numeric NOT NULL);

INSERT INTO revenue_by_day (day, revenue)
SELECT created_at::date, sum(total)
FROM orders
WHERE created_at >= current_date              -- only today, found with the index on created_at
GROUP BY 1
ON CONFLICT (day) DO UPDATE SET revenue = excluded.revenue;
```

`ON CONFLICT … DO UPDATE` (an *upsert*) inserts the row or, if the day exists, updates it. `excluded` is the row that you tried to insert. The statement can run as often as you like, because it always writes the full value for the day.

### 6.5 The section in one minute

A cache trades freshness for speed. Decide per value how old it may be. Use cache-aside with a TTL that has a random part, delete after the commit, and store negative results. Know the load that hits the database when the cache is empty. For reports, a materialized view or a summary table is often enough, without a new system.

---

## 7. Postgres-specific operational knowledge

### 7.1 Vacuum and bloat — the thing that actually pages you at 3am

MVCC means an `UPDATE` writes a **new row version** and marks the old one dead. (**MVCC**, multi-version concurrency control, keeps old versions so that readers don't have to wait for writers; see `foundations/04_database_internals.md` §5.) Dead tuples accumulate as **bloat** until `VACUUM` reclaims them. A *tuple* is one stored version of a row.

A small example. The table `sessions` has 1 million rows of 200 bytes, so 200 MB. Every row is updated once per minute to refresh `last_seen`:

```text
after 1 minute without vacuum     1 M live + 1 M dead rows   = 400 MB
after 10 minutes                  1 M live + 10 M dead rows  = 2.2 GB
```

The application still sees one million rows. But a sequential scan now reads 2.2 GB, and memory is full of pages with dead rows.

**What `VACUUM` does.** It reads the pages that contain dead rows, checks that no running transaction can still see them, removes their index entries, and marks the space as free. New rows then use this space. The file normally doesn't get smaller; it stops growing. In a healthy system, table size stays constant at "live rows plus some free space".

**Autovacuum** is the background process that starts vacuums automatically. A table is vacuumed when its number of dead rows passes this limit:

```text
limit = autovacuum_vacuum_threshold + autovacuum_vacuum_scale_factor × rows in the table
      = 50                          + 0.2                            × rows     (defaults)

      10,000 rows  →      2,050 dead rows
 100,000,000 rows  → 20,000,050 dead rows   ← late, and then a very long vacuum
```

(Since PostgreSQL 18, `autovacuum_vacuum_max_threshold` also limits it to 100 million.) So for large, busy tables, lower the factor on that table:

```sql
ALTER TABLE payments SET (autovacuum_vacuum_scale_factor = 0.01);   -- at 1% instead of 20%
```

This makes vacuum run *more often* with less work each time. The common reaction, to switch autovacuum off because it uses I/O, makes things worse.

**Why vacuum sometimes can't clean up.** A dead row must stay as long as some transaction might still need it. The oldest point that anybody needs is called the **xmin horizon**. Four things hold it back:

| What | How to find it |
|---|---|
| A transaction that has been open for hours, often `idle in transaction`: the code ran `BEGIN` and then waits for something | `pg_stat_activity`, columns `xact_start`, `backend_xid` and `backend_xmin` |
| A forgotten replication slot | `pg_replication_slots`, columns `active` and `xmin` / `catalog_xmin` |
| A prepared transaction (`PREPARE TRANSACTION`, used for two-phase commit) that nobody finished | `pg_prepared_xacts` |
| A long query on a replica with `hot_standby_feedback = on` | `pg_stat_replication`, column `backend_xmin` |

One such transaction blocks the cleanup of *all* tables in the database, whichever table it read. (The exception: an idle Read Committed transaction that has only *read* holds nothing back, because its last snapshot is gone. It has no `backend_xid` and no `backend_xmin`. It still holds table locks, so it can block a migration, §7.3. The full table is in `week1_databases/01_acid_and_isolation.md` §5.1.) Protect yourself with `ALTER ROLE app SET idle_in_transaction_session_timeout = '60s';`, which closes such sessions automatically.

**Transaction ID wraparound:** XIDs are 32-bit. An **XID** is the number that each writing transaction gets, and each row version stores the XID that created it. PostgreSQL compares these numbers in a circle: about 2.1 billion are "in the past" and 2.1 billion "in the future". If a row became older than that, it would suddenly seem to come from the future, and it would disappear.

To prevent this, vacuum **freezes** old rows: it marks them as "older than everybody", and their XID no longer matters. When the age of a table passes `autovacuum_freeze_max_age` (200 million), an autovacuum for this purpose starts, even if autovacuum is switched off. If autovacuum can't freeze old tuples, Postgres will eventually **refuse all writes** to protect against wraparound. It warns first (when 100 million XIDs are left in version 19, 40 million in earlier versions) and stops when 3 million are left:

```text
ERROR:  database is not accepting commands that assign new transaction IDs to avoid wraparound data loss in database "app"
HINT:  Execute a database-wide VACUUM in that database.
```

Reads still work. Causes: a long-running open transaction, an abandoned replication slot, or a stuck prepared transaction — all of which hold back the oldest XID. How fast can it happen? At 2,000 writing transactions per second, 2.1 billion are used in about 12 days. The cure is always the same: remove the cause, then run a normal `VACUUM` (not `VACUUM FULL`).

The three health queries:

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

How to read them:

- **First query.** Up to about 20% dead rows is normal with default settings. 60% dead and an old `last_autovacuum` means that vacuum isn't reaching the table. 60% dead and a *recent* `last_autovacuum` means that vacuum runs and may not remove anything: look for the four causes above.
- **Second query.** `age` is the number of transactions since the oldest unfrozen row. Values around 200 million are normal, because that is when the freezing starts. Alert at 500 million.
- **Third query.** `active = f` with many gigabytes `retained` is a consumer that is gone. Drop the slot, or the disk fills up.

And to find the open transactions:

```sql
SELECT pid, state, now() - xact_start AS open_for, backend_xid, backend_xmin,
       left(query, 60) AS last_query
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
ORDER BY xact_start
LIMIT 5;
```

`backend_xid` is filled when the transaction has written something, `backend_xmin` when it holds a snapshot. A row with either one holds back vacuum. `SELECT pg_terminate_backend(pid);` closes such a connection; its transaction is rolled back.

**`VACUUM` reclaims space for reuse; `VACUUM FULL` returns it to the OS but takes an `ACCESS EXCLUSIVE` lock** — that's an outage, because nobody can even read the table while it is copied. For online table rewrites there are two tools. `pg_repack` is an extension that builds a compact copy, follows the changes with triggers, and swaps the files at the end. PostgreSQL 19 has the same idea built in: `REPACK (CONCURRENTLY) sessions;`. Both hold an exclusive lock only for the final swap, and both need free disk space for a complete second copy of the table and its indexes. Repair the cause first, otherwise the bloat comes back.

### 7.2 Production symptoms and the internals behind them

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

Terms from the table: a *buffer* is one 8 KB page in PostgreSQL's memory. *Selectivity* is the share of rows that a condition keeps; an index helps when the share is small. *Cardinality* is the number of rows that the planner expects from a step. A *checkpoint* is the moment when PostgreSQL writes all changed pages from memory to the data files, which can keep the disk busy.

A symptom rarely proves one cause by itself. The point of understanding internals is to generate a disciplined list of hypotheses and then measure.

**Example: "disk usage grows by 40 GB per day, traffic is unchanged".** Hypotheses: bloat, WAL that is kept, or real data. Compare `pg_size_pretty(pg_database_size(current_database()))` today and tomorrow. If the database itself doesn't grow, it's not the tables, so check the WAL: `SELECT pg_size_pretty(sum(size)) FROM pg_ls_waldir();`. If it shows 300 GB, run the slot query from §7.1. The result is a slot of a test system that was deleted last week. Drop it, and after the next checkpoint the space is free again.

### 7.3 Locks: why a fast `ALTER` can stop the site

Every statement takes a **table lock** that says what others may do at the same time. For daily work, five levels are enough:

| Lock | Taken by | Blocks reads? | Blocks writes? |
|---|---|---|---|
| `ACCESS SHARE` | `SELECT` | no | no |
| `ROW EXCLUSIVE` | `INSERT`, `UPDATE`, `DELETE` | no | no (rows have their own locks) |
| `SHARE UPDATE EXCLUSIVE` | `VACUUM`, `CREATE INDEX CONCURRENTLY`, `VALIDATE CONSTRAINT` | no | no (only other maintenance) |
| `SHARE` / `SHARE ROW EXCLUSIVE` | `CREATE INDEX` / `ADD FOREIGN KEY`, `CREATE TRIGGER` | no | **yes** |
| `ACCESS EXCLUSIVE` | most `ALTER TABLE`, `DROP TABLE`, `TRUNCATE`, `VACUUM FULL` | **yes** | **yes** |

A lock is held until the *transaction* ends, not until the statement ends.

`ALTER TABLE orders ADD COLUMN note text` needs `ACCESS EXCLUSIVE` for about a millisecond. That sounds harmless. But it must first *get* the lock, and lock requests form a **queue**:

```text
10:00:00  report:     SELECT … FROM orders         takes ACCESS SHARE, runs for 5 minutes
10:01:00  migration:  ALTER TABLE orders …         needs ACCESS EXCLUSIVE → waits for the report
10:01:01  website:    SELECT … FROM orders         ACCESS SHARE → waits BEHIND the ALTER
10:01:02  website:    INSERT INTO orders …         waits too
   …      all connections of the pool are waiting → the site is down
10:05:00  report ends → ALTER runs for 1 ms → everybody continues
```

The website doesn't conflict with the report. It waits because the `ALTER` is in front of it.

**Always set `lock_timeout` before DDL** — otherwise a blocked `ALTER` queues behind a long query and *everything behind it queues too*, turning a fast migration into a total outage:

```sql
SET lock_timeout = '3s';
ALTER TABLE orders ADD COLUMN note text;
```

If the lock isn't available within three seconds, the statement fails with `canceling statement due to lock timeout` (SQLSTATE 55P03), and the queue behind it moves on. The site has a hiccup of three seconds at most. Then try again a little later. `lock_timeout` limits only the *waiting*; `statement_timeout` limits the whole run time.

### 7.4 Zero-downtime migrations (real senior signal)

A migration on a live table can fail in three ways: it holds a strong lock for a long time, it waits in the lock queue, or it breaks application code that is still running with the old schema. The table covers the first:

| Operation | Lock | Safe? |
|---|---|---|
| `ADD COLUMN` nullable, no default | `ACCESS EXCLUSIVE`, brief | ✅ |
| `ADD COLUMN ... DEFAULT x` | `ACCESS EXCLUSIVE`, brief (PG 11+ — no table rewrite for a non-volatile default; `DEFAULT gen_random_uuid()` still rewrites) | ✅ on PG 11+, ❌ before |
| `ADD COLUMN ... NOT NULL` without default | — | ❌ fails outright on a non-empty table (existing rows would be NULL). Use the recipe below |
| `SET NOT NULL` | `ACCESS EXCLUSIVE` during a full scan | ❌ — unless a validated `CHECK (col IS NOT NULL)` exists (PG 12+ then skips the scan) |
| `DROP COLUMN` | `ACCESS EXCLUSIVE`, brief: the data stays in the file, only hidden | ✅ for the database; first remove it from the code |
| `RENAME COLUMN` / `RENAME TO` | `ACCESS EXCLUSIVE`, brief | ❌ old code breaks at once. Use expand–contract |
| `ALTER COLUMN TYPE` | `ACCESS EXCLUSIVE` during a full rewrite of table and indexes | ❌ mostly. Exceptions without a rewrite: `varchar(50)` → `varchar(100)` or `text` |
| `CREATE INDEX` | `SHARE`: blocks writes until the index is built | ❌ — use `CONCURRENTLY` |
| `CREATE INDEX CONCURRENTLY` | `SHARE UPDATE EXCLUSIVE` | ✅ slower; not inside a transaction |
| `ADD UNIQUE` / `ADD PRIMARY KEY` | `ACCESS EXCLUSIVE` while it builds the index | ❌ — build a unique index `CONCURRENTLY`, then `ADD CONSTRAINT … UNIQUE USING INDEX …` |
| `ADD FOREIGN KEY` | `SHARE ROW EXCLUSIVE` on **both** tables during a full check | ❌ — use `NOT VALID` |
| `ADD CONSTRAINT ... NOT VALID` then `VALIDATE` | Brief, then non-blocking | ✅ **the pattern to know** |

A table **rewrite** means that PostgreSQL copies every row into a new file. On 500 GB that takes hours, and with `ACCESS EXCLUSIVE` it is an outage of hours.

**The `NOT VALID` pattern** splits a constraint into a fast step and a slow one:

```sql
-- Two-step FK addition, no long lock
ALTER TABLE orders ADD CONSTRAINT fk_cust
  FOREIGN KEY (customer_id) REFERENCES customers(id) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT fk_cust;   -- takes only SHARE UPDATE EXCLUSIVE
```

The first statement checks new and changed rows from now on and doesn't look at old ones, so it is instant. The second reads all old rows, while reads and writes continue. If an old row violates the rule, `VALIDATE` fails, nothing breaks, and you repair the row and try again. Run them as two transactions. In one transaction, the strong lock of the first would be held during the scan of the second.

**`CREATE INDEX CONCURRENTLY`** reads the table twice and waits for older transactions in between. If it fails (a duplicate in a unique index, a cancelled session), it leaves an *invalid* index behind that costs write time and is never used. Find and remove it:

```sql
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
DROP INDEX CONCURRENTLY orders_note_idx;       -- the name found above; then create it again
```

### 7.5 Recipe: a new `NOT NULL` foreign key on a large table

Every order shall get a mandatory `warehouse_id`. The table has 200 million rows. Eight steps, each safe on its own:

```sql
-- 1. Add the column, nullable. Brief lock.
SET lock_timeout = '3s';
ALTER TABLE orders ADD COLUMN warehouse_id bigint;

-- 2. Deploy code that writes warehouse_id for every new order.

-- 3. Foreign key for new rows
ALTER TABLE orders ADD CONSTRAINT orders_warehouse_fk
  FOREIGN KEY (warehouse_id) REFERENCES warehouses (id) NOT VALID;

-- 4. Backfill the old rows in batches (script below)

-- 5. "Not null" as a check, first for new rows
ALTER TABLE orders ADD CONSTRAINT orders_warehouse_nn
  CHECK (warehouse_id IS NOT NULL) NOT VALID;

-- 6. Check the old rows. Long, but doesn't block.
ALTER TABLE orders VALIDATE CONSTRAINT orders_warehouse_fk;
ALTER TABLE orders VALIDATE CONSTRAINT orders_warehouse_nn;

-- 7. Make it official. No scan, because the validated CHECK proves it.
ALTER TABLE orders ALTER COLUMN warehouse_id SET NOT NULL;
ALTER TABLE orders DROP CONSTRAINT orders_warehouse_nn;

-- 8. Index the foreign key. Without the timeout: if it fires here, an invalid index is left behind.
RESET lock_timeout;
CREATE INDEX CONCURRENTLY orders_warehouse_idx ON orders (warehouse_id);
```

Since PostgreSQL 18 you can write steps 5 and 7 more directly: `ADD CONSTRAINT orders_warehouse_nn NOT NULL warehouse_id NOT VALID`, then `VALIDATE CONSTRAINT`.

**The backfill.** `UPDATE orders SET warehouse_id = 1 WHERE warehouse_id IS NULL` in one statement would lock 200 million rows until the end, create 200 million dead rows at once, and push the replicas far behind. So go through the primary key in small steps:

```python
import time

import psycopg

BATCH = 5_000


def backfill(dsn: str) -> None:
    with psycopg.connect(dsn, autocommit=True) as conn:            # every UPDATE commits by itself
        row = conn.execute("SELECT coalesce(max(id), 0) FROM orders").fetchone()
        max_id: int = row[0] if row else 0
        low = 0                                                    # to resume, start at the last printed id
        while low < max_id:
            cur = conn.execute(
                """
                UPDATE orders SET warehouse_id = 1
                WHERE id > %s AND id <= %s AND warehouse_id IS NULL
                """,
                (low, low + BATCH),
            )
            low += BATCH
            print(f"up to id {low}: {cur.rowcount} rows")
            time.sleep(0.1)                                        # leave room for normal traffic
```

- **Ranges of the primary key** make each batch an index scan of the same cost. `LIMIT 5000` with only `WHERE warehouse_id IS NULL` would search through more and more finished rows each time.
- `AND warehouse_id IS NULL` makes the script safe to repeat, and it doesn't overwrite what the application has already written.
- The arithmetic: 200 million / 5,000 = 40,000 batches. At 0.1 s of work plus 0.1 s of pause, that is 8,000 s, or about 2.2 hours. Nobody notices, and you can stop at any time.
- Watch the replication lag and the dead rows while it runs. If the lag grows, increase the pause.

### 7.6 Expand–contract: changing a column that code is using

During a deployment, old and new application versions run at the same time. So every schema must work with *both*. A rename can't: one of the two versions always asks for a column that doesn't exist.

Expand–contract (parallel change) for column renames: add new → dual-write → backfill → switch reads → stop writing old → drop old. As an example, `orders.total numeric` becomes `orders.total_minor bigint` (money in cents):

| Step | Database | Application | Can you go back? |
|---|---|---|---|
| 1. Expand | `ADD COLUMN total_minor bigint` | reads and writes `total` | yes |
| 2. Dual-write | — | writes **both**, reads `total` | yes |
| 3. Backfill | fill `total_minor` for old rows in batches | the same | yes |
| 4. Verify | `SELECT count(*) … WHERE total_minor IS DISTINCT FROM round(total * 100)` must be 0 | the same | yes |
| 5. Switch reads | — | writes both, reads `total_minor` | yes, `total` is still correct |
| 6. Stop writing old | drop `NOT NULL` on `total` first | uses only `total_minor` | only with a new backfill |
| 7. Contract | `DROP COLUMN total` | the same | no |

The order of steps 2 and 3 matters. If you backfill first, rows written between the backfill and the deployment have no new value. If several programs write to the table, do the dual-write with a `BEFORE INSERT OR UPDATE` trigger instead (`week1_databases/05_schema_triggers_sp.md` §4).

It takes several deployments, and that is the point: at each step, the running version and the previous one both work.

**In your framework.** Migration tools run each migration in a transaction by default, and `CONCURRENTLY` can't run in one.

- **Django:** set `atomic = False` in the migration class and use `AddIndexConcurrently`, `AddConstraintNotValid` and `ValidateConstraint` from `django.contrib.postgres.operations`. `RenameField` and `AlterField` generate the unsafe statements; look at them with `python manage.py sqlmigrate app 0042` before you deploy.
- **Alembic** (SQLAlchemy): `with op.get_context().autocommit_block():` around `op.create_index(…, postgresql_concurrently=True)`.

### 7.7 The section in one minute

Updates leave dead rows, vacuum makes their space reusable, and one old transaction or slot blocks vacuum everywhere. Watch dead rows, XID age, slots and the oldest open transaction. For migrations: know the lock, set a `lock_timeout`, use `CONCURRENTLY` and `NOT VALID` + `VALIDATE`, backfill in batches by primary key, and change columns with expand–contract so that two versions of the code always work.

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

**Likely follow-up questions, with short answers:**

| Question | Answer |
|---|---|
| "How do you know whether it's CPU, I/O or locks?" | "Host metrics for CPU and disk. Inside Postgres, I count the active sessions in `pg_stat_activity` by `wait_event_type`: `IO` means disk, `Lock` means that sessions wait for each other, and an empty value means they are using the CPU." |
| "Will 3× traffic fit on one machine?" | "I'd estimate: queries per second at peak × CPU time per query = busy cores. If three times that number fits on a machine we can buy, we don't shard." |
| "Why not put everything in Redis?" | "It moves the problem to invalidation. And if the cache restarts empty, the database gets the full load. I cache values for which I can say how old they may be." |
| "How do you add the index in production?" | "`CREATE INDEX CONCURRENTLY`, outside a transaction and without a short `lock_timeout`: it doesn't block traffic while it waits, and a timeout would leave an invalid index. Afterwards I check that the index is valid and that the plan uses it." |

The count from the first answer, as SQL:

```sql
SELECT wait_event_type, count(*)
FROM pg_stat_activity
WHERE state = 'active'
GROUP BY 1
ORDER BY 2 DESC;
```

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
13. A migration that takes 1 ms in staging took the site down for four minutes. What happened, and which setting prevents it?
14. A service handles 300 transactions per second and each holds a connection for 30 ms. How many connections are in use on average?
15. Writes are at 80% of what the primary can do. Do two read replicas help? Why?
16. Vacuum runs every few minutes, but `n_dead_tup` keeps growing. What do you look for?
17. Why do you delete a cache entry after the commit and not before it?
18. Rename a column without downtime: give the steps.

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Queries and indexes, connection pooling, bigger machine, caching, read replicas, partitioning, sharding, and a separate store for analytics. The first rungs cost hours, are easy to undo and often give the largest gain. The last ones change the architecture for good. Leave the order only when a measurement gives a reason.

**2.** Each connection is an operating-system process with several megabytes of memory, and it is slow to open. Beyond a few active connections per core, more connections add context switches and contention instead of throughput.

**3.** Everything stored per session: `SET`, `LISTEN`, session advisory locks, `WITH HOLD` cursors, temporary tables that outlive the transaction, SQL-level `PREPARE`. Protocol-level prepared statements work since version 1.21 if `max_prepared_statements` is above zero. Use `SET LOCAL` and `pg_advisory_xact_lock`, and a direct connection for `LISTEN`.

**4.** Physical copies the whole server as bytes, needs the same major version, and the copy is read-only: use it for failover and read scaling. Logical sends row changes of chosen tables, works across versions, and the target is writable: use it for upgrades with little downtime or to feed other systems. Logical replication does not transfer schema changes.

**5.** The write went to the primary and the next read to a replica that hasn't replayed it yet: a read-your-writes violation. Fixes: read data that the user is editing from the primary (or return it in the write response); pin the user to the primary for some seconds after a write; carry the LSN of the write and use only a replica that has passed it. Sticky routing alone doesn't fix this. It only prevents going back in time.

**6.** Old data is removed with `DROP TABLE` in milliseconds, without dead rows and with little WAL. Maintenance works in smaller units: vacuum and index builds per partition. The indexes of the current partition are small enough to stay in memory.

**7.** It must contain all columns of the partition key, because each partition has its own index and can only check its own rows. So you can't have global uniqueness on `id` alone.

**8.** Joins across shards, ACID transactions across shards, global unique constraints and sequences, simple aggregates, and simple schema migrations. Any three.

**9.** When N changes, almost every key gets a new server: from 4 to 5 servers, 80% of the keys move. Consistent hashing moves about 1/N. A fixed number of logical shards with a lookup table moves whole buckets.

**10.** Transaction ids have 32 bits and are compared in a circle, so a row must be frozen before it is about two billion transactions old. If vacuum can't freeze, PostgreSQL refuses writes shortly before the limit. Causes: long open transactions, abandoned replication slots, forgotten prepared transactions, or autovacuum that never finishes on a huge table.

**11.** Add the column as nullable. Deploy code that fills it for new rows. Add the foreign key as `NOT VALID`. Backfill in batches by primary key. Add `CHECK (col IS NOT NULL) NOT VALID`. Validate both constraints. Then `SET NOT NULL`, which skips the scan because of the validated check. Create the index with `CONCURRENTLY`, and use a `lock_timeout` for every step with a strong lock.

**12.** 8 × 20 = 160 connections fit. 12 × 20 = 240 don't, because the limit is 200 (197 for normal users). New connections fail with `too many clients already`, and also those of migrations and monitoring. The scale-out makes the outage worse. Use smaller pools and PgBouncer in front.

**13.** The `ALTER TABLE` needed an `ACCESS EXCLUSIVE` lock and waited for a long query. All later queries on the table queued behind it, although they didn't conflict with the long query. `SET lock_timeout = '3s'` makes the migration give up quickly, and you retry it.

**14.** Little's law: 300 × 0.030 = 9 connections on average. A pool of 15 to 20 for the whole service leaves room for peaks.

**15.** Hardly. Each replica must replay the same writes, so it is also close to its limit and has little capacity left for reads. If reads take the remaining 20%, moving them away gives a short relief. The real cures are fewer or cheaper writes (batching, unused indexes), a bigger machine, and in the end sharding.

**16.** Something holds back the xmin horizon: an old transaction (`pg_stat_activity.xact_start`, often `idle in transaction`), an inactive replication slot, a prepared transaction, or a long query on a replica with `hot_standby_feedback`. An idle Read Committed transaction that has only read is not a cause. Vacuum runs, but it may not remove the rows.

**17.** If you delete before the commit, another request can miss, read the old row, which is still the committed one, and store it in the cache again. After your commit the cache would keep the old value until the TTL ends.

**18.** Add the new column. Deploy code that writes both. Backfill old rows in batches. Verify that both agree. Deploy code that reads the new one. Stop writing the old one. Drop it. At every step, the running version and the previous one both work with the schema.

</details>

---

## 10. Labs

You need Docker and up to three terminal windows. Labs 1 to 3 use the container `pg-day5` from yesterday and a fresh database:

```bash
docker run --name pg-day5 -e POSTGRES_PASSWORD=lab -d postgres:18   # only if you don't have it yet
docker start pg-day5                                                # if it exists but is stopped
docker exec -it pg-day5 createdb -U postgres day6
docker exec -it pg-day5 psql -U postgres -d day6                    # in each terminal
```

`docker run` starts the server in the background. `docker exec -it` opens the client `psql` inside the container. If `docker run` complains that the name is in use, the container already exists, so use `docker start`.

The sizes and times below are what to expect in order of magnitude. Yours will differ; the *relations* between the numbers are the point.

### Lab 1 — make bloat, and make vacuum helpless

**Goal:** see that `UPDATE` grows the file, that `VACUUM` makes space reusable, and that one open transaction prevents it.

1. In terminal A:

```sql
CREATE TABLE counters (id int PRIMARY KEY, v int NOT NULL) WITH (autovacuum_enabled = off);
INSERT INTO counters SELECT g, 0 FROM generate_series(1, 1000000) g;
SELECT pg_size_pretty(pg_relation_size('counters'));     -- about 35 MB
UPDATE counters SET v = v + 1;
SELECT pg_size_pretty(pg_relation_size('counters'));     -- about 69 MB: one dead version per row
VACUUM counters;
SELECT pg_size_pretty(pg_relation_size('counters'));     -- still about 69 MB
UPDATE counters SET v = v + 1;
SELECT pg_size_pretty(pg_relation_size('counters'));     -- still about 69 MB: the free space was reused
```

`pg_relation_size` is the size of the table file without indexes. Autovacuum is switched off for this table only, so that it doesn't disturb the experiment.

2. In terminal B, open a transaction and leave it open:

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM counters;                            -- takes a snapshot and keeps it
```

3. In terminal A:

```sql
VACUUM counters;                                          -- cleans what was dead before B started
UPDATE counters SET v = v + 1;
VACUUM (VERBOSE) counters;
UPDATE counters SET v = v + 1;
SELECT pg_size_pretty(pg_relation_size('counters'));
```

The `VACUUM` may pause for about five seconds: it would like to shorten the file, and terminal B's lock doesn't let it.

**Expected:** the output of `VACUUM (VERBOSE)` contains a line such as `1000000 are dead but not yet removable`, and the table grows to about 104 MB.

4. Find the culprit with the query for open transactions in §7.1, then run `COMMIT;` in terminal B, and `VACUUM (VERBOSE) counters;` in A. Now the dead rows are removed. `VACUUM FULL counters;` finally brings the file back to about 35 MB.

**Conclude:** "vacuum is running" and "vacuum is cleaning" are different statements.

### Lab 2 — the lock queue

**Goal:** see a harmless `ALTER` block harmless reads.

| Step | Terminal A | Terminal B | Terminal C |
|---|---|---|---|
| 1 | `BEGIN; SELECT count(*) FROM counters;` | | |
| 2 | | `ALTER TABLE counters ADD COLUMN note text;` → waits | |
| 3 | | | `SELECT * FROM counters WHERE id = 1;` → **also waits** |
| 4 | `COMMIT;` | finishes | finishes |

Before step 4, open one more session and look at the queue:

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by, left(query, 50) AS query
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

**Expected:** B is blocked by A, and C is blocked by B. Now repeat with protection. Open the transaction in A again (step 1). In B, run `SET lock_timeout = '3s';` and then `ALTER TABLE counters ADD COLUMN note2 text;`. Send C's `SELECT` within the three seconds. B gets `ERROR:  canceling statement due to lock timeout`, and at that moment C continues, although A is still open.

**Conclude:** the `ALTER` was never slow. Waiting for the lock was the outage.

### Lab 3 — `DELETE` against `DROP PARTITION`

**Goal:** measure what retention costs in both designs.

```sql
\timing on
CREATE TABLE ev_plain (id bigint, created_at timestamptz NOT NULL, payload text);
CREATE TABLE ev_part (LIKE ev_plain) PARTITION BY RANGE (created_at);
CREATE TABLE ev_part_07 PARTITION OF ev_part FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE ev_part_08 PARTITION OF ev_part FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');

INSERT INTO ev_plain
SELECT g, timestamptz '2026-07-01' + (g % 62) * interval '1 day', repeat('x', 100)
FROM generate_series(1, 2000000) g;
INSERT INTO ev_part SELECT * FROM ev_plain;
CREATE INDEX ON ev_plain (created_at);
CREATE INDEX ON ev_part (created_at);
VACUUM ANALYZE ev_plain;
VACUUM ANALYZE ev_part;

EXPLAIN SELECT count(*) FROM ev_part WHERE created_at >= '2026-08-10' AND created_at < '2026-08-12';
```

The plan must mention only `ev_part_08`. July and August have 31 days each, so each month has half of the rows. Now remove July in both tables and measure the WAL:

```sql
SELECT pg_current_wal_lsn() AS before \gset
DELETE FROM ev_plain WHERE created_at < '2026-08-01';
SELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), :'before')) AS wal,
       pg_size_pretty(pg_total_relation_size('ev_plain')) AS size_after;

SELECT pg_current_wal_lsn() AS before \gset
DROP TABLE ev_part_07;
SELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), :'before')) AS wal;
```

`\gset` stores the columns of the result in `psql` variables, and `:'before'` inserts the variable as a quoted value.

**Expected:** the `DELETE` takes on the order of a second or more, writes tens to hundreds of megabytes of WAL, and `size_after` hasn't shrunk. The `DROP TABLE` takes milliseconds and writes a tiny fraction of the WAL. All that WAL would also travel to every replica.

### Lab 4 — PgBouncer in transaction mode

**Goal:** hit the connection limit, fix it with a pooler, and then see a session setting leak to another client. This lab uses the practice stack, which needs port 5432. If the container `pg-lab` from Day 1 still runs on that port, stop it first with `docker stop pg-lab`.

```bash
cd practice                       # the folder of this repository; stay in it
alias dc='docker compose -f harness/docker-compose.yml --profile pool --profile replica'
dc up -d postgres pgbouncer
```

`docker compose` starts the services described in a file. A *profile* is a group of optional services. The alias saves typing; define it in every new terminal.

1. `pgbench` is PostgreSQL's load generator and is part of the image. `-c 250` opens 250 clients, `-T 5` runs for five seconds, and `-n` skips the preparation of its standard tables. The server allows 200 connections:

```bash
dc exec postgres sh -c 'echo "SELECT 1;" > /tmp/q.sql'
dc exec -e PGPASSWORD=lab postgres pgbench -n -c 250 -j 4 -T 5 -f /tmp/q.sql -U lab lab
dc exec -e PGPASSWORD=lab postgres pgbench -n -c 250 -j 4 -T 5 -f /tmp/q.sql -h pgbouncer -p 6432 -U lab lab
```

**Expected:** the first run stops with `FATAL:  sorry, too many clients already`. The second one works, and PostgreSQL sees at most 10 connections (`DEFAULT_POOL_SIZE` in the compose file).

2. Restart the pooler, so that it begins with no server connections: `dc restart pgbouncer`. Then open two terminals with `dc exec postgres psql postgresql://lab:lab@pgbouncer:6432/lab`:

| Step | Terminal A | Terminal B |
|---|---|---|
| 1 | `SET work_mem = '99MB';` | |
| 2 | | `SHOW work_mem;` → **99MB**, which B never asked for |
| 3 | | `BEGIN;` then `SELECT 1;` (B now holds the only server connection) |
| 4 | `SHOW work_mem;` → **4MB**: A's own setting is gone | |
| 5 | | `COMMIT;` |

3. The correct way, in one terminal: `BEGIN; SET LOCAL work_mem = '50MB'; SHOW work_mem; COMMIT; SHOW work_mem;`. The value is 50MB inside the transaction, and the server's earlier value afterwards.

**Conclude:** the danger isn't an error message. It is a setting that silently belongs to somebody else. Imagine it with `SET search_path` or with a tenant id.

**If it doesn't work:** `dc logs pgbouncer` shows login problems. Give the pooler a few seconds after a restart.

### Lab 5 — replication lag you can hold in your hand

**Goal:** produce a stale read, and detect it with an LSN.

```bash
dc up -d postgres postgres-replica               # primary on 5432, replica on 5433
dc exec postgres psql -U lab                     # terminal A: primary
dc exec postgres-replica psql -U lab             # terminal B: replica
```

On its first start, the replica copies the whole primary, so wait a few seconds before you connect to it. `dc logs postgres-replica` shows the progress. (A detail to remember for your own setups: a hot standby refuses to start if its `max_connections` is lower than the primary's. The script `practice/harness/config/pg-replica.sh` sets the same 200 for this reason.)

1. On the primary: `CREATE TABLE profile (id int PRIMARY KEY, name text); INSERT INTO profile VALUES (1, 'old');`. On the replica, `SELECT * FROM profile;` shows the row.
2. On the replica: `SELECT pg_wal_replay_pause();`. It still receives WAL and no longer applies it, which simulates a large lag.
3. On the primary: `UPDATE profile SET name = 'new' WHERE id = 1;` then `SELECT pg_current_wal_insert_lsn();`. Note the value, for example `0/5032A10`.
4. On the replica:

```sql
SELECT name FROM profile WHERE id = 1;                       -- old: the stale read
SELECT pg_last_wal_replay_lsn() >= '0/5032A10' AS has_my_write;    -- your value; gives f
SELECT pg_wal_replay_resume();
SELECT pg_last_wal_replay_lsn() >= '0/5032A10' AS has_my_write;    -- t (repeat after a second if needed)
SELECT name FROM profile WHERE id = 1;                       -- new
```

**Conclude:** the replica can't know that it is stale for *you*. Only the LSN of your write turns "probably fresh" into a fact. The router of §3.5 makes the same comparison.

Clean up with `dc down`. The option `-v` would also delete the data of the practice stack, so leave it out.

**Tomorrow: NoSQL vs relational, ORM trade-offs, then the Week 1 exam.**
