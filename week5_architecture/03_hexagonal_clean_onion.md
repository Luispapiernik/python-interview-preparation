# Day 31 — Hexagonal, Clean, and Onion Architecture

> **Your CV claims Hexagonal Architecture at two companies and Clean Architecture at a third.** Expect "what's the difference?" It is the natural probe, and most candidates can't answer it, because the honest answer is "very little". That sounds evasive unless you can say *why* they are similar.

This chapter builds one use case in full (capturing a payment) and then uses it to answer the comparison questions. You need the DDD vocabulary from `week5_architecture/02_ddd_tactical.md`. The three words used most:

- **Domain**: the business and its rules. "You cannot capture more than was authorized" is a domain rule. It would be true on paper, without computers.
- **Aggregate**: a group of objects that is loaded, checked and saved as one unit, through one main object. Here it is `Payment` with its captures.
- **Authorize / capture**: a card payment has two steps. The *authorization* reserves an amount on the customer's card. The *capture* asks for the money. The **acquirer** is the bank-side company that receives both requests.

---

## 1. The one idea underneath all three

### 1.1 The problem: rules welded to technology

This is how a capture endpoint often looks after one year. It is a sketch, so you don't need to run it:

```python
import boto3
import requests
from fastapi import FastAPI, HTTPException

app = FastAPI()


@app.post("/payments/{payment_id}/captures")
def capture(payment_id: str, amount: int) -> dict[str, str]:
    row = db.execute("SELECT authorized, captured, ref FROM payment WHERE id = %s", (payment_id,)).fetchone()
    if row.captured + amount > row.authorized:                       # the only business rule
        raise HTTPException(409, "over capture")
    answer = requests.post(ACQUIRER_URL, json={"op": "CAP", "ref": row.ref, "amt": amount})
    if answer.json()["rc"] != "00":
        raise HTTPException(402, "declined")
    db.execute("UPDATE payment SET captured = captured + %s WHERE id = %s", (amount, payment_id))
    boto3.client("sns").publish(TopicArn=TOPIC, Message=payment_id)
    return {"status": "captured"}
```

It works. Now three ordinary requests arrive:

1. "Captures should also come from a nightly file, not only over HTTP." The rule is inside an HTTP handler, so the batch job must either copy it or send HTTP requests to its own service.
2. "Add a test for over-capture." The test needs a database, because the rule sits between two SQL statements. The success path also needs a fake acquirer server and a fake AWS.
3. "We change to an acquirer with a different API." You edit the function that contains the business rule, although the rule did not change.

