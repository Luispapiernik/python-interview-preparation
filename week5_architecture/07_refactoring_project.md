# Day 35 — The Refactoring Project

> **This is the week's deliverable, and the single most useful artifact in the whole program.**
>
> When an interviewer asks "you mention hexagonal architecture and DDD on your CV — tell me about that," the strongest possible answer is *"here's a repo where I took a deliberately badly-written payment service and refactored it into ports-and-adapters with a proper domain model. Let me walk you through the commits."*
>
> Everything in `refactoring_project/` is working code. **The tests pass in 28 milliseconds with zero I/O** — that number is itself the argument.

---

## 1. What's in the folder

```
refactoring_project/
├── legacy/payment_service.py     ← the "before". Deliberately awful.
├── src/
│   ├── domain/                   ← zero external imports
│   │   ├── model/money.py        Money value object
│   │   ├── model/payment.py      Payment aggregate root
│   │   ├── events.py             domain events
│   │   └── ports.py              driven ports (Protocols)
│   ├── application/
│   │   ├── commands.py           Command DTOs
│   │   └── services.py           orchestration only
│   └── infrastructure/adapters.py  in-memory fakes
├── tests/test_payment.py         18 tests, no I/O
└── pyproject.toml                incl. import-linter contracts
```

```bash
cd refactoring_project
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
pytest -q                # 18 passed in ~0.03s
lint-imports             # verifies the dependency rule
rm -rf **/__pycache__    # the .pyc caches shipped with this; gitignored
```

---

## 2. How to use it

**Do not just read the finished code.** The value is in performing the refactoring, because the interview question is about *your reasoning*, not the end state.

**Read `legacy/payment_service.py` first and list the problems yourself before reading §3.** Then rebuild `src/` from scratch, using the provided version only to check yourself.

**Commit after every stage with a descriptive message.** The commit history *is* the story you'll tell.

---

## 3. The sins in the legacy code

Count how many you spotted before reading:

| # | Sin | Principle violated |
|---|---|---|
| 1 | `PaymentService.__init__` constructs its own `sqlite3` connection | **DIP** — depends on a concretion; untestable |
| 2 | `amount` is a `float` | **Primitive obsession** — floats and money never mix |
| 3 | `currency` is a bare string, separate from the amount | Primitive obsession; they can drift apart |
| 4 | `if acquirer == ...` fee chain | **OCP** — a new acquirer edits working code |
| 5 | `urllib` HTTP call inline in business logic | **DIP** / no ACL; can't test without a network |
| 6 | Raw SQL inline | DIP; no repository |
| 7 | `raise Exception("bad amount")` | Generic exceptions; callers can't discriminate |
| 8 | `return None` on acquirer failure | Silent failure — the worst error handling |
| 9 | The over-capture invariant lives in the **service**, not the model | **Anemic domain model** |
| 10 | Status is a magic string, transitions unguarded | No State pattern; illegal transitions possible |
| 11 | `_notify` fires mid-method, not transactional with the write | **Dual-write problem** — needs Outbox |
| 12 | `_notify` has no retry, no DLQ, no idempotency | No resilience |
| 13 | `receipt_pdf` on the same class as business logic | **SRP** — three actors, one class |
| 14 | No domain events at all | Nothing to react to; no audit trail |
| 15 | `datetime.now()` called directly | Time not injected; time-dependent rules untestable |

**Fifteen. If you found ten or more unprompted, you're in good shape.**

---

## 4. The staged refactoring

### Stage 1 — Value objects (`git commit -m "Introduce Money value object"`)
Replace `float` + `str` with a frozen `Money`. Reject `float` at construction. Reject sub-cent precision. Make currency mixing a type error.

> **Two representations, one rule.** This codebase keeps `Decimal` amounts quantized to two places (it only knows COP and USD). pypay and the Week 5 chapters use **integer minor units** instead (`Money(10_000, Currency.CHF)` is CHF 100.00 — ADR-002). Both eliminate float errors; minor units are simpler to store, sum and compare. In either design the number of decimals must come from the currency's ISO 4217 exponent (JPY 0, CHF 2, KWD 3) — the fixed two-place rule here is a simplification you should name if asked.

**What you should be able to say:** *"This eliminated a class of bug by construction rather than by validation. You can't add COP to USD because the type refuses, and the currency can never drift from the amount because they're one object."*

### Stage 2 — The aggregate (`"Extract Payment aggregate with enforced invariants"`)
Move every business rule out of the service and into `Payment`. Private `_captures`. Expose state as queries returning copies. Add the explicit transition table.

**Say:** *"The invariant that captures never exceed the authorization now lives in one place and cannot be bypassed. Before, any code path that wrote to the payments table could violate it."*

### Stage 3 — Domain events (`"Record domain events on the aggregate"`)
The aggregate *records*; it does not publish. Add `pull_events()`.

**Say:** *"The aggregate records rather than publishes, because publishing from the domain would both couple it to infrastructure and risk announcing a transaction that later rolls back."*

### Stage 4 — Ports (`"Define driven ports in the domain"`)
`PaymentRepository`, `EventPublisher`, `AcquirerGateway`, `Clock` — as `Protocol`s, **in `src/domain/ports.py`**.

**The critical detail:** the ports live in the *domain*, not in infrastructure. *"If the interface lives next to its SQLAlchemy implementation, you've added indirection but not inverted the dependency — the domain still points outward."*

### Stage 5 — Application service (`"Add application layer"`)
Orchestration only. Load, delegate, save, publish. **Zero business rules.**

