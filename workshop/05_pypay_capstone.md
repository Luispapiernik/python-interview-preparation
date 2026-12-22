# Workshop Project 5 ⭐ — pypay: The Capstone (Build · Operate · Break)

> 🔁 **Superseded for the February timeline by `lab/00_THE_LAB.md`** — the same system, reshaped around eleven automated failure proofs (`lab/01_PROOFS.md`), real card-payment semantics including timeout reversals, and a Swiss reconciliation against camt.053. Keep this page for the longer AWS-operations ideas (weeks 11–12 below), which the lab treats as optional.

> **Mission:** build the system your CV already claims — a payment webhook processor with a double-entry ledger — as a DDD/hexagonal application, deploy it to AWS with your own Terraform, and then **operate it for six weeks**: SLOs, dashboards, load tests, chaos drills, and real postmortems. This is the project that fixes the single biggest gap in the whole program — *you have never lived with the consequences of your own architecture over time.* **Portfolio pitch:** the flagship. Everything else on your profile is a strong component; pypay is a system that runs, breaks, and gets better under your operation — the closest thing to job experience a portfolio can hold.

**Stack:** Python (FastAPI + a clean domain core), Postgres, Redis, SQS (or taskforge as the queue — your call, ADR it), Terraform, AWS (ECS Fargate or Lambda — ADR it), GitHub Actions with OIDC, OpenTelemetry + CloudWatch/Grafana, locust. **Repo name:** `pypay`. **Effort:** 4 weeks to build+deploy, then it runs in the background through fleetpulse and the brownfield weeks — **operated ≥ 6 weeks total.**

> ⚠️ It processes *simulated* payments from a mock provider you also write — no real money, no real PAN data. That's not a limitation; keeping card data out of scope by tokenizing at a boundary *is the PCI answer*, and you'll have built it.

---

## The system

```
mock-provider ──signed webhook──▶ [ingest adapter] ──▶ verify HMAC (constant-time)
                                        │ persist raw event + 200 fast
                                        ▼
                                   [outbox] ──relay──▶ queue ──▶ [processor]
                                                                    │ state machine
                                                                    │ idempotency key (unique)
                                                                    ▼
                                              DOMAIN CORE (no I/O, no framework)
                                              Payment aggregate · Money VO · Ledger (double-entry)
                                                                    │ domain events
                                                                    ▼
                                       [reconciliation job] ⇄ provider report (daily)
```

## Week 9 — The domain core, hexagonal, zero I/O (Days 57–63)

**Design doc first (Day 57)** — `docs/design.md`: bounded contexts, the aggregate boundaries, the ports. Write it *before* code; update it after with "what changed."

Build the core with **no database, no framework, no network** in the domain package (enforce with import-linter in CI — the fitness function is a commit):

