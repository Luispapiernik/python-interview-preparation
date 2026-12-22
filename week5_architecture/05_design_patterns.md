# Day 33 — Design Patterns Catalog

> **The framing that scores:** patterns are *names for solutions*, so a team can say "use a circuit breaker here" instead of describing it for five minutes. They are vocabulary, not a shopping list. **And in Python, several GoF patterns are workarounds for limitations Python doesn't have.** Knowing which ones marks the difference between someone who read the book and someone who has used them.

"GoF" means *Gang of Four*: the four authors (Gamma, Helm, Johnson, Vlissides) of the 1994 book *Design Patterns*, which described 23 patterns for object-oriented code. §1 to §3 cover all 23. §4 covers the patterns that came later, for databases and distributed systems.

`week4_architecture/01_patterns_solid.md` §2 introduced most of these patterns one by one. This chapter is the second pass. For each pattern it asks five questions, always in the same order: which problem, what the naive code looks like, what the pattern looks like in Python, when a function or a dict is enough, and where you have already used it in the standard library or in Django.

**The shared example.** All the code below is about card payments, so you need five words. A *merchant* sells something. The *acquirer* is the company that connects the merchant to the card networks. To **authorize** is to reserve money on the card. To **capture** is to take some or all of the reserved money. To **void** is to cancel an authorization before any capture. Save this file as `pay.py`; the later examples import it.

```python
# pay.py
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Protocol


class Currency(Enum):
    CHF = "CHF"
    COP = "COP"
    JPY = "JPY"


@dataclass(frozen=True, slots=True)
class Money:
    minor: int                 # integer minor units: 4250 means CHF 42.50
    currency: Currency


@dataclass(frozen=True, slots=True)
class CaptureOutcome:
    approved: bool
    reason: str = ""


class AcquirerGateway(Protocol):
    """What our code needs from an acquirer, in our own words."""

    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome: ...


class FakeGateway:
    """Fails `failures` times with a timeout, then approves."""

    def __init__(self, failures: int = 0) -> None:
        self.failures = failures
        self.calls = 0

    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome:
        self.calls += 1
        if self.calls <= self.failures:
            raise TimeoutError("acquirer did not answer")
        return CaptureOutcome(True)
```

Two details matter later. `Protocol` describes a shape: any class with a matching `request_capture` method is an `AcquirerGateway`, without inheriting from it. The `key` argument is an *idempotency key*: a unique text that the caller sends again on a retry, so that the acquirer can recognise the repetition and does not take the money twice.

---

## 1. Creational

Creational patterns answer one question: who decides which object is built, and how? In Python a class is itself an object that you can store in a dict and call, so most of these patterns become very small.

### 1.1 Factory Method / Abstract Factory

**Problem.** Each merchant is connected to one of several acquirers. The name comes from the database, so the class must be chosen at runtime.

**Naive code.** An `if name == "visanet": return VisanetGateway()` chain. It works. The trouble starts when the same chain is copied to the refund code, the settlement job and the admin page, because a new acquirer then means finding every copy.

**In Python**, use a *registry*: a dict from name to class.

```python
from pay import CaptureOutcome, Money


class VisanetGateway:
    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome:
        return CaptureOutcome(True, "visanet")


class RedebanGateway:
    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome:
        return CaptureOutcome(True, "redeban")


type Gateway = VisanetGateway | RedebanGateway

_GATEWAYS: dict[str, type[Gateway]] = {
    "visanet": VisanetGateway,
    "redeban": RedebanGateway,
}


def make_gateway(name: str) -> Gateway:
    try:
        return _GATEWAYS[name]()
    except KeyError:
        known = ", ".join(sorted(_GATEWAYS))
        raise ValueError(f"unknown acquirer {name!r}; known: {known}") from None


print(type(make_gateway("redeban")).__name__)
try:
    make_gateway("stripe")
except ValueError as error:
    print(error)
```

Output:

```text
RedebanGateway
unknown acquirer 'stripe'; known: redeban, visanet
```

The dict values are the classes themselves, not instances. `_GATEWAYS[name]` finds the class and the final `()` builds the object. A new acquirer is now one class and one line. The error lists the known names, because a bare `KeyError: 'stripe'` in a log tells the on-call engineer very little.

**The two GoF versions.** In *Factory Method*, a base class calls a method such as `create_gateway()` and each subclass overrides it to return a different object. In *Abstract Factory*, one object creates a whole **family** that must match: a `SandboxFactory` builds a sandbox gateway and a sandbox webhook verifier, and a `ProductionFactory` builds the production pair. The family is the only good reason for it. You must not combine a sandbox gateway with a production verifier, so one object hands out both.

**The other everyday factory is a named constructor**, a `classmethod` that says *why* the object is being built. `Payment.authorize(...)` creates a new payment, checks the rules and records an event. `Payment.rehydrate(...)` rebuilds an existing payment from a database row, and must not record a second "authorized" event. One `__init__` cannot express both intentions clearly.

**Where you have seen it.** `datetime.fromisoformat()` and `dict.fromkeys()` are named constructors. In Django, each entry of the `CACHES` setting holds the dotted path of a backend class, and `caches["default"]` imports and builds it: a registry stored in configuration.

### 1.2 Builder

**Problem.** An object needs many optional parameters, or several steps in a certain order.

**Naive code.** `Filter(None, None, "captured", None, True)`. Nobody can read which value is which, and swapping two of them raises no error.

**In Python**, keyword-only arguments solve the first half of the problem:

```python
from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True, kw_only=True)
class PaymentFilter:
    merchant_id: str | None = None
    status: str | None = None
    since: date | None = None


print(PaymentFilter(status="captured", since=date(2026, 12, 1)))
```

Output:

```text
PaymentFilter(merchant_id=None, status='captured', since=datetime.date(2026, 12, 1))
```

`kw_only=True` forbids positional arguments, so each call explains itself. `frozen=True` forbids changes afterwards.

**When a real builder is worth it:** when construction happens in steps spread over the code. A search endpoint adds a condition only if the user sent one. A *fluent* builder, whose methods return a builder so that calls can be chained, fits well. SQLAlchemy's `select(Payment).where(...).order_by(...)` and Django's `Payment.objects.filter(...).order_by(...)` are builders: each call returns a new query object, and no SQL runs until you ask for rows.

### 1.3 Singleton

**Problem.** The program should have exactly one instance of something, for example the settings.

**Naive code.** People who come from Java write a metaclass or override `__new__` to return a stored instance. In Python you don't need it. **A module is already a singleton.** The first `import config` runs the file and stores the module object in the dict `sys.modules`. Every later import finds it there and does not run the file again. An object created at the top level of a module is therefore created once per process.

If creation is expensive and should wait until first use, cache a function:

```python
from functools import cache


class Client:
    def __init__(self) -> None:
        print("connecting")


@cache
def get_client() -> Client:
    return Client()


print(get_client() is get_client())
```

Output:

```text
connecting
True
```

"connecting" appears once: the second call returned the stored object. Three limits are worth knowing:

- **It is one per process, not one per system.** Four web-server worker processes have four settings objects and four clients. "Only one in the whole cluster" is a different problem, called leader election (§4.8).
- **`cache` does not guarantee one creation under threads.** If two threads call `get_client()` before the first call has finished, both may run the function. Create the object at startup, or use a lock, if two instances would do harm.
- **Tests share it.** One test's changes leak into the next one, unless you call `get_client.cache_clear()`.

> **Say this:** "Singleton is also widely considered an anti-pattern. It's global state with a nicer name: it hides dependencies, and it makes tests harder because substituting it means patching a global. If something needs one instance, I'd rather construct it once at the composition root and inject it, so tests can pass a different one."

The *composition root* is the one place, usually `main.py`, where the program creates its objects and passes them to each other. "Inject" means passing an object as an argument instead of letting the code fetch it. In Django, `django.conf.settings` is the singleton you use every day. It works because settings are read-only after startup.

### 1.4 Prototype

**Problem.** You need a new object that is almost equal to an existing one, and building it from zero is expensive or the exact class is unknown. The pattern copies an existing object, the *prototype*.

**In Python** it is a library call: `copy.copy(x)` makes a new outer object that shares the inner ones, and `copy.deepcopy(x)` copies the inner ones too. For immutable dataclasses, `dataclasses.replace(filter, status="voided")` returns a copy with one field changed. That is the form you will use most.

### 1.5 Object Pool

This one is not in the GoF book, but it belongs here. **Problem:** creating an object is expensive and you need one for a very short time. A new PostgreSQL connection costs several network round trips plus a server process; the query itself may take one millisecond.

