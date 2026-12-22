# Day 22 — Design Patterns and SOLID

> **Solution Architecture scored 2/4** with the note *"answered almost all my questions given the time."* Their checklist: Patterns · Microservices · SOLID. The gap was Pub/Sub (tomorrow). Today solidifies patterns and SOLID with Python-specific framing — because reciting Java patterns in a Python interview reads as memorised rather than understood.
>
> **This is the first contact with the whole map.** Every principle and pattern named here has a small before/after example, so you can follow it without other sources. Week 5 goes deeper on the same ground: SOLID with refactorings (Day 32), the pattern catalogue with trade-offs (Day 33), DDD (Days 29–30) and hexagonal architecture (Day 31).

**How to read the code.** Each block runs on its own with the standard library (Python 3.12 or later). Money is always an `int` in *minor units* (Rappen, cents): 10_000 means CHF 100.00. Floats cannot represent most decimal amounts exactly, so they are never used for money.

---

## 1. SOLID — with the Python-native version of each

### 1.1 The problem: the cost of the second change

The first version of any program is easy to write. The expensive part is the change you make six months later. You open the checkout code to add a payment method, and you find that the fee calculation, the SQL and the email text are in the same function. To change one, you must understand all three, and you may break any of them.

Two words describe this problem precisely:

- **Coupling** is how much one piece of code must know about another. If changing module A forces you to change module B, they are coupled.
- **Cohesion** is how strongly the contents of one module belong together. A module that only calculates fees has high cohesion. A `utils.py` with date parsing and card masking has low cohesion.

Good design means **low coupling between modules, high cohesion inside them**. SOLID is five practical rules that push in that direction. The name is an acronym: each letter is one principle, and the subsections below take them in order.

Two more words appear in every principle:

- A **client** (or caller) is code that uses other code. It is not a customer here.
- An **abstraction** is a description of *what* something can do, without saying *how*. In Python that is usually a `typing.Protocol` or an abstract base class (ABC). A **concretion** is a real implementation, such as a class that talks to PostgreSQL.

A **Protocol** is used in most examples below, so here it is once. It lists the methods an object must have:

```python
from typing import Protocol


class Notifier(Protocol):
    def send(self, to: str, text: str) -> None: ...      # "..." means: no body, only the shape


class ConsoleNotifier:                                    # does not mention Notifier at all
    def send(self, to: str, text: str) -> None:
        print(f"to {to}: {text}")


def welcome(notifier: Notifier) -> None:                  # accepts anything with the right send()
    notifier.send("ana", "welcome")


welcome(ConsoleNotifier())
```

Output:

```text
to ana: welcome
```

`ConsoleNotifier` never says that it implements `Notifier`. A type checker such as `mypy` or `pyright` compares the methods and accepts it. This is **structural typing**: the structure decides. The opposite is **nominal typing**: the class must name its parent, as with `class ConsoleNotifier(NotifierABC)`. At runtime Python checks neither; the call works if the method exists.

### S — Single Responsibility

**"A class should have one reason to change."** The emphasis on *reason to change* matters: it's about who requests changes, not about method count.

**The problem.** This class works, and three different groups of people will ask you to edit it:

```python
class Payment:
    def __init__(self, amount: int, email: str) -> None:
        self.amount = amount
        self.email = email

    def fee(self) -> int:                       # Finance asks for changes here
        return self.amount * 29 // 1000         # 2.9 %

    def save(self) -> str:                      # the platform team asks for changes here
        return f"INSERT INTO payment VALUES ({self.amount})"

    def receipt(self) -> str:                   # Marketing asks for changes here
        return f"Dear {self.email}, you paid {self.amount / 100:.2f}"


print(Payment(10_000, "ana@example.com").receipt())
```

Output:

```text
Dear ana@example.com, you paid 100.00
```

When Marketing changes the receipt, the release contains a new version of the file that computes fees. The tests for fees must run, the reviewer must check that fees did not move, and two teams can have a merge conflict in the same class. That is the harm. The number of methods is not.

**The fix** gives each reason its own home:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Payment:                                  # the business data and its rules
    amount: int
    email: str


class FeePolicy:                                # changes when Finance changes the price
    def fee_for(self, payment: Payment) -> int:
        return payment.amount * 29 // 1000


class PaymentRepository:                        # changes when storage changes
    def __init__(self) -> None:
        self._rows: list[Payment] = []

    def add(self, payment: Payment) -> None:
        self._rows.append(payment)


class ReceiptRenderer:                          # changes when the text changes
    def render(self, payment: Payment) -> str:
        return f"Dear {payment.email}, you paid {payment.amount / 100:.2f}"


payment = Payment(10_000, "ana@example.com")
print(FeePolicy().fee_for(payment), "|", ReceiptRenderer().render(payment))
```

Output:

```text
290 | Dear ana@example.com, you paid 100.00
```

`@dataclass` generates `__init__`, `__repr__` and `__eq__` from the annotations. `frozen=True` makes instances immutable: assigning to a field raises an error.

**When not to.** If you split every method into its own class, one logical change needs edits in eight files. That smell is called *shotgun surgery*. Split when you can name two different people or teams who would ask for the change.

### O — Open/Closed

**"Open for extension, closed for modification."** Adding a payment method shouldn't mean editing the dispatcher.

**The problem.** Every new type edits a function that already works:

```python
def process(kind: str, amount: int) -> str:
    if kind == "card":
        return f"card charged {amount}"
    elif kind == "twint":                       # added in March
        return f"twint charged {amount}"
    raise ValueError(f"unknown payment method: {kind}")


print(process("twint", 500))
```

Output:

```text
twint charged 500
```

With two branches this code is fine. With nine, each with its own special cases, every addition puts the other eight at risk, and the same `if` chain usually appears again in refunds, fees and reports.

**The fix** in Python is often a **registry**: a dictionary from a name to the object that handles it.

```python
from collections.abc import Callable
from typing import Protocol


class PaymentMethod(Protocol):
    def charge(self, amount: int) -> str: ...


PROCESSORS: dict[str, PaymentMethod] = {}


def register(name: str) -> Callable[[type], type]:
    def decorator(cls: type) -> type:
        PROCESSORS[name] = cls()                # create one instance and store it under the name
        return cls                              # leave the class itself unchanged
    return decorator


@register("card")
class Card:
    def charge(self, amount: int) -> str:
        return f"card charged {amount}"


@register("twint")                              # a new method = a new class, possibly a new file
class Twint:
    def charge(self, amount: int) -> str:
        return f"twint charged {amount}"


def process(kind: str, amount: int) -> str:     # never changes again
    try:
        method = PROCESSORS[kind]
    except KeyError:
        raise ValueError(f"unknown payment method: {kind}") from None
    return method.charge(amount)


print(process("twint", 500))
print(sorted(PROCESSORS))
```

Output:

```text
twint charged 500
['card', 'twint']
```

Step by step: `@register("twint")` calls `register("twint")`, which returns `decorator`. Python then calls `decorator(Twint)` when the class definition executes. So the registration happens at **import time**. This has a well-known trap: if nothing imports the file that contains `Twint`, the method is never registered. Import all method modules in one place, for example the package's `__init__.py`.

A second Python-native option is `functools.singledispatch`, which chooses the implementation by the **type of the first argument**. Use it when the cases are types, not names:

```python
from dataclasses import dataclass
from functools import singledispatch


@dataclass(frozen=True)
class Captured:
    amount: int


@dataclass(frozen=True)
class Refunded:
    amount: int


@singledispatch
def ledger_delta(event: object) -> int:
    raise NotImplementedError(type(event).__name__)     # the fallback for unknown types


@ledger_delta.register
def _(event: Captured) -> int:                          # chosen by the annotation "Captured"
    return event.amount


@ledger_delta.register
def _(event: Refunded) -> int:
    return -event.amount


print(sum(ledger_delta(e) for e in [Captured(500), Refunded(200)]))
```

Output:

```text
300
```

**When not to.** An `if` with two stable branches is easier to read than a registry. A common guide is the *Rule of Three*: write the first case directly, tolerate the second, and extract the abstraction at the third, because only then do you know what really varies.

### L — Liskov Substitution

**"Subtypes must be substitutable for their base types without breaking correctness."** The name comes from Barbara Liskov. If a function works with every `Rectangle`, it must also work with every subclass of `Rectangle`.

A method makes a promise, called its **contract**. The contract has two halves:

- A **precondition** is what the caller must guarantee before the call ("amount is positive").
- A **postcondition** is what the method guarantees after the call ("returns the new balance").

A subclass breaks the contract if it **strengthens a precondition** (demands more), **weakens a postcondition** (delivers less), throws exceptions the base did not announce, or changes the meaning of the operation.

**The problem.** The canonical example: `Square(Rectangle)` breaks because setting width on a Square also changes height, violating what callers of `Rectangle` may assume.

```python
class Rectangle:
    def __init__(self, width: int, height: int) -> None:
        self.width = width
        self.height = height

    def set_width(self, width: int) -> None:
        self.width = width                      # promise: height does not move

    def area(self) -> int:
        return self.width * self.height


class Square(Rectangle):
    def __init__(self, side: int) -> None:
        super().__init__(side, side)

    def set_width(self, width: int) -> None:
        self.width = self.height = width        # keeps the square square, breaks the promise


def widen(shape: Rectangle) -> int:
    shape.set_width(10)
    return shape.area()                         # the caller expects 10 * old height


print("rectangle 2x5:", widen(Rectangle(2, 5)))
print("square 5x5   :", widen(Square(5)))
```

Output:

```text
rectangle 2x5: 50
square 5x5   : 100
```

Both shapes had height 5, and the caller reasoned "new area = 10 × 5 = 50". The square returned 100. No exception, no type error: a wrong number.

A square *is* a rectangle in geometry, but a **mutable** square is not a usable mutable rectangle. The fix is to remove the setter, so that the broken promise can no longer be made:

```python
from dataclasses import dataclass, replace
from typing import Protocol


class Shape(Protocol):
    def area(self) -> int: ...


@dataclass(frozen=True)
class Rectangle:
    width: int
    height: int

    def area(self) -> int:
        return self.width * self.height


