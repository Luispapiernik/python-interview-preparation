# Day 31 — Hexagonal, Clean, and Onion Architecture

> **Your CV claims Hexagonal Architecture at two companies and Clean Architecture at a third.** Expect "what's the difference?" — it's the natural probe, and most candidates can't answer it because the honest answer is "very little," which sounds evasive unless you can say *why* they're similar.

---

## 1. The one idea underneath all three

**All three architectures are the same insight with different diagrams:**

> **Dependencies point inward, toward the domain. The domain depends on nothing.**

Everything else — hexagons, circles, layer names — is presentation.

**Why it's the right idea:** infrastructure changes for reasons that have nothing to do with your business. You switch from Postgres to DynamoDB, from REST to gRPC, from Celery to SQS. If your domain imports `boto3`, every one of those becomes a domain change. Invert the dependency and the domain becomes immune.

**The concrete tests of whether you've achieved it:**

1. Can you unit-test the domain with **no database, no network, no mocking library**?
2. Can you swap Postgres for an in-memory store **without touching a domain file**?
3. Does `grep -r "boto3\|sqlalchemy\|fastapi" src/domain/` return **nothing**?

> 🎯 **That third test is a great thing to say out loud.** "The way I check whether a hexagonal refactoring actually worked is `grep` — if the domain package imports any infrastructure library, the architecture is aspirational. It's a check you can put in CI as an import-linter rule, which turns the architecture from a convention people forget into a build failure."

---

## 2. Hexagonal (Ports and Adapters) — Alistair Cockburn, 2005

```
                    DRIVING SIDE (primary)
        ┌─────────────┬─────────────┬─────────────┐
        │  REST API   │     CLI     │  SQS worker │  ← driving ADAPTERS
        └──────┬──────┴──────┬──────┴──────┬──────┘
               │             │             │
        ┌──────▼─────────────▼─────────────▼──────┐
        │        driving PORT (use case API)      │
        │  ┌───────────────────────────────────┐  │
        │  │      APPLICATION SERVICES         │  │
        │  │  ┌─────────────────────────────┐  │  │
        │  │  │      DOMAIN MODEL           │  │  │
        │  │  │  entities, value objects,   │  │  │
        │  │  │  aggregates, domain events  │  │  │
        │  │  └─────────────────────────────┘  │  │
        │  └───────────────────────────────────┘  │
        │       driven PORTS (interfaces)         │
        └──────┬─────────────┬─────────────┬──────┘
               │             │             │
        ┌──────▼──────┬──────▼──────┬──────▼──────┐
        │  Postgres   │   SNS/SQS   │  Acquirer   │  ← driven ADAPTERS
        │ repository  │  publisher  │  HTTP client│
        └─────────────┴─────────────┴─────────────┘
                    DRIVEN SIDE (secondary)
```

**The vocabulary — get this precise, it's the differentiator:**

| Term | Meaning |
|---|---|
| **Port** | An **interface** defined by the application. A contract, not an implementation. |
| **Adapter** | An **implementation** of a port, or a translator that drives one. |
| **Driving / primary** | The outside **calls in** — HTTP handler, CLI, message consumer, test |
| **Driven / secondary** | The application **calls out** — database, queue, external API, clock |

**The critical asymmetry**, and the thing most people get wrong:

- **Driving ports** are implemented *by the application* and *called by* adapters.
- **Driven ports** are defined *by the application* and *implemented by* adapters.

> **The point of the hexagon shape** — worth mentioning — "isn't six sides. Cockburn drew a polygon rather than a layered stack specifically to break the mental habit that there's a 'top' (UI) and a 'bottom' (database). In ports and adapters, the HTTP API and the Postgres repository are **symmetric** — both are just adapters, neither is more fundamental. The database isn't the foundation of your application; it's a detail you happen to have plugged in."

---

## 3. A complete worked example

Directory structure first — this *is* the architecture:

```
src/
├── domain/                       # ZERO external dependencies. Pure Python.
│   ├── model/
│   │   ├── payment.py            # Payment aggregate
│   │   └── money.py              # Money value object
│   ├── events.py                 # PaymentCaptured, PaymentVoided
│   └── ports.py                  # ← driven ports (interfaces the domain needs)
├── application/                  # orchestration; depends only on domain
│   ├── commands.py               # CapturePayment, VoidPayment (DTOs)
│   ├── services.py               # PaymentApplicationService
│   └── ports.py                  # ← driving ports (use case interfaces)
├── infrastructure/               # ALL the messy stuff. Depends on everything.
│   ├── persistence/
│   │   ├── models.py             # SQLAlchemy tables
│   │   └── repository.py         # PostgresPaymentRepository
│   ├── messaging/sns_publisher.py
│   ├── acquirer/http_client.py
│   └── clock.py
└── entrypoints/                  # driving adapters
    ├── api/routes.py             # FastAPI
    ├── consumers/sqs_handler.py
    └── cli.py
```

### The ports — defined by the inside

```python
# src/domain/ports.py  — the domain declares what it NEEDS, not what exists
from typing import Protocol
from datetime import datetime

class PaymentRepository(Protocol):
    def get(self, id: PaymentId) -> Payment: ...
    def save(self, payment: Payment) -> None: ...

class EventPublisher(Protocol):          # used by the outbox RELAY, not by the use case
    def publish(self, events: list[DomainEvent]) -> None: ...

class AcquirerGateway(Protocol):
    """We describe the capability we need, in OUR language —
       not the acquirer's API shape. This interface is an ACL boundary."""
    def request_capture(self, ref: AuthorizationRef, amount: Money) -> CaptureOutcome: ...

class Clock(Protocol):
    def now(self) -> datetime: ...
```

> **`Clock` as a port is a small detail that reads as real experience.** "Time is an external dependency like any other. If the domain calls `datetime.now()` directly, you can't test time-dependent rules deterministically — you end up with `freezegun` monkey-patching, or tests that fail at midnight. Making it a port means the test injects a fixed clock and the rule is verified exactly."

### The application service — orchestration only

```python
# src/application/services.py
class PaymentApplicationService:
    def __init__(
        self,
        payments: PaymentRepository,        # ← ports, injected. No concrete types.
        acquirer: AcquirerGateway,
        clock: Clock,
        uow: UnitOfWork,
    ) -> None:
        self._payments  = payments
        self._acquirer  = acquirer
        self._clock     = clock
        self._uow       = uow

    def capture_payment(self, cmd: CapturePayment) -> None:
        """Orchestrates. Contains NO business rules — those live in the aggregate."""
        # 1. Apply the domain rules BEFORE touching the outside world
        with self._uow:
            payment = self._payments.get(cmd.payment_id)
            payment.begin_capture(cmd.amount, self._clock.now())   # ← raises OverCapture / IllegalTransition
            self._payments.save(payment)                           #   and records a *pending* capture
            self._uow.commit()

        # 2. Call the acquirer OUTSIDE any database transaction
        outcome = self._acquirer.request_capture(payment.auth_ref, cmd.amount,
                                                 idempotency_key=cmd.idempotency_key)

        # 3. Record the outcome in a second, short transaction — events go to the outbox in it
        with self._uow:
            payment = self._payments.get(cmd.payment_id)
            payment.complete_capture(cmd.amount, approved=outcome.approved, at=self._clock.now())
            self._payments.save(payment)
            self._uow.outbox.add_all(payment.pull_events())
            self._uow.commit()
```

**Notice what this method does *not* contain:** no SQL, no HTTP details, no `boto3`, no `if status == 'authorized'`. It loads, delegates to the aggregate, saves, and records events. **Every business rule is inside `begin_capture()` / `complete_capture()`.** That's the discipline — an application service that starts growing conditionals is an anemic domain forming.