**The pattern:** keep a fixed set of open objects. Borrow one, use it, return it. If all are taken, the next caller waits. SQLAlchemy's engine contains such a pool, PgBouncer is a pool that runs as a separate process, and `ThreadPoolExecutor` is a pool of threads. The price is that a borrowed object can carry old state or a dead connection, so pools reset or check objects between users. `week1_databases/06_scaling.md` §2 covers the sizing. Don't pool cheap objects: creating a small Python object usually takes less than a microsecond.

### 1.6 The section in one minute

| Pattern | Python form | Write the full version when |
|---|---|---|
| Factory Method | dict registry, `classmethod` constructor | subclasses of a framework must choose the class |
| Abstract Factory | pass a small object with several factory functions | a *family* of objects must match |
| Builder | keyword-only dataclass | construction has steps or conditions (queries) |
| Singleton | module attribute, or `@cache` | almost never; construct once and inject |
| Prototype | `copy.deepcopy`, `dataclasses.replace` | almost never |
| Object Pool | the pool inside your driver or executor | creation is expensive and use is short |

---

## 2. Structural

Structural patterns describe how to put one object in front of, around or inside another one. Four of them (Adapter, Facade, Decorator, Proxy) look almost the same in code: an object that holds another object and forwards calls. **The intention is what differs**, and that is what interviewers ask about.

### 2.1 Adapter ⭐

**Problem.** Your code needs `request_capture(ref, amount, key)`. The acquirer offers a SOAP client (SOAP is an older XML-based protocol for remote calls) with the method `DoTransactionV2(txnRef, amt, curCd, reqId)`, where the amount is a text with decimals and the answer is a two-digit code.

**Naive code** calls `DoTransactionV2` directly from the payment service. Now the business code knows that `"00"` means approved and `"51"` means insufficient funds. With a second acquirer, every such place needs an `if`.

**The pattern** is a class that has *your* interface outside and *theirs* inside:

```python
from dataclasses import dataclass

from pay import CaptureOutcome, Currency, Money


@dataclass
class SoapResponse:                      # stands in for the vendor's library
    rc: str


class VendorSoapClient:
    def DoTransactionV2(self, *, txnRef: str, amt: str, curCd: str, reqId: str) -> SoapResponse:
        print(f"vendor received amt={amt} curCd={curCd}")
        return SoapResponse(rc="51")


class LegacyAcquirerAdapter:
    _REASONS = {"51": "insufficient_funds", "54": "expired_card"}
    _DECIMALS = {Currency.CHF: 2, Currency.COP: 2, Currency.JPY: 0}

    def __init__(self, client: VendorSoapClient) -> None:
        self._client = client

    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome:
        response = self._client.DoTransactionV2(
            txnRef=ref,
            amt=self._format(amount),
            curCd=amount.currency.value,
            reqId=key,
        )
        if response.rc == "00":
            return CaptureOutcome(True)
        return CaptureOutcome(False, self._REASONS.get(response.rc, f"unknown:{response.rc}"))

    def _format(self, amount: Money) -> str:
        decimals = self._DECIMALS[amount.currency]
        if decimals == 0:
            return str(amount.minor)
        whole, cents = divmod(amount.minor, 10**decimals)
        return f"{whole}.{cents:0{decimals}d}"


adapter = LegacyAcquirerAdapter(VendorSoapClient())
print(adapter.request_capture("p1", Money(4205, Currency.CHF), "key-1"))
adapter.request_capture("p2", Money(500, Currency.JPY), "key-2")
```

Output:

```text
vendor received amt=42.05 curCd=CHF
CaptureOutcome(approved=False, reason='insufficient_funds')
vendor received amt=500 curCd=JPY
```

The adapter translates three things: the names (`ref` to `txnRef`), the data format (integer cents to a decimal text, with the number of decimals taken from the currency), and the meaning (`"51"` to `insufficient_funds`). The third is the one people forget. An adapter that returns `rc="51"` to the caller has renamed a method, but the vendor's vocabulary still leaks in. An unknown code keeps its original value in the reason, so that support can search for it.

**This is the workhorse.** Every driven adapter in hexagonal architecture is this pattern, and your Headcount365 middleware is the same idea at system scale.

**When a function is enough:** if only one call must be converted, `def capture_with_vendor(client, ref, amount, key) -> CaptureOutcome` does the job. Use a class when several methods share the client or the mapping tables.

**Where you have seen it.** `io.TextIOWrapper` puts a text interface on a stream of bytes; `open("f.txt")` returns one. Django's database backends adapt different drivers (psycopg, mysqlclient, sqlite3) to the one interface the ORM expects.

### 2.2 Decorator ⭐

**Problem.** Captures need metrics, and retries on a timeout. Neither belongs in the business code, and neither belongs in the HTTP adapter, because the next adapter needs them too.

**Naive code** uses inheritance: `RetryingHttpGateway`, `MeteredHttpGateway`, `RetryingMeteredHttpGateway`, and the same three again for the SOAP adapter. Two adapters and two features already give many combinations.

**The pattern** wraps an object in another object with **the same interface**. Because the interface is the same, wrappers can be stacked in any number:

```python
from pay import AcquirerGateway, CaptureOutcome, Currency, FakeGateway, Money


class RetryingGateway:
    def __init__(self, inner: AcquirerGateway, attempts: int = 3) -> None:
        self._inner = inner
        self._attempts = attempts

    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome:
        for attempt in range(1, self._attempts + 1):
            try:
                return self._inner.request_capture(ref, amount, key)
            except TimeoutError:
                if attempt == self._attempts:
                    raise
        raise ValueError("attempts must be at least 1")


class InstrumentedGateway:
    def __init__(self, inner: AcquirerGateway, counters: dict[str, int]) -> None:
        self._inner = inner
        self._counters = counters

    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome:
        try:
            outcome = self._inner.request_capture(ref, amount, key)
        except Exception:
            self._counters["error"] = self._counters.get("error", 0) + 1
            raise
        name = "approved" if outcome.approved else "declined"
        self._counters[name] = self._counters.get(name, 0) + 1
        return outcome


amount = Money(5000, Currency.CHF)

outside: dict[str, int] = {}
gateway = InstrumentedGateway(RetryingGateway(FakeGateway(failures=2)), outside)
print(gateway.request_capture("p1", amount, "key-1"), outside)

inside: dict[str, int] = {}
gateway = RetryingGateway(InstrumentedGateway(FakeGateway(failures=2), inside))
print(gateway.request_capture("p1", amount, "key-1"), inside)
```

Output:

```text
CaptureOutcome(approved=True, reason='') {'approved': 1}
CaptureOutcome(approved=True, reason='') {'error': 2, 'approved': 1}
```

**The order changes the meaning.** In the first stack the metrics are outside the retry, so they see one successful operation: what the *user* experienced. In the second they are inside, so they see three attempts: how the *acquirer* behaved. Both numbers are useful. You must know which one your dashboard shows.

Two warnings for this example:

- ⚠️ **Retry a capture only with an idempotency key.** A timeout doesn't tell you whether the acquirer took the money. All attempts here send the same `key`, so the acquirer can recognise the repetition. A real version also waits between attempts, with exponential backoff and jitter (§4.6).
- ⚠️ **Never put a generic cache around a capture.** A cache returns a stored answer without doing the work, and a second real capture must not be skipped silently. Cache *reads*, such as "which bank issued this card number range?".

**Python's `@decorator` syntax is related but different.** It is a language feature that replaces a function with the result of calling another function on it, when the `def` runs. The GoF Decorator wraps an *object*, when the program is wired together. So you can wrap the same class differently in production and in tests.

| | `@retry` on a function | Object decorator |
|---|---|---|
| Chosen | when the module is imported | when the program is assembled |
| Applies to | one function | every method of an interface |
| Different per environment | difficult | natural: wrap or don't wrap |
| Best for | fixed technical behaviour of one function | optional behaviour of an adapter |

> **The object version is underrated and very useful in a hexagonal design.** You can add retry, circuit breaking and metrics to an adapter by wrapping it, and neither the domain nor the base adapter knows. That's the Open/Closed Principle in practice: new behaviour through new code, without editing working code.

**The cost:** a deep stack makes tracebacks longer, and an interface with twelve methods needs twelve forwarding methods per wrapper. That is one more reason to keep ports small.

