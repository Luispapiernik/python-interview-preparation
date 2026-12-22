# Day 32 — SOLID and Design Principles, Properly

> Day 22 gave you the summary. Today is the depth: each principle with a **real violation**, the **fix**, and the **cost** of applying it. Interviewers distinguish candidates by whether they know when a principle is *wrong* to apply — anyone can recite five definitions.

---

## S — Single Responsibility Principle

> **"A class should have only one reason to change."** — Robert Martin

**The commonly-taught version is wrong.** "A class should do one thing" is vague and leads to absurdity — a class with one method each. Martin later clarified the real formulation:

> **"A module should be responsible to one, and only one, actor."**

**It's about *who requests the change*, not about method count.**

### The canonical violation

```python
class Payment:
    def calculate_fee(self) -> Money: ...        # Finance requests changes here
    def save(self) -> None: ...                  # DBA / platform team
    def to_pdf_receipt(self) -> bytes: ...       # Marketing / design
```

Three actors, three reasons to change, one class. When Finance changes the fee rule, the change ships alongside receipt rendering — so a design change can break fee calculation. **That coupling is the actual harm**, not aesthetics.

### The fix
```python
class Payment: ...                  # the domain model and its rules
class FeePolicy:                    # Finance owns this
    def fee_for(self, payment: Payment) -> Money: ...
class PaymentRepository: ...        # platform owns this
class ReceiptRenderer:              # design owns this
    def render(self, payment: Payment) -> bytes: ...
```

> 🎯 **The senior framing:** "SRP is about aligning module boundaries with organisational boundaries. The question isn't 'does this class do too much' — it's 'how many different people, for different reasons, will ask me to change this file.' If Finance and Design both have a stake in one class, their changes will collide, and one team's release will be blocked on the other's review.
>
> **The cost of over-applying it** is real: split too aggressively and you get shotgun surgery, where a single logical change requires edits across eight files. That's the failure mode in the other direction, and it's just as expensive."

**Related smells:** *Divergent Change* (one class changed for many reasons — SRP violation) vs *Shotgun Surgery* (one change touching many classes — over-applied SRP).

---

## O — Open/Closed Principle

> **"Software entities should be open for extension, but closed for modification."** — Bertrand Meyer

Adding a new case should mean **adding** code, not **editing** existing, tested, working code.

### The violation
```python
def route_payment(payment, acquirer_name):
    if acquirer_name == "credibanco":
        return CredibancoClient().send(payment)
    elif acquirer_name == "redeban":
        return RedebanClient().send(payment)
    elif acquirer_name == "visanet":                 # ← every new acquirer edits this
        return VisanetClient().send(payment)
```

**Every new acquirer means editing a function that already works and is already tested — and re-testing all of it.**

### Three Python-idiomatic fixes

```python
# 1. Registry + Protocol — my default
class AcquirerGateway(Protocol):
    def send(self, payment: Payment) -> Outcome: ...

_ACQUIRERS: dict[str, AcquirerGateway] = {}

def register(name: str):
    def deco(cls):
        _ACQUIRERS[name] = cls()
        return cls
    return deco

@register("visanet")                                  # ← new file, no edits elsewhere
class VisanetClient:
    def send(self, payment: Payment) -> Outcome: ...

def route_payment(payment: Payment, acquirer: str) -> Outcome:
    return _ACQUIRERS[acquirer].send(payment)         # never changes again
```

```python
# 2. functools.singledispatch — extension by type
from functools import singledispatch

@singledispatch
def serialize(event: DomainEvent) -> dict:
    raise NotImplementedError(type(event))

@serialize.register
def _(event: PaymentCaptured) -> dict: ...            # register from anywhere

# 3. Strategy injected as a plain function — the lightest option
def route_payment(payment: Payment, send: Callable[[Payment], Outcome]) -> Outcome:
    return send(payment)
```

> **The caveat that matters:** "OCP is easy to over-apply. Building a plugin architecture for something that has had exactly two implementations for three years is speculative generality — you've paid indirection cost for flexibility you never used. **My rule is the Rule of Three: hardcode the first, notice the second, abstract on the third**, because by then you actually know what varies. Guessing the axis of variation upfront is usually wrong, and a wrong abstraction is more expensive than duplication."

