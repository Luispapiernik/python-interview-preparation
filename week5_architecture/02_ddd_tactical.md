# Day 30 — DDD Tactical Design

> The building blocks. **The most-asked DDD question is "what is an aggregate?"** — and the answer that scores is about *consistency boundaries*, not about object graphs. Everything today is built around a payment domain, because that's the one you can defend under follow-up.

Yesterday you split Acme Pay, an invented card-terminal company, into bounded contexts (`week5_architecture/01_ddd_strategic.md` §3 and §7). Today you write the code inside the most important one. The code is one small program that grows through the chapter. Each block names its file, and §7 tells you how to run everything together. Start with §1 and type the files as you go, or read first and build in §7.

The rules come from Nadia, the domain expert you interviewed yesterday:

- A payment is **authorized** (the bank reserves an amount), then **captured** (the shop claims all or part of it), then **settled** (the money moves).
- Captures together never exceed the authorized amount.
- A payment can be **voided** only while nothing is captured.
- If the final amount is lower than the authorization, the rest of the reservation is released.
- A payment can be **refunded** only after settlement, in one or several parts, never for more than was captured.

---

## 1. Entity vs Value Object — the foundational distinction

### 1.1 The problem: which "sameness" do you mean?

A merchant changes its name from "Cafe Aare" to "Cafe Aare GmbH". Is it still the same merchant? Yes: same contract, same terminals, same open payouts. Now a price changes from CHF 42.50 to CHF 45.00. Is it still the same amount? No, it is another amount.

Both are "objects with attributes" in Python, and they need opposite treatment. The merchant has an **identity** that survives changes. The amount *is* its value.

| | **Entity** | **Value Object** |
|---|---|---|
| **Identity** | Has one; two entities with identical attributes are still different | **None** — defined entirely by its attributes |
| **Equality** | By ID | **By value** |
| **Mutability** | Can change (identity persists through change) | **Immutable — always** |
| **Lifecycle** | Tracked over time | Created, used, discarded |
| **Example** | `Payment`, `Merchant`, `Terminal` | `Money`, `CardToken`, `Address`, `DateRange` |

**The test:** *"If two of these have identical attributes, are they the same thing?"* Two amounts of CHF 50 are the same CHF 50: value object. Two payments of CHF 50 are different payments: entity.

The answer depends on the context. For a shop, a banknote of CHF 50 is a value. For the central bank, which tracks serial numbers, it is an entity.

### 1.2 An entity in Python

```python
class Merchant:
    def __init__(self, merchant_id: str, name: str) -> None:
        self.merchant_id = merchant_id
        self.name = name

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Merchant) and other.merchant_id == self.merchant_id

    def __hash__(self) -> int:
        return hash(self.merchant_id)


before = Merchant("mer_7", "Cafe Aare")
after = Merchant("mer_7", "Cafe Aare GmbH")        # renamed, same merchant
twin = Merchant("mer_9", "Cafe Aare")              # same name, other merchant
print(before == after, before == twin)
```

```text
True False
```

By default, Python compares objects by memory address, so the same merchant loaded twice from the database would be "different". `__eq__` changes that to a comparison by ID. `__hash__` must use the same field, because sets and dictionaries find an object by its hash first. Do **not** use a plain `@dataclass` for an entity: its generated `__eq__` compares all fields, so a renamed merchant would no longer equal itself.

### 1.3 Why value objects must be immutable

```python
from dataclasses import dataclass


@dataclass
class MutableMoney:
    amount_minor: int


standard_fee = MutableMoney(180)
invoice_a = {"fee": standard_fee}
invoice_b = {"fee": standard_fee}
invoice_a["fee"].amount_minor = 0       # a discount, meant for invoice A only
print(invoice_b["fee"])
```

```text
MutableMoney(amount_minor=0)
```

Invoice B lost its fee, and no line of code mentions invoice B. Python variables hold references, so both invoices pointed at the same object (this is called *aliasing*; `foundations/07_python_execution_model.md` explains names and objects). With an immutable value the change is impossible: a "different amount" is always a new object, and sharing is safe.

### 1.4 `Money`, complete

Prices in this program are integers in **minor units**, the smallest unit of the currency: CHF 42.50 is `4250`. A float cannot represent most decimal fractions exactly (`0.1 + 0.2` gives `0.30000000000000004`), and rounding errors in money are bugs that accountants find.

```python
# money.py
from dataclasses import dataclass
from enum import StrEnum


class DomainError(Exception):
    """A business rule refused the operation."""


class CurrencyMismatch(DomainError):
    pass


class Currency(StrEnum):
    CHF = "CHF"
    EUR = "EUR"


@dataclass(frozen=True, slots=True)
class Money:
    amount_minor: int          # integer minor units: CHF 42.50 -> 4250
    currency: Currency

    def __post_init__(self) -> None:
        if type(self.amount_minor) is not int:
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

    def __str__(self) -> str:
        sign = "-" if self.amount_minor < 0 else ""
        whole, cents = divmod(abs(self.amount_minor), 100)
        return f"{self.currency} {sign}{whole}.{cents:02d}"
```

What each part does:

- `StrEnum` is an enumeration whose members are also strings, so `Currency.CHF` prints as `CHF` and stores easily. The type accepts only the listed currencies.
- `@dataclass` generates `__init__`, `__repr__` and an `__eq__` that compares all fields, which is right for a value object. `frozen=True` refuses assignment after creation and, together with `__eq__`, makes the object hashable. `slots=True` fixes the set of attributes, so a typo like `price.amout = 1` cannot create a new one.
- `__post_init__` runs after the generated `__init__`. It is the only door into the class, so an invalid `Money` cannot come into existence. The check uses `type(...) is not int` because `isinstance(True, int)` is true in Python, and `Money(True, …)` is a mistake.
- `__add__`, `__sub__` and `__gt__` define `+`, `-` and `>`. Each one checks the currency first and returns a new object.
- `__str__` assumes two decimal places, which is right for CHF and EUR. The Japanese yen has none, so a program with more currencies stores the number of decimals per currency.

```python
# money_demo.py
from money import Currency, CurrencyMismatch, Money

price = Money(4250, Currency.CHF)
print(price + Money(150, Currency.CHF))
print(price == Money(4250, Currency.CHF), len({price, Money(4250, Currency.CHF)}))
try:
    price + Money(4250, Currency.EUR)
except CurrencyMismatch as error:
    print("refused:", error)
try:
    Money(42.5, Currency.CHF)
except TypeError as error:
    print("refused:", error)
```

```text
CHF 44.00
True 1
refused: cannot combine CHF and EUR
refused: Money takes integer minor units, never float
```

The second line shows equality by value: two separately created amounts are equal, and a set keeps only one.

(A `Decimal` amount quantized to the currency's precision is the other sound representation; what's never acceptable is a float. This program uses integer minor units, as in the Week 0 practice project P0.1. The refactoring project in `week5_architecture/07_refactoring_project.md` uses `Decimal`. Pick one per system.)

### 1.5 Typed IDs: the cheapest value object

`capture(payment_id: str, merchant_id: str)` accepts its arguments in the wrong order without a complaint. Small wrapper types prevent that:

```python
# ids.py
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class PaymentId:
    value: str

    def __post_init__(self) -> None:
        if not self.value.startswith("pay_"):
            raise ValueError(f"not a payment ID: {self.value!r}")


@dataclass(frozen=True, slots=True)
class MerchantId:
    value: str

    def __post_init__(self) -> None:
        if not self.value.startswith("mer_"):
            raise ValueError(f"not a merchant ID: {self.value!r}")
```

Now a type checker such as mypy reports swapped arguments before the program runs, and a malformed ID fails where it enters the system instead of three functions later.

Other value objects worth modelling in payments:

- `CardToken` with the last four digits. Never keep the full card number in the model: storing it brings your system into the scope of the card industry's security standard, PCI DSS.
- `AuthorizationCode`, the short code the issuer returns with an approval.
- `IdempotencyKey`, an ID the client sends with a request so that a retry is recognised as the same request and not executed twice.
- `DateRange`, which guarantees that the start is not after the end.

### 1.6 The section in one minute

An entity has an identity that survives change; compare it by ID. A value object is its attributes; compare it by value, and make it immutable, because shared mutable values corrupt every holder. A value object validates once, at construction, and from then on every function that receives it can rely on it.

> 🎯 **Why this matters, and it's a great thing to say:** "Using a `Money` value object instead of a bare `Decimal` or, worse, a float, eliminates an entire class of bug by construction. You cannot silently add CHF to EUR, because the operation refuses it. You cannot end up with a fractional rappen. And the currency can't drift away from the amount it belongs to, which is what happens the moment you pass them around as two separate arguments.
>
> This connects to something I care about generally — **making illegal states unrepresentable.** The alternative is validating everywhere and hoping you didn't miss a path."

