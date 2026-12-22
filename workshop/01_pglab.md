# Workshop Project 1 — pglab: A PostgreSQL Experiments Laboratory

> **Mission:** turn every claim Week 1 taught you into a *reproducible experiment* — anomalies you can trigger on demand, plans you can show, failovers you have timed. **Portfolio pitch:** almost nobody has this repo; it signals depth the way a green LeetCode heatmap never can. It is also your Week 1 knowledge converted from "read it" to "measured it."

**Stack:** Python 3.12+, psycopg 3, pytest, Docker Compose (Postgres ×2 + PgBouncer), matplotlib for charts. **Repo name:** `pglab`. **Effort:** 2 weeks (Days 1–12 and 14 of `workshop/00_WORKSHOP_TRACK.md`).

**The smallest version worth showing:** M0, M1 and M2, four to five days: the anomaly suite with its fixes, and the deadlock factory. **Write by hand, without generated code:** the interleavings of the anomaly tests and the fixes.

**Already done `practice/U01_databases.md`?** Drill D1.1 shows the anomalies with a finished tool, and P1.1 and P1.3 cover part of M1 and M3. Then you know the answers. Here you build the tool itself, on 10 million rows, and add failover and pooling.

---

## Architecture

```text
pglab/
├── docker-compose.yml        # primary, replica, pgbouncer
├── config/                   # two start scripts for replication
├── src/pglab/
│   ├── sessions.py           # M0: two controlled database sessions
│   ├── datagen.py            # 10M-row realistic dataset (orders/customers/payments)
│   ├── deadlock.py           # M2
│   ├── indexing.py           # index experiments + EXPLAIN capture
│   ├── replication.py        # lag measurement, failover drill
│   └── bench.py              # pooling + isolation-level benchmarks
├── tests/anomalies/          # each anomaly = a runnable, asserting experiment
├── results/                  # plans as JSON, CSV files, charts
├── experiments.md            # the log: every run, every number
└── docs/adr/
```

Every experiment follows one shape: `setup() → run two or more controlled transactions → assert_what_was_observed()`. Two psycopg connections with explicit transaction control execute their steps in a fixed order, so the interleaving is *deterministic*, not lucky.

### Know first

| Topic | Where | The one sentence you need |
|---|---|---|
| Anomalies and levels | `week1_databases/01_acid_and_isolation.md` §3, §4 | Read Committed takes a snapshot per statement, Repeatable Read one per transaction |
| Row locks, retries | the same file, §5 | A writer waits for another writer of the same row |
| Indexes, plans | `week1_databases/03_indexes.md`, `week1_databases/04_explain_analyze.md` §2 | Count the pages (`Buffers`), not only the milliseconds |
| Replication | `week1_databases/02_cap_and_distributed.md` §6 | A standby replays the primary's WAL, by default without the primary waiting |
| Pooling | `week1_databases/06_scaling.md` §2 | One connection is one server process |

### The infrastructure (Day 1)

Follow the setup ritual in `workshop/00_WORKSHOP_TRACK.md` §2.2, then add the packages and the start scripts. `HUB` is the folder of this repository:

```bash
uv add "psycopg[binary]" matplotlib
mkdir -p config results tests/anomalies
cp "$HUB/practice/harness/config/pg-primary-init.sh" config/primary-init.sh
sed 's/-h postgres/-h primary/g' "$HUB/practice/harness/config/pg-replica.sh" > config/replica.sh
sed -i.bak 's/max_connections=200/max_connections=${MAXCONN:-200}/' config/replica.sh && rm config/replica.sh.bak
```

The first script creates a user for replication and allows it to connect. The second one copies the primary with `pg_basebackup -R` on the first start and then runs as a standby. `docker-compose.yml`:

