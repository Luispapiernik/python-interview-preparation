# Deep Dive — Typing & Modern Python (3.10 → 3.15)

> **Why this file exists.** Senior Python interviews increasingly probe typing ("do you use mypy?", "Protocol vs ABC?") and "what's new in Python" as a proxy for whether you keep current. This is the reference for both; it complements `week2_python/` (mechanics) and `week5_architecture/` (where Protocols appear in DDD/hexagonal code).
>
> **How to study it.** §1 to §3 in one sitting, §4 to §6 in another. To try the examples, create an empty folder and run `uv init --bare` and `uv add --dev mypy pydantic`. Then `uv run mypy file.py` checks a file and `uv run python file.py` runs it. The examples use Python 3.12+ syntax unless a version is named. Messages from type checkers, the pydantic output and the outputs in §5.2 are expected output; the exact wording changes a little between versions.

---

## 1. The typing worldview — what to say first

### 1.1 The problem: a bug that does not crash

```python
def refund(payment_id: str, cents: int) -> int:
    return cents * 2


print(refund("p1", 500))
print(refund("p1", "500"))
print(refund.__annotations__)
```

```text
1000
500500
{'payment_id': <class 'str'>, 'cents': <class 'int'>, 'return': <class 'int'>}
```

The second call passes a string, for example a value read from JSON without conversion. The function says `cents: int`, but Python does not check it. `"500" * 2` is valid Python and gives `"500500"`. Nobody gets an error: a customer gets the wrong refund.

Two facts are visible here:

- **The interpreter does not enforce annotations.** An **annotation** (also called a *type hint*) is the part after the colon or the arrow. Python stores it and continues.
- **The annotations are available at runtime**, in `__annotations__`. Tools and libraries can read them.

### 1.2 The static type checker

A **static type checker** is a separate program that reads the source code without running it and compares each use of a value with its declared type. The two established ones are **mypy** and **pyright**. For the file above:

```text
$ uv run mypy refund.py
refund.py:6: error: Argument 2 to "refund" has incompatible type "str"; expected "int"  [arg-type]
Found 1 error in 1 file (checked 1 source file)
```

The line contains the file, the line number, a sentence and, in brackets, the **error code**. The code lets you look up the rule, or silence exactly this rule on one line with `# type: ignore[arg-type]`. The command ends with a non-zero exit status, so a CI pipeline (continuous integration: the automatic checks on every push) fails. That is the point where types are really "enforced".

### 1.3 Gradual typing

Python has **gradual typing**: annotations are optional, and typed and untyped code work together. The rule that makes this possible is the special type **`Any`**. An unannotated parameter has the type `Any`, and a value of type `Any` is accepted everywhere and allows every operation. So you can type one module of a large codebase today and the rest later.

⚠️ This has a consequence that surprises people: **by default, mypy does not check the body of a function that has no annotations at all.** A green mypy run over an untyped codebase means almost nothing. The option `check_untyped_defs` (part of `strict`, §6) changes that. Pyright checks such bodies by default.

### 1.4 When annotations are evaluated

Annotations are expressions, so somebody must evaluate them. The moment changed over the years:

| Version | Behaviour |
|---|---|
| up to 3.13 | evaluated once, when the `def` or `class` statement runs. A name that is defined further down raises `NameError`, so people wrote it as a string: `"Order"` |
| 3.7+ with `from __future__ import annotations` | not evaluated; stored as strings. A tool that needs the real types must evaluate the strings itself |
| **3.14+** (PEP 649 and 749) | **deferred**: Python stores a small function and evaluates the annotations only when somebody asks for `__annotations__` |

(A **PEP**, Python Enhancement Proposal, is the design document for a change to the language.) With 3.14, this works without quotes and without the future import:

```python
class Node:
    def next(self) -> Node | None:      # Node is not finished yet: a NameError before 3.14
        return None
```

This matters because **some libraries read annotations at runtime**. FastAPI looks at the signature of your handler, and pydantic at the class body, and both build validation code from them. They need the real types, so a type that is imported only for the checker (inside `if TYPE_CHECKING:`) makes them fail when they resolve the name.

### 1.5 What a team gets out of it

Bug-catching is the first benefit people name. On a team the larger one is that types make interfaces explicit:

- **Documentation that is checked.** A docstring can be wrong for years. A wrong annotation breaks the build.
- **Refactoring.** Rename a field or add a parameter, run the checker, and you get the list of all places to change.
- **Editor support.** Completion and "go to definition" work because the editor knows the type.
- **Unhandled cases** become visible: `Payment | None` forces the caller to deal with `None`.

Types do not replace tests: `cents * 2` in `refund` is type-correct and could still be the wrong business rule.

### 1.6 The section in one minute

"Python is dynamically typed but **gradually typed** since PEP 484: annotations are ignored at runtime by the interpreter, and enforced statically by tools — mypy, pyright — in CI. On a team, types are less about catching bugs than about **making interfaces explicit and refactorable**: the annotation is documentation that the build checks, and IDE navigation/completion across a large codebase is the real productivity win. I treat a mypy-clean CI gate as a fitness function." (A *fitness function* is an automatic test for a property of the architecture, not of one feature.)

Runtime vs static: annotations are kept and can be read. Since 3.14 they are evaluated only on demand. Pydantic and FastAPI *do* read them at runtime; that's how validation-from-signature works.

---

## 2. Protocol vs ABC — the interview classic

### 2.1 The problem: "anything that can charge"

`checkout` needs an object that can charge a customer: the Stripe client in production, another provider next year, a fake one in tests. You want to say "anything with a method `charge(cents) -> str`". There are two ways to express this, and they answer a different question. **Nominal** typing asks "what is this object *declared* to be?". **Structural** typing asks "what does it *have*?".

### 2.2 ABC: nominal

An **abstract base class** (ABC) is a class with methods marked `@abstractmethod`. It cannot be instantiated, and neither can a subclass that leaves one of them out.

```python
from abc import ABC, abstractmethod


class PaymentGateway(ABC):
    @abstractmethod
    def charge(self, cents: int) -> str: ...

    def charge_all(self, amounts: list[int]) -> list[str]:      # shared behaviour
        return [self.charge(cents) for cents in amounts]


class StripeGateway(PaymentGateway):
    def charge(self, cents: int) -> str:
        return f"stripe:{cents}"


class HalfFinished(PaymentGateway):
    pass


print(StripeGateway().charge_all([100, 250]))
try:
    HalfFinished()
except TypeError as exc:
    print("TypeError:", exc)
```