**That "illegal states unrepresentable" phrase is from the functional design material in your own `general.md`** — you already believe this. Say it, and be precise about *when* the error appears. `Money(-5, …)` in a refund is refused at **run time** by a check. A swapped `PaymentId` and `MerchantId` is refused **before running** by the type checker. Python gives you both, but type hints alone are not enforced at run time.

---

## 2. Aggregates — the concept they will ask about

### 2.1 The problem: a rule that lives nowhere

```python
from dataclasses import dataclass


@dataclass
class PaymentRow:
    authorized: int
    captured: int = 0


def capture(payment: PaymentRow, amount: int) -> None:          # written in March
    if payment.captured + amount > payment.authorized:
        raise ValueError("over-capture")
    payment.captured += amount


def add_tip(payment: PaymentRow, tip: int) -> None:             # written in October
    payment.captured += tip


dinner = PaymentRow(authorized=10_000)
capture(dinner, 10_000)
add_tip(dinner, 1_500)
print(dinner)
```

```text
PaymentRow(authorized=10000, captured=11500)
```

The customer approved CHF 100 and is charged CHF 115. `capture()` contains the rule. Seven months later another developer wrote `add_tip()` and did not know the rule existed. Nothing in `PaymentRow` says so, because its fields are open to everybody.

A rule that must always hold is called an **invariant**. "Captured never exceeds authorized" is one. As long as every caller has to remember the invariant, it holds only until somebody forgets.

### 2.2 The definition

> **An Aggregate is a cluster of entities and value objects treated as a single unit for data changes, with one entity designated the Aggregate Root. All external access goes through the root. The aggregate is the boundary of transactional consistency.**

Three properties, and you should state all three:

1. **The root is the only entry point.** Nothing outside holds a changeable reference to an internal object. Outside code calls `payment.capture(...)`; it never appends to the list of captures.
2. **The aggregate enforces its invariants.** Every method leaves the object in a legal state, or raises an exception and changes nothing.
3. **One aggregate = one transaction.** A *transaction* is a group of database changes that all happen or none do. Changes inside one aggregate are saved together and are immediately consistent. Changes *across* aggregates become consistent a little later, usually through domain events (§3).

In our program, `Payment` is the root. Its captures and refunds are internal, because the rules about totals need them.

```text
      outside code
           |  capture(), void(), refund()   only these doors
           v
+---------------------- Payment (root) ----------------------+
| id, merchant_id, authorized: Money, status                 |
|   captures: [Movement, Movement]     refunds: [Movement]   |
+------------------------------------------------------------+
           |  merchant_id only, not a Merchant object
           v
       Merchant (another aggregate)
```

### 2.3 The states and the allowed moves

Before coding, draw the lifecycle and confirm it with the expert:

```text
              capture (part)
                 +----+
                 |    v
authorize --> AUTHORIZED --capture (rest) or release_remainder--> CAPTURED
                 |                                                   |
                 | void (nothing captured)                           | confirm_settlement
                 v                                                   v
               VOIDED                                             SETTLED --+
                                                                   |  ^     | refund (part)
                                                    refund (rest)  |  +-----+
                                                                   v
                                                                REFUNDED
```

This is a **state machine**: a fixed set of states and a list of legal moves. Everything not drawn is illegal.

`release_remainder` exists because of hotels. The hotel authorizes CHF 500 at check-in, and the final bill is CHF 420. It captures 420 and releases the other 80, so that the guest can use that money again.

### 2.4 The aggregate, complete

The file imports the event classes from `events.py`, which §3.2 shows. For now, read them as small immutable records.

```python
# payment.py
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from events import (
    DomainEvent, PaymentAuthorized, PaymentCaptured, PaymentRefunded,
    PaymentSettled, PaymentVoided, RemainderReleased,
)
from ids import MerchantId, PaymentId
from money import DomainError, Money


class IllegalTransition(DomainError):
    pass


class OverCapture(DomainError):
    pass


class OverRefund(DomainError):
    pass


class PaymentStatus(StrEnum):
    AUTHORIZED = "authorized"
    CAPTURED = "captured"
    VOIDED = "voided"
    SETTLED = "settled"
    REFUNDED = "refunded"


@dataclass(frozen=True, slots=True)
class Movement:
    """One capture or one refund."""
    amount: Money
    at: datetime


class Payment:
    """Aggregate root. The rules enforced here, and nowhere else:

    1. captured total <= authorized amount
    2. refunded total <= captured total
    3. void only while authorized and nothing is captured
    4. refund only after settlement
    5. every amount is positive and in the currency of the authorization
    """

    def __init__(
        self, id: PaymentId, merchant_id: MerchantId, authorized: Money,
        status: PaymentStatus = PaymentStatus.AUTHORIZED,
        captures: Iterable[Movement] = (), refunds: Iterable[Movement] = (),
        version: int = 0,
    ) -> None:
        self._require_positive(authorized)
        self._id = id
        self._merchant_id = merchant_id
        self._authorized = authorized
        self._status = status
        self._captures = list(captures)
        self._refunds = list(refunds)
        self._events: list[DomainEvent] = []
        self.version = version            # used by the repository, see §4

    @classmethod
    def authorize(
        cls, id: PaymentId, merchant_id: MerchantId, amount: Money, at: datetime
    ) -> "Payment":
        payment = cls(id, merchant_id, amount)
        payment._events.append(
            PaymentAuthorized(payment_id=id, occurred_at=at, amount=amount))
        return payment

    # ---- behaviour, named in the ubiquitous language ----

    def capture(self, amount: Money, at: datetime) -> None:
        self._require_status(PaymentStatus.AUTHORIZED, "capture")
        self._require_positive(amount)
        if self.captured_total + amount > self._authorized:
            raise OverCapture(
                f"capturing {amount} on top of {self.captured_total} "
                f"exceeds the authorized {self._authorized}")
        self._captures.append(Movement(amount, at))
        if self.captured_total == self._authorized:
            self._status = PaymentStatus.CAPTURED
        self._events.append(
            PaymentCaptured(payment_id=self._id, occurred_at=at, amount=amount))

    def release_remainder(self, at: datetime) -> None:
        """The final bill was lower than the authorization."""
        self._require_status(PaymentStatus.AUTHORIZED, "release the remainder of")
        if not self._captures:
            raise IllegalTransition("nothing is captured yet: void the payment instead")
        self._status = PaymentStatus.CAPTURED
        self._events.append(RemainderReleased(
            payment_id=self._id, occurred_at=at,
            amount=self._authorized - self.captured_total))

    def void(self, reason: str, at: datetime) -> None:
        self._require_status(PaymentStatus.AUTHORIZED, "void")
        if self._captures:
            raise IllegalTransition("cannot void a partially captured payment")
        self._status = PaymentStatus.VOIDED
        self._events.append(
            PaymentVoided(payment_id=self._id, occurred_at=at, reason=reason))

    def confirm_settlement(self, at: datetime) -> None:
        self._require_status(PaymentStatus.CAPTURED, "settle")
        self._status = PaymentStatus.SETTLED
        self._events.append(PaymentSettled(
            payment_id=self._id, occurred_at=at, amount=self.captured_total))

    def refund(self, amount: Money, at: datetime) -> None:
        self._require_status(PaymentStatus.SETTLED, "refund")
        self._require_positive(amount)
        if self.refunded_total + amount > self.captured_total:
            raise OverRefund(
                f"refunding {amount} on top of {self.refunded_total} "
                f"exceeds the captured {self.captured_total}")
        self._refunds.append(Movement(amount, at))
        if self.refunded_total == self.captured_total:
            self._status = PaymentStatus.REFUNDED
        self._events.append(
            PaymentRefunded(payment_id=self._id, occurred_at=at, amount=amount))

    # ---- state, readable but not writable from outside ----

    @property
    def id(self) -> PaymentId:
        return self._id

    @property
    def merchant_id(self) -> MerchantId:
        return self._merchant_id

    @property
    def authorized(self) -> Money:
        return self._authorized

    @property
    def status(self) -> PaymentStatus:
        return self._status

    @property
    def captures(self) -> tuple[Movement, ...]:
        return tuple(self._captures)

    @property
    def refunds(self) -> tuple[Movement, ...]:
        return tuple(self._refunds)

    @property
    def captured_total(self) -> Money:
        return self._sum(self._captures)

    @property
    def refunded_total(self) -> Money:
        return self._sum(self._refunds)

    def pull_events(self) -> list[DomainEvent]:
        events, self._events = self._events, []
        return events

    # ---- helpers ----

    def _sum(self, movements: list[Movement]) -> Money:
        return sum((m.amount for m in movements), Money(0, self._authorized.currency))

    def _require_status(self, expected: PaymentStatus, action: str) -> None:
        if self._status is not expected:
            raise IllegalTransition(f"cannot {action} a payment that is {self._status}")

    @staticmethod
    def _require_positive(amount: Money) -> None:
        if not amount.is_positive:
            raise DomainError(f"amount must be positive, got {amount}")
```

