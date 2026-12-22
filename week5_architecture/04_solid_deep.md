# Day 32 — SOLID and Design Principles, Properly

> `week4_architecture/01_patterns_solid.md` §1 gave you the summary, with a small example for each principle. Today is the depth. For each one you get a **realistic violation**, the **change request that makes it hurt**, the **refactoring in steps**, the **cost** of applying it, and how to say it. Interviewers distinguish candidates by whether they know when a principle is *wrong* to apply. Anyone can recite five definitions.

Two words carry the whole chapter. **Coupling** is how much one piece of code must know about another; if a change in A forces a change in B, they are coupled. **Cohesion** is how strongly the contents of one module belong together. Good design has low coupling between modules and high cohesion inside them. §2 names the levels of both.

In all examples, amounts are integers in the smallest unit (10_000 is CHF 100.00). A fee rate is in per mille: `amount * 29 // 1000` is 2.9 %. Every code block runs on its own unless it is marked as a sketch.

---

## S — Single Responsibility Principle

> **"A class should have only one reason to change."** — Robert Martin

### S.1 What it means

**The commonly taught version is wrong.** "A class should do one thing" is vague and leads to absurdity: a class with one method each. Martin later gave the clearer formulation:

> **"A module should be responsible to one, and only one, actor."**

An **actor** is a person or group that asks for changes: Finance, the platform team, Marketing. **So the principle is about *who requests the change*, not about method count.** A class with fifteen methods that all serve Finance is fine.

### S.2 The violation, and the request that hurts

```python
class Payment:
    def __init__(self, amount: int, tip: int) -> None:
        self.amount = amount
        self.tip = tip

    def _billable(self) -> int:                     # "no duplication": used by both methods below
        return self.amount + self.tip

    def fee(self) -> int:                           # Finance requests changes here
        return self._billable() * 29 // 1000

    def receipt(self) -> str:                       # Marketing requests changes here
        return f"Total: CHF {self._billable() / 100:.2f}"


payment = Payment(amount=10_000, tip=1_000)
print(payment.fee(), "|", payment.receipt())

# Finance: "we no longer charge a fee on tips". A developer changes the obvious place:
Payment._billable = lambda self: self.amount        # stands for editing the method
print(payment.fee(), "|", payment.receipt())
```

Output:

```text
319 | Total: CHF 110.00
290 | Total: CHF 100.00
```

The fee is now right. The receipt is wrong: the customer paid 110 francs and reads 100. Nobody asked for a change to receipts, and the tests for the fee are green.

**That coupling is the actual harm**, not aesthetics. Two actors shared one class and, inside it, one helper. A change for one reached the other.

### S.3 The refactoring in steps

1. **Name the actors.** Write next to each method who asks for changes. Here: Finance (`fee`) and Marketing (`receipt`). If there were a `save()`, the platform team would be the third.
2. **Pin the behaviour.** Write tests for the current output of each method. They must stay green in steps 3 to 5.
3. **Separate the shared helper first.** Give each method its own copy of the calculation, although the two copies are equal today. They are equal by coincidence, not by rule.
4. **Move each group out** into a class or function named after its job.
5. **Change the callers, then delete the old methods.**

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Payment:                                      # facts and the rules of a payment
    amount: int
    tip: int


class FeePolicy:                                    # Finance owns this
    def fee_for(self, payment: Payment) -> int:
        return payment.amount * 29 // 1000          # the new rule: no fee on tips


class ReceiptRenderer:                              # Marketing owns this
    def render(self, payment: Payment) -> str:
        return f"Total: CHF {(payment.amount + payment.tip) / 100:.2f}"


payment = Payment(amount=10_000, tip=1_000)
print(FeePolicy().fee_for(payment), "|", ReceiptRenderer().render(payment))
```

Output:

```text
290 | Total: CHF 110.00
```

`@dataclass(frozen=True)` generates the constructor and makes the object immutable. Now Finance's change touches one file, and the receipt cannot move with it.

**How do you find such classes in a real repository?** Ask git. This command lists the commit messages that touched one file in the last year:

```bash
git log --since="1 year ago" --format="%an  %s" -- src/payment.py
```

`%an` is the author name and `%s` the first line of the message. If you see fee changes, receipt texts and database work mixed together, the file has several actors.

### S.4 When it goes too far

Two smells describe the two directions of failure:

| Smell | What you see | Cause |
|---|---|---|
| **Divergent change** | One class is edited for many different reasons | Too little separation |
| **Shotgun surgery** | One logical change needs edits in many classes | Too much separation, or separation along the wrong line |

Example of the second: someone splits `FeePolicy` into `FeeRateProvider`, `FeeRounder`, `FeeCalculator` and `FeeValidator`. All four serve Finance. When Finance adds a minimum fee, all four change together. The cure is to merge them: **what changes together belongs together.**

> 🎯 **The senior framing:** "SRP is about aligning module boundaries with organisational boundaries. The question isn't 'does this class do too much'. It's 'how many different people, for different reasons, will ask me to change this file?' If Finance and Design both have a stake in one class, their changes will collide, and one team's release will be blocked on the other's review.
>
> **The cost of over-applying it** is real: split too aggressively and you get shotgun surgery, where a single logical change requires edits across eight files. That's the failure mode in the other direction, and it's just as expensive."

---

## O — Open/Closed Principle

> **"Software entities should be open for extension, but closed for modification."** — Bertrand Meyer

### O.1 What it means

Adding a new case should mean **adding** code, not **editing** existing, tested, working code. "Closed" is always relative to one kind of change. No code is closed against every change; you choose the kind you expect. That kind is called the **axis of variation**. In a payment router, it is probably "a new acquirer". (An acquirer is the company that processes card payments for a merchant.)

### O.2 The violation, and the request that hurts

```python
def fee(acquirer: str, amount: int) -> int:
    if acquirer == "credibanco":
        return amount * 29 // 1000
    elif acquirer == "redeban":
        return amount * 25 // 1000
    raise ValueError(acquirer)


def send(acquirer: str, amount: int) -> str:
    if acquirer == "credibanco":
        return f"credibanco approved {amount}"
    else:                                           # "there are only two"
        return f"redeban approved {amount}"