@dataclass(frozen=True)
class Square:                                   # not a subclass: it only shares the area() promise
    side: int

    def area(self) -> int:
        return self.side ** 2


shapes: list[Shape] = [Rectangle(2, 5), Square(5)]
print([shape.area() for shape in shapes])
print(replace(Rectangle(2, 5), width=10).area())   # a new rectangle, the old one is untouched
```

Output:

```text
[10, 25]
50
```

**In Python this manifests as signature and contract violations**: an override that requires more arguments, or returns `None` where the base returned a value. `mypy` and `pyright` report both of those. They cannot report semantic violations such as the square, because the types are correct and only the meaning is wrong. The same mistake in a payment system looks like this:

```python
class Gateway:
    def capture(self, amount: int) -> str:
        """Capture any positive amount. Returns 'approved' or 'declined'."""
        return "approved"


class LimitedGateway(Gateway):
    def capture(self, amount: int) -> str:
        if amount > 100_000:
            raise ValueError("over the limit")  # a new precondition, and a new exception
        return "approved"


class HonestLimitedGateway(Gateway):
    def capture(self, amount: int) -> str:
        return "declined" if amount > 100_000 else "approved"    # stays inside the contract


def capture_all(gateway: Gateway, amounts: list[int]) -> list[str]:
    return [gateway.capture(amount) for amount in amounts]


print(capture_all(HonestLimitedGateway(), [500, 200_000, 700]))
try:
    print(capture_all(LimitedGateway(), [500, 200_000, 700]))
except ValueError as error:
    print("batch aborted halfway:", error)
```

Output:

```text
['approved', 'declined', 'approved']
batch aborted halfway: over the limit
```

`capture_all` was correct for every gateway that keeps the contract. The third payment was never attempted because one subclass had its own rules.

**How you notice it:** client code that asks `isinstance(gateway, LimitedGateway)` before calling. If the caller must know the subtype, substitution has already failed.

### I — Interface Segregation

**"Don't force clients to depend on methods they don't use."** Prefer several small protocols to one fat interface. Python's `typing.Protocol` is ideal — **structural typing means a class satisfies a protocol without inheriting from it.**

**The problem.** One large interface forces implementers to lie:

```python
from abc import ABC, abstractmethod


class PaymentGateway(ABC):                      # an ABC: cannot be instantiated until all
    @abstractmethod                             # abstract methods are implemented
    def authorize(self, amount: int) -> str: ...

    @abstractmethod
    def refund(self, reference: str) -> str: ...

    @abstractmethod
    def settlement_report(self, day: str) -> list[str]: ...


class SmallAcquirer(PaymentGateway):            # this provider offers no reports
    def authorize(self, amount: int) -> str:
        return "auth-1"

    def refund(self, reference: str) -> str:
        return f"refunded {reference}"

    def settlement_report(self, day: str) -> list[str]:
        raise NotImplementedError               # forced to pretend


def refund_order(gateway: PaymentGateway, reference: str) -> str:
    return gateway.refund(reference)            # needs one method, depends on three


print(refund_order(SmallAcquirer(), "auth-1"))
```

Output:

```text
refunded auth-1
```

There are two costs. `SmallAcquirer` contains a method that crashes, which is also a Liskov violation. And a test of `refund_order` needs a fake with three methods although only one is used.

**The fix:** describe only what each client needs, next to the client.

```python
from typing import Protocol


class Refunder(Protocol):
    def refund(self, reference: str) -> str: ...


class Reporter(Protocol):
    def settlement_report(self, day: str) -> list[str]: ...


class SmallAcquirer:                            # satisfies Refunder; makes no claim about reports
    def refund(self, reference: str) -> str:
        return f"refunded {reference}"


def refund_order(gateway: Refunder, reference: str) -> str:
    return gateway.refund(reference)


class FakeRefunder:                             # the whole test double: one method
    def refund(self, reference: str) -> str:
        return "ok"


print(refund_order(SmallAcquirer(), "auth-1"), "|", refund_order(FakeRefunder(), "x"))
```

Output:

```text
refunded auth-1 | ok
```

If somebody passes a `SmallAcquirer` to a function that needs a `Reporter`, the type checker reports it before the code runs. Nobody had to change `SmallAcquirer` to introduce the two protocols. In a language with only nominal interfaces, such as Java, the class would have to declare each new interface.

**When not to.** One protocol per method is noise if the methods are always used together. Group by client need, not by counting.

### D — Dependency Inversion

**"Depend on abstractions, not concretions. High-level modules shouldn't depend on low-level ones."**

A **high-level** module contains business policy (how a checkout works). A **low-level** module contains technical detail (HTTP calls to Stripe, SQL). Without care, the import arrows point from policy to detail, because policy calls detail.

**The problem:**

```python
import urllib.request


class StripeGateway:
    def charge(self, amount: int, token: str) -> str:
        request = urllib.request.Request("https://api.stripe.example/v1/charges", method="POST")
        with urllib.request.urlopen(request, timeout=5) as response:      # real network call
            return response.read().decode()


class CheckoutService:
    def __init__(self) -> None:
        self._gateway = StripeGateway()         # the policy chooses and builds the detail

    def pay(self, amount: int, token: str) -> str:
        if amount <= 0:
            raise ValueError("amount must be positive")
        return self._gateway.charge(amount, token)
```

To test the rule "amount must be positive" you must build a `CheckoutService`, which builds a Stripe client. To test the success path you need the network. To change provider you edit the business class.

**The fix:** the business code declares the abstraction it needs, and somebody else passes an implementation in.

```python
from dataclasses import dataclass
from typing import Protocol


# ---- domain/checkout.py: imports nothing technical ----
@dataclass(frozen=True)
class ChargeResult:
    approved: bool
    reference: str


class PaymentGateway(Protocol):                 # the port: owned by the domain
    def charge(self, amount: int, token: str) -> ChargeResult: ...


class CheckoutService:
    def __init__(self, gateway: PaymentGateway) -> None:     # injected
        self._gateway = gateway

    def pay(self, amount: int, token: str) -> str:
        if amount <= 0:
            raise ValueError("amount must be positive")
        result = self._gateway.charge(amount, token)
        return result.reference if result.approved else "declined"


# ---- infrastructure/stripe.py: would import the domain types and the HTTP client ----
class StripeGateway:
    def charge(self, amount: int, token: str) -> ChargeResult:
        raise RuntimeError("would call the network")


# ---- tests/test_checkout.py ----
class FakeGateway:
    def __init__(self, approved: bool) -> None:
        self._approved = approved

    def charge(self, amount: int, token: str) -> ChargeResult:
        return ChargeResult(self._approved, "ref-1")


print(CheckoutService(FakeGateway(approved=True)).pay(500, "tok"))
print(CheckoutService(FakeGateway(approved=False)).pay(500, "tok"))
```

Output:

```text
ref-1
declined
```

Look at the direction of the **import** arrows, because that is what is inverted:

```text
before:   domain/checkout.py ──imports──► infrastructure/stripe.py

after:    domain/checkout.py  (defines PaymentGateway)
                 ▲
                 └──imports── infrastructure/stripe.py  (implements it)
```

At runtime the service still calls Stripe. In the source code, the detail now depends on the policy. This only works if the **protocol lives with the high-level module**. If `PaymentGateway` is defined in the infrastructure package, the domain still imports infrastructure and nothing was inverted.

Three terms that are often confused:

| Term | What it is |
|---|---|
| **Dependency Inversion** | A principle: which way the source-code dependencies point |
| **Dependency injection** | A technique: pass a dependency in, usually through `__init__`, instead of creating it inside |
| **Composition root** | The one place, usually `main.py` or the app factory, where real implementations are created and passed in |

You can inject a concrete `StripeGateway` type and still violate the principle. The abstraction is what makes the difference.

**This is the principle underneath Hexagonal Architecture, which your CV already claims** — so have a concrete instance ready. §4 draws it.

> 🎯 **Say this:** "Dependency inversion is what makes the domain testable in isolation. In a checkout service, the test injects a fake gateway — no network, no Stripe sandbox, no mocking library needed. That's the practical payoff, and it's the same reason the hexagonal refactoring work I led at Bold mattered: the payment domain logic stopped importing boto3, so it became unit-testable without simulating AWS."

(`boto3` is the official AWS client library for Python.) ⚠️ "I led" and "stopped importing boto3" must match the facts you write into Story 1 of `week4_architecture/05_leadership_star.md` §3. If your part was different, change the sentence.

**That sentence connects SOLID → Hexagonal → testing → your actual CV bullet.** It's worth more than a perfect definition.

### 1.2 How the five fit together

| Principle | Question to ask | Smell that reveals the violation | Over-application |
|---|---|---|---|
| **S** | Who will ask me to change this? | Unrelated teams edit the same file | One change touches eight tiny classes |
| **O** | Can I add a case without editing old ones? | The same `if kind == …` chain in many places | A plugin system for two cases |
| **L** | Does every subtype keep the base promises? | `isinstance` checks in callers | Refusing all inheritance |
| **I** | Does this client use everything it depends on? | `raise NotImplementedError` in an implementation | One protocol per method |
| **D** | Do business rules import technical modules? | `import boto3` in domain code; tests need a network | Protocols for things that never vary, such as `math` |

### 1.3 The section in one minute

All five serve low coupling and high cohesion. **S**: one reason to change, meaning one group that requests changes. **O**: add new behaviour by adding code; in Python a registry or `singledispatch`. **L**: a subtype keeps the base's behavioural contract; `Square(Rectangle)` fails because a setter breaks a promise. **I**: small protocols defined by the client; structural typing makes them free. **D**: business code owns the abstraction, technical code implements it, and the implementation is injected. Each principle has a cost when overused, so apply it where change really happens.

---

## 2. Patterns — organised by the problem they solve

### 2.1 What a pattern is, and what it is not

A **design pattern** is a named solution to a problem that keeps coming back. The name is the main benefit: "put an adapter in front of it" replaces a five-minute explanation.

The classic catalogue is the 1994 book *Design Patterns* by Gamma, Helm, Johnson and Vlissides. The four authors are called the **Gang of Four (GoF)**. It has 23 patterns in three groups:

- **Creational**: how objects are created.
- **Structural**: how objects are put together.
- **Behavioural**: how objects share work and communicate.

The examples in the book are in C++ and Smalltalk. Several patterns solve problems of languages without first-class functions. In Python a function is an object that you can store and pass, so those patterns shrink to a few lines. This chapter covers the 17 GoF patterns you are most likely to be asked about, and then the architectural ones. The other six are in `week5_architecture/05_design_patterns.md`.

### Creational

| Pattern | Problem | Python note |
|---|---|---|
| **Factory Method / Abstract Factory** | Decide *which* class to instantiate at runtime | Often just a dict or `singledispatch`; a whole class hierarchy is usually overkill |
| **Builder** | Many optional construction parameters | Keyword-only args + dataclasses cover most cases |
| **Singleton** | Exactly one instance | **A module *is* a singleton in Python** — modules are cached in `sys.modules`. Don't write the Java version. |
| **Prototype** | Clone an existing object | `copy.deepcopy`, or `dataclasses.replace` for frozen dataclasses |

#### Factory Method

**Problem.** Code that uses an object should not have to know which class to create. In the GoF form, a base class has a method that creates the object and subclasses override it. In Python a function or a dictionary does the same job.

```python
class CsvExporter:
    def export(self, rows: list[int]) -> str:
        return ",".join(map(str, rows))


