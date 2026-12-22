# Day 30 — DDD Tactical Design

> The building blocks. **The single most-asked DDD question is "what is an aggregate?"** — and the answer that scores is about *consistency boundaries*, not about object graphs. Everything today is built around a payment domain, because that's the one you can defend under follow-up.

---

## 1. Entity vs Value Object — the foundational distinction

| | **Entity** | **Value Object** |
|---|---|---|
| **Identity** | Has one; two entities with identical attributes are still different | **None** — defined entirely by its attributes |
| **Equality** | By ID | **By value** |
| **Mutability** | Mutable (identity persists through change) | **Immutable — always** |
| **Lifecycle** | Tracked over time | Created, used, discarded |
| **Example** | `Payment`, `Merchant`, `Terminal` | `Money`, `CardNumber`, `Address`, `DateRange` |

**The test:** *"If two of these have identical attributes, are they the same thing?"* Two $50 amounts are the same $50 — value object. Two payments for $50 are different payments — entity.

### Value objects are underused, and using them well is a strong signal

```python
from dataclasses import dataclass
from enum import Enum

class Currency(str, Enum):
    CHF = "CHF"
    EUR = "EUR"

@dataclass(frozen=True)                       # frozen → immutable and hashable
class Money:
    amount_minor: int                         # integer minor units: CHF 42.50 → 4250 (ADR-002, Week 0 P0.1)
    currency: Currency

    def __post_init__(self) -> None:
        if not isinstance(self.amount_minor, int):
            raise TypeError("Money takes integer minor units, never float")

    def __add__(self, other: "Money") -> "Money":
        self._assert_same_currency(other)
        return Money(self.amount_minor + other.amount_minor, self.currency)

    def __sub__(self, other: "Money") -> "Money":
        self._assert_same_currency(other)
        return Money(self.amount_minor - other.amount_minor, self.currency)

    def __gt__(self, other: "Money") -> bool:
        self._assert_same_currency(other)
        return self.amount_minor > other.amount_minor

    def _assert_same_currency(self, other: "Money") -> None:
        if self.currency is not other.currency:
            raise CurrencyMismatch(f"cannot combine {self.currency} and {other.currency}")

    @property
    def is_positive(self) -> bool:
        return self.amount_minor > 0
```

(A `Decimal` amount quantized to the currency's precision is the other sound representation; what's never acceptable is a float. The program uses integer minor units throughout — see the Week 0 practice project P0.1.)

> 🎯 **Why this matters, and it's a great thing to say:** "Using a `Money` value object instead of a bare `Decimal` or, worse, a float, eliminates an entire class of bug by construction. You cannot accidentally add CHF to EUR, because the type won't let you. You cannot end up with a fractional rappen. And the currency can never drift away from the amount it belongs to, which is what happens the moment you store them in two separate columns and pass them as two separate arguments.
>
> This connects to something I care about generally — **making illegal states unrepresentable.** The alternative is validating everywhere and hoping you didn't miss a path. A value object validates once, at construction, and then the type system carries the guarantee for free."

**That "illegal states unrepresentable" phrase is from the functional design material in your own `general.md`** — you already believe this. Say it.

**More value objects worth modelling in a payment domain:** `CardNumber` (validates Luhn, stores only the last four plus a token), `AuthorizationCode`, `MerchantId`, `IdempotencyKey`, `DateRange`.

---

## 2. Aggregates — the concept they will ask about

> **An Aggregate is a cluster of entities and value objects treated as a single unit for data changes, with one entity designated the Aggregate Root. All external access goes through the root. The aggregate is the boundary of transactional consistency.**

Three properties, and you should state all three:

1. **The root is the only entry point.** Nothing outside holds a reference to an internal entity.
2. **The aggregate enforces its invariants** — the business rules that must *always* hold.
3. **One aggregate = one transaction.** Changes within an aggregate are atomic and immediately consistent. Changes *across* aggregates are eventually consistent, via domain events.