**Where you have seen it.** `gzip.open()` returns a file object that wraps another file and decompresses while reading. `io.BufferedReader` wraps a raw file and adds a buffer. The syntax form is everywhere: `functools.cache`, Django's `@login_required`, `@transaction.atomic`. `week2_python/03_decorators_exceptions.md` §1 teaches how to write it.

### 2.3 Facade

**Problem.** To issue a refund, a caller must load the payment, check it, call the acquirer, save, and record an event, in the right order. If the web view, the admin action and the nightly job each do these five steps, one of them will eventually forget one.

**The pattern** is one simple entry point over several cooperating parts: `refunds.issue(payment_id, amount)`. **An application service is often a facade** over the domain. In Python a facade is frequently a plain function or the public names of a package's `__init__.py`; it needs a class only if it holds dependencies.

A good facade doesn't forbid access to the parts. `subprocess.run()` is one: it covers most cases, and `subprocess.Popen` is still there when you need more control. Django's `render(request, template, context)` is another: it loads a template, renders it and builds the response.

**When it goes wrong:** the facade collects every operation of the system and becomes a God Object (§5). Make one facade per area.

### 2.4 Proxy

**Problem.** You want to control access to an object without the caller noticing: create it later, check permissions, or reach it over the network.

**The pattern** is a stand-in with the same interface as the real object. Four usual kinds:

- **Virtual (lazy) proxy:** builds the real object at first use. In Django, `request.user` is a lazy object that reads the session at first access. (`payment.merchant` also runs its SQL query only when you touch it, but through a descriptor on the model class, not through a stand-in object, so call that lazy loading, not a Proxy.)
- **Protection proxy:** checks permissions, then forwards.
- **Remote proxy:** looks like a local object but sends a network call. A gRPC *stub*, the client object generated from a service definition, is one.
- **Caching proxy:** remembers answers.

```python
from collections.abc import Callable


class Lazy:
    def __init__(self, load: Callable[[], object]) -> None:
        self._load = load
        self._target: object | None = None

    def __getattr__(self, name: str) -> object:
        if self._target is None:
            print("loading now")
            self._target = self._load()
        return getattr(self._target, name)


class Merchant:
    def __init__(self) -> None:
        self.name = "Bakery Bern"


merchant = Lazy(Merchant)
print("proxy created")
print(merchant.name)
print(merchant.name)
```

Output:

```text
proxy created
loading now
Bakery Bern
Bakery Bern
```

Python calls `__getattr__` only when normal attribute lookup fails. The proxy has no `name`, so the call arrives there, loads the target once and forwards. This is why a generic proxy needs a few lines in Python and one method per operation in Java.

**The danger is hidden cost.** The line `merchant.name` looks free but may run a query. In a loop over 100 payments it runs 100 queries: the *N+1 problem* (one query for the list, plus one per row). In Django you prevent it with `select_related("merchant")`, which loads both in one query with a join.

### 2.5 Adapter vs Facade vs Proxy — the classic probe

| Pattern | Interface compared with the wrapped object | Intention |
|---|---|---|
| **Adapter** | different: converts one to another | compatibility |
| **Facade** | new and smaller, over *several* objects | ease of use |
| **Proxy** | the same | control: lazy, remote, permissions, cache |
| **Decorator** | the same | add behaviour, stackable |

Proxy and Decorator have the same structure. The difference is who decides. A proxy usually manages the real object itself (creates it, or refuses to call it), and the client doesn't know. A decorator receives the object from outside, and whoever assembles the program chooses the stack.

### 2.6 Composite

**Problem.** You need to treat one thing and a group of things in the same way. A fraud rule can be a single check or a combination of checks.

**Naive code** writes `if is_high(p) and is_foreign(p) and not is_trusted(p)` in several places. The combinations can't be named, reused or listed.

**The pattern:** the group has the same interface as the single element, so a group can contain groups.

```python
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class Payment:
    minor: int
    country: str


@dataclass(frozen=True)
class Rule:
    name: str
    check: Callable[[Payment], bool]

    def __and__(self, other: Rule) -> Rule:
        return Rule(f"({self.name} AND {other.name})",
                    lambda p: self.check(p) and other.check(p))

    def __invert__(self) -> Rule:
        return Rule(f"NOT {self.name}", lambda p: not self.check(p))


high = Rule("high_amount", lambda p: p.minor >= 100_000)
swiss = Rule("swiss", lambda p: p.country == "CH")

review = high & ~swiss
print(review.name)
print(review.check(Payment(250_000, "CO")), review.check(Payment(250_000, "CH")))
```

Output:

```text
(high_amount AND NOT swiss)
True False
```

`high & ~swiss` is again a `Rule`, so it can be combined further. Python calls `__and__` for `&` and `__invert__` for `~`. This use of Composite for business rules is called the *Specification* pattern. Django's `Q` objects work like this: `Q(status="captured") & ~Q(country="CH")` builds a tree that the ORM translates to a SQL `WHERE`. A `unittest.TestSuite` can contain tests and other suites.

**When not to:** if there are three fixed combinations, write three functions with good names.

### 2.7 Bridge

**Problem.** Two things vary independently. Notifications have a *kind* (receipt, fraud alert) and a *channel* (email, SMS). One class per combination gives 2 × 2 classes, and 5 kinds with 4 channels give 20.

**The pattern** keeps two small hierarchies and lets one hold the other: a `Notification` receives a `Channel`. You then write 5 + 4 classes. In Python nobody uses the name; it is composition (an object holding another one) plus dependency injection. `logging` is a good example: handlers decide *where* a record goes, formatters decide *how it looks*, and you combine any handler with any formatter.

### 2.8 Flyweight

**Problem.** A report loads five million rows, each with a currency. Five million separate copies of an equal text waste memory.

**The pattern** shares one immutable object between all users. Sharing is safe only *because* it is immutable: nobody can change it for the others. Each member of an `Enum` exists once, so `Currency("CHF") is Currency.CHF` is `True`, and five million rows hold five million references to one object. `sys.intern(text)` does the same for strings: it returns one shared copy of equal strings.

`__slots__` also saves memory, but it is not a flyweight. It makes each object smaller by removing the per-instance dict; it doesn't share anything.

### 2.9 The section in one minute

- **Adapter** converts an interface, including the *meaning* of the values. **Facade** simplifies several objects. **Proxy** controls access with the same interface. **Decorator** adds stackable behaviour with the same interface.
- The order of object decorators has a meaning. Metrics outside a retry count operations; metrics inside count attempts.
- Retry needs an idempotency key. Never cache an operation that has effects.
- Lazy proxies hide cost: N+1 queries.
- Composite lets you combine rules with `&` and `~`. Bridge is composition. Flyweight is sharing immutable objects, as enums do.

---

## 3. Behavioural

Behavioural patterns describe who does the work and who tells whom. Many of them wrap *one method* in a class, because the languages of 1994 could not pass a function as a value. Python can, so many shrink to a function.

### 3.1 Strategy ⭐

**Problem.** The fee depends on the merchant's contract: flat, percentage, or free for the first month.

**Naive code** is an `if contract == "flat": ... elif contract == "percentage": ...` inside the payment service. Each new contract edits code that already works.

**The pattern** passes the algorithm in from outside. In Python that is usually a function:

```python
from collections.abc import Callable

from pay import Currency, Money

type FeePolicy = Callable[[Money], Money]


def flat_fee(amount: Money) -> Money:
    return Money(30, amount.currency)


def percentage_fee(basis_points: int) -> FeePolicy:
    def policy(amount: Money) -> Money:
        # 1 basis point = 0.01 %. Adding 5000 before // 10_000 rounds half up.
        return Money((amount.minor * basis_points + 5_000) // 10_000, amount.currency)
    return policy


class FeeCalculator:
    def __init__(self, policy: FeePolicy) -> None:
        self._policy = policy

    def fee_for(self, amount: Money) -> Money:
        return self._policy(amount)


amount = Money(4250, Currency.CHF)
print(FeeCalculator(flat_fee).fee_for(amount).minor)
print(FeeCalculator(percentage_fee(290)).fee_for(amount).minor)
```

Output:

```text
30
123
```

`Callable[[Money], Money]` means "anything you can call with one `Money` that returns a `Money`". `percentage_fee(290)` returns a function that remembers 290 (a closure). The arithmetic: 4250 × 290 / 10,000 = 123.25, rounded to 123 cents.

**When a class is right:** the strategy has several methods that belong together (`fee_for` and `describe_for_invoice`), or its own state that changes. Then define a `Protocol` with those methods.

> "Strategy in Python is usually a first-class function. I'd introduce a class only when the strategy needs state or several related methods, and at that point a Protocol is the right shape."

