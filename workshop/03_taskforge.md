# Workshop Project 3 — taskforge: A Distributed Job Scheduler

> **Mission:** build Drill 6 (`week7_security_design/05_system_design_drills.md`) for real — cron-as-a-service plus work queue on Postgres, with the delivery-semantics engineering done *honestly*: at-least-once, idempotent effects, DLQ, backoff with jitter, graceful shutdown, metrics. **Portfolio pitch:** this is the repo that proves the sentence you'll say in every interview: *"exactly-once delivery doesn't exist; exactly-once effect is engineered."* It's also your Python-concurrency showcase: processes, threads, and asyncio each earn their place.

**Stack:** Python, psycopg 3, FastAPI (tiny API/UI), Prometheus client, Grafana, Docker Compose, locust or k6 for load. **Repo name:** `taskforge`. **Effort:** 2 weeks (Days 29–42 of `workshop/00_WORKSHOP_TRACK.md`; it can also become the queue of pypay).

**The smallest version worth showing:** M1 to M3 and M5, one week: claiming, a worker, leases, idempotency, dead letters. **Write by hand, without generated code:** the claim query, the lease, and the transaction that finishes a job.

---

## Architecture

```text
   client ──POST /jobs──▶ API ──INSERT──▶ Postgres (schedules, jobs, executions)
                                             ▲            │ SELECT ... FOR UPDATE
   scheduler loop ── due schedules → jobs ───┘            │ SKIP LOCKED LIMIT n
                                                          ▼
                              worker (supervisor + N processes / async variant)
                                   │ renew leases, execute, ack/fail
                                   ▼
                        metrics (/metrics) + DLQ + redrive CLI
```

Two planes on one database: *scheduling* (when must something run?) and *executing* (run it). This is an ADR-worthy decision. Write ADR-001 on *why Postgres and not Redis/RabbitMQ*, and what volume would change the answer. The **claim query** is the heart:

```sql
UPDATE jobs
SET state = 'running', claimed_by = %(worker)s, claimed_at = now(),
    attempts = attempts + 1,
    visibility_deadline = now() + interval '60 seconds'
WHERE id IN (SELECT id FROM jobs
             WHERE state = 'pending' AND run_at <= now()
             ORDER BY run_at
             FOR UPDATE SKIP LOCKED LIMIT %(n)s)
RETURNING id, kind, payload, attempts;
```

Read it from the inside. The inner query finds due jobs and locks their rows. `SKIP LOCKED` leaves out rows that another worker is locking at this moment, instead of waiting for them. The outer statement marks them as taken. When the statement commits, the locks are gone, but the state `running` protects the job. So the lock lives for milliseconds, and the claim for as long as the job runs.

### Know first

| Topic | Where | The one sentence you need |
|---|---|---|
| `FOR UPDATE SKIP LOCKED` | `week1_databases/01_acid_and_isolation.md` §5.3 | Different workers get different rows without waiting |
| Delivery semantics | `week4_architecture/02_pubsub_messaging.md` §2, §3 | After a silent failure you either risk a loss or a repetition |
| Leases, fencing | `foundations/06_distributed_systems.md` §4.3 | A lease can end while its holder still works |
| Process pools, signals | `week2_python/01_gil_threading_multiprocessing.md` §6, `week3_infra/05_unix.md` §1 | SIGTERM is a request, SIGKILL isn't |
| Cancellation | `week2_python/02_asyncio.md` §5 | `CancelledError` must continue its way up |
| Histograms | `tooling/10_observability.md` §2.4 | Percentiles can't be averaged, buckets can be added |

### The words

- **Lease** (or *visibility timeout*): the worker owns the job until `visibility_deadline`. It renews the lease while it works. If the worker is dead, nobody renews it, and the job becomes free.
- **Acknowledge** (*ack*): tell the queue that the job is done.
- **DLQ** (dead letter queue): the place for jobs that failed too often. A **poison pill** is a job that always fails.
- **Redrive**: send a dead job through the queue again, after the cause is repaired.
- **Misfire**: a planned time that passed while no scheduler was running.

### Data model