```python
class PaymentStatus(str, Enum):
    AUTHORIZED = "authorized"
    CAPTURED   = "captured"
    VOIDED     = "voided"
    REFUNDED   = "refunded"
    SETTLED    = "settled"

class Payment:                                    # ← Aggregate Root
    """Invariants enforced here:
       - total captured never exceeds the authorized amount
       - a payment can only be voided before capture
       - a payment can only be refunded after capture, and never for more than was captured
       - all Money in this aggregate shares one currency
    """

    def __init__(self, id: PaymentId, merchant_id: MerchantId, authorized: Money):
        if not authorized.is_positive:
            raise DomainError("authorized amount must be positive")
        self._id = id
        self._merchant_id = merchant_id
        self._authorized = authorized
        self._status = PaymentStatus.AUTHORIZED
        self._captures: list[Capture] = []        # internal entity — never exposed
        self._events: list[DomainEvent] = []

    # ---- behaviour, named in the ubiquitous language ----

    def capture(self, amount: Money, at: datetime) -> None:
        if self._status is not PaymentStatus.AUTHORIZED:
            raise IllegalTransition(f"cannot capture a {self._status.value} payment")
        if self.captured_total + amount > self._authorized:      # ← THE invariant
            raise OverCapture(
                f"capturing {amount} would exceed authorized {self._authorized}"
            )
        self._captures.append(Capture(amount=amount, at=at))
        if self.captured_total == self._authorized:
            self._status = PaymentStatus.CAPTURED
        self._record(PaymentCaptured(self._id, amount, at))

    def void(self, reason: str, at: datetime) -> None:
        if self._status is not PaymentStatus.AUTHORIZED:
            raise IllegalTransition("only an authorized payment can be voided")
        if self._captures:
            raise IllegalTransition("cannot void a partially captured payment")
        self._status = PaymentStatus.VOIDED
        self._record(PaymentVoided(self._id, reason, at))

    # ---- state exposed as queries, never as mutable references ----

    @property
    def captured_total(self) -> Money:
        zero = Money(0, self._authorized.currency)
        return sum((c.amount for c in self._captures), zero)

    @property
    def captures(self) -> tuple[Capture, ...]:
        return tuple(self._captures)              # ← copy, so callers can't mutate

    def pull_events(self) -> list[DomainEvent]:
        events, self._events = self._events, []
        return events

    def _record(self, event: DomainEvent) -> None:
        self._events.append(event)
```

### The four aggregate design rules

**1. Protect true invariants inside the boundary.** Ask: *"what rule must never be violated, even for a millisecond?"* Over-capture is one. "Merchant's daily volume under a limit" probably isn't — that can be eventually consistent.

**2. Design small aggregates.** The commonest mistake is a giant `Merchant` aggregate containing every payment, every terminal, every settlement. Consequences: you load megabytes to change one field, and every concurrent write to *anything* under that merchant contends on the same lock. **Prefer many small aggregates.**

**3. Reference other aggregates by identity, not by object reference.**
```python
self._merchant_id = merchant_id     # ✅ MerchantId — a value object
# self._merchant  = merchant        # ❌ a Merchant object drags in another aggregate
```
This keeps the boundary real and prevents accidental large object graphs.

**4. One aggregate per transaction; across aggregates, be eventually consistent** via domain events.

> 🎯 **The answer that scores 4/4:**
>
> "An aggregate is a consistency boundary. It's a cluster of objects with one root that's the only entry point, and its job is to enforce the invariants that must hold at every instant.
>
> The rule that makes it useful is **one aggregate per transaction.** Everything inside is immediately consistent and atomic; anything crossing the boundary is eventually consistent, coordinated by domain events. That's not an implementation detail — it's the design decision that determines your locking behaviour, your contention profile, and later, where you can split a service.
>
> Concretely, in a payment domain: `Payment` is an aggregate whose invariant is that captures never exceed the authorization, and that state transitions are legal — you can void before capture but not after. That rule has to hold atomically, so `capture()` and the invariant check live inside one transaction. But 'the merchant's daily settlement total' is a *different* aggregate, and I'd deliberately make that eventually consistent, because forcing it into the same transaction means every payment for a merchant contends on the merchant row. That's how you build a system that works fine in staging and serialises under real load.
>
> The two mistakes I watch for are aggregates that are too large — a `Merchant` that owns every payment, so you load a megabyte to change a flag — and holding object references across aggregate boundaries instead of referencing by ID, which quietly erases the boundary."

**That answer connects DDD to Week 1's isolation levels and Week 3's scaling.** Making that link explicitly is what senior sounds like.

---

## 3. Domain Events

**Something meaningful that happened in the domain. Past tense. Immutable. Named in the ubiquitous language.**

```python
@dataclass(frozen=True)
class DomainEvent:
    occurred_at: datetime
    event_id: UUID

@dataclass(frozen=True)
class PaymentCaptured(DomainEvent):
    payment_id: PaymentId
    amount: Money
```

**Naming:** `PaymentCaptured`, not `CapturePaymentEvent` or `PaymentCaptureHandler`. Past tense, no suffix noise. **An event is a fact — it already happened and cannot be rejected.** A *command* can be refused; an event cannot.