**And notice the shape — it's not an accident, it's payments engineering:**

- **Rules before side effects.** The over-capture check runs *before* the acquirer is called; checking afterwards would mean money already moved for a capture you then reject.
- **No network call inside a database transaction.** Holding a transaction (and its row locks, and a pooled connection) open while waiting on an acquirer means one slow acquirer exhausts the pool and blocks every other capture on that payment. Two short transactions around the call instead.
- **The pending state and the idempotency key handle the crash in the middle.** If the process dies after step 2, the payment is visibly "capture pending" and a retry with the same key can't capture twice — the unknown-outcome problem from Week 0 (P0.2) and the domain unit (P10.1).
- **Events are written to the outbox in the same transaction as the state change** (Week 4, Day 23), not published after commit, where a crash would lose them.

### The adapters — outside, implementing the ports

```python
# src/infrastructure/persistence/repository.py
class PostgresPaymentRepository:                    # satisfies the Protocol structurally
    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, id: PaymentId) -> Payment:
        row = self._session.get(PaymentRow, str(id))
        if row is None:
            raise PaymentNotFound(id)
        return self._to_domain(row)                 # ← mapping is the adapter's job

    def save(self, payment: Payment) -> None:
        self._session.merge(self._to_row(payment))

    @staticmethod
    def _to_domain(row: PaymentRow) -> Payment:
        return Payment.rehydrate(
            id=PaymentId(row.id),
            merchant_id=MerchantId(row.merchant_id),
            authorized=Money(row.authorized_amount, Currency(row.currency)),
            status=PaymentStatus(row.status),
            captures=[Capture(Money(c.amount, Currency(row.currency)), c.at)
                      for c in row.captures],
        )
```

> **The mapping is the price of admission**, and you should acknowledge it: "The honest cost of this architecture is the mapping layer between persistence models and domain objects. It's real boilerplate. What you buy is that the domain model isn't shaped by what's convenient for the ORM — you can have value objects, private collections, and enforced invariants, none of which survive contact with an Active Record model where every field is public and mutable."

### Composition root — where everything gets wired

```python
# src/entrypoints/api/main.py
def build_service(session: Session) -> PaymentApplicationService:
    return PaymentApplicationService(
        payments  = PostgresPaymentRepository(session),
        acquirer  = HttpAcquirerGateway(settings.ACQUIRER_URL),
        clock     = SystemClock(),
        uow       = SqlAlchemyUnitOfWork(session),
    )
```

> **"The composition root is the single place in the application that knows about concrete implementations.** Everything else receives interfaces. That's why swapping infrastructure is a one-line change here rather than a search-and-replace across the codebase."

### And the payoff — the test

```python
def test_capture_is_rejected_when_it_exceeds_authorization():
    svc = PaymentApplicationService(
        payments  = InMemoryPaymentRepository(seed=[authorized_payment(Money(10_000, CHF))]),
        acquirer  = AlwaysApprovesAcquirer(),
        clock     = FixedClock(datetime(2026, 7, 29)),
        uow       = NullUnitOfWork(),
    )
    with pytest.raises(OverCapture):
        svc.capture_payment(CapturePayment(payment_id=PID, amount=Money(15_000, CHF)))
```

**No database. No network. No `unittest.mock`. No containers. Microseconds.** The test reads like the business rule it verifies.

### Keeping the fakes honest — contract tests

The weak point of fast tests with fakes is a fake that behaves differently from the real adapter (an in-memory repository that never raises `PaymentNotFound`, or ignores optimistic-locking conflicts). The fix is a **contract test**: one test suite that describes how *any* `PaymentRepository` must behave, run against every implementation.

```python
@pytest.fixture(params=["memory", "postgres"])
def repo(request, pg_session):
    if request.param == "memory":
        return InMemoryPaymentRepository()
    return PostgresPaymentRepository(pg_session)

def test_get_unknown_raises(repo):
    with pytest.raises(PaymentNotFound):
        repo.get(PaymentId.new())

def test_save_then_get_round_trips(repo):
    p = authorized_payment(Money(10_000, CHF))
    repo.save(p)
    assert repo.get(p.id) == p
```