print(send("visanet", 500))
```

Output:

```text
redeban approved 500
```

The request is "add Visanet". You must find every `if` chain that mentions acquirers: fees, sending, refunds, reports. You forget one, and it has an `else`. A Visanet payment goes to Redeban, without an error. The harm is not the `if`. It is **the same decision repeated in several places**, plus the need to retest all acquirers whenever one is added.

### O.3 The refactoring in steps

1. **List every place that asks the same question** ("which acquirer?"). Search for the string `"credibanco"`.
2. **Collect what differs** into one object per case. Here: the rate and the way to send.
3. **Put the objects in one table** and replace each chain by a lookup.
4. **Make the unknown case fail loudly**, in one place.

```python
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Acquirer:
    fee_permille: int
    send: Callable[[int], str]                      # a function: takes an amount, returns text

    def fee(self, amount: int) -> int:
        return amount * self.fee_permille // 1000


ACQUIRERS: dict[str, Acquirer] = {
    "credibanco": Acquirer(29, lambda amount: f"credibanco approved {amount}"),
    "redeban": Acquirer(25, lambda amount: f"redeban approved {amount}"),
    "visanet": Acquirer(31, lambda amount: f"visanet approved {amount}"),      # the whole change
}


def route(name: str) -> Acquirer:                   # closed: does not change for a new acquirer
    try:
        return ACQUIRERS[name]
    except KeyError:
        raise ValueError(f"unknown acquirer: {name}") from None


print(route("visanet").send(500), "| fee", route("visanet").fee(10_000))
```

Output:

```text
visanet approved 500 | fee 310
```

One line was edited, in a table whose only purpose is to be edited. Everything that *uses* acquirers stayed closed. In a real system the table is built in the composition root (the one place where concrete objects are created), and `send` is a method of an HTTP client class.

### O.4 Three Python-idiomatic forms

**1. A registry with a `Protocol`: my default.** That is the table above. When each case has several methods, use a class per case and describe the common shape with a `Protocol`, a list of required methods that a class satisfies without inheriting. A variant lets each class add itself with a decorator:

```python
from collections.abc import Callable
from typing import Protocol


class AcquirerGateway(Protocol):
    def send(self, amount: int) -> str: ...


REGISTRY: dict[str, AcquirerGateway] = {}


def register(name: str) -> Callable[[type], type]:
    def decorator(cls: type) -> type:
        REGISTRY[name] = cls()
        return cls
    return decorator


@register("visanet")                                # can be a new file, with no edits elsewhere
class VisanetClient:
    def send(self, amount: int) -> str:
        return f"visanet approved {amount}"


print(REGISTRY["visanet"].send(500))
```

Output:

```text
visanet approved 500
```

⚠️ The registration happens when Python executes the class definition, that is, on import. If nothing imports the file, the acquirer is missing. The explicit table has no such surprise, so prefer it until plugins really come from other packages.

**2. `functools.singledispatch`: extension by type.** It turns a function into a table from the type of the first argument to an implementation:

```python
from dataclasses import dataclass
from functools import singledispatch


@dataclass(frozen=True)
class PaymentCaptured:
    amount: int


@singledispatch
def serialize(event: object) -> dict[str, object]:
    raise NotImplementedError(type(event).__name__)         # fallback for unknown types


@serialize.register
def _(event: PaymentCaptured) -> dict[str, object]:         # selected by the annotation
    return {"type": "captured", "amount": event.amount}


print(serialize(PaymentCaptured(500)))
```

Output:

```text
{'type': 'captured', 'amount': 500}
```

It fits when you don't want the classes to know about the operation. A domain event should not contain JSON code.

**3. A strategy passed as a plain function: the lightest option.** `def route_payment(amount: int, send: Callable[[int], str]) -> str: return send(amount)`. The caller decides. Enough when there is one operation and one place that chooses.

### O.5 When it goes too far

An `if` with two stable branches in one place is readable and correct. An abstract factory (a class whose job is to create families of other classes) with one implementation is only a detour for the reader.

> **The caveat that matters:** "OCP is easy to over-apply. Building a plugin architecture for something that has had exactly two implementations for three years is speculative generality: you've paid indirection cost for flexibility you never used. **My rule is the Rule of Three: hardcode the first, notice the second, abstract on the third**, because by then you actually know what varies. Guessing the axis of variation upfront is usually wrong, and a wrong abstraction is more expensive than duplication."

The rule has an exception. If the third case is certain (a signed contract with a third acquirer), you don't need to wait for it.

---

## L — Liskov Substitution Principle

> **If S is a subtype of T, objects of type T may be replaced with objects of type S without altering the correctness of the program.** — the usual paraphrase of Barbara Liskov's definition

### L.1 What it means

**The most precisely defined and most violated of the five.** It is about *behavioural* contracts, not only signatures. A **subtype** is anything you may pass where the base type is expected. In Python that includes subclasses, and also every class that satisfies a `Protocol`. So your repository implementations and test fakes are subject to Liskov too.

A method's **contract** has two halves. The **precondition** is what the caller must guarantee ("the amount is positive"). The **postcondition** is what the method guarantees in return ("returns a payment, or raises `PaymentNotFound`"). An **invariant** is something that is always true for the object ("captured never exceeds authorized").

**The four rules:**

| Rule | Meaning | Violation in a payment system |
|---|---|---|
| **Preconditions cannot be strengthened** | A subtype can't demand *more* of its caller | The base accepts any positive amount; the subclass refuses amounts above 1000 |
| **Postconditions cannot be weakened** | A subtype must deliver *at least* as much | The base raises for an unknown ID; the subclass returns `None` |
| **Invariants must be preserved** | Base-class guarantees still hold | A subclass adds `force_capture()` that ignores the limit |
| **History constraint** | A subtype can't allow state changes that the base forbade | The base has no way to change the amount after creation; the subclass adds `set_amount()` |

The opposite directions are allowed. A subtype may accept *more* (also zero amounts) and promise *more* (a list that is also always sorted). A new exception is acceptable only if it is a subclass of one that the contract already announces, because then the caller's `except` still catches it.

### L.2 The violation, and the request that hurts

The request is "loading payments is slow, add a cache". A colleague writes a subclass, and the signature looks right:

```python
class PaymentNotFound(Exception): ...


class PaymentRepository:
    def __init__(self, rows: dict[str, int]) -> None:
        self._rows = rows

    def get(self, id: str) -> int:
        """Return the amount. Raise PaymentNotFound for an unknown id."""
        if id not in self._rows:
            raise PaymentNotFound(id)
        return self._rows[id]


class CachedPaymentRepository(PaymentRepository):
    def __init__(self, rows: dict[str, int]) -> None:
        super().__init__(rows)
        self._cache = dict(rows)

    def get(self, id: str) -> int:
        return self._cache.get(id)                  # None for an unknown id: a weaker postcondition