Points to notice:

- **The check comes before the change.** `capture()` first tests status, sign and total, and only then appends. If it raises, nothing was modified.
- **Fields start with an underscore.** Python does not block `payment._status = …`. The underscore is a convention, and it makes violations easy to see in review and to find with `grep`.
- **`captures` returns a tuple, not the list.** With the list, `payment.captures.append(...)` would bypass every rule. `Movement` is frozen, so its content is safe as well.
- **There is no setter for the status.** The status changes only as a result of a business operation.
- **`authorize()` creates a new payment** and records an event. The plain constructor is used for loading a stored payment, where nothing new happened, so it records nothing.
- **The totals are computed, not stored**, so they cannot disagree with the list of captures.

### 2.5 The hotel example, executed

```python
# payment_demo.py
from datetime import UTC, datetime

from ids import MerchantId, PaymentId
from money import Currency, DomainError, Money
from payment import Payment


def chf(minor: int) -> Money:
    return Money(minor, Currency.CHF)


now = datetime(2026, 12, 22, 12, 0, tzinfo=UTC)
hotel = Payment.authorize(PaymentId("pay_1"), MerchantId("mer_7"), chf(50_000), now)

hotel.capture(chf(42_000), now)
for attempt in (lambda: hotel.capture(chf(10_000), now),
                lambda: hotel.void("guest left", now),
                lambda: hotel.refund(chf(1_000), now)):
    try:
        attempt()
    except DomainError as error:
        print(f"{type(error).__name__}: {error}")

hotel.release_remainder(now)
hotel.confirm_settlement(now)
hotel.refund(chf(2_000), now)
print(hotel.status, "captured", hotel.captured_total, "refunded", hotel.refunded_total)
print([type(event).__name__ for event in hotel.pull_events()])
```

```text
OverCapture: capturing CHF 100.00 on top of CHF 420.00 exceeds the authorized CHF 500.00
IllegalTransition: cannot void a partially captured payment
IllegalTransition: cannot refund a payment that is authorized
settled captured CHF 420.00 refunded CHF 20.00
['PaymentAuthorized', 'PaymentCaptured', 'RemainderReleased', 'PaymentSettled', 'PaymentRefunded']
```

The three illegal attempts were refused with a reason, and left no trace: the event list contains only what really happened. The mistake from §2.1 now has no place to live. A developer who writes a tip feature must call `capture()`, and `capture()` knows the rule.

### 2.6 How big should an aggregate be?

"One aggregate, one transaction" creates a temptation: put everything into one aggregate, so that everything is always consistent. Look at the cost first.

Suppose `Merchant` contains all its payments. Two cashiers of the same supermarket chain capture two *different* payments. Both transactions change the same aggregate, so the second must wait for the first (or fail and retry). Now the arithmetic. If one capture holds the merchant's row lock for 10 ms, that merchant can do at most 1000 / 10 = **100 captures per second**, no matter how many servers you add. If the chain produces 150 per second at noon, the queue grows by 50 every second. With `Payment` as the aggregate, two different payments never wait for each other.

An aggregate boundary is therefore also a **contention boundary**: the things inside it are changed one at a time.

The size follows from the *rules*, not from the nouns. Take each rule and ask the expert: **"If this is wrong for one minute, what happens, and who repairs it?"**

| Rule | If it is wrong for a minute | Decision |
|---|---|---|
| Captures ≤ authorized amount | We charge money nobody approved | Inside `Payment`, immediately consistent |
| Refunds ≤ captured amount | We send out money we never received | Inside `Payment`: refunds and captures belong together |
| Payment belongs to an existing merchant | The next check or the payout finds it | Separate aggregate, referenced by ID |
| Daily total per merchant for the dashboard | A number on a screen is late | Not a rule. A read model (§6), updated by events |
| Merchant's daily volume below a soft limit | Risk team looks at it the next morning | Check after the fact, through an event |
| Merchant's daily volume below a **hard** limit, by contract | We break a contract | A small aggregate of its own, `DailyAllowance` (see below) |
| Payment ID is unique | Two payments share an ID | A set-wide rule: a unique constraint in the database |

The last two rows need an explanation.

**A hard limit across many payments.** Do not put all payments into `Merchant`. Make a small aggregate `DailyAllowance(merchant, day)` that contains two numbers: the limit and the amount reserved so far. `reserve(amount)` refuses when the limit would be passed. The process first reserves in one transaction, then authorizes the payment in another, and gives the reservation back if the authorization fails. The payments of one merchant still queue for this row, but only for a tiny update. That queue is the true price of a hard limit, and the business should know it.

**Uniqueness.** No single payment can know about all the others. Loading all of them to check is slow and still allows a race between two requests. The database can do it safely with a primary key or a `UNIQUE` constraint, and you translate its error into a domain error.

### 2.7 The four design rules

These rules were made popular by Vaughn Vernon's articles on aggregate design (2011).

**1. Protect true invariants inside the boundary.** Ask: *"which rule must hold at every commit?"* Over-capture is one. "Merchant's daily volume under a soft limit" is not.

**2. Design small aggregates.** The most common mistake is a giant `Merchant` containing every payment, every terminal and every settlement. You load megabytes to change one field, and every concurrent write to *anything* under that merchant contends for the same lock. Start with the root and its values, and add a child only when an invariant needs it.

**3. Reference other aggregates by identity, not by object reference.**

```python
self._merchant_id = merchant_id     # ✅ MerchantId — a value object
# self._merchant  = merchant        # ❌ a Merchant object drags in another aggregate
```

With an object reference, somebody will write `payment.merchant.rename(...)`, and one transaction changes two aggregates without anybody deciding that. An ORM (object-relational mapper, a library that loads objects from tables) may also load the whole merchant with each payment.

**4. One aggregate per transaction; across aggregates, be eventually consistent.** Capturing the payment is one transaction. Booking it in the ledger is another one, started by the event `PaymentCaptured`.

Rule 4 has reasonable exceptions. Creating a batch of new, independent aggregates in one transaction is fine, because nobody else can be waiting for them. In a small system with one database you may also decide to change two aggregates together. Do it as a written decision and know the costs: more locks, possible deadlocks, and a split into two services becomes harder. If the *same* two aggregates always change together, the boundary is probably wrong.

### 2.8 The aggregate does not stop two servers

One gap remains. The rule is checked in memory. Two requests can load the same payment at the same moment, both see "0 captured", both capture 60 of 100, and both save. Each object was correct, and the database is wrong. This is a *lost update* (`week1_databases/01_acid_and_isolation.md` §3).

So an aggregate also needs protection when it is saved: a version number that is checked on write, or a row lock taken on read. §4.3 implements the version number and shows the race.

### 2.9 The section in one minute

An aggregate is a cluster of objects with one root, which enforces the rules that must hold at every commit. One transaction changes one aggregate. Its size is decided by true invariants and limited by contention. Other aggregates are referenced by ID and follow later through events. Saving needs a version check or a lock.

> 🎯 **The answer that scores 4/4:**
>
> "An aggregate is a consistency boundary. It's a cluster of objects with one root that's the only entry point, and its job is to enforce the invariants that must hold at every commit.
>
> The rule that makes it useful is **one aggregate per transaction.** Everything inside is immediately consistent and atomic; anything crossing the boundary is eventually consistent, coordinated by domain events. That's not an implementation detail — it's the design decision that determines your locking behaviour, your contention profile, and later, where you can split a service.
>
> Concretely, in a payment domain: `Payment` is an aggregate whose invariant is that captures never exceed the authorization, and that state transitions are legal — you can void before capture but not after. That rule has to hold atomically, so `capture()` and the invariant check live inside one transaction. But 'the merchant's daily settlement total' is *outside* that boundary, and I'd deliberately make that eventually consistent, because forcing it into the same transaction means every payment for a merchant contends on the merchant row. That's how you build a system that works fine in staging and serialises under real load.
>
> The two mistakes I watch for are aggregates that are too large — a `Merchant` that owns every payment, so you load a megabyte to change a flag — and holding object references across aggregate boundaries instead of referencing by ID, which quietly erases the boundary."

**That answer connects DDD to Week 1's isolation levels and Week 3's scaling.** Making that link explicitly is what senior sounds like. Drill D5.3 in `practice/U05_architecture_depth.md` lets you measure the contention.

---

## 3. Domain Events

### 3.1 The problem: capture() grows a tail

When a payment is captured, finance must book it, the merchant gets a webhook, and the dashboard changes. The direct solution puts three calls at the end of `capture()`. Now the payment code knows finance, webhooks and dashboards. A slow webhook makes the capture slow, and each new consumer changes the core.

A **domain event** turns this around. The payment only states what happened, and others react.

**Something meaningful that happened in the domain. Past tense. Immutable. Named in the ubiquitous language.**

### 3.2 Events in code

