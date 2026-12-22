# The Lab: pypay — a Small, Carefully Engineered Payment-and-Ledger Platform

> **Your proposal was the right one.** A payment-and-ledger platform with synthetic data and a simulated provider is the best showcase you can build: it's the domain you already work in, it's what Swiss payment companies hire for, and it exercises nearly every topic in this hub. It's also almost exactly what `workshop/05_pypay_capstone.md` already specified, so this chapter **replaces that plan** with a version shaped for your February deadline and for your interviews.
>
> **My suggestions on top of your proposal — three changes:**
>
> 1. **Make the failures the product.** Each property you listed becomes a *proof*: an automated test that injects the failure and asserts the invariant. `make prove` runs all of them and prints green. That's your interview demo — not slides, a terminal.
> 2. **Model real card-payment semantics** — authorize, capture, void, refund, and the *unknown outcome* resolved by a timeout reversal — instead of generic "payments". It anchors the lab in your Bold work and lets you talk about it with authority.
> 3. **Add a Swiss piece** — CHF, and reconciliation against an ISO 20022 **camt.053** bank statement. A Swiss interviewer sees their own world in your repo.

---

## 1. Why this project (and not something else)

| Alternative | Why not |
|---|---|
| A generic CRUD/e-commerce app | Shows nothing that's hard |
| A Kafka-centred event platform | Too big for ten weeks; the infrastructure would swallow the domain |
| A trading / order-matching engine | Impressive, but disconnected from your experience — every answer becomes theoretical |
| A ledger library only | Too narrow — no concurrency across services, no operations story |
| **Payments + ledger (your proposal)** | **Your domain, the employers' domain, and a natural home for concurrency, persistence, messaging, reliability, deployment and architecture decisions** |

**The goal is not a large codebase.** Expect a few thousand lines of Python. The value is in the guarantees, the evidence that they hold, and the document that explains every trade-off.

---

## 2. The system

```
                       ┌──────────────────────────── pypay ─────────────────────────────┐
  merchant client ──▶  │  API (FastAPI)                                                 │
  (k6 / curl)          │   POST /payments (authorize) · /capture · /void · /refunds     │
                       │   Idempotency-Key on every write                                │
                       │          │                                                      │
                       │          ▼  one DB transaction                                  │
                       │   DOMAIN CORE (pure Python, no I/O)                             │
                       │   Money · Payment aggregate (state machine) · Ledger (2-entry) │
                       │          │ state + journal entries + OUTBOX rows                │
                       │          ▼                                                      │
                       │   PostgreSQL ── outbox ──▶ relay ──▶ RabbitMQ ──▶ webhook       │
                       │       ▲                                         dispatcher ──┼──▶ mock merchant
                       │       │                                       (retries, DLQ) │     (fails on demand)
                       │   inbox (provider events, unique event_id)                    │
                       │       ▲                                                        │
                       │   reversal worker · reconciler (settlement report + camt.053) │
                       └───────┼────────────────────────────────────────┼──────────────┘
                               │ HTTP (via toxiproxy: latency, timeouts, drops)
                               ▼
                        mock acquirer ── ISO-8583-flavoured JSON (MTI, STAN, RRN, code 39)
                        approves / declines / times out / sends duplicate & out-of-order callbacks
                        produces a daily settlement report
```

### Components

| Component | Responsibility | CV/hub topic it exercises |
|---|---|---|
| **API** | Payment commands, idempotency, validation, cursor pagination | FastAPI internals, HTTP semantics, idempotency |
| **Domain core** | `Money`, `Payment` state machine, double-entry `Ledger` — zero I/O | DDD, hexagonal, value objects, aggregates |
| **PostgreSQL** | State, journal, outbox, inbox, idempotency records | Isolation, locking, indexes, partitioning, EXPLAIN |
| **Outbox relay** | Ships committed events to RabbitMQ; `FOR UPDATE SKIP LOCKED` | Dual-write problem, at-least-once |
| **RabbitMQ** | Transport between relay and webhook workers | **Refreshes your CV claim** (exchanges, acks, prefetch, DLX) |
| **Webhook dispatcher** | HMAC-signed delivery, exponential backoff + jitter, DLQ, replay | Your Bold webhook work |
| **Reversal worker** | Resolves *unknown* authorizations | Card payments §4 — the timeout reversal |
| **Reconciler** | Three-way match: ledger vs acquirer settlement vs camt.053 | Swiss payments, ISO 20022 |
| **Mock acquirer** | Configurable approve/decline/timeout/duplicate/out-of-order | ISO 8583 vocabulary, failure injection |
| **Mock merchant** | Webhook receiver that fails on demand | Retry/DLQ proofs |
| **Toxiproxy** | Network faults between pypay and the acquirer | Chaos engineering |
| **Observability** | OpenTelemetry traces, Prometheus metrics, Grafana, structured logs, SLO burn-rate alerts | Observability chapter |

---

## 3. The proofs — your list, sharpened