def show(repository: PaymentRepository, id: str) -> str:
    try:
        return f"200 CHF {repository.get(id) / 100:.2f}"
    except PaymentNotFound:
        return "404 not found"


print(show(PaymentRepository({"p1": 500}), "p9"))
try:
    print(show(CachedPaymentRepository({"p1": 500}), "p9"))
except TypeError as error:
    print("500", error)
```

Output:

```text
404 not found
500 unsupported operand type(s) for /: 'NoneType' and 'int'
```

`show` is correct for every repository that keeps the contract. It fails because of a class that its author may never have seen, and the error appears far from its cause. A strict type checker would report this particular case, because `None` is not an `int`. It cannot report the ones where the types fit and only the meaning is wrong, such as a cache that returns old amounts.

### L.3 The refactoring in steps

1. **Write the contract down**, in the docstring of the base type or the `Protocol`. Half of all violations happen because it was only in somebody's head.
2. **Turn it into a test that takes the implementation as a parameter.** This is a *contract test*.
3. **Run it against every implementation**, including the fakes in your test suite.
4. **Fix the subtype.** If it cannot keep the promise, it is not a subtype: give it another type, or change the contract for everybody.

```python
from collections.abc import Callable
from typing import Protocol


class PaymentNotFound(Exception): ...


class PaymentRepository(Protocol):
    def get(self, id: str) -> int:
        """Return the amount. Raise PaymentNotFound for an unknown id."""


class DictRepository:
    def __init__(self, rows: dict[str, int]) -> None:
        self._rows = rows

    def get(self, id: str) -> int:
        if id not in self._rows:
            raise PaymentNotFound(id)
        return self._rows[id]


class CachedRepository:                             # wraps any repository instead of inheriting
    def __init__(self, inner: PaymentRepository) -> None:
        self._inner = inner
        self._cache: dict[str, int] = {}

    def get(self, id: str) -> int:
        if id not in self._cache:
            self._cache[id] = self._inner.get(id)   # a missing id raises here, as promised
        return self._cache[id]


def check_contract(make: Callable[[dict[str, int]], PaymentRepository]) -> str:
    repository = make({"p1": 500})
    if repository.get("p1") != 500:
        return "broken: wrong amount"
    try:
        repository.get("p9")
    except PaymentNotFound:
        return "ok"
    return "broken: unknown id did not raise"


print("dict  :", check_contract(DictRepository))
print("cached:", check_contract(lambda rows: CachedRepository(DictRepository(rows))))
```

Output:

```text
dict  : ok
cached: ok
```

The new cache *has* a repository instead of *being* one. This is **composition**. It inherits no behaviour that it could break by accident, and it works around the SQL repository too. `week5_architecture/03_hexagonal_clean_onion.md` §3 has the same idea with pytest fixtures.

### L.4 Three more violations to recognize

**1. A strengthened precondition.**

```python
class Acquirer:
    def capture(self, amount: int) -> str:
        """Accept any positive amount. Return 'approved' or 'declined'."""
        return "approved"


class LimitedAcquirer(Acquirer):
    def capture(self, amount: int) -> str:
        if amount > 100_000:
            raise ValueError("over the limit")      # demands MORE of the caller
        return "approved"
```

A batch that worked with `Acquirer` now stops in the middle. Two honest fixes: return `"declined"`, which the contract allows, or make the limit part of the base contract (`max_amount: int` on every acquirer) so that callers can check it first.

**2. The classic, Square/Rectangle.**

```python
class Rectangle:
    def __init__(self, width: int, height: int) -> None:
        self.width, self.height = width, height

    def set_width(self, width: int) -> None:
        self.width = width

    def set_height(self, height: int) -> None:
        self.height = height


class Square(Rectangle):
    def set_width(self, width: int) -> None:
        self.width = self.height = width            # changes the height too!

    def set_height(self, height: int) -> None:
        self.width = self.height = height


def stretch(shape: Rectangle) -> int:
    shape.set_width(5)
    shape.set_height(4)
    return shape.width * shape.height               # a caller expects 5 * 4 = 20


print(stretch(Rectangle(1, 1)), stretch(Square(1, 1)))
```

Output:

```text
20 16
```

**The lesson people miss:** mathematically, a square is a rectangle. **But a *mutable* square isn't a substitutable mutable rectangle**, because the setters promise that one side changes and the other doesn't. Make both immutable and the violation disappears. `with_width(5)` returns a *new* `Rectangle`, and for a square the result is a rectangle too, so no promise breaks. **Immutability eliminates a whole class of LSP violations**, which is a good observation to offer.

**3. Throwing on an inherited operation.**

```python
class ReadOnlyList(list):
    def append(self, item: object) -> None:
        raise NotImplementedError                   # violates the contract of list


amounts = ReadOnlyList([1, 2])
amounts.extend([3])                                 # and it is not even read-only
print(amounts)
```

Output:

```text
[1, 2, 3]
```

Inheriting from `list` promises all of `list`. If you want read-only data, use a type that never promised `append`: return a `tuple`, or annotate the result as `collections.abc.Sequence`, the standard interface for "can be indexed and iterated, not changed".

### L.5 When it goes too far

Some people conclude that inheritance is always wrong, or that a subtype must behave *identically*. Neither follows. A subtype may be faster, log more, or use another storage. It must only keep the promises that callers may rely on. Therefore keep contracts small: every sentence in the docstring is a duty for every future implementation.

> 🎯 **The answer:** "LSP says a subtype must honour the base type's contract: not just its signature, but its behaviour. Concretely, it can't require more from callers, promise less, break invariants, or throw where the base didn't.
>
> The tell in a codebase is `isinstance` checks in client code. If a caller has to ask 'is this actually a `Square`?' before deciding what to do, substitutability has already failed and the inheritance is doing nothing for you.
>
> The Square/Rectangle example is usually told as 'inheritance is tricky,' but I think the real lesson is about mutability. An immutable square substitutes for an immutable rectangle perfectly. The violation only exists because setters let you change one dimension independently. That's another argument for value objects."

---

## I — Interface Segregation Principle

> **"Clients should not be forced to depend on methods they do not use."** — Robert Martin

### I.1 What it means

A **client** is code that calls other code. An interface with many methods is called **fat**. If a client needs one method but receives a type with five, it is coupled to the other four: its tests must fake them, and a change to them can reach it.

SRP and ISP are related but look from different sides. SRP looks at the *implementation*: who asks to change it? ISP looks at the *user*: how much does it have to know?

### I.2 The violation, and the request that hurts

```python
from typing import Protocol