One business line is surrounded by four technologies: FastAPI, SQL, HTTP and AWS SNS (Amazon's notification service, reached through the `boto3` library). Such technical parts are called **infrastructure**.

### 1.2 The idea: dependencies point inward

**All three architectures are the same insight with different diagrams:**

> **Dependencies point inward, toward the domain. The domain depends on nothing.**

Everything else (hexagons, circles, layer names) is presentation.

"Dependency" has an exact meaning here. Module A has a **source-code dependency** on module B if A mentions a name from B, which in Python means that A imports B. It does not mean "A calls B when the program runs". The two can point in opposite directions, and that is the whole trick:

```text
When the program RUNS:    PaymentApplicationService ──calls──►  SqlitePaymentRepository

In the SOURCE CODE:       application/services.py ──imports──►  domain/ports.py  (PaymentRepository)
                                                                      ▲
                          infrastructure/persistence/repository.py ───┘  written to fit that interface
```

The application calls an interface. The interface belongs to the inside. The database code outside is written to fit it. This is the Dependency Inversion Principle, and `week5_architecture/04_solid_deep.md` teaches it separately.

"Depends on nothing" means nothing of *yours* that is further out, and no framework or driver. The standard library's `dataclasses`, `datetime` and `enum` are fine. `sqlite3` and `urllib` are not, although they are in the standard library, because they do input/output (I/O).

**Why it's the right idea:** infrastructure changes for reasons that have nothing to do with your business. You switch from Postgres to DynamoDB, from REST to gRPC, from Celery to SQS. If your domain imports `boto3`, every one of those can become a domain change. Invert the dependency, and the domain file stays closed.

A fair objection is "we never change the database". Often true. The payoff you collect every day is a different one: the tests already swap the database, on every run, for an in-memory version.

### 1.3 Three concrete tests

How do you know whether you've achieved it?

1. Can you unit-test the domain with **no database, no network, no mocking library**?
2. Can you swap Postgres for an in-memory store **without touching a domain file**?
3. Does this command print **nothing**?

```bash
grep -rnE "^\s*(from|import) (boto3|sqlalchemy|fastapi|requests|httpx|sqlite3)" src/domain/
```

`grep` searches text. `-r` searches the folder recursively, `-n` prints line numbers, and `-E` enables the `(a|b)` syntax. The pattern matches lines that begin with an import of one of those libraries. No output means that no domain file imports them.

> 🎯 **That third test is a great thing to say out loud.** "The way I check whether a hexagonal refactoring actually worked is `grep`: if the domain package imports any infrastructure library, the architecture is aspirational. It's a check you can put in CI as an import-linter rule, which turns the architecture from a convention people forget into a build failure."

(CI, continuous integration, is the server that runs your checks on every push. §4.5 shows the rule.)

---

## 2. Hexagonal (Ports and Adapters) — Alistair Cockburn, 2005

### 2.1 The picture

Cockburn's goal was an application that works without its user interface and without its database, so that automated tests can drive it. In his drawing the application is in the middle and everything technical is around it:

```text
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

The vertical arrows show who calls whom at runtime. (REST API: the HTTP interface. CLI: a command-line program. SQS worker: a process that reads messages from an Amazon queue.)

One detail for precision: Cockburn's article only separates inside from outside. The two inner boxes (application services around a domain model) come from DDD, and almost everybody draws them together today.

### 2.2 The vocabulary

**Get this precise, it's the differentiator:**

| Term | Meaning | In our example |
|---|---|---|
| **Port** | An **interface** defined by the application. A contract, not an implementation. | `PaymentRepository`, `AcquirerGateway`, `PaymentUseCases` |
| **Adapter** | An **implementation** of a port, or a translator that drives one. | `SqlitePaymentRepository`, the FastAPI route |
| **Driving / primary** | The outside **calls in**: HTTP handler, CLI, message consumer, test | The route calls `capture_payment()` |
| **Driven / secondary** | The application **calls out**: database, queue, external API, clock | The service calls `request_capture()` |

To classify something, ask **who starts the conversation**. A queue can be on both sides: a consumer that receives messages and calls your use case is driving; a publisher that your code calls is driven.

**The critical asymmetry**, and the thing most people get wrong:

- **Driving ports** are implemented *by the application* and *called by* adapters.
- **Driven ports** are defined *by the application* and *implemented by* adapters.

The application defines both kinds. The difference is who implements them. In Python the driving port is often not written as a separate `Protocol`, because the application service has only one implementation. Its public methods are then the port. We write it below so that you can see it.

### 2.3 Why a hexagon

> "The shape isn't about six sides. Cockburn drew a polygon rather than a layered stack specifically to break the mental habit that there's a 'top' (UI) and a 'bottom' (database). In ports and adapters, the HTTP API and the Postgres repository are **symmetric**: both are just adapters, neither is more fundamental. The database isn't the foundation of your application; it's a detail you happen to have plugged in."

The polygon also leaves room to draw several ports. Cockburn himself expected few of them, about two to four per application, each named after a *purpose* ("obtain money", "store payments") and not after a technology ("HTTP port", "SQL port").

### 2.4 The section in one minute

The application is inside; technology is outside. Ports are interfaces that the inside owns. Adapters connect ports to technology. Driving adapters call the application; driven adapters are called by it. The application implements its driving ports, and adapters implement the driven ports. The hexagon means "many equal sides", not "six".

---

## 3. A complete worked example

The use case: **capture an amount of an authorized payment**. The business rules are:

- Captures may be partial, but together they never exceed the authorized amount.
- An authorization expires after 7 days (an example value).
- If the client repeats a request with the same **idempotency key** (a unique text that the client creates for one intended action), the money is taken once and the client gets the same answer.

All the code is here, and it runs. For the database we use `sqlite3`, because it is included in Python. §7 tells you how to put it on your machine.

### 3.1 The folders

Directory structure first, because this *is* the architecture:

```text
src/
├── domain/                       # no framework, no driver, no I/O. Pure Python.
│   ├── model/
│   │   ├── money.py              # Money value object
│   │   └── payment.py            # Payment aggregate
│   ├── errors.py                 # OverCapture, PaymentNotFound, ...
│   ├── events.py                 # PaymentCaptured
│   └── ports.py                  # ← driven ports (interfaces the domain needs)
├── application/                  # orchestration; depends only on domain
│   ├── commands.py               # CapturePayment, CaptureResult (DTOs)
│   ├── ports.py                  # ← driving port + the transaction port
│   └── services.py               # PaymentApplicationService
├── infrastructure/               # ALL the messy stuff. Imports the inside.
│   ├── persistence/repository.py # SQL
│   ├── acquirer/http_client.py   # HTTP
│   └── clock.py
└── entrypoints/                  # driving adapters
    ├── wiring.py                 # composition root
    ├── api/routes.py             # FastAPI
    └── cli.py
tests/
├── fakes.py                      # in-memory adapters
├── test_capture.py
└── test_repository_contract.py
```

The package is called `src` to match the project in `week5_architecture/07_refactoring_project.md`. In a real service, name it after the business (`payments`).

### 3.2 The domain: errors, money, events

A business refusal gets its own exception type, so that callers can tell them apart without reading message texts. The common base class lets an adapter catch all of them at once.

```python
# src/domain/errors.py
class DomainError(Exception):
    """Base class: every business refusal inherits from it."""


class InvalidAmount(DomainError): ...
class OverCapture(DomainError): ...
class AuthorizationExpired(DomainError): ...
class IdempotencyConflict(DomainError): ...
class PaymentNotFound(DomainError): ...
class ConcurrentUpdate(DomainError): ...
```

`Money` is a **value object**: it has no identity, two equal amounts are interchangeable, and it cannot change. It stores the amount in the smallest unit (rappen or cents) as an integer, so there is no floating-point rounding.

```python
# src/domain/model/money.py
from dataclasses import dataclass
from enum import Enum

from src.domain.errors import InvalidAmount


class Currency(str, Enum):
    CHF = "CHF"
    EUR = "EUR"


@dataclass(frozen=True, slots=True)
class Money:
    amount_minor: int                       # 10_000 means CHF 100.00
    currency: Currency

    def __add__(self, other: "Money") -> "Money":
        if self.currency is not other.currency:
            raise InvalidAmount(f"cannot add {other.currency.value} to {self.currency.value}")
        return Money(self.amount_minor + other.amount_minor, self.currency)

    def exceeds(self, other: "Money") -> bool:
        if self.currency is not other.currency:
            raise InvalidAmount(f"cannot compare {self.currency.value} with {other.currency.value}")
        return self.amount_minor > other.amount_minor

    def __str__(self) -> str:
        return f"{self.currency.value} {self.amount_minor // 100}.{self.amount_minor % 100:02d}"
```

`frozen=True` forbids assignment to the fields. `slots=True` forbids new attributes and saves memory. The two operations refuse to mix currencies, so no other file has to check that.

A **domain event** is a record that something happened, named in the past tense:

```python
# src/domain/events.py
from dataclasses import dataclass
from datetime import datetime

from src.domain.model.money import Money


@dataclass(frozen=True, slots=True)
class PaymentCaptured:
    payment_id: str
    amount: Money
    occurred_at: datetime


DomainEvent = PaymentCaptured                       # becomes a union when a second event exists
```

### 3.3 The aggregate: where the rules are

```python
# src/domain/model/payment.py
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from enum import Enum
from typing import NewType

from src.domain.errors import AuthorizationExpired, IdempotencyConflict, InvalidAmount, OverCapture
from src.domain.events import DomainEvent, PaymentCaptured
from src.domain.model.money import Money

PaymentId = NewType("PaymentId", str)
AUTHORIZATION_VALIDITY = timedelta(days=7)          # example value; the real one is in the contract


class CaptureStatus(str, Enum):
    PENDING = "pending"                             # asked, answer not known yet
    APPROVED = "approved"
    DECLINED = "declined"


@dataclass(frozen=True, slots=True)
class Capture:
    key: str                                        # the idempotency key identifies the capture
    amount: Money
    status: CaptureStatus


class Payment:
    """Aggregate root. Invariant: open and approved captures never exceed the authorization."""

    def __init__(self, id: PaymentId, auth_ref: str, authorized: Money, authorized_at: datetime,
                 captures: tuple[Capture, ...] = (), version: int = 0) -> None:
        self.id = id
        self.auth_ref = auth_ref                    # the acquirer's reference for the authorization
        self.authorized = authorized
        self.authorized_at = authorized_at
        self.version = version                      # for optimistic locking, see the repository
        self._captures = {c.key: c for c in captures}
        self._events: list[DomainEvent] = []

    def begin_capture(self, key: str, amount: Money, now: datetime) -> Capture:
        existing = self._captures.get(key)
        if existing is not None:                    # a retry of the same request
            if existing.amount != amount:
                raise IdempotencyConflict(f"key {key} was already used for {existing.amount}")
            return existing
        if amount.amount_minor <= 0:
            raise InvalidAmount("a capture must be positive")
        if now > self.authorized_at + AUTHORIZATION_VALIDITY:
            raise AuthorizationExpired(f"authorized at {self.authorized_at:%Y-%m-%d}")
        if (self.reserved_total + amount).exceeds(self.authorized):
            raise OverCapture(f"{amount} on top of {self.reserved_total} exceeds {self.authorized}")
        capture = Capture(key, amount, CaptureStatus.PENDING)
        self._captures[key] = capture
        return capture

    def complete_capture(self, key: str, approved: bool, now: datetime) -> Capture:
        capture = self._captures[key]
        if capture.status is not CaptureStatus.PENDING:
            return capture                          # somebody else already recorded the answer
        status = CaptureStatus.APPROVED if approved else CaptureStatus.DECLINED
        capture = replace(capture, status=status)
        self._captures[key] = capture
        if approved:
            self._events.append(PaymentCaptured(self.id, capture.amount, now))
        return capture

    @property
    def captures(self) -> tuple[Capture, ...]:
        return tuple(self._captures.values())       # a copy: callers cannot change the aggregate

    @property
    def reserved_total(self) -> Money:              # pending captures count: they may be approved
        total = Money(0, self.authorized.currency)
        for capture in self._captures.values():
            if capture.status is not CaptureStatus.DECLINED:
                total = total + capture.amount
        return total

    def pull_events(self) -> list[DomainEvent]:
        events, self._events = self._events, []
        return events
```

Read the two methods as a conversation with the acquirer:

1. `begin_capture` runs **before** we ask for money. It checks every rule and records a `PENDING` capture. The pending amount is reserved: `reserved_total` counts it, so a second capture at the same moment cannot use the same francs.
2. `complete_capture` runs **after** the answer. It turns `PENDING` into `APPROVED` or `DECLINED`. A declined capture stops counting, so its amount is free again. Only an approval records the event.

Both methods tolerate repetition. The same key with the same amount returns the existing capture. The same key with a *different* amount is a client bug, and it is refused.

`NewType("PaymentId", str)` creates a name that only the type checker sees. At runtime it is a normal string, but `mypy` reports a merchant ID passed where a payment ID is expected.

The class reads no clock. The current time arrives as the argument `now`. §3.4 explains why.

### 3.4 The ports — defined by the inside

```python
# src/domain/ports.py: driven ports. The domain declares what it NEEDS, not what exists.
from datetime import datetime
from enum import Enum
from typing import Protocol

from src.domain.events import DomainEvent
from src.domain.model.money import Money
from src.domain.model.payment import Payment, PaymentId


class PaymentRepository(Protocol):
    def add(self, payment: Payment) -> None:
        """Store a new payment."""

    def get(self, id: PaymentId) -> Payment:
        """Return the payment, or raise PaymentNotFound. Never returns None."""

    def save(self, payment: Payment) -> None:
        """Store changes. Raise ConcurrentUpdate if somebody saved since our get()."""


class CaptureOutcome(Enum):
    APPROVED = "approved"
    DECLINED = "declined"
    UNKNOWN = "unknown"                             # timeout: the money may or may not have moved


class AcquirerGateway(Protocol):
    """The capability we need, in OUR language, not the acquirer's API shape."""

    def request_capture(self, auth_ref: str, amount: Money, idempotency_key: str) -> CaptureOutcome: ...


class Clock(Protocol):
    def now(self) -> datetime: ...


class EventPublisher(Protocol):                     # used by the outbox relay, not by the use case
    def publish(self, events: list[DomainEvent]) -> None: ...
```

A `Protocol` lists the methods that an object must have. A class satisfies it by having them, without inheriting from it. `week4_architecture/01_patterns_solid.md` §1 introduces it with a smaller example.

Four things to notice:

- **The docstrings are part of the contract.** "Raises `PaymentNotFound`, never returns `None`" cannot be expressed in the signature. Every adapter must respect it, and §3.10 tests it.
- **`AcquirerGateway` speaks our language.** There is no `rc`, no `"00"`, no URL. If the acquirer's words appear in the port, the outside has leaked in. In DDD this translation boundary is called an Anticorruption Layer (ACL).
- **`UNKNOWN` is a third answer.** After a timeout you do not know whether the acquirer took the money. Reporting "declined" would be a lie, and the client might pay twice.
- **`Clock` is a port.**

> **`Clock` as a port is a small detail that reads as real experience.** "Time is an external dependency like any other. If the domain calls `datetime.now()` directly, you can't test time-dependent rules deterministically. You end up patching the clock with a library such as `freezegun`, or with tests that fail at midnight. Making it a port means the test injects a fixed clock and the rule is verified exactly."

### 3.5 Commands and the application's own ports

A **DTO** (Data Transfer Object) is an object with data and no behaviour, used to carry values across a boundary. A DTO that asks for something to be done is usually called a **command**.

```python
# src/application/commands.py: plain data that crosses the boundary
from dataclasses import dataclass

from src.domain.model.money import Money
from src.domain.model.payment import PaymentId


@dataclass(frozen=True, slots=True)
class CapturePayment:                               # input
    payment_id: PaymentId
    amount: Money
    idempotency_key: str


@dataclass(frozen=True, slots=True)
class CaptureResult:                                # output
    payment_id: str
    status: str                                     # "approved", "declined" or "pending"
    amount: str
```

The use case takes `CapturePayment` and returns `CaptureResult`. It does not return the `Payment` aggregate. Otherwise a web handler could call `payment.begin_capture()` itself, outside any transaction, and the change would be silently lost.

```python
# src/application/ports.py
from types import TracebackType
from typing import Protocol

from src.application.commands import CapturePayment, CaptureResult
from src.domain.events import DomainEvent
from src.domain.ports import PaymentRepository


class PaymentUseCases(Protocol):                    # DRIVING port: what the application offers
    def capture_payment(self, cmd: CapturePayment) -> CaptureResult: ...


class Outbox(Protocol):                             # driven: events stored with the state change
    def add_all(self, events: list[DomainEvent]) -> None: ...


class UnitOfWork(Protocol):                         # driven: one database transaction
    @property
    def payments(self) -> PaymentRepository: ...
    @property
    def outbox(self) -> Outbox: ...
    def __enter__(self) -> "UnitOfWork": ...
    def __exit__(self, kind: type[BaseException] | None, error: BaseException | None,
                 trace: TracebackType | None) -> None: ...
    def commit(self) -> None: ...
```

- `PaymentUseCases` is the **driving port**. HTTP handlers and the CLI depend on this.
- `UnitOfWork` stands for one database transaction. Everything done inside `with uow:` is stored by `commit()`; leaving the block without `commit()` stores nothing. `week4_architecture/01_patterns_solid.md` §2 introduces the pattern.
- `Outbox` stores events in the same transaction as the payment.

`payments` and `outbox` are read-only properties in the protocol for a typing reason. With a plain attribute, `mypy` would demand exactly the type `PaymentRepository` in every implementation; with a read-only property, a more specific class such as `SqlitePaymentRepository` is accepted.

Why is `UnitOfWork` in `application/` and not in `domain/`? A transaction is part of *running* a use case; it is not a payment rule. Some teams put all driven ports in one place. Both choices respect the dependency rule, because both folders are inside.

### 3.6 The application service — orchestration only

```python
# src/application/services.py
from src.application.commands import CapturePayment, CaptureResult
from src.application.ports import UnitOfWork
from src.domain.model.payment import Capture, CaptureStatus
from src.domain.ports import AcquirerGateway, CaptureOutcome, Clock


class PaymentApplicationService:                    # implements the driving port PaymentUseCases
    def __init__(self, uow: UnitOfWork, acquirer: AcquirerGateway, clock: Clock) -> None:
        self._uow = uow                             # ports, injected; no concrete types here
        self._acquirer = acquirer
        self._clock = clock

    def capture_payment(self, cmd: CapturePayment) -> CaptureResult:
        """Orchestrates. The business rules are in Payment."""
        # 1. First transaction: check the rules and record the intention
        with self._uow as uow:
            payment = uow.payments.get(cmd.payment_id)
            capture = payment.begin_capture(cmd.idempotency_key, cmd.amount, self._clock.now())
            uow.payments.save(payment)
            uow.commit()
        if capture.status is not CaptureStatus.PENDING:
            return self._result(cmd, capture)       # a retry of a finished capture: same answer

        # 2. Call the acquirer with no transaction open
        outcome = self._acquirer.request_capture(payment.auth_ref, cmd.amount, cmd.idempotency_key)
        if outcome is CaptureOutcome.UNKNOWN:
            return self._result(cmd, capture)       # stays pending; a retry or a job resolves it

        # 3. Second transaction: record the answer, and the events in the outbox
        with self._uow as uow:
            payment = uow.payments.get(cmd.payment_id)
            approved = outcome is CaptureOutcome.APPROVED
            capture = payment.complete_capture(cmd.idempotency_key, approved, self._clock.now())
            uow.payments.save(payment)
            uow.outbox.add_all(payment.pull_events())
            uow.commit()
        return self._result(cmd, capture)

    @staticmethod
    def _result(cmd: CapturePayment, capture: Capture) -> CaptureResult:
        return CaptureResult(cmd.payment_id, capture.status.value, str(capture.amount))
```

**Notice what this method does *not* contain:** no SQL, no HTTP details, no `boto3`, no comparison of amounts, no expiry check. It loads, delegates to the aggregate, saves, and records events. The two `if` statements are about the *conversation* ("is there still something to ask?", "did we get an answer?"), not about payment policy. **Every business rule is inside `begin_capture()` and `complete_capture()`.** An application service that starts to grow rules is a sign of an *anemic* domain: objects with only data, and services with all the logic.

**And notice the shape. It's not an accident, it's payments engineering:**

- **Rules before side effects.** The over-capture check runs *before* the acquirer is called. If you check afterwards, money has already moved for a capture you then reject.
- **No network call inside a database transaction.** An open transaction holds a pooled connection and row locks. One slow acquirer would exhaust the pool and block every other capture on that payment. So there are two short transactions around the call.
- **The pending state and the idempotency key handle the crash in the middle.** If the process dies after step 2, the payment is visibly "capture pending", and a retry with the same key can't capture twice, provided the acquirer honours the key. `practice/U00_foundations.md` P0.2 and `practice/U10_payments_domain.md` P10.1 let you measure this unknown-outcome problem.
- **Events are written to the outbox in the same transaction as the state change**, not published after the commit, where a crash would lose them. A separate process, the *relay*, reads the outbox table and publishes through the `EventPublisher` port (`week4_architecture/02_pubsub_messaging.md` §3).

Here is every place where the process can stop, and what is left behind:

```text
 begin_capture, commit      call the acquirer           complete_capture, commit
 ────────┬────────────┬──────────────┬────────────────┬──────────────┬────────
         A            B              C                D              E

 A  nothing stored, nothing charged            → the client retries, all fresh
 B  PENDING stored, nothing charged            → retry with the same key asks the acquirer
 C  PENDING stored, charge unknown             → same retry; the key prevents a second charge
 D  PENDING stored, charge done                → same retry; the acquirer repeats its answer
 E  APPROVED and the event stored              → retry returns the stored result
```

If the client never retries, a scheduled job must look for old pending captures and ask the acquirer about them. That is reconciliation; it would be a second use case in the same service class.

### 3.7 The adapters — outside, implementing the ports

First the database adapter, the longest file. It has a table schema, the repository, the outbox and the unit of work.

```python
# src/infrastructure/persistence/repository.py
import json
import sqlite3
from datetime import datetime
from types import TracebackType

from src.domain.errors import ConcurrentUpdate, PaymentNotFound
from src.domain.events import DomainEvent
from src.domain.model.money import Currency, Money
from src.domain.model.payment import Capture, CaptureStatus, Payment, PaymentId

SCHEMA = """
CREATE TABLE IF NOT EXISTS payment (
    id TEXT PRIMARY KEY, auth_ref TEXT NOT NULL, amount_minor INTEGER NOT NULL,
    currency TEXT NOT NULL, authorized_at TEXT NOT NULL, version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS capture (
    payment_id TEXT NOT NULL REFERENCES payment(id), key TEXT NOT NULL,
    amount_minor INTEGER NOT NULL, status TEXT NOT NULL, PRIMARY KEY (payment_id, key));
CREATE TABLE IF NOT EXISTS outbox (
    id INTEGER PRIMARY KEY, type TEXT NOT NULL, body TEXT NOT NULL, sent INTEGER NOT NULL DEFAULT 0);
"""


class SqlitePaymentRepository:                      # satisfies PaymentRepository structurally
    def __init__(self, connection: sqlite3.Connection) -> None:
        self._db = connection

    def add(self, payment: Payment) -> None:
        self._db.execute("INSERT INTO payment VALUES (?, ?, ?, ?, ?, 0)",
                         (payment.id, payment.auth_ref, payment.authorized.amount_minor,
                          payment.authorized.currency.value, payment.authorized_at.isoformat()))
        self._write_captures(payment)

    def get(self, id: PaymentId) -> Payment:
        row = self._db.execute("SELECT auth_ref, amount_minor, currency, authorized_at, version "
                               "FROM payment WHERE id = ?", (id,)).fetchone()
        if row is None:
            raise PaymentNotFound(id)
        auth_ref, amount_minor, code, authorized_at, version = row
        currency = Currency(code)
        captures = tuple(                           # the mapping: rows in, domain objects out
            Capture(key, Money(minor, currency), CaptureStatus(status))
            for key, minor, status in self._db.execute(
                "SELECT key, amount_minor, status FROM capture WHERE payment_id = ? ORDER BY rowid", (id,)))
        return Payment(id, auth_ref, Money(amount_minor, currency),
                       datetime.fromisoformat(authorized_at), captures, version)

    def save(self, payment: Payment) -> None:
        cursor = self._db.execute("UPDATE payment SET version = version + 1 WHERE id = ? AND version = ?",
                                  (payment.id, payment.version))
        if cursor.rowcount == 0:                    # nobody matched: the version moved under us
            raise ConcurrentUpdate(payment.id)
        self._write_captures(payment)

    def _write_captures(self, payment: Payment) -> None:
        self._db.executemany(
            "INSERT INTO capture VALUES (?, ?, ?, ?) "
            "ON CONFLICT (payment_id, key) DO UPDATE SET status = excluded.status",
            [(payment.id, c.key, c.amount.amount_minor, c.status.value) for c in payment.captures])


class SqliteOutbox:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self._db = connection

    def add_all(self, events: list[DomainEvent]) -> None:
        self._db.executemany("INSERT INTO outbox (type, body) VALUES (?, ?)", [
            (type(e).__name__, json.dumps({"payment_id": e.payment_id, "amount": str(e.amount),
                                           "occurred_at": e.occurred_at.isoformat()})) for e in events])


class SqliteUnitOfWork:
    payments: SqlitePaymentRepository
    outbox: SqliteOutbox

    def __init__(self, path: str) -> None:
        self._path = path

    def __enter__(self) -> "SqliteUnitOfWork":
        self._db = sqlite3.connect(self._path)
        self.payments = SqlitePaymentRepository(self._db)
        self.outbox = SqliteOutbox(self._db)        # same connection, therefore same transaction
        return self

    def commit(self) -> None:
        self._db.commit()

    def __exit__(self, kind: type[BaseException] | None, error: BaseException | None,
                 trace: TracebackType | None) -> None:
        self._db.rollback()                         # does nothing if commit() already ran
        self._db.close()
```

Step by step:

1. `get` turns rows into a `Payment`. `save` turns a `Payment` into rows. The mapping is the adapter's job, and no other file knows the column names.
2. The `?` marks are parameters. SQLite receives the values separately from the SQL text, which prevents SQL injection.
3. **Optimistic locking** is in `save`. Suppose that two requests load version 3 at the same time. The first runs `UPDATE … WHERE version = 3`, matches one row and sets version 4. The second also says `WHERE version = 3`, matches zero rows, and gets `ConcurrentUpdate`. Without this, both would check the limit against the same old total and together exceed it. `week1_databases/01_acid_and_isolation.md` treats concurrent updates in depth.
4. `INSERT … ON CONFLICT … DO UPDATE` means: insert the capture, or if this key already exists for the payment, update its status. PostgreSQL has the same syntax.
5. The unit of work opens one connection and gives it to both the repository and the outbox. Same connection, same transaction: this is what makes "state and event together" true. `__exit__` runs at the end of the `with` block, also after an exception. A production adapter would take the connection from a pool.

> **The mapping is the price of admission**, and you should acknowledge it: "The honest cost of this architecture is the mapping layer between persistence models and domain objects. It's real boilerplate. What you buy is that the domain model isn't shaped by what's convenient for the ORM. You can have value objects, private collections and enforced invariants, which are hard to protect in an Active Record model where every field is public and mutable."

(ORM: object-relational mapper, a library such as SQLAlchemy or the Django ORM that maps classes to tables. *Active Record* is the ORM style where the object saves itself, `payment.save()`, as in Django.)

The acquirer adapter translates in both directions. `httpx` is an HTTP client library.

```python
# src/infrastructure/acquirer/http_client.py
import httpx

from src.domain.model.money import Money
from src.domain.ports import CaptureOutcome


class HttpAcquirerGateway:
    def __init__(self, base_url: str) -> None:
        self._http = httpx.Client(base_url=base_url, timeout=5.0)

    def request_capture(self, auth_ref: str, amount: Money, idempotency_key: str) -> CaptureOutcome:
        try:
            response = self._http.post(
                "/v2/txn",
                json={"op": "CAP", "ref": auth_ref, "amt": amount.amount_minor, "cur": amount.currency.value},
                headers={"Idempotency-Key": idempotency_key},
            )
        except httpx.TransportError:                # timeout, connection reset, DNS failure...
            return CaptureOutcome.UNKNOWN
        if response.status_code >= 500:
            return CaptureOutcome.UNKNOWN
        response.raise_for_status()                 # 4xx: our request is wrong, so fail loudly
        return CaptureOutcome.APPROVED if response.json()["rc"] == "00" else CaptureOutcome.DECLINED
```

Here, and only here, the acquirer's vocabulary exists: `op`, `amt`, and `rc == "00"` for approval. `httpx.TransportError` is the base class for timeouts and network failures. All of them become `UNKNOWN`. A few, such as "could not resolve the host name", certainly never reached the acquirer, but treating them as unknown is safe: the retry uses the same key.

The clock is the smallest adapter:

```python
# src/infrastructure/clock.py
from datetime import datetime, timezone


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(timezone.utc)
```

### 3.8 Composition root — where everything gets wired

Somebody must finally choose the concrete classes. That place is the **composition root**.

```python
# src/entrypoints/wiring.py: the composition root
import os
from functools import lru_cache

from src.application.ports import PaymentUseCases
from src.application.services import PaymentApplicationService
from src.infrastructure.acquirer.http_client import HttpAcquirerGateway
from src.infrastructure.clock import SystemClock
from src.infrastructure.persistence.repository import SqliteUnitOfWork


@lru_cache
def acquirer() -> HttpAcquirerGateway:              # one per process: it owns the connection pool
    return HttpAcquirerGateway(os.environ["ACQUIRER_URL"])


def build_service() -> PaymentUseCases:
    return PaymentApplicationService(
        uow=SqliteUnitOfWork(os.environ["PAYMENTS_DB"]),
        acquirer=acquirer(),
        clock=SystemClock(),
    )
```

`os.environ[...]` reads configuration from environment variables. `@lru_cache` remembers the result of the first call, so the whole process shares one HTTP client and its open connections. A `SqliteUnitOfWork`, in contrast, is created for every request, because it holds one transaction and two requests must not share it.

> **"The composition root is the single place in the application that knows about concrete implementations.** Everything else receives interfaces. That's why swapping infrastructure is a one-line change here rather than a search-and-replace across the codebase."

Now two driving adapters. The first is a command-line program:

```python
# src/entrypoints/cli.py: a driving adapter
import argparse

from src.application.commands import CapturePayment
from src.application.ports import PaymentUseCases
from src.domain.errors import DomainError
from src.domain.model.money import Currency, Money
from src.domain.model.payment import PaymentId


def main(argv: list[str], service: PaymentUseCases) -> int:
    parser = argparse.ArgumentParser(prog="payments")
    parser.add_argument("payment_id")
    parser.add_argument("amount_minor", type=int)
    parser.add_argument("currency", type=Currency)
    parser.add_argument("--key", required=True)
    args = parser.parse_args(argv)
    try:
        result = service.capture_payment(CapturePayment(
            PaymentId(args.payment_id), Money(args.amount_minor, args.currency), args.key))
    except DomainError as error:
        print(f"refused: {type(error).__name__}: {error}")
        return 1
    print(f"{result.payment_id}: {result.amount} {result.status}")
    return 0


if __name__ == "__main__":
    import sys

    from src.entrypoints.wiring import build_service

    sys.exit(main(sys.argv[1:], build_service()))
```

The second is HTTP:

```python
# src/entrypoints/api/routes.py: another driving adapter
from typing import Annotated

from fastapi import Depends, FastAPI, Header, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from src.application.commands import CapturePayment
from src.application.ports import PaymentUseCases
from src.domain import errors
from src.domain.model.money import Currency, Money
from src.domain.model.payment import PaymentId
from src.entrypoints.wiring import build_service

app = FastAPI()


class CaptureBody(BaseModel):                       # the HTTP shape; not used further in
    amount_minor: int = Field(gt=0)
    currency: Currency


class CaptureResponse(BaseModel):
    payment_id: str
    status: str


@app.post("/payments/{payment_id}/captures")
def capture(payment_id: str, body: CaptureBody,
            idempotency_key: Annotated[str, Header()],
            service: Annotated[PaymentUseCases, Depends(build_service)]) -> CaptureResponse:
    result = service.capture_payment(CapturePayment(
        PaymentId(payment_id), Money(body.amount_minor, body.currency), idempotency_key))
    return CaptureResponse(payment_id=result.payment_id, status=result.status)


HTTP_STATUS: dict[type[errors.DomainError], int] = {
    errors.PaymentNotFound: 404,
    errors.InvalidAmount: 422,
}                                                   # every other domain error: 409 Conflict


@app.exception_handler(errors.DomainError)
def refuse(request: Request, error: errors.DomainError) -> JSONResponse:
    return JSONResponse({"error": type(error).__name__, "detail": str(error)},
                        status_code=HTTP_STATUS.get(type(error), 409))
```

Both do the same four things: read the input in their own format, build a command, call the port, and translate the result or the error. `Depends(build_service)` asks FastAPI to call `build_service()` for each request and pass in the result. The parameter `idempotency_key: Annotated[str, Header()]` reads the HTTP header `Idempotency-Key`.

There is no `if captured + amount > authorized` in either file, so the two cannot disagree about it. This answers request 1 of §1.1: a nightly file is a third small adapter.

### 3.9 And the payoff — the test

The tests need adapters too, in memory. Such a working but simplified implementation is called a **fake**. A **mock**, in contrast, is an object that records calls so that the test can check *how* it was called.

```python
# tests/fakes.py
from copy import deepcopy
from datetime import datetime
from types import TracebackType

from src.domain.errors import ConcurrentUpdate, PaymentNotFound
from src.domain.events import DomainEvent
from src.domain.model.money import Money
from src.domain.model.payment import Payment, PaymentId
from src.domain.ports import CaptureOutcome


class InMemoryPaymentRepository:
    def __init__(self, rows: dict[PaymentId, Payment]) -> None:
        self._rows = rows

    def add(self, payment: Payment) -> None:
        self._rows[payment.id] = deepcopy(payment)

    def get(self, id: PaymentId) -> Payment:
        if id not in self._rows:
            raise PaymentNotFound(id)
        return deepcopy(self._rows[id])             # a copy, as a database would give

    def save(self, payment: Payment) -> None:
        if self._rows[payment.id].version != payment.version:
            raise ConcurrentUpdate(payment.id)
        stored = deepcopy(payment)
        stored.version += 1
        self._rows[payment.id] = stored


class InMemoryOutbox:
    def __init__(self) -> None:
        self.events: list[DomainEvent] = []

    def add_all(self, events: list[DomainEvent]) -> None:
        self.events.extend(events)


class InMemoryUnitOfWork:
    payments: InMemoryPaymentRepository
    outbox: InMemoryOutbox

    def __init__(self) -> None:
        self._committed: dict[PaymentId, Payment] = {}
        self.published: list[DomainEvent] = []

    def __enter__(self) -> "InMemoryUnitOfWork":
        self._staged = dict(self._committed)        # work on a copy, so that no commit = no change
        self.payments = InMemoryPaymentRepository(self._staged)
        self.outbox = InMemoryOutbox()
        return self

    def commit(self) -> None:
        self._committed = dict(self._staged)
        self.published.extend(self.outbox.events)
        self.outbox.events.clear()

    def __exit__(self, kind: type[BaseException] | None, error: BaseException | None,
                 trace: TracebackType | None) -> None:
        self._staged = {}


class ScriptedAcquirer:
    """Returns the given outcomes in order and remembers the keys it received."""

    def __init__(self, *outcomes: CaptureOutcome) -> None:
        self._outcomes = list(outcomes)
        self.keys: list[str] = []

    def request_capture(self, auth_ref: str, amount: Money, idempotency_key: str) -> CaptureOutcome:
        self.keys.append(idempotency_key)
        return self._outcomes.pop(0)


class FixedClock:
    def __init__(self, at: datetime) -> None:
        self._at = at

    def now(self) -> datetime:
        return self._at
```

The `deepcopy` calls matter. If `get` returned the stored object itself, a use case that forgets `save()` would still pass its tests, because the test would change the stored object directly. A real database would lose the change.

```python
# tests/test_capture.py
from datetime import datetime, timedelta, timezone

import pytest

from src.application.commands import CapturePayment
from src.application.services import PaymentApplicationService
from src.domain.errors import AuthorizationExpired, OverCapture
from src.domain.events import PaymentCaptured
from src.domain.model.money import Currency, Money
from src.domain.model.payment import Payment, PaymentId
from src.domain.ports import CaptureOutcome
from tests.fakes import FixedClock, InMemoryUnitOfWork, ScriptedAcquirer

MONDAY = datetime(2026, 12, 21, 9, 0, tzinfo=timezone.utc)
PID = PaymentId("pay-1")


def chf(minor: int) -> Money:
    return Money(minor, Currency.CHF)


def service_with(acquirer: ScriptedAcquirer, now: datetime = MONDAY
                 ) -> tuple[PaymentApplicationService, InMemoryUnitOfWork]:
    uow = InMemoryUnitOfWork()
    with uow:
        uow.payments.add(Payment(PID, "auth-77", chf(10_000), authorized_at=MONDAY))
        uow.commit()
    return PaymentApplicationService(uow, acquirer, FixedClock(now)), uow


def test_approved_capture_is_recorded_with_its_event() -> None:
    service, uow = service_with(ScriptedAcquirer(CaptureOutcome.APPROVED))
    result = service.capture_payment(CapturePayment(PID, chf(6_000), "k1"))
    assert result.status == "approved"
    assert uow.published == [PaymentCaptured(PID, chf(6_000), MONDAY)]


def test_over_capture_is_refused_before_the_acquirer_is_called() -> None:
    acquirer = ScriptedAcquirer()
    service, _ = service_with(acquirer)
    with pytest.raises(OverCapture):
        service.capture_payment(CapturePayment(PID, chf(15_000), "k1"))
    assert acquirer.keys == []


def test_authorization_expires_after_seven_days() -> None:
    service, _ = service_with(ScriptedAcquirer(), now=MONDAY + timedelta(days=7, seconds=1))
    with pytest.raises(AuthorizationExpired):
        service.capture_payment(CapturePayment(PID, chf(6_000), "k1"))


def test_timeout_stays_pending_and_the_retry_reuses_the_key() -> None:
    acquirer = ScriptedAcquirer(CaptureOutcome.UNKNOWN, CaptureOutcome.APPROVED)
    service, uow = service_with(acquirer)
    command = CapturePayment(PID, chf(6_000), "k1")
    assert service.capture_payment(command).status == "pending"
    assert service.capture_payment(command).status == "approved"
    assert service.capture_payment(command).status == "approved"       # no third call
    assert acquirer.keys == ["k1", "k1"]
    assert len(uow.published) == 1
```

`pytest.raises(OverCapture)` passes only if the block raises that exception.

**No database. No network. No `unittest.mock`. No containers. Milliseconds.** The tests read like the business rules they verify. The fourth is the most valuable one: it proves that after a timeout the retry sends the same key, and that the capture and its event are recorded once. With the code of §1.1, that test needs a server that hangs on demand.

### 3.10 Keeping the fakes honest — contract tests

The weak point of fast tests with fakes is a fake that behaves differently from the real adapter: an in-memory repository that never raises `PaymentNotFound`, or that ignores version conflicts. All tests are green, and production fails. The solution is a **contract test**: one test suite that describes how *any* implementation of the port must behave, run against every implementation.

```python
# tests/test_repository_contract.py
from datetime import datetime, timezone
from pathlib import Path
import sqlite3

import pytest

from src.application.ports import UnitOfWork
from src.domain.errors import ConcurrentUpdate, PaymentNotFound
from src.domain.model.money import Currency, Money
from src.domain.model.payment import Payment, PaymentId
from src.infrastructure.persistence.repository import SCHEMA, SqliteUnitOfWork
from tests.fakes import InMemoryUnitOfWork

NOW = datetime(2026, 12, 21, 9, 0, tzinfo=timezone.utc)
PID = PaymentId("pay-1")


@pytest.fixture(params=["memory", "sqlite"])
def uow(request: pytest.FixtureRequest, tmp_path: Path) -> UnitOfWork:
    unit: UnitOfWork
    if request.param == "memory":
        unit = InMemoryUnitOfWork()
    else:
        path = str(tmp_path / "test.db")
        setup = sqlite3.connect(path)
        setup.executescript(SCHEMA)
        setup.close()
        unit = SqliteUnitOfWork(path)
    with unit:
        unit.payments.add(Payment(PID, "auth-77", Money(10_000, Currency.CHF), NOW))
        unit.commit()
    return unit


def test_unknown_id_raises(uow: UnitOfWork) -> None:
    with uow, pytest.raises(PaymentNotFound):
        uow.payments.get(PaymentId("nope"))


def test_saved_captures_come_back(uow: UnitOfWork) -> None:
    with uow:
        payment = uow.payments.get(PID)
        payment.begin_capture("k1", Money(6_000, Currency.CHF), NOW)
        uow.payments.save(payment)
        uow.commit()
    with uow:
        assert uow.payments.get(PID).captures == payment.captures


def test_without_commit_nothing_is_stored(uow: UnitOfWork) -> None:
    with uow:
        payment = uow.payments.get(PID)
        payment.begin_capture("k1", Money(6_000, Currency.CHF), NOW)
        uow.payments.save(payment)
    with uow:
        assert uow.payments.get(PID).captures == ()


def test_second_writer_with_an_old_version_is_refused(uow: UnitOfWork) -> None:
    with uow:
        first, second = uow.payments.get(PID), uow.payments.get(PID)
        uow.payments.save(first)
        with pytest.raises(ConcurrentUpdate):
            uow.payments.save(second)
```

A pytest **fixture** is a function that prepares something for a test. pytest calls it when a test has a parameter with the same name. With `params=["memory", "sqlite"]` it runs every test twice, once per value. `tmp_path` is a built-in fixture: an empty temporary folder.

Expected output of `pytest -q` for both files:

```text
............                                                             [100%]
12 passed in 0.15s
```

Four capture tests, plus four contract tests × two adapters, makes twelve.

The in-memory run is fast; the database run proves that the fake tells the truth. If you use PostgreSQL, the second parameter must be a real PostgreSQL in a container, not SQLite, because the two databases differ in locking and types. Drill D5.4 in `practice/U05_architecture_depth.md` has you break the fake on purpose, and so does §7.

> 🎯 **This is your answer to "why did the refactoring at Bold matter?":** "Before, testing a payment rule meant standing up moto to fake AWS, or mocking the boto3 client and asserting on call arguments, which tests your mock's choreography, not the rule. After, the rule is tested directly with a fake in a few lines. The domain tests run with no AWS at all, and more importantly, they fail for the right reasons. A test that breaks when you refactor infrastructure isn't testing your business logic."

(`moto` is a library that imitates AWS services inside a Python test. If the interviewer asks how much faster the suite became, give a number only if you measured it. `career/03_cv_and_applications.md` §3 has the placeholder for it.)

### 3.11 The dependency direction, shown by the imports

You can check the whole architecture by counting imports. This loop prints, for each folder, which of our packages it imports. `-h` hides file names, `-o` prints only the matching part, and `sort | uniq -c` counts equal lines.

```bash
for layer in domain application infrastructure entrypoints; do
  echo "== $layer"
  grep -rhoE "^from src\.[a-z]+" "src/$layer" | sort | uniq -c
done
```

Output for the code above:

```text
== domain
      8 from src.domain
== application
      3 from src.application
      6 from src.domain
== infrastructure
      6 from src.domain
== entrypoints
      6 from src.application
      6 from src.domain
      1 from src.entrypoints
      3 from src.infrastructure
```

`domain` imports only itself. `application` imports itself and `domain`. `infrastructure` imports the inside, and nothing inside imports `infrastructure`. `entrypoints` is outside everything, so it may import all of them; its three `infrastructure` imports are all in `wiring.py`.

### 3.12 Where do transactions, validation, DTOs and errors live?

These four questions cause most of the arguments in code review. The answers, with the reasons:

| Concern | Where | Why there |
|---|---|---|
| **Transaction boundary** | Application service, through the `UnitOfWork` port | One use case decides what must succeed together. The domain does not know that transactions exist. A repository that commits by itself makes "payment and event together" impossible. |
| **Format validation** ("is `amount_minor` an integer?") | Driving adapter (Pydantic, argparse) | It depends on the input format. A CLI and an HTTP body fail in different ways. |
| **Business validation** ("does it exceed the authorization?") | Aggregate or value object | It must hold for every caller, including the ones that don't exist yet. |
| **HTTP request and response models** | Driving adapter | They are the public API contract. They change on another schedule than the domain. |
| **Commands and results** | Application | They are the signature of the use case. |
| **ORM models, SQL, row mapping** | Driven adapter | They follow the table design. |
| **Domain errors** | Domain | `OverCapture` is a business concept. |
| **Technical errors** (timeout, HTTP 503) | Caught in the driven adapter, translated into port terms | The service must not know `httpx.TransportError`; it knows `UNKNOWN`. |
| **HTTP status codes** | Driving adapter, one table | 409 has no meaning for a CLI or a queue. |
| **Logging, metrics, authentication** | Adapters or middleware; *authorization rules* of the business go inside | "Who is calling?" is technical. "May this merchant refund?" is a rule. |

Four follow-up questions:

**"You validate twice?"** Yes, different things. Pydantic rejects `"abc"` with a readable message. `begin_capture` rejects zero even when the call comes from a batch job that never used Pydantic.

**"May the domain use Pydantic?"** It is a trade-off. Pydantic does no I/O, so it breaks no test of §1.3. But it ties your core to a library whose major versions change behaviour, and it invites people to use one class for the HTTP body and the domain object. Frozen dataclasses are enough here.

**"Do I need three classes for one payment?"** The HTTP model, the domain object and the row differ as soon as the API must stay stable while the table changes. If all three are always identical, you probably have a CRUD service (create, read, update, delete), and §6 applies.

**"What does the client see on `ConcurrentUpdate`?"** Here, HTTP 409. If the conflict happens in step 3, the acquirer has already answered. The capture is still `PENDING`, so the client's retry with the same key ends correctly. A small automatic retry around the use case is a common improvement.

### 3.13 The section in one minute

The domain holds the rules (`Payment`, `Money`) and declares what it needs (`PaymentRepository`, `AcquirerGateway`, `Clock`). The application service orchestrates: first transaction, external call, second transaction. Adapters translate: SQL to objects, HTTP to outcomes, requests to commands, domain errors to status codes. The composition root chooses the concrete classes. Business tests use fakes, and a contract suite proves that the fakes behave like the real adapters.

---

## 4. Clean vs Onion vs Hexagonal — the comparison question

### 4.1 What they all react to

The older default is the **layered architecture**: user interface on top, business logic in the middle, data access at the bottom, and each layer imports the one below it. It is a real improvement over no structure. But the business layer imports the data layer, so the database is the foundation of everything: you cannot load or test the business code without it.

```text
Layered:    ui ──imports──► business ──imports──► data access
Inverted:   ui ──imports──► business ◄──imports── data access
```

All three architectures in this chapter flip that second arrow.

### 4.2 The comparison

| | **Hexagonal** (Cockburn, 2005) | **Onion** (Palermo, 2008) | **Clean** (Martin, 2012) |
|---|---|---|---|
| Metaphor | Polygon with ports around it | Concentric rings | Concentric rings |
| Core | "The application", not divided further | Domain model at centre | **Entities** at centre |
| Next ring | — | Domain services | **Use cases** |
| Then | — | Application services | Interface adapters |
| Outer | Adapters | Infrastructure + UI + tests | Frameworks and drivers |
| Distinctive | **Ports/adapters vocabulary; symmetry of in and out** | Explicitly names domain services as a ring | **The Dependency Rule stated explicitly** |

A *domain service* is a business rule that belongs to no single entity, for example "which acquirer should handle this payment?". *Entities* in Clean Architecture means business objects with the most general rules of the company. *Use cases* contain the rules that belong to this application. *Interface adapters* convert data between the use cases and the outside: controllers, presenters, repositories.

### 4.3 The same files under three names

The difference becomes small when you label the code of §3 three times:

| File | Hexagonal | Onion | Clean |
|---|---|---|---|
| `src/domain/model/payment.py` | inside | domain model | entity |
| `src/domain/ports.py` | driven ports | interfaces in the core | interfaces used by use cases (gateways) |
| `src/application/services.py` | inside, implements the driving port | application service | use case (*interactor*) |
| `src/application/commands.py` | parameters of the driving port | — | request and response models |
| `src/infrastructure/persistence/repository.py` | driven adapter | infrastructure | interface adapter |
| `src/entrypoints/api/routes.py` | driving adapter | UI | interface adapter (*controller*) |
| FastAPI, SQLite | technology outside | infrastructure | frameworks and drivers |

No file moves. Two real differences remain:

- **Clean separates the adapter from the framework.** Your repository class is in one ring, SQLAlchemy itself in the next.
- **Clean often adds a presenter.** The use case does not return a result; it calls an output interface, and a *presenter* outside implements it and formats the answer. In Python web services, returning a DTO, as we did, is the usual and simpler choice.

### 4.4 Screaming architecture

Martin wrote about a related idea in 2011 under the name **screaming architecture**. When you open the top folder, it should shout the business: `payments`, `settlement`, `merchants`. If it shouts `controllers`, `models`, `serializers`, you learn which framework is used and not what the system does.

In a service with several business areas, the outer split is therefore by area and the inner split by layer:

```text
src/
├── payments/      domain/  application/  infrastructure/  entrypoints/
├── settlement/    domain/  application/  infrastructure/  entrypoints/
└── merchants/     domain/  application/  infrastructure/  entrypoints/
```

> 🎯 **The honest answer, which is also the impressive one:**
>
> "They're the same idea with different emphases, and I'd say that directly rather than pretending there's a deep distinction.
>
> **The shared core is the dependency rule: source code dependencies point only inward, toward higher-level policy.** Nothing in an inner circle knows anything about an outer one.
>
> Where they differ is what they draw attention to. **Hexagonal** gives you the best vocabulary (ports and adapters, driving and driven), and its real contribution is the *symmetry*: the UI and the database are both just adapters, neither is the top or the bottom. That reframing is what stops people treating the database as the foundation of the application.
>
> **Onion** adds explicit rings, separating domain model from domain services from application services, which is useful when you want to be prescriptive with a team.
>
> **Clean** states the dependency rule most crisply. The same author also asks that the architecture 'scream' its domain: the top-level folders should say `payments` and `settlement`, not `controllers` and `models`. If your directory structure tells me you use Django but not what the business does, it's organised around the wrong thing.
>
> In practice I use hexagonal's vocabulary and Clean's dependency rule, and I don't think the distinction matters much beyond that. What matters is whether the dependency arrows actually point inward, and that's verifiable: you can enforce it in CI."

### 4.5 Enforce it in CI

**That last sentence is the differentiator.** Let's make it concrete. `import-linter` is a Python tool that reads the import statements of your package, builds a graph of them, and compares the graph with rules that you write, called **contracts**. Put this in `pyproject.toml`:

```toml
[tool.importlinter]
root_package = "src"
include_external_packages = true          # needed to forbid third-party libraries

[[tool.importlinter.contracts]]
name = "Domain depends on nothing"
type = "forbidden"
source_modules = ["src.domain"]
forbidden_modules = ["src.application", "src.infrastructure", "src.entrypoints",
                     "sqlalchemy", "boto3", "fastapi", "requests", "httpx", "sqlite3"]

[[tool.importlinter.contracts]]
name = "Layers point inward"
type = "layers"
layers = ["src.entrypoints", "src.infrastructure", "src.application", "src.domain"]
```

- `root_package` is the package to analyse.
- A **forbidden** contract says that `source_modules` must not import `forbidden_modules`. It includes everything inside them, and also indirect chains such as domain → helper → `httpx`.
- A **layers** contract lists layers from the outside to the inside. Each may import the ones after it in the list, never the ones before it. Every listed layer must exist, otherwise the contract fails.
- External packages can only be named at their root: `sqlalchemy`, not `sqlalchemy.orm`.

You run it with the command `lint-imports`. If a contract is broken, it prints the forbidden import with its line and exits with an error code, which fails the CI job. §7 lets you see both results.

> **"Architecture that isn't enforced decays.** A convention that lives only in a wiki loses against one urgent ticket, because the violation is the fastest path that day. `import-linter` in CI means the violation fails the build, and then the architecture is real. That's a small thing that changes the outcome more than any diagram."

---

## 5. Functional core, imperative shell — your own notes, connected

Your `general.md` has notes on functional architecture: *"By pushing side effects (IO) to the edge of the system (the 'Shell'), you make your core logic cloud-agnostic. Lambda functions become simple wrappers around your pure core functions."*

A **pure function** depends only on its arguments and changes nothing outside itself. A **side effect** is any other influence: writing a row, sending a message, reading the clock. "Functional core, imperative shell" means: decide everything in pure functions, and let a thin outer layer do the side effects.

The over-capture rule written in that style:

```python
from dataclasses import dataclass, replace


@dataclass(frozen=True)
class PaymentState:
    authorized: int
    reserved: int = 0


@dataclass(frozen=True)
class Reserved:
    amount: int


def reserve(state: PaymentState, amount: int) -> tuple[PaymentState, Reserved]:    # the pure core
    if state.reserved + amount > state.authorized:
        raise ValueError("over capture")
    return replace(state, reserved=state.reserved + amount), Reserved(amount)


before = PaymentState(authorized=10_000)
after, event = reserve(before, 6_000)
print(before.reserved, after.reserved, event)
```

Output:

```text
0 6000 Reserved(amount=6000)
```

Nothing was modified: `before` still says 0. The function returns the new state and the event, and the shell saves both. Compare it with `Payment.begin_capture`, which changes the object. The rule is identical, and both can be tested without any I/O.

**That is the same insight arriving from a different tradition, and connecting them is a strong move:**

> "Hexagonal architecture and 'functional core, imperative shell' are the same conclusion reached from OO and FP respectively. Hexagonal says: define ports, invert dependencies, keep infrastructure at the edge. The functional version says: make the core pure, push side effects to the boundary. Both produce a centre that's deterministic and trivially testable, surrounded by a thin layer that does I/O.
>
> The FP framing adds something useful though: it's more explicit about *immutability* and about making illegal states unrepresentable through types. In Python I get some of that with frozen dataclasses for value objects and `Protocol` for ports. The practical version at Bold was that Lambda handlers became thin: parse the event, call a pure use case, serialise the result. All the logic worth testing sits in the middle with no AWS in sight."

(OO: object-oriented. FP: functional programming. *Making illegal states unrepresentable* means choosing types that cannot hold a wrong value, such as an `Enum` for the status instead of a string. A precise listener may object to "pure use case", because a use case that calls ports has side effects. The *decisions* are pure; the use case is the part that connects them to ports.)

**Where they differ:** the hexagon gets testability through interfaces and fakes. The functional core needs no fakes, because it calls nothing. They combine well: pure decisions inside the aggregate, ports around the application service.

---

## 6. When *not* to do this

**Have this ready. It's the follow-up that catches people who've only read the advocacy.**

### 6.1 The cost, counted

In §7 you add one small feature, "void a payment", to the code of §3. These source files change:

```text
domain/errors.py             the refusal                 infrastructure/.../repository.py
domain/events.py             PaymentVoided                   the column, INSERT, SELECT, UPDATE, event body
domain/model/payment.py      the rule                    entrypoints/...
application/commands.py      VoidPayment                     one route per driving adapter
application/services.py      orchestration
application/ports.py         the new method of the driving port
```

That is seven files before the first HTTP route. In a Django project with the logic in the model, you'd touch the model, a migration and a view. The extra files are cheap individually, but you pay on every change, and new colleagues must learn where things go.

The price buys something only if there are rules to protect. For "store the merchant's phone number", every one of those files would forward a value without deciding anything.

### 6.2 The decision

| Signal | Lean towards |
|---|---|
| Forms over tables; rules are "required" and "max length" | Framework defaults (Django, admin, serializers) |
| Prototype, or a service with a short life | Framework defaults |
| Rules with money, states or time, and expensive mistakes | Hexagonal |
| The same use case is needed from HTTP, a queue and a batch job | Hexagonal, or at least an application service |
| External APIs that are unreliable or may be replaced | A port around that API, even if the rest stays simple |

> "This architecture costs indirection and mapping code. For a CRUD service over a well-understood schema, it's overhead. Django with fat models and an admin will ship faster and be easier to maintain, and pretending otherwise is dogma.
>
> Where it pays is when the business rules are complex enough that you want to test them independently of infrastructure, when the system will outlive its current tech choices, or when multiple entry points (an API, a queue consumer, a batch job) need to invoke the same logic. That last one is the most common practical trigger: the moment the same use case is needed from HTTP *and* from a worker, the logic has to live somewhere neither of them owns.
>
> I'd also say it's adoptable incrementally. You don't need a big-bang rewrite. Extract one port for the most volatile dependency, get a fake in the tests, and expand from there. That's how the Bold refactoring worked, because you can't stop a payment system to re-architect it."

("Fat models": the Django style that puts business logic in model methods. "Volatile" here means "changes often".)

### 6.3 Adopting it step by step in a live system

1. **Choose one use case that hurts**: it changes often, or it is hard to test. Leave the rest alone.
2. **Write characterization tests** around it. They record what the code does today, including odd behaviour, so that you notice accidental changes.
3. **Extract one port.** Take the most annoying dependency, for example the acquirer call. Define a `Protocol` in your own words, move the HTTP code unchanged into an adapter, and pass it in through the constructor. Release.
4. **Move the rules** out of the handler into an object or a function without I/O. Release.
5. **Add the repository port** when the rules no longer need the ORM object. Release.
6. **Add the import-linter contract** for the part that is clean. If old violations remain, list them in the contract under `ignored_imports` (called `ignore_imports` before import-linter 2.18), each in the form `"src.domain.pricing -> boto3"`. New ones then fail the build while you remove the old ones.

After each step the system runs in production, so you can stop at any point and keep the benefit so far.

### 6.4 How it goes wrong

- ❌ **Ports shaped like the technology.** `publish(topic_arn, message_attributes)` is SNS with another name. The port should say `publish(events)`.
- ❌ **ORM objects in the ports.** If `PaymentRepository.get()` returns a Django model, the caller can run queries from "inside", and the boundary exists only on paper.
- ❌ **An empty domain.** Four folders and thirty interfaces, but `Payment` has only fields and the rules are in the service. You pay the whole price and get a procedural program.
- ❌ **A port for everything.** `math.sqrt` and `json.dumps` don't need one. A port is for something that does I/O, is not deterministic, or may be replaced.

### 6.5 The section in one minute

Mapping and indirection are paid on every change. They are worth it for real rules, several entry points, or unstable externals. For CRUD, use the framework. Adopt it one use case and one port at a time, with tests first and a linter at the end.

---

## 7. Today's build

**Goal:** run the hexagon, extend it by one use case, break it in two ways, and see which check catches you. **You need:** Python 3.12 or newer, `uv` (the package manager from `tooling/13_toolchain.md` §1) and a terminal.

### Step 1: get the code running

```bash
mkdir hexlab && cd hexlab
uv init --bare
uv add fastapi uvicorn httpx
uv add --dev pytest import-linter mypy
```

`uv init --bare` creates only a `pyproject.toml`. `uv add` installs libraries and records them; `--dev` marks tools that production does not need. `uvicorn` is the server that runs a FastAPI application.

You can type the files of §3 by hand, which is good practice for the domain and the service. Or extract them from this chapter with a script. Save it as `extract.py`:

```python
import re
import sys
from pathlib import Path

chapter = Path(sys.argv[1]).read_text(encoding="utf-8")
for block in re.findall(r"^```python\n(.*?)^```", chapter, re.M | re.S):
    header = re.match(r"# ([\w/]+\.py)", block)         # only blocks that begin with a file name
    if header:
        target = Path(header.group(1))
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(block, encoding="utf-8")
        print("wrote", target)
for top in ("src", "tests"):
    for path in [Path(top), *Path(top).rglob("*")]:
        if path.is_dir():
            (path / "__init__.py").touch()              # makes every folder a package
```

```bash
uv run python extract.py /path/to/week5_architecture/03_hexagonal_clean_onion.md
uv run pytest -q
```

Expected: a list of 19 written files, then `12 passed`. If you see `ModuleNotFoundError: No module named 'src'`, you are not in the `hexlab` folder, or an `__init__.py` is missing.

### Step 2: swap adapters without touching the inside

This file combines the real SQLite adapter with the fake acquirer and drives them through the real CLI adapter:

```python
# demo.py: real SQLite, fake acquirer, real CLI adapter
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from src.application.services import PaymentApplicationService
from src.domain.model.money import Currency, Money
from src.domain.model.payment import Payment, PaymentId
from src.domain.ports import CaptureOutcome
from src.entrypoints import cli
from src.infrastructure.clock import SystemClock
from src.infrastructure.persistence.repository import SCHEMA, SqliteUnitOfWork
from tests.fakes import ScriptedAcquirer

Path("demo.db").unlink(missing_ok=True)
db = sqlite3.connect("demo.db")
db.executescript(SCHEMA)
uow = SqliteUnitOfWork("demo.db")
with uow:
    uow.payments.add(Payment(PaymentId("pay-1"), "auth-77", Money(10_000, Currency.CHF),
                             authorized_at=datetime.now(timezone.utc)))
    uow.commit()
service = PaymentApplicationService(
    uow, ScriptedAcquirer(CaptureOutcome.UNKNOWN, CaptureOutcome.APPROVED), SystemClock())

cli.main(["pay-1", "6000", "CHF", "--key", "k1"], service)     # the acquirer times out
cli.main(["pay-1", "6000", "CHF", "--key", "k1"], service)     # the retry, same key
cli.main(["pay-1", "5000", "CHF", "--key", "k2"], service)     # 60 + 50 > 100
print(db.execute("SELECT key, amount_minor, status FROM capture").fetchall())
print(db.execute("SELECT type, sent FROM outbox").fetchall())
```

```bash
uv run python demo.py
```

Output:

```text
pay-1: CHF 60.00 pending
pay-1: CHF 60.00 approved
refused: OverCapture: CHF 50.00 on top of CHF 60.00 exceeds CHF 100.00
[('k1', 6000, 'approved')]
[('PaymentCaptured', 0)]
```

Read it line by line. The first call timed out, so the capture is `pending`. The second call used the same key and finished it. The third was refused by the aggregate; the CLI only translated the exception. The database has one capture, not two, and one event waits in the outbox (`sent` is 0).

Now use the real HTTP adapter on both sides. This stub plays the acquirer:

```python
# stub_acquirer.py: approves everything
from http.server import BaseHTTPRequestHandler, HTTPServer


class Approve(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        self.rfile.read(int(self.headers["Content-Length"]))       # consume the request body
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"rc": "00"}')


HTTPServer(("127.0.0.1", 9000), Approve).serve_forever()
```

```bash
# terminal 1
uv run python stub_acquirer.py

# terminal 2 (demo.db was created by demo.py)
PAYMENTS_DB=demo.db ACQUIRER_URL=http://127.0.0.1:9000 uv run uvicorn src.entrypoints.api.routes:app --port 8000

# terminal 3
curl -s -X POST http://127.0.0.1:8000/payments/pay-1/captures \
  -H "Content-Type: application/json" -H "Idempotency-Key: k3" -d '{"amount_minor": 3000, "currency": "CHF"}'
curl -s -X POST http://127.0.0.1:8000/payments/pay-1/captures \
  -H "Content-Type: application/json" -H "Idempotency-Key: k4" -d '{"amount_minor": 5000, "currency": "CHF"}'
PAYMENTS_DB=demo.db ACQUIRER_URL=http://127.0.0.1:9000 uv run python -m src.entrypoints.cli pay-1 500 CHF --key k5
```

Expected output of terminal 3:

```text
{"payment_id":"pay-1","status":"approved"}
{"error":"OverCapture","detail":"CHF 50.00 on top of CHF 90.00 exceeds CHF 100.00"}
pay-1: CHF 5.00 approved
```

`curl` sends HTTP requests; `-H` adds a header and `-d` a body. (It prints no line break after each answer.) HTTP and the CLI are two driving adapters on one application service.

**Conclude:** you changed the database, the acquirer and the entry point, and no file in `domain/` or `application/` changed.

### Step 3: add a use case, "void"

To **void** a payment is to cancel the authorization before any money was captured. Rules: it is refused if any capture is approved or pending; a voided payment cannot be captured; voiding twice is harmless. Record a `PaymentVoided` event with a reason. (We assume that a consumer of this event tells the acquirer, so the use case needs only one transaction.)

Work from the inside to the outside, and run the tests after each step:

1. Domain: the error `IllegalTransition`, the event, the method `Payment.void(reason, now)`, and a check in `begin_capture`.
2. Two tests in `tests/test_capture.py`, and one in the contract file: a void survives a save and a load.
3. Application: the command `VoidPayment` and the method `void_payment`.
4. Only now the SQLite adapter. **Before you change it, run the contract tests.** What do you expect?

<details markdown="1">
<summary><strong>Solution</strong></summary>

Domain. In `errors.py` add `class IllegalTransition(DomainError): ...`. In `events.py`:

```python
@dataclass(frozen=True, slots=True)
class PaymentVoided:
    payment_id: str
    reason: str
    occurred_at: datetime


DomainEvent = PaymentCaptured | PaymentVoided
```

In `payment.py`, add the parameter `voided_at: datetime | None = None` at the end of `__init__`, store it with `self.voided_at = voided_at`, and add:

```python
# at the start of the new-capture checks in begin_capture
        if self.voided_at is not None:
            raise IllegalTransition("cannot capture a voided payment")

# a new method of Payment
    def void(self, reason: str, now: datetime) -> None:
        if self.voided_at is not None:
            return                                  # voiding twice is harmless
        if self.reserved_total.amount_minor > 0:
            raise IllegalTransition("cannot void: a capture is approved or pending")
        self.voided_at = now
        self._events.append(PaymentVoided(self.id, reason, now))
```

Application. The command has the fields `payment_id: PaymentId` and `reason: str`. Add the method to the driving port `PaymentUseCases` too. The service method:

```python
def void_payment(self, cmd: VoidPayment) -> None:
    with self._uow as uow:
        payment = uow.payments.get(cmd.payment_id)
        payment.void(cmd.reason, self._clock.now())
        uow.payments.save(payment)
        uow.outbox.add_all(payment.pull_events())
        uow.commit()
```

Tests:

```python
def test_void_after_a_capture_is_refused() -> None:
    service, _ = service_with(ScriptedAcquirer(CaptureOutcome.APPROVED))
    service.capture_payment(CapturePayment(PID, chf(6_000), "k1"))
    with pytest.raises(IllegalTransition):
        service.void_payment(VoidPayment(PID, "customer left"))


def test_capture_after_a_void_is_refused() -> None:
    service, uow = service_with(ScriptedAcquirer())
    service.void_payment(VoidPayment(PID, "customer left"))
    with pytest.raises(IllegalTransition):
        service.capture_payment(CapturePayment(PID, chf(6_000), "k1"))
    assert [type(event).__name__ for event in uow.published] == ["PaymentVoided"]


# in the contract file
def test_void_comes_back(uow: UnitOfWork) -> None:
    with uow:
        payment = uow.payments.get(PID)
        payment.void("customer left", NOW)
        uow.payments.save(payment)
        uow.commit()
    with uow:
        assert uow.payments.get(PID).voided_at == NOW
```

Before the adapter changes, `test_void_comes_back` passes for `memory` and **fails for `sqlite`**: the SQL adapter silently ignores the new field. The business tests are all green at this moment. Only the contract test shows that the feature would be lost in production.

The adapter needs five edits: a column `voided_at TEXT` at the end of the `payment` table; `NULL` as the last value in the `INSERT`; the column in the `SELECT`, converted with `datetime.fromisoformat(voided_at) if voided_at else None` and passed to `Payment`; the `UPDATE`; and the outbox body, because the new event has no `amount`:

```python
# in save()
        voided_at = payment.voided_at.isoformat() if payment.voided_at else None
        cursor = self._db.execute(
            "UPDATE payment SET version = version + 1, voided_at = ? WHERE id = ? AND version = ?",
            (voided_at, payment.id, payment.version))

# in SqliteOutbox.add_all(), with "from dataclasses import asdict"
            (type(e).__name__, json.dumps(asdict(e), default=str)) for e in events])