Each proof has a **failure it injects**, an **invariant it asserts**, and **evidence it leaves behind** (a test, a graph, an EXPLAIN plan). Full specifications are in `01_PROOFS.md`.

| # | Your words | The proof |
|---|---|---|
| **P1** | Correct handling of concurrent requests | 200 concurrent partial captures on one authorization: total captured never exceeds the authorized amount; the ledger balances |
| **P2** | Idempotency | The same `Idempotency-Key` sent 50× concurrently produces one effect and 50 identical responses; same key with a different body → `422` |
| **P3** | Duplicate-event protection | The acquirer sends each callback 10×, some out of order: each event is applied exactly once and the final state is correct |
| **P4** | Transactional outbox and recovery after crashes | `kill -9` the API and the relay at random points under load: every committed change produces its event, no event exists for rolled-back work |
| **P5** | *(added)* The unknown outcome | The acquirer approves but the response is lost: the payment enters `unknown`, the reversal worker resolves it, no hold is left orphaned |
| **P6** | Reliable webhook retries and dead-letter handling | Merchant endpoint fails 5× then recovers → delivered once on the backoff schedule; a permanently failing endpoint → DLQ, alert, replay works |
| **P7** | *(added)* Ledger invariants | Property-based tests over random operation sequences: every journal entry sums to zero; captured ≤ authorized; balances match the postings |
| **P8** | Database query optimization | With ~10M postings seeded: balance and statement queries meet their latency target; before/after `EXPLAIN (ANALYZE, BUFFERS)` committed |
| **P9** | Instrumentation, alerting and operational debugging | Inject 2 s acquirer latency: the burn-rate alert fires, the trace shows the slow span, the runbook leads to the cause |
| **P10** | *(added)* Reconciliation | Inject breaks (missing settlement, amount mismatch, cut-off, duplicate): the reconciler classifies every one |
| **P11** | An architecture document explaining every major trade-off | `docs/ARCHITECTURE.md` + ADRs, each with alternatives and negative consequences (`02_ARCHITECTURE_AND_DEMO.md`) |

---

## 4. Key design decisions (write each as an ADR)

| ADR | Decision to make | My recommended starting point | Why it's interesting |
|---|---|---|---|
| 001 | Architecture style | **Modular monolith**, hexagonal, one deployable API + worker processes | Lets you argue *against* microservices with evidence |
| 002 | Money representation | Integer minor units + ISO 4217 currency in a frozen value object | `foundations/02_data_representation.md` |
| 003 | Concurrency control for captures | Try **both** `SELECT … FOR UPDATE` and an optimistic `version` column behind a flag; measure | You get numbers for the classic trade-off |
| 004 | Idempotency storage | Postgres table, unique `(merchant_id, key)`, request hash, stored response, in-progress marker | The concurrent-duplicate edge case |
| 005 | Ledger model | Append-only journal entries + postings; balances derived, plus a periodic snapshot for speed | Double-entry as a checksum on money |
| 006 | Outbox relay | Polling with `FOR UPDATE SKIP LOCKED`; Debezium/logical decoding rejected for now | Simplicity vs latency |
| 007 | Transport to workers | RabbitMQ (quorum queues, manual acks, DLX) | Refreshes your CV; compare with Postgres-only |
| 008 | Webhook retry scheduling | DB-scheduled `next_attempt_at` (durable, queryable) vs broker delays | Observability of retries |
| 009 | Isolation level | Read Committed + explicit row locks, Serializable for the reconciler's checks | Week 1, used for real |
| 010 | Sync vs async API | Start with sync endpoints + psycopg 3 in the threadpool; measure before going async | `tooling/08_fastapi_api_design.md` |
| 011 | Partitioning | Postings partitioned by month once seeding proves the need | P8 evidence decides |

---

## 5. Stack

Python 3.13 · **uv** · FastAPI · SQLAlchemy 2.0 (Core for the locking-sensitive paths) · psycopg 3 · PostgreSQL 17 · RabbitMQ 4 (pika or aio-pika) · Docker Compose · Toxiproxy · OpenTelemetry · Prometheus · Grafana · Jaeger or Tempo · k6 · pytest + **hypothesis** · ruff · mypy (strict on `domain/`) · import-linter · GitHub Actions. **Optional final milestone:** Terraform to AWS (ECS Fargate + RDS) with OIDC from GitHub Actions.

---

## 6. Repository layout