```yaml
services:
  primary:
    image: postgres:18
    shm_size: 1g
    environment: {POSTGRES_USER: lab, POSTGRES_PASSWORD: lab, POSTGRES_DB: lab}
    command:
      - postgres
      - -c
      - shared_buffers=1GB
      - -c
      - max_connections=${MAXCONN:-200}
      - -c
      - max_wal_size=4GB
      - -c
      - log_lock_waits=on
    ports: ["5432:5432"]
    volumes: ["./config/primary-init.sh:/docker-entrypoint-initdb.d/01-init.sh:ro"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U lab -d lab"]
      interval: 2s
      retries: 30

  replica:
    profiles: ["replica"]
    image: postgres:18
    user: postgres
    shm_size: 1g
    environment: {MAXCONN: "${MAXCONN:-200}"}
    entrypoint: ["/bin/bash", "/replica.sh"]
    ports: ["5433:5432"]
    volumes: ["./config/replica.sh:/replica.sh:ro"]
    depends_on: {primary: {condition: service_healthy}}

  pgbouncer:
    profiles: ["pool"]
    image: edoburu/pgbouncer:latest
    environment:
      DATABASE_URL: postgres://lab:lab@primary:5432/lab
      POOL_MODE: transaction
      MAX_CLIENT_CONN: "1000"
      DEFAULT_POOL_SIZE: "20"
      AUTH_TYPE: scram-sha-256
      LISTEN_PORT: "6432"
    ports: ["6432:6432"]
    depends_on: {primary: {condition: service_healthy}}
```

- A service with a **profile** starts only when you ask for it: `docker compose --profile replica up -d`. Until Day 8 you need only the primary.
- `shm_size` is shared memory for parallel workers. `max_wal_size=4GB` avoids constant checkpoints while the big table is loaded.
- `${MAXCONN:-200}` reads a variable from your shell, with 200 as default. M5 needs it. A standby refuses to start if its `max_connections` is lower than the primary's, so both use the same variable.
- There is no named volume. The data lives in an anonymous volume that survives `docker compose stop` and `start`. ⚠️ `docker compose down -v` (and `make down`) **deletes the 10 million rows**. In this project, end the day with `docker compose stop`.

```bash
docker compose up -d --wait
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
docker compose exec primary psql -U lab lab -c 'SELECT version()'
```

**If it doesn't work:** `port is already allocated` → stop the other PostgreSQL (`docker ps`, `docker stop pg-lab`). The replica prints `waiting for primary` forever → the start script still contains the host name `postgres`.

### The data model

```sql
CREATE TABLE customers (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email   text NOT NULL,
  country text NOT NULL
);
CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   int NOT NULL,
  customer_id bigint NOT NULL,
  status      text NOT NULL,             -- 2% pending, 8% paid, 5% cancelled, 85% shipped
  total_cents bigint NOT NULL,
  created_at  timestamptz NOT NULL
);
CREATE TABLE payments (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id  bigint NOT NULL,
  reference text NOT NULL,
  state     text NOT NULL
);
```

There is no index except the primary keys, on purpose: M3 adds them one at a time. For the anomaly tests you need two tiny tables, `accounts(id text PRIMARY KEY, balance bigint)` and `doctors(name text PRIMARY KEY, on_call boolean)`.

**The generator.** Let the server make the rows; sending 10 million rows from Python takes much longer. This is the statement for `orders`. `datagen.py` runs it with the row count as a parameter, does the same for 200,000 customers and one payment per order, and finishes with `VACUUM (ANALYZE)`:

```sql
SELECT setseed(0.42);                                  -- same data at every run
INSERT INTO orders (tenant_id, customer_id, status, total_cents, created_at)
SELECT 1 + floor(random() * 50)::int,
       1 + floor(random() * 200000)::bigint,
       CASE WHEN r < 0.02 THEN 'pending' WHEN r < 0.10 THEN 'paid'
            WHEN r < 0.15 THEN 'cancelled' ELSE 'shipped' END,
       (100 + floor(random() * 100000))::bigint,
       timestamptz '2026-12-01 00:00+00' - random() * interval '365 days'
FROM (SELECT random() AS r FROM generate_series(1, %(rows)s)) AS s;
```

`setseed` is valid for one session, so run it on the same connection. `VACUUM` can't run inside a transaction: use a connection with `autocommit=True`. Expect about 730 MB for `orders` and a few minutes in total. Develop with 100,000 rows and make the row count a command-line option.

## Milestones

### M0 — Two sessions under control (Day 1, second half)

