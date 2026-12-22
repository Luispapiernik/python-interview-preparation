# Architecture Document, ADRs and the 10-Minute Demo

> Proof P11 is a document: the thing you'll share in an interview so the conversation starts from your design rather than from a blank whiteboard. This chapter gives you the skeleton of `docs/ARCHITECTURE.md`, the ADR template with one ADR written out as an example, and the demo script you'll rehearse until it's automatic.

**Prerequisites.** The proofs of `lab/01_PROOFS.md` that you have finished, with their numbers in `docs/evidence/`. Write each part when its proof is green, not all in week 7. The theory behind the documents is in `week5_architecture/06_architecture_practices.md`: quality attributes (§1), ADRs (§2), diagrams (§6).

**In this chapter:** §1 the document, §2 the decision records, §3 the demo.

---

## 1. `docs/ARCHITECTURE.md` — the skeleton

**Why write it at all?** In an interview you have five minutes to transfer a system from your head into somebody else's. A document forces you to find the order in which it can be understood. And the empty places show you what you haven't decided yet.

**Who reads it?** An engineer who will interview you tomorrow and has fifteen minutes. So every claim needs a number, a test or a link. "The system is scalable" says nothing. "120 authorizations per second at p99 < 800 ms on one laptop, limited by the database pool, see the load report" can be discussed.

Keep it to 6–10 pages. Write the diagrams as code: *Mermaid* is a text language for diagrams that GitHub draws directly when it stands in a code block with the language name `mermaid`. So the diagrams are versioned with the repo and change in the same commit as the code.

```markdown
# pypay — Architecture

## 1. Context and goals                       (half a page)
What it is, who uses it (merchants via API), what it guarantees.
Non-goals: real card data, multi-currency FX, a real acquirer integration.

## 2. Quality attributes, with numbers          (the most important section)
| Attribute     | Target                                            | How it's verified |
| Correctness   | No double effects; books always balance           | P1–P4, P7        |
| Latency       | 99.5% of authorizations < 800 ms incl. acquirer    | P9, k6 report    |
| Durability    | No committed payment event lost on crash           | P4               |
| Recoverability| Unknown outcomes resolved < 60 s; zero orphan holds| P5               |
| Operability   | Every alert has a runbook; fault to alert < 5 min  | P9               |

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

### How to fill the sections

| Section | Where the content comes from | A common mistake |
|---|---|---|
| 1 Context | `lab/00_THE_LAB.md` §1 and §2.1 | No non-goals. Then every reader asks for FX and fraud detection |
| 2 Quality attributes | The invariants and targets of the proofs | Words instead of numbers |
| 3 Containers | Your `docker-compose.yml`: each service is one box | One diagram with everything in it. Make two, for two levels |
| 4 Domain model | The transition table and the postings in `lab/01_PROOFS.md`, "The core schema" | Class diagrams. Nobody needs them |
| 5 Key flows | One sequence diagram per flow, with the failure included | Only the happy path |
| 6 Data model | The migrations | Listing columns instead of rules |
| 7 Failure model | The table below | Leaving out what happens to work in progress |
| 8 Observability | P9 | Listing tools instead of questions they answer |
| 9 Security | See below | "We use HTTPS" |
| 10 Decisions | The ADR titles | – |
| 11 Limitations | The simplifications you made on purpose | Hiding them |

**C4** in section 3 is a way to draw a system at four zoom levels. Level 1, the *context*, shows your system as one box with its users and partners. Level 2, the *containers*, shows the programs and databases that run separately. (A C4 container is not a Docker container, although here they happen to match.) Two levels are enough.

**A sequence diagram for section 5, as an example.** This is Mermaid source. Put it in the document in a `mermaid` block:

```text
sequenceDiagram
    participant M as Merchant
    participant A as API
    participant D as PostgreSQL
    participant Q as Acquirer
    participant W as Reversal worker
    M->>A: POST /payments (Idempotency-Key)
    A->>D: tx 1: claim key, payment authorizing, STAN
    A->>Q: 0100 authorization
    Q--xA: 0110 approved (answer lost)
    Note over A: timeout after 5 s
    A->>D: tx 2: unknown + reversal row
    A-->>M: 202 unknown
    W->>D: take due reversal
    W->>Q: 0420 reversal (original STAN)
    Q-->>W: 0430 confirmed
    W->>D: reversed + outbox row