---

## L — Liskov Substitution Principle

> **"If S is a subtype of T, objects of type T may be replaced with objects of type S without altering the correctness of the program."** — Barbara Liskov

**The most precisely-defined and most-violated of the five.** It's about *behavioural* contracts, not just signatures.

**The four rules:**

| Rule | Meaning |
|---|---|
| **Preconditions cannot be strengthened** | A subtype can't demand *more* of its caller |
| **Postconditions cannot be weakened** | A subtype must deliver *at least* as much |
| **Invariants must be preserved** | Base-class guarantees still hold |
| **History constraint** | A subtype can't allow state changes the base forbade (e.g. mutating an immutable) |

### Violations

```python
# 1. Strengthened precondition
class Acquirer:
    def capture(self, amount: Money) -> Outcome: ...      # any positive amount

class LimitedAcquirer(Acquirer):
    def capture(self, amount: Money) -> Outcome:
        if amount.amount > 1000:
            raise ValueError("over limit")                # ← demands MORE. Breaks callers.
```

```python
# 2. The classic — Square/Rectangle
class Rectangle:
    def set_width(self, w): self._w = w
    def set_height(self, h): self._h = h

class Square(Rectangle):
    def set_width(self, w): self._w = self._h = w         # ← changes height too!

def stretch(r: Rectangle):
    r.set_width(5); r.set_height(4)
    assert r.area() == 20            # holds for Rectangle, fails for Square
```

**The lesson people miss:** the problem isn't that a square isn't a rectangle mathematically. **It's that a *mutable* square isn't a substitutable mutable rectangle.** Make both immutable and the violation disappears — `with_width()` returning a new object breaks nothing. **Immutability eliminates a whole class of LSP violations**, which is a genuinely good observation to offer.

```python
# 3. Throwing on an inherited operation — the stdlib-adjacent one
class ReadOnlyList(list):
    def append(self, x): raise NotImplementedError    # ← violates the list contract
```

> 🎯 **The answer:** "LSP says a subtype must honour the base type's contract — not just its signature, but its behaviour. Concretely: it can't require more from callers, promise less, break invariants, or throw where the base didn't.
>
> The tell in a codebase is `isinstance` checks in client code. If a caller has to ask 'is this actually a `Square`?' before deciding what to do, substitutability has already failed and the inheritance is doing nothing for you.
>
> The Square/Rectangle example is usually told as 'inheritance is tricky,' but I think the real lesson is about mutability. An immutable square substitutes for an immutable rectangle perfectly — the violation only exists because setters let you change one dimension independently. That's another argument for value objects."

---

## I — Interface Segregation Principle

> **"Clients should not be forced to depend on methods they do not use."**

### Violation
```python
from typing import Protocol
class PaymentGateway(Protocol):
    def authorize(self, payment): ...
    def capture(self, ref, amount): ...
    def refund(self, ref, amount): ...
    def tokenize_card(self, card): ...
    def generate_settlement_report(self, day): ...

class SimpleAcquirer:                      # only does auth and capture
    def refund(self, ref, amount): raise NotImplementedError          # ← smell
    def tokenize_card(self, card): raise NotImplementedError
```

**`NotImplementedError` in an implementation is the diagnostic** — it means the interface is too fat, *and* it's simultaneously an LSP violation.

### Fix — small, composable protocols
```python
class Authorizer(Protocol):
    def authorize(self, payment: Payment) -> Outcome: ...

class Capturer(Protocol):
    def capture(self, ref: AuthorizationRef, amount: Money) -> Outcome: ...

class Refunder(Protocol):
    def refund(self, ref: CaptureRef, amount: Money) -> Outcome: ...

# A full-service acquirer satisfies all three, structurally, with no inheritance:
class FullAcquirer:
    def authorize(self, payment): ...
    def capture(self, ref, amount): ...
    def refund(self, ref, amount): ...

# And each consumer depends only on what it uses:
def process_refund(gateway: Refunder, ref: CaptureRef, amount: Money) -> Outcome: ...   # can't even see capture()
```