```text
['stripe:100', 'stripe:250']
TypeError: Can't instantiate abstract class HalfFinished without an implementation for abstract method 'charge'
```

An ABC gives you three things: a check **at runtime** when an object is created, a place for shared code (`charge_all`), and `isinstance(x, PaymentGateway)`. The price is **coupling**: each implementation must import the base class and inherit from it. A class from a library you don't control doesn't. (You can add it afterwards with `PaymentGateway.register(ThatClass)`, which makes `isinstance` true but checks nothing.)

### 2.3 Protocol: structural

```python
from typing import Protocol


class PaymentGateway(Protocol):               # structural: no inheritance needed
    def charge(self, cents: int) -> str: ...


class StripeGateway:                          # never imports PaymentGateway
    def charge(self, cents: int) -> str:
        return f"stripe:{cents}"


class CashBox:
    def charge(self, amount: str) -> None:    # wrong parameter type, wrong return type
        print(amount)


def checkout(gateway: PaymentGateway) -> str:
    return gateway.charge(500)


checkout(StripeGateway())      # accepted: it has the right shape
checkout(CashBox())            # rejected by the type checker
```

```text
error: Argument 1 to "checkout" has incompatible type "CashBox"; expected "PaymentGateway"  [arg-type]
note: Following member(s) of "CashBox" have conflicts:
```

A **Protocol** (PEP 544) describes a shape: names, parameters and return types. A class conforms if it has that shape. This is duck typing ("if it quacks like a duck…") that a static tool can verify. `StripeGateway` doesn't know that the protocol exists.

That is exactly what the **hexagonal architecture** needs. There, the domain defines a *port* (the interface it needs) and an *adapter* implements it for a concrete technology. With a Protocol the adapter does not have to import the domain's interface, and the checker verifies the match at the place where the two are put together (`week5_architecture/03_hexagonal_clean_onion.md` §2).

An adapter may still inherit from the protocol explicitly. Then the checker reports a mistake at the class itself and not only where it is used.

### 2.4 Protocols at runtime

`isinstance` against a Protocol raises `TypeError` unless the protocol is decorated with `@runtime_checkable`. Even then the check is weak:

```python
from typing import Protocol, runtime_checkable


@runtime_checkable
class PaymentGateway(Protocol):
    def charge(self, cents: int) -> str: ...


class StripeGateway:
    def charge(self, cents: int) -> str:
        return f"stripe:{cents}"


class Battery:
    def charge(self) -> None:                  # same name, completely different method
        print("charging")


print(isinstance(StripeGateway(), PaymentGateway))
print(isinstance(Battery(), PaymentGateway))
```

```text
True
True
```

It only looks whether an attribute with that **name** exists, not at its signature. Don't use it to validate plugins or untrusted objects.

### 2.5 Accept abstract, return concrete

The standard library already contains the protocols for collections, in `collections.abc`. Use them for parameters:

```python
from collections.abc import Iterable


def total(cents: Iterable[int]) -> int:          # needs only: "I can loop over it"
    return sum(cents)


def fees(cents: Iterable[int]) -> list[int]:     # promises exactly what it returns
    return [c * 29 // 1000 + 30 for c in cents]


print(total([100, 200]), total({100, 200}), total(c for c in fees([1_000])))
```

```text
300 300 59
```

If `total` asked for `list[int]`, callers with a tuple, a set or a generator would have to copy their data first. If `fees` returned `Iterable[int]`, callers could not use `len` or an index, although they receive a list. So: **ask for the least you need, promise the most you can keep.** The common levels:

| Parameter type | You may | Example arguments |
|---|---|---|
| `Iterable[T]` | loop once | list, set, generator, file |
| `Collection[T]` | also `len` and `in` | list, set, dict keys |
| `Sequence[T]` | also index and slice, but not modify | list, tuple |
| `Mapping[K, V]` | read by key, but not modify | dict, `frozendict` (3.15) |

⚠️ A `str` is an `Iterable[str]` and a `Sequence[str]`. A function with `names: Iterable[str]` accepts `"Anna"` and loops over the letters, and no checker complains.

### 2.6 The section in one minute

- **ABC = nominal** typing: you must inherit; registration is explicit; you get runtime `isinstance`, a runtime error for missing methods, and shared concrete methods.
- **Protocol = structural** typing ("static duck typing", PEP 544): anything with the right shape conforms, with **zero import coupling**, which is exactly the hexagonal-ports argument.
- `@runtime_checkable` allows `isinstance` against Protocols (names only, no signature check).
- **Decision rule to say:** "Protocol when I own the interface and not the implementations (third-party classes can conform retroactively) or want minimal coupling; ABC when I want shared behavior in a base class, explicit registration, or a real inheritance hierarchy." For collections, `collections.abc` is ready to use: accept `Sequence`/`Mapping`/`Iterable`, return `list`/`dict`.

---

## 3. Generics — the modern syntax

### 3.1 The problem: losing the type

This helper returns the first element of a list. What is its return type?

```python
from typing import Any


def first(xs: list[Any]) -> Any:
    return xs[0]


amount = first([500, 900])
amount.upper()                     # wrong, and no checker reports it
```

`Any` is too weak: the information "the list contains `int`" goes in and does not come out. What you want to say is "whatever type the elements have, that type is returned". This needs a variable that stands for a type: a **type variable**. A function or class with type variables is **generic**.

### 3.2 Two spellings

Since Python 3.12 (PEP 695) the type variable is declared in square brackets after the name:

```python
def first[T](xs: list[T]) -> T:
    return xs[0]


class Repository[T]:
    def __init__(self) -> None:
        self._items: dict[int, T] = {}

    def add(self, item_id: int, item: T) -> None:
        self._items[item_id] = item

    def get(self, item_id: int) -> T | None:
        return self._items.get(item_id)


type UserId = int                        # type alias statement

names = Repository[str]()
names.add(1, "Anna")
```

The checker solves for `T` at each call: `first([500, 900])` gives `int`, and `amount.upper()` is now an error. For the class, `Repository[str]` fixes `T` for the whole object: `names.add(2, 42)` is rejected and `names.get(1)` has the type `str | None`.

