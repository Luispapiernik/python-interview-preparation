# Week 4 Exam — Answer Key

---

## Section A (20 pts)

### A1 — Pattern categories (5 pts)

**Creational** (how objects are made): Factory Method, Builder, Singleton. **Structural** (how objects compose): Adapter, Facade, Proxy, Decorator. **Behavioral** (how objects interact): Strategy, Observer, Command, Template Method.
Redundant in Python: **Strategy/Command** → first-class functions and closures; **Iterator** → the iterator protocol and generators; **Singleton** → a module; **simple Factory** → classes are callables, pass the class; **Decorator** → `@decorator` closures; **Template Method (often)** → function parameters over subclass hooks. The senior line: "patterns are language-shaped — half of GoF is missing language features, and Python has most of them."

### A2 — SOLID + DIP flip (5 pts)

**S** — one actor per module (responsible to one source of change). **O** — extend behavior without editing existing code (new case = new code, not new `elif`). **L** — subtypes must honor the base type's behavioral contract. **I** — many small client-shaped interfaces over one fat one. **D** — high-level policy depends on abstractions it *owns*; details implement them.

```python
class PaymentGateway(Protocol):          # owned by the domain
    def charge(self, m: Money) -> Receipt: ...

class CheckoutService:
    def __init__(self, gateway: PaymentGateway): ...   # depends on the abstraction

class StripeGateway:                      # infrastructure implements it
    def charge(self, m: Money) -> Receipt: ...
```

The flip: without DIP, `CheckoutService` imports `StripeGateway` (policy → detail). With it, both depend on the Protocol, and the *domain* owns that interface — same rule as hexagonal port ownership (Week 5 C4).

### A3 — Strategy twice (5 pts)

Class-based: an ABC/Protocol `DiscountPolicy` with `.apply(order)`, concrete `SeasonalDiscount`, `VolumeDiscount`, injected into the checkout. Functional: `def checkout(order, discount: Callable[[Order], Money])` — pass `seasonal_discount` or a lambda.
Class version still justified when strategies carry **state or configuration** (thresholds, rates loaded from DB), need **multiple related methods** (apply + explain + validate), or you want a registry of named, discoverable strategies. One function = use a function.

### A4 — Observer vs Pub/Sub (5 pts)

Observer: subject holds **direct references** to observers and calls them — same process, synchronous, coupled in space (knows *who*) though not in type. Pub/Sub inserts a **broker**: publisher knows only a topic; subscribers only the topic. That indirection buys **space decoupling** (parties don't know each other), **time decoupling** (subscriber may be down; broker buffers), and **synchronization decoupling** (publisher doesn't block on consumers) — exactly what a distributed system needs to scale and fail independently. Cost: the broker is new infrastructure and delivery semantics get harder (Section B).

---

## Section B (30 pts) ⚠️

### B1 — Pub/Sub in 90 seconds (6 pts)

"Publishers emit events to a **topic** on a broker; any number of subscribers register interest and receive them. Neither side knows the other exists — that's **space** decoupling. The broker stores messages, so a consumer that's down catches up later — **time** decoupling. And the publisher doesn't wait for processing — **synchronization** decoupling. That's why you can add a new consumer (analytics, fraud check) without touching the publisher. The cost: you've traded a function call's certainty for *eventual* processing — you now own delivery guarantees, duplicate handling, ordering, and monitoring of the broker itself. Nothing is free; here you pay with operational and semantic complexity."

### B2 — Queue vs topic vs log (5 pts)

**Queue (SQS):** competing consumers, each message processed by *one* worker, then gone — work distribution (thumbnail jobs). **Topic (SNS):** push fan-out — every subscriber gets every message, no storage/replay (standard topics; FIFO topics can archive and replay) — notifications to N systems. **Log (Kafka/Kinesis):** ordered, durable, *replayable* stream; consumers keep their own offsets — event sourcing, analytics, integration backbone. **Consumer group:** a set of consumers sharing one offset per partition — within a group, partitions divide among members (queue semantics); *across* groups, everyone gets everything (pub/sub semantics) — the log subsumes both models.

### B3 — Delivery guarantees (6 pts)

**At-most-once:** fire and forget — loss acceptable (metrics ticks). **At-least-once:** the practical default — ack-after-processing means a crash between processing and ack causes **redelivery**, so duplicates are inevitable. **Exactly-once delivery is impossible** in a distributed system (Two Generals: the ack itself can be lost — you can never be sure the other side both got it and knows you know). Achievable: **exactly-once *effect*** — at-least-once delivery + **idempotent consumers**. At Bold: provider event ID as an idempotency key with a unique constraint, stored in the same transaction as the side effect — replays hit the constraint and become no-ops. Say the summary sentence: "I can't stop duplicates from arriving; I make them harmless."

### B4 — DLQ (5 pts)