```

`->>` is a call, `-->>` an answer, `--x` a message that is lost. `participant X as Name` gives a short name to a column. Check the result in the preview on GitHub or in your editor.

**Section 6, tables with the rule that each one protects.** This form is more useful than a list of columns:

| Constraint | Invariant |
|---|---|
| `CHECK (captured_minor <= authorized_minor)` | Never take more than the customer agreed to |
| Deferred trigger `postings_balanced` | Every journal entry sums to zero in each currency |
| `journal_entries.reference UNIQUE` | One cause is booked once |
| Primary key of `idempotency_keys` | One logical request has one effect |
| Primary key of `inbox` | One provider event is applied once |
| Primary key of `reversals` | At most one reversal per payment |

**Section 9, what to say about security.** Each point needs a sentence about *how*:

- **Card data:** the system never sees a card number. The merchant sends a token or nothing. So the system stays mostly outside the scope of PCI DSS, the security standard for card data (`domain/01_card_payments.md` §6).
- **Authentication:** API keys per merchant, stored as a hash. Every query filters by merchant, so nobody can read the payment of somebody else by guessing an id (project P7.1).
- **Webhooks:** HMAC signature over timestamp and body.
- **Secrets:** environment variables in Compose, a secrets manager in the cloud, never in Git.
- **Database roles:** the application connects as a role that doesn't own the tables. It can't disable the balance trigger, and it can only *add* to the ledger:

```sql
CREATE ROLE pypay_app LOGIN PASSWORD 'change-me';
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pypay_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO pypay_app;
REVOKE UPDATE, DELETE ON journal_entries, postings FROM pypay_app;
```

To check it, connect as `pypay_app` and try `DELETE FROM postings;`. The expected answer is `ERROR:  permission denied for table postings`. A mistake in the ledger is corrected with a new, opposite entry.

### The failure table — write it, it's the strongest page

"What happens if X dies?" is the most common question about any architecture. Answer it for each component before it is asked. Three columns, because the three faults need different protection: *dead* is noticed at once, *slow* occupies your threads, *duplicated* damages data silently.

| Component | Dies | Slows | Duplicates / reorders |
|---|---|---|---|
| API | Client retries with idempotency key (P2); an interrupted authorization is swept to `unknown` and reversed (P5) | Timeouts → client retry; SLO burns | — |
| Relay | Unpublished rows wait; lag alert (P4) | Outbox lag SLO | Republish → consumers dedupe |
| RabbitMQ | The outbox grows, nothing is lost, webhooks arrive late; relay retries publish | Backpressure via prefetch | At-least-once → idempotent consumers |
| Acquirer | Authorization → `unknown` → reversal (P5) | Latency alert (P9) | Inbox dedupe (P3) |
| Merchant endpoint | Retries → DLQ → replay (P6) | Backoff | Merchants must dedupe on event id |
| Reversal worker | Rows wait in `reversals`; alert on the age of the oldest `unknown` payment | Holds stay longer | A second reversal changes nothing |
| Postgres | Everything stops safely; nothing half-written | Pool saturation alert | — |

**The honest row is PostgreSQL.** It is a single point of failure in this design. One server, no replica, no automatic failover. Say so, and say what you would add: a managed database with a standby in another zone, and a measured failover time. Consistency is worth more than availability here, because a payment system that forgets a capture is worse than one that is down for a minute.

Quorum queues protect against the loss of one RabbitMQ *node*, and only in a cluster. The lab runs one node, so its messages are safe only as long as its disk is.

### Where we are ACID, and where we are eventually consistent

Section 7 of the document needs this distinction in four sentences:

- **Inside one transaction:** the payment, its journal entry, the idempotency row and the outbox row. They never disagree, not even for a moment.
- **Eventually, within seconds:** the merchant's view, because webhooks come after the commit. The limit is the SLO of the outbox lag plus the delivery time.
- **Eventually, within a minute:** our view of the acquirer after a timeout. Until then the status says `unknown`, so nobody is misled.
- **Next day:** the agreement with settlement and bank. Reconciliation finds what all other mechanisms missed.

---

## 2. ADRs

An ADR (architecture decision record) answers a question that a new colleague asks in a year: "Why on earth did you do it like this?" The code shows *what* you decided. Only a note can show what you *rejected* and what it costs. One decision per file, numbered, never deleted. If you change your mind, write a new one that replaces it. The full method is in `week5_architecture/06_architecture_practices.md` §2.

**The four parts, and the test for each:**

- **Context** is facts and forces, not the solution. Test: could a reader still choose another option after reading it?
- **Decision** is one active sentence. Test: could somebody break the rule by accident? Then it is precise enough.
- **Alternatives** must be real. Test: would a sensible team choose this option in another situation?
- **Consequences** include the price. Test: does at least one sentence hurt a little?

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
Captures against one authorization can arrive concurrently (split shipments, retries with new keys).
The invariant captured ≤ authorized must hold. P1 measured three mechanisms at 10/50/200
concurrent clients on one payment (Postgres 17, Read Committed, local Docker):

| Mechanism            | 200 clients: throughput | p99    | retries |
| SELECT … FOR UPDATE  | <fill>                  | <fill> | 0       |
| Optimistic version   | <fill>                  | <fill> | <fill>  |
| Guarded atomic UPDATE| <fill>                  | <fill> | 0       |

## Decision
Capture uses a single conditional UPDATE … WHERE captured + :amt <= authorized RETURNING.
No row returned → reject with 409 and a problem detail that says why.

## Alternatives considered
- Pessimistic row lock: correct, but holds the lock across one more Python round trip.
- Optimistic version column: good under low contention; retries explode on a hot payment.

## Consequences
Positive: one statement, shortest lock hold of the three, no retry logic, invariant also checked by a CHECK constraint.
Negative: the business rule now lives partly in SQL as well as the domain — two places to keep in sync;
          the error is less descriptive, so the API re-reads the row to explain the rejection.
Follow-ups: if capture rules grow (e.g. per-merchant over-capture tolerance), revisit with a row lock.
```

