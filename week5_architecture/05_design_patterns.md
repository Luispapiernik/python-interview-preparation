# Day 33 — Design Patterns Catalog

> **The framing that scores:** patterns are *names for solutions*, so a team can say "use a circuit breaker here" instead of describing it for five minutes. They are vocabulary, not a shopping list. **And in Python, several GoF patterns are workarounds for limitations Python doesn't have** — knowing which ones marks the difference between someone who read the book and someone who's used them.

---

## 1. Creational

### Factory Method / Abstract Factory
**Problem:** decide which class to instantiate at runtime.
**Python:** usually a dict, a registry, or a `classmethod`. A full abstract-factory hierarchy is rarely warranted.

```python
# Idiomatic: registry
_GATEWAYS: dict[str, type[Gateway]] = {"visanet": VisanetGateway, "redeban": RedebanGateway}
def make_gateway(name: str) -> Gateway:
    return _GATEWAYS[name]()

# Idiomatic: named constructors on the class itself
class Payment:
    @classmethod
    def authorize(cls, merchant, amount, card) -> "Payment": ...
    @classmethod
    def rehydrate(cls, **row) -> "Payment": ...     # from persistence
```

### Builder
**Problem:** many optional construction parameters; step-by-step construction.
**Python:** keyword-only arguments and dataclasses cover most of it. A builder earns its place when construction is genuinely multi-step or has ordering rules.

```python
@dataclass(frozen=True, kw_only=True)
class QueryFilter:
    merchant: MerchantId | None = None
    status: PaymentStatus | None = None
    date_range: DateRange | None = None
```
**Fluent builder is still useful for query construction** — SQLAlchemy's `select().where().order_by()` is exactly this.

### Singleton
**Problem:** exactly one instance.
**Python: a module is already a singleton** — modules are cached in `sys.modules` and executed once.

```python
# ✅ config.py — this IS a singleton, idiomatically
settings = Settings()

# ✅ or, for lazy construction
@functools.cache
def get_client() -> Client:
    return Client(...)

# ❌ don't write the Java metaclass version
```
> **Say this:** "Singleton is also widely considered an anti-pattern — it's global state with a nicer name, it makes testing harder because you can't substitute it, and it hides dependencies. If something needs one instance, I'd rather construct it once at the composition root and inject it, so tests can pass a different one."

### Prototype
`copy.copy` / `copy.deepcopy`. Rarely written explicitly.