```
pypay/
├── Makefile                 up · test · prove · load · chaos · seed · lint
├── docker-compose.yml       postgres · rabbitmq · toxiproxy · api · relay · dispatcher
│                            reversal-worker · reconciler · mock-acquirer · mock-merchant
│                            otel-collector · prometheus · grafana · jaeger
├── docs/
│   ├── ARCHITECTURE.md      the document you'll walk interviewers through
│   ├── adr/                 0001-…md onwards
│   ├── runbooks/            one per alert
│   └── evidence/            EXPLAIN plans, load-test reports, dashboard screenshots
├── src/pypay/
│   ├── domain/              money.py · payment.py · ledger.py · events.py · ports.py   (no I/O)
│   ├── application/         commands.py · services.py · unit_of_work.py
│   ├── adapters/            postgres/ · acquirer/ · rabbitmq/ · webhooks/ · clock.py
│   └── entrypoints/         api.py · relay.py · dispatcher.py · reversal_worker.py · reconciler.py
├── services/
│   ├── mock_acquirer/       failure modes via an admin endpoint
│   └── mock_merchant/
├── tests/
│   ├── unit/                domain only, < 1 s, no containers
│   ├── integration/         real Postgres via testcontainers
│   └── proofs/              p01_concurrency.py … p10_reconciliation.py
├── load/                    k6 scripts
└── ops/                     grafana dashboards · prometheus rules · toxiproxy config
```

---

## 7. Milestones — fitted to the Bern Sprint

| Week | Milestone | Proofs done | Evidence to commit | Practice day that feeds it |
|---|---|---|---|---|
| **1** | Repo, CI skeleton, domain core with zero-I/O tests, ADR 001–002, compose with Postgres | — | Domain suite < 1 s | P0.1 Money, P0.2 Unknown outcome |
| **2** | API + Postgres + idempotency + concurrency control | **P1, P2** | Throughput/conflict numbers per strategy (ADR 003, 004) | P1.1 Lose money, P1.2 Concurrent duplicate |
| **3** | Mock acquirer, unknown outcome + reversal worker, inbound callbacks + inbox | **P3, P5** | Proof logs; disagreement count = 0 | P2.1 Three clients, P10.1 Unknown outcome |
| **4** | Outbox + relay + RabbitMQ + webhook dispatcher + DLQ + replay | **P4, P6** | Crash-test log; retry timeline | P4.1 Outbox under kill -9, P8.1 Terminal link |
| **5** | Ledger property tests; aggregates and hexagonal layout enforced | **P7** | Shrunk counterexample; import-linter in CI | P5.1 Aggregates, P5.2 Hexagonal core |
| **6** | Observability, SLOs, burn-rate alerts, runbooks; seed 10M postings; query optimisation; load | **P8, P9** | Grafana screenshots, EXPLAIN before/after, capacity statement, game-day postmortem | P1.3 Slow queries, P9.1 Knee, P9.2 Game day |
| **7** | `make prove`, ARCHITECTURE.md final, README, demo rehearsal | **P11** | 10-minute demo recording | P7.1 Secure the API, P7.2 Design doc |
| **8** | Reconciler with settlement report + camt.053; *(optional)* Terraform to AWS, OIDC deploy | **P10** | Recon report on injected breaks; cost note | P6.1 Recon engine, P10.2 Recon job |

**How practice and lab connect:** practice-day projects (`practice/`) are standalone experiments where you build the wrong way first and measure; the lab gets only the winning decision, ported within 48 hours with an ADR that quotes the numbers. That keeps pypay clean and makes every ADR evidence-based.

**Pace:** ~1.5 h/day on the lab on study days, plus one practice day a week whose winners you port in; the rest goes to theory, drills and applications. The lab *is* your revision: every proof forces you through a chapter of this hub.

---

## 8. Definition of done

- [ ] `make up && make prove` from a clean clone prints every proof green.
- [ ] Domain tests run in under a second with no containers; import-linter enforces the dependency rule in CI.
- [ ] Every ADR lists alternatives and **negative** consequences.
- [ ] Each alert has a runbook; each proof has committed evidence.
- [ ] No real card data anywhere — synthetic PANs that fail the Luhn check, or tokens only.
- [ ] README opens with a 30-second summary, a diagram, and "how to run the proofs."
- [ ] You can give the 10-minute demo (`02_ARCHITECTURE_AND_DEMO.md` §3) without notes.

---

## 9. How it maps to interview questions

| They ask… | You answer from… |
|---|---|
| "Tell me about a system you designed" | The whole lab — ARCHITECTURE.md |
| "How do you handle concurrency?" | P1 and ADR 003, with numbers |
| "How do you make an API idempotent?" | P2 and the concurrent-duplicate edge case |
| "Explain the outbox pattern" | P4 — and the crash log that proves it |
| "What happens when a downstream times out?" | P5 — the unknown state and reversals |
| "How do you debug production?" | P9 — the alert, the trace, the runbook |
| "How do you optimise a slow query?" | P8 — the EXPLAIN before/after |
| "Monolith or microservices?" | ADR 001 |
| "What would you do differently?" | The negative-consequences sections of your ADRs |

---

## Self-check

1. In one sentence: why payments + ledger rather than any other showcase?
2. What are the three changes to the original proposal, and why each?
3. Name the eleven proofs from memory.
4. Which components exist only to inject failures?
5. Which ADRs are deliberately set up to produce numbers rather than opinions?
6. What does "done" mean for the lab?