**Where you have seen it.** `sorted(rows, key=...)` takes a strategy. Django's `PASSWORD_HASHERS` setting is a list of strategy classes, because each needs three related operations: encode, verify and "must this hash be updated?".

### 3.2 Observer

**Problem.** After a capture, the system must send a receipt, update a dashboard and inform fraud detection. If the capture code calls all three, it depends on all three.

**The pattern:** the subject keeps a list of subscribers and calls each one when something happens. It knows only that they are callable.

```python
from collections.abc import Callable


class Captures:
    def __init__(self) -> None:
        self._subscribers: list[Callable[[str], None]] = []

    def subscribe(self, handler: Callable[[str], None]) -> None:
        self._subscribers.append(handler)

    def capture(self, payment_id: str) -> None:
        print(f"captured {payment_id}")
        for handler in self._subscribers:
            handler(payment_id)


captures = Captures()
captures.subscribe(lambda pid: print(f"receipt for {pid}"))
captures.capture("p1")
```

Output:

```text
captured p1
receipt for p1
```

These are ordinary function calls, in the same process and usually in the same database transaction. Three consequences follow. A slow subscriber slows the capture. A subscriber that raises stops the remaining ones. And if the process dies, the notification is lost.

Django *signals* (`post_save`) are this pattern with the same three properties. They also make the flow hard to follow, because nothing in the capture code shows who reacts. Use them to connect to code you can't edit. In your own code prefer an explicit call, and use `transaction.on_commit(...)` for effects that must happen only after the commit.

**Pub/Sub is the distributed evolution** (`week4_architecture/02_pubsub_messaging.md` §1). The difference is the *broker*, a separate server that stores messages. Publisher and subscriber no longer need to run at the same time, and a failed delivery can be repeated.

### 3.3 Command ⭐

**Problem.** `service.capture(payment_id, amount, key, user, reason)` is a call. When it's over, nothing is left. You can't put it in a queue, log it or repeat it.

**The pattern** turns the request into an object that contains everything needed to perform it:

```python
from dataclasses import asdict, dataclass


@dataclass(frozen=True, slots=True)
class CapturePayment:
    payment_id: str
    amount_minor: int
    currency: str
    idempotency_key: str


command = CapturePayment("p1", 5000, "CHF", "key-1")
print(asdict(command))
```

Output:

```text
{'payment_id': 'p1', 'amount_minor': 5000, 'currency': 'CHF', 'idempotency_key': 'key-1'}
```

`asdict` turns it into a dict, ready for JSON. **This is why your application layer has `CapturePayment` DTOs** (*data transfer objects*: objects that only carry data across a boundary). The same command can come from an HTTP view, a queue worker or a test, and it can be queued, logged and retried.

The GoF version puts an `execute()` method on the command itself. In backend code we normally keep the data (command) and the work (handler) apart, because only plain data can travel through a queue. A command also differs from an event: `CapturePayment` is a request that may be refused; `PaymentCaptured` is a fact that already happened.

**When a function is enough:** inside one process, `functools.partial(capture, "p1", amount)` stores a call for later. A Celery task is the queued form: `capture.delay("p1", 5000)` puts the task name and its arguments in a queue.

### 3.4 State ⭐

**Problem.** What an object may do depends on where it is in its lifecycle. **Payments are the canonical case**, and worth doing well because it's *your* domain.

**Naive code** checks the status in each method: `if self.status == "authorized" and not self.captured ...`. Each method knows a part of the lifecycle, no place shows all of it, and a new status means reading every `if`.

**In Python, start with a transition table:**

```python
# lifecycle.py
from enum import Enum


class PaymentStatus(Enum):
    AUTHORIZED = "authorized"
    CAPTURED = "captured"
    SETTLED = "settled"
    REFUNDED = "refunded"
    VOIDED = "voided"


class IllegalTransition(Exception):
    pass


LEGAL: dict[PaymentStatus, frozenset[PaymentStatus]] = {
    PaymentStatus.AUTHORIZED: frozenset({PaymentStatus.CAPTURED, PaymentStatus.VOIDED}),
    PaymentStatus.CAPTURED: frozenset({PaymentStatus.SETTLED}),
    PaymentStatus.SETTLED: frozenset({PaymentStatus.REFUNDED}),
    PaymentStatus.VOIDED: frozenset(),        # terminal: nothing can follow
    PaymentStatus.REFUNDED: frozenset(),      # terminal
}


class Payment:
    def __init__(self) -> None:
        self._status = PaymentStatus.AUTHORIZED

    @property
    def status(self) -> PaymentStatus:
        return self._status

    def transition_to(self, new: PaymentStatus) -> None:
        if new not in LEGAL[self._status]:
            raise IllegalTransition(f"{self._status.value} -> {new.value}")
        self._status = new


if __name__ == "__main__":
    payment = Payment()
    payment.transition_to(PaymentStatus.CAPTURED)
    try:
        payment.transition_to(PaymentStatus.VOIDED)
    except IllegalTransition as error:
        print("refused:", error)
```

Output:

```text
refused: captured -> voided
```

"Settled" means that the money has actually moved, usually one to three days after the capture. The table is the whole lifecycle on five lines. You can read it, show it to a product manager and test every pair (exercise 3 in §7).

> "An explicit transition table puts the lifecycle in one place, and every change of status goes through one guard. It's self-documenting: a new engineer reads the table instead of reverse-engineering it from scattered `if` statements. For anything with a lifecycle and money attached, I'd always make the state machine explicit."

⚠️ People often say that such a table makes illegal states "unrepresentable". Be precise if you use the phrase. The table *rejects* an illegal transition at runtime. "Unrepresentable" means that the wrong program can't even be written, for example because `AuthorizedPayment` and `VoidedPayment` are separate classes and only the first has a `capture` method. The table also protects only the object in memory. Two concurrent requests can both read `authorized`, so the database write needs a guard as well: `UPDATE ... SET status = 'captured' WHERE id = ... AND status = 'authorized'`, then check that one row changed.

**The GoF version** has one class per state, and the payment forwards `capture()` to its current state object. Use it when the states have really different *behaviour* in many methods, not only different allowed next steps.

### 3.5 Template Method

**Problem.** Three settlement importers share the same skeleton (download, parse, validate, store) and differ in one step.

**The pattern** puts the skeleton in a base class and lets subclasses override the steps. **In Python it's often better as a function that takes callables**, `import_settlement(download, parse)`: you can test it with two small functions, and nobody has to read a base class to learn which methods are called when.

Inheritance is still good when a *framework* owns the skeleton and offers many optional steps with sensible defaults. `unittest.TestCase` calls your `setUp`, then the test, then `tearDown`. Django's class-based views call your `get_queryset` and `get_context_data`.

### 3.6 Chain of Responsibility

**Problem.** Each HTTP request must pass authentication, rate limiting and logging before the view, and any of them may stop it.

**The pattern** links handlers. Each one can answer, or pass the request to the next one. **Middleware stacks are this:**

```python
from collections.abc import Callable

type Handler = Callable[[dict[str, str]], str]


def view(request: dict[str, str]) -> str:
    return "200 captured"


def require_token(next_handler: Handler) -> Handler:
    def handler(request: dict[str, str]) -> str:
        if "token" not in request:
            return "401 no token"            # stops here; the view never runs
        return next_handler(request)
    return handler


def log(next_handler: Handler) -> Handler:
    def handler(request: dict[str, str]) -> str:
        response = next_handler(request)
        print("log:", response)
        return response
    return handler


app = log(require_token(view))
app({})
app({"token": "abc"})
```

Output:

```text
log: 401 no token
log: 200 captured
```

`log` is the outermost handler, so it also records refused requests. If you swap the two, requests without a token disappear from the log. This is why the order of Django's `MIDDLEWARE` list matters: the first entry is the outermost layer. `logging` also uses a chain: a record goes from the logger `payments.capture` up to `payments` and then to the root logger.

### 3.7 Iterator

**Problem.** The caller wants the elements one by one, without knowing how they are stored. **Python's iterator protocol *is* this pattern**, built into the language: `for` calls `__iter__` and `__next__`. A generator function writes both for you. `def pages(): while rows := fetch(): yield from rows` hides the pagination of an API behind an ordinary `for` loop. Full treatment: `week2_python/07_iterators_generators_context.md`.

### 3.8 Mediator

**Problem.** Ordering, payment, stock and shipping all call each other. With four components there are up to 4 × 3 = 12 directed connections.