class PaymentGateway(Protocol):
    def authorize(self, amount: int) -> str: ...
    def capture(self, ref: str, amount: int) -> str: ...
    def refund(self, ref: str, amount: int) -> str: ...
    def tokenize_card(self, card: str) -> str: ...
    def settlement_report(self, day: str) -> list[str]: ...


class SimpleAcquirer:                               # this provider only does auth and capture
    def authorize(self, amount: int) -> str:
        return "auth-1"

    def capture(self, ref: str, amount: int) -> str:
        return "approved"

    def refund(self, ref: str, amount: int) -> str:
        raise NotImplementedError                   # ← smell

    def tokenize_card(self, card: str) -> str:
        raise NotImplementedError

    def settlement_report(self, day: str) -> list[str]:
        raise NotImplementedError


def process_refund(gateway: PaymentGateway, ref: str, amount: int) -> str:
    return gateway.refund(ref, amount)


try:
    process_refund(SimpleAcquirer(), "auth-1", 500)
except NotImplementedError:
    print("customer is waiting, and the refund crashes at runtime")
```

Output:

```text
customer is waiting, and the refund crashes at runtime
```

(*Tokenize* means to replace a card number with a harmless substitute value. A *settlement report* lists the payments that the acquirer will pay out.)

The type checker accepted the call, because `SimpleAcquirer` has all five methods. **`NotImplementedError` in an implementation is the diagnostic**: the interface is too fat, *and* it is an LSP violation, because the method doesn't do what the interface promises.

Now the request: "the settlement report needs a currency parameter". You must edit every acquirer class, including those without reports, and every fake in every test, including the tests of `process_refund`.

### I.3 The refactoring in steps

1. **Go through the clients**, not the implementations. For each one, write down which methods it calls.
2. **Define one small protocol per client need**, next to the client.
3. **Change the annotations** of the clients. No behaviour changes, and the old fat protocol can still exist.
4. **Delete the pretending methods** from the implementations. The type checker now shows every place that relied on them.

```python
from typing import Protocol


class Capturer(Protocol):
    def capture(self, ref: str, amount: int) -> str: ...


class Refunder(Protocol):
    def refund(self, ref: str, amount: int) -> str: ...


class SimpleAcquirer:                               # satisfies Capturer; claims nothing else
    def capture(self, ref: str, amount: int) -> str:
        return "approved"


class FullAcquirer:                                 # satisfies both, with no inheritance
    def capture(self, ref: str, amount: int) -> str:
        return "approved"

    def refund(self, ref: str, amount: int) -> str:
        return f"refunded {amount}"


CAPTURERS: dict[str, Capturer] = {"simple": SimpleAcquirer(), "full": FullAcquirer()}
REFUNDERS: dict[str, Refunder] = {"full": FullAcquirer()}      # "simple" would be a type error here


def process_refund(acquirer: str, ref: str, amount: int) -> str:
    refunder = REFUNDERS.get(acquirer)
    if refunder is None:
        return f"{acquirer} cannot refund: send to manual processing"
    return refunder.refund(ref, amount)


print(process_refund("full", "auth-1", 500))
print(process_refund("simple", "auth-1", 500))
```

Output:

```text
refunded 500
simple cannot refund: send to manual processing
```

The missing capability is no longer a crash. It is visible in the data, and the code has to decide what to do about it. If a client needs both abilities, combine them: `class CaptureAndRefund(Capturer, Refunder, Protocol): ...`.

> **Why Python is unusually good at ISP:** "`typing.Protocol` gives structural subtyping: a class satisfies a protocol by having the right methods, with no inheritance and no registration. That means I can define a narrow protocol *at the point of use*, describing exactly what that consumer needs, without touching the implementing classes at all. In a nominally typed language you'd have to modify the implementer to declare it implements the new interface. Here the consumer defines its own requirement, which is ISP taken to its logical end."

(*Nominally typed*: the class must name the interfaces it implements, as in Java. *Structurally typed*: having the methods is enough. The check is done by a tool such as `mypy`, before the program runs. At runtime the narrow annotation hides nothing: `process_refund` could still call `capture` on the object.)

### I.4 When it goes too far

One protocol per method, for methods that are always used together, gives you `Getter`, `Saver` and `Adder` instead of `PaymentRepository`. Every constructor then has three parameters that receive the same object. Group by client need: if all clients use `get` and `save` together, that is one interface.

> 🎯 **Say this:** "I look for `NotImplementedError` and for test fakes with methods that the test never uses. Both mean that the interface was designed around the provider, not around the consumer. In Python I define a small Protocol next to the consumer, so the split costs almost nothing."

---

## D — Dependency Inversion Principle

> **"High-level modules should not depend on low-level modules. Both should depend on abstractions. Abstractions should not depend on details; details should depend on abstractions."** — Robert Martin

### D.1 What it means

A **high-level module** contains business policy: when a payment may be captured. A **low-level module** contains technical detail: SQL, HTTP, the AWS client. "Depends on" means "imports". An **abstraction** is a description of what is needed, in Python usually a `Protocol`.

Without care, policy imports detail, because policy *calls* detail. The principle says: keep the call, turn the import around.

**This is the principle that generates hexagonal architecture.** `week5_architecture/03_hexagonal_clean_onion.md` is DIP applied at system scale.

### D.2 The violation, and the request that hurts

A sketch (`boto3` is the AWS client library, SNS its notification service):

```python
import boto3
import psycopg


class PaymentService:                                       # high-level policy...
    def __init__(self) -> None:
        self._db = psycopg.connect("dbname=payments")       # ...builds low-level details
        self._sns = boto3.client("sns")

    def capture(self, payment_id: str, amount: int) -> None:
        if amount <= 0:
            raise ValueError("amount must be positive")
        self._db.execute("UPDATE payment SET captured = captured + %s WHERE id = %s", (amount, payment_id))
        self._sns.publish(TopicArn="arn:aws:sns:...:payments", Message=payment_id)