```sql
CREATE TABLE jobs (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind                text NOT NULL,                       -- which handler
  payload             jsonb NOT NULL DEFAULT '{}',
  state               text NOT NULL DEFAULT 'pending'
                      CHECK (state IN ('pending', 'running', 'succeeded', 'dead')),
  run_at              timestamptz NOT NULL DEFAULT now(),  -- not before this time
  attempts            int NOT NULL DEFAULT 0,              -- counted at the claim
  max_attempts        int NOT NULL DEFAULT 5,
  claimed_by          text,
  claimed_at          timestamptz,
  visibility_deadline timestamptz,
  dedupe_key          text UNIQUE,                         -- the client's idempotency key
  errors              jsonb NOT NULL DEFAULT '[]',         -- one entry per failed attempt
  created_at          timestamptz NOT NULL DEFAULT now(),
  finished_at         timestamptz
);
CREATE INDEX jobs_due   ON jobs (run_at) WHERE state = 'pending';
CREATE INDEX jobs_lease ON jobs (visibility_deadline) WHERE state = 'running';

CREATE TABLE executions (                                  -- history: one row per start
  job_id     bigint NOT NULL REFERENCES jobs,
  attempt    int NOT NULL,
  worker     text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, attempt)
);

CREATE TABLE schedules (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           text NOT NULL UNIQUE,
  cron           text NOT NULL,                            -- '0 9 * * 1'
  timezone       text NOT NULL,                            -- 'Europe/Zurich'
  misfire_policy text NOT NULL DEFAULT 'fire_once'
                 CHECK (misfire_policy IN ('fire_once', 'skip', 'catch_up')),
  jitter_seconds int NOT NULL DEFAULT 0,
  kind           text NOT NULL,
  payload        jsonb NOT NULL DEFAULT '{}',
  next_fire_at   timestamptz NOT NULL,
  enabled        boolean NOT NULL DEFAULT true
);

CREATE TABLE workers (id text PRIMARY KEY, started_at timestamptz NOT NULL, last_seen timestamptz NOT NULL);
CREATE TABLE ledger (job_id bigint NOT NULL UNIQUE, amount_cents bigint NOT NULL);   -- the test effect
CREATE VIEW dlq AS SELECT id, kind, payload, attempts, errors, finished_at FROM jobs WHERE state = 'dead';
```

Two decisions are hidden here. The DLQ is a *state* and not a separate table, so a dead job keeps its id and history (ADR-003). And `attempts` is increased when the job is **claimed**, not when it fails. A job that kills its worker never reports a failure. If you count failures, it would run forever.

### The state machine

```text
            claim (attempts + 1)              finish
 pending ─────────────────────────▶ running ─────────▶ succeeded
    ▲                                  │
    ├── failed, attempts < max ────────┤   run_at = now + backoff
    ├── lease expired, attempts < max ─┤
    │                                  └── attempts = max ──▶ dead
    └───────────────── redrive ────────────────────────────────┘
```

### Layout and interfaces

```text
taskforge/
├── docker-compose.yml   Dockerfile   Makefile
├── src/taskforge/
│   ├── queue.py         # all SQL for jobs, no other module writes to the table
│   ├── handlers.py      # kind → function
│   ├── worker.py        # supervisor: claim, process pool, renew, drain
│   ├── async_worker.py  # M7
│   ├── scheduler.py     # M4
│   ├── policy.py        # pure functions: backoff, misfires
│   ├── api.py   cli.py   metrics.py
└── tests/
```

```python
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, Protocol

import psycopg


@dataclass(frozen=True, slots=True)
class Claim:
    job_id: int
    kind: str
    payload: dict[str, Any]
    attempt: int                       # together with job_id: the proof that the lease is ours


class LeaseLost(Exception):
    """Another worker has the job now. Throw the result away."""


class Queue(Protocol):
    def enqueue(self, kind: str, payload: dict[str, Any], dedupe_key: str | None = None) -> int: ...
    def claim(self, worker: str, n: int, lease: timedelta) -> list[Claim]: ...
    def renew(self, claims: list[Claim], lease: timedelta) -> list[Claim]: ...     # those still ours
    def finish(self, claim: Claim, apply: Callable[[psycopg.Connection], None]) -> None: ...
    def fail(self, claim: Claim, error: BaseException, retry_in: timedelta) -> None: ...
    def reap(self) -> int: ...                                                     # expired leases
```

A handler has two halves. `compute(payload) -> result` may take long, runs in another process and touches no database. `apply(conn, claim, result)` is short and writes the result. `finish` runs `apply` **and** the state change in one transaction. This split makes M3 possible.

### Setup

```bash
uv add "psycopg[binary]" psycopg-pool fastapi uvicorn prometheus-client croniter httpx
```