Before 3.12 the variable had to be created first. This is the form you will find in most existing code:

```python
from typing import Generic, TypeVar

T = TypeVar("T")                         # the string must repeat the variable name


def first(xs: list[T]) -> T:
    return xs[0]


class Repository(Generic[T]):            # Generic[T] makes the class accept [int], [str], ...
    def get(self, item_id: int) -> T | None:
        raise NotImplementedError        # body as above
```

At runtime nothing is checked: `Repository[str]()` accepts integers when you run it.

The statement `type UserId = int` gives a name to a type. It is only another name: a `UserId` and an `int` are interchangeable. If you want the checker to keep two kinds of `int` apart, use `NewType`:

```python
from typing import NewType

MerchantId = NewType("MerchantId", int)
PaymentId = NewType("PaymentId", int)


def capture(payment: PaymentId) -> None: ...


capture(PaymentId(7))      # accepted
capture(MerchantId(7))     # rejected: a MerchantId is not a PaymentId
```

At runtime `PaymentId(7)` is the plain integer 7, so this costs almost nothing. It catches swapped IDs, a common and expensive mistake.

### 3.3 Bounds: "any type that can do this"

Inside a generic function you know nothing about `T`, so `x.cents` is an error. A **bound** promises more:

```python
from typing import Protocol


class HasCents(Protocol):
    @property
    def cents(self) -> int: ...


def largest[T: HasCents](items: list[T]) -> T:       # T must have .cents
    return max(items, key=lambda item: item.cents)
```

`largest(card_payments)` returns a `CardPayment`, not only "something with cents". That is the difference from writing `def largest(items: list[HasCents]) -> HasCents`, which would forget the exact type.

In the old syntax: `T = TypeVar("T", bound=HasCents)`. A **constraint** list, `[T: (str, bytes)]`, means "exactly one of these types". Since 3.13 (PEP 696) a type variable can have a default: `class Response[T = dict[str, object]]`.

### 3.4 Variance, through a bug

`CardPayment` is a subclass of `Payment`. So a `CardPayment` can be used wherever a `Payment` is expected. Is a `list[CardPayment]` also a `list[Payment]`? It sounds right. Run this:

```python
from dataclasses import dataclass


@dataclass
class Payment:
    cents: int


@dataclass
class CardPayment(Payment):
    card_last4: str


@dataclass
class BankTransfer(Payment):
    iban: str


def add_correction(payments: list[Payment]) -> None:
    payments.append(BankTransfer(cents=100, iban="CH93 0076 2011 6238 5295 7"))


cards: list[CardPayment] = [CardPayment(cents=500, card_last4="4242")]
add_correction(cards)                          # the type checker rejects this line
for card in cards:
    print(card.card_last4)
```

```text
4242
Traceback (most recent call last):
  ...
AttributeError: 'BankTransfer' object has no attribute 'card_last4'
```

`add_correction` is correct: a `BankTransfer` may go into a list of payments. The loop is correct: a list of card payments contains only card payments. The mistake is the call. Both names refer to the *same* list, and through the second name something was put in that the first name forbids. The checker stops this:

```text
error: Argument 1 to "add_correction" has incompatible type "list[CardPayment]"; expected "list[Payment]"  [arg-type]
note: "list" is invariant -- see https://mypy.readthedocs.io/en/stable/common_issues.html#variance
note: Consider using "Sequence" instead, which is covariant
```

**Variance** is the answer to the question "if `Card` is a subtype of `Payment`, how are `Box[Card]` and `Box[Payment]` related?"

| Name | Relation | When it is safe | Examples |
|---|---|---|---|
| **Covariant** | `Box[Card]` is usable as `Box[Payment]` | you only take values **out** | `Sequence`, `Iterable`, `tuple`, `frozenset`, return types |
| **Contravariant** | `Box[Payment]` is usable as `Box[Card]` (reversed) | you only put values **in** | parameters of a `Callable` |
| **Invariant** | neither | both in and out | `list`, `dict`, `set`, most mutable containers |

So the fix for a function that only reads is the rule from §2.5: ask for `Sequence[Payment]`. Because `Sequence` has no `append`, nothing wrong can be put in, and the checker accepts a `list[CardPayment]`.

**Contravariance** is easier with a function. A job needs a handler for card payments: `Callable[[CardPayment], None]` (a function that takes a `CardPayment` and returns nothing). Is a function that handles *any* `Payment` acceptable? Yes, it will also cope with cards. Is a function that needs a `VisaPayment` acceptable? No, it would receive a Mastercard one day. For parameters, the *more general* type is the safe one.

With the 3.12 syntax the checker **infers** the variance from how the class uses `T`. In old code you see it declared: `T_co = TypeVar("T_co", covariant=True)`, and `contravariant=True` for `T_contra`.

### 3.5 The everyday toolbox

| Write | Meaning |
|---|---|
| `X \| None` (3.10) | an `X` or `None`. Replaces `Optional[X]`, whose name misled people: it does not mean "optional parameter" |
| `list[int]`, `dict[str, int]` (3.9) | builtin generics; `typing.List` is no longer needed |
| `Callable[[int, str], bool]` | a function taking `int` and `str`, returning `bool` |
| `Literal["asc", "desc"]` | exactly one of these values; a typo becomes a type error |
| `Final` | `MAX_RETRIES: Final = 3` may not be reassigned |
| `Self` (3.11) | "the class of this object", for methods that return `self`; stays correct in subclasses |
| `Annotated[int, Field(gt=0)]` | an `int` with extra data attached. Checkers see `int`; pydantic and FastAPI read the rest |

**`TypedDict`** describes a dictionary with known keys, such as a JSON payload:

```python
from typing import NotRequired, TypedDict


class RefundEvent(TypedDict):
    id: str
    cents: int
    reason: NotRequired[str]                 # 3.11: this key may be missing


event: RefundEvent = {"id": "r1", "cents": 500}
event["cent"]                                # error: TypedDict "RefundEvent" has no key "cent"
```

At runtime it is a normal `dict` (this last line raises `KeyError`), and **nothing is validated**. If `json.loads` returns a string for `cents`, the annotation is wrong and nobody notices. `TypedDict` is for dictionaries whose shape you already trust; for untrusted data use pydantic (§4).