Keep `<fill>` until you have measured. A made-up number in an ADR destroys the value of the whole repository, because an interviewer may ask how you got it. If your ranking is different, change the decision, not the number.

Notice what makes the example good. The context names the condition under which the result is valid (one hot payment, one machine). The negative part describes a real problem: the rule now exists twice. And the follow-up says when to think again.

### The ADRs to write (from `lab/00_THE_LAB.md` §4)

001 modular monolith · 002 money representation · 003 capture concurrency · 004 idempotency storage · 005 ledger model · 006 outbox relay · 007 RabbitMQ transport · 008 webhook retry scheduling · 009 isolation levels · 010 sync vs async API · 011 partitioning.

For each one, the question that the context must answer, and the price that you should not forget. These are starting points. The arguments must come from your own measurements.

| ADR | The question behind it | A price that is easy to forget |
|---|---|---|
| 001 | Which parts change or scale independently *today*? | One bad deployment stops everything; the borders hold only because a tool checks them |
| 002 | Where can a rounding error or a currency mix-up enter? | Every border needs a conversion, and some currencies have 0 or 3 decimals |
| 003 | How many writers compete for one row? | The rule exists in SQL and in Python |
| 004 | What does the second copy get while the first is running? | One more write per request, a table that needs cleaning, clients must understand `409` |
| 005 | Can we explain every balance from its history? | Reading a balance costs a sum, so you need snapshots |
| 006 | How late may an event be? | Polling when nothing happens; order per payment only with one relay |
| 007 | What does a broker give us that a PostgreSQL table doesn't? | One more system to run and to secure. For this volume PostgreSQL alone would work; say it before they do |
| 008 | Can support see why a merchant gets nothing? | The database carries the load of the retries |
| 009 | Which rule would break at Read Committed? | Serializable transactions can fail with `40001` and must be repeated |
| 010 | What limits the throughput: threads, connections or the acquirer? | 40 threads per process: a slow acquirer fills them |
| 011 | Which *operation* is too slow without partitions? | Unique constraints must contain the partition key; somebody must create next month's partition |