**Problem.** An isolation test needs the order "A reads, B writes, B commits, A reads". For steps that never wait you don't need threads: one Python function can use two connections in turn. But as soon as B must *wait* for A's lock, B's call doesn't return, and the test hangs. The usual repair is `sleep`, and such tests fail on a slow CI machine. So each session gets its own thread, and the test asks the *database* whether the session is blocked.

**Interface** (`src/pglab/sessions.py`):

```python
from collections.abc import Sequence
from concurrent.futures import Future
from typing import Any, Self


class Session:
    """One connection with one worker thread. Statements of one session run in order."""

    def __init__(self, dsn: str, name: str, isolation: str) -> None: ...
    def __enter__(self) -> Self: ...            # connects, remembers the backend pid
    def __exit__(self, *exc: object) -> None: ...   # rolls back if needed, closes

    def run(self, sql: str, params: Sequence[Any] = ()) -> list[tuple[Any, ...]]:
        """Execute and wait. Raises the database error in the caller's thread."""
        raise NotImplementedError

    def start(self, sql: str, params: Sequence[Any] = ()) -> Future[list[tuple[Any, ...]]]:
        """Execute without waiting, for statements that are expected to block."""
        raise NotImplementedError


def wait_until_blocked(observer: Session, blocked: Session, timeout: float = 5.0) -> None:
    """Return when `blocked` waits for a lock; raise TimeoutError if that never happens."""
    raise NotImplementedError
```

**Steps**

1. `Session` owns a psycopg connection with `autocommit=True` and a `ThreadPoolExecutor(max_workers=1)`. With `autocommit=True` psycopg sends no hidden `BEGIN`. Your test then sends `BEGIN ISOLATION LEVEL …`, `COMMIT` and `ROLLBACK` itself, so the code reads like the table in the chapter.
2. `start` submits the statement to the executor. `run` is `start(...).result()`.
3. `wait_until_blocked` repeats this query every 10 ms on a *third* session until it returns a row:

```sql
SELECT 1 FROM pg_stat_activity
WHERE pid = %s AND state = 'active' AND wait_event_type = 'Lock';
```

4. Set `statement_timeout = '10s'` in every session. A mistake in a test should then produce an error, not a hanging build.

**Acceptance:** two tests. `test_second_writer_waits`: A updates a row, B starts an update of the same row, `wait_until_blocked` returns, A commits, B's future finishes. `test_not_blocked_raises`: without A's update you get `TimeoutError`.

**Pitfall:** a statement without a result, for example `UPDATE`, has `cursor.description is None`, and `fetchall()` raises an error. Return an empty list in this case.

### M1 — The anomaly suite (Days 2–3)

One asserting test per anomaly: dirty read, non-repeatable read, phantom read, lost update and **write skew** (the on-call-doctors scenario). Each docstring states the definition of the anomaly. Before you run anything, write your prediction for all 15 cells of this table:

| Test | A and B, step by step | Read Committed | Repeatable Read | Serializable |
|---|---|---|---|---|
| `dirty_read` | B updates without commit · A reads · B rolls back | | | |
| `nonrepeatable_read` | A reads a row · B updates it and commits · A reads again | | | |
| `phantom` | A counts rows with a condition · B inserts a matching row and commits · A counts again | | | |
| `lost_update` | A reads 100 · B reads 100 · A writes 90, commits · B writes 80, commits | | | |
| `write_skew` | both count 2 doctors on call · A sets Alice off · B sets Bob off · both commit | | | |

<details markdown="1">
<summary><strong>Expected results</strong> (predict first)</summary>

| Test | Read Committed | Repeatable Read | Serializable |
|---|---|---|---|
| `dirty_read` | not possible | not possible | not possible |
| `nonrepeatable_read` | happens | prevented | prevented |
| `phantom` | happens | prevented (PostgreSQL gives more than the standard asks) | prevented |
| `lost_update` | happens: 80, one update is lost | error 40001 for B | error 40001 |
| `write_skew` | happens | **happens**: both commit, nobody is on call | error 40001 for one of them |

PostgreSQL accepts `READ UNCOMMITTED` but treats it as Read Committed. There is no code path that shows uncommitted rows, because a reader always checks the row version against its snapshot. That is the text for the docstring of the first test.