class JsonExporter:
    def export(self, rows: list[int]) -> str:
        return str(rows)


# Before: every caller repeats the decision
def download(fmt: str, rows: list[int]) -> str:
    exporter = CsvExporter() if fmt == "csv" else JsonExporter()
    return exporter.export(rows)


# After: one place decides; classes are ordinary values in a dict
EXPORTERS: dict[str, type[CsvExporter] | type[JsonExporter]] = {"csv": CsvExporter, "json": JsonExporter}


def make_exporter(fmt: str) -> CsvExporter | JsonExporter:
    return EXPORTERS[fmt]()                     # look up the class, then call it


print(download("csv", [1, 2]), make_exporter("csv").export([1, 2]), make_exporter("json").export([1, 2]))
```

Output:

```text
1,2 1,2 [1, 2]
```

The other everyday form is the **named constructor**, a `classmethod` that builds the object from a different input. `datetime.fromisoformat("2026-12-22")` is one.

#### Abstract Factory

**Problem.** Several objects must come from the same *family*. Mixing the live payment client with the sandbox webhook verifier is a bug that only appears in production.

```python
from dataclasses import dataclass


# Before: nothing keeps the two choices consistent
client_url, webhook_secret = "https://live.example", "sandbox-secret"      # mixed by accident


# After: one object represents the family and is chosen once
@dataclass(frozen=True)
class ProviderFamily:
    client_url: str
    webhook_secret: str


LIVE = ProviderFamily("https://live.example", "live-secret")
SANDBOX = ProviderFamily("https://sandbox.example", "sandbox-secret")


def family_for(environment: str) -> ProviderFamily:
    return LIVE if environment == "production" else SANDBOX


family = family_for("staging")
print(family.client_url, family.webhook_secret)
```

Output:

```text
https://sandbox.example sandbox-secret
```

The GoF version has an abstract class with `create_client()` and `create_verifier()`, and one subclass per family. Use that form when creating the parts needs real logic. When the parts are plain values or classes, a dataclass that holds them is enough.

#### Builder

**Problem.** An object has many optional parts, and a positional constructor becomes unreadable: `Search(None, "CHF", None, 50, True)`. In Java, a builder object collects the parts step by step. In Python, keyword-only arguments solve the readability problem directly.

```python
from __future__ import annotations

from dataclasses import dataclass, field


# Before (the Java-style need): which argument is which?
def search_old(merchant: str | None, currency: str | None, status: str | None, limit: int) -> str:
    return f"{merchant=} {currency=} {status=} {limit=}"


# After, usual case: kw_only=True forces callers to write the names
@dataclass(frozen=True, kw_only=True)
class PaymentSearch:
    merchant: str | None = None
    currency: str | None = None
    limit: int = 50


# After, when construction really has steps: a builder that returns itself
@dataclass
class Query:
    table: str
    conditions: list[str] = field(default_factory=list)

    def where(self, condition: str) -> Query:
        self.conditions.append(condition)
        return self                                     # returning self allows chaining

    def sql(self) -> str:
        tail = f" WHERE {' AND '.join(self.conditions)}" if self.conditions else ""
        return f"SELECT * FROM {self.table}{tail}"


print(search_old(None, "CHF", None, 50))
print(PaymentSearch(currency="CHF"))
print(Query("payment").where("currency = :cur").where("amount > :min").sql())
```

Output:

```text
merchant=None currency='CHF' status=None limit=50
PaymentSearch(merchant=None, currency='CHF', limit=50)
SELECT * FROM payment WHERE currency = :cur AND amount > :min
```

SQLAlchemy's `select(...).where(...).order_by(...)` is a builder you already use. One difference: it returns a *new* statement at each step, so a half-built query can be shared safely.

#### Singleton

**Problem.** There should be exactly one instance, for example one settings object. The Java-style solution overrides object creation:

```python
import functools


# Before: the translated Java version
class Settings:
    _instance: "Settings | None" = None

    def __new__(cls) -> "Settings":             # __new__ creates the object, before __init__
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance


# After: a cached function; the object is created on the first call and reused
class PlainSettings:
    def __init__(self, currency: str = "CHF") -> None:
        self.currency = currency


@functools.cache
def get_settings() -> PlainSettings:
    return PlainSettings()


print(Settings() is Settings(), get_settings() is get_settings())
print(PlainSettings("EUR").currency)            # a test can still build its own
```

Output:

```text
True True
EUR
```

The simplest Python version has no code at all: write `settings = PlainSettings()` at the top level of `config.py`. Python executes a module once per process and keeps it in the dictionary `sys.modules`; every later `import` returns the same module object and so the same `settings`.

Three warnings:

- "One" means **one per process**. With four web workers there are four instances. A singleton is not a lock and cannot protect a shared resource across processes.
- `functools.cache` is safe for the cache itself, but if two threads make the *first* call at the same time, the function may run twice. Create the object at startup if that matters.
- A singleton is global state. Functions that reach for it have a hidden dependency, which makes tests harder. Prefer to create one instance in the composition root and inject it.

#### Prototype

**Problem.** Creating an object from zero is long or expensive, and you want "one like this, with a small change". Copy an existing one.

```python
import copy
from dataclasses import dataclass, replace

# Before: assignment does not copy, so the template is damaged
template = {"currency": "CHF", "tags": ["pos"]}
order = template
order["tags"].append("urgent")
print("template after 'copy':", template["tags"])

# After: deepcopy copies the nested list too
template = {"currency": "CHF", "tags": ["pos"]}
order = copy.deepcopy(template)
order["tags"].append("urgent")
print("template after deepcopy:", template["tags"])


# After, for immutable objects: replace() builds a new one with some fields changed
@dataclass(frozen=True)
class Terminal:
    model: str
    currency: str


print(replace(Terminal("T-100", "CHF"), currency="EUR"))
```

Output:

```text
template after 'copy': ['pos', 'urgent']
template after deepcopy: ['pos']
Terminal(model='T-100', currency='EUR')
```

`copy.copy` is *shallow*: it creates a new outer dictionary that still contains the **same** inner list. `deepcopy` copies everything it reaches, which is slower and fails for objects such as open sockets.

### Structural

| Pattern | Problem |
|---|---|
| **Adapter** | Make an incompatible interface fit — *your Headcount365 vendor-agnostic middleware is literally this pattern at system scale* |
| **Decorator** | Add behaviour without subclassing — **Python has language-level support** |
| **Facade** | Simplify a complex subsystem behind one interface |
| **Proxy** | Control access — lazy loading, caching, access control |
| **Composite** | Treat individual objects and compositions uniformly (trees) |

#### Adapter

**Problem.** A vendor's client speaks its own language: other method names, other units, other error codes. Without an adapter that vocabulary spreads through your code.

```python
from dataclasses import dataclass


class VendorSoapClient:                                       # not ours: we cannot change it
    def DoTransactionV2(self, amt: str, curCd: str) -> dict[str, str]:
        return {"rc": "00", "txn": "V-77"}


# Before: business code knows that "00" means approved and that amounts are strings
response = VendorSoapClient().DoTransactionV2(amt="100.00", curCd="756")
if response["rc"] == "00":
    print("approved", response["txn"])


# After: one class translates in both directions
@dataclass(frozen=True)
class ChargeResult:
    approved: bool
    reference: str


class VendorAdapter:
    _CURRENCY_CODES = {"CHF": "756", "EUR": "978"}            # ISO 4217 numeric codes

    def __init__(self, client: VendorSoapClient) -> None:
        self._client = client

    def charge(self, amount: int, currency: str) -> ChargeResult:
        units, cents = divmod(amount, 100)
        raw = self._client.DoTransactionV2(
            amt=f"{units}.{cents:02d}", curCd=self._CURRENCY_CODES[currency]
        )
        return ChargeResult(approved=raw["rc"] == "00", reference=raw["txn"])


print(VendorAdapter(VendorSoapClient()).charge(10_000, "CHF"))
```

Output:

```text
approved V-77
ChargeResult(approved=True, reference='V-77')
```

A second vendor means a second adapter with the same `charge` method. The rest of the system does not change. This is dependency inversion from §1 seen from the other side: the Protocol says what the domain wants, the adapter makes the vendor fit it.

#### Decorator

**Problem.** You want to add timing, caching or retries to something without editing it, and combine them freely. With subclasses you would need `CachedGateway`, `TimedGateway`, `CachedTimedGateway` and so on.

Python has **two different things** with this name. Interviewers like the distinction.

```python
import functools
from collections.abc import Callable
from typing import Protocol


# 1. The @decorator syntax: replaces a function (or class) when it is defined
def logged(function: Callable[..., int]) -> Callable[..., int]:
    @functools.wraps(function)                      # keep the original name and docstring
    def wrapper(*args: int, **kwargs: int) -> int:
        print("call", function.__name__)
        return function(*args, **kwargs)
    return wrapper