> **Why Python is unusually good at ISP:** "`typing.Protocol` gives structural subtyping — a class satisfies a protocol by having the right methods, with no inheritance and no registration. That means I can define a narrow protocol *at the point of use*, describing exactly what that consumer needs, without touching the implementing classes at all. In a nominally-typed language you'd have to modify the implementer to declare it implements the new interface. Here the consumer defines its own requirement, which is ISP taken to its logical end."

---

## D — Dependency Inversion Principle

> **"High-level modules should not depend on low-level modules. Both should depend on abstractions. Abstractions should not depend on details; details should depend on abstractions."**

**This is the principle that generates hexagonal architecture.** Day 31 is DIP applied at system scale.

```python
# ❌ high-level policy depends on low-level detail
class PaymentService:
    def __init__(self):
        self._db = PostgresConnection(...)      # concrete, hardcoded
        self._sns = boto3.client("sns")         # now untestable without AWS

# ✅ both depend on an abstraction the HIGH-LEVEL module owns
class PaymentRepository(Protocol):              # defined next to PaymentService
    def save(self, p: Payment) -> None: ...

class PaymentService:
    def __init__(self, repo: PaymentRepository, publisher: EventPublisher):
        self._repo = repo
        self._publisher = publisher
```

**The subtlety most people miss, and the one that scores:**

> "The part of DIP that gets skipped is *who owns the abstraction*. It's not enough to introduce an interface — **the interface must belong to the high-level module, not the low-level one.** If `PaymentRepository` lives in the persistence package alongside its SQLAlchemy implementation, the dependency hasn't been inverted, it's just been indirected: the domain still points outward at an infrastructure package. Put the Protocol in the domain, where the domain declares what it needs, and the arrow genuinely flips.
>
> That's exactly why in a hexagonal layout the driven ports live in `domain/ports.py` rather than in `infrastructure/`."

**DI vs DIP** — a common conflation worth correcting: **Dependency Injection is a technique** (pass dependencies in rather than constructing them). **Dependency Inversion is a principle** about which direction the source dependencies point. You can inject a concrete class and satisfy neither.

---

## 2. Beyond SOLID — the principles that come up

### Coupling and cohesion — the underlying theory

**All of SOLID is in service of low coupling and high cohesion.** Being able to name the taxonomy is a strong signal:

**Coupling, worst to best:**

| Type | Description |
|---|---|
| **Content** | One module reaches into another's internals |
| **Common** | Shared global state |
| **Control** | One passes a flag telling the other *how* to behave (`process(x, validate=True)`) |
| **Stamp** | Passes a whole structure when only a field is needed |
| **Data** | Passes only what's needed ✅ |
| **Message** | Communicates only via messages/events ✅✅ |

**Cohesion, worst to best:** Coincidental → Logical → Temporal → Procedural → Communicational → Sequential → **Functional** (everything in the module contributes to one well-defined task) ✅

> "The `utils.py` file is the canonical coincidental cohesion — things grouped because they had nowhere else to go. It's a reliable signal that boundaries weren't thought about."

### GRASP (Larman) — worth naming
**Information Expert** (assign a responsibility to the class that has the data — the antidote to anemic models) · **Creator** · **Controller** · **Low Coupling** · **High Cohesion** · **Polymorphism** · **Pure Fabrication** · **Indirection** · **Protected Variations**.

### The pragmatic set

| Principle | Statement | The counterweight |
|---|---|---|
| **DRY** | Every piece of knowledge has one authoritative representation | **DRY is about *knowledge*, not *code text*.** Two identical lines that change for different reasons are not duplication — deduplicating them creates coupling. This is the most over-applied principle in software. |
| **KISS** | Prefer the simplest thing that works | Simple ≠ easy; sometimes the simple solution takes longer to find |
| **YAGNI** | Don't build for hypothetical futures | Doesn't excuse ignoring known requirements |
| **Law of Demeter** | Talk only to immediate collaborators — `a.b().c().d()` is a smell | Can produce excessive delegation wrappers |
| **Composition over inheritance** | Prefer has-a to is-a | Inheritance is fine for genuine specialisation |
| **Tell, don't ask** | Send commands to objects; don't query state and decide externally | The direct fix for anemic models |
| **Principle of least astonishment** | Behave the way a reader expects | |