In the Serializable tests, the error may arrive at a statement or only at `COMMIT`. Write the test so that it accepts both: "at least one of the two transactions fails with SQLSTATE 40001".

</details>

**The fixes.** For lost update and write skew, write three fixes each as tests. ⚠️ The three are not the same for both, and this is the most instructive part:

| Fix | Lost update | Write skew |
|---|---|---|
| Lock before the decision | `SELECT balance … FOR UPDATE` | Lock **all rows that the decision depends on**: `SELECT name FROM doctors WHERE on_call ORDER BY name FOR UPDATE`, then count in Python |
| One atomic statement | `UPDATE accounts SET balance = balance - 10 WHERE id = … AND balance >= 10` | Doesn't work directly, see the hint. *Materialise* the rule in one row: a table `shifts(id, on_call_count)` and `UPDATE shifts SET on_call_count = on_call_count - 1 WHERE id = … AND on_call_count > 1` |
| Serializable with retry | catch 40001, repeat the whole transaction | the same |

The retry loop and its five rules are in `week1_databases/01_acid_and_isolation.md` §5.5.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. *Why isn't `UPDATE doctors SET on_call = false WHERE name = 'alice' AND (SELECT count(*) FROM doctors WHERE on_call) >= 2` enough?* The two transactions write different rows, so nobody waits, and each subquery counts in its own snapshot. Both count 2. Write this wrong fix as a test, too. It's the best test of the suite.
2. `SELECT count(*) … FOR UPDATE` is an error: PostgreSQL doesn't allow row locks together with aggregate functions, because the result row isn't a table row. Select the rows and count them in your code.
3. After the wait, a `FOR UPDATE` query in Read Committed checks the condition again with the newest row version. Alice's row no longer matches, so the second transaction gets one row and refuses.
4. For the retry test, count the attempts and assert that there were at least two. Otherwise the test is also green when no conflict happened.

</details>

**Acceptance**

```bash
for i in $(seq 20); do uv run pytest -q tests/anomalies || break; done
```

Expected: 20 green runs. If one fails, a step depends on time. Find the place where you *assume* that a statement is blocked instead of checking it.

### M2 — Deadlock factory (Day 4)

A **deadlock** is a cycle: A holds row 1 and wants row 2, B holds row 2 and wants row 1. PostgreSQL looks for cycles when a session has waited for `deadlock_timeout` (default 1 s) and then cancels one transaction with SQLSTATE 40P01.

**Steps**

1. **Produce.** With two sessions: A updates row 1, B updates row 2, A *starts* the update of row 2, `wait_until_blocked`, B *starts* the update of row 1. Collect both futures. Exactly one raises `psycopg.errors.DeadlockDetected`.
2. **Read the error.** `exc.diag.message_detail` contains the cycle. Write a parser that returns pairs (waiting pid, blocking pid). The text looks like this, with your own numbers:

```text
Process 81 waits for ShareLock on transaction 755; blocked by process 82.
Process 82 waits for ShareLock on transaction 754; blocked by process 81.
```

3. **Detect it from outside.** One second is short for a look at the live system. Give both sessions `SET deadlock_timeout = '10s'` (only a superuser may change it; `lab` is one). Then a third session polls:

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by, left(query, 60) AS query
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

`pg_blocking_pids` does the difficult join over `pg_locks` for you. Build a directed graph from the rows and find the cycle with a depth-first search (`week6_algorithms/04_graphs.md` §2).

4. **Prevent.** `transfer(a, b)` locks both rows in the order of their id: `SELECT … WHERE id = ANY(%s) ORDER BY id FOR UPDATE`. Test: 8 threads, 500 random transfers in both directions. With the ordered version zero 40P01 errors; with the naive version more than zero; the sum of all balances is the same in both.

**Acceptance:** `make deadlock` prints the cycle from step 3 and then the error from step 2, at every run.

**Question to answer in the README:** why does "always lock in the same order" make a cycle impossible? *(Take the transaction that holds the highest-numbered lock in the supposed cycle. It would have to wait for a lower number, but it asks only for higher ones.)*