@logged                                             # same as: fee = logged(fee)
def fee(amount: int) -> int:
    return amount * 29 // 1000


print(fee(10_000))


# 2. The GoF Decorator: wraps an object at runtime and has the same interface
class RateSource(Protocol):
    def rate(self, pair: str) -> int: ...


class HttpRates:
    def rate(self, pair: str) -> int:
        print("  slow HTTP call for", pair)
        return 9_412                                # CHF per 10_000 EUR units


class CachedRates:
    def __init__(self, inner: RateSource) -> None:
        self._inner = inner
        self._cache: dict[str, int] = {}

    def rate(self, pair: str) -> int:
        if pair not in self._cache:
            self._cache[pair] = self._inner.rate(pair)
        return self._cache[pair]


rates: RateSource = CachedRates(HttpRates())        # stack as many layers as you need
print(rates.rate("EURCHF"), rates.rate("EURCHF"))
```

Output:

```text
call fee
290
  slow HTTP call for EURCHF
9412 9412
```

The syntax form is fixed when the function is defined. The object form is chosen when the program is assembled: production can use `CachedRates(HttpRates())`, a test can use `HttpRates` alone. `week2_python/03_decorators_exceptions.md` §1 builds the syntax form step by step.

#### Facade

**Problem.** To do one common thing, callers must know five objects and the correct order.

```python
class Stock:
    def reserve(self, sku: str) -> None: print("reserve", sku)


class Payments:
    def charge(self, amount: int) -> None: print("charge", amount)


class Mailer:
    def confirm(self, email: str) -> None: print("mail", email)


# Before: the web view, the CLI and the batch job each repeat these three lines, in some order
Stock().reserve("sku-1"); Payments().charge(500); Mailer().confirm("ana@example.com")


# After: one entry point with the order inside
class Checkout:
    def __init__(self) -> None:
        self._stock, self._payments, self._mailer = Stock(), Payments(), Mailer()

    def place_order(self, sku: str, amount: int, email: str) -> None:
        self._stock.reserve(sku)
        self._payments.charge(amount)
        self._mailer.confirm(email)


Checkout().place_order("sku-2", 700, "ben@example.com")
```

Output:

```text
reserve sku-1
charge 500
mail ana@example.com
reserve sku-2
charge 700
mail ben@example.com
```

The subsystem classes stay available for unusual needs. The facade only makes the common path short. An application service in a layered architecture is usually a facade over the domain.

#### Proxy

**Problem.** You need control over *access* to an object: check permission first, load it only when needed, or hide that it lives on another machine. A proxy has the **same interface** as the real object.

```python
class Statement:
    def __init__(self, account: str) -> None:
        print("  loading 40 MB for", account)
        self._text = f"statement of {account}"

    def text(self) -> str:
        return self._text


# Before: the cost is paid even if nobody reads the text
eager = Statement("A")


# After: the proxy looks the same and loads on first use, after a permission check
class StatementProxy:
    def __init__(self, account: str, user: str) -> None:
        self._account, self._user = account, user
        self._real: Statement | None = None

    def text(self) -> str:
        if self._user != "owner":
            raise PermissionError("not your account")
        if self._real is None:
            self._real = Statement(self._account)
        return self._real.text()


lazy = StatementProxy("B", user="owner")
print("proxy created, nothing loaded")
print(lazy.text())
try:
    StatementProxy("B", user="guest").text()
except PermissionError as error:
    print("denied:", error)
```

Output:

```text
  loading 40 MB for A
proxy created, nothing loaded
  loading 40 MB for B
statement of B
denied: not your account
```

Django's `request.user` is a real example: an object that stands in for the user and loads it from the database at first use. ORM relations use the same idea of loading on demand: `payment.merchant` looks like an attribute and runs a query at first access.

Adapter, Decorator, Facade and Proxy all wrap something. The difference is the intent:

| Pattern | Interface compared with the wrapped object | Intent |
|---|---|---|
| **Adapter** | Different | Convert |
| **Decorator** | Same | Add behaviour, stackable |
| **Facade** | New and smaller, over several objects | Simplify |
| **Proxy** | Same | Control access |

#### Composite

**Problem.** A thing can be a single item or a group of items, and groups can contain groups: a cart with bundles, a menu, a folder. Without the pattern, every operation asks "is this a list?".

```python
from __future__ import annotations

from dataclasses import dataclass


# Before: type checks in every operation, and only one level deep
def total(items: list[int | list[int]]) -> int:
    return sum(sum(i) if isinstance(i, list) else i for i in items)


print(total([500, [100, 200]]))


# After: an item and a bundle answer the same question
@dataclass(frozen=True)
class Item:
    price: int

    def total(self) -> int:
        return self.price


@dataclass(frozen=True)
class Bundle:
    parts: tuple[Item | Bundle, ...]
    discount_pct: int = 0

    def total(self) -> int:
        return sum(part.total() for part in self.parts) * (100 - self.discount_pct) // 100


print(Bundle((Item(500), Bundle((Item(100), Item(200)), discount_pct=10))).total())
```

Output:

```text
800
770
```

The inner bundle costs 300 minus 10 % = 270, and 500 + 270 = 770. The caller asks for `total()` and never checks what kind of thing it has.

### Strategy in Python: a class or just a function?

**Strategy** makes an algorithm replaceable: the caller chooses which one is used. It is first in the behavioural group below, and it has its own section because it is the pattern where Python differs most from the book.

```python
from collections.abc import Callable
from typing import Protocol


# Before: the algorithm is chosen by a flag inside the function
def checkout_old(total_minor: int, season: bool, volume: bool) -> int:
    if season:
        return total_minor * 90 // 100
    if volume and total_minor >= 5_000:
        return total_minor * 95 // 100
    return total_minor


# After, class-based: worth it when a strategy has configuration or several methods
class DiscountPolicy(Protocol):
    def apply(self, total_minor: int) -> int: ...


class VolumeDiscount:
    def __init__(self, threshold: int, pct: int) -> None:
        self.threshold, self.pct = threshold, pct

    def apply(self, total_minor: int) -> int:
        return total_minor * (100 - self.pct) // 100 if total_minor >= self.threshold else total_minor


# After, function-based: the same idea with no ceremony — a strategy IS a callable
Discount = Callable[[int], int]


def seasonal(total_minor: int) -> int:
    return total_minor * 90 // 100


def no_discount(total_minor: int) -> int:
    return total_minor


def checkout(total_minor: int, discount: Discount = no_discount) -> int:
    return discount(total_minor)


print(checkout(10_000, seasonal))
print(checkout(10_000, VolumeDiscount(5_000, 5).apply))    # a bound method is a callable too
print(sorted([-3, 1, 2], key=abs))                         # key= is a strategy you already use
```

Output:

```text
9000
9500
[1, 2, -3]
```

`Callable[[int], int]` means "something you can call with one `int` and that returns an `int`". `VolumeDiscount(5_000, 5).apply` is a *bound method*: a function that already carries its object, including the threshold.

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

#### Observer

**Problem.** When a payment is captured, the ledger, the email and the analytics must react. If the payment code calls all three, it depends on all three.

```python
from collections.abc import Callable


# Before: every new reaction edits this function
def capture_old(payment_id: str) -> None:
    print("ledger  <-", payment_id)
    print("email   <-", payment_id)


# After: the subject keeps a list of callbacks and knows nothing about them
class CaptureEvents:
    def __init__(self) -> None:
        self._observers: list[Callable[[str], None]] = []

    def subscribe(self, observer: Callable[[str], None]) -> None:
        self._observers.append(observer)

    def captured(self, payment_id: str) -> None:
        for observer in self._observers:
            observer(payment_id)


events = CaptureEvents()
events.subscribe(lambda pid: print("ledger  <-", pid))
events.subscribe(lambda pid: print("email   <-", pid))
events.captured("p-1")
```

Output:

```text
ledger  <- p-1
email   <- p-1
```

**Observer vs Pub/Sub**, an exam question. In Observer, the subject holds direct references to the observers. They are in the same process, and by default the calls are synchronous: a slow or failing observer slows or breaks the publisher. In Pub/Sub, a **broker** (SNS, RabbitMQ, Kafka) stands between them. Publisher and subscriber do not know each other, can run on different machines, and the subscriber can be down when the message is sent if the broker stores it. `week4_architecture/02_pubsub_messaging.md` is about that second form.

#### Command

**Problem.** A direct method call happens now and leaves no trace. If you want to queue it, log it, retry it or undo it, the request must be a *thing* you can store.

```python
import json
from dataclasses import asdict, dataclass


class Ledger:
    def __init__(self) -> None:
        self.balance = 0


# Before: a call. It cannot be stored or sent to a worker.
ledger = Ledger()
ledger.balance += 500


# After: the request is data; a handler executes it, now or later
@dataclass(frozen=True)
class Deposit:
    amount: int
    idempotency_key: str


def handle(command: Deposit, ledger: Ledger) -> None:
    ledger.balance += command.amount


def undo(command: Deposit, ledger: Ledger) -> None:
    ledger.balance -= command.amount


queued = json.dumps(asdict(Deposit(700, "key-1")))        # can go to a queue or an audit log
print(queued)

command = Deposit(**json.loads(queued))                   # rebuilt by the worker
handle(command, ledger)
print(ledger.balance)
undo(command, ledger)
print(ledger.balance)
```

Output:

```text
{"amount": 700, "idempotency_key": "key-1"}
1200
500
```

The GoF version puts an `execute()` method on the command object. In web backends the data and the handler are usually separate, as here, because the data must travel through a queue.

#### Template Method

**Problem.** Several import jobs do the same steps (read, validate, save) and differ in one step. Copying the whole job copies the bugs.

```python
from collections.abc import Callable, Iterable


# Classic form: the base class fixes the order, subclasses fill one step
class ImportJob:
    def run(self, text: str) -> int:                      # the template method
        rows = self.parse(text)
        return sum(1 for row in rows if row)              # the shared part

    def parse(self, text: str) -> list[str]:
        raise NotImplementedError


class CsvJob(ImportJob):
    def parse(self, text: str) -> list[str]:
        return text.split(",")


# Lighter Python form: pass the varying step as a function
def run_import(text: str, parse: Callable[[str], Iterable[str]]) -> int:
    return sum(1 for row in parse(text) if row)