After N failed processing attempts, the broker moves the message to a **dead-letter queue** — isolating it so it can't block the main flow, and *preserving* it for diagnosis. Monitor: **DLQ depth and age** (alert on depth > 0 for money-bearing flows — a DLQ'd payment event is a business incident, not an ops metric). **Poison pill:** a message that deterministically crashes every consumer (malformed payload, unhandled edge case) — without maxReceiveCount + DLQ it cycles forever, burning the fleet. Redrive: fix the bug (or patch the message), replay from DLQ to the source queue in a controlled batch, watching for re-failure — with idempotency making the replay safe.

### B5 — Ordering (4 pts)

Global ordering requires a single serialization point — one partition/one consumer — which caps throughput at one node; it doesn't scale by definition. Compromise: **per-key ordering** — order guaranteed only within a key (payment ID, user ID), keys spread across partitions for parallelism. Kafka: partition = ordering unit; producer keys messages → same key, same partition, same order. SQS FIFO: `MessageGroupId` = ordering unit; groups process in parallel, in-group strictly ordered. Design consequence: pick the key that matches your invariant — per-payment order matters; cross-payment order doesn't.

### B6 — Outbox (4 pts)

Failure mode closed: **dual-write inconsistency** — "commit DB transaction, then publish event" can crash between the two, leaving state changed but the event unsent (or publish-first: event sent for a rolled-back change). Sequence: (1) in the *same DB transaction* as the state change, insert the event into an **outbox table**; (2) commit — state and event are now atomic; (3) a relay (poller or CDC/Debezium) reads the outbox and publishes to the broker, marking rows sent; (4) consumers dedup (relay is at-least-once). The pattern converts a distributed atomicity problem into a local one.

---

## Section C (20 pts)

### C1 — Pyramid (5 pts)

Base: **unit** (many, milliseconds, one behavior); middle: **integration/service** (some — real DB/broker via containers, component seams); tip: **end-to-end** (few — slow, flaky, expensive to localize). Inverted (ice-cream cone): suites take hours, failures don't localize ("something in checkout broke"), flakiness trains people to re-run, feedback arrives after context is gone. **Contract tests** sit between integration and E2E: consumer publishes expectations of a provider's API (Pact-style); provider verifies them in *its* CI — catching cross-service breakage **without** spinning both systems up together; they're what lets microservices avoid the E2E explosion.

### C2 — Test doubles (5 pts)

**Stub:** canned answers, no assertions. **Mock:** pre-programmed expectations about *calls* — the assertion is the interaction. **Fake:** working lightweight implementation (in-memory repository). **Spy:** real (or stubbed) behavior + records calls for later assertion. **London (mockist):** isolate the unit, mock all collaborators, test interactions. **Detroit (classicist):** real collaborators where practical, test *state/outcomes*. Heavy mocking hurts when tests mirror implementation — every refactor breaks tests that assert *how* rather than *what*, and green mocks can hide integration truth (mocked contract drifts from the real one). Rule of thumb: mock the process boundary (HTTP, queue), fake the repository, don't mock what you own in-process.

### C3 — Coverage (4 pts)

```python
def unit_price(total, qty):
    if qty: total = total / qty
    return total
```

One test with `qty=2` executes every line — **100 % line coverage**. But the `if` has a second, invisible arm: when `qty` is 0 nothing happens and the function returns the *whole total* as the unit price — a silent bug. **Branch coverage** counts both arms of every decision, reports the untaken one, and the test it prompts (`qty=0`) exposes the bug. Coverage *target* as KPI: Goodhart's law — people write assert-free tests that execute lines; 100% coverage proves code *ran*, not that behavior was *checked*. Use coverage as a **map of what's untested**, not a score.

### C4 — pytest fixtures (3 pts)

Fixtures: composable dependency injection with per-fixture scope and teardown-by-yield — reusable across files, override-able per test, only created when requested. `conftest.py`: directory-level shared fixtures/hooks, auto-discovered, no imports needed. Scopes: `function` (default), `class`, `module`, `package`, `session`. Session-scope risk: **shared mutable state leaks between tests** — order-dependent passes/failures (a DB fixture accumulating rows makes tests pass alone, fail together).

### C5 — Determinism (3 pts)

**Time:** inject a clock; `freezegun.freeze_time`; pass `now` as a parameter. **Randomness:** seed it (`random.seed`), inject the RNG (`random.Random(0)`), or make the random choice a parameter. **HTTP:** `responses`/`respx` to fake at the transport layer, or better — put the client behind a port and use a fake adapter (hexagonal pays again); `vcrpy` records/replays real interactions for characterization.

---

## Section D (15 pts)

### D1 — Waterfall (5 pts) ⚠️ free points