**The pattern** puts one object in the middle. Each component talks only to the mediator, which knows the process. At system scale, an **orchestrator** is a mediator. AWS Step Functions, for example, runs a workflow that you describe as a list of steps, and calls each service in turn. The risk is that all the business logic moves to the middle, which becomes a God Object.

### 3.9 Memento

**Problem.** Save the state of an object so that you can return to it, without exposing its internals to whoever keeps the copy. A frozen dataclass of the state is enough in Python: `snapshot = payment.snapshot()`, later `Payment.restore(snapshot)`. A database `SAVEPOINT` offers the same idea: mark a point inside a transaction, and `ROLLBACK TO` it. **Event sourcing plus snapshots is the distributed cousin** (§4.3).

### 3.10 Visitor

**Problem.** The classes are stable, but new operations keep arriving. For each kind of event you need a description, then an accounting entry, then a CSV line. If every operation is a method, the event classes grow without end.

**Naive code** is an `isinstance` chain. **`functools.singledispatch` is Python's answer:** a function that selects its implementation by the type of the first argument.

```python
from dataclasses import dataclass
from functools import singledispatch


@dataclass(frozen=True)
class Captured:
    minor: int


@dataclass(frozen=True)
class Voided:
    reason: str


@singledispatch
def describe(event: object) -> str:
    raise TypeError(f"no description for {type(event).__name__}")


@describe.register
def _(event: Captured) -> str:
    return f"captured {event.minor}"


@describe.register
def _(event: Voided) -> str:
    return f"voided: {event.reason}"


print(describe(Captured(5000)), "|", describe(Voided("cancelled")))
```

Output:

```text
captured 5000 | voided: cancelled
```

`register` reads the type annotation of the argument. The classic Visitor does the same with *double dispatch*: each class has an `accept(visitor)` method that calls `visitor.visit_captured(self)`, so two method calls together select the code. You will still meet it in the standard library: `ast.NodeVisitor` calls `visit_FunctionDef`, `visit_Call` and so on for a parsed Python program. For a small closed set of types, a `match` statement is also fine.

### 3.11 Interpreter

**Problem.** Rules are written in a small language, and the program must evaluate them. The pattern represents each grammar rule as a class with an `evaluate` method, and a parsed text becomes a tree of these objects. The template engine of Django and the `re` module are interpreters. **You built one in C++** — say so (`projects/04_algebraic_and_systems.md`, Part 2). It's a concrete, unusual credential.

### 3.12 The section in one minute

| Pattern | In Python | Standard library or Django example |
|---|---|---|
| Strategy | a function parameter | `sorted(key=...)`, `PASSWORD_HASHERS` |
| Observer | a list of callables | Django signals |
| Command | a frozen dataclass plus a handler | Celery task arguments |
| State | a transition table | a status field with a guard |
| Template Method | a function with callables; inheritance for frameworks | `TestCase`, class-based views |
| Chain of Responsibility | nested functions | `MIDDLEWARE`, logging propagation |
| Iterator | generators | `for`, `QuerySet` |
| Mediator | an orchestrator | Step Functions (AWS) |
| Memento | a frozen snapshot | `SAVEPOINT` |
| Visitor | `singledispatch`, `match` | `ast.NodeVisitor` |
| Interpreter | a tree of objects with `evaluate` | Django templates |

---

## 4. Enterprise and distributed patterns

**These are the ones a *senior* gets asked about.** GoF is table stakes; these separate levels. They exist because of two facts that the GoF book does not discuss: data lives in a database, and a call to another machine can fail halfway.

### 4.1 Repository, Unit of Work and Identity Map

**Problem.** `cursor.execute("UPDATE payments ...")` appears inside the business rule. The rule can't be tested without a database, and nobody can say where a transaction begins and ends.

- A **Repository** looks like a collection of domain objects: `get(id)`, `add(payment)`. The SQL is hidden behind it. In tests, a repository with a dict inside replaces it.
- A **Unit of Work** is one business transaction. It opens the database transaction, offers the repositories, and at the end commits everything or nothing.
- An **Identity Map** is a dict inside the unit of work, from id to loaded object. If you ask for payment `p1` twice, you get the *same* object. Without it, two copies could be changed differently, and the last save would silently win.

```python
from __future__ import annotations

import sqlite3
from dataclasses import dataclass


@dataclass
class Payment:
    id: str
    captured: int


class PaymentRepository:
    def __init__(self, db: sqlite3.Connection) -> None:
        self._db = db
        self._loaded: dict[str, Payment] = {}          # the identity map

    def get(self, id: str) -> Payment:
        if id not in self._loaded:
            row = self._db.execute(
                "SELECT id, captured FROM payments WHERE id = ?", (id,)
            ).fetchone()
            if row is None:
                raise LookupError(id)
            self._loaded[id] = Payment(*row)
        return self._loaded[id]

    def flush(self) -> None:
        for p in self._loaded.values():
            self._db.execute("UPDATE payments SET captured = ? WHERE id = ?",
                             (p.captured, p.id))


class UnitOfWork:
    def __init__(self, db: sqlite3.Connection) -> None:
        self._db = db

    def __enter__(self) -> UnitOfWork:
        self.payments = PaymentRepository(self._db)
        return self

    def __exit__(self, exc_type: type[BaseException] | None, *rest: object) -> None:
        if exc_type is None:
            self.payments.flush()
            self._db.commit()
        else:
            self._db.rollback()


db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE payments (id TEXT PRIMARY KEY, captured INTEGER NOT NULL)")
db.execute("INSERT INTO payments VALUES ('p1', 0)")
db.commit()

with UnitOfWork(db) as uow:
    first, second = uow.payments.get("p1"), uow.payments.get("p1")
    first.captured = 6000
    print(first is second)

print(db.execute("SELECT captured FROM payments").fetchone())
```

Output:

```text
True
(6000,)
```

The caller changed a normal attribute and wrote no SQL. `flush` sent the change and `__exit__` committed it. Had the block raised an exception, `__exit__` would have rolled back. This is, in small, what SQLAlchemy's `Session` does: it is a unit of work with an identity map, and it sends only the objects that really changed. In Django, `transaction.atomic()` gives you the transaction part. There is no identity map, so two `Payment.objects.get(pk="p1")` calls return two different objects.

**When not to:** in a small Django app, a repository around the ORM mostly repeats the ORM. Add one when the domain has rules that you want to test without a database.

### 4.2 Data Mapper vs Active Record

The question is whether a domain object knows how to save itself.

| | Active Record | Data Mapper |
|---|---|---|
| Call | `payment.save()` | `session.add(payment); session.commit()` |
| Domain class | inherits from the ORM's base class | can be a plain class |
| Example | Django ORM | SQLAlchemy with imperative mapping |
| Strength | very fast to write; one class to understand | rules testable without a database; tables and objects can differ |
| Cost | rules and persistence change together | mapping code to write and maintain |

**The trade-off in one line:** Active Record is faster to write; Data Mapper keeps the domain clean. One precision about SQLAlchemy: it always works as a Data Mapper internally, but in its common *declarative* style your classes inherit from a mapped base class. Only *imperative* mapping, where the table is described elsewhere, keeps the domain class free of any SQLAlchemy import.

### 4.3 CQRS and Event Sourcing

**CQRS** (*Command Query Responsibility Segregation*) uses one model for changes and another one for reading. **The problem it solves:** the write side wants small, normalised, rule-protecting objects. The merchant dashboard wants one wide row per payment with names, fees and totals. One model serves one of them badly.

The smallest form is a command service for writes plus a plain SQL query for the dashboard, on the same database. A bigger form keeps a separate read table, a **materialized view or projection**: a precomputed answer that is updated from events. The price of the bigger form is *lag*. For a moment after a capture, the dashboard shows the old state, and the user interface must accept that.