print(CsvJob().run("a,b,,c"), run_import("a\nb\n", str.splitlines))
```

Output:

```text
3 2
```

Here the "before" is two complete copies of `run`, one per format. The classic form uses inheritance; the second form is Strategy. Prefer the function when only one step varies. The class form is reasonable when many steps vary together. `unittest.TestCase` is a template method you know: the framework calls `setUp`, your test, then `tearDown`, in a fixed order.

#### Chain of Responsibility

**Problem.** A request must pass several checks, and each check may stop it. One function with all the checks grows without limit, and other endpoints cannot reuse the parts.

```python
from collections.abc import Callable

Request = dict[str, str]
Handler = Callable[[Request], str]


# Before: all concerns in one function
def endpoint_old(request: Request) -> str:
    if "token" not in request:
        return "401"
    if len(request.get("body", "")) > 10:
        return "413"
    return "200"


# After: each handler either answers or calls the next one
def require_token(next_handler: Handler) -> Handler:
    return lambda request: next_handler(request) if "token" in request else "401"


def limit_body(next_handler: Handler) -> Handler:
    return lambda request: next_handler(request) if len(request.get("body", "")) <= 10 else "413"


def endpoint(request: Request) -> str:
    return "200"


chain = require_token(limit_body(endpoint))
print(chain({}), chain({"token": "t", "body": "x" * 11}), chain({"token": "t"}))
```

Output:

```text
401 413 200
```

401 is the HTTP status for "not authenticated" and 413 for "content too large". Django, Starlette and FastAPI middleware have exactly this shape; `week4_architecture/06_web_frameworks.md` §4 shows it in a real request.

#### State

**Problem.** An object behaves differently depending on its status, and the rules are spread over many `if` statements. One of them forgets a case, and a refunded payment is captured again.

```python
from enum import Enum


class Status(Enum):
    AUTHORIZED = "authorized"
    CAPTURED = "captured"
    REFUNDED = "refunded"
    VOIDED = "voided"


# Before: each method has its own idea of what is allowed
def refund_old(status: str) -> str:
    if status != "authorized":                  # bug: also lets "voided" and "refunded" through
        return "refunded"
    return status


# After: one table is the complete list of legal moves
LEGAL: dict[Status, set[Status]] = {
    Status.AUTHORIZED: {Status.CAPTURED, Status.VOIDED},
    Status.CAPTURED: {Status.REFUNDED},
    Status.REFUNDED: set(),                     # terminal: nothing may follow
    Status.VOIDED: set(),
}


class Payment:
    def __init__(self) -> None:
        self.status = Status.AUTHORIZED

    def move_to(self, new: Status) -> None:
        if new not in LEGAL[self.status]:
            raise ValueError(f"illegal transition: {self.status.value} -> {new.value}")
        self.status = new


print(refund_old("voided"))
payment = Payment()
payment.move_to(Status.VOIDED)
try:
    payment.move_to(Status.REFUNDED)
except ValueError as error:
    print(error)
```

Output:

```text
refunded
illegal transition: voided -> refunded
```

The table can be read in ten seconds, and a test can check every pair of states. The GoF form uses one class per state, each with its own version of every method. Use that when the *behaviour* in each state is large, not only the allowed moves.

In a real service, two requests can read `AUTHORIZED` at the same time and both pass the check. The table protects one object in memory. The database must protect the row, for example with `UPDATE payment SET status = 'captured' WHERE id = … AND status = 'authorized'` and a check that exactly one row changed.

#### Iterator

**Problem.** Callers want to walk through a collection without knowing how it is stored or paged.

```python
from collections.abc import Iterator


class PagedApi:
    _pages = {1: ["p1", "p2"], 2: ["p3"], 3: []}

    def fetch(self, page: int) -> list[str]:
        return self._pages[page]


# Before: every caller handles the paging
api, page, found = PagedApi(), 1, []
while rows := api.fetch(page):
    found += rows
    page += 1
print(found)


# After: a generator hides it; callers use an ordinary for loop
def all_payments(api: PagedApi) -> Iterator[str]:
    page = 1
    while rows := api.fetch(page):              # := assigns and tests in one expression
        yield from rows                         # hand out the rows one by one
        page += 1


print(list(all_payments(api)), next(all_payments(api)))
```

Output:

```text
['p1', 'p2', 'p3']
['p1', 'p2', 'p3'] p1
```

The generator is lazy: `next(...)` fetched only page 1. `foundations/07_python_execution_model.md` §4 explains the protocol behind `for`.

### Architectural / distributed — the ones a senior gets asked

These patterns are about whole services and databases, not about single objects.

| Pattern | Problem |
|---|---|
| **Repository** | Abstract persistence behind a collection-like interface |
| **Unit of Work** | Group operations into one transaction |
| **CQRS** | Separate read and write models when their needs diverge |
| **Event Sourcing** | Store the sequence of events, derive state — the history itself is the audit trail |
| **Saga** | Distributed transaction via compensating actions |
| **Outbox** | Atomically persist state + the event to publish, then relay it |
| **Circuit Breaker / Bulkhead / Retry** | Resilience (Day 20) |
| **Sidecar / Ambassador** | Cross-cutting concerns beside the app (service mesh) |
| **Strangler Fig** | Incrementally replace a legacy system |

The examples use `sqlite3`, a complete SQL database inside the Python standard library, so that transactions are real.

#### Repository

**Problem.** SQL inside business code means that the rules cannot be tested without a database, and that a table change edits the rules.

```python
import sqlite3
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Payment:
    id: str
    amount: int


# Before: the rule and the SQL are one thing
def is_large_old(db: sqlite3.Connection, payment_id: str) -> bool:
    row = db.execute("SELECT amount FROM payment WHERE id = ?", (payment_id,)).fetchone()
    return row[0] > 100_000


# After: the rule asks something that behaves like a collection
class PaymentRepository(Protocol):
    def add(self, payment: Payment) -> None: ...
    def get(self, payment_id: str) -> Payment: ...


def is_large(payments: PaymentRepository, payment_id: str) -> bool:
    return payments.get(payment_id).amount > 100_000


class SqlPayments:
    def __init__(self, db: sqlite3.Connection) -> None:
        self._db = db

    def add(self, payment: Payment) -> None:
        self._db.execute("INSERT INTO payment VALUES (?, ?)", (payment.id, payment.amount))

    def get(self, payment_id: str) -> Payment:
        row = self._db.execute("SELECT id, amount FROM payment WHERE id = ?", (payment_id,)).fetchone()
        return Payment(*row)


class InMemoryPayments:                             # for tests
    def __init__(self) -> None:
        self._rows: dict[str, Payment] = {}

    def add(self, payment: Payment) -> None:
        self._rows[payment.id] = payment

    def get(self, payment_id: str) -> Payment:
        return self._rows[payment_id]


db = sqlite3.connect(":memory:")                    # a private database in RAM
db.execute("CREATE TABLE payment (id TEXT PRIMARY KEY, amount INTEGER)")
for payments in (SqlPayments(db), InMemoryPayments()):
    payments.add(Payment("p-1", 250_000))
    print(type(payments).__name__, is_large(payments, "p-1"))
print(is_large_old(db, "p-1"))
```

Output:

```text
SqlPayments True
InMemoryPayments True
True
```

**When not to.** In a small Django application, the ORM manager (`Payment.objects`) already is a collection-like interface. Wrapping it again adds code and hides useful features. A repository pays when the domain model must stay free of the ORM.

#### Unit of Work

**Problem.** One business operation writes through two repositories. If the process dies between the writes, or each repository commits by itself, the data is half-changed. A **Unit of Work** owns the transaction: everything inside it commits together or not at all.

```python
from __future__ import annotations

import sqlite3
from types import TracebackType

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE account (id TEXT PRIMARY KEY, balance INTEGER CHECK (balance >= 0))")
db.executemany("INSERT INTO account VALUES (?, ?)", [("a", 100), ("b", 0)])
db.commit()


def add_to(account: str, delta: int) -> None:
    db.execute("UPDATE account SET balance = balance + ? WHERE id = ?", (delta, account))


def balances() -> list[int]:
    return [row[0] for row in db.execute("SELECT balance FROM account ORDER BY id")]


# Before: each write commits on its own; the second one fails
add_to("b", 500)
db.commit()
try:
    add_to("a", -500)                               # violates CHECK (balance >= 0)
except sqlite3.IntegrityError:
    print("money created:", balances())
add_to("b", -500)                                   # repair for the second half of the example
db.commit()


# After: the unit of work decides, once, at the end
class UnitOfWork:
    def __enter__(self) -> UnitOfWork:
        return self

    def __exit__(self, kind: type[BaseException] | None, error: BaseException | None,
                 trace: TracebackType | None) -> None:
        db.commit() if kind is None else db.rollback()


try:
    with UnitOfWork():
        add_to("b", 500)
        add_to("a", -500)
except sqlite3.IntegrityError:
    print("rolled back  :", balances())
```

Output:

```text
money created: [100, 500]
rolled back  : [100, 0]
```

`__exit__` receives the exception type, or `None` if the block ended normally, so it can choose commit or rollback. SQLAlchemy's `Session` is a Unit of Work: it collects changed objects and writes them in one transaction on `commit()`. Django's equivalent boundary is `transaction.atomic()`.

**Repository vs Unit of Work:** the repository answers "how do I load and store this kind of object?". The Unit of Work answers "which changes succeed or fail together?". One Unit of Work usually covers several repositories.

#### CQRS

**CQRS** means Command Query Responsibility Segregation. **Problem.** The model that protects the rules when writing (payment by payment, normalized tables) is a bad shape for the dashboard, which wants totals per merchant and day. CQRS uses two models: one for writes, one for reads.

```python
from collections import defaultdict

payments: list[tuple[str, int]] = []                # the write model: (merchant, amount)


# Before: the dashboard computes from the write model on each page view
def dashboard_old(merchant: str) -> int:
    return sum(amount for m, amount in payments if m == merchant)       # scans everything


# After: a read model is updated when writes happen and answers directly
totals: defaultdict[str, int] = defaultdict(int)    # the read model


