# The Workshop Track — Semester 2: Build, Operate, Break

> **Semester 1 made you able to explain everything. This semester makes the explanations true.** The workshop exists to close the five gaps reading cannot close: building and operating real systems, working in code you didn't write, debugging as a discipline, getting feedback from outside your own head, and handling ambiguity. Every project here is designed to be **pinned on your GitHub profile** and to serve as **living evidence** for the concepts in the reading — each one ends with the interview stories it buys you.

---

## 1. The portfolio (what exists when the semester ends)

| # | Project | One-line pitch | Reading it proves |
|---|---|---|---|
| 1 | **pglab** | A reproducible PostgreSQL experiments lab: every isolation anomaly, index behavior, and failover scenario as runnable code | Week 1, Foundations 4–5 |
| 2 | **storelite** | A storage engine from scratch: append-only log → hash index → B-tree → WAL, with honest benchmarks | Foundations 2/4, Week 6 |
| 3 | **taskforge** | A distributed job scheduler on Postgres: SKIP LOCKED, at-least-once + idempotency, DLQ, backoff, metrics | Weeks 2/4, Foundations 6, Drill 6 |
| 4 | **gatekeeper** | An auth service + API gateway: OIDC login, JWT issuing, RBAC, Redis token-bucket rate limiting — then security-audited against OWASP | Week 7 security, tooling HTTP/TLS |
| 5 | **pypay** ⭐ | *The capstone.* A payment webhook processor + double-entry ledger, DDD/hexagonal, deployed on AWS with Terraform, **operated for 6+ weeks** with SLOs, load tests, chaos drills, and postmortems | Weeks 1–5, 7; Foundations 6; tooling |
| 6 | **fleetpulse** | An IoT telemetry platform: 2,000 simulated MQTT devices, QoS 1 + LWT, hot path (Redis + SSE dashboard) and cold path (Parquet + DuckDB) | tooling MQTT/WebSockets, Week 2 asyncio, Drill 5 |
| 7 | **Open-source contributions** | Merged PRs in real Python projects — the brownfield evidence | the whole corpus, in someone else's code |
| 8 | **The writing shelf** | 6 technical posts (one per project) + design docs and ADRs in every repo | Week 5 practices, staff communication |

**Why these eight:** together they touch every track of the reading — databases, Python concurrency, algorithms-as-engineering, architecture, infra, security, protocols, observability, distributed systems — while being *different enough from each other* that your profile reads as range, not repetition. pypay is deliberately the system your CV already claims experience with: it converts claims into a public artifact.

---

## 2. The rules (what makes these portfolio-grade, not homework)

**Every repo ships with, non-negotiably:**

1. **A README that sells and teaches**: what it is, a screenshot/diagram, quickstart in ≤ 3 commands (`docker compose up` counts), architecture section, and a "design decisions" section linking the ADRs.
2. **CI from day one** (GitHub Actions): lint (ruff), typecheck (mypy), tests on every push. A green badge. *The pipeline is part of the artifact.*
3. **Tests that prove the interesting invariants** — not coverage theater. Each project file names the tests that matter.
4. **At least 3 ADRs** recording real decisions with real trade-offs (`docs/adr/`). You will be asked "walk me through a decision" — these are the receipts.
5. **A design doc written *before* building** (`docs/design.md`) and updated *after* with a "what changed and why" section — the ambiguity-handling rep.
6. **Conventional commits, small PRs to yourself** — review your own PR the next morning before merging; you will be shocked what a night's distance shows you. This is code-review practice with the only reviewer always available.

**The three standing disciplines (weekly, all semester):**

- **Ship Friday**: something demo-able every week, however small. Momentum beats perfection.
- **The AI-pairing protocol**: build with Claude/Copilot deliberately — spec first, generate, *review every line as if a junior wrote it*, and log where it helped and where it lied. One paragraph per week in `docs/ai-log.md`. Fluency with AI tools is now senior table stakes, and the log turns it into an interview story.
- **Feedback hunting**: every project ends *published* — post to r/Python, Hacker News "Show HN", or relevant Discord; the open-source track gets maintainer review by construction. External eyes are the point, not vanity.

---

## 3. The 16-week calendar

> Days are 4–5 h. Day 7 of most weeks is **Ship-and-Write day**: finish the week's milestone, write the log entry, push. The open-source thread (Project 7) runs **every Saturday from W-Week 3**. Full specs: each project's own file.

### W-Week 1 — pglab I: transactions under a microscope

| Day | Work | Material |
|---|---|---|
| 1 | Repo setup ritual (README, CI, compose) + dataset generator (10M rows) | `workshop/01_pglab.md` |
| 2 | Reproduce dirty/non-repeatable/phantom reads as pytest cases | `workshop/01_pglab.md` |
| 3 | Reproduce lost update + write skew; fix each three ways | `workshop/01_pglab.md` |
| 4 | Deadlock factory: produce, detect, prevent | `workshop/01_pglab.md` |
| 5 | Index lab: B-tree, partial, covering — EXPLAIN captures for each | `workshop/01_pglab.md` |
| 6 | Slow-query clinic: 5 planted slow queries, diagnose and fix | `workshop/01_pglab.md` |
| 7 | Ship + write experiment log | `workshop/01_pglab.md` |