The in-memory run takes milliseconds; the Postgres run proves the fake tells the truth. Drill D5.4 has you break the fake on purpose and watch the contract catch it.

> 🎯 **This is your answer to "why did the refactoring at Bold matter?":** "Before, testing a payment rule meant standing up moto to fake AWS, or mocking the boto3 client and asserting on call arguments — which tests your mock's choreography, not the rule. After, the rule is tested directly with a fake in three lines. The suite went from minutes to seconds, and more importantly, it started failing for the right reasons. A test that breaks when you refactor infrastructure isn't testing your business logic."

---

## 4. Clean vs Onion vs Hexagonal — the comparison question

| | **Hexagonal** (Cockburn, 2005) | **Onion** (Palermo, 2008) | **Clean** (Martin, 2012) |
|---|---|---|---|
| Metaphor | Polygon with ports around it | Concentric rings | Concentric rings |
| Core | Application + domain | Domain model at centre | **Entities** at centre |
| Next ring | — | Domain services | **Use cases** |
| Then | — | Application services | Interface adapters |
| Outer | Adapters | Infrastructure + UI + tests | Frameworks and drivers |
| Distinctive | **Ports/adapters vocabulary; symmetry of in and out** | Explicitly names domain services as a ring | **The Dependency Rule stated explicitly**; screaming architecture |

> 🎯 **The honest answer, which is also the impressive one:**
>
> "They're the same idea with different emphases, and I'd say that directly rather than pretending there's a deep distinction.
>
> **The shared core is the dependency rule: source code dependencies point only inward, toward higher-level policy.** Nothing in an inner circle knows anything about an outer one.
>
> Where they differ is what they draw attention to. **Hexagonal** gives you the best vocabulary — ports and adapters, driving and driven — and its real contribution is the *symmetry*: the UI and the database are both just adapters, neither is the top or the bottom. That reframing is what stops people treating the database as the foundation of the application.
>
> **Onion** adds explicit rings, separating domain model from domain services from application services, which is useful when you want to be prescriptive with a team.
>
> **Clean** states the Dependency Rule most crisply and adds the idea that the architecture should 'scream' its domain — the top-level folders should say `payments` and `settlement`, not `controllers` and `models`. That's a genuinely good test: if your directory structure tells me you use Django but not what the business does, the architecture is organised around the wrong thing.
>
> In practice I use hexagonal's vocabulary and Clean's dependency rule, and I don't think the distinction matters much beyond that. What matters is whether the dependency arrows actually point inward, and that's verifiable — you can enforce it in CI."

**That last sentence is the differentiator.** Let's make it concrete:

```toml
# .importlinter — turns architecture from convention into a build failure
[importlinter]
root_package = src

[[importlinter.contracts]]
name = "Domain depends on nothing"
type = forbidden
source_modules = ["src.domain"]
forbidden_modules = ["src.application", "src.infrastructure", "src.entrypoints",
                     "sqlalchemy", "boto3", "fastapi", "requests"]

[[importlinter.contracts]]
name = "Layers point inward"
type = layers
layers = ["src.entrypoints", "src.infrastructure", "src.application", "src.domain"]
```

> **"Architecture that isn't enforced decays.** Every architectural convention I've seen documented in a wiki has been violated within six months, because the violation is always the fastest path for one urgent ticket. `import-linter` in CI means the violation fails the build, and then the architecture is real. That's a small thing that changes the outcome more than any diagram."

---

## 5. Functional core, imperative shell — your own notes, connected

Your `general.md` has notes on functional architecture: *"By pushing side effects (IO) to the edge of the system (the 'Shell'), you make your core logic cloud-agnostic. Lambda functions become simple wrappers around your pure core functions."*