### 3.6 `overload`: the return type depends on the argument

Some functions return different types depending on a parameter. With a union, the caller must deal with a case that cannot happen:

```python
from typing import Literal, overload

STORE: dict[str, int] = {"p1": 500}


@overload
def find_cents(payment_id: str, *, required: Literal[True]) -> int: ...
@overload
def find_cents(payment_id: str, *, required: Literal[False] = False) -> int | None: ...
def find_cents(payment_id: str, *, required: bool = False) -> int | None:
    cents = STORE.get(payment_id)
    if required and cents is None:
        raise KeyError(payment_id)
    return cents


print(find_cents("p1", required=True) + 1)        # accepted: the type is int
print(find_cents("p2"))                           # the type is int | None
```

```text
501
None
```

The `@overload` versions contain only signatures and are for the checker. The last definition, without the decorator, is the one that runs. If you need more than two or three overloads, two functions with different names are usually clearer.

### 3.7 `ParamSpec`: typed decorators

A decorator takes a function and returns another one. Annotated as `Callable[..., Any]`, it erases the signature: after decoration, the checker accepts any arguments. A **`ParamSpec`** is a type variable for a complete parameter list. In 3.12 syntax it is written with two stars:

```python
import functools
import time
from collections.abc import Callable


def timed[**P, R](fn: Callable[P, R]) -> Callable[P, R]:
    @functools.wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        started = time.perf_counter()
        try:
            return fn(*args, **kwargs)
        finally:
            print(f"{fn.__name__} took {(time.perf_counter() - started) * 1000:.0f} ms")
    return wrapper


@timed
def convert(cents: int, *, rate: float) -> int:
    time.sleep(0.02)
    return round(cents * rate)


print(convert(1_000, rate=0.95))
convert("1000", rate=0.95)              # the type checker rejects this line
```

Read the first line as: "`timed` takes a function with parameters `P` and result `R`, and returns a function with the same parameters and the same result." `P.args` and `P.kwargs` are the positional and the keyword part of the list and are always used together. Without the last line, the program prints `convert took 20 ms` (or a little more) and `950`.

If the decorator adds a parameter in front, use `Concatenate`: `Callable[Concatenate[Connection, P], R]` means "a connection first, then the rest". The old spelling is `P = ParamSpec("P")` (3.10). How decorators work is in `week2_python/03_decorators_exceptions.md`.

### 3.8 `Any` vs `object`, and narrowing

Both seem to mean "could be anything". They are opposites:

```python
from typing import Any


def with_any(value: Any) -> int:
    return value.amount + 1            # accepted; may crash at runtime


def with_object(value: object) -> int:
    if isinstance(value, int):
        return value + 1               # accepted: here value is an int
    return value.amount                # error: "object" has no attribute "amount"
```

- **`Any` switches the checker off**, in both directions: everything can be assigned to it, and it can be assigned to everything. It also **spreads**: if `x` is `Any`, then `x.amount`, `x[0]` and `x()` are `Any` too, and each function that receives them loses its checks. One untyped library function can silence a whole module.
- **`object` is the honest top type.** Everything is an `object`, so you may pass anything in, but you can do almost nothing with it until you have checked what it is.

That check is called **narrowing**: the checker follows the control flow and gives a variable a more precise type inside a branch. It understands `isinstance`, `is None`, comparison with a `Literal`, `in`, truthiness and early `return`:

```python
from typing import Literal, assert_never

Status = Literal["paid", "failed", "refunded"]


def label(status: Status, cents: int | None) -> str:
    if cents is None:
        return "no amount"
    amount = f"{cents / 100:.2f}"          # here cents is an int
    if status == "paid":
        return f"paid {amount}"
    elif status == "failed":
        return "failed"
    else:
        assert_never(status)               # error: Literal['refunded'] was forgotten
```

`assert_never` (3.11) accepts only the type `Never`, which has no values. If all cases are handled, nothing is left and the call is accepted. If somebody adds a new status, the checker reports each function that does not handle it. This is called an **exhaustiveness check**, and it is one of the best reasons to use `Literal` or an `Enum` for states. At runtime `assert_never` raises an exception.

For your own check functions there are two return annotations:

```python
from typing import TypeGuard, TypeIs


def is_text(value: object) -> TypeIs[str]:                        # 3.13
    return isinstance(value, str)


def all_text(values: list[object]) -> TypeGuard[list[str]]:       # 3.10
    return all(isinstance(v, str) for v in values)
```

Both return a `bool` at runtime. With `TypeIs` the checker narrows in both branches: after `if is_text(x)`, the `else` branch knows that `x` is not a `str`. It requires that the new type is a subtype of the declared one. `TypeGuard` narrows only the positive branch, and it allows cases such as `list[object]` to `list[str]`, which are not subtypes because `list` is invariant (§3.4). Prefer `TypeIs` where it fits. The checker believes both without looking at the body: a wrong check function is a hidden bug.

**Escape hatches.** `cast(int, value)` tells the checker "trust me"; it does nothing at runtime. `# type: ignore[code]` silences one rule on one line. Use both rarely, locally and with a comment saying why.

### 3.9 The section in one minute

`def first[T](xs: list[T]) -> T` and `class Repository[T]` are the 3.12 syntax (PEP 695); before that, `T = TypeVar("T")` and `Generic[T]`. Know both. A bound (`T: HasCents`) says what `T` must be able to do. `list` is **invariant** because you can put things in; `Sequence` is covariant because you can only read; `Callable` parameters are contravariant. `TypedDict` for trusted dictionary shapes, `Literal` for fixed values, `Self` for fluent methods, `overload` when the result type depends on an argument, `ParamSpec` for decorators that keep the signature, `Annotated` as the hook for FastAPI and pydantic.

**`Any` vs `object`** — the senior probe: `Any` silences the checker in *both* directions and spreads; `object` is the honest top type, and you must narrow before using it. Narrow with `isinstance`, `is None`, `Literal` comparisons, `TypeIs`/`TypeGuard`, and close with `assert_never`.

---

## 4. Dataclasses vs pydantic vs NamedTuple vs attrs

### 4.1 The problem: two different jobs

