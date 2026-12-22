# U4 · Architecture & Delivery — Practice

> Week 4 covers patterns, messaging, testing, process and leadership — topics that are easy to talk about vaguely. The antidote is numbers: how many events a dual write loses when the process dies, how long each layer of the test pyramid takes, how many mutants your "100 % coverage" suite lets survive. You'll also turn one practice project into a STAR story, so the behavioural round is backed by work you just did.

| | |
|---|---|
| **Chapters** | `week4_architecture/01_patterns_solid.md` … `06_web_frameworks.md` |
| **Exam** | `exams/EXAM_week4.md` |
| **Practice day** | P4.1 Outbox under kill -9, P4.2 Poison messages and DLQs, P4.3 Test strategy under fire (short on time: P4.1 + P4.3) |
| **Feeds pypay** | ADR-006 (outbox relay), ADR-007 (transport), ADR-008 (retry scheduling), the test strategy · proofs P4, P6 |
| **Setup** | Compose profiles `mq` (RabbitMQ) and default Postgres; `pika` or `aio-pika`; `pytest`, `hypothesis`, `mutmut`, `testcontainers` |

---

## Drills

### D4.1 — The cost of adding a payment method
- **After:** `week4_architecture/01_patterns_solid.md`
- **Time:** 45 min · **Type:** measurement · **Tools:** `git diff --stat`
- **Question:** What does the Strategy pattern buy you, in files touched?
- **Predict:** files and lines changed to add "TWINT" to an if/elif fee calculator vs a strategy registry.

**Do**

1. Write `fee(payment)` with `if method == "card": … elif "sepa": … elif "qr_bill": …` used in three places (fee, settlement delay, refund rules).
2. Add TWINT; commit; `git diff --stat HEAD~1`.
3. Refactor to a `PaymentMethod` protocol + registry (one class per method). Add TWINT again; diff stat.

**Record:** files/lines changed in each version; tests you had to touch.

**Say it:** "Open/closed in practice: with the registry, a new method is one new file and one registration — I measured N files touched before and 1 after. I don't start with the pattern; I refactor to it when the second or third variant shows up."

### D4.2 — Lose events with a dual write
- **After:** `week4_architecture/02_pubsub_messaging.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** RabbitMQ (`--profile mq`), `os._exit`
- **Question:** "Save to the database, then publish the event" — what's wrong with it?
- **Predict:** events lost per 1 000 payments when the process dies at a random point 5 % of the time.

**Do**

1. Loop: insert payment (commit), then publish `payment.created`. With probability 0.05 call `os._exit(1)` between the two (and restart the loop).
2. Consume into a set; compare payments in the DB with events received.
3. Reverse the order (publish first, then commit) and repeat — what's lost now?

**Record:** DB rows vs events, both orders.

**Say it:** "Two systems, no shared transaction: whichever order I choose, a crash between the steps leaves them disagreeing — I lost N events one way and got N phantom events the other. The outbox puts the event in the same database transaction."

### D4.3 — Acks, prefetch and the consumer that dies
- **After:** `week4_architecture/02_pubsub_messaging.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** RabbitMQ
- **Question:** What do auto-ack and prefetch actually decide?
- **Predict:** messages lost when a consumer with `auto_ack=True` is killed after receiving 100; throughput with prefetch 1 vs 50.

**Do**

1. Publish 1 000 messages; consumer with auto-ack processes slowly (50 ms); `kill -9` it mid-way; count what a second consumer gets.
2. Manual ack after processing; repeat.
3. Two consumers, one fast (5 ms) and one slow (200 ms): prefetch 1 vs 50 — messages per consumer and total time.

**Record:** lost messages (auto vs manual); distribution and time for both prefetch values.

**Say it:** "Auto-ack means the broker forgets the message on delivery — kill the consumer and it's gone. Manual ack after the work gives at-least-once, so the handler must be idempotent. Prefetch is the in-flight window: high is fast but starves fair distribution."

