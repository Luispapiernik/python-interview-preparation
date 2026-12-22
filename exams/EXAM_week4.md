# Week 4 Checkpoint Exam — Architecture, Process & Delivery

**Time: 90 minutes. No notes. Answer out loud first, then write.**
**Total: 100 points.** Target ≥ 80. This week feeds directly into the mock — Pub/Sub was a *named* gap and Waterfall was *explicitly noted as untested*.

---

## Section A — Patterns & SOLID (20 pts)

**A1. (5 pts)** Name the three GoF pattern categories with two examples each. Then: which patterns does Python make redundant, and what replaces them?

**A2. (5 pts)** SOLID — one sentence each, and for **D** (DIP) give a Python example using an ABC or Protocol showing the dependency direction flip.

**A3. (5 pts)** Implement (sketch) Strategy in Python twice: once class-based, once with first-class functions. When is the class-based version still justified?

**A4. (5 pts)** Observer vs Pub/Sub — they look identical. State the structural difference and what that buys you in a distributed system.

---

## Section B — Pub/Sub & Messaging (30 pts) ⚠️ *the named gap*

**B1. (6 pts)** Explain the Publisher/Subscriber model to a junior in 90 seconds: roles, the decoupling dimensions (space, time, synchronization), and one cost of that decoupling.

**B2. (5 pts)** Message queue vs pub/sub topic vs event log (SQS vs SNS vs Kafka/Kinesis). One canonical use each, and what "consumer group" means in the log model.

**B3. (6 pts)** At-most-once, at-least-once, exactly-once: which is the practical default and why? Why is exactly-once *delivery* impossible, and what is achievable instead? Name the mechanism you used at Bold (or, if you did not build it yourself, the mechanism you would use for payment events).

**B4. (5 pts)** What is a dead-letter queue for, what do you monitor about it, and what is a poison-pill message? Describe your redrive approach.

**B5. (4 pts)** Ordering: why does global ordering not scale, what's the standard compromise, and how do SQS FIFO and Kafka each implement it?

**B6. (4 pts)** What is the outbox pattern and which failure mode does it close? Walk the sequence.

---

## Section C — Testing (20 pts)

**C1. (5 pts)** Draw the test pyramid with rough proportions. What breaks when it inverts (ice-cream cone)? Where do contract tests fit and what problem do they solve?

**C2. (5 pts)** Mock vs stub vs fake vs spy — one line each. What is the London vs Detroit school distinction, and when does heavy mocking hurt?

**C3. (4 pts)** Line coverage vs branch coverage — show a short function (two or three lines) where 100% line coverage misses a bug. Why is a coverage *target* a bad KPI?

**C4. (3 pts)** What do `pytest` fixtures give you over setUp/tearDown? What does `conftest.py` do? Name the fixture scopes and one risk of `scope="session"`.

**C5. (3 pts)** How do you test time, randomness, and external HTTP calls deterministically? Name concrete tools/techniques for each.

---

## Section D — SDLC & Methodologies (15 pts) ⚠️ *"Waterfall not tested"*

**D1. (5 pts)** Describe Waterfall's phases in order. When is Waterfall genuinely the right model? Name its two structural weaknesses.

**D2. (4 pts)** Scrum vs Kanban: cadence, WIP control, roles, change policy — and a concrete team situation where you'd pick each.

**D3. (3 pts)** Name the Scrum ceremonies and each one's *purpose in one clause*. What goes wrong when standup becomes status-reporting-to-the-lead?

**D4. (3 pts)** Definition of Ready (DoR) vs Definition of Done (DoD). Who owns each? Give two DoD items that protect *quality* rather than progress.

---

## Section E — Web Frameworks & Delivery (15 pts)

**E1. (5 pts)** Django vs FastAPI vs Flask — one sentence that says what each one *is*, then: which do you choose for (a) an admin-heavy internal CRUD tool, (b) a high-concurrency public JSON API, (c) a 50-line webhook receiver — and why?

**E2. (4 pts)** What is WSGI vs ASGI, and why did ASGI need to exist? Where do gunicorn and uvicorn fit?

**E3. (3 pts)** Walk a request through Django middleware → URL routing → view → ORM → template/serializer. Where do you put cross-cutting concerns and why not in views?

**E4. (3 pts)** Sync Django view under gunicorn with 4 workers of the default type `sync`: what happens when a view makes a 10-second external call and 50 users arrive at the same moment? Calculate the throughput and the waiting time of the last user. Name two fixes.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | Ready for the mock. Architecture answers will carry the interview. |
| 80–89 | On target. Re-drill Section B misses — that's the named gap. |
| 65–79 | Redo Days 23 (Pub/Sub) and 25 (SDLC) before the mock. |
| < 65 | Redo Week 4. Push the mock back two days. |

**Hard rules:**

- **B3 (delivery guarantees) must be fluent** — it connects your Bold experience to the named Pub/Sub gap; it's the highest-leverage answer in the whole week.
- **D1 (Waterfall) is free points they told you about in advance.** Anything less than fluent is leaving money on the table.

**Answers:** `exams/EXAM_week4_ANSWERS.md` has a model answer, the points and the usual mistakes for every question. Open it only after you have finished. The questions also match the Self-check section of each day's file in `week4_architecture/`.