### M3 — Index lab (Days 5–6)

**The capture tool first.** `capture(name, sql, params)` runs `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` three times, keeps the last run and writes `results/plans/<name>.json`. A second function reads the file and returns one table row. The JSON is a list with one object; `obj["Plan"]` is the top node with `Node Type`, `Actual Rows`, `Shared Hit Blocks` and `Shared Read Blocks`, and children are under `Plans`. The numbers of the top node already include its children. `obj["Execution Time"]` is in milliseconds.

Set `max_parallel_workers_per_gather = 0` in the session, so that the plans have one process and are easy to compare.

**Day 5: the experiments.** One index at a time, and drop it afterwards. Otherwise an old index answers the new question.

| # | Index on `orders` | Query condition | What you want to see |
|---|---|---|---|
| 1 | none | `customer_id = 42` | the price without an index |
| 2 | `(customer_id)` | the same | about 50 rows, a few dozen buffers |
| 3 | `(tenant_id, status, created_at)` | `tenant_id = 7` | prefix of one column |
| 4 | the same | `tenant_id = 7 AND status = 'pending' AND created_at >= '2026-11-01'` | full use |
| 5 | the same | `tenant_id = 7 AND created_at >= '2026-11-01'` | gap in the middle |
| 6 | the same | `created_at >= '2026-11-30'` | no leading column |
| 7 | `(created_at) WHERE status = 'pending'` | `status = 'pending' ORDER BY created_at LIMIT 50` | small and ordered |
| 8 | `(customer_id) INCLUDE (total_cents)` | `SELECT sum(total_cents) … customer_id = 42` | Index Only Scan, `Heap Fetches` |
| 9 | `(status)` | `status = 'shipped'`, then `'pending'` | the planner refuses one of them |

For number 8, run it once after `VACUUM orders`, then update the 50 rows of the customer, and run it again. For the size of an index use `SELECT pg_size_pretty(pg_relation_size('index_name'))`.

<details markdown="1">
<summary><strong>Expected results and why</strong></summary>

The buffer numbers are calculated, not measured: a row needs 72 bytes with its header plus 4 for its pointer, so about 107 rows fit into a page of 8 KB.

- **1:** a sequential scan. The table has 10,000,000 / 107 ≈ 93,500 pages (730 MB), and it reads all of them for 50 rows.
- **2:** about 50 matching rows lie on about 50 different pages. Together with 3 or 4 index pages that is some 55 buffers instead of 93,500: a factor of about 1,700. The time improves by much less when everything is in memory.
- **3 and 4:** both use the index. Number 3 returns 200,000 rows, so a bitmap scan or even a sequential scan is reasonable.
- **5:** the index is used for `tenant_id`, and `created_at` is only checked as a condition inside the index, or by a **skip scan**. PostgreSQL 18 can jump from status to status, because there are only four values. Look for `Index Searches` in the plan.
- **6:** the leading column is missing. Skip scan would need one search for each combination of tenant and status, about 200 in total, so the planner may consider it. In PostgreSQL 17 or older you get a sequential scan. Your own plan decides, and that is the point of the lab.
- **7:** no sort, no more than about 50 heap pages, and the index is about 2 % of the size of a complete one.
- **8:** after `VACUUM`: `Heap Fetches: 0`. After the update: more than 0. The **visibility map** marks pages whose rows are visible for everybody. An update clears the mark, and the scan must look into the table again.
- **9:** `'pending'` (2 %) is likely to use a bitmap scan, `'shipped'` (85 %) a sequential scan. Reading 85 % of the rows through an index would touch every page anyway, and in a worse order.

</details>

**Day 6: the slow-query clinic.** Plant five problems, diagnose each one from its plan, fix it, capture both plans. Set `statement_timeout = '60s'` first, and look at plain `EXPLAIN` before you run number 5.