def record_payment(merchant: str, amount: int) -> None:                 # the command side
    if amount <= 0:
        raise ValueError("amount must be positive")
    payments.append((merchant, amount))
    totals[merchant] += amount                      # in production often asynchronous, by an event


def dashboard(merchant: str) -> int:                                    # the query side
    return totals[merchant]


for amount in (500, 700):
    record_payment("shop", amount)
print(dashboard_old("shop"), dashboard("shop"))
```

Output:

```text
1200 1200
```

CQRS does not require two databases, events or microservices. Two functions with two table shapes are enough. If the read model is updated asynchronously, reads can be a little behind writes (*eventual consistency*), and the user interface must accept that.

#### Event Sourcing

**Problem.** A row `balance = 200` does not say how it became 200. With **event sourcing**, the stored truth is the list of events. The current state is computed by applying them in order.

```python
from dataclasses import dataclass

# Before: the update destroys the history
balance = 0
balance += 500
balance -= 300
print("state only:", balance)


# After: append facts, never change them
@dataclass(frozen=True)
class Event:
    kind: str
    amount: int


log: list[Event] = [Event("deposited", 500), Event("withdrawn", 300)]


def balance_after(events: list[Event]) -> int:
    return sum(e.amount if e.kind == "deposited" else -e.amount for e in events)


print("today:", balance_after(log), "| after the first event:", balance_after(log[:1]))
```

Output:

```text
state only: 200
today: 200 | after the first event: 500
```

You gain a complete history, the state at any past moment, and the possibility to build new read models later. You pay with event formats that must stay readable for years, slower loading (fixed with periodic *snapshots* of the state), and a difficult "delete my personal data" request. Use it where history is the product, such as a ledger. CQRS and event sourcing are often used together, but each works without the other.

#### Saga

**Problem.** An order needs a hotel booking and a payment in two services, each with its own database. One database transaction cannot cover both. A **saga** is a sequence of local transactions. Each step has a **compensating action** that undoes its business effect if a later step fails.

```python
from collections.abc import Callable

Step = tuple[str, Callable[[], None], Callable[[], None]]       # name, action, compensation


def fail() -> None:
    raise RuntimeError("card declined")


# Before: the failure leaves the room reserved for ever
try:
    print("reserve room")
    fail()
except RuntimeError as error:
    print("error:", error, "- room still reserved\n")


# After: remember what was done and undo it in reverse order
def run_saga(steps: list[Step]) -> bool:
    done: list[Step] = []
    for step in steps:
        name, action, _ = step
        try:
            action()
            done.append(step)
        except RuntimeError as error:
            print(f"{name} failed: {error}")
            for _, _, compensate in reversed(done):
                compensate()
            return False
    return True


print("completed:", run_saga([
    ("room", lambda: print("reserve room"), lambda: print("cancel room")),
    ("coupon", lambda: print("use coupon"), lambda: print("give coupon back")),
    ("payment", fail, lambda: None),
]))
```

Output:

```text
reserve room
error: card declined - room still reserved

reserve room
use coupon
payment failed: card declined
give coupon back
cancel room
completed: False
```

A compensation is not a rollback. Other people could see the reservation in the meantime, and some actions cannot be undone, only corrected (a sent email is followed by an apology). A real saga also stores its progress in a database, so that it continues after a crash, and every action must be safe to repeat.

The classic alternative is **two-phase commit (2PC)**: a coordinator asks every database "can you commit?", and only if all say yes does it tell them to commit. 2PC gives atomic commitment, but while the databases wait for the decision they hold their locks. If the coordinator crashes at that moment, they stay blocked. Every participant must also support the protocol, and most HTTP APIs and message brokers do not. That is why microservices usually prefer sagas and accept intermediate states. `foundations/06_distributed_systems.md` §4 has the full timeline.

#### Outbox

**Problem.** You save a payment in the database and publish an event to a broker. These are two systems, so there is always a moment between the two writes when the process can die. This is called a **dual write**.

```python
import json
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE payment (id TEXT PRIMARY KEY)")
db.execute("CREATE TABLE outbox (id INTEGER PRIMARY KEY, body TEXT, sent INTEGER DEFAULT 0)")
broker: list[str] = []


# Before: commit, then publish. A crash in between loses the event for ever.
def capture_old(payment_id: str, crash: bool) -> None:
    db.execute("INSERT INTO payment VALUES (?)", (payment_id,))
    db.commit()
    if crash:
        return                                      # stands for: the process dies here
    broker.append(payment_id)


# After: the event is a row in the same transaction as the payment
def capture(payment_id: str) -> None:
    with db:                                        # sqlite3: commit at the end, roll back on error
        db.execute("INSERT INTO payment VALUES (?)", (payment_id,))
        db.execute("INSERT INTO outbox (body) VALUES (?)", (json.dumps({"captured": payment_id}),))


def relay() -> None:                                # a separate process, runs again and again
    for row_id, body in db.execute("SELECT id, body FROM outbox WHERE sent = 0 ORDER BY id").fetchall():
        broker.append(body)                         # publish first ...
        with db:
            db.execute("UPDATE outbox SET sent = 1 WHERE id = ?", (row_id,))     # ... then mark


capture_old("p-1", crash=True)
print("payments:", db.execute("SELECT count(*) FROM payment").fetchone()[0], "events:", broker)
capture("p-2")
relay()
print("events:", broker)
```

Output:

```text
payments: 1 events: []
events: ['{"captured": "p-2"}']
```

If the relay dies after publishing and before marking, it publishes the same event again later. So the outbox gives **at-least-once** delivery: no event is lost, some are repeated, and the consumer must ignore repetitions. `week4_architecture/02_pubsub_messaging.md` continues from here.

#### Retry, Circuit Breaker, Bulkhead

**Problem.** A remote service fails for a moment, or for an hour, and your service must survive both.

- **Retry** repeats a failed call after a pause that grows each time (*exponential backoff*) and is partly random (*jitter*), so that a thousand clients do not return at the same instant. Only retry operations that are safe to repeat.
- **Circuit breaker** stops calling a service that keeps failing. After N failures in a row the circuit is *open* and calls fail immediately. After a waiting time it lets one test call through (*half-open*), and closes again if that call succeeds.
- **Bulkhead** gives each dependency its own limited share of threads or connections, so that one slow dependency cannot use them all. The name comes from the walls that divide a ship into closed compartments.

```python
import random
import threading
import time
from collections.abc import Callable

calls = 0


def flaky() -> str:                                 # fails twice, then works
    global calls
    calls += 1
    if calls <= 2:
        raise ConnectionError("temporary")
    return "ok"


# Before: one temporary error becomes a user-visible failure
try:
    flaky()
except ConnectionError as error:
    print("no retry:", error)


# After 1: retry with exponential backoff and full jitter
def retry(call: Callable[[], str], attempts: int = 4, base: float = 0.01) -> str:
    for attempt in range(attempts):
        try:
            return call()
        except ConnectionError:
            if attempt == attempts - 1:
                raise                               # give up and show the real error
            time.sleep(random.uniform(0, base * 2 ** attempt))
    raise AssertionError("unreachable")


print("retry:", retry(flaky))


# After 2: circuit breaker
class CircuitBreaker:
    def __init__(self, threshold: int, reset_after: float) -> None:
        self._threshold, self._reset_after = threshold, reset_after
        self._failures, self._opened_at = 0, 0.0

    def call(self, function: Callable[[], str]) -> str:
        is_open = self._failures >= self._threshold
        if is_open and time.monotonic() - self._opened_at < self._reset_after:
            raise RuntimeError("circuit open: not even trying")
        try:
            result = function()                     # closed, or the half-open test call
        except ConnectionError:
            self._failures += 1
            self._opened_at = time.monotonic()
            raise
        self._failures = 0
        return result


def dead() -> str:
    raise ConnectionError("service down")


breaker = CircuitBreaker(threshold=2, reset_after=30)
for _ in range(3):
    try:
        breaker.call(dead)
    except (ConnectionError, RuntimeError) as error:
        print("breaker:", error)


# After 3: bulkhead: at most 2 callers may use this dependency at the same time
report_slots = threading.BoundedSemaphore(2)


def slow_report() -> str:
    if not report_slots.acquire(blocking=False):
        return "503 try later"                      # refuse quickly, keep other threads free
    try:
        time.sleep(0.05)
        return "report"
    finally:
        report_slots.release()


results: list[str] = []
threads = [threading.Thread(target=lambda: results.append(slow_report())) for _ in range(5)]
for thread in threads:
    thread.start()
for thread in threads:
    thread.join()
print("bulkhead:", results.count("report"), "served,", results.count("503 try later"), "refused")
```

Output:

```text
no retry: temporary
retry: ok
breaker: service down
breaker: service down
breaker: circuit open: not even trying
bulkhead: 2 served, 3 refused
```

`time.monotonic()` is a clock that never jumps backwards, which is the correct clock for measuring intervals. This breaker is a teaching version: it has no lock and allows several test calls in the half-open phase. In production, use a maintained library. `week3_infra/06_networks.md` §8 treats timeouts and resilience in more depth.

#### Sidecar and Ambassador

**Problem.** Twenty services in three languages all need encrypted connections between services, retries and metrics. Implementing that in each application means twenty implementations.

A **sidecar** is a second container that runs next to the application container and shares its network and lifecycle. An **ambassador** is a sidecar with one specific job: it is a proxy for the *outgoing* calls of the application.

Without it, every service loads certificates, opens encrypted connections and repeats failed calls in its own code. With it, the application sends plain HTTP to its own machine, for example to `http://127.0.0.1:9001/entries`, and the proxy beside it adds encryption, retries and metrics:

```yaml
# Kubernetes pod: containers in one pod share the address 127.0.0.1
spec:
  containers:
    - name: payments               # our code
      image: registry.example/payments:1.4
    - name: ambassador             # the proxy listening on port 9001
      image: envoyproxy/envoy:v1.36.2
```

A proxy that repeats a failed `POST` can deliver it twice. Allow automatic retries only for calls that are safe to repeat, or send an idempotency key.