```python
# events.py
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID, uuid4

from ids import PaymentId
from money import Money


@dataclass(frozen=True, slots=True, kw_only=True)
class DomainEvent:
    payment_id: PaymentId
    occurred_at: datetime
    event_id: UUID = field(default_factory=uuid4)


@dataclass(frozen=True, slots=True, kw_only=True)
class PaymentAuthorized(DomainEvent):
    amount: Money


@dataclass(frozen=True, slots=True, kw_only=True)
class PaymentCaptured(DomainEvent):
    amount: Money


@dataclass(frozen=True, slots=True, kw_only=True)
class PaymentVoided(DomainEvent):
    reason: str


@dataclass(frozen=True, slots=True, kw_only=True)
class RemainderReleased(DomainEvent):
    amount: Money


@dataclass(frozen=True, slots=True, kw_only=True)
class PaymentSettled(DomainEvent):
    amount: Money


@dataclass(frozen=True, slots=True, kw_only=True)
class PaymentRefunded(DomainEvent):
    amount: Money
```

`kw_only=True` forces callers to name each argument. It also solves a technical problem: with inheritance, a base-class field with a default (`event_id`) may not be followed by child fields without one, unless the fields are keyword-only. `uuid4` creates a random unique ID. Consumers use it to recognise an event that arrives twice.

**Naming:** `PaymentCaptured`, not `CapturePaymentEvent` or `PaymentCaptureHandler`. Past tense, no suffix noise.

An event is a fact: it already happened and cannot be rejected. A **command**, such as `CapturePayment`, is a request in the imperative form, and it can be refused. A command has one receiver. An event has zero or many.

### 3.3 Why the aggregate records and does not publish

The aggregate only appends events to a list. Why not send them to the message broker (the server that distributes messages) right there?

1. **Dependency.** The domain would import a broker library, and every rule test would need a broker or a mock.
2. **False announcements.** The capture might be published, and then the database commit fails. Finance books money that was never captured.

Publishing *after* the commit has the opposite hole: the process can crash between the commit and the publish. Then the payment is captured and nobody is told. Writing to two systems without a common transaction is called the **dual-write problem**.

The solution is the **outbox pattern**. The event is written into a table, `outbox`, in the *same database transaction* as the payment. A separate process, the *relay*, reads the table and publishes.

```text
capture request
   |
   v
+------------- one database transaction -------------+
| UPDATE payments ...        INSERT INTO outbox ...  |
+----------------------------------------------------+
                                   |
             later, separate:      v
                        relay reads outbox --> broker --> finance, webhooks
                        relay marks the row as published
```

If the transaction fails, both disappear. If the relay crashes after publishing and before marking the row, it publishes the event again. So consumers can receive duplicates and must ignore an `event_id` they already processed. `week4_architecture/02_pubsub_messaging.md` §3 covers the relay and the consumer side.

### 3.4 The application service connects the pieces

```python
# service.py
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

from ids import MerchantId, PaymentId
from money import Money
from payment import Payment
from ports import ConcurrentUpdate, UnitOfWork


@dataclass(frozen=True, slots=True)
class AuthorizePayment:
    payment_id: PaymentId
    merchant_id: MerchantId
    amount: Money


@dataclass(frozen=True, slots=True)
class CapturePayment:
    payment_id: PaymentId
    amount: Money


class PaymentService:
    def __init__(
        self, new_unit_of_work: Callable[[], UnitOfWork], now: Callable[[], datetime]
    ) -> None:
        self._new_unit_of_work = new_unit_of_work
        self._now = now

    def authorize(self, cmd: AuthorizePayment) -> None:
        with self._new_unit_of_work() as uow:
            payment = Payment.authorize(
                cmd.payment_id, cmd.merchant_id, cmd.amount, self._now())
            uow.payments.add(payment)
            self._store_events(uow, payment)
            uow.commit()

    def capture(self, cmd: CapturePayment, attempts: int = 3) -> None:
        for attempt in range(1, attempts + 1):
            try:
                with self._new_unit_of_work() as uow:            # one transaction
                    payment = uow.payments.get(cmd.payment_id)   # load
                    payment.capture(cmd.amount, self._now())     # decide (domain)
                    uow.payments.save(payment)                   # store
                    self._store_events(uow, payment)             # announce, same commit
                    uow.commit()
                return
            except ConcurrentUpdate:
                if attempt == attempts:
                    raise

    @staticmethod
    def _store_events(uow: UnitOfWork, payment: Payment) -> None:
        for event in payment.pull_events():
            uow.outbox.add(event)
```

A **unit of work** (`uow`) represents one business transaction: it opens the connection, gives access to the repository and the outbox, and either commits everything or nothing. `new_unit_of_work` and `now` are passed in from outside, so a test can use a fake store and a fixed clock. §4 shows both.

`capture()` contains no business rule. It loads, lets the domain decide, stores, and hands the events to the outbox. The loop handles the race from §2.8: if somebody else saved the payment first, load the new state and let the rule decide again.

That retry is safe because the first attempt was never committed. A *client* that repeats a request after a timeout is a different case: its first capture may have succeeded. For that, the command carries an `IdempotencyKey`, and the service stores the key in the same transaction and skips a key it has already seen (`tooling/08_fastapi_api_design.md` shows the full pattern).

### 3.5 Domain events and integration events

If finance consumed `PaymentCaptured` directly, your class would become a public promise. Renaming a field would break another team. So keep two kinds:

| | Domain event | Integration event |
|---|---|---|
| Audience | the same bounded context | other contexts, merchants |
| Content | your types: `Money`, `PaymentId` | primitives: strings, integers |
| Change | any time, with the model | carefully: only additions, or a new version |
| Example | `PaymentCaptured` | `payment.captured.v1` |

A small function translates at the boundary:

```python
# integration.py
import json

from events import PaymentCaptured


def captured_message(event: PaymentCaptured) -> str:
    """Translate the internal event into the public contract payment.captured.v1."""
    return json.dumps({
        "type": "payment.captured.v1",
        "id": str(event.event_id),
        "occurred_at": event.occurred_at.isoformat(),
        "payment_id": event.payment_id.value,
        "amount_minor": event.amount.amount_minor,
        "currency": event.amount.currency.value,
    })
```

Adding an optional field to the message is safe if consumers ignore unknown fields. Removing or renaming one, or changing its meaning, requires `payment.captured.v2`, published next to `v1` until all consumers have moved. This stable format is the *Published Language* from yesterday (`week5_architecture/01_ddd_strategic.md` §5).

### 3.6 The section in one minute

A domain event is an immutable, past-tense fact. The aggregate records it; the application service stores it in the outbox in the same transaction; a relay publishes it at least once; consumers remove duplicates. Internal events may change freely. Integration events are contracts.

> 🎯 **Why the aggregate records rather than publishes:** "If the aggregate published directly to a broker, the domain would depend on infrastructure — and worse, you'd publish an event for a transaction that might still roll back. So the aggregate collects events, the application service drains them, and they're written to an outbox in the same transaction as the state change. That's the **Outbox pattern**, and it's the answer to the dual-write problem: the state change and the announcement can't diverge, because they're one local ACID transaction."

> 🎯 **On the two kinds:** "I keep them separate deliberately. If I publish my domain event directly, my internal model becomes a public API and I can't refactor it without breaking consumers. So the domain event is internal and free to change, and a translation step produces a stable integration event at the boundary. That's the Published Language pattern from strategic DDD."

---

## 4. Repositories

### 4.1 The problem: SQL in the middle of the rules

Without a boundary, `capture()` starts with a `SELECT`, contains the rule, and ends with an `UPDATE`. To test the rule you need a database, and to change a column you edit payment rules.

A **repository** is **a collection-like interface for aggregates. It hides persistence entirely: the domain doesn't know a database exists.** The code that uses it can pretend that all payments live in one big in-memory collection.

```python
# ports.py
from types import TracebackType
from typing import Protocol, Self

from events import DomainEvent
from ids import PaymentId
from money import DomainError
from payment import Payment


class PaymentNotFound(DomainError):
    pass


class ConcurrentUpdate(Exception):
    """Somebody else saved this payment after we loaded it. Load it again and retry."""


class PaymentRepository(Protocol):
    def add(self, payment: Payment) -> None: ...
    def get(self, id: PaymentId) -> Payment: ...
    def save(self, payment: Payment) -> None: ...


class Outbox(Protocol):
    def add(self, event: DomainEvent) -> None: ...


class UnitOfWork(Protocol):
    @property
    def payments(self) -> PaymentRepository: ...
    @property
    def outbox(self) -> Outbox: ...

    def __enter__(self) -> Self: ...
    def __exit__(
        self, exc_type: type[BaseException] | None,
        exc: BaseException | None, tb: TracebackType | None,
    ) -> None: ...
    def commit(self) -> None: ...
```