`Dockerfile`. The last line uses the list form, so Python is process 1 of the container and receives the signals itself. With `uv run` or a shell in between, another program receives them (`week3_infra/01_docker.md` §3):

```dockerfile
FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock README.md ./
COPY src ./src
RUN uv sync --locked --no-dev
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
CMD ["python", "-m", "taskforge.worker"]
```

`docker-compose.yml`:

```yaml
services:
  postgres:
    image: postgres:18
    environment: {POSTGRES_USER: lab, POSTGRES_PASSWORD: lab, POSTGRES_DB: taskforge}
    ports: ["5432:5432"]
    volumes: ["./schema.sql:/docker-entrypoint-initdb.d/01-schema.sql:ro"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U lab -d taskforge"]
      interval: 2s
      retries: 30
  worker:
    build: .
    profiles: ["app"]
    environment:
      DSN: postgresql://lab:lab@postgres:5432/taskforge
      LEASE_SECONDS: "${LEASE_SECONDS:-60}"
    volumes: ["./out:/out"]              # for the file effect in M3
    stop_grace_period: 45s
    depends_on: {postgres: {condition: service_healthy}}
  scheduler:                             # from M4; the API of Day 39 is a third service like this
    build: .
    profiles: ["app"]
    command: ["python", "-m", "taskforge.scheduler"]
    environment: {DSN: "postgresql://lab:lab@postgres:5432/taskforge"}
    depends_on: {postgres: {condition: service_healthy}}
  prometheus:
    image: prom/prometheus:latest
    profiles: ["obs"]
    ports: ["9090:9090"]
    volumes: ["./prometheus.yml:/etc/prometheus/prometheus.yml:ro"]
  grafana:
    image: grafana/grafana:latest
    profiles: ["obs"]
    ports: ["3000:3000"]
```

`docker compose up -d --wait` starts only the database; that is enough for M1. `docker compose --profile app up -d --build --scale worker=4` starts four worker containers. (Leave the `scheduler` service out until M4.) `stop_grace_period` is the time between SIGTERM and SIGKILL when you use `docker stop`; the default is 10 seconds.

## Milestones

### M1 — Correct claiming (Day 29)

**Steps**

1. Design document (30 to 60 minutes), then `schema.sql`.
2. Write the *wrong* claim first: `SELECT … WHERE state = 'pending' LIMIT 10`, then `UPDATE … WHERE id = ANY(…)`. Run the proof test and note how many jobs ran twice.
3. Write the correct claim. In the same transaction, insert one row into `executions` for each claimed job.
4. `finish` without an effect: set `succeeded`.

**The proof test.** Enqueue 1,000 jobs. Start 10 threads, each with its *own* connection. All wait at a `threading.Barrier(10)`, a meeting point that opens when all ten have arrived, and then claim batches of 7 until nothing comes back. Assert:

- `SELECT count(*) FROM executions` is 1000, and no job has two rows.
- All jobs are `succeeded`.
- Every thread got at least one job. Otherwise the test had no concurrency and proves nothing.

Mark it `slow` and run it 50 times.

<details markdown="1">
<summary><strong>Expected</strong></summary>

Wrong version: clearly more than 1,000 claims, because several threads read the same ten rows before the first one updates them. Correct version: exactly 1,000, always.

What would happen with `FOR UPDATE` but without `SKIP LOCKED`? The result is also correct. But all workers wait for the same first rows, one after the other, and after the wait many get fewer rows than they asked for or none, because the rows are no longer `pending`. Measure the time of both variants for the README.

</details>

You have now used Week 1's locking to solve Foundations 6's coordination problem without a coordinator; say that in the README.

### M2 — A real worker pool (Day 30)

One **supervisor** process talks to the database. A `ProcessPoolExecutor` runs the `compute` functions, because CPU-heavy jobs in threads would wait for each other (`week2_python/01_gil_threading_multiprocessing.md` §2).

```text
supervisor loop, until SIGTERM:
    free = pool_size - in_flight
    if free > 0: claim(free) and submit each job to the pool       # never claim more than you can start
    wait up to 0.2 s for finished futures
    for each finished one: finish(...) or fail(...)
    every lease / 3 seconds: renew all in-flight claims, update workers.last_seen
after SIGTERM:
    claim nothing more; keep renewing
    wait for in-flight jobs, at most 30 s
    delete own row in workers; exit 0
```