| # | Planted query | Available indexes |
|---|---|---|
| 1 | `SELECT count(*) FROM orders WHERE created_at::date = '2026-11-30'` | `orders(created_at)` |
| 2 | `SELECT * FROM orders WHERE id = 1234567::numeric` | primary key |
| 3 | `SELECT o.id FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.customer_id = 42 OR p.reference = 'R-999'` | `orders(customer_id)`, `payments(reference)`, `payments(order_id)` |
| 4 | `SELECT * FROM orders ORDER BY id LIMIT 20 OFFSET 5000000` | primary key |
| 5 | `SELECT c.id, (SELECT max(o.created_at) FROM orders o WHERE o.customer_id = c.id) FROM customers c` | none on `orders` |

<details markdown="1">
<summary><strong>Diagnosis and fixes</strong></summary>

1. **Function around the column.** The index contains `created_at`, not the date. Write a range: `created_at >= '2026-11-30' AND created_at < '2026-12-01'`. An expression index on `created_at::date` isn't possible here, because the result depends on the session's time zone.
2. **Implicit cast.** Comparing `bigint` with `numeric` converts the *column*, for each row. You don't write the cast yourself: psycopg sends a Python `Decimal` as `numeric`. Pass an `int`.
3. **OR across two tables.** Neither index can answer the condition alone, so the database joins first and filters afterwards. Write two queries, each with its own index, and combine them with `UNION`, which also removes duplicates. An `OR` over two indexed columns of the *same* table is no problem: PostgreSQL combines the two indexes in a `BitmapOr`. Check this, too.
4. **Deep OFFSET.** The server reads 5,000,020 rows and throws 5,000,000 away. Use keyset pagination: `WHERE id > %(last_seen)s ORDER BY id LIMIT 20`.
5. **Correlated subquery without an index:** one scan of 10 million rows per customer, 200,000 times. Fix A: aggregate once, `SELECT customer_id, max(created_at) FROM orders GROUP BY customer_id`, and join. Fix B: an index on `(customer_id, created_at)`. A is better for all customers, B for a page of 20.

</details>

**Acceptance:** `results/RESULTS.md` (generated, not typed) with a table of every experiment: rows, buffers hit and read, ms. Conclude with one sentence per experiment.

### M4 — Replication & failover (Days 8–9)

**Day 8: measure the lag.** Start the standby and check it:

```bash
docker compose --profile replica up -d --wait
docker compose exec primary psql -U lab lab -c 'SELECT state, sync_state, replay_lsn FROM pg_stat_replication'
```

Expected: one row, `streaming`, `async`. The copy needs a while when the database is large, so repeat the query until the row appears. An **LSN** is a position in the WAL.

1. Write `lag_probe`: insert a marker row on the primary, note the time after the commit, poll the replica until the row is visible, note the time again. Use `time.perf_counter()` of the *same* process for both. Twice per second, for one minute.
2. Create load with `pgbench`, PostgreSQL's own load tool. `-i -s 50` creates its tables (about 750 MB), `-R` sets a target rate of transactions per second, `-N` leaves out updates of two very small tables:

```bash
docker compose exec primary pgbench -i -s 50 -U lab lab
docker compose exec primary pgbench -N -c 16 -j 4 -T 60 -R 1000 -U lab lab
```

3. Run the probe at 0, 1,000 and 4,000 transactions per second and without `-R`. Chart median and maximum.
4. Then create lag on purpose. On the replica, `BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT count(*) FROM pgbench_accounts;` and leave the transaction open. On the primary, `UPDATE pgbench_accounts SET abalance = 0 WHERE aid < 100000; VACUUM pgbench_accounts;`

<details markdown="1">
<summary><strong>Expected</strong></summary>

On one machine the lag is normally a few milliseconds and grows when the disk or CPU is busy. Many sessions write on the primary, but one process replays on the standby. In step 4, `VACUUM` removes row versions that the replica's old snapshot still needs. The replay waits for up to `max_standby_streaming_delay` (30 s by default), and the lag grows by one second per second. Then the server ends your waiting session: `terminating connection due to conflict with recovery`. (A query that is running at that moment gets `canceling statement due to conflict with recovery`.) This is a real production problem: a long report on a replica makes all its readers see old data.

</details>

**Day 9: the failover drill.** Two numbers: **RTO** (recovery time objective, how long nobody can write) and **RPO** (recovery point objective, how much confirmed data is lost).