```

The request is small: "write a unit test for the rule that the amount must be positive". The constructor opens a PostgreSQL connection and creates an AWS client. You cannot even create the object without a database. The usual escape is to patch `boto3` and `psycopg` with mocks, and then the test knows the internals of the service and breaks on every refactoring.

### D.3 The refactoring in steps

1. **Pass the dependencies in** through the constructor. This is **dependency injection**. The class still imports the concrete types.
2. **Write down what the policy needs, in its own words.** Not "publish a message to a topic ARN", but "announce that a payment was captured".
3. **Make that a `Protocol` and put it next to the policy.** The service now imports nothing technical.
4. **Move the technical code into classes** that satisfy the protocols, in another package.
5. **Create the real objects in one place** at the start of the program, the *composition root*.

```python
from typing import Protocol


# ---- domain/payments.py: the policy and what it needs ----
class CaptureStore(Protocol):
    def add_capture(self, payment_id: str, amount: int) -> None: ...


class CaptureAnnouncer(Protocol):
    def captured(self, payment_id: str, amount: int) -> None: ...


class PaymentService:
    def __init__(self, store: CaptureStore, announcer: CaptureAnnouncer) -> None:
        self._store = store
        self._announcer = announcer

    def capture(self, payment_id: str, amount: int) -> None:
        if amount <= 0:
            raise ValueError("amount must be positive")
        self._store.add_capture(payment_id, amount)
        self._announcer.captured(payment_id, amount)


# ---- infrastructure/sns.py: the detail; it knows topics and message formats ----
class SnsAnnouncer:
    def __init__(self, client: object, topic: str) -> None:
        self._client, self._topic = client, topic

    def captured(self, payment_id: str, amount: int) -> None:
        raise RuntimeError("would call client.publish(TopicArn=..., Message=...)")


# ---- tests ----
class Recorder:                                     # one small fake satisfies both protocols
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, int]] = []

    def add_capture(self, payment_id: str, amount: int) -> None:
        self.calls.append(("stored", payment_id, amount))

    def captured(self, payment_id: str, amount: int) -> None:
        self.calls.append(("announced", payment_id, amount))


recorder = Recorder()
service = PaymentService(recorder, recorder)
service.capture("p1", 500)
try:
    service.capture("p1", 0)
except ValueError as error:
    print("refused:", error)
print(recorder.calls)
```

Output:

```text
refused: amount must be positive
[('stored', 'p1', 500), ('announced', 'p1', 500)]
```

(The example keeps two separate writes so that it stays short. In production, the store and the announcement must not be able to diverge. That is the job of the outbox pattern, `week4_architecture/02_pubsub_messaging.md` §3.)

### D.4 Who owns the abstraction?

**The subtlety most people miss, and the one that scores.** Introducing an interface is not enough. Look at where it lives:

```text
1. Concrete        domain/service.py ──imports──► infrastructure/repository.py

2. Indirected      domain/service.py ──imports──► infrastructure/interfaces.py
                                                        ▲
                                   infrastructure/repository.py

3. Inverted        domain/service.py ──imports──► domain/ports.py
                                                        ▲
                                   infrastructure/repository.py
```

In 2 the domain still imports the infrastructure package, so it cannot be tested, released or understood without it. Only in 3 does the arrow between the packages turn around.

> "The part of DIP that gets skipped is *who owns the abstraction*. It's not enough to introduce an interface: **the interface must belong to the high-level module, not the low-level one.** If `PaymentRepository` lives in the persistence package alongside its SQLAlchemy implementation, the dependency hasn't been inverted, it's just been indirected: the domain still points outward at an infrastructure package. Put the Protocol in the domain, where the domain declares what it needs, and the arrow genuinely flips.
>
> That's exactly why in a hexagonal layout the driven ports live in `src/domain/ports.py` rather than in `infrastructure/`."

Ownership is also about *language*. A protocol in the domain folder with the method `publish(topic_arn: str, attributes: dict)` still describes SNS. If you replaced SNS, the "abstraction" would change. Test: read the method names to somebody from the business. `captured(payment_id, amount)` makes sense to them.

### D.5 DI, DIP and containers

| Term | What it is |
|---|---|
| **Dependency Inversion** (DIP) | A *principle*: which way the source-code dependencies point |
| **Dependency Injection** (DI) | A *technique*: pass dependencies in instead of constructing them inside |
| **DI container** | A *tool* that builds objects and passes them in automatically. FastAPI's `Depends` is a small version of it. |

You can have injection without inversion: `def __init__(self, repository: PostgresRepository)` injects, but the policy still imports a concrete class. In Python you rarely need a container. A function that builds the objects is enough.

### D.6 When it goes too far

Invert dependencies that are **volatile**: they do I/O, give a different answer each time (clock, random numbers), or may be replaced. Don't wrap stable things such as `math`, `json` or `dataclasses`. A protocol with one implementation, no fake, and no plan for either is only an extra file to open.

> 🎯 **Say this:** "I inject what does I/O or is not deterministic: database, broker, HTTP, clock. The protocol lives with the business code and uses its words. Everything else I import directly."

---

## 2. Beyond SOLID — the principles that come up

### Coupling and cohesion — the underlying theory

**All of SOLID is in service of low coupling and high cohesion.** The two words come from work on structured design in the 1970s (Constantine, Stevens, Myers), which also ranked the kinds. Being able to name the ranking is a strong signal.

**Coupling, worst to best:**

| Type | Description | Example |
|---|---|---|
| **Content** | One module reaches into another's internals | `payment._captures.append(...)` from outside |
| **Common** | Shared global state | Two modules read and write a global `CURRENT_MERCHANT` |
| **Control** | One passes a flag telling the other *how* to behave | `process(payment, skip_validation=True)` |
| **Stamp** | Passes a whole structure when only a field is needed | `send_receipt(payment)` that uses only the e-mail address |
| **Data** | Passes only what's needed ✅ | `send_receipt(email, total)` |
| **Message** | Communicates only via messages or events ✅✅ | Publish `PaymentCaptured`; the sender doesn't know who listens |

"Message" is a later addition to the classic list. It has the weakest code coupling, but it is not free: both sides still share the format of the message, and the flow is harder to follow. A plain function call with data is often the better choice inside one service.

The flag deserves a second look, because it is so common. `skip_validation=True` means that the caller knows what happens inside `process`. Two functions, `process` and `process_prevalidated`, say the same thing openly, and neither contains a hidden branch.

**Cohesion, worst to best:**

| Type | The contents are together because... | Example |
|---|---|---|
| **Coincidental** | ...they had no other home | `utils.py` |
| **Logical** | ...they are the same category of thing | `validators.py` for all entities |
| **Temporal** | ...they run at the same time | `startup()` opens the DB, reads config, warms caches |
| **Procedural** | ...they are steps in an order | "check file rights, then open the file" |
| **Communicational** | ...they use the same data | Functions that all read one settlement file |
| **Sequential** | ...the output of one is the input of the next | parse → validate → store |
| **Functional** ✅ | ...all are needed for one well-defined task | `FeePolicy` |

> "The `utils.py` file is the canonical coincidental cohesion: things grouped because they had nowhere else to go. It's a reliable signal that boundaries weren't thought about."

### GRASP (Larman) — worth naming

GRASP stands for General Responsibility Assignment Software Patterns, from Craig Larman's book *Applying UML and Patterns*. It answers one question nine times: **which class should get this responsibility?**

| Pattern | Give the responsibility to... |
|---|---|
| **Information Expert** | the class that has the data. `Payment` knows its captures, so `Payment` checks the limit. It is the antidote to anemic models (classes with data only and all logic in services). |
| **Creator** | the class that contains or closely uses the new object. `Payment` creates its `Capture` objects. |
| **Controller** | one object that receives system operations: the application service, not the HTTP handler. |
| **Low Coupling**, **High Cohesion** | whichever class keeps dependencies few and contents related. Use these to compare two candidates. |
| **Polymorphism** | the varying types themselves, instead of an `if` on the type. |
| **Pure Fabrication** | an invented class that is no business concept, when that keeps the others clean. A repository is one. |
| **Indirection** | an object in the middle, so that two others don't know each other. A message broker, for example. |
| **Protected Variations** | a stable interface around the point where you expect change. This is the general idea behind OCP and DIP. |

### The pragmatic set

| Principle | Statement | The counterweight |
|---|---|---|
| **DRY** (Don't Repeat Yourself) | Every piece of knowledge has one authoritative representation | **DRY is about *knowledge*, not *code text*.** Two identical lines that change for different reasons are not duplication, and deduplicating them creates coupling. |
| **KISS** (Keep It Simple) | Prefer the simplest thing that works | Simple ≠ easy; sometimes the simple solution takes longer to find |
| **YAGNI** (You Aren't Gonna Need It) | Don't build for hypothetical futures | Doesn't excuse ignoring known requirements |
| **Law of Demeter** | Talk only to immediate collaborators; `a.b().c().d()` is a smell | Can produce excessive delegation wrappers |
| **Composition over inheritance** | Prefer has-a to is-a | Inheritance is fine for genuine specialisation |
| **Tell, don't ask** | Send commands to objects; don't query state and decide externally | Queries for display and reports are fine |
| **Principle of least astonishment** | Behave the way a reader expects: `get_payment()` must not create one | Expectations depend on the language and the team |

**Law of Demeter and "tell, don't ask" in one example:**

```python
class Payment:
    def __init__(self, authorized: int) -> None:
        self.authorized = authorized
        self.captures: list[int] = []

    def capture(self, amount: int) -> None:
        if sum(self.captures) + amount > self.authorized:
            raise ValueError("over capture")
        self.captures.append(amount)


