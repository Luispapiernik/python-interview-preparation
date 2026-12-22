# Workshop Project 3 — taskforge: A Distributed Job Scheduler

> **Mission:** build Drill 6 for real — cron-as-a-service plus work queue on Postgres, with the delivery-semantics engineering done *honestly*: at-least-once, idempotent effects, DLQ, backoff with jitter, graceful shutdown, metrics. **Portfolio pitch:** this is the repo that proves the sentence you'll say in every interview: *"exactly-once delivery doesn't exist; exactly-once effect is engineered."* It's also your Python-concurrency showcase: processes, threads, and asyncio each earn their place.

**Stack:** Python, psycopg 3, FastAPI (tiny API/UI), Prometheus client, Grafana, Docker Compose, locust or k6 for load. **Repo name:** `taskforge`. **Effort:** 2 weeks (+ it becomes infrastructure for pypay).

---

## Architecture

```
   client ──POST /jobs──▶ API ──INSERT──▶ Postgres (jobs, executions, dlq)
                                             ▲            │ SELECT ... FOR UPDATE
   scheduler loop ── computes next_fire_at ──┘            │ SKIP LOCKED LIMIT n
                                                          ▼
                              worker pool (N processes × M threads / async variant)
                                   │ heartbeat, execute, ack/fail
                                   ▼
                        metrics (/metrics) + DLQ + redrive CLI
```

Two planes on one database (an ADR-worthy decision — write ADR-001 on *why Postgres and not Redis/RabbitMQ*, and what volume would change the answer): the **claim query** is the heart —

```sql
UPDATE jobs SET state='running', claimed_by=%s, claimed_at=now(),
                visibility_deadline = now() + interval '60 seconds'
WHERE id IN (SELECT id FROM jobs
             WHERE state='pending' AND run_at <= now()
             ORDER BY run_at
             FOR UPDATE SKIP LOCKED LIMIT %s)
RETURNING *;
```

## Milestones

**M1 — Correct claiming (Day 29).** Schema + the claim loop. **The proof test:** 10 workers, 1,000 jobs, every job executed *exactly once* — assert on an executions side-table with a UNIQUE constraint, run 50×. You have now used Week 1's locking to solve Foundations 6's coordination problem without a coordinator; say that in the README.

**M2 — A real worker pool (Day 30).** `ProcessPoolExecutor` workers (CPU jobs are real jobs), heartbeats to a `workers` table, and **graceful drain**: SIGTERM → stop claiming → finish in-flight → deregister (Foundations 1's signals, Docker's stop sequence, done right). Test: `docker kill -s TERM` under load, zero lost or duplicated jobs.

**M3 — Failure semantics (Days 31–32).** Visibility timeout: a claimed-but-silent job (worker killed -9) returns to `pending` after its deadline — *this is at-least-once delivery, name it*. Retries with exponential backoff **+ jitter** (chart what no-jitter does to retry waves — reproduce the thundering herd, screenshot it). Then **idempotency**: execution key + unique constraint *in the same transaction as the side effect*; the money test: a job that appends to a file/ledger, worker killed mid-run 100×, file never shows a duplicate. This test is the whole program's thesis in 30 lines.

**M4 — Scheduling (Day 33).** Cron expressions (`croniter`), `next_fire_at` computed on completion, misfire policy as a per-job choice (fire-immediately vs skip — expose it in the API; policy-as-API is a senior habit). Jitter option to de-synchronize the :00 herd.

**M5 — DLQ + redrive (Day 34).** After N attempts → `dlq` with the error chain (`raise ... from` — Week 2's exception chaining, in production costume). Poison-pill test: a job that always crashes cannot block the queue. `taskforge redrive --id/--all` CLI with idempotency making replays safe.

**M6 — Observability + load (Days 36–37, 40).** `/metrics`: queue depth, claim latency, execution p50/p99 (histogram — remember why you can't average percentiles), DLQ depth, per-worker throughput. Grafana board committed as JSON. **Load test to the ceiling**, identify the bottleneck with data (it will be claim contention or pool starvation), fix *one* thing, measure again — the before/after chart is the story. **Chaos hour (Day 40):** kill -9 workers randomly for 10 minutes under load; assert invariants after: no lost acknowledged jobs, no double effects, DLQ only what deserved it.

**M7 — The asyncio variant (Day 38).** An `AsyncWorker` for I/O-bound jobs (HTTP callbacks): semaphore-bounded TaskGroup, proper CancelledError handling on drain. Benchmark both workers on mixed workloads; write the two-paragraph comparison that *is* Week 2's threads-vs-processes-vs-async answer with your own numbers.

## Concepts exercised

`FOR UPDATE SKIP LOCKED` · at-least-once + idempotency (the five-costume idea, built) · visibility timeouts · backoff + jitter, thundering herd · DLQ/poison pills · graceful shutdown & signals · process pools, GIL reality, asyncio structured concurrency · Prometheus histograms, p99 discipline · load testing & bottleneck analysis · exception chaining · policy-as-API.

## Interview stories this buys

"How do you build reliable background processing?" → the whole repo, with the exactly-once-effect test as the centerpiece. · "Threads vs processes vs async?" → your benchmark, your numbers. · "Tell me about debugging under pressure" → the chaos-hour findings. · "What does at-least-once mean?" → *"It means my kill -9 test redelivers — and my unique constraint makes that harmless."*

## Stretch

Priority lanes + per-tenant concurrency caps · SQS backend behind the same port (hexagonal: the queue is an adapter — Week 5 made real) · a Temporal comparison ADR ("what I'd need to build to match workflows — and why I'd buy").