**How they're published — the aggregate records, the application layer dispatches:**

```python
# Application service — see Day 31 for where this lives
def capture_payment(self, cmd: CapturePayment) -> None:
    with self._uow:                                    # one transaction
        payment = self._uow.payments.get(cmd.payment_id)
        payment.capture(cmd.amount, self._clock.now())
        self._uow.payments.save(payment)
        for event in payment.pull_events():
            self._uow.outbox.add(event)                # ← Outbox, same transaction
        self._uow.commit()
    # a separate relay publishes from the outbox
```

> **Why the aggregate records rather than publishes:** "If the aggregate published directly to a broker, the domain would depend on infrastructure — and worse, you'd publish an event for a transaction that might still roll back. So the aggregate collects events, the application service drains them, and they're written to an outbox in the same transaction as the state change. That's the **Outbox pattern**, and it's the answer to the dual-write problem: the state change and the announcement can't diverge, because they're one local ACID transaction."

**Domain events vs integration events** — a distinction worth drawing:

- **Domain event** — internal, rich, uses your domain types, may change freely with the model.
- **Integration event** — published across a bounded context boundary. It's a **public contract**, so it must be versioned, backward-compatible, and expressed in primitives, not your internal types.

> "I keep them separate deliberately. If I publish my domain event directly, my internal model becomes a public API and I can't refactor it without breaking consumers. So the domain event is internal and free to change, and a translation step produces a stable integration event at the boundary. That's the Published Language pattern from strategic DDD."

---

## 4. Repositories

**A collection-like interface for aggregates. It hides persistence entirely — the domain doesn't know a database exists.**

```python
from typing import Protocol

class PaymentRepository(Protocol):          # ← the PORT, defined in the domain
    def get(self, id: PaymentId) -> Payment: ...
    def save(self, payment: Payment) -> None: ...
    def find_by_merchant(self, merchant_id: MerchantId) -> list[Payment]: ...
```

**Rules:**

- **One repository per aggregate root.** Not one per table, not one per entity. There is no `CaptureRepository`, because `Capture` is inside the `Payment` aggregate.
- **It returns fully-formed domain objects**, never rows or DTOs.
- **The interface is defined by the domain; the implementation lives in infrastructure.** That's dependency inversion, and it's the seam that makes the domain testable.
- **It's a collection abstraction, not a query API.** If you find yourself adding `find_by_status_and_date_range_ordered_by_amount`, you probably want a read model instead — see CQRS below.

**The testing payoff — this is the concrete answer to "why bother":**

```python
class InMemoryPaymentRepository:             # satisfies the Protocol structurally
    def __init__(self) -> None:
        self._store: dict[PaymentId, Payment] = {}
    def get(self, id): return self._store[id]
    def save(self, payment): self._store[payment.id] = payment
    def find_by_merchant(self, mid):
        return [p for p in self._store.values() if p.merchant_id == mid]

# Test the real business rule with no database, no mocks, no containers:
def test_cannot_capture_more_than_authorized():
    repo = InMemoryPaymentRepository()
    svc  = PaymentService(repo, FixedClock(...))
    svc.authorize(AuthorizePayment(payment_id="p1", merchant_id="m1",
                                   amount=Money(10_000, Currency.CHF)))           # CHF 100.00
    with pytest.raises(OverCapture):
        svc.capture(CapturePayment(payment_id="p1", amount=Money(15_000, Currency.CHF)))   # CHF 150.00
```

> "That test runs in microseconds, has no I/O, and fails only when the business rule breaks. Compare it to the same test with a mocked ORM session, where you'd be asserting on `session.add` calls — testing your mock's choreography rather than the rule. That difference is the entire practical argument for the repository pattern."

---

## 5. The rest of the tactical toolkit

### Domain Service
For domain logic that doesn't naturally belong to a single entity or value object — usually because it involves several aggregates or an external policy.

```python
class PaymentRoutingService:
    """Which acquirer should handle this payment? Not the Payment's job to know."""
    def select_acquirer(self, payment: Payment, rules: RoutingRules) -> AcquirerId: ...
```

⚠️ **The anti-pattern to name:** *"Domain services are where the anemic domain model hides. If every rule ends up in a `PaymentService` and `Payment` is a bag of getters and setters, you've written procedural code with classes. My rule is: put behaviour on the entity by default, and only reach for a domain service when the logic genuinely spans aggregates or needs a policy the entity shouldn't know about."*

### Application Service vs Domain Service — a favourite probe