payment = Payment(authorized=10_000)

# Ask, then decide outside: every caller must repeat the rule, and one will forget it
if sum(payment.captures) + 6_000 <= payment.authorized:
    payment.captures.append(6_000)

# Tell: the object that has the data decides
try:
    payment.capture(5_000)
except ValueError as error:
    print("refused:", error)
```

Output:

```text
refused: over capture
```

The first version also reaches through `payment` into its list, which is the Demeter smell. The dots are not the problem in themselves: `query.filter(...).order_by(...).limit(10)` has many, but every call returns the same kind of object, so you still talk to one collaborator.

**How a wrong DRY extraction grows.** Two functions happen to contain the same three lines, so someone extracts a helper. Then the callers diverge:

```python
def format_amount(minor: int, for_export: bool = False, hide_currency: bool = False,
                  negative_in_brackets: bool = False) -> str:            # three flags later
    text = f"{abs(minor) / 100:.2f}"
    if minor < 0:
        text = f"({text})" if negative_in_brackets else f"-{text}"
    if for_export or hide_currency:
        return text
    return f"CHF {text}"


print(format_amount(-500), "|", format_amount(-500, for_export=True, negative_in_brackets=True))
```

Output:

```text
CHF -5.00 | (5.00)
```

Three flags allow eight combinations, and two callers use two of them. Every change for the receipt now risks the accounting export. The way back is to copy the helper into each caller, delete the branches that this caller doesn't use, and look at what is really the same afterwards.

> 🎯 **On DRY, this is a high-value thing to say:** "DRY is the principle I see misapplied most. It's stated as 'every piece of *knowledge* must have a single authoritative representation': knowledge, not characters. If two modules have similar-looking code that changes for different business reasons, extracting a shared helper couples two things that should be free to diverge, and the next change adds a boolean flag to the helper, and then another. **Duplication is cheaper than the wrong abstraction**, as Sandi Metz puts it. I'd rather wait for the third occurrence and see the real pattern than guess at the second."

The counterexample matters too: the fee rate of 2.9 % written in three files **is** duplicated knowledge. When Finance changes it, all three must change. Extract that one at the second occurrence.

---

## 3. 🎯 The interview answers

**Q: "Explain SOLID."** — Don't recite. Structure it:

> "They're five principles aimed at the same outcome: code that can absorb change without cascading edits.
>
> **SRP** — one reason to change, meaning one *actor* requesting changes. It's about aligning module boundaries with organisational ones.
> **OCP** — extend by adding, not editing. In Python usually a registry plus a Protocol, or `singledispatch`.
> **LSP** — subtypes must honour the base's behavioural contract: no stronger preconditions, no weaker postconditions, no unannounced exceptions. The tell is `isinstance` checks in client code.
> **ISP** — narrow interfaces. `NotImplementedError` in an implementation means the interface is too fat.
> **DIP** — depend on abstractions, and critically, the abstraction belongs to the *high-level* module. That's what generates hexagonal architecture.
>
> What I'd add is that all five are in service of low coupling and high cohesion, and that every one of them has an over-application failure mode. SRP taken too far gives you shotgun surgery. OCP applied speculatively gives you a plugin system for something with two implementations. Knowing when *not* to apply them is the part that takes experience."

**Q: "Which do you find most useful?"**

> "DIP, by a distance, because it's the one with a measurable payoff. When the domain depends on abstractions it owns, the business rules become testable without infrastructure, and that changes how the team works day to day. The others improve the code; DIP changes what's possible to test."

**Q: "Have you seen SOLID hurt a codebase?"**

> "Yes: over-applied OCP and DRY. A codebase where every conceivable variation point had an abstract factory behind it, so tracing one request meant opening nine files, and none of the flexibility was ever used. And shared helpers extracted on the second occurrence that then accumulated flags as the two callers diverged. The corrective I use is the Rule of Three and asking 'what specifically do I expect to change here?' If I can't name it, I don't abstract for it."

⚠️ This answer claims an experience. Before you use it, replace the nine files with a case that you really saw, because the follow-up is "tell me more about that codebase".

**Q: "Do these principles still matter in Python, which has no interfaces?"**

> "Yes, with lighter tools. A function parameter is often the whole Strategy pattern, a dict is a registry, and a Protocol gives me an interface without touching the implementer. The principles are about who must change when something changes, and that is independent of the language."

**Q: "How would you apply this in a code review?"**

> "I don't cite letters. I name the next change that will hurt: 'when we add the third acquirer, this chain and the one in refunds both have to change'. If I can't describe a realistic change, I don't ask for the abstraction."

---

## 4. Today's exercise

**Goal:** refactor a small, working payment service **one principle at a time**, and keep it working after every step. **You need:** Python 3.12 and git. If you wrote the anemic version from `week5_architecture/02_ddd_tactical.md` §7, you can use that instead, but the solutions below fit this file.

Create a folder, run `git init`, and save this as `payments.py`. Then record the starting point with `git add payments.py` and `git commit -m "Start"`. Every step has a violation in it.

```python
import sqlite3