**Why never claim more than you can start?** Claimed jobs that wait inside your process hold a lease. Nobody else can take them, although other workers may be idle.

**Rules for the signal.** The handler only sets a flag. A signal can arrive between any two instructions, also in the middle of a transaction. The pool's processes must ignore SIGINT: `Ctrl-C` in a terminal goes to all processes of the group, and the children would die in the middle of a job. Pass an `initializer` function to the executor that calls `signal.signal(signal.SIGINT, signal.SIG_IGN)`. Database connections must not be shared between processes, and here only the supervisor has one.

**Test.** Jobs of 0.5 s; four worker containers; enqueue 500 jobs; after 5 s:

```bash
docker kill -s TERM $(docker compose ps -q worker | head -1)
docker compose logs --tail 5 worker
```

`docker compose ps -q` prints container ids. `docker kill -s TERM` sends only this one signal, and SIGKILL doesn't follow.

**Expected:** the container ends with code 0 (`docker ps -a` shows `Exited (0)`) after at most half a second plus one loop. When all jobs are finished, every job has exactly one execution. No lease had to expire.

**Pitfall: one job that kills its process kills the whole pool.** If a job calls `os._exit(1)`, crashes in C code or uses too much memory, `concurrent.futures` marks the *whole* executor as broken. A test with three healthy jobs next to such a job shows it: all four futures raise `BrokenProcessPool`, and so does the next `submit`. Your supervisor must catch this, create a new executor and decide what happens to the innocent jobs. M5 has the answer.

### M3 — Failure semantics (Days 31–32)

**Day 31, part 1: the lease ends.** A worker that is killed with `-9` can't report anything. `reap()` runs every few seconds in every supervisor:

```sql
UPDATE jobs
SET state = CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'pending' END,
    finished_at = CASE WHEN attempts >= max_attempts THEN now() END,
    errors = errors || jsonb_build_object('attempt', attempts, 'error', 'lease expired')
WHERE id IN (SELECT id FROM jobs
             WHERE state = 'running' AND visibility_deadline < now()
             FOR UPDATE SKIP LOCKED LIMIT 100)
RETURNING id, state;
```

*This is at-least-once delivery, name it.* The first worker may have done the work and died before it could say so.

**Part 2: the worker that isn't dead.** A worker can also be slow: its machine was asleep, or the network was gone for 70 seconds. The lease expires, worker B takes the job, and then A wakes up and calls `finish`. So `finish`, `fail` and `renew` must check that the lease is still theirs. The attempt number is a **fencing token**, a number that grows with each new owner:

```sql
UPDATE jobs SET state = 'succeeded', finished_at = now()
WHERE id = %(job_id)s AND state = 'running' AND attempts = %(attempt)s;
```

Zero updated rows means `LeaseLost`: roll back the whole transaction, including the effect.

**Part 3: backoff with jitter.** After a failure, the job waits before the next attempt. *Exponential backoff* doubles the waiting time. *Jitter* makes it random, so that jobs that failed together don't return together. Write it as a pure function in `policy.py`: `backoff(attempt, base, cap, rng) -> timedelta`, a random value between 0 and `min(cap, base * 2**attempt)`.

Then chart what happens without jitter. A small simulation is enough: 1,000 jobs start at the same moment, the dependency is down for 10 seconds and afterwards handles 100 jobs per second; everything above fails. Count the attempts per second for both variants.

<details markdown="1">
<summary><strong>Expected</strong></summary>

One simulation with base 1 s and cap 60 s (your numbers depend on the random seed):

| | Attempts in total | Largest second after the start | All jobs done after |
|---|---|---|---|
| no jitter | 8,500 | 1,000 | 482 s |
| full jitter | 5,135 | 738 | 70 s |

Without jitter all jobs return in the same second, 100 succeed, 900 fail and return together again. The dependency is idle between the waves. This is a **thundering herd**, and here it was created by the retries. With jitter the attempts spread out, and the free capacity is used.

</details>

**Day 32: idempotency, the money test.** Each job adds one amount to `ledger`. Build the job three times:

| Kind | Effect | Protection |
|---|---|---|
| `file_append` | `compute` appends the job id to a text file | none possible: a file isn't part of the transaction |
| `ledger_late` | `apply` inserts into `ledger`, commits, and a *second* transaction sets `succeeded` | `UNIQUE (job_id)` and `ON CONFLICT DO NOTHING` |
| `ledger_atomic` | `apply` inserts, and the same transaction sets `succeeded` | the transaction, the fencing token, and `UNIQUE` as a second line |