### W-Week 2 — pglab II: replication, pooling, and the report

| Day | Work | Material |
|---|---|---|
| 8 | Streaming replication in compose; measure lag under load | `workshop/01_pglab.md` |
| 9 | Failover drill: kill the primary, promote, measure the window | `workshop/01_pglab.md` |
| 10 | PgBouncer: benchmark 500 clients with and without pooling | `workshop/01_pglab.md` |
| 11 | Isolation-level performance benchmark (RC vs RR vs Serializable + retries) | `workshop/01_pglab.md` |
| 12 | Write the report: "Everything I measured about Postgres" (blog post 1) | `workshop/01_pglab.md` |
| 13 | storelite design doc + ADR-001 (log-structured vs page-oriented) | `workshop/02_storelite.md` |
| 14 | Ship + publish the post | `workshop/01_pglab.md` |

### W-Week 3 — storelite I: from append-only log to hash index

| Day | Work | Material |
|---|---|---|
| 15 | Append-only log store: set/get by full scan; crash-safety test harness | `workshop/02_storelite.md` |
| 16 | In-memory hash index over the log (bitcask model) | `workshop/02_storelite.md` |
| 17 | Compaction + tombstones; property-based tests with Hypothesis | `workshop/02_storelite.md` |
| 18 | Binary record format with checksums (struct, CRC, endianness for real) | `workshop/02_storelite.md` |
| 19 | Crash-recovery: torn-write detection, index rebuild | `workshop/02_storelite.md` |
| 20 | Benchmark harness: writes/s, reads/s, recovery time | `workshop/02_storelite.md` |
| 21 | Ship + Saturday: pick open-source target repos | `workshop/07_brownfield_opensource.md` |

### W-Week 4 — storelite II: B-tree, WAL, and honest benchmarks

| Day | Work | Material |
|---|---|---|
| 22 | On-disk B-tree pages: node layout, search | `workshop/02_storelite.md` |
| 23 | B-tree inserts with splits; range scans | `workshop/02_storelite.md` |
| 24 | WAL: log-before-apply, replay on startup | `workshop/02_storelite.md` |
| 25 | Bench: storelite-hash vs storelite-btree vs SQLite — write the honest loss analysis | `workshop/02_storelite.md` |
| 26 | README + architecture diagrams + blog post 2 ("I built a storage engine") | `workshop/02_storelite.md` |
| 27 | Debugging gym session 1 (planted-bug protocol, storelite branch) | `workshop/08_debugging_gym.md` |
| 28 | Ship + publish | `workshop/02_storelite.md` |

### W-Week 5 — taskforge I: the scheduler core

| Day | Work | Material |
|---|---|---|
| 29 | Design doc + schema; SKIP LOCKED claim loop proven under 10 concurrent workers | `workshop/03_taskforge.md` |
| 30 | Worker pool: process-based executor, heartbeats, graceful SIGTERM drain | `workshop/03_taskforge.md` |
| 31 | Retries with exponential backoff + jitter; visibility timeout re-delivery | `workshop/03_taskforge.md` |
| 32 | Idempotency: execution keys, exactly-once *effect* test (kill worker mid-job, prove no double effect) | `workshop/03_taskforge.md` |
| 33 | Cron scheduling: next_fire_at computation, misfire policy | `workshop/03_taskforge.md` |
| 34 | DLQ + poison-pill isolation + redrive CLI | `workshop/03_taskforge.md` |
| 35 | Ship + Saturday open source | `workshop/03_taskforge.md` |

### W-Week 6 — taskforge II: operations and interface

| Day | Work | Material |
|---|---|---|
| 36 | Prometheus metrics: queue depth, lag, per-job p99; Grafana board | `workshop/03_taskforge.md` |
| 37 | Load test: find the ceiling, document the bottleneck, fix one thing, measure again | `workshop/03_taskforge.md` |
| 38 | asyncio variant of the worker (I/O jobs) — compare under mixed load | `workshop/03_taskforge.md` |
| 39 | CLI + minimal web UI (job status, DLQ browser) | `workshop/03_taskforge.md` |
| 40 | Chaos hour: kill -9 workers under load; verify invariants held | `workshop/03_taskforge.md` |
| 41 | README, ADRs, blog post 3 ("At-least-once is a lifestyle") | `workshop/03_taskforge.md` |
| 42 | Ship + publish | `workshop/03_taskforge.md` |

### W-Week 7 — gatekeeper: auth done right