**Envoy** is a widely used network proxy. A **service mesh** (Istio, Linkerd) is this idea applied to a whole cluster: proxies handle the traffic of all services, and a central component configures them. The cost is an extra network hop per call, extra memory per pod and one more system to operate. For five services in one language, a shared library is usually cheaper.

#### Strangler Fig

**Problem.** A legacy system must be replaced. A complete rewrite delivers nothing for a long time and ends in one risky switch. The pattern is named after a plant that grows around a tree and slowly takes its place: put a router in front of the old system and move one capability at a time.

```python
from collections.abc import Callable


def legacy(path: str) -> str:
    return f"legacy handled {path}"


def new_refunds(path: str) -> str:
    return f"new service handled {path}"


# Before: everything goes to the old system until the day of the big switch
print(legacy("/refunds/7"))

# After: the router owns the decision, one prefix at a time
ROUTES: dict[str, Callable[[str], str]] = {"/refunds": new_refunds}


def route(path: str) -> str:
    for prefix, handler in ROUTES.items():
        if path.startswith(prefix):
            return handler(path)
    return legacy(path)                             # everything not migrated yet


print(route("/refunds/7"), "|", route("/invoices/3"))
ROUTES.clear()                                      # rollback = remove the route
print(route("/refunds/7"))
```

Output:

```text
legacy handled /refunds/7
new service handled /refunds/7 | legacy handled /invoices/3
legacy handled /refunds/7
```

In production the router is usually the reverse proxy or API gateway, not Python. The hard part is data: while both systems are alive they need a consistent view of the same records, so decide for each capability which system owns the writes.

### 2.2 The section in one minute

Patterns are names for repeated solutions. Creational ones shrink in Python to dicts, keyword arguments, modules and `copy`. Among the structural ones, know the four wrappers by intent: Adapter converts, Decorator adds, Facade simplifies, Proxy controls access. Among the behavioural ones, Strategy is a function, Iterator is the language, Chain of Responsibility is middleware, and State is a transition table. At system level: Repository hides storage, Unit of Work owns the transaction, Outbox closes the gap between database and broker, Saga replaces a distributed transaction with compensations, and Strangler Fig replaces a legacy system in small reversible steps.

---

## 3. 🎯 The answer that separates seniors

**Q: "What design patterns do you use?"**

**The weak answer lists patterns. The strong answer is skeptical of them:**

> "I try to reach for patterns as *names for solutions I've arrived at*, rather than as a catalogue I apply upfront — because pattern-first design is a reliable way to get an AbstractSingletonProxyFactoryBean.
>
> The ones I actually use regularly: **Repository** and **Adapter**, because dependency inversion at the persistence and integration boundaries is what makes a domain testable. **Strategy**, though in Python that's usually just passing a function rather than building a class hierarchy. **State**, for anything with a lifecycle — payment status transitions especially, because with an explicit transition table an illegal transition raises an error instead of depending on someone remembering a check.
>
> And at the distributed level: **Saga** and **Outbox**, because once each service owns its database, a single ACID transaction no longer covers the whole operation, and those two are how you get correctness anyway.
>
> The Python-specific caveat I'd add is that several GoF patterns exist to work around limitations Python doesn't have. Singleton is a module. Strategy is a first-class function. Iterator is a protocol. Much of what Decorator does has its own syntax. Writing the Java version of those in Python is a code smell, not good design."

**That last paragraph is the differentiator.** It demonstrates you understand *why* patterns exist rather than just what they are.

### 3.1 What each part of the answer refers to

- **`AbstractSingletonProxyFactoryBean`** is a real class name in the Java framework Spring. People quote it as a joke about names made only of patterns.
- **First-class function** means that a function is a value: you can store it in a variable, pass it and return it.
- **ACID** is the set of guarantees of a database transaction: atomicity, consistency, isolation, durability.
- **Code smell** is a sign in the code that something in the design may be wrong. It is not a bug by itself.

### 3.2 The follow-up questions, with answers

**"Which patterns are redundant in Python?"** Say *redundant as class hierarchies*, because the ideas remain:

| Pattern | What replaces the class structure |
|---|---|
| Singleton | A module-level object, or a function with `functools.cache` |
| Strategy, simple Command | A function, or `functools.partial` when it needs preset arguments |
| Iterator | The iterator protocol and generators |
| Factory Method | A dict of classes; classes are objects you can call |
| Template Method | A function that takes the varying step as an argument |
| Prototype | `copy.deepcopy`, `dataclasses.replace` |
| Decorator, for functions | The `@` syntax. For objects chosen at runtime, the GoF form is still useful |

**"Give me an example where a pattern was wrong."** Describe the cost, not the taste: a registry for two fixed cases makes the reader search for registrations instead of reading an `if`.

**"How do you introduce a pattern?"** By refactoring. Write the simple version, wait until the second or third variation shows what really changes, then extract the pattern with tests as a safety net. Practice drill D4.1 in `practice/U04_architecture_delivery.md` measures this: it counts the files touched before and after.

---

## 4. Architectural styles

A design pattern organises a few classes. An **architectural style** organises the whole application: which parts exist, and which part may import which.

### 4.1 Layered

**Layered** — presentation / application / domain / infrastructure. Simple; risks becoming a big ball of mud with leaky layers.

| Layer | Contains | Example |
|---|---|---|
| Presentation | HTTP, JSON, templates | the endpoint function |
| Application | The steps of one use case | `CapturePayment` |
| Domain | Business rules and data | `Payment`, "never capture more than authorized" |
| Infrastructure | Databases, brokers, external APIs | `SqlPayments` |

Each layer calls only the one below. In the classic form, domain code sits *above* infrastructure and therefore imports it. A **leaky layer** is one whose technical details appear in the layer above, for example SQL error codes handled in an endpoint. A **big ball of mud** is a system where everything imports everything.

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE payment (id TEXT PRIMARY KEY, authorized INTEGER, captured INTEGER)")
db.execute("INSERT INTO payment VALUES ('p-1', 1000, 0)")


# Before: transport, rule and SQL in one function
def capture_endpoint_old(body: dict[str, str]) -> tuple[int, str]:
    row = db.execute("SELECT authorized FROM payment WHERE id = ?", (body["id"],)).fetchone()
    if int(body["amount"]) > row[0]:
        return 409, "too much"
    db.execute("UPDATE payment SET captured = ? WHERE id = ?", (body["amount"], body["id"]))
    return 200, "ok"


# After: one job per layer
def load_authorized(payment_id: str) -> int:                          # infrastructure
    return db.execute("SELECT authorized FROM payment WHERE id = ?", (payment_id,)).fetchone()[0]


def can_capture(authorized: int, amount: int) -> bool:                # domain
    return 0 < amount <= authorized


def capture(payment_id: str, amount: int) -> bool:                    # application
    if not can_capture(load_authorized(payment_id), amount):
        return False
    db.execute("UPDATE payment SET captured = ? WHERE id = ?", (amount, payment_id))
    return True


def capture_endpoint(body: dict[str, str]) -> tuple[int, str]:        # presentation
    return (200, "ok") if capture(body["id"], int(body["amount"])) else (409, "too much")


print(capture_endpoint_old({"id": "p-1", "amount": "5000"}), capture_endpoint({"id": "p-1", "amount": "0"}))
print(capture_endpoint_old({"id": "p-1", "amount": "0"}))
```

Output:

```text
(409, 'too much') (409, 'too much')
(200, 'ok')
```

The last line shows a bug that was hard to see in the mixed version: capturing 0 was accepted. In the layered version the rule is one line that can be read and tested alone. (HTTP 409 means "conflict with the current state of the resource".)

### 4.2 Hexagonal, Clean, Onion

**Hexagonal (Ports & Adapters)** — domain at the centre, ports are interfaces the domain defines, adapters implement them. Dependencies point *inward*. **Your CV claims this — be ready to draw it.**

```text
        driving side (calls us)                    driven side (we call it)

   HTTP endpoint ──►┐                          ┌──► «port» PaymentRepository ◄── SqlPayments
                    │   ┌──────────────────┐   │
   CLI command ────►├──►│  application and │───┤
                    │   │  domain          │   │
   queue consumer ─►┘   └──────────────────┘   └──► «port» PaymentGateway ◄──── StripeAdapter

   All import arrows point to the centre. The centre imports no framework, no SQL, no SDK.
```

- A **port** is an interface that belongs to the application. A *driven* port describes something the application needs (a repository). A *driving* port is the way in: the use cases it offers.
- An **adapter** connects a port to a technology. `SqlPayments` and `InMemoryPayments` from §2 are two adapters for the same port.

The difference from the layered style is one arrow. Layered: the domain may import infrastructure. Hexagonal: infrastructure imports the domain. That is dependency inversion (§1) applied to the whole application, and the before/after code there (`CheckoutService` with and without the port) is also the before/after of this style.

**Clean / Onion** — same idea, more prescribed layers. Also on your CV. Onion architecture (Jeffrey Palermo) draws rings: domain model, domain services, application services, and infrastructure outside. Clean Architecture (Robert C. Martin) names the rings entities, use cases, interface adapters, and frameworks and drivers. All three share one rule: source-code dependencies point inward. `week5_architecture/03_hexagonal_clean_onion.md` compares them in detail.

**When not to.** For a service that only copies JSON into a table there is no domain to protect, and the ports are pure overhead.

### 4.3 DDD in five definitions

**DDD** (Domain-Driven Design) — Entities, Value Objects, Aggregates (with the aggregate root as the consistency boundary), Repositories, Domain Events, Bounded Contexts, Ubiquitous Language. It is a way of modelling software around the business, and it fits well inside a hexagon.

- **Entity**: has an identity that stays the same while its data changes. Payment `p-1` is the same payment after capture.
- **Value object**: defined only by its values and immutable. `Money(500, "CHF")` equals any other `Money(500, "CHF")`.
- **Aggregate**: a group of objects that must be consistent together. The **aggregate root** is the only entry point for changes.
- **Domain event**: something that happened in the business, in the past tense: `PaymentCaptured`.
- **Bounded context**: the area in which a word has exactly one meaning. "Customer" in billing and in support can be two different models. The **ubiquitous language** is the shared vocabulary of developers and business people inside one context.

```python
from dataclasses import dataclass, field