1. Write `failover_client`. It inserts `(n, time)` with increasing `n`, one commit each, and appends every *confirmed* `n` with its time to a local file. On an error it reconnects and tries again. Its address names both servers; the client library takes the one that accepts writes:

```text
host=127.0.0.1,127.0.0.1 port=5432,5433 user=lab password=lab dbname=lab
target_session_attrs=read-write connect_timeout=2
```

(One line in your code.) A retry after an error may insert the same `n` twice, or the first try was committed. So use `ON CONFLICT (n) DO NOTHING`.

2. **Run A, healthy link.** Start the client. After 20 seconds:

```bash
docker compose kill primary          # SIGKILL: no clean shutdown
docker compose exec replica psql -U lab lab -c 'SELECT pg_promote()'
```

3. Compare the local file with the table on the new primary (port 5433). RTO = first confirmed write after the failure minus the last one before it. RPO = confirmed numbers that are missing in the table.
4. **Run B, broken link.** Rebuild both servers (`docker compose --profile replica down -v`, then `up`). Five seconds *before* the kill, cut the replication on the replica:

```bash
docker compose exec replica psql -U lab lab -c "ALTER SYSTEM SET primary_conninfo = ''" -c 'SELECT pg_reload_conf()'
```

The standby now has no address to fetch WAL from. Everything after this moment exists only on the primary.

5. **Run C, synchronous.** Rebuild both servers again. On the primary, before the load: `ALTER SYSTEM SET synchronous_standby_names = '*'` and `SELECT pg_reload_conf()`. Repeat run A. Also note the commits per second.

| Run | commits/s | RTO (s) | confirmed commits lost |
|---|---|---|---|
| A async, healthy | | | |
| B async, link cut 5 s earlier | | | |
| C sync | | | |

<details markdown="1">
<summary><strong>Expected and why</strong></summary>

- **A:** often zero or very few lost commits. The link is fast, so nearly everything had arrived. "Zero in my test" doesn't mean "guaranteed zero".
- **B:** about 5 s × commits per second. **RPO is the lag at the moment of the failure**, not a property of the software.
- **C:** zero lost, and fewer commits per second, because each commit waits for the standby.
- **RTO** consists of detection + decision + promotion + reconnection. Your two commands follow each other directly, so you measure only the last two: a few seconds. In a real system the detection dominates. A tool must be sure that the primary is really dead.

Never start the old primary again after the promotion. It doesn't know that it lost its job, and you would have two servers that accept writes (*split-brain*). Rebuild it from the new one.

</details>

⚠️ `down -v` deletes the 10 million rows. Do M4 with the pgbench data after you have finished M3, or generate the data again.

**Acceptance:** the lag chart, the table of the three runs, and a paragraph "what I'd change for production": who detects the failure, who decides, how the old primary is stopped (*fencing*), which writes need synchronous commits.

### M5 — Pooling & isolation benchmarks (Days 10–11)

**Day 10: 500 clients.** The query is one lookup by primary key:

```bash
docker compose --profile pool up -d --wait
cat > results/lookup.sql <<'SQL'
\set id random(1, 100000)
SELECT abalance FROM pgbench_accounts WHERE aid = :id;
SQL
docker compose cp results/lookup.sql primary:/tmp/lookup.sql
bench() { docker compose exec -e PGPASSWORD=lab primary pgbench -n -c 500 -j 4 -T 30 -f /tmp/lookup.sql "$@" -U lab lab; }
bench                                   # 1: directly, the server allows 200 connections
bench -h pgbouncer -p 6432              # 2: through PgBouncer, 20 server connections
```

`\set` is pgbench's way to choose a random value. For run 3, allow 600 direct connections: `MAXCONN=600 docker compose --profile pool up -d --wait`, then run the first command again. During each run, note the memory from `docker stats --no-stream` and the number of server processes from `SELECT count(*) FROM pg_stat_activity`.

<details markdown="1">
<summary><strong>Expected</strong></summary>

Run 1 stops with `FATAL:  sorry, too many clients already`. Run 2 finishes with about 20 server connections. Run 3 finishes, too, with 500 server processes and more memory, and usually more waiting per query. Whether run 2 or 3 has the higher throughput depends on your number of cores: this query is so short that the extra network hop through the single-threaded pooler costs something. Report honestly what you see. The rule that survives in any case: *the number of clients and the number of database processes must be independent.*