- **`Money` value object** — Foundations 2's rule made structural: integer minor units, currency, no float ever, illegal operations (adding currencies) unrepresentable.
- **Ledger** — double-entry: every transaction is balanced debits and credits; the invariant "the books always balance" is enforced in the aggregate and tested exhaustively. (This teaches you *why* accounting is double-entry — it's a checksum on money.)
- **Payment aggregate** — the state machine: authorized → captured → settled, with void/refund/reversal transitions; invariants like "captured ≤ authorized" enforced at the root; the merchant-daily-total deliberately a *different* aggregate (Week 5's exact lesson, now yours).
- **Ports** defined by the domain: `PaymentRepository`, `EventPublisher`, `Clock`.

**Acceptance:** the domain test suite runs in < 1 second with no containers — the "18 tests, zero I/O, ~30ms" claim from your CV, now literally true and public. This suite is the argument.

## Week 10 — The pipeline and its guarantees (Days 64–70)

- **Ingest adapter**: verify HMAC signature constant-time, persist the raw event, return 200 *before* any business work (the self-inflicted-retry lesson, coded).
- **Outbox pattern**: state change + event in one transaction; a relay ships to the queue — the dual-write problem closed, from pglab's CDC stretch if you did it.
- **Processor**: idempotency key under a unique constraint in the effect's transaction; the state machine rejects illegal/out-of-order transitions (park-and-retry or fetch authoritative state).
- **Reconciliation job**: nightly, compare internal ledger against the mock provider's report; surface discrepancies — the safety net that says "I've run payments," not "I've read about them."
- **The invariant test battery**: replay the same webhook 100×, out of order, delayed — the ledger stays balanced and every effect is once. **Acceptance:** a `make chaos-webhooks` target that fires a nasty event stream and asserts the books balance after.

## Week 11 — To AWS, for real (Days 71–77)

- **Terraform** (`infra/`): VPC with private subnets, RDS Postgres, ElastiCache/Redis, the queue, the compute (Fargate service or Lambda), IAM roles (least privilege — each service's role grants exactly its actions), Secrets Manager, security groups. Remote state in S3 + lock table. **You will hit the `count`-vs-`for_each` trap; document it in an ADR.**
- **CI/CD** (GitHub Actions): lint/type/test → build image → **OIDC-assume a deploy role** (no stored AWS keys — Week 7's arc, shipped) → apply to staging → smoke test → manual gate → prod. Actions pinned to SHAs.
- **Two environments**, expand/contract migrations (a schema change deployed with zero downtime, on purpose, and written up).
- **First production deploy (Day 77).** The moment the reading becomes real.

**Acceptance:** `terraform apply` from clean stands the whole system up; a documented rollback works; the pipeline deploys on green.

## Week 12 — Operate it, break it, learn (Days 78–84)

This week is the point of the entire program. **You now run a production system.**

- **Observability**: OpenTelemetry traces across ingest→queue→processor; the three signals dashboards (p99 per endpoint, error rate by class, queue lag) + a business metric (payments settled/min).
- **SLOs**: define them (e.g., 99.9% of webhooks processed < 5 s), wire **burn-rate alerts** to your phone, compute the error budget. Live with being paged.
- **Load test to failure** (locust): find the ceiling, read it off the dashboards, form a hypothesis, fix one thing, re-test — the before/after with graphs.
- **Chaos drills**: kill the processor mid-stream (idempotency holds?); fail over RDS (measure the window — pglab's drill, now in your own cloud); saturate Redis (stampede guard?); revoke the queue's IAM permission (does it fail safe and alert?). Each drill → a note: hypothesis, result, what you changed.
- **Postmortem #1 (blameless)**: pick the worst thing that happened during operation and write the real document — timeline, contributing causes, systemic fixes, action items. This is a staff-level artifact.
- **Blog post 5**: *"I ran a payment system for six weeks — here's what broke."*

**Then keep it alive** through W-Weeks 13–15 (it's the background system while you build fleetpulse), and in W-Week 16: **postmortem #2**, the cost review (what did six weeks of AWS cost, and what would you change — cost as a design input, the missing competency), and a decommission-or-keep ADR.

## Concepts exercised (nearly the whole corpus)

DDD strategic + tactical (bounded contexts, aggregates, value objects, domain events, ubiquitous language) · hexagonal architecture enforced by a fitness function · Money/decimal/double-entry · idempotency + outbox + state machine + reconciliation (exactly-once effect, fully) · webhooks, HMAC, constant-time · Terraform, IAM least privilege, OIDC CI/CD, expand/contract migrations · SLI/SLO/error budget/burn-rate · distributed tracing, the three signals · load testing, chaos engineering, blameless postmortems · CAP/consistency choices per entity · cloud cost awareness.

## Interview stories this buys (most of your answers, now)

Nearly every behavioral and technical prompt routes here: "tell me about a system you built and operated," "a production incident," "how you handle idempotency," "your experience with DDD/hexagonal" (no longer a CV *claim* — a public repo), "how you deploy safely," "how you know a system is healthy," "a decision you'd make differently" (the postmortems and ADRs are full of them). The Day 84 and Day 106 mocks should route *every* answer to pypay evidence at least once.

## The rule that makes this worth 4× the effort

**Operate it long enough to be surprised.** A system you deployed and immediately tore down teaches deployment. A system you *lived with* teaches operations, and operations is the half of senior engineering that no reading in Semester 1 could give you.