**A weak and a strong negative consequence**, for ADR-006:

- Weak: "Polling may cause some overhead."
- Strong: "The relay asks the database five times per second, also at night. An event waits up to 200 ms. Below that we would need `LISTEN/NOTIFY` or change data capture."

The strong one has a number, and it names the point at which the decision becomes wrong.

### Hints, if you don't know what to write

<details markdown="1">
<summary><strong>Open after your first draft of an ADR</strong></summary>

1. *The context is empty:* write down what you measured in the practice project and which proof depends on this decision.
2. *There is no real alternative:* ask how a company ten times bigger would do it, and how a script of one evening would do it. You have two alternatives.
3. *No negative consequence comes to mind:* complete one of these sentences. "We will regret this when …" "Operating it requires …" "A new colleague will be surprised that …"
4. *The decision is "we use library X":* go one level up. Which property do you need, and why does X have it?

</details>

---

## 3. The 10-minute demo — rehearse it until it's automatic

Use it when an interviewer says *"tell me about something you built"* or in a dedicated portfolio round. Share your screen with the repo, the terminal and Grafana open.

### Prepare, so that nothing can surprise you

The proofs take different times, and some can't be shown live. P4 in full runs ten minutes, P8 needs ten million rows, P9 waits for an alert. So the demo has a live part and a recorded part.

1. **One day before:** run `make prove-full` and commit the log. Take the screenshots of P9. Make a screen recording of the complete demo.
2. **Thirty minutes before:** `make up`, then `make prove` once. The images are built, the caches are warm. Close mail, chat and everything with notifications. Set the terminal font to 18 points or more.
3. **Open these tabs in this order:** README with the diagram, `src/pypay/domain/payment.py`, terminal, ADR-003, the EXPLAIN plans, the P9 screenshots, `docs/ARCHITECTURE.md`.
4. **Time the short `make prove`.** P4 alone needs more than one minute. If the whole run takes longer than you talk, start it in a second terminal at minute 0 and switch to it when you need it.
5. **Plan B:** if something fails live, say what you see, for example "the broker isn't ready yet", and show the recording. Don't repair it in front of them for more than twenty seconds. A calm switch to plan B makes a better impression than a perfect demo.

### The script

| Min | Show | Say |
|---|---|---|
| 0–1 | README diagram | "A small payment and ledger platform. Its purpose is to prove guarantees under failure, so the interesting part is the failure tests, not the CRUD." |
| 1–2 | Domain core; start `make prove` | "The domain is pure Python — money as integer minor units, the payment state machine, a double-entry ledger. These tests run in under a second with no containers, and import-linter stops anyone importing infrastructure into it." |
| 2–4 | `make prove` running | "Each line injects a failure: 200 concurrent captures, 50 duplicate requests, kills during load, lost acquirer responses. Every invariant holds." Pause on P4 and P5. |
| 4–6 | P5 in detail + sequence diagram | "This is the hardest state in card payments: the acquirer approved, the response was lost. We go to `unknown`, a reversal goes out referencing the original, and the acquirer reports zero orphaned holds." |
| 6–7 | ADR-003 table | "I measured three ways to make captures safe; the guarded atomic UPDATE won under contention. Here's the trade-off I accepted." |
| 7–8 | EXPLAIN before/after | "Ten million postings: sequential scan to index-only scan, then balance snapshots, so the work no longer grows with the history." |
| 8–9 | Screenshots of the latency fault + runbook | "I added two seconds to the acquirer. The burn-rate alert fired after `<your time>`; the trace showed the acquirer span; the runbook pointed straight at it." |
| 9–10 | ARCHITECTURE.md §11 | "What I'd do next, and the limitations I know about." **Then stop and ask what they'd like to dig into.** |

("CRUD" means create, read, update, delete: the ordinary data handling that every application has.) The sentences assume that your measurements show this. Replace each one that yours don't support.