A request arrives as JSON: text written by somebody else, possibly wrong, possibly hostile. Inside your code, the same payment is an object that you created yourself. In the first case you must **check** the data. In the second you want a small, fast, readable class. Different tools are good at each job.

### 4.2 `dataclass`: a class without boilerplate

`@dataclass` reads the annotated fields of a class and generates `__init__`, `__repr__` (the readable text form) and `__eq__` (comparison by value).

```python
from dataclasses import FrozenInstanceError, dataclass, field, replace


@dataclass(frozen=True, slots=True)
class Money:
    cents: int
    currency: str

    def __post_init__(self) -> None:                   # runs after the generated __init__
        if self.cents < 0:
            raise ValueError("cents must not be negative")
        if len(self.currency) != 3:
            raise ValueError(f"not a currency code: {self.currency!r}")


@dataclass
class Order:
    order_id: str
    total: Money
    tags: list[str] = field(default_factory=list)      # a new list for each order


price = Money(1_990, "CHF")
print(price, price == Money(1_990, "CHF"), {price: "coffee"}[Money(1_990, "CHF")])
print(replace(price, cents=2_100))                     # a changed copy
try:
    price.cents = 0
except FrozenInstanceError as exc:
    print("FrozenInstanceError:", exc)
try:
    Money(-1, "CHF")
except ValueError as exc:
    print("ValueError:", exc)
print(Order(order_id=42, total="free"))                # wrong types, no error at runtime
```

```text
Money(cents=1990, currency='CHF') True coffee
Money(cents=2100, currency='CHF')
FrozenInstanceError: cannot assign to field 'cents'
ValueError: cents must not be negative
Order(order_id=42, total='free', tags=[])
```

What each part does:

- **`frozen=True`** forbids assigning to fields after creation. Together with the generated `__eq__` it also generates `__hash__`, so objects can be dictionary keys or set members, provided that all field values are hashable. This is the natural form of a **value object** in domain-driven design: an object defined only by its values, like an amount of money (`week5_architecture/02_ddd_tactical.md` §1). It is shallow: a frozen dataclass with a list field still has a list that can change.
- **`slots=True`** (3.10) stores the fields in fixed positions and not in a dictionary per object. That saves memory and makes attribute access a little faster. It matters with hundreds of thousands of objects (`week2_python/05_internals_memory.md` §3). A side effect: you can't add attributes that were not declared.
- **`__post_init__`** is the place for **invariants**, rules that must be true for each object, such as "not negative".
- **`field(default_factory=list)`** creates a new list for each object. `tags: list[str] = []` raises `ValueError` when the class is defined, because all objects would share one list.
- **The last line shows the limit.** Types are not checked at runtime. A dataclass is right when the type checker has already guaranteed the types.

### 4.3 pydantic v2: parse and validate

**pydantic** uses the same annotations to check data at runtime. A model inherits from `BaseModel`:

```python
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator


class PaymentIn(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    merchant_id: int
    amount: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
    currency: Literal["CHF", "EUR"]
    reference: str = Field(default="", max_length=35)

    @field_validator("reference")
    @classmethod
    def clean_reference(cls, value: str) -> str:
        return value.strip().upper()


good = PaymentIn.model_validate_json(
    '{"merchant_id": "42", "amount": "19.90", "currency": "CHF", "reference": " inv-7 "}'
)
print(good)
print(good.model_dump(mode="json"))

try:
    PaymentIn.model_validate({"merchant_id": 42, "amount": "-5", "currency": "USD", "note": "hi"})
except ValidationError as exc:
    for error in exc.errors():
        print(error["loc"], error["type"], "-", error["msg"])
```

Expected output (pydantic 2.x):

```text
merchant_id=42 amount=Decimal('19.90') currency='CHF' reference='INV-7'
{'merchant_id': 42, 'amount': '19.90', 'currency': 'CHF', 'reference': 'INV-7'}
('amount',) greater_than - Input should be greater than 0
('currency',) literal_error - Input should be 'CHF' or 'EUR'
('note',) extra_forbidden - Extra inputs are not permitted
```

Step by step:

1. **It parses, not only checks.** `"42"` became the integer 42 and `"19.90"` a `Decimal`. After validation the object really has the declared types. This default is called *lax* mode. With `ConfigDict(strict=True)` the string `"42"` for an `int` is an error. `"abc"` for an `int` is an error in both modes.
2. **`Field(...)` adds rules** that a type can't express: greater than 0, at most 2 decimal places, a maximum length. `Annotated` attaches them to the type.
3. **`extra="forbid"`** rejects unknown keys. The default is to *ignore* them silently, so a client who writes `"curency"` for an optional field would never learn about the mistake.
4. **`@field_validator`** runs your own code for one field, after pydantic's conversion. For rules about several fields (for example "`end` after `start`") use `@model_validator(mode="after")`, a method that receives the finished object.
5. **All errors are reported together**, with the path (`loc`), a stable machine-readable `type` and a message. FastAPI turns this list into the body of a `422` response.
6. **`model_dump()`** converts back to a dictionary. `mode="json"` also converts values that JSON does not know, such as `Decimal`, to strings.

The core of version 2 is written in Rust. The old advice "pydantic is slow" comes from version 1 and is mostly out of date. Validation still costs time per object, so validating 500,000 rows from your own database can show up in a profile. If you read v1 code: `parse_obj` became `model_validate`, `.dict()` became `model_dump()`, `@validator` became `@field_validator`, and `class Config` became `model_config`.

### 4.4 `NamedTuple` and attrs

A **`NamedTuple`** is a tuple whose positions have names. It is immutable, can be unpacked (`day, cents = entry`) and is hashable if its values are. But it is still a tuple: `Point(1, 2) == (1, 2)` is `True`, and two different NamedTuple classes with equal values are equal. Use it for small records, not for domain objects.

**attrs** is the third-party library that inspired dataclasses. It offers more: validators and converters per field, and slots by default. It is a good choice in a codebase that already uses it. For new code, dataclass plus pydantic covers most needs.

| | dataclass | pydantic | NamedTuple | attrs |
|---|---|---|---|---|
| validation | none (types unchecked at runtime) | **parses & validates** at runtime | none | optional, per field |
| cost | zero-dependency, cheap | dependency + validation time | cheap; tuple semantics, immutable, unpackable | small dependency, cheap |
| use | internal domain objects, DTOs | **boundaries**: API payloads, config, anything untrusted | tiny records, dict keys | like dataclass, with more options |