Phases in order: **Requirements → Design → Implementation → Verification (testing) → Maintenance** — each completed and signed off before the next begins. Genuinely right when: requirements are **fixed and knowable up front** and change is more expensive than up-front analysis — regulated/safety-critical software (medical, avionics), fixed-scope contracts, hardware-coupled firmware, systems where a certification gate forces phase sign-offs anyway. Two structural weaknesses: (1) **feedback arrives at the end** — users first see working software after everything is built, so requirement errors are discovered when they're most expensive; (2) **no adaptation path** — change control treats learning as deviation; risk concentrates in a single big-bang integration and delivery. Close with: "Agile isn't 'Waterfall bad' — it's choosing where you can afford feedback loops. On a fixed-scope compliance integration I'd run phases; on product discovery I'd iterate."

### D2 — Scrum vs Kanban (4 pts)

**Scrum:** fixed-length sprints, sprint backlog committed at planning, WIP bounded *by the sprint*, defined roles (PO, SM, team), mid-sprint change discouraged; cadence produces predictability and a review/retro rhythm. **Kanban:** continuous flow, **explicit WIP limits per column**, no required roles/iterations, reprioritize any time; optimizes cycle time. Pick Scrum: a product team needing predictable planning and stakeholder demos (feature roadmap work). Pick Kanban: ops/support/platform teams with interrupt-driven, unpredictable arrival (your payment-integration support work fits Kanban — say that).

### D3 — Ceremonies (3 pts)

**Planning** — commit to a sprint goal; **Daily standup** — the *team* synchronizes and surfaces blockers; **Review** — demo working software to stakeholders for feedback; **Retrospective** — improve the process itself; (+ **backlog refinement** — keep upcoming work ready). Standup-as-status-report failure: it becomes reporting *up* instead of coordinating *across* — people optimize for sounding busy, blockers go unraised, the team stops listening; the fix is walking the board / focusing on flow, not persons.

### D4 — DoR vs DoD (3 pts)

**Definition of Ready:** what a story needs *before* the team pulls it (clear acceptance criteria, sized, dependencies identified) — owned by the **PO with the team**. **Definition of Done:** what "finished" means for every story — owned by the **team**. Quality-protecting DoD items: "tests written and green in CI" and "code reviewed + deployed to staging with monitoring/alerts updated" (also good: docs updated, feature-flagged, security checklist run).

---

## Section E (15 pts)

### E1 — Framework identities (5 pts)

**Django:** batteries-included full-stack — ORM, admin, auth, migrations; convention-heavy, sync-first (async support growing). **FastAPI:** async-first API framework on Starlette + pydantic — type-hint-driven validation and OpenAPI for free. **Flask:** minimal core + extensions; you assemble the stack.
(a) Admin CRUD tool → **Django** — the admin alone pays for it; auth/ORM/forms included. (b) High-concurrency JSON API → **FastAPI** — async I/O concurrency, pydantic contracts, docs generated. (c) 50-line webhook receiver → **Flask** (or FastAPI) — minimal surface; Django's machinery is dead weight. The senior point is *matching machinery to need*, not loyalty.

### E2 — WSGI vs ASGI (4 pts)

**WSGI:** the sync Python web gateway standard — one request per worker thread/process, no long-lived connections. **ASGI:** its async successor — an event-loop interface supporting `await`, WebSockets, SSE, long polling, background lifespan. ASGI had to exist because WSGI's call-and-return model structurally cannot express "hold 10k idle connections" or protocol upgrades. **gunicorn** = WSGI process manager (also used as a master for uvicorn workers); **uvicorn** = ASGI server (uvloop-based). Django runs on both (ASGI since 3.x); FastAPI is ASGI-native.

### E3 — Request walk (3 pts)

Middleware (outermost, ordered — auth, CORS, logging) → URL resolver → view (thin: orchestrate, not compute) → domain/service layer → ORM → response through serializer/template → middleware unwinds (response headers, timing). Cross-cutting concerns (auth, rate limiting, tracing, transactions) go in **middleware/decorators** — one place, uniformly applied; in views they'd be duplicated per endpoint and forgotten on the new one (and views stay testable without HTTP plumbing).

### E4 — The blocking view (3 pts)

4 sync workers × 10 s call = throughput of **0.4 req/s**; the 5th concurrent user queues, the 50th waits minutes or times out — the app is down for practical purposes while CPUs idle. Fixes: (1) **make the slow call asynchronous to the request** — enqueue a job (Celery/SQS) and return 202 + status endpoint/webhook; (2) go **async end-to-end** (ASGI + httpx) so waiting doesn't hold a worker; (also: aggressive timeouts + circuit breaker so a slow dependency can't exhaust workers — the bulkhead argument from Week 3 E5).

---

## Grading reminder

B3 fluency is the single answer most likely to be re-tested from your original feedback. If it wasn't smooth, redo Day 23's rehearsal block *tonight* — it is also your best Bold story.