### D4.4 — The pyramid, timed
- **After:** `week4_architecture/03_testing.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `pytest --durations`, `hypothesis`
- **Question:** What does each layer of tests cost, and what does it catch?
- **Predict:** ms per test for a domain unit test, a Postgres integration test, and an HTTP end-to-end test of the same rule ("can't capture more than authorized").

**Do**

1. Write the rule's test at three layers (domain object; repository against real Postgres; `httpx` against the running API).
2. `pytest --durations=0` and run each layer 20 times in a loop — any flakes?
3. Add a Hypothesis property test for `Money.allocate` (from P0.1) and let it find a counterexample in a deliberately broken version.

**Record:** ms/test per layer; flake count; the counterexample Hypothesis found.

**Say it:** "Same rule, three layers: N ms, M ms, K ms. I put business rules in fast domain tests, prove the wiring with a few integration tests against a real database, and keep end-to-end to the critical paths."

### D4.5 — Mutants your coverage missed
- **After:** `week4_architecture/03_testing.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `mutmut`
- **Question:** Does 100 % line coverage mean the tests check anything?
- **Predict:** surviving mutants in your Money module with its current tests.

**Do:** `mutmut run --paths-to-mutate money.py`, `mutmut results`, inspect survivors (`mutmut show <id>`), add the missing assertions, rerun.

**Record:** coverage %, mutants killed/survived before and after.

**Say it:** "Coverage says the line ran; mutation testing says a test would notice if it were wrong. At 100 % coverage I still had N surviving mutants — boundary conditions I never asserted."