(A **DTO**, data transfer object, only carries data between two layers and has no behaviour.)

### 4.5 The boundary rule

Validate where data enters, then convert to your own type:

```text
 untrusted                    | boundary                        | trusted core
 JSON request, message, env ->| PaymentIn.model_validate(...)   |
                              |   error -> 422, stop            |
                              |   ok    -> Payment(money=...)  ->| frozen dataclasses,
                              |                                 | checked by mypy only
```

Why not use pydantic models everywhere? The API model changes for the clients (field names, versions, optional fields), and the domain object changes for the business. If they are the same class, each change of the API reaches into the core. The core also keeps no dependency on a library. For a small CRUD service (create, read, update, delete, with no further logic) the separation may not be worth it, and saying that shows judgement.

### 4.6 The section in one minute

**The boundary rule (say this):** "pydantic at the edges where data is untrusted — requests, messages, config; plain dataclasses (often `frozen=True, slots=True`) inside, where types are already guaranteed. Validating twice is waste; validating never is a bug." `frozen=True` gives immutability (value objects — Week 5) and hashability; `slots=True` (3.10) the memory/speed win from `week2_python/05_internals_memory.md`. `__post_init__` for invariants. pydantic v2 has a Rust core, so the old "pydantic is slow" caveat is mostly stale.

---

## 5. What's new in Python — the "are you current?" answer

Nobody expects a complete list. Know one or two features per version, what problem they solve, and the direction of the whole.

### 5.1 The list

