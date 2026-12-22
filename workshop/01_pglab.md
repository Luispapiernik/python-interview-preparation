# Workshop Project 1 — pglab: A PostgreSQL Experiments Laboratory

> **Mission:** turn every claim Week 1 taught you into a *reproducible experiment* — anomalies you can trigger on demand, plans you can show, failovers you have timed. **Portfolio pitch:** almost nobody has this repo; it signals depth the way a green LeetCode heatmap never can. It is also your Week 1 knowledge converted from "read it" to "measured it."

**Stack:** Python 3.12+, psycopg 3, pytest, Docker Compose (Postgres ×2 + PgBouncer), matplotlib for charts. **Repo name:** `pglab`. **Effort:** 2 weeks.

---

## Architecture

```
pglab/
├── docker-compose.yml        # primary, replica, pgbouncer
├── pglab/
│   ├── datagen.py            # 10M-row realistic dataset (orders/customers/payments)
│   ├── anomalies/            # each anomaly = a runnable, asserting experiment
│   ├── indexing/             # index experiments + EXPLAIN capture
│   ├── replication/          # lag measurement, failover drill
│   └── bench/                # pooling + isolation-level benchmarks
├── experiments.md            # the log: every run, every number
└── docs/adr/
```

Every experiment follows one shape: `setup() → run_concurrent_transactions() → assert_anomaly_observed()` — two psycopg connections with explicit transaction control, orchestrated with threading barriers so the interleaving is *deterministic*, not lucky.

## Milestones

**M1 — The anomaly suite (Days 2–3).** One asserting test per anomaly: dirty read (show Postgres *won't* exhibit it even at READ UNCOMMITTED — and explain why in the docstring), non-repeatable read, phantom read, lost update, **write skew** (the on-call-doctors scenario, verbatim). Then, for lost update and write skew, *three fixes each*, also as tests: `SELECT FOR UPDATE`, atomic UPDATE (the `F()` idea in raw SQL), and SERIALIZABLE-with-retry (catch SQLSTATE 40001, loop). **Acceptance:** `pytest anomalies/` passes deterministically 20× in a row; each test's docstring states the anomaly's standard definition.

**M2 — Deadlock factory (Day 4).** Produce a deadlock on purpose (two transactions, two rows, opposite order); parse the server error; then prevent it with ordered acquisition; then *detect* it in the wild via `pg_locks` polling. **Acceptance:** a `make deadlock` target that reliably prints the cycle.

**M3 — Index lab (Days 5–6).** On the 10M-row set: measure (with `EXPLAIN (ANALYZE, BUFFERS)` captured to files) — seq scan vs B-tree lookup; composite `(a,b,c)` hit/partial/miss for every prefix pattern (the left-prefix rule as *data*); partial index on a hot status; covering index (Index Only Scan and why `VACUUM` matters to it); the selectivity cliff where the planner correctly refuses your index. Plus the slow-query clinic: 5 planted slow queries (function-wrapped column, implicit cast, OR-across-columns, deep OFFSET, correlated subquery), each with the fix and before/after plans. **Acceptance:** `indexing/RESULTS.md` — a table of every experiment: rows, buffers hit/read, ms.

**M4 — Replication & failover (Days 8–9).** Compose a streaming replica; write a lag probe (write marker on primary, poll replica, chart lag under increasing write load); then the drill: kill the primary under load, promote, **measure the unavailability window and count lost async commits** — the RPO/RTO numbers from Foundations 6, produced by your own hands. **Acceptance:** the failover chart + a paragraph: "what I'd change for production."

**M5 — Pooling & isolation benchmarks (Days 10–11).** 500 concurrent clients vs raw Postgres (watch it die or thrash) vs PgBouncer transaction pooling; then throughput of the same contended workload under RC vs RR vs SERIALIZABLE (count retries — the price of serializability, measured). **Acceptance:** two charts + one sentence each stating the engineering rule the numbers support.

**M6 — The report (Day 12).** Blog post: *"I measured everything Week 1 taught me about Postgres."* Numbers, charts, the three surprises. This is external-feedback bait and the best kind of interview pre-work.

## Concepts exercised (say these out loud while building)

ACID and every isolation level from lived experience · MVCC (watch `xmin`/`xmax` on your own rows: `SELECT xmin, xmax, * FROM t`) · WAL and replication as WAL shipping · deadlock detection · the left-prefix rule · planner statistics and EXPLAIN literacy · connection pooling as a precondition · retry discipline · RPO/RTO.

## Interview stories this buys

"Have you dealt with isolation issues?" → *"I maintain a repo that reproduces all five anomalies deterministically — write skew was the eye-opener; snapshot isolation lets both transactions commit and the invariant still break; I show it with the on-call example and fix it three ways."* · "How do you tune slow queries?" → the clinic, with before/after buffer counts. · "What happens when your primary dies?" → your own measured failover window.

## Stretch

Logical replication + an outbox-reading CDC demo (feeds pypay later); `pg_stat_statements` top-queries dashboard; a LISTEN/NOTIFY mini-queue and *why it's not a real queue*.
