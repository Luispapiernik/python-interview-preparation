# Day 22 — Design Patterns and SOLID

> **Solution Architecture scored 2/4** with the note *"answered almost all my questions given the time."* Their checklist: Patterns · Microservices · SOLID. The gap was Pub/Sub (tomorrow). Today solidifies patterns and SOLID with Python-specific framing — because reciting Java patterns in a Python interview reads as memorised rather than understood.
>
> **This is the one-day survey.** Week 5 goes deep on the same ground: SOLID with refactorings (Day 32), the pattern catalogue with code (Day 33), DDD (Days 29–30) and hexagonal architecture (Day 31). Learn the map here; earn the depth there.

---

## 1. SOLID — with the Python-native version of each

### S — Single Responsibility
**"A class should have one reason to change."** The emphasis on *reason to change* matters: it's about who requests changes, not about method count.

❌ `User` that validates, persists, and sends email → three stakeholders, three reasons to change.
✅ `User` (domain), `UserRepository` (persistence), `EmailService` (notification).

### O — Open/Closed
**"Open for extension, closed for modification."** Adding a payment method shouldn't mean editing the dispatcher.

```python
# ❌ every new type edits this function
def process(kind, amount):
    if kind == "card": ...
    elif kind == "twint": ...

# ✅ Python-native: a registry, or functools.singledispatch
from typing import Protocol
class PaymentMethod(Protocol):
    def charge(self, amount: int) -> Receipt: ...

PROCESSORS: dict[str, PaymentMethod] = {}
def register(name):
    def deco(cls): PROCESSORS[name] = cls(); return cls
    return deco
```

### L — Liskov Substitution
**"Subtypes must be substitutable for their base types without breaking correctness."** Violations: strengthening preconditions, weakening postconditions, throwing new exceptions, changing semantics.

The canonical example: `Square(Rectangle)` breaks because setting width on a Square also changes height, violating what callers of `Rectangle` may assume.

**In Python this manifests as signature and contract violations** — an override that requires more arguments, or returns `None` where the base returned a value. `mypy` catches many but not the semantic ones.

### I — Interface Segregation
**"Don't force clients to depend on methods they don't use."** Prefer several small protocols to one fat interface. Python's `typing.Protocol` is ideal — **structural typing means a class satisfies a protocol without inheriting from it.**

```python
from typing import Protocol
class Readable(Protocol):
    def read(self) -> bytes: ...
# Anything with a .read() satisfies this. No inheritance, no registration.
```

### D — Dependency Inversion
**"Depend on abstractions, not concretions. High-level modules shouldn't depend on low-level ones."**

**This is the principle underneath Hexagonal Architecture, which your CV already claims** — so have a concrete instance ready:

```python
# Domain layer defines the port (the abstraction it needs)
class PaymentGateway(Protocol):
    def charge(self, amount: int, token: str) -> ChargeResult: ...

# Domain depends only on the protocol
class CheckoutService:
    def __init__(self, gateway: PaymentGateway):     # injected
        self._gateway = gateway

# Infrastructure implements the adapter
class StripeGateway:
    def charge(self, amount: int, token: str) -> ChargeResult: ...
```

> 🎯 **Say this:** "Dependency inversion is what makes the domain testable in isolation. In the checkout service above, the test injects a fake gateway — no network, no Stripe sandbox, no mocking library needed. That's the practical payoff, and it's the same reason the hexagonal refactoring work I led at Bold mattered: the payment domain logic stopped importing boto3, so it became unit-testable without simulating AWS."

**That sentence connects SOLID → Hexagonal → testing → your actual CV bullet.** It's worth more than a perfect definition.

---

## 2. Patterns — organised by the problem they solve

### Creational

| Pattern | Problem | Python note |
|---|---|---|
| **Factory Method / Abstract Factory** | Decide *which* class to instantiate at runtime | Often just a dict or `singledispatch`; a whole class hierarchy is usually overkill |
| **Builder** | Many optional construction parameters | Keyword-only args + dataclasses cover most cases |
| **Singleton** | Exactly one instance | **A module *is* a singleton in Python** — modules are cached in `sys.modules`. Don't write the Java version. |
| **Prototype** | Clone an existing object | `copy.deepcopy` |

### Structural

| Pattern | Problem |
|---|---|
| **Adapter** | Make an incompatible interface fit — *your Headcount365 vendor-agnostic middleware is literally this pattern at system scale* |
| **Decorator** | Add behaviour without subclassing — **Python has language-level support** |
| **Facade** | Simplify a complex subsystem behind one interface |
| **Proxy** | Control access — lazy loading, caching, access control |
| **Composite** | Treat individual objects and compositions uniformly (trees) |

### Strategy in Python: a class or just a function?

```python
from typing import Callable, Protocol

# Class-based: worth it when a strategy has configuration or several methods
class DiscountPolicy(Protocol):
    def apply(self, total_minor: int) -> int: ...

class VolumeDiscount:
    def __init__(self, threshold: int, pct: int): self.threshold, self.pct = threshold, pct
    def apply(self, total_minor: int) -> int:
        return total_minor * (100 - self.pct) // 100 if total_minor >= self.threshold else total_minor

# Function-based: the same idea with no ceremony — a strategy IS a callable
Discount = Callable[[int], int]
def seasonal(total_minor: int) -> int: return total_minor * 90 // 100
def no_discount(total_minor: int) -> int: return total_minor

def checkout(total_minor: int, discount: Discount = no_discount) -> int:
    return discount(total_minor)

checkout(10_000, seasonal)                         # 9000
checkout(10_000, VolumeDiscount(5_000, 5).apply)   # 9500 — a bound method is a callable too
```