The test: `LEASE_SECONDS=2`, jobs of 100 ms, 2,000 jobs per kind with `max_attempts = 50`. A loop kills a random worker container with `docker kill` 100 times and starts a new one after each kill. ⚠️ A container that was stopped by `docker kill` isn't restarted by a restart policy, because Docker treats this as your decision. Use `docker compose --profile app up -d --scale worker=4`.

Count at the end: lines in the file (`/out/effects.txt`, in the folder that all containers mount), rows in `ledger`, jobs, executions.

<details markdown="1">
<summary><strong>Expected and why</strong></summary>

- `executions` > jobs: redelivery happened. If not, the test was too gentle: use shorter leases or more kills.
- The **file** has more lines than there are jobs. The worker wrote the line and died before the acknowledgement. ⚠️ No code in the worker can prevent this. For a file, an e-mail or an HTTP call, the *receiver* has to recognise repetitions: send the job id as `Idempotency-Key`, or write to a file named after the job id, so that a repetition overwrites it.
- Both **ledger** variants have exactly one row per job. In the first, the constraint absorbs the repetition. In the second, effect and acknowledgement can't be separated.
- The attempts of the innocent jobs grow, because every kill takes some of them. That's why this test needs a high `max_attempts`.

**Is the unique constraint still needed in the atomic variant?** The fencing check already refuses a late worker. The constraint protects against your own future mistakes, for example a second code path that books the same job. It costs one index.

</details>

This test is the whole program's thesis: the delivery repeats, the effect doesn't.

### M4 — Scheduling (Day 33)

A **cron expression** has five fields: minute, hour, day of month, month, day of week. `0 9 * * 1` is Monday at 09:00. The library `croniter` calculates the next time (its future was uncertain for a while, so look at its current release page before you choose it): `croniter("0 9 * * 1", start).get_next(datetime)`. Give it a `start` with a time zone (`zoneinfo.ZoneInfo`), and store the result in UTC.

**The scheduler loop**, once per second, can run in several processes at the same time:

```text
BEGIN
  SELECT … FROM schedules WHERE enabled AND next_fire_at <= now() FOR UPDATE SKIP LOCKED LIMIT 100
  for each row:
      fires, next = plan_fires(row, now)
      for each fire: INSERT INTO jobs with run_at = fire + random jitter
                     and dedupe_key = 'schedule:<id>:<fire time>'  ON CONFLICT DO NOTHING
      UPDATE schedules SET next_fire_at = next
COMMIT
```

⚠️ `next_fire_at` moves forward in the **same transaction that creates the job**, not when the job is completed. If you waited for the completion, the schedule would still be due one second later and fire again. And a job that never completes would stop its schedule.

**`plan_fires` is a pure function** and gets the clock as an argument, so you can test it without waiting. The misfire policy is a field that the user sets (policy-as-API: the caller makes the business decision). A schedule for every minute, `next_fire_at = 10:00`, grace period 10 seconds:

| Now | `fire_once` | `skip` | `catch_up` | New `next_fire_at` |
|---|---|---|---|---|
| 09:59:00 | — | — | — | 10:00 |
| 10:00:02 | 10:00 | 10:00 | 10:00 | 10:01 |
| 10:05:30 | only 10:05 | — | 10:00 to 10:05, six jobs | 10:06 |

`skip` drops fires that are more than the grace period late. `catch_up` needs an upper limit, otherwise an outage of a weekend creates 2,880 jobs.

**Time zones.** Write these as tests for `Europe/Zurich`:

| Case | Fact |
|---|---|
| 09:00 on 5 January and 5 July 2027 | 08:00 UTC and 07:00 UTC. Never add 24 hours to get "tomorrow at nine" |
| 02:30 on 28 March 2027 | doesn't exist, the clock jumps from 02:00 to 03:00 |
| 02:30 on 31 October 2027 | exists twice, at 00:30 and at 01:30 UTC |

First write down what *your* scheduler should do in the last two cases (for example: run at 03:00; run only the first time). Then test what the library does and correct it where necessary.

**Jitter for :00.** Most people schedule at minute 0. `jitter_seconds` spreads `run_at` over a period, so that 5,000 daily reports don't start in the same second.

### M5 — DLQ + redrive (Day 34)

**Steps**