A `Protocol` describes the methods an object must have. A class satisfies it by having those methods; it does not need to inherit from it. `Self` means "the same type as this object". An interface like this, defined by the inside and implemented outside, is called a **port**. Its implementation is an **adapter**. The next chapter, `week5_architecture/03_hexagonal_clean_onion.md`, is about this idea.

### 4.2 The rules

- **One repository per aggregate root.** Not one per table, not one per entity. There is no `CaptureRepository`, because a capture is inside the `Payment` aggregate. If one existed, somebody could insert a capture without passing the over-capture check.
- **It returns fully-formed domain objects**, never database rows. It loads the payment *with* its captures and refunds, because the rules need them.
- **The interface is defined by the domain; the implementation lives in infrastructure.** This is dependency inversion: the database code depends on the domain, and not the other way round. It makes the domain testable.
- **It's a collection abstraction, not a query API.** If you find yourself adding `find_by_status_and_date_range_ordered_by_amount`, you want a read model (§6). Even `find_by_merchant` is suspicious: for a large merchant it loads a million aggregates in order to show 20 lines.

### 4.3 A real implementation, and the race it prevents

The store in §7.2 uses SQLite, a small database that ships with Python, so you can run it without installing anything. The central method is `save()`:

```python
    def save(self, payment: Payment) -> None:
        updated = self._db.execute(
            "UPDATE payments SET status = ?, version = version + 1"
            " WHERE id = ? AND version = ?",
            (payment.status.value, payment.id.value, payment.version)).rowcount
        if updated == 0:
            raise ConcurrentUpdate(payment.id.value)
        payment.version += 1
        self._store_movements(payment)
```

Each row has a `version` number, and the aggregate remembers the version it was loaded with. The `UPDATE` changes the row only if the version is still the same. `rowcount` is the number of changed rows; `0` means that somebody else saved in between. This is **optimistic locking**: nobody waits, and conflicts are detected at the end. The alternative is a **pessimistic lock**, `SELECT … FOR UPDATE` in PostgreSQL, which makes the second transaction wait at the read (`week1_databases/01_acid_and_isolation.md` §5). Choose optimistic when conflicts are rare, and pessimistic when they are frequent.

This program lets two units of work collide. It uses files shown in §7.2:

```python
# race_demo.py
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from ids import MerchantId, PaymentId
from money import Currency, DomainError, Money
from ports import ConcurrentUpdate
from service import AuthorizePayment, CapturePayment, PaymentService
from sqlite_store import SCHEMA, SqliteUnitOfWork

PATH = "race_demo.db"
Path(PATH).unlink(missing_ok=True)
with sqlite3.connect(PATH) as db:
    db.executescript(SCHEMA)


def now() -> datetime:
    return datetime(2026, 12, 22, 12, 0, tzinfo=UTC)


pay_1 = PaymentId("pay_1")
service = PaymentService(lambda: SqliteUnitOfWork(PATH), now)
service.authorize(AuthorizePayment(pay_1, MerchantId("mer_7"), Money(10_000, Currency.CHF)))

with SqliteUnitOfWork(PATH) as a, SqliteUnitOfWork(PATH) as b:
    seen_by_a, seen_by_b = a.payments.get(pay_1), b.payments.get(pay_1)
    seen_by_a.capture(Money(6_000, Currency.CHF), now())
    seen_by_b.capture(Money(6_000, Currency.CHF), now())       # b sees 0 captured
    a.payments.save(seen_by_a)
    for event in seen_by_a.pull_events():
        a.outbox.add(event)
    a.commit()
    try:
        b.payments.save(seen_by_b)
    except ConcurrentUpdate:
        print("b lost the race")

try:
    service.capture(CapturePayment(pay_1, Money(6_000, Currency.CHF)))    # b tries again
except DomainError as error:
    print("after reloading:", error)

service.capture(CapturePayment(pay_1, Money(4_000, Currency.CHF)))
with sqlite3.connect(PATH) as db:
    print(db.execute("SELECT status, version FROM payments").fetchall())
    print(db.execute("SELECT count(*) FROM outbox").fetchone()[0], "events waiting in the outbox")
```

```text
b lost the race
after reloading: capturing CHF 60.00 on top of CHF 60.00 exceeds the authorized CHF 100.00
[('captured', 2)]
2 events waiting in the outbox
```

Step by step:

1. `a` and `b` both load version 0 with nothing captured. Both `capture(6000)` calls are legal for the object they see.
2. `a` saves: version 0 matches, the row becomes version 1, and the commit makes it visible.
3. `b` saves: it looks for version 0 and finds none. The repository raises `ConcurrentUpdate`, and nothing from `b` is stored.
4. The service then runs `b`'s command again from the start. The fresh payment shows CHF 60 captured, and now the *aggregate* refuses.
5. The remaining CHF 40 is captured. Status and version are correct, and there is one event per successful capture.

The version check does not know the business rule. It only guarantees that the rule was checked against current data. You need both. (PostgreSQL gives the same result at its default isolation level, Read Committed: the second `UPDATE` waits for the first to finish and then finds no row with the old version.)

### 4.4 The testing payoff

This is the concrete answer to "why bother". The in-memory adapter behaves like the database in the ways that matter: uncommitted changes are invisible, and versions are checked.

```python
# memory.py
from copy import deepcopy
from types import TracebackType
from typing import Self

from events import DomainEvent
from ids import PaymentId
from payment import Payment
from ports import ConcurrentUpdate, PaymentNotFound


class InMemoryStore:
    """Plays the role of the database: committed data only."""

    def __init__(self) -> None:
        self.payments: dict[PaymentId, Payment] = {}
        self.outbox: list[DomainEvent] = []


class InMemoryPayments:
    def __init__(self, store: InMemoryStore) -> None:
        self._store = store
        self.changed: dict[PaymentId, Payment] = {}

    def add(self, payment: Payment) -> None:
        self.changed[payment.id] = payment

    def get(self, id: PaymentId) -> Payment:
        if id not in self._store.payments:
            raise PaymentNotFound(id.value)
        return deepcopy(self._store.payments[id])

    def save(self, payment: Payment) -> None:
        if self._store.payments[payment.id].version != payment.version:
            raise ConcurrentUpdate(payment.id.value)
        payment.version += 1
        self.changed[payment.id] = payment


class InMemoryOutbox:
    def __init__(self) -> None:
        self.added: list[DomainEvent] = []

    def add(self, event: DomainEvent) -> None:
        self.added.append(event)


class InMemoryUnitOfWork:
    def __init__(self, store: InMemoryStore) -> None:
        self._store = store
        self.payments = InMemoryPayments(store)
        self.outbox = InMemoryOutbox()

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self, exc_type: type[BaseException] | None,
        exc: BaseException | None, tb: TracebackType | None,
    ) -> None:
        pass            # nothing was written to the store, so nothing to undo

    def commit(self) -> None:
        self._store.payments.update(self.payments.changed)
        self._store.outbox.extend(self.outbox.added)
```

`deepcopy` is important. A fake that hands out the stored object itself would show changes that were never saved, and a test for a forgotten `save()` would pass by accident. One simplification: this outbox keeps every domain event as an object, while the SQLite one in §7.2 stores only the translated public events.

Now the business rule is tested through the application service with no database, no mocks and no containers:

```python
# test_service.py
from datetime import UTC, datetime

import pytest

from ids import MerchantId, PaymentId
from memory import InMemoryStore, InMemoryUnitOfWork
from money import Currency, Money
from payment import OverCapture
from service import AuthorizePayment, CapturePayment, PaymentService

PAY_1 = PaymentId("pay_1")


def chf(minor: int) -> Money:
    return Money(minor, Currency.CHF)


def service_with_payment(store: InMemoryStore) -> PaymentService:
    service = PaymentService(
        lambda: InMemoryUnitOfWork(store),
        lambda: datetime(2026, 12, 22, 12, 0, tzinfo=UTC))
    service.authorize(AuthorizePayment(PAY_1, MerchantId("mer_7"), chf(10_000)))
    return service


def test_cannot_capture_more_than_authorized() -> None:
    store = InMemoryStore()
    service = service_with_payment(store)
    with pytest.raises(OverCapture):
        service.capture(CapturePayment(PAY_1, chf(15_000)))
    assert store.payments[PAY_1].captures == ()
    assert len(store.outbox) == 1            # only PaymentAuthorized


def test_capture_is_stored_together_with_its_event() -> None:
    store = InMemoryStore()
    service_with_payment(store).capture(CapturePayment(PAY_1, chf(4_000)))
    assert store.payments[PAY_1].captured_total == chf(4_000)
    assert [type(e).__name__ for e in store.outbox] == ["PaymentAuthorized", "PaymentCaptured"]
```

`pytest.raises` passes only if the block raises that exception. The first test also proves that a refused capture stores nothing: one event is in the outbox, from the authorization.