### Stage 6 — Adapters and fakes (`"Add in-memory adapters"`)
`InMemoryPaymentRepository`, `RecordingPublisher`, `AlwaysApproves` / `AlwaysDeclines`, `FixedClock`.

**Say:** *"These are fakes, not mocks. A fake is a working implementation, so the test asserts on outcomes rather than on call choreography. Mock-based tests break when you refactor; these don't."*

### Stage 7 — Tests (`"Add test suite: 18 tests, zero I/O"`)
**Then run `pytest --durations=0` and note the time.**

**Say:** *"The full suite runs in about 30 milliseconds with no database, no network, and no mocking library. Before the refactoring, the equivalent tests needed either a real SQLite file and a stubbed HTTP server, or `unittest.mock` patching `urllib` and asserting on call arguments — which tests your mock's choreography rather than the business rule."*

### Stage 8 — The fitness function (`"Enforce the dependency rule in CI"`)
```bash
lint-imports
```
Then **deliberately break it** — add `import boto3` to `src/domain/model/payment.py` — and watch it fail. **That failure is the demo.**

**Say:** *"This is what makes the architecture real rather than aspirational. Documented conventions get violated within months because the violation is the fastest path for one urgent ticket. A failing build is noticed the same day."*

---

## 5. Extensions (do these if you have time — each is a talking point)

- [ ] **A second repository adapter** — SQLAlchemy/SQLite. **The same test suite must pass against both**, parameterised by fixture. *If a test needs changing, the abstraction leaked.*
- [ ] **The Outbox** — an `outbox` table written in the same transaction; a relay that drains it. Solves sin #11.
- [ ] **Decorator stack on the gateway** — `Instrumented(Retrying(CircuitBreaking(Http())))`. Demonstrates OCP and the object-form Decorator.
- [ ] **Two driving adapters** — a FastAPI route and a CLI, both calling the same application service. *This is the most common real trigger for hexagonal: the same use case needed from HTTP and from a worker.*
- [ ] **An ACL** — an adapter translating a hostile third-party payload into your domain (the Headcount365 pattern).
- [ ] **`mypy --strict`** passing on `src/domain/`.
- [ ] **Two ADRs** in `docs/adr/` — one for the Outbox decision, one for hexagonal adoption.
- [ ] **A README** with a C4 Level-2 diagram in Mermaid.

---

## 6. 🎯 The walkthrough — rehearse this

**"Walk me through this project."** Target: 3 minutes.

> "It's a payment service refactored from a deliberately bad starting point into ports and adapters with a DDD domain model.
>
> **The starting point** was a single `PaymentService` class that opened its own SQLite connection, called the acquirer over HTTP inline, held money as floats, kept the over-capture invariant in a service method rather than the model, and fired webhook notifications mid-method with no transactional guarantee. It's exaggerated, but every one of those is something I've seen in production.
>
> **The refactoring went in stages**, each a separate commit, because that's how you'd have to do it on a live system — you can't stop a payment processor to re-architect it.
>
> First, **value objects.** `Money` as a frozen dataclass that refuses floats and refuses to mix currencies. That kills a bug class by construction rather than by validating everywhere and hoping.
>
> Then the **`Payment` aggregate.** Every invariant moved into it — captures never exceed the authorization, void is illegal after capture, and transitions go through an explicit table so illegal states are unrepresentable. Previously any code path touching the table could violate those.
>
> Then **ports**, defined as Protocols *in the domain package* — repository, event publisher, acquirer gateway, and a clock. Putting them in the domain is the part people skip; if the interface lives beside its implementation you've indirected without inverting.
>
> Then the **application service** — orchestration only, no rules — and **fakes** for testing.
>
> **The result I'd point at is the test suite: 18 tests covering every business invariant, running in about 30 milliseconds with no database, no network, and no mock library.** That's the entire practical argument. And `import-linter` enforces the dependency rule in CI, so if someone imports boto3 into the domain the build fails rather than the architecture quietly rotting.
>
> **What I'd flag as the cost** is the mapping layer between persistence rows and domain objects — that's real boilerplate, and for a straightforward CRUD service I wouldn't pay it. It earns its keep when the business rules are intricate enough that you want to test them independently of infrastructure, or when the same use case has to be callable from an API and a queue consumer."

**That last paragraph — volunteering the cost — is what makes it a senior answer rather than advocacy.**

---

## 7. Today's plan

| Block | Work |
|---|---|
| 60 min | Read `legacy/payment_service.py`. **List the sins yourself.** Compare with §3. |
| 150 min | Rebuild `src/` from scratch, stage by stage, committing each. Use the provided code only to check. |
| 45 min | Break the import-linter rule deliberately; watch it fail; fix it. |
| 45 min | **Record the §6 walkthrough.** Under 3 minutes, in English. Re-record until fluent. |
| 30 min | Push to GitHub with a README. This is now a CV line and an interview artifact. |

---

## 8. Self-check

1. Name eight problems with the legacy code, each with the principle it violates.
2. Why is `Money` a value object rather than two parameters?
3. Which invariants belong in the aggregate, and why not in the service?
4. Why do the ports live in `domain/` rather than `infrastructure/`?
5. Why does the aggregate record events rather than publish them?
6. Fake vs mock — why does this suite use fakes?
7. What does `import-linter` buy you that a documented convention doesn't?
8. What's the honest cost of this architecture, and when would you not pay it?
9. What would you change to add a second acquirer? How many existing files does it touch?
10. What's the first thing you'd add if this went to production tomorrow?

---

# ➡️ Now take `exams/EXAM_week5.md`, then re-run `FINAL_MOCK_INTERVIEW.md`.