| | Application Service | Domain Service |
|---|---|---|
| Contains | **Orchestration** — no business rules | **Business rules** |
| Knows about | Transactions, repositories, events, infrastructure ports | Only the domain |
| Example | `capture_payment()` — load, call, save, publish | `select_acquirer()` — a routing decision |

### Factory
Encapsulates complex creation, especially when the invariants at construction are non-trivial. Often just a `@classmethod` in Python:

```python
@classmethod
def authorize(cls, merchant: MerchantId, amount: Money, card: CardToken) -> "Payment":
    ...
```

### Specification
Encapsulates a business rule as a reusable, composable object — useful when the same predicate is needed for validation, selection, and querying.

```python
class HighRiskPayment:
    def is_satisfied_by(self, p: Payment) -> bool:
        return p.authorized.amount_minor > 1_000_000 or p.is_cross_border      # > CHF 10,000
```

### Unit of Work
Tracks changes across a business transaction and commits them atomically. **In Python this usually wraps the ORM session or the DB transaction**, exposed to the application layer as a context manager (see the code in §3).

### Anemic Domain Model — the anti-pattern to be able to name

**Objects with only data and no behaviour, with all logic in services.** Martin Fowler's point: it has the cost of object orientation (mapping, indirection) with none of the benefit. **If your `Payment` class is only `@dataclass` fields with a `PaymentService` doing everything to it, you have a procedural design wearing an OO costume.** Being able to identify this by name — and admit you've written it — reads very well.

---

## 6. CQRS — where it fits

**Command Query Responsibility Segregation: separate the model you write through from the model you read through.**

Aggregates are excellent for enforcing invariants on *writes* and terrible for reads — you don't want to load an aggregate graph to render a dashboard. So:

- **Write side:** commands → aggregates → events. Normalised, invariant-enforcing.
- **Read side:** queries → purpose-built read models. Denormalised, possibly a different store, possibly stale.

> "CQRS doesn't require event sourcing or two databases. The lightweight version — which is what I'd usually reach for — is just: writes go through the aggregate and repository, and reads go through a separate query service that runs SQL directly against a projection or a view. That gets you most of the benefit at almost no cost.
>
> The full version, with separate read stores updated by events, is worth it when read and write loads genuinely diverge — heavy reporting alongside high-frequency writes. The price is eventual consistency in the UI, which has to be a product decision, not a silent one."

**Event Sourcing** — store the sequence of events as the source of truth; current state is a left fold over them. **Gives a perfect audit trail and time travel.** Costs: schema evolution of old events, snapshotting for performance, and eventual consistency everywhere.

> **The honest take:** "Event sourcing is a great fit for a ledger, because a ledger is *already* an append-only event log — accountants invented event sourcing centuries before we did. It's a poor fit for most CRUD, where you pay all the complexity and get an audit trail you could have had from a history table."

---

## 7. Today's build

Implement the payment aggregate properly. **Type it, test it, run it.**

- [ ] `Money`, `PaymentId`, `MerchantId`, `IdempotencyKey` as frozen value objects with validation.
- [ ] `Payment` aggregate with `authorize`, `capture`, `void`, `refund` enforcing every invariant in §2.
- [ ] Domain events recorded on the aggregate; `pull_events()`.
- [ ] `PaymentRepository` Protocol + an in-memory implementation.
- [ ] **A test suite that exercises every invariant with zero I/O.** Target: full suite under 100ms.
- [ ] Deliberately write the *anemic* version too — a `@dataclass Payment` plus a `PaymentService` doing everything. **Compare the two test suites.** That comparison is your answer to "why does this matter."

---

## 8. Self-check

1. Entity vs value object — what's the test?
2. Why must value objects be immutable?
3. What does a `Money` value object prevent that a `Decimal` doesn't?
4. Define an aggregate. What are the three properties of the root?
5. **Why is "one aggregate per transaction" the rule?** What breaks if you ignore it?
6. Name two consequences of an aggregate that's too large.
7. Why reference other aggregates by ID rather than object reference?
8. Give an invariant that belongs inside a `Payment` aggregate and one that deliberately doesn't.
9. Why does the aggregate *record* events rather than publish them?
10. Domain event vs integration event — why keep them separate?
11. One repository per what? Why not one per table?
12. Application service vs domain service.
13. What is an anemic domain model and why is it an anti-pattern?
14. What's the lightweight version of CQRS?
15. Why is a ledger a natural fit for event sourcing?

**Tomorrow: Hexagonal, Clean, and Onion — where all of this gets wired to the outside world.**