- **3.10:** structural pattern matching (§5.3), `X | Y` unions, better error messages, `ParamSpec` (§3.7), `zip(strict=True)`.
- **3.11:** **10–60% faster** than 3.10, about 25 % on average in the official benchmark suite; `ExceptionGroup` + `except*`, `asyncio.TaskGroup`, `tomllib` (reads TOML files such as `pyproject.toml`), `Self`, tracebacks that mark the exact expression that failed.
- **3.12:** PEP 695 generics syntax (§3.2), f-strings without the old restrictions (PEP 701: `f"{", ".join(names)}"` may reuse the same quotes), one GIL per subinterpreter at the C level (PEP 684), `itertools.batched`, `@override`.
- **3.13:** **experimental free-threaded build** (PEP 703 — the GIL-optional story from Week 2), experimental JIT (PEP 744), a much better interactive prompt (colors, multiline editing), `TypeIs`, `@warnings.deprecated`.
- **3.14:** free-threading officially supported (PEP 779); deferred annotations by default (PEP 649/749, §1.4); **subinterpreters in the stdlib** (PEP 734, module `concurrent.interpreters`); t-strings (PEP 750); on Linux the default start method for new processes is now `forkserver`. *(3.14.5 reverted 3.14.0's incremental garbage collector after production memory-pressure reports.)*
- **3.15 (released 9 October 2026):** **explicit lazy imports** (`lazy import json` — PEP 810); built-in **`frozendict`** (PEP 814) and **`sentinel`** (PEP 661); **UTF-8 as the default encoding** (PEP 686 — `open()` no longer depends on the locale); unpacking in comprehensions (`[*xs for xs in lists]` — PEP 798); a **`profiling` package** with **Tachyon**, a built-in sampling profiler (`python -m profiling.sampling`, PEP 799; see `week2_python/08_profiling_performance.md` §2); typing: `TypedDict` extra items (PEP 728), `TypeForm` (PEP 747); free-threading is still a separate, opt-in build, now with a stable ABI for extensions; the experimental JIT substantially upgraded.

### 5.2 The ideas behind the names

**Specialising interpreter (3.11).** `a + b` must first find out what `a` and `b` are. When the interpreter sees that a certain `+` in your code always gets two integers, it replaces that instruction with a version for integers, guarded by a cheap check. If the types change, it goes back to the general one. No change in your code is needed.

**JIT (3.13, experimental).** A just-in-time compiler goes one step further and turns frequently executed code into machine instructions while the program runs. CPython uses the *copy-and-patch* technique: it copies prepared pieces of machine code and fills in addresses and constants, which makes compiling very cheap. It is off by default.

**Free-threaded build and subinterpreters.** Two answers to "Python uses only one core per process". The free-threaded build removes the GIL, so threads run Python code in parallel. It is a separate executable (`python3.14t`), and C extensions must support it. **Subinterpreters** keep a GIL but give each interpreter inside the process its own one; they are isolated and exchange data through queues. Both are explained in `week2_python/01_gil_threading_multiprocessing.md` §3. A **stable ABI** (application binary interface) means that an extension compiled once works with several Python versions; 3.15 extends this to free-threaded builds, so fewer compiled packages per release are needed.

**Exception groups (3.11).** When several concurrent tasks fail, there is more than one exception. An `ExceptionGroup` carries all of them, and `except*` handles the matching part:

```python
try:
    raise ExceptionGroup("batch failed", [ValueError("bad amount"), TimeoutError("bank")])
except* ValueError as group:
    print("reject:", group.exceptions)
except* TimeoutError as group:
    print("retry:", group.exceptions)
```

```text
reject: (ValueError('bad amount'),)
retry: (TimeoutError('bank'),)
```

Unlike with `except`, *several* `except*` blocks can run. `asyncio.TaskGroup` raises such groups (`week2_python/02_asyncio.md` §2).

**t-strings (3.14).** An f-string becomes text immediately, so a library cannot tell your fixed text from the inserted values. That is how SQL injection happens. A **template string** `t"…"` gives an object that keeps the two apart:

```python
from string.templatelib import Interpolation, Template


def to_sql(query: Template) -> tuple[str, list[object]]:
    text: list[str] = []
    params: list[object] = []
    for part in query:
        if isinstance(part, Interpolation):       # an inserted {value}
            text.append("%s")
            params.append(part.value)
        else:                                     # fixed text
            text.append(part)
    return "".join(text), params


user_input = "x' OR '1'='1"
print(to_sql(t"SELECT * FROM payments WHERE reference = {user_input}"))
```

```text
('SELECT * FROM payments WHERE reference = %s', ["x' OR '1'='1"])
```

The input is passed to the database as a parameter and never becomes part of the SQL text.

**Lazy imports (3.15).** `import pandas` at the top of a command-line tool costs time on every start, even for `--help`. `lazy import pandas` binds a small placeholder, and the module is loaded at first use:

```python
lazy import json                      # not loaded yet
lazy from pathlib import Path

data = json.loads('{"a": 1}')         # json is loaded here
```

Two consequences: an import error appears at first use and not at startup, and the syntax is allowed only at module level, outside `try` blocks. It is explicit; normal imports work as before.

**`sentinel` and `frozendict` (3.15).** A **sentinel** is a unique value that means "nothing was passed", for functions in which `None` is a valid argument. Before, people wrote `MISSING = object()`, which prints as `<object object at 0x…>` and can't be used in an annotation:

```python
MISSING = sentinel("MISSING")


def update_note(payment_id: str, note: str | None | MISSING = MISSING) -> str:
    if note is MISSING:
        return "leave the note unchanged"
    return "delete the note" if note is None else f"set it to {note!r}"
```

This is the distinction that an HTTP `PATCH` needs between "field absent" and "field is null". `frozendict` is an immutable dictionary, hashable if its keys and values are, so it can be a dictionary key, a cached argument or a safe default value.

**Closed `TypedDict` (3.15).** `class Movie(TypedDict, closed=True)` says that no other keys exist, and `extra_items=str` says that other keys have string values. An ordinary `TypedDict` may always contain unknown extra keys. **`TypeForm[T]`** is the type of "a type expression used as a value", for functions like `cast(int | None, value)` that take a type as an argument; `type[T]` covers only classes, not unions.

### 5.3 match/case in 30 seconds (it will come up)

```python
from dataclasses import dataclass


@dataclass
class Payment:
    amount: int
    currency: str


def handle(event: object) -> str:
    match event:
        case {"type": "payment", "amount": int(amount)} if amount > 0:   # mapping pattern + guard
            return f"charge {amount}"
        case {"type": "payment"}:
            return "invalid amount"
        case {"type": "refund", "id": str(payment_id), **rest}:
            return f"refund {payment_id}, extra keys: {sorted(rest)}"
        case Payment(amount=a, currency="CHF" | "EUR"):                  # class pattern
            return f"object with {a}"
        case [first, *others]:                                          # sequence pattern
            return f"batch: first={first}, {len(others)} more"
        case _:
            return "unknown event"


print(handle({"type": "payment", "amount": 500, "id": "p1"}))
print(handle({"type": "payment", "amount": "500"}))
print(handle({"type": "refund", "id": "p1", "reason": "damaged"}))
print(handle(Payment(700, "CHF")))
print(handle(["a", "b", "c"]))
print(handle({"type": "chargeback"}))
```

```text
charge 500
invalid amount
refund p1, extra keys: ['reason']
object with 700
batch: first=a, 2 more
unknown event
```

The cases are tried from top to bottom, and the first match wins. The first pattern asks four things at once: is it a mapping, is `type` equal to `"payment"`, does `amount` exist and is it an `int`, and is the guard after `if` true? On a match, `amount` is bound as a variable. The second event has a string amount, so it falls through to the next case. Mapping patterns ignore extra keys (`"id"` in the first event).

Patterns *destructure and bind*; it's shape-matching, not a `switch` that compares one value with constants. There is no fall-through from one case to the next, and without a `case _` an unknown value silently does nothing, so write the default. It is a great fit for message/event dispatch (your Pub/Sub consumers).

⚠️ **The trap: a bare name is a variable, not a constant.**

```python
PAID = "paid"


def is_paid(status: str) -> bool:
    match status:
        case PAID:                    # ❌ matches everything and binds it to PAID
            return True
    return False


print(is_paid("refunded"))
```

```text
True
```

Use a literal (`case "paid"`) or a dotted name (`case Status.PAID`), which is compared by value.

### 5.4 The one-breath version

"The through-line of 3.11→3.15 is performance and parallelism: the specializing interpreter, then the JIT, then free-threading and subinterpreters, and now lazy imports for startup time — Python is systematically attacking the GIL and speed criticisms while typing keeps maturing into the default for serious codebases."

---

## 6. Tooling one-liners (the "how do you run a codebase" garnish)

### 6.1 The tools and the commands

| Tool | What it does | Command |
|---|---|---|
| **uv** | installs Python versions and packages, manages the virtual environment (the project's private set of packages) and the lock file | `uv sync`, `uv run …` |
| **ruff** | linter (finds suspicious code) and formatter; replaced flake8, isort and black in most new projects | `uv run ruff check --fix`, `uv run ruff format` |
| **mypy** or **pyright** | static type checking | `uv run mypy src` |
| **pre-commit** | runs the fast checks before each `git commit` | `uv run pre-commit install` |

The **lock file** `uv.lock` records the exact version and the hash of each package, including indirect ones. Everybody installs the same files, and a package that was replaced on the server with a manipulated one is rejected because its hash differs. That is the supply-chain argument from Week 7. More on the toolchain is in `tooling/13_toolchain.md`.

**Which type checker?** mypy is the original one and has plugins for libraries such as Django and SQLAlchemy. Pyright, by Microsoft, is faster, follows the typing specification closely, and is the engine behind Pylance in VS Code. Two newer checkers written in Rust, **ty** (by the makers of uv and ruff) and **Pyrefly** (by Meta), are much faster on large codebases. They disagree in details, so a team picks one for CI and treats the others as editor help.

### 6.2 A configuration that works for old and new code

```toml
[tool.mypy]
python_version = "3.14"
strict = true

[[tool.mypy.overrides]]
module = ["billing.legacy.*"]
disallow_untyped_defs = false
disallow_untyped_calls = false
check_untyped_defs = true

[[tool.mypy.overrides]]
module = ["some_untyped_library.*"]
ignore_missing_imports = true
```

This goes into `pyproject.toml`. `strict = true` switches on a group of options, above all: each function must be annotated, generic types need their arguments (`list[int]`, not `list`), and returning `Any` from a typed function is reported. The first override relaxes the annotation rules for one old package but still checks the bodies of its functions. The second accepts a library without type information; its values are then `Any`.

### 6.3 Introducing types into a large untyped codebase

1. **Make CI green on day one.** Set `strict = true` globally and relax it with an override for each legacy package, as in §6.2. New modules are then strict from their first line, and the old code passes. A check that starts with 4,000 errors will be switched off.
2. **Type the boundaries first**: public functions of each module, and the data shapes that travel between modules (dataclasses, `TypedDict`, pydantic models). Inference covers most local variables. One typed function improves all its callers.
3. **Tighten one package at a time.** Remove its override when it is clean. The list of overrides is the visible to-do list, and it may only get shorter.
4. **Touch it, type it.** Annotate files that you change anyway. Code that nobody has touched for years has the lowest value.
5. **Watch the escape hatches.** Turn on `warn_unused_ignores` (part of `strict`), which reports `# type: ignore` comments that are no longer needed.

### 6.4 The section in one minute

**ruff** for lint and format, **mypy** or **pyright** in CI (`strict = true` globally, relaxed for legacy packages via per-module overrides), **uv** (resolver/installer/environment manager; lock file with hashes = supply-chain story from Week 7), **pre-commit** to run all of it. One sentence of judgment: "on legacy code I type the *boundaries* first — public functions and data shapes — and let inference cover the middles; 100% annotation coverage is not the goal, refactorable interfaces are."

---

## 7. Self-check

1. What does "gradually typed" mean, and what do types buy a *team* beyond bug-catching?
2. Protocol vs ABC: nominal vs structural, the coupling argument, and your decision rule.
3. Why accept `Sequence[int]` but return `list[int]`?
4. `Any` vs `object` — which is the honest one and why does `Any` spread?
5. Write a generic function and a generic class in PEP 695 syntax; what did it replace?
6. Where do you use pydantic vs dataclasses, and what's the boundary rule?
7. What do `frozen=True` and `slots=True` each give a dataclass, and which Week 2/Week 5 concepts do they connect to?
8. Name the headline feature of each of 3.10 through 3.15, and the through-line sentence.
9. How is `match/case` different from a switch statement? Give a dispatch example.
10. How do you introduce typing into a large untyped legacy codebase without stopping delivery?
11. Why does a type checker reject a `list[CardPayment]` where a `list[Payment]` is expected, and what do you change?
12. What does `ParamSpec` solve?
13. What is the difference between a `TypedDict`, a dataclass and a pydantic model when wrong data arrives?
14. How do you make the checker tell you that a new status is not handled everywhere?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Annotations are optional, and typed and untyped code work together; unannotated values are `Any`. For a team, types are checked documentation, make refactoring safe (the checker lists all places to change), give editor support, and force callers to handle cases such as `None`.

**2.** ABC is nominal: a class must inherit, you get a runtime error for missing methods, `isinstance` and shared code. Protocol is structural: any class with the right methods conforms, without importing the interface, so adapters stay decoupled from the domain. Protocol for interfaces with implementations you don't own or want to keep independent; ABC for shared behaviour or a real hierarchy.

**3.** For a parameter, ask for the least you need: with `Sequence[int]` the caller may pass a list, a tuple or another sequence, and because `Sequence` is read-only and covariant, a list of a subtype is accepted too. For a return value, promise what you really give: with `list[int]` the caller may use all list operations.

**4.** `object`. Everything is an `object`, but you can't use a value before narrowing it. `Any` turns checking off in both directions. It spreads because each attribute, index or call on an `Any` is again `Any`, and it can be passed to any function.

**5.** `def first[T](xs: list[T]) -> T: return xs[0]` and `class Repository[T]: def get(self, id: int) -> T | None: ...`. It replaced `T = TypeVar("T")` together with `class Repository(Generic[T])`.

**6.** pydantic at the boundary, where data is untrusted: requests, messages, configuration. Plain dataclasses inside, where the types are already guaranteed. Validate exactly once, at the edge, then convert to the domain type.

**7.** `frozen=True` forbids assignment after creation and, with the generated `__eq__`, makes the object hashable if its fields are: the value object of Week 5. `slots=True` replaces the per-object `__dict__` with fixed slots, which saves memory and speeds up attribute access: the `__slots__` topic of Week 2.

**8.** 3.10 `match/case`; 3.11 speed, `except*` and `TaskGroup`; 3.12 generics syntax; 3.13 experimental free-threading and JIT; 3.14 supported free-threading, deferred annotations, subinterpreters, t-strings; 3.15 lazy imports, `frozendict`, UTF-8 by default, a sampling profiler. Through-line: performance and parallelism, while typing matures.

**9.** A switch compares one value with constants. `match` tests the shape of a value, takes it apart and binds the parts to names, optionally with a guard. `case {"type": "payment", "amount": int(a)} if a > 0:` checks a message, extracts the amount and dispatches in one line. A bare name in a pattern captures and does not compare.

**10.** Start with a permissive check that passes in CI, strict for new modules. Type public functions and shared data shapes first. Remove per-module overrides one package at a time, and annotate files when you change them. No big-bang project, and no target of 100 % coverage.

**11.** `list` is invariant, because a function with a `list[Payment]` may append a `BankTransfer`, and the caller's list of cards would then contain something else. If the function only reads, change its parameter to `Sequence[Payment]` or `Iterable[Payment]`, which are covariant.

**12.** It captures a complete parameter list, so a decorator can say "I return a function with the same parameters as the one I received". Without it, `Callable[..., Any]` erases the signature and the checker accepts any call of the decorated function.

**13.** `TypedDict` is a plain dictionary at runtime: nothing is checked. A dataclass stores whatever it gets, unless you check in `__post_init__`. A pydantic model converts the data if possible and raises `ValidationError` with a list of all problems if not.

**14.** Declare the status as a `Literal` or an `Enum`, handle each value, and call `assert_never(status)` in the final `else` or `case _`. If a value is unhandled, its type is not `Never` and the checker reports an error at that line.

</details>

**Q: "Do you use type hints? How strictly?"**
→ "Yes — mypy in CI, strict on new modules, gradual on legacy with per-module overrides. The value for me is interface clarity and refactoring safety more than caught bugs: annotations are documentation that the build checks, and on a big codebase, IDE-verified refactors pay for the annotation cost many times over. At the boundaries I go further — pydantic models validate at runtime where data is untrusted — and inside the core I keep plain frozen dataclasses, so validation happens exactly once, at the edge. I use Protocols for ports, so an adapter doesn't have to import or inherit from the interface it implements — typing and hexagonal architecture reinforce each other."
