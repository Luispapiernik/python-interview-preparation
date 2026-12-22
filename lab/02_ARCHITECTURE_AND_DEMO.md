# Architecture Document, ADRs and the 10-Minute Demo

> Proof P11 is a document: the thing you'll share in an interview so the conversation starts from your design rather than from a blank whiteboard. This chapter gives you the skeleton of `docs/ARCHITECTURE.md`, the ADR template with one ADR written out as an example, and the demo script you'll rehearse until it's automatic.

---

## 1. `docs/ARCHITECTURE.md` — the skeleton

Keep it to 6–10 pages. Diagrams as code (Mermaid) so they're versioned with the repo.

```markdown
# pypay — Architecture

## 1. Context and goals                       (half a page)
What it is, who uses it (merchants via API), what it guarantees.
Non-goals: real card data, multi-currency FX, a real acquirer integration.

## 2. Quality attributes, with numbers          (the most important section)
| Attribute     | Target                                            | How it's verified |
| Correctness   | No double effects; books always balance           | P1–P4, P7        |
| Latency       | Authorization p99 < 800 ms excl. acquirer time     | P9, k6 report    |
| Durability    | No committed payment event lost on crash           | P4               |
| Recoverability| Unknown outcomes resolved < 60 s; zero orphan holds| P5               |
| Operability   | Every alert has a runbook; MTTD < 5 min            | P9               |

## 3. System context and containers (C4 levels 1–2)
Mermaid diagrams: actors, the API, workers, Postgres, RabbitMQ, mocks.

## 4. Domain model
Ubiquitous language: authorization, capture, void, reversal, refund, journal entry, posting.
Payment state machine (diagram + transition table). Ledger accounts and the postings of each operation.

## 5. Key flows (sequence diagrams)
Authorize (incl. timeout → unknown → reversal) · Capture · Refund · Webhook delivery · Reconciliation.

## 6. Data model
Tables, keys, constraints — and which invariant each constraint enforces.

## 7. Consistency and failure model
Where we're ACID, where we're eventually consistent, and why.
The failure table: for each component — what happens if it dies, slows, or duplicates.

## 8. Observability
SLIs/SLOs, alerts, dashboards, trace propagation, log fields.

## 9. Security
No PAN storage; HMAC webhooks; secrets handling; least-privilege DB roles.

## 10. Decisions
Index of ADRs with one-line summaries.

## 11. What I'd do next / known limitations
Honest list. This section is what interviewers read most carefully.
```

### The failure table — write it, it's the strongest page

| Component | Dies | Slows | Duplicates / reorders |
|---|---|---|---|
| API | Client retries with idempotency key (P2) | Timeouts → client retry; SLO burns | — |
| Relay | Unpublished rows wait; lag alert (P4) | Outbox lag SLO | Republish → consumers dedupe |
| RabbitMQ | Relay retries publish; quorum queues | Backpressure via prefetch | At-least-once → idempotent consumers |
| Acquirer | Authorization → `unknown` → reversal (P5) | Latency alert (P9) | Inbox dedupe (P3) |
| Merchant endpoint | Retries → DLQ → replay (P6) | Backoff | Merchants must dedupe on event id |
| Postgres | Everything stops safely; nothing half-written | Pool saturation alert | — |

---

## 2. ADRs

### Template

```markdown
# ADR-NNN: <decision in one line>

Status: Proposed | Accepted | Superseded by ADR-MMM
Date: YYYY-MM-DD

## Context
What forces are at play? What did we measure? Constraints.

## Decision
What we chose, precisely.

## Alternatives considered
- Option A — why not
- Option B — why not

## Consequences
Positive:
Negative:   ← mandatory; an ADR with no downsides isn't honest
Follow-ups:
```

### Example — ADR-003, written as you'll write it after P1