> 🎯 **On DRY — this is a high-value thing to say:** "DRY is the principle I see misapplied most. It's stated as 'every piece of *knowledge* must have a single authoritative representation' — knowledge, not characters. If two modules have similar-looking code that changes for different business reasons, extracting a shared helper couples two things that should be free to diverge, and the next change adds a boolean flag to the helper, and then another. **Duplication is cheaper than the wrong abstraction** — Sandi Metz's formulation. I'd rather wait for the third occurrence and see the real pattern than guess at the second."

---

## 3. 🎯 The interview answers

**Q: "Explain SOLID."** — Don't recite. Structure it:

> "They're five principles aimed at the same outcome: code that can absorb change without cascading edits.
>
> **SRP** — one reason to change, meaning one *actor* requesting changes. It's about aligning module boundaries with organisational ones.
> **OCP** — extend by adding, not editing. In Python usually a registry plus a Protocol, or `singledispatch`.
> **LSP** — subtypes must honour the base's behavioural contract: no stronger preconditions, no weaker postconditions, no new exceptions. The tell is `isinstance` checks in client code.
> **ISP** — narrow interfaces. `NotImplementedError` in an implementation means the interface is too fat.
> **DIP** — depend on abstractions, and critically, the abstraction belongs to the *high-level* module. That's what generates hexagonal architecture.
>
> What I'd add is that all five are in service of low coupling and high cohesion, and that every one of them has an over-application failure mode. SRP taken too far gives you shotgun surgery. OCP applied speculatively gives you a plugin system for something with two implementations. Knowing when *not* to apply them is the part that takes experience."

**Q: "Which do you find most useful?"**
> "DIP, by a distance — because it's the one with a measurable payoff. When the domain depends on abstractions it owns, the business rules become testable without infrastructure, and that changes how the team works day to day. The others improve the code; DIP changes what's possible to test."

**Q: "Have you seen SOLID hurt a codebase?"**
> "Yes — over-applied OCP and DRY. A codebase where every conceivable variation point had an abstract factory behind it, so tracing one request meant opening nine files, and none of the flexibility was ever used. And shared helpers extracted on the second occurrence that then accumulated flags as the two callers diverged. The corrective I use is the Rule of Three and asking 'what specifically do I expect to change here?' If I can't name it, I don't abstract for it."

---

## 4. Today's exercise

Take the anemic version of the payment service you wrote on Day 30 and refactor it, **one principle at a time**, committing after each:

1. **SRP** — identify the actors. Separate fee policy, persistence, and receipt rendering.
2. **OCP** — replace the acquirer `if/elif` chain with a registry + Protocol. Add a third acquirer without editing existing files.
3. **LSP** — find or introduce a violation (a subclass that throws, or strengthens a precondition), then fix it by making the type immutable or by composing instead.
4. **ISP** — split the fat `PaymentGateway` protocol into `Authorizer` / `Capturer` / `Refunder`. Note which consumers get narrower.
5. **DIP** — move the port Protocols *into the domain package*. Confirm with `import-linter` that the domain no longer imports infrastructure.

**Write down, for each step, what got easier and what got more indirect.** That honest ledger is what you'd say in an interview.

---

## 5. Self-check

1. State SRP in terms of *actors*. Why is "does one thing" a bad formulation?
2. Divergent change vs shotgun surgery.
3. Three Python-idiomatic ways to satisfy OCP.
4. What's the Rule of Three and what does it protect against?
5. State LSP's four behavioural rules.
6. Why does the Square/Rectangle problem disappear with immutability?
7. What client-code smell indicates an LSP violation?
8. What does `NotImplementedError` in an implementation tell you?
9. Why does `typing.Protocol` make ISP easier than nominal typing?
10. **Who must own the abstraction under DIP, and why does it matter?**
11. Dependency injection vs dependency inversion.
12. Name three coupling types from worst to best.
13. What is DRY actually about, and what's the cost of over-applying it?
14. Give an example of SOLID hurting a codebase.

**Tomorrow: the design patterns catalog.**