# Before: anyone can change the parts, so nobody guarantees the total
class LooseOrder:
    def __init__(self) -> None:
        self.lines: list[int] = []
        self.total = 0


loose = LooseOrder()
loose.lines.append(700)                             # forgot to update total
print("loose:", sum(loose.lines), "!=", loose.total)


# After: the root is the only door, and it protects the invariant
@dataclass
class Order:                                        # the aggregate root
    limit: int
    _lines: list[int] = field(default_factory=list)

    def add_line(self, amount: int) -> None:
        if self.total + amount > self.limit:
            raise ValueError("credit limit exceeded")
        self._lines.append(amount)

    @property
    def total(self) -> int:
        return sum(self._lines)


order = Order(limit=1_000)
order.add_line(700)
try:
    order.add_line(400)
except ValueError as error:
    print("aggregate:", error, "| total still", order.total)
```

Output:

```text
loose: 700 != 0
aggregate: credit limit exceeded | total still 700
```

An **invariant** is a rule that must be true after every operation, here "total ≤ limit". **You list DDD on your CV; know that an aggregate is the transactional consistency boundary** — that's one of the most-asked DDD questions. It means: load one aggregate, change it, save it, all in one transaction. Rules *inside* an aggregate are always true after commit. Rules *between* aggregates may be true a little later, through events.

It connects to Week 1. If two requests load the same order with total 700 and each adds 200, both pass the check in memory and the result is 1_100. The database must notice the conflict: with a row lock (`SELECT … FOR UPDATE`), or with a version column (`UPDATE … WHERE id = ? AND version = ?`, and retry when no row was changed), which is called *optimistic locking*.

### 4.4 Event-driven

**Event-driven** — tomorrow. In one sentence: services publish facts ("payment captured") to a broker, and other services react, instead of one service calling the others directly. It is the Observer example from §2 with a network and a durable broker in the middle. You gain independence between teams and services. You pay with eventual consistency, repeated messages and flows that are harder to follow.

### 4.5 Microservices vs monolith

A **monolith** is one deployable unit: one process type, usually one database. A **modular monolith** has strict internal modules with explicit interfaces, but is still deployed as one. **Microservices** are separately deployed services, each with its own data.

What changes when a module becomes a service:

```python
class Ledger:
    def add(self, amount: int) -> int:
        return amount


# Before: a function call inside one process and one transaction
def capture_in_monolith(ledger: Ledger, amount: int) -> str:
    ledger.add(amount)                              # nanoseconds; works or raises
    return "captured"


# After: the same line is a network call, and there is a third outcome
class RemoteLedger:
    def add(self, amount: int, idempotency_key: str) -> int:
        raise TimeoutError("no answer: was the entry written or not?")


def capture_with_service(ledger: RemoteLedger, amount: int) -> str:
    try:
        ledger.add(amount, idempotency_key="cap-1")
        return "captured"
    except TimeoutError:
        return "unknown: retry with the same key"


print(capture_in_monolith(Ledger(), 500))
print(capture_with_service(RemoteLedger(), 500))
```

Output:

```text
captured
unknown: retry with the same key
```

A local call succeeds or fails. A remote call can also end in "I do not know". That one difference is why services need timeouts, retries, idempotency keys (a unique ID that lets the receiver recognise a repeated request), sagas and tracing.

Have the position ready: *"Start with a well-modularised monolith. Extract services when you have a specific reason — independent scaling, independent deployment cadence, or team autonomy at a size where coordination is the bottleneck. Microservices trade a code-complexity problem for a distributed-systems problem, and distributed systems problems are harder."*

The worst result is the **distributed monolith**: many services that must be released together or share tables. It has all the costs of distribution and none of the independence.

### 4.6 Functional core, imperative shell

**And the functional angle from your own `general.md`:** the "functional core, imperative shell" idea you noted — pure business logic in the centre, side effects pushed to the edges — **is the same insight as Hexagonal Architecture arrived at from a different direction.** Saying that connects two things most candidates keep separate.

A **pure function** depends only on its arguments and changes nothing outside. A **side effect** is anything else: reading the clock, writing a row, sending a message.

```python
from datetime import datetime, timedelta, timezone


# Before: the decision is mixed with the clock and the output
def remind_old(due: datetime) -> None:
    if datetime.now(timezone.utc) > due + timedelta(days=3):
        print("send reminder")


# After: the core decides, the shell acts
def needs_reminder(due: datetime, now: datetime) -> bool:       # pure: easy to test, no fakes
    return now > due + timedelta(days=3)


def remind(due: datetime) -> None:                              # the shell: thin, few branches
    if needs_reminder(due, now=datetime.now(timezone.utc)):
        print("send reminder")


day = datetime(2026, 12, 1, tzinfo=timezone.utc)
print(needs_reminder(day, day + timedelta(days=3)), needs_reminder(day, day + timedelta(days=3, seconds=1)))
```

Output:

```text
False True
```

The hexagon gets testability with ports and fakes. The functional core gets it by having nothing to fake. In practice you combine them: pure functions for decisions, ports for the data they need.

### 4.7 The section in one minute

Layered: each layer calls the one below; simple, but the domain can depend on infrastructure. Hexagonal, Clean and Onion: the domain defines ports, adapters implement them, imports point inward. DDD: entities have identity, value objects have only values, an aggregate is the unit of transactional consistency, a bounded context is where a word has one meaning. Event-driven: publish facts and react. Monolith first, services for a named reason. Functional core and hexagon are two routes to the same goal: business decisions that you can test without infrastructure.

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
11. Adapter, Decorator, Facade, Proxy: all wrap something. What separates them?
12. Observer vs Pub/Sub: what is the structural difference and what does it buy you?
13. Name the three GoF categories with two examples each.
14. When is a class-based Strategy still justified in Python?
15. Dependency Inversion vs dependency injection: how can you have one without the other?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** **S**: a module has one reason to change, meaning one group of people who request changes; fee calculation and receipt text belong in different classes. **O**: add behaviour by adding code; a new payment method is a new class with `@register("twint")`, and the dispatcher stays the same. **L**: a subtype keeps the behavioural contract of its base; a gateway subclass that raises for amounts over a limit breaks `capture_all`. **I**: clients depend only on the methods they use; `refund_order` takes a `Refunder` protocol with one method. **D**: business code depends on an abstraction it owns; `CheckoutService` receives a `PaymentGateway`, and `StripeGateway` implements it.

**2.** `Rectangle.set_width` promises that the height does not change. `Square` must change both sides to stay a square, so it breaks that promise. A caller that computes "10 × old height" gets a wrong result and no error. The cause is mutability: with immutable shapes there is no setter and nothing to break.

**3.** A `Protocol` lists the methods an object must have. A type checker accepts every class with matching methods, without inheritance. That suits Interface Segregation because the client can define a narrow protocol for its own need, and existing classes satisfy it without being edited. In a nominal system every implementer would have to declare the new interface.

**4.** The business class receives its dependencies through an abstraction, so a test can pass a small fake. `CheckoutService(FakeGateway(approved=False)).pay(500, "tok")` tests the declined path in microseconds, without network, credentials or a mocking library. If the service created `StripeGateway()` itself, the same test would need the network or patching.

**5.** As class hierarchies: Singleton (a module-level object or `functools.cache`), Strategy and simple Command (functions are values), Iterator (the `for` protocol and generators), Factory Method (a dict of classes), Template Method (pass the varying step as a function), Prototype (`copy.deepcopy`, `dataclasses.replace`). The reason is that Python has first-class functions and classes, and it has protocols for iteration and copying. The ideas are still useful; only the ceremony disappears.

**6.** A repository loads and stores one kind of object behind a collection-like interface and hides the SQL. A Unit of Work defines which changes commit together; it owns the transaction and usually covers several repositories. If each repository committed by itself, a failure between two writes would leave half-changed data.

**7.** A group of objects that must always be consistent together, changed only through its root. It defines the transactional consistency boundary: one transaction loads, changes and saves one aggregate. Rules between aggregates are made true later, usually through events.

**8.** 2PC gives atomic commitment, but participants hold locks while they wait for the coordinator's decision, a coordinator crash can block them, and every participant must support the protocol. A saga uses local transactions plus compensations, so nobody holds locks across services and any API can take part. The price is that intermediate states are visible and compensations must be designed.

**9.** It closes the dual-write gap between a database and a broker. The event is stored in an `outbox` table in the same transaction as the business change, and a relay publishes it later. The event cannot be lost when the process dies between the two steps. Delivery is at-least-once, so consumers must handle duplicates.

**10.** When there is a specific reason: one part needs very different scaling, a team needs its own release rhythm, or a component needs strong isolation for security or reliability. The module boundary should already be stable inside the monolith, because moving a wrong boundary across a network is much harder.

**11.** The intent and the interface. An Adapter has a different interface from the wrapped object and converts. A Decorator has the same interface, adds behaviour and can be stacked. A Facade offers a new, smaller interface over several objects. A Proxy has the same interface and controls access: lazy loading, permissions, remoteness.

**12.** In Observer, the subject holds references to its observers in the same process and usually calls them synchronously. In Pub/Sub a broker stands between, so the parties do not know each other. That gives decoupling in space (different machines), in time (the subscriber may be down) and in speed (the queue absorbs bursts). It costs a broker to operate, eventual consistency and duplicate messages.

**13.** Creational: Factory Method, Builder. Structural: Adapter, Decorator. Behavioural: Strategy, Observer. Other correct examples: Abstract Factory, Singleton, Prototype; Facade, Proxy, Composite; Command, State, Template Method, Chain of Responsibility, Iterator.

**14.** When the strategy carries configuration (a threshold and a percentage), offers several related operations (`apply` and `describe`), or must be recognisable by type or name in logs. Otherwise pass a function.

**15.** Inversion is about the direction of source-code dependencies; injection is about how an object gets its collaborators. Injection without inversion: `CheckoutService(gateway: StripeGateway)` receives the object from outside but still imports the concrete class. Inversion without constructor injection: the service depends only on its own `PaymentGateway` protocol and obtains the implementation from a registry that is filled at startup.

</details>

**Tomorrow: Pub/Sub — the specific gap noted in your Solution Architecture score.**