### D4.6 — Count queries in a DRF/Django view
- **After:** `week4_architecture/06_web_frameworks.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** Django + DRF, `assertNumQueries`
- **Question:** Why is the list endpoint slow when the serializer looks innocent?
- **Predict:** queries for listing 100 payments with a nested merchant serializer.

**Do:** model `Merchant`/`Payment`; `ModelSerializer` with nested merchant; a test with `self.assertNumQueries(…)`; fix with `select_related`/`prefetch_related` in the queryset; compare times.

**Record:** queries and ms before/after.

**Say it:** "Nested serializers trigger a query per row unless the queryset prefetches. I pin query counts in tests so a harmless-looking field can't reintroduce N+1."

### D4.7 — Estimate, then measure your estimate
- **After:** `week4_architecture/04_sdlc_methodologies.md` and `05_leadership_star.md`
- **Time:** 30 min (+5 min after the practice day) · **Type:** calibration · **Tools:** your evidence files
- **Question:** How good are your estimates, and what story does this unit give you?
- **Predict:** before the practice day, estimate each project in hours as a range (best / likely / worst).

**Do**

1. Write the three ranges in `estimates.md` now.
2. After the practice day, record actual time and compute actual ÷ likely.
3. Draft a STAR story from P4.1 or P4.3: Situation (dual writes lose events), Task, Action (what you measured and decided), Result (numbers).

**Record:** the three ratios; the STAR draft (≤ 200 words).

**Say it:** "I estimate in ranges and track my ratio — on this unit I was at ×N. And here's a recent example of a decision I made with evidence…"

---

## Practice day

### P4.1 — Outbox vs dual write under kill -9
- **Type:** failure-first + strategy comparison · **Time:** 150 min · **Tools:** `chaos.py`, `hammer.py`, `invariants.py`, RabbitMQ
- **Question:** "How do you reliably publish an event when you write to the database?"
- **Hypothesis to write first:** lost events per 10 000 payments for dual write vs outbox, with the API killed every 20 s; duplicate deliveries with the outbox.

**Build the wrong way.** `POST /payments` inserts and then publishes to RabbitMQ (dual write). A consumer records every event id in Postgres (`received_events`).

**Break it.**
```bash
python harness/hammer.py http://127.0.0.1:8000/payments -X POST -d '{"amount": 100}' --idem unique -c 20 -t 120 &
for i in 1 2 3 4 5; do sleep 20; docker compose kill api; docker compose start api; done
```
Compare `payments` with `received_events` (count and a set difference).

**Decisions you make live**

1. Relay: polling with `FOR UPDATE SKIP LOCKED` (batch size? interval?), LISTEN/NOTIFY to wake it, or logical decoding (Debezium) — ADR-006.
2. Several relay instances: duplicates and ordering per aggregate — acceptable? How do consumers dedupe (inbox)?
3. Marking published: delete, `published_at`, or a high-water mark?
4. Outbox table growth and cleanup.

**Fix and re-measure.** Outbox row in the same transaction; relay process (also killed by chaos); consumer with an inbox table. Measure: lost (must be 0), duplicates delivered (expected > 0 — prove the inbox absorbs them), publish latency p50/p99 from commit to consume.

**Failure cases to provoke:** two relays without `SKIP LOCKED` (blocking or double publish?); relay dead for 60 s then restarted (backlog drain time); RabbitMQ down for 30 s (`chaos.py docker pause rabbitmq --duration 30`).

**Done when**

- [ ] Table: strategy → lost, duplicates delivered, duplicates applied, publish latency
- [ ] Backlog drain time after a 60 s relay outage
- [ ] `evidence.py check` passes

**Feeds the lab:** ADR-006, ADR-007 and proof P4.

### P4.2 — Poison messages, retries and dead letters
- **Type:** failure-first · **Time:** 120 min · **Tools:** RabbitMQ (`--profile mq`), management UI on :15672
- **Question:** "A message makes your consumer crash every time. What happens, and how do you design for it?"
- **Hypothesis to write first:** what one poison message does to throughput with `basic_nack(requeue=True)`.

**Build the wrong way.** A consumer that raises on any message with `"amount": -1` and `nack(requeue=True)` on exceptions. Publish 10 000 good messages and 1 poison one.

**Break it.** Watch the management UI: redelivery rate, CPU, how long the good messages take behind the poison loop.

**Decisions you make live**

1. Max attempts: where do you count them (`x-death` header, your own header, a DB table)?
2. Delayed retries: TTL + dead-letter-exchange retry queues (1 s, 10 s, 60 s) vs DB-scheduled `next_attempt_at` (ADR-008).
3. The parking lot: how a human inspects, fixes and replays dead letters.
4. Which errors are retryable at all (validation error vs downstream timeout).

**Fix and re-measure.** Quorum queue with a delivery limit or explicit retry queues + DLX. Same run: good messages' throughput unaffected; the poison message lands in the DLQ after N attempts with its error.

**Done when**

- [ ] Throughput of good messages with the poison loop vs with the DLX design
- [ ] A replay of the dead letter after "fixing" the bug, delivered once
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P6 and ADR-008.

### P4.3 — A test strategy that catches real bugs
- **Type:** strategy comparison + failure-first · **Time:** 150 min · **Tools:** `pytest`, `testcontainers`, `hypothesis`, `mutmut`, `flaky_server.py`
- **Question:** "How do you test a payment service? Where do you use mocks?"
- **Hypothesis to write first:** which of three planted bugs a mock-heavy suite catches.

**Build the wrong way.** For your P1.1/P1.2 service, a suite that mocks the repository and the acquirer client everywhere: fast and green.

**Break it.** Plant three bugs: a missing unique constraint (idempotency), a wrong SQL `WHERE` in the guarded UPDATE, and an acquirer client that doesn't send the idempotency key. Run the mock suite — what's caught?

**Decisions you make live**

1. Which seams get fakes (in-memory adapters that pass the same contract tests) vs real dependencies (Postgres via Testcontainers) vs a simulator (`flaky_server` as the acquirer)?
2. Contract tests for ports: one test suite run against every adapter.
3. Speed budget: domain suite < 1 s; whole suite < N s.
4. What you never mock (the database for SQL logic) and why.

**Fix and re-measure.** Rebuild the suite as: domain unit + property tests, contract tests run against in-memory and Postgres adapters, two acquirer tests against `flaky_server --dedupe` / `--drop-response-rate`. Measure runtime, flakiness over 30 runs (`for i in $(seq 30); do pytest -q -p randomly || echo FAIL; done`), mutation score.

**Done when**

- [ ] Table: suite → bugs caught (of 3), runtime, flakes in 30 runs, mutation score
- [ ] `evidence.py check` passes

**Feeds the lab:** pypay's `docs/TESTING.md` and test layout.

---

## Exam gate

- [ ] D4.2 and D4.3 done (messaging guarantees are asked every time)
- [ ] P4.1 and one other project pass `evidence.py check`
- [ ] STAR story from D4.7 rehearsed once out loud
- [ ] Then: `exams/EXAM_week4.md`