**That is the same insight arriving from a different tradition, and connecting them is a strong move:**

> "Hexagonal architecture and 'functional core, imperative shell' are the same conclusion reached from OO and FP respectively. Hexagonal says: define ports, invert dependencies, keep infrastructure at the edge. The functional version says: make the core pure, push side effects to the boundary. Both produce a centre that's deterministic and trivially testable, surrounded by a thin layer that does I/O.
>
> The FP framing adds something useful though — it's more explicit about *immutability* and about making illegal states unrepresentable through types. In Python I get some of that with frozen dataclasses for value objects and `Protocol` for ports. The practical version at Bold was that Lambda handlers became thin: parse the event, call a pure use case, serialise the result. All the logic worth testing sits in the middle with no AWS in sight."

---

## 6. When *not* to do this

**Have this ready — it's the follow-up that catches people who've only read the advocacy.**

> "This architecture costs indirection and mapping code. For a CRUD service over a well-understood schema, it's overhead — Django with fat models and an admin will ship faster and be easier to maintain, and pretending otherwise is dogma.
>
> Where it pays is when the business rules are complex enough that you want to test them independently of infrastructure, when the system will outlive its current tech choices, or when multiple entry points — an API, a queue consumer, a batch job — need to invoke the same logic. That last one is the most common practical trigger: the moment the same use case is needed from HTTP *and* from a worker, the logic has to live somewhere neither of them owns.
>
> I'd also say it's adoptable incrementally. You don't need a big-bang rewrite — extract one port for the most volatile dependency, get a fake in the tests, and expand from there. That's how the Bold refactoring worked, because you can't stop a payment system to re-architect it."

---

## 7. Today's build

Take yesterday's `Payment` aggregate and wire the full hexagon:

- [ ] The directory structure from §3, exactly.
- [ ] Driven ports: `PaymentRepository`, `EventPublisher`, `AcquirerGateway`, `Clock`.
- [ ] `PaymentApplicationService` with `authorize`, `capture`, `void` — **orchestration only.**
- [ ] Two repository adapters: in-memory and SQLite/SQLAlchemy. **Same tests must pass against both.**
- [ ] Two driving adapters: a FastAPI route and a CLI. **Both calling the same application service.**
- [ ] `import-linter` configured and passing.
- [ ] The test suite, with fakes, running in under a second.

**The "same tests against both repositories" step is the proof.** If a test needs changing when you swap the adapter, the abstraction leaked.

---

## 8. 🎯 Interview answers

**Q: "Explain hexagonal architecture."** → §2 + the vocabulary table + the symmetry point.

**Q: "What's the difference between hexagonal, clean, and onion?"** → §4. Lead with "they're the same idea," then differentiate by emphasis.

**Q: "What's a port and what's an adapter?"** → "A port is an interface the application defines; an adapter implements it or drives it. Driving adapters call in — HTTP, CLI, consumers. Driven adapters are called out to — database, queue, external API. The asymmetry matters: the application *implements* driving ports and *defines* driven ports."

**Q: "How do you know if you've actually done it?"** → The three tests in §1, and import-linter in CI.

**Q: "What does it cost?"** → §6. Mapping boilerplate and indirection; not worth it for CRUD.

---

## 9. Self-check

1. State the single idea shared by hexagonal, clean, and onion.
2. Port vs adapter. Driving vs driven — and which does the application implement?
3. Why did Cockburn draw a hexagon rather than a stack?
4. Why is `Clock` a port?
5. What does an application service contain, and what must it *not* contain?
6. What is the composition root?
7. What's the honest cost of this architecture?
8. How do you enforce the dependency rule mechanically?
9. What does "screaming architecture" mean, and what's the test?
10. How does "functional core, imperative shell" relate to this?
11. When would you *not* use hexagonal architecture?
12. How do you adopt it incrementally in a live system?

**Tomorrow: SOLID, properly — each principle with a real violation and fix.**