A fake can differ from the real store, for example in transaction behaviour. So keep a small number of tests that run against the real database, and use the same tests for both adapters where possible (drill D5.4 in `practice/U05_architecture_depth.md`).

### 4.5 The section in one minute

A repository gives the domain a collection of aggregates and hides the storage. One per aggregate root, whole aggregates in and out, the interface owned by the domain, no reporting queries. On save, a version check detects lost updates.

> 🎯 "That test runs in well under a millisecond, has no I/O, and fails only when the business rule breaks. Compare it to the same test with a mocked ORM session, where you'd be asserting on `session.add` calls — testing your mock's choreography rather than the rule. That difference is the main practical argument for the repository pattern."

---

## 5. The rest of the tactical toolkit

### 5.1 Domain Service

Which acquirer should process a payment? Acme Pay works with several, with different currencies and fees. The rule compares acquirers, so it does not belong inside one `Payment`. It is still a business rule, so it does not belong in the application service either.

A **domain service** holds domain logic that doesn't naturally belong to a single entity or value object, usually because it involves several objects or an external policy. In Python a function is often enough:

```python
# routing.py
from dataclasses import dataclass

from money import Money


@dataclass(frozen=True, slots=True)
class Acquirer:
    name: str
    currencies: frozenset[str]
    fee_basis_points: int          # 100 basis points = 1 %
    available: bool


class NoAcquirer(Exception):
    pass


def select_acquirer(amount: Money, acquirers: list[Acquirer]) -> Acquirer:
    usable = [a for a in acquirers if a.available and amount.currency in a.currencies]
    if not usable:
        raise NoAcquirer(f"nobody can process {amount}")
    return min(usable, key=lambda a: a.fee_basis_points)
```

```python
# routing_demo.py
from money import Currency, Money
from routing import Acquirer, select_acquirer

acquirers = [
    Acquirer("alpha", frozenset({"CHF", "EUR"}), 45, available=True),
    Acquirer("beta", frozenset({"EUR"}), 30, available=True),
    Acquirer("gamma", frozenset({"CHF"}), 25, available=False),
]
print(select_acquirer(Money(9_000, Currency.CHF), acquirers).name)
print(select_acquirer(Money(9_000, Currency.EUR), acquirers).name)
```

```text
alpha
beta
```

`gamma` is the cheapest for CHF but not available, so `alpha` gets the first payment. The function does no I/O: the caller loads the list of acquirers and passes it in. That keeps the routing rule as easy to test as the aggregate.

⚠️ **The anti-pattern to name:** "Domain services are where the anemic domain model hides. If every rule ends up in a `PaymentService` and `Payment` is a bag of getters and setters, you've written procedural code with classes. My rule is: put behaviour on the entity by default, and only reach for a domain service when the logic genuinely involves several objects or needs a policy the entity shouldn't know about."

### 5.2 Application Service vs Domain Service — a favourite probe

| | Application Service | Domain Service |
|---|---|---|
| Contains | **Orchestration** — no business rules | **Business rules** |
| Knows about | Transactions, repositories, events, infrastructure ports | Only the domain |
| Example | `PaymentService.capture()` — load, call, save, store events | `select_acquirer()` — a routing decision |

The test: describe the code to the domain expert. "Prefer the cheapest available acquirer" interests her: domain service. "Open a transaction, load the payment, retry on conflict" does not: application service.

### 5.3 Factory

A factory encapsulates creation when creating is more than filling in fields. In Python it is often a `@classmethod`, like `Payment.authorize(...)` in §2.4. The name says what happens in the business, and the method records `PaymentAuthorized`. Loading from the database uses the constructor and records nothing, because nothing new happened. If you mix the two, every load publishes "payment authorized" again.

### 5.4 Specification

A **specification** is a yes/no business rule turned into an object that you can name, reuse and combine. It is useful when the same condition is needed in several places, such as validation and selecting a review queue.

```python
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Candidate:
    amount_minor: int
    is_cross_border: bool


@dataclass(frozen=True)
class Spec:
    is_satisfied_by: Callable[[Candidate], bool]

    def __or__(self, other: "Spec") -> "Spec":
        return Spec(lambda c: self.is_satisfied_by(c) or other.is_satisfied_by(c))


large = Spec(lambda c: c.amount_minor > 1_000_000)          # more than CHF 10,000
cross_border = Spec(lambda c: c.is_cross_border)
high_risk = large | cross_border

queue = [Candidate(5_000, False), Candidate(2_000_000, False), Candidate(900, True)]
print([high_risk.is_satisfied_by(c) for c in queue])
```

```text
[False, True, True]
```

`__or__` defines what `|` means between two specifications. It returns a new specification that is satisfied if either part is. If the rule is used only once, a plain function with a good name is better. For large tables, an object that tests rows in Python is too slow; the condition must then also exist as SQL.

### 5.5 Unit of Work

A unit of work tracks the changes of one business transaction and commits them atomically. §3.4 uses one, and §7.2 implements it. **In Python it usually wraps the ORM session or the database transaction**, exposed to the application layer as a context manager (an object for the `with` statement). SQLAlchemy's `Session` already *is* a unit of work: it remembers changed objects and writes them on `commit()`. A small wrapper of your own adds the repositories and hides the library from the application code.

### 5.6 Anemic Domain Model — the anti-pattern to be able to name

**Objects with only data and no behaviour, with all logic in services.** The name comes from Martin Fowler. His point is that you pay the cost of a domain model (classes, mapping to tables) and get none of the benefit, because the rules are not where the data is. `PaymentRow` in §2.1 is an example, and the overcharged customer is the result.

How to recognise it in a review:

- services full of `payment.set_status(...)`, `payment.set_amount(...)`, `save(payment)`;
- the same `if` in two services;
- unit tests that exist for services and none for entities.

**If your `Payment` class is only `@dataclass` fields with a `PaymentService` doing everything to it, you have a procedural design wearing an OO costume.** Being able to identify this by name — and admit it if you've written it — reads very well.

It is only an anti-pattern where there *are* rules. For a CRUD screen, a data class and a function that saves it are the right design.

### 5.7 The section in one minute

Domain service: a rule that involves several objects. Application service: orchestration without rules. Factory: named creation that also records the event. Specification: a reusable yes/no rule. Unit of work: one business transaction. Anemic model: data here, rules elsewhere, invariants nowhere.

---

## 6. CQRS — where it fits

### 6.1 The problem: a dashboard built from aggregates

The merchant dashboard shows "captured today, per shop". With only a repository, you load 40,000 `Payment` aggregates with all their captures, add the numbers in Python and throw the objects away. Aggregates are built to protect *changes*. A list on a screen changes nothing and needs no protection.

**CQRS (Command Query Responsibility Segregation) means: separate the model you write through from the model you read through.**

- **Write side:** commands → aggregates → events. Normalised (each fact is stored once), enforces invariants.
- **Read side:** queries → purpose-built read models. Often denormalised (data is copied and arranged for one screen), possibly in a different store, possibly slightly old.

### 6.2 The lightweight version

Same database, two paths. Writes use the aggregate and the repository. Reads use a query function that runs SQL and returns a flat result:

```python
# read_side.py  (run race_demo.py first: it creates the database file)
import sqlite3
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class MerchantTotal:
    merchant_id: str
    captured_minor: int
    captures: int


def captured_per_merchant(db: sqlite3.Connection, day: str) -> list[MerchantTotal]:
    rows = db.execute(
        """
        SELECT p.merchant_id, sum(m.amount), count(*)
        FROM movements AS m
        JOIN payments AS p ON p.id = m.payment_id
        WHERE m.kind = 'capture' AND m.at >= ? AND m.at < date(?, '+1 day')
        GROUP BY p.merchant_id
        ORDER BY sum(m.amount) DESC
        """,
        (day, day))
    return [MerchantTotal(*row) for row in rows]


with sqlite3.connect("race_demo.db") as db:
    print(captured_per_merchant(db, "2026-12-22"))
```

```text
[MerchantTotal(merchant_id='mer_7', captured_minor=10000, captures=2)]
```

One query, no aggregates. The database does the adding, and the result class has exactly the fields of the screen. `date(?, '+1 day')` is SQLite's way to compute the next day. The function never changes data, so it cannot break an invariant.

### 6.3 The full version

A separate read store is filled from events. For example, a consumer of `payment.captured.v1` updates a table `daily_totals` or a search index.

```text
command --> aggregate --> write database + outbox --> relay --> consumer --> read store
                                                                                ^
query --------------------------------------------------------------------------+
```

This is worth it when reads and writes differ strongly: heavy reporting next to many small writes, or a full-text search that the main database cannot do well. The price:

- **The screen can be behind.** A merchant captures a payment, opens the list and does not see it. Someone must choose: show "processing", read that one item from the write side, or accept it.
- **More to operate:** a consumer, monitoring of its delay, and a way to rebuild the read store when its code had a bug.

### 6.4 Event sourcing is a different decision