**Event Sourcing** stores what happened instead of the current state. The state is a *fold*: start with zero and apply each event in order. `week5_architecture/02_ddd_tactical.md` §6 has a runnable example. You gain a complete history, and you can compute the state at any past moment. You pay with event formats that must stay readable for years, with projections for every query, and with *snapshots* (a saved state every N events, so that loading doesn't replay everything). An accounting ledger is the natural use. The two patterns are independent: you can have CQRS without event sourcing. Don't choose event sourcing only because you need an audit log; a history table is far cheaper.

### 4.4 Saga ⭐

**Problem.** An order needs a stock reservation, a payment and a shipment, in three services with three databases. No single transaction can cover them.

**The pattern** is a sequence of local transactions. Each step has a **compensating action** that undoes its business effect. If step 3 fails, the compensations of steps 2 and 1 run, in reverse order.

```text
reserve stock ──ok──► capture payment ──ok──► book shipment ──FAILS
      ▲                      ▲                      │
release stock ◄───── refund payment ◄───────────────┘
```

A compensation is not a rollback. The customer may see a charge and then a refund, and other requests could see the state in between. Compensations can also fail, so they must be safe to repeat and are retried until they succeed.

There are two ways to run a saga. With *orchestration*, one coordinator stores the progress and calls each step; the process is visible in one place. With *choreography*, each service reacts to the events of the previous one; there is no central component, but nobody sees the whole process. Beyond about three steps, orchestration is usually easier to operate. The code is in `week4_architecture/01_patterns_solid.md` §2.

### 4.5 Outbox and Inbox ⭐

**Problem: the dual write.** After a capture you must update the database *and* publish an event to a broker. These are two systems. A crash between the two leaves them different for ever:

```text
commit, then publish:  COMMIT ok ──✗ crash ── event never sent      (money moved, nobody informed)
publish, then commit:  event sent ──✗ crash ── ROLLBACK             (everybody informed, nothing happened)
```

**The Outbox pattern** writes the event into a table of the *same* database, in the *same* transaction as the state change. Now both are saved or neither. A separate process, the *relay*, reads unpublished rows, publishes them and marks them as sent.

```text
┌── one transaction ──────────┐
│ UPDATE payments ...         │        relay            broker ──► consumers
│ INSERT INTO outbox ...      │ ──► reads rows ──► publishes ──► marks row as sent
└─────────────────────────────┘
```

If the relay crashes after publishing and before marking, it will publish the same row again. Delivery is therefore *at least once*, and consumers will see duplicates. That is what the **Inbox** (or dedup table) is for: the consumer inserts the event id into a table with a unique constraint, in the same transaction as its own change. If the insert finds the id already present, the event was handled before and is skipped. Exercise 5 builds an outbox. The deeper explanation is in `foundations/06_distributed_systems.md` §5.

### 4.6 Circuit Breaker, Retry, Bulkhead, Timeout ⭐

**Problem.** The acquirer becomes slow. Each capture waits 30 seconds, all your worker threads are waiting, and now the health check and the product pages fail too. One slow dependency has stopped the whole service.

| Pattern | What it does | Without it |
|---|---|---|
| **Timeout** | gives up after a limit | a thread waits for ever |
| **Retry** with backoff and jitter | repeats after a growing pause (1 s, 2 s, 4 s) plus a random part, so that clients don't all return at the same moment | short failures reach the user; or, without pauses, retries keep the dependency down |
| **Circuit breaker** | after N failures, refuses calls immediately for a while | every request pays the full timeout |
| **Bulkhead** | gives each dependency its own limited resources, e.g. at most 10 concurrent acquirer calls | one dependency consumes all threads |

A circuit breaker has three states. **Closed** is normal: calls pass and failures are counted. **Open:** calls fail at once, without touching the network. After a reset time it becomes **half-open:** one trial call may pass. If it succeeds, the breaker closes; if it fails, it opens again. (The words come from electricity: a *closed* circuit lets current flow.) Exercise 4 implements one.

What should happen while it is open depends on the operation. A product page can show old data. A capture should be queued or refused clearly. It must never be reported as successful.

### 4.7 Strangler Fig — know this one properly

**Problem.** The old system earns the money, nobody understands it completely, and it must be replaced.

> "Named after the fig that grows around a host tree and eventually replaces it. You put a facade, usually a proxy or router, in front of the legacy system, then route one capability at a time to new implementations. The legacy system shrinks until it can be removed.
>
> Why it beats a rewrite: a big-bang rewrite means a long period with no delivered value, a feature freeze on the old system that nobody actually honours, and a single terrifying cutover. Strangler gives you incremental value, reversible steps, and a real rollback at every stage: you flip the route back. The cost is running both systems and keeping data consistent between them during the migration, which is genuinely hard and is the part people underestimate."

```text
step 0   client ──► router ──► legacy (everything)
step 1   client ──► router ──► legacy
                      └──────► new: GET /receipts      (read only, easy to compare)
step 2   client ──► router ──► legacy
                      ├──────► new: receipts
                      └──────► new: refunds, 5 % of merchants, then 50 %, then 100 %
step 3   client ──► router ──► new (everything)        legacy switched off
```

**How to choose the first slice:** small, few connections to the rest, and read-only if possible. A read can run in *shadow mode*: the router sends the request to both systems, returns the legacy answer, and logs every difference. When the differences are gone, you switch.

**The hard part is the data.** Decide for each table which system is allowed to write it, and have only one writer at a time. The other system gets a copy, through events or change data capture (reading the database's log of changes). Letting both systems write the same table creates two sets of rules for the same data, and that is where migrations fail. Rollback has the same condition: flipping the route back works only if the legacy system has the data that was written meanwhile.

### 4.8 The smaller ones, in one paragraph each

**Anticorruption Layer (ACL) ⭐.** An adapter protects you from a foreign *interface*; an ACL protects you from a foreign *model*. It is a layer, often with several adapters and mappers, where the other system's concepts are translated to yours, so that its words never appear in your domain. `week5_architecture/01_ddd_strategic.md` §5 has the full treatment.

**Sidecar and Ambassador.** A sidecar is a helper process that runs beside your application, for example in the same Kubernetes pod, and does technical work: encryption between services, metrics, log shipping. An ambassador is a sidecar that handles *outgoing* calls: the app talks to localhost, and the ambassador adds retries and routing. A *service mesh* (Istio, Linkerd) provides such proxies for all services. It is useful when services are written in many languages. With only Python services, a shared library is cheaper.

**Backends for Frontends (BFF).** The mobile app needs little data in one call, and the web dashboard needs a lot. Instead of one API that serves both badly, each client type gets its own thin backend.

**Leader Election.** Three replicas run, but only one may start the nightly settlement. They compete for a *lease*, a lock that expires after some seconds unless it is renewed. If the leader dies, the lease expires and another replica takes over. A paused old leader can still believe it is the leader, so the work should also be protected, for example with a unique constraint on `(job, date)`.

**Competing Consumers.** Several workers read from one queue, and each message goes to one of them. More workers give more throughput. The price is order: two messages about the same payment can be processed at the same time by different workers.

**Claim Check.** Brokers limit the message size, and big messages are slow. You store the 20 MB settlement file in object storage (such as S3) and send only its key through the queue, like the ticket you get for your coat at the theatre.

### 4.9 The overview table

| Pattern | Problem it solves |
|---|---|
| **Repository** ⭐ | Abstract persistence behind a collection interface |
| **Unit of Work** ⭐ | Group operations into one atomic business transaction |
| **Data Mapper vs Active Record** | Mapper keeps the domain ignorant of persistence; Active Record couples them |
| **Identity Map** | One in-memory instance per identity within a transaction |
| **CQRS** ⭐ | Separate read and write models |
| **Event Sourcing** | Events are the source of truth; state is a fold |
| **Saga** ⭐ | Business transaction across services via compensating actions |
| **Outbox** ⭐ | Atomically persist state + event, relay after |
| **Inbox / dedup table** | Idempotent consumption |
| **Anticorruption Layer** ⭐ | Protect your model from a foreign one |
| **Strangler Fig** ⭐ | Incrementally replace a legacy system |
| **Circuit Breaker / Retry / Bulkhead / Timeout** ⭐ | Keep one failing dependency from stopping everything |
| **Sidecar / Ambassador** | Cross-cutting concerns beside the app (service mesh) |
| **Backends for Frontends** | A tailored API per client type |
| **Leader Election** | One active coordinator among replicas |
| **Materialized View / Projection** | Precomputed read model |
| **Competing Consumers** | Scale processing by adding workers to a queue |
| **Claim Check** | Put a large payload in storage, pass a reference through the queue |

---

## 5. Anti-patterns — name these

An anti-pattern is a solution that looks reasonable, is common, and causes known damage. The name is useful in a review: "this is primitive obsession" starts a shorter discussion than "I don't like these strings".

| Anti-pattern | Symptom | First step out |
|---|---|---|
| **God Object / Blob** | One class knows and does everything; every change touches it | Extract the part that changes most often |
| **Anemic Domain Model** | Classes with only data, plus service classes with all the rules: procedural code in OO clothing | Move one rule into the class whose data it checks |
| **Big Ball of Mud** | No discernible structure; everything imports everything | Draw one boundary and enforce it in CI |
| **Spaghetti / Lasagna** | Tangled control flow / too many layers that only forward calls | Straighten one path / delete a layer that adds nothing |
| **Golden Hammer** | One favoured tool applied to every problem | Ask what the second-best option would be, and why not |
| **Premature optimisation** | Complexity added without a measurement | Profile first |
| **Speculative generality** | Abstractions for requirements that never arrive | Inline the abstraction that has one implementation |
| **Primitive obsession** | Strings and ints where value objects belong | Introduce `Money`, `MerchantId` |
| **Shotgun surgery** | One change touches many modules | Move together what changes together |
| **Distributed monolith** ⭐ | Microservices that must be deployed together | Merge them, or fix the boundary |
| **Poltergeist** | Classes that exist only to call another class | Call the other class directly |
| **Magic strings/numbers** | `if rc == "51"` with no name | Name it with an `Enum` or a constant |

**The Rule of Three connects patterns and anti-patterns.** Write the first case directly. Tolerate the second, even if it repeats some code. Extract the abstraction with the third, because only then can you see what really varies and what stays the same. A pattern introduced before that is a guess about the future. If the guess is wrong, you have to maintain a wrong abstraction, which is harder to remove than duplicated lines. The exception is a boundary you know you need for tests or for an external system: one real adapter plus one fake already justifies a port.

**The distributed monolith is worth emphasising.** Say this:

> "It's the failure mode of microservices done for the wrong reason, and the worst outcome, because you pay the distribution costs and get no independence. The tells are: a release train where services must ship together, shared database tables across services, and synchronous call chains three deep. You've taken on network latency, partial failure and distributed debugging, and gained nothing, because you can't deploy or scale any piece independently. That's why I care so much about getting bounded contexts right before splitting anything."

The call chain also costs availability. If A calls B, B calls C and C calls D, and each of the four works 99.9% of the time independently, the whole chain works 0.999⁴ ≈ 99.6% of the time. That is about 35 hours of failure per year instead of about 9.

---

## 6. 🎯 The interview answers

**Q: "What design patterns do you use?"**

> "I try to treat patterns as vocabulary for solutions I've arrived at, rather than a catalogue I apply upfront. Pattern-first design is how you get an `AbstractSingletonProxyFactoryBean`.
>
> The ones I use constantly: **Adapter** and **Repository**, because dependency inversion at the integration and persistence boundaries is what makes a domain testable. **Strategy**, though in Python that's usually just passing a function. **State**, for anything with a lifecycle, payment status especially, because an explicit transition table puts every legal move in one place and refuses the rest. And **Command**, which is what my application-layer DTOs are.
>
> At the distributed level: **Saga** and **Outbox**, because I normally don't have one ACID transaction across services, and those two are how you get a correct result anyway. **Anticorruption Layer** for third-party integrations; that's literally what the vendor-agnostic middleware I built at Headcount365 was. And the resilience set: circuit breaker, retry with jitter, bulkhead.
>
> The Python-specific caveat is that several GoF patterns exist to route around limitations Python doesn't have. Singleton is a module. Strategy is a first-class function. Iterator is a protocol. Visitor is `singledispatch`. Writing the Java versions of those in Python is a code smell rather than good design."

(`AbstractSingletonProxyFactoryBean` is a real class of the Java framework Spring, and a popular joke about too many patterns in one name.)

If they continue with "give me an example", choose **State** or **Outbox**. For both you can name the bug that appears without the pattern: a void after a capture, and a captured payment that nobody was told about.

**Q: "Which patterns are overused?"**

> "Singleton, because it's global state and it makes substitution in tests harder. Abstract Factory, when a dict would do. And inheritance-based Template Method, where passing a function is simpler. The general failure is applying a pattern before you have the problem it solves. The indirection is a real, permanent cost and the flexibility is hypothetical."

**Q: "Difference between Adapter, Facade, and Proxy?"**

> "Similar structure, three different intentions. An adapter converts an interface into the one my code expects. A facade gives a simple entry point over several objects. A proxy keeps the same interface and controls access: lazy loading, permissions, or a remote call. For example, my acquirer client is an adapter, my application service is a facade, and a Django foreign key is a lazy proxy, which is also why N+1 queries are so easy to write."

**Q: "Would you use the Decorator pattern or Python's decorator syntax for retries?"**

> "For one function with a fixed policy, the syntax. For an adapter behind a port, the object version, because I choose the stack at the composition root: production gets breaker, retry and metrics, and a test gets the bare fake. I also check that the operation is safe to repeat. A retried capture without an idempotency key is a double charge waiting to happen."

---

## 7. Today's exercise

**Setup.** Make an empty folder with `pay.py` (from the introduction) and `lifecycle.py` (from §3.4). Everything uses only the standard library, except exercise 3, which uses pytest. Run a file with `uv run python <file>`. Try each exercise before you open its solution. About 2.5 hours in total; exercises 3 to 5 are the most useful for interviews.

- [ ] **1. Decorator stack (25 min).** Implement the **object-style Decorator** on `AcquirerGateway`: `Instrumented(Retrying(Http()))`, with a fake in place of the HTTP client. Confirm that no wrapped class changed. Then answer: what would go wrong with a `Caching` layer around `request_capture`, and for which method would caching be right?
- [ ] **2. Registry (10 min).** Replace this selection with a **registry** (Factory + Open/Closed): `if name == "visanet": fee_bps = 310 elif name == "redeban": fee_bps = 250 else: raise ValueError(name)`.
- [ ] **3. State (25 min).** Using `lifecycle.py`, write a test asserting that every illegal transition raises. Generate the pairs; don't type them. How many are there?
- [ ] **4. Circuit Breaker (35 min).** Wrap the gateway: closed, open and half-open, with a failure threshold and a reset timeout. Pass the clock in as a function so that the test does not sleep.
- [ ] **5. Outbox (35 min).** With `sqlite3`: write the event row in the same transaction as the payment change, and a relay function that drains and publishes. Then simulate a relay crash between publishing and marking.
- [ ] **6. Strangler Fig (20 min).** Sketch a plan for one legacy component you know: what's the facade, what's the first slice, who writes the data, how do you roll back?

<details markdown="1">
<summary><strong>Solutions 1 and 2</strong></summary>

**1.** The code is in §2.2. You are done when the last lines there print your counters and `FakeGateway` is unchanged. A cache around `request_capture` answers a second call from memory. If its key is `(ref, amount)`, a legitimate second partial capture of the same amount is skipped, and the merchant is not paid for it. Caching is right for a read with no effect, such as `issuer_country(card_prefix)`.

**2.**

```python
FEE_BPS: dict[str, int] = {"visanet": 310, "redeban": 250}


def fee_bps(name: str) -> int:
    try:
        return FEE_BPS[name]
    except KeyError:
        raise ValueError(f"unknown acquirer {name!r}") from None


print(fee_bps("redeban"))
```

Output:

```text
250
```

Here even the classes disappeared, because only the *data* differed. That is a frequent result when you look closely at an `if/elif` chain.

</details>

<details markdown="1">
<summary><strong>Solution 3: every illegal transition</strong></summary>

```python
# test_lifecycle.py
from itertools import product

import pytest

from lifecycle import LEGAL, IllegalTransition, Payment, PaymentStatus

EXPECTED = {("authorized", "captured"), ("authorized", "voided"),
            ("captured", "settled"), ("settled", "refunded")}
ILLEGAL = [(a, b) for a, b in product(PaymentStatus, repeat=2)
           if (a.value, b.value) not in EXPECTED]


def test_the_table_is_what_we_agreed() -> None:
    actual = {(a.value, b.value) for a, targets in LEGAL.items() for b in targets}
    assert actual == EXPECTED


def test_every_illegal_transition_raises() -> None:
    assert len(ILLEGAL) == 21
    for start, target in ILLEGAL:
        payment = Payment()
        payment._status = start                 # test only: jump to the start state
        with pytest.raises(IllegalTransition):
            payment.transition_to(target)
```

Run `uv run --with pytest pytest -q`. Expected: `2 passed`. (`--with pytest` installs pytest for this run only.)

Five statuses give 5 × 5 = 25 pairs, 4 are legal, so 21 must raise. That includes "captured to captured". The expected pairs are written a second time in the test on purpose. If the test computed them from `LEGAL`, a wrong table would be compared with itself and always pass. Drill D5.6 in `practice/U05_architecture_depth.md` does this with a bigger state machine.

</details>

<details markdown="1">
<summary><strong>Solution 4: circuit breaker</strong></summary>

```python
from collections.abc import Callable

from pay import AcquirerGateway, CaptureOutcome, Currency, FakeGateway, Money


class CircuitOpen(Exception):
    pass


class CircuitBreakingGateway:
    def __init__(self, inner: AcquirerGateway, clock: Callable[[], float],
                 threshold: int = 3, reset_after: float = 30.0) -> None:
        self._inner = inner
        self._clock = clock
        self._threshold = threshold
        self._reset_after = reset_after
        self._failures = 0
        self._opened_at: float | None = None

    @property
    def state(self) -> str:
        if self._opened_at is None:
            return "closed"
        waited = self._clock() - self._opened_at
        return "half-open" if waited >= self._reset_after else "open"

    def request_capture(self, ref: str, amount: Money, key: str) -> CaptureOutcome:
        if self.state == "open":
            raise CircuitOpen("acquirer calls are paused")
        try:
            outcome = self._inner.request_capture(ref, amount, key)
        except TimeoutError:
            self._failures += 1
            if self._failures >= self._threshold:
                self._opened_at = self._clock()       # open, or open again
            raise
        self._failures = 0
        self._opened_at = None
        return outcome


now = 0.0
acquirer = FakeGateway(failures=4)
breaker = CircuitBreakingGateway(acquirer, clock=lambda: now)

for moment in (0.0, 1.0, 2.0, 3.0, 33.0, 34.0, 64.0):
    now = moment
    before = breaker.state
    try:
        breaker.request_capture("p1", Money(5000, Currency.CHF), "key-1")
        result = "approved"
    except (TimeoutError, CircuitOpen) as error:
        result = type(error).__name__
    print(f"t={moment:>4} {before:<9} {result:<12} -> {breaker.state:<6} calls={acquirer.calls}")
```

Output:

```text
t= 0.0 closed    TimeoutError -> closed calls=1
t= 1.0 closed    TimeoutError -> closed calls=2
t= 2.0 closed    TimeoutError -> open   calls=3
t= 3.0 open      CircuitOpen  -> open   calls=3
t=33.0 half-open TimeoutError -> open   calls=4
t=34.0 open      CircuitOpen  -> open   calls=4
t=64.0 half-open approved     -> closed calls=5
```

Read the `calls` column. While the circuit is open, the acquirer receives nothing. At t=33 one trial call fails, so the circuit opens again at once. At t=64 the trial succeeds and the circuit closes.

Three things a real one adds: a lock, so that only *one* thread makes the trial call; counting failures within a time window; and counting only technical failures. A declined card is a normal answer and must never open the circuit. In a stack, put the breaker *outside* the retry and it counts failed operations. If you put it inside, tell the retry not to repeat on `CircuitOpen`.

</details>

<details markdown="1">
<summary><strong>Solution 5: outbox and relay</strong></summary>

```python
import json
import sqlite3
from collections.abc import Callable

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE payments (id TEXT PRIMARY KEY, status TEXT NOT NULL);
CREATE TABLE outbox (
    id INTEGER PRIMARY KEY, payload TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0
);
INSERT INTO payments VALUES ('p1', 'authorized');
""")


def capture(payment_id: str) -> None:
    with db:                                     # one transaction for both statements
        db.execute("UPDATE payments SET status = 'captured' WHERE id = ?", (payment_id,))
        db.execute("INSERT INTO outbox (payload) VALUES (?)",
                   (json.dumps({"type": "PaymentCaptured", "id": payment_id}),))


def relay(publish: Callable[[int, str], None], crash_before_mark: bool = False) -> None:
    rows = db.execute("SELECT id, payload FROM outbox WHERE sent = 0 ORDER BY id").fetchall()
    for event_id, payload in rows:
        publish(event_id, payload)
        if crash_before_mark:
            raise RuntimeError("relay crashed")
        with db:
            db.execute("UPDATE outbox SET sent = 1 WHERE id = ?", (event_id,))


seen: set[int] = set()                           # the consumer's inbox


def consumer(event_id: int, payload: str) -> None:
    if event_id in seen:
        print("duplicate ignored:", event_id)
        return
    seen.add(event_id)
    print("handled:", payload)


capture("p1")
try:
    relay(consumer, crash_before_mark=True)
except RuntimeError as error:
    print(error)
relay(consumer)
relay(consumer)
```

Output:

```text
handled: {"type": "PaymentCaptured", "id": "p1"}
relay crashed
duplicate ignored: 1
```

`with db:` commits if the block succeeds and rolls back if it raises. The first relay run published and then crashed before it marked the row. The second run published again and the consumer recognised the id. The third run found nothing to do. In a real consumer, `seen` is a table with a unique constraint. With several relay processes on PostgreSQL, add `FOR UPDATE SKIP LOCKED` to the `SELECT`: each relay locks the rows it takes, and the others skip locked rows.

</details>

<details markdown="1">
<summary><strong>Model answer 6: a strangler plan</strong></summary>

An invented example; replace it with a component you really know. *Legacy:* a PHP application that creates receipts, refunds and reports.

- **Facade:** the existing nginx reverse proxy. One `location` block per route decides which system answers.
- **First slice:** `GET /receipts/{id}`. It is read-only and has one table. Two weeks in shadow mode, with differences logged.
- **Data:** the legacy system stays the only writer of `payments`. The new service reads a copy that is updated by change data capture. Refunds move later, and at that moment the new service becomes the only writer of `refunds`.
- **Rollback:** change the route and reload nginx, under a minute. For refunds, the new service also sends each refund back to the legacy table until step 3, so the legacy system can take over again.
- **Finished when:** the legacy route has had no traffic for 30 days, its code is deleted, and the server is off. Without this line, both systems run for ever.

</details>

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
13. You stack metrics and retry around a gateway. What changes if you swap them?
14. What are the three states of a circuit breaker, and what must not count as a failure?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** They are shared names for known solutions, with known costs. "Put a circuit breaker here" replaces a long explanation. They are not a list to apply at the start of a design.

**2.** Singleton: a module attribute, or an object created once and injected. Strategy: a function. Factory: a dict from name to class, or a `classmethod`. Iterator: `for` and generators. Visitor: `functools.singledispatch` or `match`. Template Method: often a function that takes callables. Builder: keyword-only arguments, for the simple cases. The ideas remain; the class structures are not needed.

**3.** Adapter converts an interface into the one the client expects. Facade offers a simple entry point over several objects. Proxy has the same interface as the real object and controls access to it (lazy, remote, permissions, cache).

**4.** It is global state. It hides dependencies, tests influence each other, and substituting it needs patching. It is also only one per process. Alternative: create the object once at the composition root and pass it in; a module-level object is fine for read-only settings.

**5.** When it has several methods that belong together, or its own changing state. Then define a `Protocol`. A closure is enough for fixed parameters.

**6.** All legal moves are in one table that people can read and a test can enumerate. One guard checks every change. Without it, each method checks a part of the lifecycle and one check is eventually forgotten. The database update still needs its own guard against concurrent requests.

**7.** Active Record objects save themselves (Django): fast to write, but rules and tables are tied together. Data Mapper keeps mapping outside the domain class (SQLAlchemy): testable rules and independent schemas, but more code.

**8.** The dual write: a state change in the database and an event to a broker can't be made atomic together, so a crash between them loses or invents an event. The outbox stores the event in the same database transaction. It gives at-least-once delivery, so consumers must handle duplicates.

**9.** A router in front of the legacy system moves one capability at a time to the new one. It gives early value, small reversible steps and no single big cutover. The hardest part is the data: one writer per table, and keeping both sides consistent until the end.

**10.** Services that can't be deployed independently. The tells: they are released together, they share database tables, and requests pass through long synchronous call chains.

**11.** Any five from §5, for example: God Object (one class in every change), anemic model (data classes plus service classes with all rules), primitive obsession (amounts as floats, currencies as strings), shotgun surgery (one change, many modules), golden hammer (one tool for everything).

**12.** It says when to introduce one: with the third similar case, when you can see what varies. Earlier, the abstraction is a guess, and a wrong one is more expensive than repeated code.

**13.** Metrics outside the retry count operations, as the user sees them. Metrics inside count attempts, as the acquirer sees them. With two timeouts and then a success, the first shows 1 success; the second shows 2 errors and 1 success.

**14.** Closed (calls pass), open (calls fail at once), half-open (one trial call). Business answers, such as a declined card, must not count: they prove that the dependency works.

</details>

**Tomorrow: architecture practices — ADRs, quality attributes, trade-off analysis, and how you actually make and defend decisions.**