Use the function form by default; use the class form when the strategy carries state (thresholds, rates) or exposes more than one operation.

### Behavioural

| Pattern | Problem |
|---|---|
| **Strategy** | Swap algorithms at runtime — **in Python, often just a function passed as an argument** |
| **Observer** | Notify dependents of state change — the in-process ancestor of Pub/Sub |
| **Command** | Encapsulate a request as an object — enables undo, queuing, logging |
| **Template Method** | Fixed algorithm skeleton, subclasses fill steps |
| **Chain of Responsibility** | Pass a request along handlers — middleware stacks are this |
| **State** | Behaviour changes with internal state — **payment state machines are the canonical case** |
| **Iterator** | Sequential access — **Python's iterator protocol is this, built in** |

### Architectural / distributed — the ones a senior gets asked

| Pattern | Problem |
|---|---|
| **Repository** | Abstract persistence behind a collection-like interface |
| **Unit of Work** | Group operations into one transaction |
| **CQRS** | Separate read and write models when their needs diverge |
| **Event Sourcing** | Store the sequence of events, derive state — gives a perfect audit trail |
| **Saga** | Distributed transaction via compensating actions |
| **Outbox** | Atomically persist state + the event to publish, then relay it |
| **Circuit Breaker / Bulkhead / Retry** | Resilience (Day 20) |
| **Sidecar / Ambassador** | Cross-cutting concerns beside the app (service mesh) |
| **Strangler Fig** | Incrementally replace a legacy system |

---

## 3. 🎯 The answer that separates seniors

**Q: "What design patterns do you use?"**

**The weak answer lists patterns. The strong answer is skeptical of them:**

> "I try to reach for patterns as *names for solutions I've arrived at*, rather than as a catalogue I apply upfront — because pattern-first design is a reliable way to get an AbstractSingletonProxyFactoryBean.
>
> The ones I actually use regularly: **Repository** and **Adapter**, because dependency inversion at the persistence and integration boundaries is what makes a domain testable. **Strategy**, though in Python that's usually just passing a function rather than building a class hierarchy. **State**, for anything with a lifecycle — payment status transitions especially, because an explicit state machine makes the illegal transitions impossible rather than merely unlikely.
>
> And at the distributed level: **Saga** and **Outbox**, because once you have more than one service you can't have ACID across them, and those two are how you get correctness anyway.
>
> The Python-specific caveat I'd add is that several GoF patterns exist to work around limitations Python doesn't have. Singleton is a module. Strategy is a first-class function. Decorator is language syntax. Iterator is a protocol. Writing the Java version of those in Python is a code smell, not good design."

**That last paragraph is the differentiator.** It demonstrates you understand *why* patterns exist rather than just what they are.

---

## 4. Architectural styles

**Layered** — presentation / application / domain / infrastructure. Simple; risks becoming a big ball of mud with leaky layers.

**Hexagonal (Ports & Adapters)** — domain at the centre, ports are interfaces the domain defines, adapters implement them. Dependencies point *inward*. **Your CV claims this — be ready to draw it.**

**Clean / Onion** — same idea, more prescribed layers. Also on your CV.

**DDD** — Entities, Value Objects, Aggregates (with the aggregate root as the consistency boundary), Repositories, Domain Events, Bounded Contexts, Ubiquitous Language. **You list DDD on your CV; know that an aggregate is the transactional consistency boundary** — that's the single most-asked DDD question, and it connects straight to database isolation levels from Week 1.

**Event-driven** — tomorrow.

**Microservices vs monolith** — see tomorrow, but have the position ready: *"Start with a well-modularised monolith. Extract services when you have a specific reason — independent scaling, independent deployment cadence, or team autonomy at a size where coordination is the bottleneck. Microservices trade a code-complexity problem for a distributed-systems problem, and distributed systems problems are harder."*

**And the functional angle from your own `general.md`:** the "functional core, imperative shell" idea you noted — pure business logic in the centre, side effects pushed to the edges — **is the same insight as Hexagonal Architecture arrived at from a different direction.** Saying that connects two things most candidates keep separate.

---

## 5. Self-check

1. State each SOLID principle in one sentence, with a Python example.
2. Why is Liskov violated by `Square(Rectangle)`?
3. What is `typing.Protocol` and why does structural typing suit Interface Segregation?
4. How does Dependency Inversion make code testable? Give a concrete case.
5. Which GoF patterns are redundant in Python, and why?
6. Repository vs Unit of Work.
7. What is an aggregate in DDD, and what boundary does it define?
8. Saga vs 2PC — why do microservices prefer Saga?
9. What is the Outbox pattern and what problem does it solve?
10. When would you extract a microservice from a monolith?

**Tomorrow: Pub/Sub — the specific gap noted in your Solution Architecture score.**