With **event sourcing**, the stored events *are* the data. There is no `status` column. The current state is computed by applying all events in order, which functional programmers call a *left fold*:

```python
from functools import reduce

Event = tuple[str, int]
history: list[Event] = [("credited", 9_000), ("fee_charged", 180), ("paid_out", 8_000)]


def apply(balance: int, event: Event) -> int:
    kind, amount = event
    return balance + amount if kind == "credited" else balance - amount


print(reduce(apply, history, 0))
print(reduce(apply, history[:2], 0))        # the balance before the payout
```

```text
820
8820
```

`reduce` starts with `0` and calls `apply` for each event with the result so far. The second call uses fewer events and answers "what was the balance before the payout?". That is the strength: a complete history, and the state at any past moment.

The costs:

- **Old events stay forever.** Code written in 2030 must still understand events from 2026.
- **Long histories are slow to replay.** You store *snapshots*, which are saved intermediate states, and replay only the events after them.
- **Queries need read models,** because you cannot ask an event list for "all payments above CHF 1,000".
- **Deleting personal data is difficult,** because the history must not change.

The three ideas are independent. The outbox publishes events but keeps state in normal tables. CQRS separates reads from writes with or without events. Event sourcing changes what is stored, and it almost always needs CQRS for reading.

### 6.5 The section in one minute

Write through aggregates, read through queries. Start with one database and a separate query function. Add an event-fed read store only when the loads really differ, and make the delay a product decision. Use event sourcing where the history itself is the business.

> 🎯 "CQRS doesn't require event sourcing or two databases. The lightweight version — which is what I'd usually reach for — is just: writes go through the aggregate and repository, and reads go through a separate query service that runs SQL directly against a projection or a view. That gets you most of the benefit at almost no cost.
>
> The full version, with separate read stores updated by events, is worth it when read and write loads genuinely diverge — heavy reporting alongside high-frequency writes. The price is eventual consistency in the UI, which has to be a product decision, not a silent one."

(A *projection* is a read model computed from events or from the write tables. A *view* is a stored query that you can select from like a table.)

> 🎯 **The honest take on event sourcing:** "Event sourcing is a great fit for a ledger, because a ledger is *already* an append-only event log — accountants were doing this centuries before we did. It's a poor fit for most CRUD, where you pay all the complexity and get an audit trail you could have had from a history table."

---

## 7. Today's build

**Goal:** a payment aggregate that you typed, tested and ran yourself, and one comparison you can talk about. Time: about two hours.

### 7.1 Setup

You need `uv`, the Python project tool used in this repo, and Python 3.12 or newer.

```bash
uv init ddd-payments
cd ddd-payments
uv add --dev pytest
```

`uv init` creates the project folder with a `pyproject.toml`. `uv add --dev` installs pytest for development only. Put all files directly into this folder, next to `pyproject.toml`, because they import each other by name.

### 7.2 Build it

- [ ] **Value objects.** Type `money.py` (§1.4) and `ids.py` (§1.5). Add an `IdempotencyKey` with validation yourself; a solution is in §7.4. Run the demo from §1.4 as `uv run python money_demo.py`.
- [ ] **Events and aggregate.** Type `events.py` (§3.2). Then write `payment.py` from the rules at the top of this chapter *without* looking at §2.4. Compare afterwards, and run `payment_demo.py` (§2.5).
- [ ] **Tests for every invariant, with zero I/O.** Try your own list first, then use this one:

<details markdown="1">
<summary><strong>test_payment.py</strong></summary>

```python
# test_payment.py
from datetime import UTC, datetime

import pytest

from ids import MerchantId, PaymentId
from money import Currency, CurrencyMismatch, DomainError, Money
from payment import IllegalTransition, OverCapture, OverRefund, Payment, PaymentStatus

NOW = datetime(2026, 12, 22, 12, 0, tzinfo=UTC)


def chf(minor: int) -> Money:
    return Money(minor, Currency.CHF)


def authorized(minor: int = 10_000) -> Payment:
    return Payment.authorize(PaymentId("pay_1"), MerchantId("mer_7"), chf(minor), NOW)


def settled(minor: int = 10_000) -> Payment:
    payment = authorized(minor)
    payment.capture(chf(minor), NOW)
    payment.confirm_settlement(NOW)
    return payment


def test_captures_never_exceed_the_authorization() -> None:
    payment = authorized()
    payment.capture(chf(6_000), NOW)
    with pytest.raises(OverCapture):
        payment.capture(chf(4_001), NOW)
    payment.capture(chf(4_000), NOW)
    assert payment.status is PaymentStatus.CAPTURED


def test_a_refused_capture_changes_nothing() -> None:
    payment = authorized()
    payment.pull_events()
    with pytest.raises(OverCapture):
        payment.capture(chf(10_001), NOW)
    assert payment.captures == ()
    assert payment.pull_events() == []


def test_amounts_are_positive_and_in_one_currency() -> None:
    with pytest.raises(DomainError):
        authorized(0)
    with pytest.raises(DomainError):
        authorized().capture(chf(-100), NOW)
    with pytest.raises(CurrencyMismatch):
        authorized().capture(Money(100, Currency.EUR), NOW)


def test_void_only_before_the_first_capture() -> None:
    fresh = authorized()
    fresh.void("cashier error", NOW)
    assert fresh.status is PaymentStatus.VOIDED
    started = authorized()
    started.capture(chf(1), NOW)
    with pytest.raises(IllegalTransition):
        started.void("too late", NOW)


def test_release_the_remainder_after_a_partial_capture() -> None:
    payment = authorized()
    with pytest.raises(IllegalTransition):
        payment.release_remainder(NOW)
    payment.capture(chf(8_000), NOW)
    payment.release_remainder(NOW)
    assert payment.status is PaymentStatus.CAPTURED
    with pytest.raises(IllegalTransition):
        payment.capture(chf(1), NOW)


def test_refund_only_after_settlement_and_never_too_much() -> None:
    with pytest.raises(IllegalTransition):
        authorized().refund(chf(100), NOW)
    payment = settled()
    payment.refund(chf(7_000), NOW)
    with pytest.raises(OverRefund):
        payment.refund(chf(3_001), NOW)
    payment.refund(chf(3_000), NOW)
    assert payment.status is PaymentStatus.REFUNDED


def test_events_are_recorded_and_handed_over_once() -> None:
    payment = settled()
    names = [type(event).__name__ for event in payment.pull_events()]
    assert names == ["PaymentAuthorized", "PaymentCaptured", "PaymentSettled"]
    assert payment.pull_events() == []
```

</details>

- [ ] **Ports, service and in-memory store.** Type `ports.py` (§4.1), `service.py` (§3.4), `memory.py` and `test_service.py` (§4.4). Run the tests:

```bash
uv run pytest -q
```

Expected output (the time will differ; the tests themselves need about a hundredth of a second):

```text
.........                                                                [100%]
9 passed in 0.02s
```

- [ ] **The real store and the race.** Add `integration.py` (§3.5), `race_demo.py` (§4.3) and this file, then run `uv run python race_demo.py` and compare with the output in §4.3.

<details markdown="1">
<summary><strong>sqlite_store.py</strong></summary>