1. `fail()` adds an entry to `errors` with the attempt number, the exception type, the message and its causes. With `raise ExportFailed(…) from exc`, Python stores the original in `__cause__`; follow this chain in a loop (`week2_python/03_decorators_exceptions.md` §4.5). Store no complete payloads or secrets in error texts.
2. If `attempts >= max_attempts`, the new state is `dead` instead of `pending`.
3. Distinguish *retryable* errors (timeout, 503) from *permanent* ones (invalid payload, unknown kind). A `PermanentError` goes to `dead` at once. Retrying it only costs time.
4. **The poison pill.** Three jobs: one raises an exception, one calls `os._exit(1)`, one runs forever. Together with 200 healthy jobs. All healthy jobs must succeed, and exactly the three must be dead.
5. **The CLI:** `taskforge dlq list`, `taskforge dlq show ID`, `taskforge redrive --id ID` or `--all --kind KIND`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. *The innocent jobs in a broken pool.* When a process dies, you know which jobs were running, but not which one was guilty. Give all of them back at once with a short delay. From the second attempt on, run a job alone in an executor with `max_workers=1`. Then the guilty one can only harm itself.
2. *The job that runs forever.* The supervisor renews its lease, so it never expires. You need a second limit: a maximum run time per kind. After it, stop renewing. A process pool can't stop one running job; so for this case, too, a separate process that you can `terminate()` is the answer.
3. *Redrive must keep the job id,* because the id is the idempotency key. A new job with the same payload would book twice if the first one had already done its work.
4. *Don't set `attempts` back to 0 on redrive.* It's the fencing token: an old worker with attempt 1 could then finish the new attempt 1. Raise the limit instead: `max_attempts = attempts + 5`.

</details>

**Acceptance:** the test of step 4 is green 10 times in a row. After you "repair" the first handler, `redrive --all` empties the DLQ, and `ledger` has no duplicates.

### M6 — Observability + load (Days 36–37, 40)

**Day 36: metrics.** The library `prometheus-client` keeps the numbers in memory. `start_http_server(8001)` offers them as text under `/metrics`, and Prometheus fetches them every few seconds.

| Metric | Type | Question it answers |
|---|---|---|
| `taskforge_queue_depth{kind}` | gauge | How many jobs are due? |
| `taskforge_queue_age_seconds` | gauge | How long has the oldest due job been waiting? **The best alert** |
| `taskforge_claim_seconds` | histogram | Is the claim query getting slower? |
| `taskforge_job_seconds{kind}` | histogram | p50 and p99 of the execution |
| `taskforge_jobs_total{kind,outcome}` | counter | Throughput and error rate |
| `taskforge_dlq_depth{kind}` | gauge | Does somebody have to look? |

A *gauge* goes up and down, a *counter* only up, a *histogram* counts values in ranges (buckets). No job id as a label: each new value of a label creates a new time series. Queue depth and age come from the database, so let only the scheduler process export them:

```sql
SELECT kind, count(*) AS depth, coalesce(extract(epoch FROM now() - min(run_at)), 0) AS age_seconds
FROM jobs WHERE state = 'pending' AND run_at <= now() GROUP BY kind;
```