> 🎯 **Ending with known limitations and a question is deliberate.** It hands the interviewer control, and it leads them to the parts you've prepared most deeply instead of the parts you haven't.

### The questions that will follow

Prepare two sentences for each. The hint says where your answer comes from.

| Question | Where your answer is |
|---|---|
| "Why RabbitMQ? You have PostgreSQL already." | ADR-007. Admit that the table alone would be enough at this volume |
| "What if the reversal fails too?" | It is repeated until acknowledged; the age of the oldest `unknown` alerts; reconciliation is the last net |
| "How would you handle ten times the load?" | The capacity statement: what is the bottleneck now, and what comes next? |
| "Isn't `409` for a duplicate bad for clients?" | ADR-004: the alternative blocks a thread and a connection for each copy |
| "Why not Serializable everywhere?" | ADR-009: retries, and the guarded `UPDATE` already protects this rule |
| "Did you use AI to write this?" | Say how, honestly, and what you checked. Then offer to change something live |
| "Did this run in production?" | No. It is a personal project with simulated partners. Name the experience from your job that it is based on |

### Rehearse

1. Alone, with a timer, out loud. The first run will need 15 minutes. Cut sentences, don't talk faster.
2. Record it, and look for the places where you explain the screen instead of the idea.
3. With another person who asks one question in the middle. Answer in thirty seconds and find your way back.
4. Once more on the day before the interview.

**You are ready when** you finish between nine and ten minutes twice in a row, and you can start at any row of the table.

### Short versions

- **30 seconds:** "I built a payment-and-ledger platform as a lab for reliability: concurrent captures, idempotency, an outbox that survives crashes, timeout reversals for lost acquirer responses, webhook retries with a DLQ, and reconciliation against a Swiss bank statement. Every guarantee has an automated failure test, and there's an architecture document with the decisions and trade-offs."
- **2 minutes:** the 30-second version + P5 in detail + one ADR trade-off + one number from P8.

A model for the two-minute version. The numbers are placeholders:

> "I built a payment-and-ledger platform as a lab for reliability. The part I like most is the unknown outcome. The API asks the acquirer for an authorization, the acquirer approves, and the answer is lost. We can't retry, because that may block the customer's money twice, and we can't call it a decline. So the payment is stored before the call, a timeout moves it to *unknown* together with a reversal, and a worker repeats the reversal until it's confirmed. The test drops the answer with a network proxy and checks that the acquirer has no hold left.
>
> One trade-off: captures use a single conditional UPDATE instead of a row lock. It gave `<N>` captures per second on one hot payment against `<M>`. The price is that the rule lives in SQL and in the domain, so I test both.
>
> And one number: with ten million postings, the balance of the largest merchant went from `<before>` to `<after>` with a covering index and monthly snapshots. Which part would you like to see?"

---

## Self-check

1. Which section of the architecture document matters most, and why does it have numbers?
2. Fill in the failure table from memory for the relay and the acquirer.
3. What makes an ADR honest?
4. Give the demo's 30-second version without notes.
5. Why does the demo end with limitations and a question?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Section 2, the quality attributes. They are the reason for every other decision: without "no lost event after a crash", the outbox would be unnecessary. Numbers make a claim testable, and the third column names the test.

**2.** *Relay.* Dies: rows wait in the outbox, the lag alert fires, after the restart it continues. Slow: the outbox lag grows and burns its SLO. Duplicates: after a crash between publish and update it sends events again, and consumers dedupe on `event_id`. *Acquirer.* Dies or loses an answer: the payment becomes `unknown` and is reversed. Slow: the latency SLO burns and the alert fires; threads fill up. Duplicates or wrong order: inbox and parked events.

**3.** Real alternatives, measured facts in the context, and negative consequences that really hurt, ideally with the point at which the decision should be reconsidered.

**4.** See "Short versions" above. Check that you mention: payment and ledger, failure tests, three or four examples, reconciliation, the architecture document. If you need more than 35 seconds, remove examples.

**5.** It shows that you know the weak points better than anybody else, which creates trust. The question gives the interviewer control and starts a conversation about the parts you know best.

</details>