| Day | Work | Material |
|---|---|---|
| 43 | Design doc; user store with argon2id; login + sessions | `workshop/04_gatekeeper.md` |
| 44 | JWT issuing (RS256, JWKS endpoint) + refresh rotation with reuse detection | `workshop/04_gatekeeper.md` |
| 45 | OIDC: "Login with Google/GitHub" — the full code+PKCE dance, hand-rolled once | `workshop/04_gatekeeper.md` |
| 46 | RBAC middleware + tenant scoping; the IDOR test suite | `workshop/04_gatekeeper.md` |
| 47 | Rate limiting: Redis token bucket via Lua; 429 + headers; fail-open/closed flag | `workshop/04_gatekeeper.md` |
| 48 | Reverse-proxy mode: gatekeeper in front of taskforge's UI — SSO for your own tools | `workshop/04_gatekeeper.md` |
| 49 | Ship + Saturday open source | `workshop/04_gatekeeper.md` |

### W-Week 8 — gatekeeper hardening + consolidation

| Day | Work | Material |
|---|---|---|
| 50 | Self-audit against the OWASP checklist — attack your own service, write findings | `workshop/04_gatekeeper.md` |
| 51 | Fix the findings; add security tests that would have caught them | `workshop/04_gatekeeper.md` |
| 52 | Secrets hygiene pass on ALL repos: gitleaks in CI, env → proper config | `workshop/04_gatekeeper.md` |
| 53 | Debugging gym session 2 (race-condition hunt, taskforge branch) | `workshop/08_debugging_gym.md` |
| 54 | Blog post 4 ("I attacked my own auth server") | `workshop/04_gatekeeper.md` |
| 55 | Consolidation: review-queue sweep + re-read weakest reading files | `workshop/00_WORKSHOP_TRACK.md` |
| 56 | Ship + publish | `workshop/04_gatekeeper.md` |

### W-Weeks 9–12 — pypay: the capstone (full specs in its file)

| Week | Theme | Material |
|---|---|---|
| 9 | Domain core: ledger + payment aggregate, hexagonal, 0-I/O tests (days 57–63) | `workshop/05_pypay_capstone.md` |
| 10 | The pipeline: webhook ingestion, outbox, queue, state machine, reconciliation (days 64–70) | `workshop/05_pypay_capstone.md` |
| 11 | To AWS: Terraform, CI/CD with OIDC, staging + prod, first deploy (days 71–77) | `workshop/05_pypay_capstone.md` |
| 12 | Operations: dashboards, SLOs, alerts, load test, chaos drills, postmortem #1, blog post 5 (days 78–84) | `workshop/05_pypay_capstone.md` |

### W-Weeks 13–14 — fleetpulse (pypay now runs in the background — keep it alive)

| Week | Theme | Material |
|---|---|---|
| 13 | Broker + 2,000 async device simulators, QoS 1/LWT/retained, ingestion → Redis hot path (days 85–91) | `workshop/06_fleetpulse.md` |
| 14 | SSE dashboard, offline detection, cold path to Parquet + DuckDB, load-to-failure, blog post 6 (days 92–98) | `workshop/06_fleetpulse.md` |

### W-Week 15 — the brownfield sprint

| Day | Work | Material |
|---|---|---|
| 99–104 | Full week on open source: land the meaty PR; write the codebase-map doc for your target project | `workshop/07_brownfield_opensource.md` |
| 105 | Debugging gym session 3 (memory-leak hunt, fleetpulse branch) | `workshop/08_debugging_gym.md` |

### W-Week 16 — portfolio polish + the evidence harvest

| Day | Work | Material |
|---|---|---|
| 106 | READMEs pass over all repos as if a hiring manager reads only them | `workshop/00_WORKSHOP_TRACK.md` |
| 107 | Pin the six repos; profile README with the portfolio table | `workshop/00_WORKSHOP_TRACK.md` |
| 108 | **Evidence harvest**: rewrite `MY_STORIES.md` — every story now cites a repo, a number, a graph | `projects/06_synthesis_story_bank.md` |
| 109 | Mock interview using ONLY project evidence for every answer | `FINAL_MOCK_INTERVIEW.md` |
| 110 | pypay postmortem #2 + decommission-or-keep decision (write the ADR either way) | `workshop/05_pypay_capstone.md` |
| 111 | Retrospective: the ai-log, the debugging log, what you'd build differently | `workshop/00_WORKSHOP_TRACK.md` |
| 112 | Rest. | `workshop/00_WORKSHOP_TRACK.md` |

---

## 4. How workshop closes each gap (the honest mapping)

| Gap (from the assessment) | Where it's closed |
|---|---|
| Building & operating over time | pypay runs 6+ weeks in AWS with SLOs; taskforge and fleetpulse operated under load |
| Brownfield / reading others' code | open-source thread + sprint (Project 7); the codebase-map deliverable |
| Debugging as practice | debugging gym: planted-bug protocol, 3 formal sessions + every chaos drill |
| External feedback | maintainer reviews on PRs, published posts, Show HN, next-morning self-review ritual |
| Ambiguity & writing | design-doc-first rule, ADRs everywhere, 6 posts, the "what changed and why" sections |
| AI-era competence | the AI-pairing protocol + ai-log in every repo |

**The meta-rule for the whole semester:** *when the project contradicts the reading, the project is right — and writing down why is the most valuable artifact you can produce.*