`prometheus.yml` for the Compose project (Docker's DNS returns one address per container for the name `worker`):

```yaml
global: {scrape_interval: 5s}
scrape_configs:
  - job_name: taskforge
    dns_sd_configs:
      - {names: [worker, scheduler], type: A, port: 8001}
```

The p99 over all workers: `histogram_quantile(0.99, sum by (le, kind) (rate(taskforge_job_seconds_bucket[5m])))`. The buckets are added first, and the percentile is calculated last. **Why not average the p99 of each worker?** An example: worker A runs 9,900 fast jobs with a p99 of 94 ms, worker B 100 slow ones with a p99 of 4,061 ms. The average says 2,078 ms. The real p99 of all 10,000 jobs is 118 ms.

Build the Grafana board (data source `http://prometheus:9090`), export it as JSON and commit it.

**Day 37: load test to the ceiling.** First calculate. With W processes and a job time of T seconds, the maximum is W / T jobs per second: 16 processes and 100 ms give 160 per second. To find the limit of the *queue*, use jobs that do nothing. Fill the table directly, then measure how fast it empties:

```sql
INSERT INTO jobs (kind) SELECT 'noop' FROM generate_series(1, 200000);
```

| Workers | Batch size | jobs/s | claim p99 (ms) | DB CPU | Your bottleneck hypothesis |
|---|---|---|---|---|---|

Vary one thing at a time. Test the API separately: 50 clients against `POST /jobs` with `practice/harness/hammer.py`, locust or k6 (`tooling/11_scalability.md` §8).

<details markdown="1">
<summary><strong>Typical bottlenecks, and how to recognise them</strong></summary>

| Sign | Cause | One fix |
|---|---|---|
| Workers wait, database CPU low, many small transactions | one round trip and one commit (`fsync`) per job | larger batches for the claim; finish several jobs in one transaction |
| The claim gets slower with every minute | dead row versions: each job is updated two or three times, and the partial index is full of old entries | more aggressive autovacuum for this table, delete finished jobs in batches or use partitions |
| The claim is slow from the start | the plan uses a sequential scan | check `EXPLAIN` and the condition of the partial index |
| `PoolTimeout` in the API | the connection pool is too small or transactions are too long | shorten the transactions first |

Fix *one* thing, measure again, and keep both charts. The before/after chart is the story.

</details>

**Day 40: chaos hour.** Mixed load for ten minutes: `ledger_atomic`, noop, and 1 % poison. A loop kills a random worker every 5 to 15 seconds:

```bash
for i in $(seq 60); do
  docker kill "$(docker compose ps -q worker | sort -R | head -1)"
  docker compose --profile app up -d --scale worker=4 --no-recreate
  sleep $((5 + RANDOM % 10))
done
```

`sort -R` shuffles the lines. `--no-recreate` leaves running containers alone. Then stop the producer, wait until nothing is pending or running, and check:

```sql
-- 1. nothing lost: every accepted job has an end        (expected: 0)
SELECT count(*) FROM jobs WHERE state NOT IN ('succeeded', 'dead');
-- 2. no success without its effect                      (expected: 0)
SELECT count(*) FROM jobs j LEFT JOIN ledger l ON l.job_id = j.id
WHERE j.kind = 'ledger_atomic' AND j.state = 'succeeded' AND l.job_id IS NULL;
-- 3. no effect without a success                        (expected: 0)
SELECT count(*) FROM ledger l JOIN jobs j ON j.id = l.job_id WHERE j.state <> 'succeeded';
-- 4. only the guilty are dead                           (expected: only kind = poison)
SELECT kind, count(*) FROM jobs WHERE state = 'dead' GROUP BY kind;
```

Also compare the number of `201` answers that the producer received with `count(*)` in `jobs`. If check 4 shows innocent jobs, look at their `errors`: "lease expired" five times means that the kills came faster than the attempts. Then either the limit is too low, or the isolation from M5 is missing.

### M7 — The asyncio variant (Day 38)

Many jobs only wait, for example for an HTTP callback. A process per waiting job is a waste. `AsyncWorker` runs hundreds of them in one process.

**Steps**

1. The same `Queue`, with `psycopg.AsyncConnection`. The SQL is identical; share the texts.
2. Bound the concurrency: claim only as many jobs as there are free places (`asyncio.Semaphore`, or count the tasks).
3. Run the jobs in an `asyncio.TaskGroup`. ⚠️ If one task ends with an exception, the group cancels all the others. So each task must catch its own `Exception` and call `fail`. Only programming errors in the worker itself may leave the task.
4. **Drain:** on SIGTERM (`loop.add_signal_handler`) stop claiming and wait up to 30 seconds. Then cancel the rest. In the task, `except asyncio.CancelledError:` gives the job back (`pending`, `run_at = now()`) and then uses `raise`. If giving it back fails, nothing is lost: the lease expires.
5. The HTTP client gets a timeout that is shorter than the lease, and sends `Idempotency-Key: <job id>`.

**Test:** 200 jobs that call the server of the practice harness (`python harness/flaky_server.py --latency-ms 500 --error-rate 0.1 --dedupe`, port 8099); SIGTERM in the middle; a second worker finishes the rest. Expected: every job succeeded, and `curl -s localhost:8099/stats` shows `effects` = 200. `replayed` counts the repeated calls that the server recognised by their key.

**The comparison:** 1,000 jobs each, one machine, the same number of CPU cores.

| Load | Process worker (8) | Async worker (100 at once) |
|---|---|---|
| I/O: 500 ms waiting | | |
| CPU: 100 ms calculating | | |
| Mixed, half and half | | |

<details markdown="1">
<summary><strong>Expected, calculated</strong></summary>

- I/O: the processes need 1,000 × 0.5 / 8 ≈ 63 s, the async worker 1,000 × 0.5 / 100 = 5 s.
- CPU: with 8 cores the processes need 1,000 × 0.1 / 8 ≈ 13 s. The async worker needs about 100 s, one job after the other.
- Mixed: the interesting case. Every CPU job blocks the loop for 100 ms, and all waiting jobs, *and the renewal of the leases*, stop with it. Under enough CPU load an async worker loses its leases. The remedy: route the kinds to different workers, or put the calculation into a process pool with `run_in_executor`.

Write the two-paragraph comparison that *is* Week 2's threads-vs-processes-vs-async answer, with your own numbers.

</details>

### Day 39 — API, CLI and a minimal web UI

| Endpoint | Behaviour |
|---|---|
| `POST /jobs` | `201` with the id. With the header `Idempotency-Key` (stored in `dedupe_key`), a repetition returns `200` with the first id |
| `GET /jobs/{id}` | state, attempts, errors, executions |
| `POST /schedules` | an invalid cron expression or time zone gives `422`, now and not at night |
| `GET /ui` | one HTML page: numbers per state, the last 50 jobs, the DLQ |
| `POST /ui/dlq/{id}/redrive` | a button per dead job |

One Jinja2 template without JavaScript is enough. There is no login: bind the service to `127.0.0.1` and write in the README that project 4 puts gatekeeper in front of it.

### Days 41–42

README with the state machine and the table "guarantee → test"; blog post 3, *"At-least-once is a lifestyle"*. ADRs: ADR-001 Postgres as the queue; ADR-002 effect and acknowledgement in one transaction; ADR-003 the DLQ is a state; ADR-004 attempts are counted at the claim. For ADR-001, use your measured ceiling: "Postgres handled N jobs per second here. Above that, or with fan-out to many consumers, I'd use a broker."

### When it doesn't work

| Symptom | Look at |
|---|---|
| Jobs run twice in M1 | `SELECT` and `UPDATE` are in two transactions, or all threads share one connection |
| `finish` raises `LeaseLost` all the time | the lease is shorter than the job, or renewal doesn't run |
| The container needs 10 s to stop and exits with 137 | 137 = 128 + 9, killed by SIGKILL: SIGTERM didn't reach Python (shell form of `CMD`), or the loop never checks the flag |
| `can't pickle …` on submit | the pool sends the function by name. It must be a module-level function, not a lambda or a method with a connection |
| Queue age grows, but workers are idle | `run_at` is in the future (backoff), or all pending jobs have an unknown `kind` |

## Concepts exercised

`FOR UPDATE SKIP LOCKED` · at-least-once + idempotency (the same idea that you know from webhooks, payment APIs and message consumers, built) · visibility timeouts and fencing tokens · backoff + jitter, thundering herd · DLQ/poison pills · graceful shutdown & signals · process pools, GIL reality, asyncio structured concurrency · Prometheus histograms, p99 discipline · load testing & bottleneck analysis · exception chaining · policy-as-API.

## Interview stories this buys

"How do you build reliable background processing?" → the whole repo, with the exactly-once-effect test as the centerpiece. · "Threads vs processes vs async?" → your benchmark, your numbers. · "Tell me about debugging under pressure" → the chaos-hour findings. · "What does at-least-once mean?" → *"It means my kill -9 test redelivers — and my unique constraint makes that harmless. For the file, which can't be in the transaction, the same test shows duplicates."*

### The demo (five minutes)

1. (30 s) The state machine, one sentence per arrow.
2. (90 s) Start the load, `docker kill` a worker, show the Grafana board: queue age rises, a lease expires, another worker takes over.
3. (90 s) The three effects after the money test: file with duplicates, ledger without. Explain why the file can't be saved by the worker.
4. (60 s) A poison job in the DLQ with its error chain, then a redrive.
5. (30 s) The measured ceiling and what you would change above it.

Be ready for: "Why not Celery or RabbitMQ?" · "What if the worker is only slow, not dead?" · "What happens to your table after 100 million jobs?"

## Stretch

Priority lanes + per-tenant concurrency caps · SQS backend behind the same port (hexagonal: the queue is an adapter — Week 5 made real; SQS brings its own visibility timeout, and the effect can then no longer share a transaction with the acknowledgement) · a Temporal comparison ADR ("what I'd need to build to match workflows — and why I'd buy"; Temporal is a workflow engine that saves every step of a long process).