```python
# sqlite_store.py
import sqlite3
from datetime import datetime
from types import TracebackType
from typing import Self

from events import DomainEvent, PaymentCaptured
from ids import MerchantId, PaymentId
from integration import captured_message
from money import Currency, Money
from payment import Movement, Payment, PaymentStatus
from ports import ConcurrentUpdate, PaymentNotFound

SCHEMA = """
CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, currency TEXT NOT NULL,
    authorized INTEGER NOT NULL, status TEXT NOT NULL, version INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS movements (
    payment_id TEXT NOT NULL REFERENCES payments (id),
    kind TEXT NOT NULL CHECK (kind IN ('capture', 'refund')),
    seq INTEGER NOT NULL, amount INTEGER NOT NULL, at TEXT NOT NULL,
    PRIMARY KEY (payment_id, kind, seq)
);
CREATE TABLE IF NOT EXISTS outbox (
    event_id TEXT PRIMARY KEY, body TEXT NOT NULL, published_at TEXT
);
"""


class SqlitePayments:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self._db = connection

    def add(self, payment: Payment) -> None:
        self._db.execute(
            "INSERT INTO payments VALUES (?, ?, ?, ?, ?, ?)",
            (payment.id.value, payment.merchant_id.value,
             payment.authorized.currency.value, payment.authorized.amount_minor,
             payment.status.value, payment.version))
        self._store_movements(payment)

    def get(self, id: PaymentId) -> Payment:
        row = self._db.execute(
            "SELECT merchant_id, currency, authorized, status, version"
            " FROM payments WHERE id = ?", (id.value,)).fetchone()
        if row is None:
            raise PaymentNotFound(id.value)
        merchant_id, currency_code, authorized, status, version = row
        currency = Currency(currency_code)

        def movements(kind: str) -> list[Movement]:
            rows = self._db.execute(
                "SELECT amount, at FROM movements"
                " WHERE payment_id = ? AND kind = ? ORDER BY seq", (id.value, kind))
            return [Movement(Money(amount, currency), datetime.fromisoformat(at))
                    for amount, at in rows]

        return Payment(
            id, MerchantId(merchant_id), Money(authorized, currency),
            PaymentStatus(status), movements("capture"), movements("refund"), version)

    def save(self, payment: Payment) -> None:
        updated = self._db.execute(
            "UPDATE payments SET status = ?, version = version + 1"
            " WHERE id = ? AND version = ?",
            (payment.status.value, payment.id.value, payment.version)).rowcount
        if updated == 0:
            raise ConcurrentUpdate(payment.id.value)
        payment.version += 1
        self._store_movements(payment)

    def _store_movements(self, payment: Payment) -> None:
        for kind, items in (("capture", payment.captures), ("refund", payment.refunds)):
            self._db.executemany(
                "INSERT OR IGNORE INTO movements VALUES (?, ?, ?, ?, ?)",
                [(payment.id.value, kind, seq, m.amount.amount_minor, m.at.isoformat())
                 for seq, m in enumerate(items)])


class SqliteOutbox:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self._db = connection

    def add(self, event: DomainEvent) -> None:
        if isinstance(event, PaymentCaptured):       # the only public event so far
            self._db.execute("INSERT INTO outbox VALUES (?, ?, NULL)",
                             (str(event.event_id), captured_message(event)))


class SqliteUnitOfWork:
    def __init__(self, path: str) -> None:
        self._path = path

    def __enter__(self) -> Self:
        self._db = sqlite3.connect(self._path)
        self.payments = SqlitePayments(self._db)
        self.outbox = SqliteOutbox(self._db)
        return self

    def __exit__(
        self, exc_type: type[BaseException] | None,
        exc: BaseException | None, tb: TracebackType | None,
    ) -> None:
        self._db.rollback()        # does nothing if commit() already ran
        self._db.close()

    def commit(self) -> None:
        self._db.commit()
```

How to read it:

- The `?` signs are placeholders. The driver sends the values separately, which prevents SQL injection.
- `movements` holds captures and refunds. `seq` is the position in the list. `INSERT OR IGNORE` skips rows whose primary key exists already, so `save()` writes only the new ones. This works because movements are never changed or removed.
- `SqliteOutbox` stores only events that have a public contract. The others are internal and are dropped here.
- `__exit__` always rolls back. After a `commit()` there is nothing left to roll back. After an exception, or if somebody forgot to commit, all changes disappear.
- Python's `sqlite3` starts the transaction at the first `INSERT` or `UPDATE`. That is why both units of work in the race demo can read before either of them writes.

</details>

**If it doesn't work:**

- `ModuleNotFoundError: No module named 'money'`: the files are not all in the project folder, or you started Python from another folder.
- `ImportError: cannot import name 'StrEnum'`: your Python is older than 3.11. Run `uv python pin 3.14`, then `uv sync`.
- `database is locked`: another program still has `race_demo.db` open. Close it and delete the file.

### 7.3 Compare it with the anemic version

- [ ] Save the code of §2.1 as `anemic.py` and write its test suite: one test for each function that changes `captured`. **Compare the two test suites.** That comparison is your answer to "why does this matter?"

Then answer three questions: how many places can break the over-capture rule in each version? What must a new developer know before writing `add_tip()`? Which test would have caught the bug, and who would have written it?

<details markdown="1">
<summary><strong>Solution and what to conclude</strong></summary>

```python
# test_anemic.py
import pytest

from anemic import PaymentRow, add_tip, capture


def test_capture_checks_the_authorization() -> None:
    with pytest.raises(ValueError):
        capture(PaymentRow(authorized=10_000), 10_001)


def test_tip_checks_the_authorization() -> None:
    with pytest.raises(ValueError):
        add_tip(PaymentRow(authorized=10_000, captured=10_000), 1)
```

The first test passes. The second fails, because `add_tip()` has no check. pytest reports `Failed: DID NOT RAISE` for it.

| | Anemic version | Aggregate |
|---|---|---|
| Places that can break the rule | every function that writes `captured`, today and in future | one method, `capture()` |
| Tests for the rule | one per function; a new function needs a new test | one, and it covers every caller |
| What a new developer must know | that the rule exists, and where the other checks are | nothing: `capture()` refuses |
| Who catches a forgotten check | the person who forgot the check must remember the test | the aggregate |

The last row is the argument. In the anemic version, the test that catches the bug would have to be written by the same developer who did not know the rule.

**Say it:** "In the anemic version the invariant is a convention that every caller has to follow. In the aggregate it's one method that every caller has to pass through, so one test covers all of them, including code that doesn't exist yet."

</details>

### 7.4 Solution for IdempotencyKey

<details markdown="1">
<summary><strong>One possible version</strong></summary>

```python
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class IdempotencyKey:
    value: str

    def __post_init__(self) -> None:
        if not 16 <= len(self.value) <= 64 or not self.value.isascii():
            raise ValueError("an idempotency key has 16 to 64 ASCII characters")
```

The limits are a design choice: long enough that two clients do not pick the same key by accident, short enough for an indexed column. Many clients send a UUID, which has 36 characters.

</details>

**What you should be able to say afterwards:** which rule each method protects, why the events go into the outbox, and what happens when two requests capture the same payment.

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
16. The aggregate checks the rule in memory. How can two concurrent requests still over-capture, and what stops them?
17. A merchant has a hard daily limit across all payments. Where does that rule live?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** If two of them have identical attributes, are they the same thing? Yes: value object (two amounts of CHF 50). No: entity (two payments of CHF 50). Entities are compared by ID, value objects by value.

**2.** Because they are shared. If two objects hold the same mutable `Money`, a change through one of them silently changes the other. An immutable value can be shared, hashed and validated once at construction.

**3.** Mixing currencies, because the currency is part of the value and every operation checks it. Amount and currency cannot drift apart. It also refuses floats, and with integer minor units there are no fractional cents. `Decimal` gives exact decimal arithmetic, but does not know what it is counting.

**4.** A cluster of entities and value objects that is changed as one unit and forms a consistency boundary. The root is the only entry point, it enforces the invariants, and one transaction changes one aggregate.

**5.** The aggregate defines what must be consistent immediately, so it is also the unit of locking. If you change several in one transaction, you hold more locks, unrelated requests wait for each other, deadlocks become possible, and the two parts can no longer move to different services. If two aggregates always have to change together, the boundary is wrong, or the second change should follow through an event.

**6.** Contention: unrelated changes wait for the same row or fail the version check. Loading cost: you read a large object graph to change one field.

**7.** An object reference pulls the other aggregate into your transaction and your memory, and invites code to change both. An ID keeps the boundary visible, and the other aggregate can be stored elsewhere.

**8.** Inside: captured total never exceeds the authorized amount, because a violation means charging money nobody approved. Outside: the merchant's daily settlement total. It covers many payments, may be a little late, and enforcing it in the same transaction would make all payments of the merchant wait for one row.

**9.** Publishing directly would make the domain depend on a broker, and could announce something that is rolled back afterwards. So the aggregate records, and the application service writes the events to an outbox in the same transaction. A relay publishes them after the commit.

**10.** The domain event is internal and changes with the model. The integration event is a contract with other contexts: versioned, stable, made of primitives. If you publish the internal one, every refactoring can break a consumer.

**11.** One per aggregate root. A repository for an internal table, such as captures, would let code change the captures without passing the root's checks.

**12.** An application service orchestrates: transaction, load, call, save, store events. It has no business rules. A domain service contains a business rule that does not fit into one entity, such as choosing an acquirer.

**13.** Classes with data only, and all the logic in services. The rules are not where the data is, so any service can put the object into an illegal state, and the same check is copied or forgotten. For plain CRUD without rules it is acceptable.

**14.** One database. Writes go through aggregates and repositories. Reads go through separate query functions that run SQL and return flat results for the screen.

**15.** A ledger is already an append-only list of facts. Bookings are never edited, only corrected by further bookings, and the balance is the sum of the entries. Event sourcing stores exactly that.

**16.** Both requests load the same version, both see enough remaining amount, and both save: a lost update. A version check on save (`UPDATE … WHERE version = ?`) makes the second one fail. It reloads, and the aggregate then refuses. A row lock (`SELECT … FOR UPDATE`) at load time is the pessimistic alternative.

**17.** In a small aggregate of its own, for example `DailyAllowance` per merchant and day, with a limit and a reserved amount. Reserve first, then authorize, and give the reservation back on failure. Payments of that merchant queue for one short update, which is the price of a hard limit. For a soft limit, check afterwards through events.

</details>

**Tomorrow: Hexagonal, Clean, and Onion — where all of this gets wired to the outside world.**