If pgbench complains about too many open files, add `ulimits: {nofile: 65536}` to the service.

</details>

**Day 11: the price of isolation.** The same task, three implementations. Task: choose two random accounts of ten, read both balances, move 1 from the richer to the poorer.

| Variant | How it is protected |
|---|---|
| RC + lock | `SELECT … ORDER BY id FOR UPDATE` for both rows |
| RR + retry | no explicit lock, retry on 40001 |
| SERIALIZABLE + retry | the same with the higher level |

Write a runner with 32 threads, one connection each, 20 seconds per variant. Count commits, retries and errors. Repeat with 10,000 accounts instead of ten. After each run, assert that the sum of the balances is unchanged; a fast variant with a wrong sum is worth nothing.

| Variant | Accounts | commits/s | retries per commit | p99 (ms) | sum correct? |
|---|---|---|---|---|---|

<details markdown="1">
<summary><strong>Expected</strong></summary>

With ten accounts nearly all transactions collide. The variant with locks makes them wait in line, and no work is thrown away. The two others do the work, fail at the end and repeat it, so retries per commit are high, and p99 is worse than the average suggests. With 10,000 accounts collisions are rare, and the three come close to each other. Rule: *optimistic when conflicts are rare, pessimistic when they are normal.*

If RR or SERIALIZABLE show zero retries with ten accounts, the isolation level wasn't set. Check with `SHOW transaction_isolation` inside the transaction.

</details>

**Acceptance:** two charts, and one sentence each that states the engineering rule the numbers support.

### M6 — The report (Day 12)

Blog post: *"I measured everything Week 1 taught me about Postgres."* Numbers, charts, the three surprises. This is external-feedback bait and the best kind of interview pre-work. Outline: the question · the setup and the machine in two lines · write skew with the wrong fix · one before/after plan · the RPO table with run B · three surprises · what I didn't test. Suggested ADRs for this repo: ADR-001 "Ask the database whether a session is blocked, don't sleep"; ADR-002 "Generate data on the server"; ADR-003 "Asynchronous replication by default, synchronous for ledger writes".

## Concepts exercised (say these out loud while building)

ACID and every isolation level from lived experience · MVCC (watch `xmin`/`xmax` on your own rows: `SELECT xmin, xmax, * FROM accounts`) · WAL and replication as WAL shipping · deadlock detection · the left-prefix rule · planner statistics and EXPLAIN literacy · connection pooling as a precondition · retry discipline · RPO/RTO.

## Interview stories this buys

"Have you dealt with isolation issues?" → *"I maintain a repo that reproduces the classic anomalies deterministically and shows that a dirty read isn't possible in Postgres. Write skew was the eye-opener: snapshot isolation lets both transactions commit and the invariant still breaks. I show it with the on-call example and fix it three ways."* · "How do you tune slow queries?" → the clinic, with before/after buffer counts. · "What happens when your primary dies?" → your own measured failover window.

Say these sentences only after the tests are green, and with your own numbers.

### The demo (five minutes)

1. (30 s) README: "Every claim here is a test. This one took me longest." Open `test_write_skew`.
2. (90 s) `uv run pytest tests/anomalies -v`. Show the *wrong* fix with the subquery and why it fails.
3. (60 s) `make deadlock`: the cycle from outside, then the server's error.
4. (60 s) Two plans of one clinic query, and only the buffer numbers.
5. (60 s) The table of the failover runs. Final sentence: "RPO is the lag at the moment of failure, so I alert on lag."

Be ready for: "Why not Serializable everywhere?" · "How would you choose the pool size?" · "How do you know that a test doesn't depend on timing?"

## Stretch

Logical replication + an outbox-reading CDC demo (change data capture: other systems follow the database's stream of changes; feeds pypay later); a dashboard of the top queries from `pg_stat_statements`, which collects time and calls per query; a LISTEN/NOTIFY mini-queue and *why it's not a real queue* (a notification reaches only sessions that are connected at that moment, and nothing is stored for later).