### Object Pool
Reuse expensive objects — **connection pools are the everyday example** (Week 1, Day 6: PgBouncer, SQLAlchemy's pool).

---

## 2. Structural

### Adapter ⭐
**Problem:** an existing interface doesn't match what a client needs.
**This is the workhorse.** Every driven adapter in hexagonal architecture is this pattern, and your Headcount365 middleware is it at system scale.

```python
class AcquirerGateway(Protocol):                  # what OUR domain wants
    def request_capture(self, ref: AuthorizationRef, amount: Money) -> CaptureOutcome: ...

class LegacyAcquirerAdapter:                      # wraps their awful SOAP API
    def __init__(self, soap_client): self._c = soap_client
    def request_capture(self, ref, amount) -> CaptureOutcome:
        resp = self._c.DoTransactionV2(                # their vocabulary
            txnRef=str(ref), amt=int(amount.amount * 100), curCd=amount.currency.value
        )
        return CaptureOutcome(                          # translated to ours
            approved=resp.rc == "00",
            reason=self._REASONS.get(resp.rc, "unknown"),
        )
```

**Adapter vs Facade vs Proxy — a classic probe:**

- **Adapter** — *converts* an interface to a different one. Intent: compatibility.
- **Facade** — *simplifies* a complex subsystem behind one entry point. Intent: ease of use.
- **Proxy** — *same* interface, adds control: lazy loading, caching, access control, remoting.

### Decorator ⭐
**Problem:** add behaviour without subclassing, composably.
**Python has language-level support** — but note the distinction:

```python
# Python's @decorator syntax — function transformation
@retry(times=3)
@timed
def call_acquirer(request): ...

# The GoF Decorator — same interface, wrapping an object, stackable
class CachingGateway:
    def __init__(self, inner: AcquirerGateway, cache): ...
    def request_capture(self, ref, amount):
        ...  # check cache, else delegate to self._inner

class InstrumentedGateway:
    def __init__(self, inner: AcquirerGateway, metrics): ...

gateway = InstrumentedGateway(CachingGateway(HttpGateway(), cache), metrics)
```
> **The object version is underrated and very useful in a hexagonal design** — you can add retry, caching, circuit breaking, and metrics to an adapter by wrapping, without the domain or the base adapter knowing. That's OCP in practice.

### Facade
One simple interface over a complex subsystem. **An application service is often a facade** over the domain.

### Proxy
Lazy loading (ORM relationship proxies), caching, access control, remote proxies (a gRPC stub).

### Composite
Treat individual objects and compositions uniformly. **Specifications compose this way** — `HighRisk() & CrossBorder()`.

### Bridge
Separate abstraction from implementation so both vary independently. Rare in Python; usually just composition.

### Flyweight
Share immutable state across many instances. `Currency` enum members, interned strings, `__slots__`-adjacent memory concerns.

---

## 3. Behavioural

### Strategy ⭐
**Problem:** swap an algorithm at runtime.
**Python: often just a function.**

```python
# The class hierarchy is usually unnecessary:
FeePolicy = Callable[[Payment], Money]

def flat_fee(p: Payment) -> Money: return Money(D("1000"), p.currency)
def percentage_fee(p: Payment) -> Money: return p.amount * D("0.029")

class PaymentService:
    def __init__(self, fee_policy: FeePolicy): self._fee = fee_policy
```
> "Strategy in Python is usually a first-class function. I'd introduce a class only when the strategy needs state or several related methods — at which point a Protocol is the right shape."

### Observer
In-process notification. **Pub/Sub is the distributed evolution** (Day 23) — the difference is the broker.

### Command ⭐
Encapsulate a request as an object. **This is why your application layer has `CapturePayment` DTOs** — it makes requests queueable, loggable, retryable, and testable.

```python
@dataclass(frozen=True)
class CapturePayment:
    payment_id: PaymentId
    amount: Money
    idempotency_key: IdempotencyKey
```

### State ⭐
**Behaviour changes with internal state. Payment lifecycles are the canonical case** — and worth doing well because it's *your* domain.

```python
# Simple version: guarded transitions on the aggregate
_LEGAL: dict[PaymentStatus, set[PaymentStatus]] = {
    PaymentStatus.AUTHORIZED: {PaymentStatus.CAPTURED, PaymentStatus.VOIDED},
    PaymentStatus.CAPTURED:   {PaymentStatus.SETTLED},
    PaymentStatus.SETTLED:    {PaymentStatus.REFUNDED},
    PaymentStatus.VOIDED:     set(),                # terminal
    PaymentStatus.REFUNDED:   set(),                # terminal
}

def _transition_to(self, new: PaymentStatus) -> None:
    if new not in _LEGAL[self._status]:
        raise IllegalTransition(f"{self._status.value} → {new.value}")
    self._status = new
```
> "An explicit transition table makes illegal states unrepresentable rather than merely unlikely, and it's self-documenting — a new engineer reads the table instead of reverse-engineering it from scattered `if` statements. For anything with a lifecycle and money attached, I'd always make the state machine explicit."

### Template Method
Fixed skeleton, subclasses fill steps. **In Python, often better as a function taking callables** — inheritance for algorithm variation is heavier than needed.

### Chain of Responsibility
Pass a request along handlers. **Middleware stacks are this** — FastAPI/Django middleware, WSGI/ASGI layers.

### Iterator
**Python's iterator protocol *is* this pattern**, built into the language. Generators make it three lines.

### Mediator
Centralise complex many-to-many communication. At system scale, an **orchestrator** (Step Functions) is a mediator.

### Memento
Capture and restore state. **Event sourcing plus snapshots is the distributed cousin.**

### Visitor
Add operations to a stable object hierarchy without modifying it. **`functools.singledispatch` is Python's answer** and is far cleaner than the double-dispatch version.

### Interpreter
Parse and evaluate a language. **You built one in C++** — say so. It's a concrete, unusual credential.

---

## 4. Enterprise and distributed patterns

**These are the ones a *senior* gets asked about** — GoF is table stakes, these separate levels.

| Pattern | Problem it solves |
|---|---|
| **Repository** ⭐ | Abstract persistence behind a collection interface |
| **Unit of Work** ⭐ | Group operations into one atomic business transaction |
| **Data Mapper vs Active Record** | Mapper keeps the domain ignorant of persistence (SQLAlchemy classic); Active Record couples them (Django ORM). **The trade-off: Active Record is faster to write, Data Mapper keeps the domain clean.** |
| **Identity Map** | One in-memory instance per identity within a transaction |
| **CQRS** ⭐ | Separate read and write models |
| **Event Sourcing** | Events are the source of truth; state is a fold |
| **Saga** ⭐ | Distributed transaction via compensating actions |
| **Outbox** ⭐ | Atomically persist state + event, relay after |
| **Inbox / dedup table** | Idempotent consumption |
| **Anticorruption Layer** ⭐ | Protect your model from a foreign one |
| **Strangler Fig** ⭐ | Incrementally replace a legacy system |
| **Circuit Breaker / Retry / Bulkhead / Timeout** ⭐ | Resilience (Day 20) |
| **Sidecar / Ambassador** | Cross-cutting concerns beside the app (service mesh) |
| **Backends for Frontends** | A tailored API gateway per client type |
| **Leader Election** | One active coordinator among replicas |
| **Materialized View / Projection** | Precomputed read model |
| **Competing Consumers** | Scale processing by adding workers to a queue |
| **Claim Check** | Put a large payload in storage, pass a reference through the queue |

### Strangler Fig — know this one properly

> "Named after the fig that grows around a host tree and eventually replaces it. You put a facade — usually a proxy or router — in front of the legacy system, then route one capability at a time to new implementations. The legacy system shrinks until it can be removed.
>
> Why it beats a rewrite: a big-bang rewrite means a long period with no delivered value, a feature freeze on the old system that nobody actually honours, and a single terrifying cutover. Strangler gives you incremental value, reversible steps, and a real rollback at every stage — you flip the route back. The cost is running both systems and keeping data consistent between them during the migration, which is genuinely hard and is the part people underestimate."

---

## 5. Anti-patterns — name these

| Anti-pattern | Symptom |
|---|---|
| **God Object / Blob** | One class knows and does everything |
| **Anemic Domain Model** | Data classes + service classes = procedural code in OO clothing |
| **Big Ball of Mud** | No discernible structure |
| **Spaghetti / Lasagna** | Tangled control flow / too many pointless layers |
| **Golden Hammer** | One favoured tool applied to every problem |
| **Premature optimisation** | Complexity added without measurement |
| **Speculative generality** | Abstractions for requirements that never arrive |
| **Primitive obsession** | Strings and ints where value objects belong |
| **Shotgun surgery** | One change touches many modules |
| **Distributed monolith** ⭐ | Microservices that must be deployed together — **the worst outcome, because you pay distribution costs and get no independence** |
| **Poltergeist** | Classes that exist only to call other classes |
| **Magic strings/numbers** | Uncaptured domain concepts |

> **The distributed monolith is worth emphasising:** "It's the failure mode of microservices done for the wrong reason. The tells are: a release train where services must ship together, shared database tables across services, and synchronous call chains three deep. You've taken on network latency, partial failure, and distributed debugging, and gained nothing — because you can't deploy or scale any piece independently. That's why I care so much about getting bounded contexts right before splitting anything."

---

## 6. 🎯 The interview answers

**Q: "What design patterns do you use?"**

> "I try to treat patterns as vocabulary for solutions I've arrived at, rather than a catalogue I apply upfront — pattern-first design is how you get an `AbstractSingletonProxyFactoryBean`.
>
> The ones I use constantly: **Adapter** and **Repository**, because dependency inversion at the integration and persistence boundaries is what makes a domain testable. **Strategy**, though in Python that's usually just passing a function. **State**, for anything with a lifecycle — payment status transitions especially, because an explicit transition table makes illegal states impossible rather than merely undocumented. And **Command**, which is what my application-layer DTOs are.
>
> At the distributed level: **Saga** and **Outbox**, because you can't have ACID across services and those two are how you get correctness anyway. **Anticorruption Layer** for third-party integrations — that's literally what the vendor-agnostic middleware I built at Headcount365 was. And the resilience set — circuit breaker, retry with jitter, bulkhead.
>
> The Python-specific caveat is that several GoF patterns exist to route around limitations Python doesn't have. Singleton is a module. Strategy is a first-class function. Decorator is syntax. Iterator is a protocol. Visitor is `singledispatch`. Writing the Java versions of those in Python is a code smell rather than good design."

**Q: "Which patterns are overused?"**
> "Singleton, because it's global state and it makes substitution in tests impossible. Abstract Factory, when a dict would do. And inheritance-based Template Method, where passing a function is simpler. The general failure is applying a pattern before you have the problem it solves — the indirection is a real, permanent cost and the flexibility is hypothetical."

**Q: "Difference between Adapter, Facade, and Proxy?"** → §2. Same structural shape, three different intents: convert, simplify, control.

---

## 7. Today's exercise

- [ ] Implement the **object-style Decorator** stack on your `AcquirerGateway`: `Instrumented(Caching(Retrying(Http())))`. Confirm the domain is unchanged.
- [ ] Replace the `if/elif` acquirer selection with a **registry** (Factory + OCP).
- [ ] Make the payment lifecycle an explicit **State** transition table. Write a test asserting every illegal transition raises.
- [ ] Implement a **Circuit Breaker** wrapping the gateway — closed/open/half-open, with a failure threshold and reset timeout.
- [ ] Implement the **Outbox** — write event rows in the same transaction as the aggregate; a relay function drains and publishes.
- [ ] Sketch a **Strangler Fig** plan for one legacy component you know: what's the facade, what's the first slice, how do you roll back?

---

## 8. Self-check

1. What are patterns actually *for*?
2. Which GoF patterns are redundant in Python, and what replaces each?
3. Adapter vs Facade vs Proxy.
4. Why is Singleton considered an anti-pattern? What's the Python-idiomatic alternative?
5. When does Strategy deserve a class rather than a function?
6. Why make a state machine's transitions explicit?
7. Data Mapper vs Active Record — the trade-off.
8. What problem does the Outbox pattern solve, exactly?
9. What is Strangler Fig and why does it beat a rewrite? What's its hardest part?
10. What is a distributed monolith, and what are its three tells?
11. Name five anti-patterns and their symptoms.
12. What's the Rule of Three's relationship to patterns?

**Tomorrow: architecture practices — ADRs, quality attributes, trade-off analysis, and how you actually make and defend decisions.**