```

`asdict` turns a dataclass into a dictionary, and `default=str` tells `json` to convert unknown types such as `datetime` with `str()`. The result is `16 passed`: twelve, two business tests, and one contract test × two adapters.

</details>

### Step 4: break the fake

In `tests/fakes.py`, delete the version check in `save` (the `if` and its `raise`). Predict which tests fail, then run `uv run pytest -q`.

<details markdown="1">
<summary><strong>What happens</strong></summary>

Exactly one fails: `test_second_writer_with_an_old_version_is_refused[memory]`, with `DID NOT RAISE`. All business tests still pass. Without the contract suite you'd have a fake that hides concurrency errors. Now also replace `return deepcopy(self._rows[id])` with `return self._rows[id]`: `test_without_commit_nothing_is_stored[memory]` fails too, because the caller changes the stored object directly. Undo both changes.

</details>

### Step 5: break the architecture

Add the configuration of §4.5 to `pyproject.toml` and run `uv run lint-imports`. Then add `import httpx` at the top of `src/domain/model/payment.py` and run it again. Also try `uv run mypy src tests`, which checks that every adapter fits its port.

<details markdown="1">
<summary><strong>Expected result</strong></summary>

The exact text depends on the version. The first run ends with a summary like this:

```text
Domain depends on nothing KEPT
Layers point inward KEPT