```markdown
# ADR-003: Use a guarded atomic UPDATE for capture concurrency

Status: Accepted · Date: 2026-12-08

## Context
Captures against one authorization can arrive concurrently (merchant retries, split shipments).
The invariant captured ≤ authorized must hold. P1 measured three mechanisms at 10/50/200
concurrent clients on one payment (Postgres 17, Read Committed, local Docker):

| Mechanism            | 200 clients: throughput | p99    | retries |
| SELECT … FOR UPDATE  | <fill>                  | <fill> | 0       |
| Optimistic version   | <fill>                  | <fill> | <fill>  |
| Guarded atomic UPDATE| <fill>                  | <fill> | 0       |

## Decision
Capture uses a single conditional UPDATE … WHERE captured + :amt <= authorized RETURNING.
No row returned → reject with 409/422 depending on status.

## Alternatives considered
- Pessimistic row lock: correct, but holds the lock across a Python round trip; lowest throughput.
- Optimistic version column: good under low contention; retries explode on a hot payment.

## Consequences
Positive: one statement, shortest lock hold, no retry logic, invariant also checked by a CHECK constraint.
Negative: the business rule now lives partly in SQL as well as the domain — two places to keep in sync;
          the error is less descriptive, so the API re-reads the row to explain the rejection.
Follow-ups: if capture rules grow (e.g. per-merchant over-capture tolerance), revisit with a row lock.
```

### The ADRs to write (from `00_THE_LAB.md` §4)

001 modular monolith · 002 money representation · 003 capture concurrency · 004 idempotency storage · 005 ledger model · 006 outbox relay · 007 RabbitMQ transport · 008 webhook retry scheduling · 009 isolation levels · 010 sync vs async API · 011 partitioning.

---

## 3. The 10-minute demo — rehearse it until it's automatic

Use it when an interviewer says *"tell me about something you built"* or in a dedicated portfolio round. Share your screen with the repo, the terminal and Grafana open.

| Min | Show | Say |
|---|---|---|
| 0–1 | README diagram | "A small payment and ledger platform. Its purpose is to prove guarantees under failure, so the interesting part is the failure tests, not the CRUD." |
| 1–2 | Domain core | "The domain is pure Python — money as integer minor units, the payment state machine, a double-entry ledger. These tests run in under a second with no containers, and import-linter stops anyone importing infrastructure into it." |
| 2–4 | `make prove` running | "Each line injects a failure: 200 concurrent captures, 50 duplicate requests, kills during load, lost acquirer responses. Every invariant holds." Pause on P4 and P5. |
| 4–6 | P5 in detail + sequence diagram | "This is the hardest state in card payments: the acquirer approved, the response was lost. We go to `unknown`, a reversal goes out referencing the original, and the acquirer reports zero orphaned holds." |
| 6–7 | ADR-003 table | "I measured three ways to make captures safe; the guarded atomic UPDATE won under contention. Here's the trade-off I accepted." |
| 7–8 | EXPLAIN before/after | "Ten million postings: sequential scan to index-only scan, then balance snapshots for constant time." |
| 8–9 | Grafana during the latency fault + runbook | "Burn-rate alert fired after three minutes; the trace showed the acquirer span; the runbook pointed straight at it." |
| 9–10 | ARCHITECTURE.md §11 | "What I'd do next, and the limitations I know about." **Then stop and ask what they'd like to dig into.** |

> 🎯 **Ending with known limitations and a question is deliberate.** It hands the interviewer control, and it leads them to the parts you've prepared most deeply instead of the parts you haven't.

### Short versions

- **30 seconds:** "I built a payment-and-ledger platform as a lab for reliability: concurrent captures, idempotency, an outbox that survives crashes, timeout reversals for lost acquirer responses, webhook retries with a DLQ, and reconciliation against a Swiss bank statement. Every guarantee has an automated failure test, and there's an architecture document with the decisions and trade-offs."
- **2 minutes:** the 30-second version + P5 in detail + one ADR trade-off + one number from P8.

---

## Self-check

1. Which section of the architecture document matters most, and why does it have numbers?
2. Fill in the failure table from memory for the relay and the acquirer.
3. What makes an ADR honest?
4. Give the demo's 30-second version without notes.
5. Why does the demo end with limitations and a question?