class PaymentService:
    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:")
        self.db.execute("CREATE TABLE payment (id TEXT PRIMARY KEY, authorized INTEGER, captured INTEGER)")

    def authorize(self, id: str, amount: int) -> None:
        self.db.execute("INSERT INTO payment VALUES (?, ?, 0)", (id, amount))

    def capture(self, id: str, amount: int, acquirer: str) -> int:
        """Capture the amount and return the fee."""
        authorized, captured = self.db.execute(
            "SELECT authorized, captured FROM payment WHERE id = ?", (id,)).fetchone()
        if captured + amount > authorized:
            raise ValueError("over capture")
        if acquirer == "credibanco":
            fee = amount * 29 // 1000
        elif acquirer == "redeban":
            fee = amount * 25 // 1000
        else:
            raise ValueError("unknown acquirer")
        self.db.execute("UPDATE payment SET captured = captured + ? WHERE id = ?", (amount, id))
        return fee

    def receipt(self, id: str) -> str:
        (captured,) = self.db.execute("SELECT captured FROM payment WHERE id = ?", (id,)).fetchone()
        return f"Payment {id}: CHF {captured / 100:.2f}"


class SandboxPaymentService(PaymentService):
    def capture(self, id: str, amount: int, acquirer: str) -> int:
        if amount > 1_000:
            raise RuntimeError("sandbox: small amounts only")
        return super().capture(id, amount, acquirer)


def print_receipts(service: PaymentService, ids: list[str]) -> None:
    for id in ids:
        print(service.receipt(id))


if __name__ == "__main__":
    service = PaymentService()
    service.authorize("p1", 10_000)
    print("fee", service.capture("p1", 6_000, "credibanco"))
    try:
        service.capture("p1", 5_000, "redeban")
    except ValueError as error:
        print("refused:", error)
    print_receipts(service, ["p1"])
```

Output:

```text
fee 174
refused: over capture
Payment p1: CHF 60.00
```

These three lines are your safety net. Run `python payments.py` after each step: they must not change, except that step 2 adds a `visanet` capture to the scenario, and so one more fee line and a higher receipt total. Commit after each step with `git commit -am "SRP: ..."`.

1. **SRP** — identify the actors. Separate fee policy, persistence, and receipt rendering. Put the over-capture rule on a `Payment` class.
2. **OCP** — replace the acquirer `if/elif` chain with a table. Then add a third acquirer, `visanet` with 3.1 %, without editing any function.
3. **LSP** — name the rule that `SandboxPaymentService` breaks. Fix it without inheritance.
4. **ISP** — `print_receipts` receives a service that can take money. Give it the narrowest type that works.
5. **DIP** — define the port Protocols *next to the policy*, inject the store, and run the same scenario without SQLite.

**Write down, for each step, what got easier and what got more indirect.** That honest ledger is what you'd say in an interview.

<details markdown="1">
<summary><strong>Hints and reasoning, step by step</strong></summary>

**Step 1.** Finance owns the fee, the platform team owns the SQL, Marketing owns the receipt text. The over-capture rule is the business itself. Move one thing at a time: first `Payment` with the rule, then the store, then the fee function, then the receipt.

**Step 2.** Only the rate varies, so a dictionary from name to rate is enough. Classes and a decorator would be over-application here. `visanet` is one new entry.

**Step 3.** The base contract is "capture any amount up to the authorization". The sandbox demands more from the caller: a strengthened precondition. It also raises `RuntimeError`, which callers of `capture` don't expect. The sandbox limit is really a second *policy*, so make it a value that is passed in (`max_amount`) and report it with the same exception type as every other refusal. Now every service has a limit, and no caller can be surprised by a subtype.

**Step 4.** `print_receipts` needs one ability: "give me the payment for this ID". A `Protocol` with `get` says exactly that. The function can no longer take money by accident, as far as the type checker is concerned, and its test needs a one-method fake.

**Step 5.** `PaymentStore` is defined beside `PaymentService`, in the policy's language (`get`, `save`). `SqliteStore` and `DictStore` satisfy it. In a real project, the parts between the comment lines become separate files, and `import-linter` (`week5_architecture/03_hexagonal_clean_onion.md` §4.5) checks that `domain/` never imports `infrastructure/`.

</details>

<details markdown="1">
<summary><strong>The final code</strong></summary>

```python
import sqlite3
from dataclasses import dataclass
from typing import Protocol


# ---- domain/payments.py ----
@dataclass
class Payment:
    id: str
    authorized: int
    captured: int = 0

    def capture(self, amount: int) -> None:
        if self.captured + amount > self.authorized:
            raise ValueError("over capture")
        self.captured += amount


class PaymentReader(Protocol):                      # ISP: enough for receipts
    def get(self, id: str) -> Payment: ...


class PaymentStore(PaymentReader, Protocol):        # DIP: owned by the policy
    def save(self, payment: Payment) -> None: ...


FEE_PERMILLE = {"credibanco": 29, "redeban": 25, "visanet": 31}    # OCP: extend here