Contracts: 2 kept, 0 broken.
```

After the planted import, the first contract is `BROKEN`, and the report names the chain, in the form `src.domain.model.payment -> httpx`, with the line number. The command exits with a non-zero code, so a CI step fails. All pytest tests are still green: tests check behaviour, and this contract checks structure. If the first run complains that a layer doesn't exist, an `__init__.py` is missing. Remove the import again.

</details>

### Checklist

- [ ] The directory structure from §3, exactly.
- [ ] `PaymentApplicationService` with `capture_payment` and `void_payment`, **orchestration only.**
- [ ] Two repository adapters, in memory and SQLite. **The same tests pass against both.**
- [ ] Two driving adapters, FastAPI and CLI. **Both call the same application service.**
- [ ] `import-linter` configured, passing, and seen failing once.
- [ ] The business tests, with fakes, run in under a second.

**The "same tests against both repositories" step is the proof.** If a test needs changing when you swap the adapter, the abstraction leaked. The bigger version of this lab is P5.2 in `practice/U05_architecture_depth.md`.

---

## 8. 🎯 Interview answers

**Q: "Explain hexagonal architecture."** → "The application is in the middle and owns interfaces, called ports. Technology is outside and connects through adapters. Driving adapters, like an HTTP route or a queue consumer, call the application. Driven adapters, like a repository or an acquirer client, implement interfaces that the application defined. So all imports point inward, and I can test the business rules with in-memory adapters. The database and the UI are symmetric: both are replaceable details at the edge." Then draw §2.1.

**Q: "What's the difference between hexagonal, clean, and onion?"** → §4. Lead with "they're the same idea," then differentiate by emphasis.

**Q: "What's a port and what's an adapter?"** → "A port is an interface the application defines; an adapter implements it or drives it. Driving adapters call in: HTTP, CLI, consumers. Driven adapters are called out to: database, queue, external API. The asymmetry matters: the application *implements* driving ports, and adapters *implement* the driven ports that the application defines."

**Q: "How do you know if you've actually done it?"** → "Three tests. The domain tests run with no database, network or mocking library. I can swap the repository without touching a domain file. And no domain file imports infrastructure, which import-linter checks in CI."

**Q: "What does it cost?"** → "Mapping code and indirection, on every change. A small feature touches six or seven files instead of three. For CRUD I wouldn't do it."

**Q: "Where do you put the transaction?"** → "In the application service, through a unit-of-work port, because the use case decides what must succeed together. And I never hold it open during an external call: I record a pending state, commit, call, then record the result in a second transaction."

**Q: "Your fakes could be wrong. Why trust these tests?"** → "I don't trust them alone. A contract suite runs the same tests against the fake and the real adapter, and a few end-to-end tests cover the wiring."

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
13. The capture use case has two transactions. Why not one?
14. Where do format validation, business validation and HTTP status codes live?
15. What does a contract test protect you from?
16. The service calls the repository, yet you say that the dependency points the other way. Explain.

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Source-code dependencies point inward, toward the domain. The domain imports no framework, no driver and no outer layer.

**2.** A port is an interface owned by the application; an adapter connects it to a technology. Driving adapters call the application; driven adapters are called by it. The application implements the driving ports. The driven ports are defined by the application and implemented by adapters.

**3.** To remove the idea of a top (UI) and a bottom (database). All outside things are equal: they are connected through ports. The number six has no meaning; it leaves room to draw several ports.

**4.** The current time is an input from outside, and it is different on every run. With a port, a test injects a fixed time and can check "one second after expiry" exactly.

**5.** It contains orchestration: load, call the aggregate, save, call other ports, set the transaction boundaries. It must not contain business rules, SQL, HTTP details or framework types.

**6.** The one place that creates the concrete adapters and passes them into the application, here `src/entrypoints/wiring.py`. Everything else sees only ports.

**7.** Mapping between rows, domain objects and API models, more files per change, more indirection when reading, and training for new team members.

**8.** With `import-linter` contracts in CI: a `forbidden` contract for the domain and a `layers` contract for the direction. A violation fails the build. Remember `include_external_packages = true` for third-party libraries.

**9.** The top-level structure should announce the business. Test: show the folder names to somebody. If they say "payments and settlement", good. If they say "Django", it is organised around the framework.

**10.** Both keep decisions in a centre without I/O and push effects to the edge. Hexagonal does it with interfaces and fakes, the functional style with pure functions that need no fakes.

**11.** For CRUD over a known schema, prototypes and short-lived services: when there are few rules to protect and only one entry point.

**12.** Pick one painful use case, write characterization tests, extract one port for the most volatile dependency, move the rules out of the handler, release after every step, then add an import-linter contract and grow from there.

**13.** The acquirer call is between them. One transaction would hold locks and a pooled connection during a slow network call. And a rollback cannot undo money that has moved. The first transaction records the intention, the second the answer, so a crash in between leaves a visible pending capture.

**14.** Format validation in the driving adapter, because it depends on the format. Business validation in the aggregate or value object, because it must hold for every caller. Status codes in the HTTP adapter, because other adapters have no such concept.

**15.** From a fake that behaves differently from the real adapter. The same tests run against both, so a fake that ignores version conflicts, or a SQL adapter that forgets a new column, fails.

**16.** At runtime the service calls the repository object. In the source code, the service mentions only `PaymentRepository`, which is defined inside, and the SQL class imports domain types to fit that interface. "Dependency" means the import, not the call.

</details>

**Tomorrow: SOLID, properly — each principle with a real violation and fix.**