def fee_for(acquirer: str, amount: int) -> int:                    # SRP: Finance
    if acquirer not in FEE_PERMILLE:
        raise ValueError("unknown acquirer")
    return amount * FEE_PERMILLE[acquirer] // 1000


class PaymentService:
    def __init__(self, store: PaymentStore, max_amount: int | None = None) -> None:
        self._store = store
        self._max_amount = max_amount               # LSP: a visible policy, not a hidden subclass

    def authorize(self, id: str, amount: int) -> None:
        self._store.save(Payment(id, amount))

    def capture(self, id: str, amount: int, acquirer: str) -> int:
        if self._max_amount is not None and amount > self._max_amount:
            raise ValueError("over the configured limit")
        fee = fee_for(acquirer, amount)
        payment = self._store.get(id)
        payment.capture(amount)
        self._store.save(payment)
        return fee


# ---- receipts.py ----
def print_receipts(payments: PaymentReader, ids: list[str]) -> None:       # SRP: Marketing
    for id in ids:
        print(f"Payment {id}: CHF {payments.get(id).captured / 100:.2f}")


# ---- infrastructure/stores.py ----
class SqliteStore:                                  # SRP: platform team
    def __init__(self, db: sqlite3.Connection) -> None:
        self._db = db
        db.execute("CREATE TABLE payment (id TEXT PRIMARY KEY, authorized INTEGER, captured INTEGER)")

    def get(self, id: str) -> Payment:
        return Payment(*self._db.execute("SELECT * FROM payment WHERE id = ?", (id,)).fetchone())

    def save(self, payment: Payment) -> None:
        self._db.execute("INSERT OR REPLACE INTO payment VALUES (?, ?, ?)",
                         (payment.id, payment.authorized, payment.captured))


class DictStore:                                    # the fake for tests
    def __init__(self) -> None:
        self._rows: dict[str, tuple[str, int, int]] = {}

    def get(self, id: str) -> Payment:
        return Payment(*self._rows[id])

    def save(self, payment: Payment) -> None:
        self._rows[payment.id] = (payment.id, payment.authorized, payment.captured)


# ---- main.py: the composition root ----
def scenario(store: PaymentStore) -> None:
    service = PaymentService(store)
    service.authorize("p1", 10_000)
    print("fee", service.capture("p1", 6_000, "credibanco"))
    try:
        service.capture("p1", 5_000, "redeban")
    except ValueError as error:
        print("refused:", error)
    print("fee", service.capture("p1", 1_000, "visanet"))
    print_receipts(store, ["p1"])


scenario(SqliteStore(sqlite3.connect(":memory:")))
print("--- the same without a database")
scenario(DictStore())
```

Output:

```text
fee 174
refused: over capture
fee 31
Payment p1: CHF 70.00
--- the same without a database
fee 174
refused: over capture
fee 31
Payment p1: CHF 70.00
```

The receipt now says 70.00 because the scenario contains the additional `visanet` capture. `INSERT OR REPLACE` is SQLite's short form for "insert, or overwrite the row with this key". Two things are still missing for production: optimistic locking in `save` and a transaction around `get` and `save`, both shown in `week5_architecture/03_hexagonal_clean_onion.md` §3.

</details>

<details markdown="1">
<summary><strong>A model ledger</strong></summary>

| Step | What got easier | What got more indirect |
|---|---|---|
| SRP | Finance's change touches one function; the rule is testable on `Payment` alone | Four places to read instead of one |
| OCP | A new acquirer is one entry | Almost nothing; a table is easier to read than the chain |
| LSP | One service class; the limit is visible where the service is created | One more constructor parameter |
| ISP | The receipt test needs a one-method fake | One more type name |
| DIP | The whole scenario runs without a database | A protocol, a second store, and wiring code |

The file is almost twice as long as before (100 lines instead of 52). For three rules this is close to the limit of what is worth it. The gain grows with the number of rules, acquirers and callers, and that is the honest answer to "was it worth it?".

</details>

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
15. How do you make sure that a test fake respects Liskov?
16. Which dependencies are worth inverting, and which are not?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A module should be responsible to one actor, meaning one group that requests changes. "One thing" has no size: it can justify one method per class or a whole system. "Who asks for the change?" has a checkable answer.

**2.** Divergent change: one class is edited for many different reasons, so it has too many responsibilities. Shotgun surgery: one change needs edits in many classes, so one responsibility was spread out.

**3.** A registry (a dictionary from a key to an object that satisfies a `Protocol`), `functools.singledispatch` for extension by type, and a function passed in as a strategy.

**4.** Write the first case directly, tolerate the second, abstract at the third. It protects against abstracting along the wrong axis, before you know what really varies.

**5.** Preconditions cannot be strengthened. Postconditions cannot be weakened. Invariants must be preserved. A subtype can't allow state changes that the base forbade (the history constraint).

**6.** The broken promise is made by the setters: "changing the width leaves the height alone". Without setters, no such promise exists. An operation like `with_width` returns a new rectangle and keeps every guarantee.

**7.** `isinstance` checks, or an `if` on the concrete type, before calling a method. The caller cannot trust the base type any more.

**8.** The interface is too fat for this implementer (ISP), and the class promises something it doesn't do (LSP). Split the interface by client need.

**9.** With structural typing, the consumer can define a small protocol that existing classes already satisfy, without editing them. With nominal typing, each class must declare the new interface.

**10.** The high-level module. If the interface lives in the infrastructure package, the domain still imports infrastructure, so there is indirection but no inversion. The interface should also use the business's words, not the technology's.

**11.** Injection is a technique: pass dependencies in. Inversion is a principle: source dependencies point toward policy. Injecting a concrete `PostgresRepository` type is injection without inversion.

**12.** For example content (touching `payment._captures` from outside), control (passing a flag that steers the other's logic), data (passing only the needed values). The full order is content, common, control, stamp, data, message.

**13.** It is about knowledge: each business fact has one authoritative place. Merging code that only looks alike couples callers that change for different reasons, and the shared helper collects flags.

**14.** A factory and an interface for every class with one implementation each, so that following one request means opening many files while the flexibility is never used. Or a helper extracted too early that now has several boolean flags. Use a case that you saw yourself.

**15.** With a contract test: one suite that takes the implementation as a parameter and runs against the fake and the real adapter.

**16.** Worth it: things that do I/O, are not deterministic (clock, random), or may be replaced. Not worth it: stable libraries and pure functions such as `math` or `json`.

</details>

**Tomorrow: the design patterns catalog.**
