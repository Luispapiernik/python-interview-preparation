# Day 24 — Testing Strategy

> **You scored 3/4** — *"answered all the given questions"* — with the note *"Given the time, we cannot talk about test coverage and integration test cases."* Those two topics are precisely what they'd ask next. Today holds a strong score and covers the unfinished ground.

**How this chapter works.** One small service, a refund service, gets its tests step by step. §1 shows the service. §3 adds the test doubles and the first tests, §4 pytest and the database, §5 measures the suite, §6 removes randomness, and §7 shows the complete suite. Code blocks that start with a comment such as `# tests/unit/test_domain.py` are files of that project; the other blocks run on their own. The code needs Python 3.12 or later. Money is an `int` in minor units: 10_000 means CHF 100.00.

---

## 1. The pyramid, and its critics

### 1.1 The problem: finding out late

You change one line in the refund code. How do you know that it still works? Without automated tests there are two answers: you click through the application, or a customer tells you. Both are slow, so you learn about the mistake long after you made it, when you no longer remember the change.

An **automated test** is a program that runs your code with known input and checks the result. It exists for two reasons:

- **Fast feedback.** You learn about a mistake in seconds, while the change is still in your head.
- **Safe change.** You can improve the design, because the tests tell you if the behaviour moved.

Something that worked and stops working after a change is called a **regression**. A **test suite** is all the tests of a project together. **CI** (continuous integration) is the server that runs the suite for every change before it is merged.

### 1.2 The service we will test

The rules live in one file that imports nothing technical:

```python
# src/refunds/domain.py
from dataclasses import dataclass
from datetime import datetime, timedelta

REFUND_WINDOW = timedelta(days=30)


class RefundRejected(Exception):
    """A business rule said no."""


@dataclass
class Payment:
    id: str
    captured: int                         # what the customer paid, in minor units
    captured_at: datetime
    refunded: int = 0                     # the total returned so far

    def refund(self, amount: int, now: datetime) -> None:
        if amount <= 0:
            raise RefundRejected("amount must be positive")
        if now > self.captured_at + REFUND_WINDOW:
            raise RefundRejected("refund window closed")
        if self.refunded + amount > self.captured:
            raise RefundRejected("more than was captured")
        self.refunded += amount
```

The service performs one use case. It needs four things from outside, and it receives all of them as arguments. The `Protocol` classes describe what the service needs, not who provides it (dependency inversion, `week4_architecture/01_patterns_solid.md` §1).

```python
# src/refunds/service.py
from collections.abc import Callable
from datetime import datetime
from typing import Protocol

from refunds.domain import Payment


class PaymentRepository(Protocol):
    def add(self, payment: Payment) -> None: ...
    def get(self, payment_id: str) -> Payment: ...
    def save(self, payment: Payment) -> None: ...


class RefundGateway(Protocol):
    def refund(self, payment_id: str, amount: int) -> str: ...      # returns the provider's reference


class EventPublisher(Protocol):
    def publish(self, name: str, payload: dict[str, object]) -> None: ...


class RefundService:
    def __init__(self, payments: PaymentRepository, gateway: RefundGateway,
                 events: EventPublisher, clock: Callable[[], datetime]) -> None:
        self._payments = payments
        self._gateway = gateway
        self._events = events
        self._clock = clock

    def refund(self, payment_id: str, amount: int) -> str:
        payment = self._payments.get(payment_id)
        payment.refund(amount, now=self._clock())            # the rules; may raise RefundRejected
        reference = self._gateway.refund(payment_id, amount) # an HTTP call in production
        self._payments.save(payment)
        self._events.publish("payment.refunded", {"payment_id": payment_id, "amount": amount})
        return reference
```

This is a teaching version. If the process dies between the gateway call and `save`, the money is returned but not recorded. A production service stores the intention first and sends an idempotency key to the provider (`week4_architecture/02_pubsub_messaging.md` treats the outbox). The tests in this chapter do not depend on that detail.

### 1.3 Three levels of test for the same rule

Take the rule "you cannot refund more than was captured". You can check it at three levels:

| Level | What runs | Typical time |
|---|---|---|
| **Unit** | `Payment.refund()` in memory | under 1 ms |
| **Integration** | The repository against a real PostgreSQL | 10–500 ms |
| **End-to-end (E2E)** | A deployed system: HTTP request, authentication, database, provider sandbox | seconds |

All three can find the bug. They differ in cost, and in what they tell you when they fail. The unit test names the broken rule. The E2E test says "expected 409, got 500", and the reason may be the rule, a missing migration, an expired token or the network.

The **test pyramid** turns this into a shape:

```text
      /\        E2E        — few, slow, brittle, high confidence
     /  \       Integration — some, medium
    /____\      Unit        — many, fast, cheap
```

**The rationale:** cost and time rise as you go up, so the number of tests should fall. The arithmetic makes it concrete:

```text
pyramid:   1,000 unit × 5 ms  +  100 integration × 200 ms  +  5 E2E × 12 s
           = 5 s + 20 s + 60 s = 85 s

inverted:  200 E2E × 12 s     = 2,400 s = 40 minutes
```

Reliability has the same shape. Suppose each E2E test fails without reason in 1 of 500 runs. With 200 of them, all pass with probability 0.998²⁰⁰ ≈ 0.67. One CI run in three is red although nothing is broken. A suite that takes 40 minutes and fails randomly is a suite that nobody trusts.

### 1.4 The critics: the testing trophy

The counter-position worth knowing is the **testing trophy** (Kent C. Dodds). It gives most weight to integration tests. The argument: a unit test that replaces every collaborator with a mock (an object that imitates it, §3) checks that your code talks to your mocks as you imagined. It does not check that the real parts fit together. You can have 500 green unit tests and SQL that does not parse.

**Both views agree on the real point: most tests should be fast and deterministic; a few should exercise the whole thing.** *Deterministic* means that the same code gives the same result on every run.

The shape also depends on the program. A pricing engine is full of rules, so it needs many unit tests. A service that reads JSON and writes rows has almost no rules. Its risk is in the SQL and the HTTP, so integration tests give more value there.

> 🎯 "I aim for the shape rather than a ratio. The question I ask about any test is: *if this fails, do I know what's broken?* Unit tests answer that precisely. E2E tests tell you something is wrong somewhere, which is valuable but expensive. So I want thorough unit coverage of business logic, integration tests at every boundary I own, and a handful of E2E tests covering the critical user journeys — for payments, that's authorize/capture/refund and nothing else."

### 1.5 The section in one minute

Tests give fast feedback and make change safe. Cost, time and random failures grow from unit to integration to E2E, so write many of the first, some of the second and few of the third. The trophy warns against unit tests that only verify mocks. Both agree: mostly fast and deterministic tests, plus a few that exercise the whole system. Put each check at the lowest level that can find the bug.

---

## 2. The test types

### 2.1 The map

| Type | Scope | Speed | Test doubles |
|---|---|---|---|
| **Unit** | One function/class in isolation | ms | Everything external |
| **Integration** | Component + a real dependency (DB, queue) | 10 ms–s | Only what's outside the boundary |
| **Contract** | The agreement between two services | fast | The other service is replaced by the contract |
| **E2E** | Whole system through the real UI/API | seconds–min | Nothing you own |
| **Smoke** | Post-deploy sanity | seconds | — |
| **Load / stress / soak** | Performance under load | long | — |
| **Chaos** | Behaviour under injected failure | long | — |
| **Property-based** | Invariants over generated inputs (`hypothesis`) | varies | — |
| **Mutation** | Tests the tests (`mutmut`) | slow | — |

A **test double** is any object that replaces a real dependency in a test. §3 explains the kinds.

What each of the less familiar types does:

- **Smoke test.** After a deployment, a script calls two or three endpoints: does `/health` answer 200, can a test user log in? It answers "is it alive?", not "is it correct?". If it fails, roll back.
- **Load test.** Send the traffic you expect at peak and check the latency target. **Stress test**: increase the traffic until something breaks, to learn the limit and what breaks first. **Soak test**: keep normal load for hours, to find slow problems such as memory leaks. Common tools are `k6` and Locust, in which a scenario is a Python class.
- **Chaos test.** Cause a failure on purpose, for example stop one database replica, and check that the system survives as designed. Start in a test environment.
- **Property-based** and **mutation** tests are explained in §5.

People disagree on the word *unit*. Some isolate every class. Others let `RefundService` use the real `Payment` and replace only what leaves the process. This chapter uses the second meaning: a unit test touches no network, no disk and no real clock.

### 2.2 Integration vs E2E

This was on your interview list:

> 🎯 "An integration test verifies that **my component works correctly with a real dependency** — my repository against a real Postgres in a container, say. It's scoped to a boundary I own, it's deterministic, and if it fails I know which boundary broke.
>
> An E2E test exercises the **whole system as a user would**, through the public interface, with everything real. It has the highest confidence and the highest cost — it's slow, it needs the full environment, and when it fails the diagnostic is 'something, somewhere.' So I keep E2E to the critical paths and push everything else down the pyramid."

The follow-up is usually **"which integration test cases would you write?"** That is the topic your interviewer had no time for. Do not repeat the business rules at this level. Test what only the real dependency can tell you. For the repository of the refund service:

| Case | Why a fake cannot find the bug |
|---|---|
| Save a payment and read it back | Column types, time zones, a misspelled column |
| Unknown id | What the driver returns for zero rows |
| A duplicate id is refused | The unique constraint lives in the database |
| Two refunds at the same moment | Row locks exist only in the real database (§6.6) |
| The migrations run on an empty database | Production starts from the migrations, not from your models |

And for the HTTP adapter of the provider: a success, a business refusal, a 5xx answer, a timeout, and a response with a missing field.

### 2.3 Contract testing: the underrated one

**The problem.** The `orders` service calls the `payments` service. In its tests, `orders` uses a fake that answers `{"status": "captured"}`. Then the payments team renames the field to `state`. Their tests are green, because they updated them. The tests of `orders` are green, because the fake still says `status`. Production breaks.

One answer is an E2E test with both services running. With ten services that means ten deployments, ten sets of test data and ten reasons to fail.

**The mechanism.** A **contract** is a file that states a request and the response the consumer relies on. Both sides are tested against the same file, separately:

```text
consumer (orders)                                        provider (payments)
  its fake answers what the contract says                  its real handler gets the request
  → "does my code understand this answer?"                 → "do I really answer this?"
                     └────────►  contract file  ◄────────┘
```

A minimal version, without any tool:

```python
import json

CONTRACT = json.loads("""
{"request":  {"method": "GET", "path": "/payments/p-1"},
 "response": {"status": 200, "body": {"id": "p-1", "status": "captured"}}}
""")


# ---- consumer side: its code is tested against the contract's answer ----
def can_ship(payment: dict[str, str]) -> bool:
    return payment["status"] == "captured"


assert can_ship(CONTRACT["response"]["body"])


# ---- provider side: its real handler must produce what the contract promises ----
def handler_v1(path: str) -> tuple[int, dict[str, str]]:
    return 200, {"id": path.rsplit("/", 1)[1], "status": "captured", "currency": "CHF"}


def handler_v2(path: str) -> tuple[int, dict[str, str]]:            # somebody renamed a field
    return 200, {"id": path.rsplit("/", 1)[1], "state": "captured", "currency": "CHF"}


def missing_fields(handler) -> list[str]:
    status, body = handler(CONTRACT["request"]["path"])
    assert status == CONTRACT["response"]["status"]
    return [key for key, value in CONTRACT["response"]["body"].items() if body.get(key) != value]


print("v1 breaks:", missing_fields(handler_v1))
print("v2 breaks:", missing_fields(handler_v2))
```

Output:

```text
v1 breaks: []
v2 breaks: ['status']
```

Version 1 returns an extra field, `currency`, and that is allowed. The consumer states only what it uses, so the provider stays free to add things. Version 2 fails **in the provider's own CI**, before deployment.

This is **consumer-driven contract testing**: the consumers write the contracts. **Pact** is the best-known tool for it. The consumer's test runs against a mock server from Pact and produces the contract file. A shared server, the *Pact Broker*, stores it. The provider's CI replays every contract against the real provider. For events, a **schema registry** plays a similar role: a server that stores the message schemas and refuses incompatible changes.

A contract checks the form of the conversation, not whether the refund was correct. The provider still needs its own tests.

> 🎯 "In a microservices setup, E2E tests across services are brutally expensive and flaky. **Consumer-driven contract testing** — Pact, or schema registries — lets each service verify independently that it honours the contract, without spinning up the others. You get most of the integration confidence at unit-test speed. That's what I'd reach for instead of a large cross-service E2E suite."

(*Flaky* means that a test sometimes passes and sometimes fails with the same code; see §6.8.)

### 2.4 The section in one minute

Unit: my logic, nothing external. Integration: one component with one real dependency; test what a fake cannot tell you, such as SQL, constraints and locks. E2E: the whole system as a user, only for critical journeys. Contract: consumer and provider are tested separately against one shared file, which finds breaking changes without starting both. Smoke says "alive", load says "fast enough", stress finds the limit, soak finds leaks, chaos checks that failures are survived.

---

## 3. Test doubles — be precise, most people aren't

### 3.1 The problem and the five kinds

`RefundService` needs a payment provider. A test must not return real money, must not wait for a network, and must be able to say "now the provider refuses". So the test passes an object that takes the provider's place, like a stunt double in a film.

| Double | Definition |
|---|---|
| **Dummy** | Passed but never used — fills a parameter |
| **Stub** | Returns canned answers. **No assertions.** |
| **Spy** | A stub that also records how it was called |
| **Mock** | Pre-programmed with **expectations**; asserts on the interaction |
| **Fake** | A working lightweight implementation — for example an in-memory repository |

In conversation people say "mock" for all five. In an interview, use the exact word.

### 3.2 The fakes and spies of our project

```python
# tests/fakes.py
from dataclasses import replace

from refunds.domain import Payment


class InMemoryPayments:
    """Fake: really stores and returns payments, without a database."""

    def __init__(self) -> None:
        self._rows: dict[str, Payment] = {}

    def add(self, payment: Payment) -> None:
        self._rows[payment.id] = replace(payment)      # store a copy

    def get(self, payment_id: str) -> Payment:
        return replace(self._rows[payment_id])         # return a copy; unknown id → KeyError

    def save(self, payment: Payment) -> None:
        self._rows[payment.id] = replace(payment)


class SpyGateway:
    """Stub + memory: always answers 'ref-1' and records each call."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, int]] = []

    def refund(self, payment_id: str, amount: int) -> str:
        self.calls.append((payment_id, amount))
        return "ref-1"


class SpyEvents:
    def __init__(self) -> None:
        self.published: list[tuple[str, dict[str, object]]] = []

    def publish(self, name: str, payload: dict[str, object]) -> None:
        self.published.append((name, payload))
```

`replace(payment)` from `dataclasses` creates a copy. The copy matters. If the fake returned its own stored object, then changing the payment would change the "database" without `save`. A test would stay green even if the service forgot to call `save`. **A fake must have the same observable behaviour as the real thing**, and §4.6 shows how to prove that.

### 3.3 All five kinds in one test file

To run this file, first create the project with the commands and the configuration of §4.2.

```python
# tests/unit/test_doubles_tour.py
from datetime import UTC, datetime
from unittest.mock import create_autospec

import pytest

from fakes import InMemoryPayments, SpyEvents, SpyGateway
from refunds.domain import Payment, RefundRejected
from refunds.service import RefundGateway, RefundService

NOW = datetime(2026, 12, 1, 12, tzinfo=UTC)


def stored_payment() -> InMemoryPayments:
    payments = InMemoryPayments()                                  # fake
    payments.add(Payment("p-1", captured=1_000, captured_at=NOW))
    return payments


def test_refund_is_stored_and_sent_to_the_provider() -> None:
    payments, gateway, events = stored_payment(), SpyGateway(), SpyEvents()     # fake, spy, spy
    service = RefundService(payments, gateway, events, clock=lambda: NOW)       # the lambda is a stub

    reference = service.refund("p-1", 400)

    assert reference == "ref-1"                                    # the result
    assert payments.get("p-1").refunded == 400                     # the new state
    assert gateway.calls == [("p-1", 400)]                         # what the spy recorded


def test_rejected_refund_never_reaches_the_provider() -> None:
    gateway = create_autospec(RefundGateway, instance=True)        # mock
    dummy = object()                                               # dummy: must not be used at all
    service = RefundService(stored_payment(), gateway, dummy, clock=lambda: NOW)

    with pytest.raises(RefundRejected):
        service.refund("p-1", 5_000)

    gateway.refund.assert_not_called()                             # expectation on the interaction
```

Reading it:

- The first test checks the **result**, the **state** and the recorded calls. It says nothing about the order or number of internal steps.
- In the second test the interaction *is* the behaviour: money must not leave. So a mock is the right tool.
- The dummy is an `object()`. If the service tried to publish an event for a rejected refund, `object()` has no `publish` method and the test would fail with `AttributeError`.
- `pytest.raises(X)` passes if the block raises `X`, and fails if it does not.

### 3.4 Stub or mock: the distinction that matters

> 🎯 "A stub answers questions; a mock verifies conversations. If I assert `mock.assert_called_once_with(...)`, I'm testing *how* the code achieves the result, which couples the test to the implementation and makes refactoring break tests that should still pass. So I stub inputs and assert on outputs where I can, and reserve mock-style interaction assertions for cases where the interaction *is* the behaviour — like 'did we actually publish the event.'"

**Refactoring** means changing the structure without changing the behaviour. An example of the coupling: today the service calls `payments.get(id)`. Tomorrow you replace it with `payments.get_many([id])` for speed. The behaviour is the same. A test with `payments.get.assert_called_once_with("p-1")` fails, although nothing is broken. The test that reads the final state still passes.

### 3.5 `unittest.mock`, and its trap

`unittest.mock` is the mocking module of the standard library. A `Mock()` accepts any call and any attribute, and records everything:

```python
from unittest.mock import Mock, create_autospec


class Gateway:
    def refund(self, payment_id: str, amount: int) -> str:
        raise RuntimeError("would call the network")


loose = Mock()
loose.refund.return_value = "ref-1"                       # stub: a fixed answer
print(loose.refund("p-1", 400), loose.refund.call_args)   # spy: the last call
print(type(loose.refnud("p-1")).__name__)                 # typo in the method name: accepted

loose.refund.side_effect = TimeoutError("provider is slow")      # the next calls raise
try:
    loose.refund("p-1", 400)
except TimeoutError as error:
    print("raised:", error)

strict = create_autospec(Gateway, instance=True)          # copies names and signatures from Gateway
for call in (lambda: strict.refnud("p-1"), lambda: strict.refund("p-1")):
    try:
        call()
    except (AttributeError, TypeError) as error:
        print(type(error).__name__, "-", error)
```

Output:

```text
ref-1 call('p-1', 400)
Mock
raised: provider is slow
AttributeError - Mock object has no attribute 'refnud'
TypeError - missing a required argument: 'amount'
```

The second line, `Mock`, is the trap. The production code can call a method that does not exist, and a loose `Mock` says yes. The test is green and production crashes. **Use `create_autospec(TheClass, instance=True)`**, which allows only real methods with their real parameters. `instance=True` means "imitate an object of this class", not the class itself.

### 3.6 Where to `patch`

Sometimes a dependency is not injected but imported. `patch` replaces a name in a module during the test and restores it afterwards.

```python
from unittest.mock import Mock, patch
# patch where it's USED, not where it's defined — the classic mistake
@patch("myapp.service.fetch_rate")       # ✅
# @patch("myapp.rates.fetch_rate")       # ❌ service.py already has its own reference
def test_fetch(fetch_rate: Mock) -> None: ...
```

To see why, look at what an import does. `from myapp.rates import fetch_rate` creates a **new name** in the module `myapp.service` that points to the same function. Afterwards there are two names:

```text
before          myapp.rates.fetch_rate ───────► real function ◄─────── myapp.service.fetch_rate

patch "myapp.rates.fetch_rate":
                myapp.rates.fetch_rate ───────► Mock
                myapp.service.fetch_rate ─────► real function      ← the service still uses this one

patch "myapp.service.fetch_rate":
                myapp.service.fetch_rate ─────► Mock               ✅
```

You can see it in one runnable file. The code builds two small modules in memory, so that no files are needed:

```python
import sys
import types
from unittest.mock import patch

rates = types.ModuleType("rates")
exec("def fetch_rate(pair): return 'real rate'", rates.__dict__)
sys.modules["rates"] = rates                      # now "import rates" finds it

service = types.ModuleType("service")
sys.modules["service"] = service
exec("from rates import fetch_rate\ndef quote(): return fetch_rate('EURCHF')", service.__dict__)

with patch("rates.fetch_rate", return_value="fake rate"):
    print("patched where defined:", service.quote())
with patch("service.fetch_rate", return_value="fake rate"):
    print("patched where used   :", service.quote())
print("after the block      :", service.quote())
```

Output:

```text
patched where defined: real rate
patched where used   : fake rate
after the block      : real rate
```

One detail: if `service.py` writes `import rates` and calls `rates.fetch_rate(...)`, the name is looked up in `rates` at call time. Then patching `rates.fetch_rate` works. The rule covers both cases: **patch the name where the code under test looks it up.** This is the most common mocking bug in Python and a good one to state.

As a decorator, `@patch(...)` passes the mock as an extra argument to the test. `patch(..., autospec=True)` gives the strict version from §3.5.

### 3.7 Prefer fakes to mocks where feasible

An in-memory repository that implements the same Protocol as the real one gives you fast tests without mock brittleness. **That's the payoff of Dependency Inversion from Day 22.** If a test needs five `patch` calls, the code is telling you that its dependencies are hidden in imports. Inject them instead.

Rule of choice:

| Situation | Use |
|---|---|
| A value the code reads (time, rate, configuration) | Stub |
| Storage with several operations | Fake |
| "Did we send it?" is the requirement | Spy or mock |
| A third-party library deep inside | Wrap it in your own adapter, then fake the adapter |

The last row has a name: **do not mock what you do not own**. If you mock `requests` directly, you write down your belief about how `requests` behaves, and nobody checks the belief.

### 3.8 The section in one minute

Dummy fills a parameter, stub answers, spy records, mock expects, fake works. Stub inputs, assert on outputs and state, and verify calls only when the call is the behaviour. Loose mocks accept typos, so use `create_autospec`. Patch the name where it is looked up. Prefer injected fakes; make them copy what they store, and check them against the real implementation.

---

## 4. pytest vs unittest — explicitly asked in your interview

### 4.1 The same test twice

**`unittest`** is in the standard library. It follows the *xUnit* style that came from Smalltalk and Java: a test is a method of a class, and checks are methods such as `assertEqual`. **`pytest`** is a separate package: a test is a function, and checks are the ordinary `assert` statement.

```python
# tests/unit/test_domain_unittest.py
import unittest
from datetime import UTC, datetime

from refunds.domain import Payment


class RefundTest(unittest.TestCase):
    def setUp(self) -> None:                                  # runs before each test method
        self.now = datetime(2026, 12, 1, tzinfo=UTC)
        self.payment = Payment("p-1", captured=1_000, captured_at=self.now)

    def test_full_refund_is_allowed(self) -> None:
        self.payment.refund(1_000, now=self.now)
        self.assertEqual(self.payment.refunded, 1_000)
```

```python
# tests/unit/test_domain.py
from datetime import UTC, datetime, timedelta

import pytest

from refunds.domain import REFUND_WINDOW, Payment, RefundRejected

NOW = datetime(2026, 12, 1, tzinfo=UTC)


def test_full_refund_is_allowed() -> None:
    payment = Payment("p-1", captured=1_000, captured_at=NOW)
    payment.refund(1_000, now=NOW)
    assert payment.refunded == 1_000
```

| | `unittest` | `pytest` |
|---|---|---|
| Style | xUnit classes, `setUp`/`tearDown` | Plain functions |
| Assertions | `assertEqual`, `assertTrue`, … | Plain `assert` with rewriting for rich output |
| Fixtures | Class-based inheritance | **Function-based, composable, scoped** |
| Parameterisation | `subTest`, awkward | `@pytest.mark.parametrize` |
| Plugins | Few | **Huge ecosystem** |
| In stdlib | ✅ | ❌ |

pytest also runs `unittest` classes, so a project can move step by step.

### 4.2 Setting up and running

`uv` is the project and package manager used in this repo. These commands create the project:

```bash
uv init --package refunds && cd refunds       # creates pyproject.toml and src/refunds/__init__.py
uv add sqlalchemy "psycopg[binary]" httpx2    # what the service needs
uv add --dev pytest pytest-cov pytest-asyncio pytest-randomly pytest-xdist hypothesis "testcontainers[postgres]" mutmut
mkdir -p tests/unit tests/integration         # then create the files shown in this chapter
```

Add this to `pyproject.toml`:

```toml
[tool.pytest]                    # needs pytest 9 or later; older versions use [tool.pytest.ini_options]
testpaths = ["tests"]            # where to look
pythonpath = ["tests"]           # makes "from fakes import ..." work
strict_markers = true            # a misspelled marker is an error
markers = ["integration: needs Docker"]
```

`uv run pytest` finds files named `test_*.py`, and in them functions named `test_*`. This is called **collection**. Each test ends as passed (`.`), failed (`F`), error in the setup (`E`) or skipped (`s`).

When an assertion fails, pytest shows the values. If the test expected 900, the output would look like this (expected output, shortened):

```text
    def test_full_refund_is_allowed() -> None:
        payment = Payment("p-1", captured=1_000, captured_at=NOW)
        payment.refund(1_000, now=NOW)
>       assert payment.refunded == 900
E       AssertionError: assert 1000 == 900
E        +  where 1000 = Payment(id='p-1', captured=1000, ...).refunded
```

A plain Python `assert` would give only `AssertionError`. pytest rewrites the `assert` statements of test files while importing them, so that it can report each part of the expression. That is **assertion rewriting**.

The commands you use every day:

| Command (after `uv run`) | Effect |
|---|---|
| `pytest -x` | Stop at the first failure |
| `pytest --lf` | Run only the tests that failed last time |
| `pytest -k "refund and not window"` | Run tests whose name matches the expression |
| `pytest -m "not integration"` | Select by marker (§4.5) |
| `pytest --durations=10` | Show the ten slowest tests |
| `pytest -n auto` | Run in parallel, one process per CPU core (`pytest-xdist`) |

### 4.3 Fixtures

**The problem.** Ten tests need a service with a stored payment. Copying five setup lines into each test hides what the test is about. `setUp` in a base class shares the code, but then every test gets all of it, and two base classes are hard to combine.

A **fixture** is a function that prepares something a test needs. A test asks for it by naming it as a parameter.

```python
# tests/conftest.py
from datetime import UTC, datetime

import pytest

from fakes import InMemoryPayments, SpyEvents, SpyGateway
from refunds.domain import Payment
from refunds.service import RefundService


@pytest.fixture
def now() -> datetime:
    return datetime(2026, 12, 1, 12, tzinfo=UTC)


@pytest.fixture
def payments(now: datetime) -> InMemoryPayments:              # a fixture can use another fixture
    repository = InMemoryPayments()
    repository.add(Payment("p-1", captured=1_000, captured_at=now))
    return repository


@pytest.fixture
def gateway() -> SpyGateway:
    return SpyGateway()


@pytest.fixture
def events() -> SpyEvents:
    return SpyEvents()


@pytest.fixture
def service(payments: InMemoryPayments, gateway: SpyGateway, events: SpyEvents,
            now: datetime) -> RefundService:
    return RefundService(payments, gateway, events, clock=lambda: now)
```

```python
# tests/unit/test_service.py
import pytest

from fakes import InMemoryPayments, SpyEvents, SpyGateway
from refunds.domain import RefundRejected
from refunds.service import RefundService


def test_partial_refund_is_stored(service: RefundService, payments: InMemoryPayments) -> None:
    service.refund("p-1", 400)
    assert payments.get("p-1").refunded == 400


def test_refund_publishes_an_event(service: RefundService, events: SpyEvents) -> None:
    service.refund("p-1", 400)
    assert events.published == [("payment.refunded", {"payment_id": "p-1", "amount": 400})]


def test_nothing_happens_after_a_rejection(
    service: RefundService, payments: InMemoryPayments, gateway: SpyGateway, events: SpyEvents
) -> None:
    with pytest.raises(RefundRejected, match="more than was captured"):
        service.refund("p-1", 1_001)
    assert (payments.get("p-1").refunded, gateway.calls, events.published) == (0, [], [])
```

What pytest does for `test_partial_refund_is_stored`:

1. It reads the parameter names: `service` and `payments`.
2. `service` needs `payments`, `gateway`, `events` and `now`. pytest builds this dependency graph and creates each fixture once for this test. So the `payments` in the test and the one inside the service are **the same object**. That is why the assertion works.
3. It calls the test, and then the teardown code.

`match="..."` is a regular expression that must be found in the exception message.

**Where fixtures live.** Fixtures in a file called **`conftest.py`** are available to all tests in that directory tree, without an import. A nested `conftest.py` can add fixtures or override one by defining the same name.

**Setup and teardown.** With `yield`, the code before it is setup and the code after it is teardown. The teardown runs even if the test fails:

```python
import pytest
from collections.abc import Iterator


@pytest.fixture
def connection() -> Iterator[FakeConnection]:
    conn = FakeConnection()             # setup
    yield conn                          # the test runs here
    conn.close()                        # teardown
```

**Scope** decides how long pytest keeps the created object:

| `scope=` | Created once per | Use it for |
|---|---|---|
| `"function"` (default) | test | Anything a test can change |
| `"class"`, `"module"`, `"package"` | class, file, directory | Rarely needed |
| `"session"` | whole run | Expensive and safe to share: a database container |

A fixture may only use fixtures with the same or a longer life. If a session fixture asks for a function fixture, pytest stops with `ScopeMismatch`. The danger of a long scope is shared state: one test changes the object and the next one sees the change (§6.7).

Useful built-in fixtures: `tmp_path` (an empty directory for this test), `monkeypatch` (sets attributes or environment variables and restores them), `capsys` (the captured output of `print`), `caplog` (the captured log records).

### 4.4 Parametrization

**The problem.** The refund rules have several cases with the same structure. Copying the test eight times hides the differences. `parametrize` separates the logic from a table of cases:

```python
# tests/unit/test_domain.py (continued)
@pytest.mark.parametrize(
    ("already", "amount", "age", "reason"),
    [
        pytest.param(0, 0, timedelta(0), "positive", id="zero"),
        pytest.param(0, -1, timedelta(0), "positive", id="negative"),
        pytest.param(0, 1_001, timedelta(0), "captured", id="one-too-many"),
        pytest.param(600, 401, timedelta(0), "captured", id="sum-of-two-refunds"),
        pytest.param(0, 100, REFUND_WINDOW + timedelta(seconds=1), "window", id="one-second-late"),
    ],
)
def test_refund_is_rejected(already: int, amount: int, age: timedelta, reason: str) -> None:
    payment = Payment("p-1", captured=1_000, captured_at=NOW - age, refunded=already)
    with pytest.raises(RefundRejected, match=reason):
        payment.refund(amount, now=NOW)
    assert payment.refunded == already                       # a rejection changes nothing


@pytest.mark.parametrize(
    ("already", "amount", "age"),
    [(0, 1, timedelta(0)), (600, 400, timedelta(0)), (0, 1_000, REFUND_WINDOW)],
    ids=["smallest", "exactly-the-rest", "last-second"],
)
def test_refund_is_accepted_at_the_limit(already: int, amount: int, age: timedelta) -> None:
    payment = Payment("p-1", captured=1_000, captured_at=NOW - age, refunded=already)
    payment.refund(amount, now=NOW)
    assert payment.refunded == already + amount
```

Each row is a separate test with its own name, for example `test_refund_is_rejected[one-second-late]`. One failing row does not hide the others. The `id` is the text in the brackets, so write it for the person who reads the CI log.

The rows are not random. They are **boundary values**: the last accepted value and the first rejected one, because mistakes such as `<` instead of `<=` live there.

### 4.5 Markers

A **marker** is a label on a test. `parametrize` is a built-in one. Others are `@pytest.mark.skip(reason=...)` and `@pytest.mark.xfail(reason=...)`, which means "this is known to fail". You can define your own, such as `integration`, and select it with `-m`. A common setup: developers run `pytest -m "not integration"` all the time, and CI runs everything.

### 4.6 Testing against a real database

**The problem.** The SQL in the repository can only be proved right by the database you use in production. SQLite is not a substitute for PostgreSQL: it has no `SELECT … FOR UPDATE`, it is loose about column types, and its constraint behaviour differs. A test on SQLite can be green while the same statement fails in production.

The class to test. `text()` marks a string as SQL, `:id` is a parameter that the driver sends separately, and `FOR UPDATE` locks the row until the transaction ends:

```python
# src/refunds/sql_payments.py
from sqlalchemy import text
from sqlalchemy.orm import Session

from refunds.domain import Payment

SCHEMA = """
CREATE TABLE payment (
    id          text PRIMARY KEY,
    captured    bigint NOT NULL CHECK (captured > 0),
    captured_at timestamptz NOT NULL,
    refunded    bigint NOT NULL CHECK (refunded BETWEEN 0 AND captured)
)
"""


class SqlPayments:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, payment: Payment) -> None:
        self._session.execute(
            text("INSERT INTO payment (id, captured, captured_at, refunded) "
                 "VALUES (:id, :captured, :captured_at, :refunded)"),
            {"id": payment.id, "captured": payment.captured,
             "captured_at": payment.captured_at, "refunded": payment.refunded},
        )

    def get(self, payment_id: str) -> Payment:
        row = self._session.execute(
            text("SELECT id, captured, captured_at, refunded FROM payment WHERE id = :id FOR UPDATE"),
            {"id": payment_id},
        ).one_or_none()
        if row is None:
            raise KeyError(payment_id)
        return Payment(*row)

    def save(self, payment: Payment) -> None:
        self._session.execute(
            text("UPDATE payment SET refunded = :refunded WHERE id = :id"),
            {"refunded": payment.refunded, "id": payment.id},
        )
```

The fixtures start PostgreSQL in a container. **Testcontainers** is a library that starts a Docker container from the test, waits until it is ready and removes it at the end. You need a running Docker.

```python
# tests/integration/conftest.py — visible to every test in this directory and below, no import needed
from collections.abc import Iterator

import pytest
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session
from testcontainers.postgres import PostgresContainer

from refunds.sql_payments import SCHEMA


@pytest.fixture(scope="session")                     # one container for the whole test run
def engine() -> Iterator[Engine]:
    with PostgresContainer("postgres:18", driver="psycopg") as pg:      # use your production version
        eng = create_engine(pg.get_connection_url())
        with eng.begin() as conn:                    # begin(): commit at the end of the block
            conn.execute(text(SCHEMA))               # a real project runs its migrations here
        yield eng
        eng.dispose()                                # close the connection pool


@pytest.fixture                                      # default scope="function": fresh for every test
def session(engine: Engine) -> Iterator[Session]:
    """Transaction-per-test — rolled back, so tests are isolated and fast."""
    conn = engine.connect()
    txn = conn.begin()                               # the outer transaction
    test_session = Session(bind=conn, join_transaction_mode="create_savepoint")
    yield test_session
    test_session.close()
    txn.rollback()                                   # everything the test wrote disappears
    conn.close()
```

**Why a transaction per test?** Each test needs an empty table. Creating a container per test costs seconds. Deleting all rows costs milliseconds and is easy to forget. A rollback costs almost nothing and cannot leave anything behind.

There is one problem to solve: code under test may call `session.commit()`, which would make the data permanent. `join_transaction_mode="create_savepoint"` prevents that. The session then works inside a **savepoint**, a marker within a transaction to which you can roll back. Its `commit()` only releases the savepoint, and the outer transaction stays open.

Now the tests. This file also keeps the promise from §3.2: the **same tests run against the fake and the real repository**, so the fake cannot drift away.

```python
# tests/integration/test_payments_repository.py
from datetime import datetime

import pytest

from fakes import InMemoryPayments
from refunds.domain import Payment
from refunds.service import PaymentRepository
from refunds.sql_payments import SqlPayments

pytestmark = pytest.mark.integration                 # marks every test in this file


@pytest.fixture(params=["in_memory", "postgres"])    # every test runs once per value
def repository(request: pytest.FixtureRequest) -> PaymentRepository:
    if request.param == "in_memory":
        return InMemoryPayments()
    return SqlPayments(request.getfixturevalue("session"))      # ask for a fixture by name, only here


def test_save_then_get_returns_the_new_state(repository: PaymentRepository, now: datetime) -> None:
    repository.add(Payment("p-9", captured=1_000, captured_at=now))
    payment = repository.get("p-9")
    payment.refund(300, now=now)
    repository.save(payment)
    assert repository.get("p-9") == Payment("p-9", 1_000, now, refunded=300)


def test_a_change_without_save_is_not_visible(repository: PaymentRepository, now: datetime) -> None:
    repository.add(Payment("p-9", captured=1_000, captured_at=now))
    repository.get("p-9").refund(300, now=now)
    assert repository.get("p-9").refunded == 0


def test_unknown_id_raises_key_error(repository: PaymentRepository) -> None:
    with pytest.raises(KeyError):
        repository.get("missing")
```

`request` is a built-in fixture that describes the current test, and `request.param` is the current value from `params`. Three functions times two implementations give six tests.

**When rollback isolation is not enough.** The data is never committed, so a second connection cannot see it. Tests that need two connections (concurrency, §6.6) or a separate worker process must commit and then clean up themselves, usually with `TRUNCATE`, which empties a table quickly.

### 4.7 The interview answer, and plugins worth naming

> 🎯 "pytest, almost always. The two things that matter most: **fixtures compose** — you build a dependency graph of setup rather than inheriting from a base class, and scope them at function/class/module/session level so expensive setup like a database container happens once. And **parametrize** turns twelve near-identical tests into one with a table, which is where most of the readability win comes from. unittest's advantage is being in the stdlib, which occasionally matters for libraries with a no-dependency policy."

| Plugin or library | What it does |
|---|---|
| `pytest-cov` | Measures coverage (§5) |
| `pytest-xdist` | Runs tests in parallel processes |
| `pytest-asyncio` | Runs `async def` tests (§6.5) |
| `pytest-mock` | A `mocker` fixture around `unittest.mock` |
| `freezegun`, `time-machine` | Stop the clock (§6.2) |
| `hypothesis` | Property-based testing (§5) |
| `testcontainers` | Real databases and brokers in Docker |
| `respx`, `responses` | Fake HTTP answers for `httpx` and for `requests` |
| `pytest-randomly` | **Shuffles test order to catch inter-test dependencies** — a great one to mention |

### 4.8 The section in one minute

pytest: functions, plain `assert`, fixtures by parameter name, tables of cases with `parametrize`. A fixture's code after `yield` is teardown and runs even if the test fails. Scope decides how often it is created: containers once per session, mutable things per test. `conftest.py` shares fixtures with a directory tree. Database tests run against the real engine, with one container per run and one rolled-back transaction per test. Run the same repository tests against the fake and the real class.

---

## 5. Coverage — the topic time ran out on

### 5.1 What coverage measures

**The problem.** You have tests, and you want to know what they never touch. **Code coverage** is the share of the code that ran while the tests ran. The tool for Python is `coverage.py`, and `pytest-cov` connects it to pytest.

**The metrics:**

| Metric | Question | Strength |
|---|---|---|
| **Line** | Did this line run? | Weakest |
| **Branch** | Did each decision go both ways? | Better |
| **Path** | Did every combination of decisions run? | Impossible in practice: 10 independent `if`s give 2¹⁰ = 1,024 paths |
| **Mutation** | Does a test fail when I break the code? | Measures checking, not running |

Why is branch better than line? Look at this function, saved as `fees.py`:

```python
def fee(amount: int, premium: bool) -> int:
    rate = 29
    if premium:
        rate = 19
    return amount * rate // 1000


assert fee(10_000, premium=True) == 190
print("all lines ran")
```

Output:

```text
all lines ran
```

One test with `premium=True` runs all five lines of the function, so **line coverage is 100 %**. The ordinary customer, `premium=False`, was never tested. If `rate = 29` is wrong, nobody notices. **Branch coverage** sees it: the `if` on line 3 has two exits, to line 4 and to line 5, and only the first was used.

Run it with `uv run pytest --cov=refunds --cov-branch --cov-report=term-missing`. The options mean: measure the package `refunds`, count branches, and list what is missing. If `fee` lived in that package, its row would be (expected output):

```text
Name                  Stmts   Miss Branch BrPart  Cover   Missing
-----------------------------------------------------------------
src/refunds/fees.py       5      0      2      1    86%   3->5
```

`Stmts` counts statements and `Miss` those that never ran. `Branch` counts the possible jumps, and `BrPart` the decisions that went only one way. `3->5` names the missing jump from line 3 to line 5. The percentage is (5 statements + 1 branch used) / (5 + 2) = 86 %.

### 5.2 What coverage cannot tell you

Coverage says that code **ran**. It does not say that anybody checked the result:

```python
def fee(amount: int, premium: bool) -> int:
    rate = 19 if premium else 92                 # bug: should be 29
    return amount * rate // 1000


def test_fee() -> None:                          # 100 % line and branch coverage, no assertion
    fee(10_000, premium=True)
    fee(10_000, premium=False)


test_fee()
print("green")
```

Output:

```text
green
```

This leads to **Goodhart's law**: *when a measure becomes a target, it ceases to be a good measure.* Make "80 % coverage" the goal and people write tests that execute lines without asserting anything.

So read coverage in one direction only. **Low coverage proves that something is untested. High coverage does not prove that it is tested well.**

> 🎯 **"What's the right coverage target?"** — a question with a trap in it:
>
> "I'd resist naming a number as a goal, because coverage is a **useful signal and a terrible target**. 100% line coverage is achievable by a suite with no assertions at all — it proves the code ran, not that it's correct. And chasing a number produces tests for trivial getters while the complex conditional logic stays untested.
>
> What I actually use it for is finding **uncovered branches in code that matters**. I'd set a CI floor — 80% is a reasonable place — mostly as a ratchet to stop coverage silently decaying, and I'd enforce that **new code** is covered rather than demanding a big-bang backfill. I care much more about branch coverage than line coverage, because line coverage hides untested error paths.
>
> If I wanted to know whether the tests are actually good, I'd run **mutation testing** — `mutmut` introduces small changes and checks whether any test fails. Surviving mutants are places where you have coverage but no real verification. That's the honest measure, and it's usually humbling."

A **ratchet** is a tool that turns in one direction only: the floor may go up and never down. For "new code is covered", the tool `diff-cover` compares a coverage report with the Git diff and checks only the changed lines.

The configuration in `pyproject.toml`:

```toml
[tool.coverage.run]
branch = true                    # branch coverage, not just line
source = ["refunds"]

[tool.coverage.report]
fail_under = 80                  # exit with an error below this total
show_missing = true
exclude_also = ["if TYPE_CHECKING:", "raise NotImplementedError"]   # added to the default exclusions
```

A line with the comment `# pragma: no cover` is excluded by default. Use `exclude_also`, not the older `exclude_lines`: the older key replaces the default list, so the comment stops working unless you repeat it.

### 5.3 Mutation testing: test the tests

**The idea.** Break the code on purpose in one small place and run the tests. The broken version is a **mutant**. If a test fails, the mutant is *killed*, which is good. If all tests pass, it *survived*: you have found a bug that your suite would not notice.

By hand, on the most important line of the refund rule:

```python
from collections.abc import Callable

Rule = Callable[[int, int, int], bool]           # (captured, refunded, amount) -> allowed?

MUTANTS: dict[str, Rule] = {
    "original        ": lambda captured, refunded, amount: refunded + amount <= captured,
    "<= becomes <    ": lambda captured, refunded, amount: refunded + amount < captured,
    "+ becomes -     ": lambda captured, refunded, amount: refunded - amount <= captured,
    "refunded ignored": lambda captured, refunded, amount: amount <= captured,
}


def weak_suite(rule: Rule) -> bool:
    return rule(1_000, 0, 400) and not rule(1_000, 0, 5_000)


def strong_suite(rule: Rule) -> bool:            # adds the limit and an earlier refund
    return weak_suite(rule) and rule(1_000, 600, 400) and not rule(1_000, 600, 401)


for name, rule in MUTANTS.items():
    results = ["pass" if suite(rule) else "FAIL" for suite in (weak_suite, strong_suite)]
    print(name, "| weak:", results[0], "| strong:", results[1])
```

Output:

```text
original         | weak: pass | strong: pass
<= becomes <     | weak: pass | strong: FAIL
+ becomes -      | weak: FAIL | strong: FAIL
refunded ignored | weak: pass | strong: FAIL
```

Both suites give 100 % line coverage. The weak one misses two serious bugs. The two rows that kill them are the boundary cases from §4.4.

`mutmut` does this automatically. `uv run mutmut run` creates the mutants and runs the relevant tests for each one; it prints the counts, with 🎉 for killed and 🙁 for survived. `uv run mutmut browse` shows the survivors as small diffs. For each one, either write the missing test or decide that the mutant is *equivalent*: the change does not alter the behaviour, so no test can kill it.

Tell it where the code is, and to use only the fast tests:

```toml
[tool.mutmut]
source_paths = ["src/"]
pytest_add_cli_args_test_selection = ["tests/unit"]
```

It is slow, because the tests run again for every mutant. Use it on the code where a mistake costs money, not on the whole repository in every CI run. Practice drill D4.5 in `practice/U04_architecture_delivery.md` does this on real code.

### Property-based testing — let the computer find the edge cases

Example-based tests check the cases you thought of. **Property-based tests** state a rule that must hold for *all* inputs, and the library (`hypothesis`) generates hundreds of inputs — including the nasty ones — and **shrinks** any failure to the smallest counterexample.

**The task.** Split an amount between several merchants by weight, without losing a Rappen. The obvious solution rounds each share. The correct one rounds down and then distributes the remainder:

```python
# src/refunds/allocation.py
def allocate(total: int, weights: list[int]) -> list[int]:
    whole = sum(weights)
    parts = [total * weight // whole for weight in weights]            # round down: never too much
    remainders = [total * weight % whole for weight in weights]
    by_remainder = sorted(range(len(weights)), key=lambda i: remainders[i], reverse=True)
    for i in by_remainder[: total - sum(parts)]:                       # the missing units, one each
        parts[i] += 1
    return parts
```

`allocate(100, [1, 1, 1])` gives `[34, 33, 33]`. The test:

```python
# tests/unit/test_allocation.py
from hypothesis import given, strategies as st

from refunds.allocation import allocate


@given(total=st.integers(min_value=0, max_value=10**12),
       weights=st.lists(st.integers(min_value=1, max_value=1000), min_size=1, max_size=20))
def test_allocation_never_loses_a_rappen(total: int, weights: list[int]) -> None:
    parts = allocate(total, weights)
    assert sum(parts) == total                     # nothing created or lost
    assert all(p >= 0 for p in parts)
    assert len(parts) == len(weights)
```

A **strategy** describes how to generate values: `st.integers(...)` generates integers in a range, `st.lists(...)` lists of them. `@given` runs the test many times, by default with 100 generated examples.

**What shrinking gives you.** Suppose `allocate` used `round(total * weight / whole)`. The first failing input may be `total=730518, weights=[803, 17, 455, 9]`, which explains nothing. Hypothesis then tries simpler inputs that still fail. This block imitates that by searching from the smallest input upwards:

```python
from itertools import product


def broken_allocate(total: int, weights: list[int]) -> list[int]:
    return [round(total * weight / sum(weights)) for weight in weights]


smallest = next(
    (total, list(weights))
    for total, size in product(range(5), range(1, 4))
    for weights in product(range(1, 4), repeat=size)
    if sum(broken_allocate(total, list(weights))) != total
)
print("smallest counterexample:", smallest, "->", broken_allocate(*smallest))
```

Output:

```text
smallest counterexample: (1, [1, 1]) -> [0, 0]
```

One Rappen, two equal merchants, and both get zero, because Python rounds 0.5 to the even number 0. Now the bug is obvious. Hypothesis prints such a case as `Falsifying example: ...`, and saves it so that the next run tries it first.

Good properties for business code:

- **Round trip**: `parse(format(x)) == x`.
- **Invariant**: money is conserved, balances are never negative.
- **Oracle**: the fast version equals a simple slow version. An *oracle* is anything that knows the right answer; that is how `kata.py` works in this repo.
- **Idempotency**: `f(f(x)) == f(x)`, doing it twice changes nothing more.

Property tests do not replace examples. Examples document the intended behaviour, and properties search for what you forgot.

### 5.4 The section in one minute

Coverage shows what never ran. Prefer branch to line, because a line can run while one side of the decision was never tried. Coverage does not show that results are checked, so it is a signal and not a target (Goodhart). Use a floor as a ratchet and check new code. Mutation testing breaks the code and asks whether a test notices. Property-based testing generates inputs for a rule and shrinks a failure to the smallest case.

---

## 6. Determinism — tests that give the same answer every time

### 6.1 The problem

A test that depends on things outside its control passes on Tuesday and fails on Wednesday. The four usual culprits and their fixes:

| Source of non-determinism | Fix |
|---|---|
| **Time** (`datetime.now()`, "expires in 24 h", month boundaries) | Inject a clock, or freeze it: `freezegun.freeze_time("2026-11-30 23:59")` / `time-machine` |
| **Randomness** (IDs, sampling, shuffles) | Seed it (`random.Random(42)` passed in), or assert on properties rather than exact values |
| **Network** (real HTTP calls) | Fake the boundary (an adapter), mock the transport, or record-and-replay (`vcrpy`) |
| **Order and shared state** (a test that only passes after another) | Isolate state per test (transaction rollback, fresh fixtures); run with `pytest-randomly` to expose hidden dependencies |

Concurrency is the fifth. The next subsections take them one at a time.

### 6.2 Time

Our service receives `clock: Callable[[], datetime]`. In production that is `lambda: datetime.now(UTC)`, and in tests it returns a fixed value. The "last second" case of §4.4 is therefore exact and never depends on the day.

When old code calls `datetime.now()` directly, a library can stop the clock from outside:

```python
from datetime import UTC, datetime

from freezegun import freeze_time


def is_last_minute_of_month() -> bool:
    return datetime.now(UTC).strftime("%d %H:%M") == "30 23:59"


def test_month_boundary() -> None:
    with freeze_time("2026-11-30 23:59") as frozen:
        assert is_last_minute_of_month()
        frozen.tick(60)                          # move the clock forward by 60 seconds
        assert not is_last_minute_of_month()
```

`freezegun` replaces the Python time functions in the loaded modules. `time-machine` changes them at the C level, which is faster and also reaches code that kept its own reference. Both are good for existing code. For new code, prefer the injected clock, because the dependency is visible in the signature.

### 6.3 Randomness

Give the code its own generator: `def sample(rows, rng: random.Random)`. The test passes `random.Random(42)`. The number 42 is the **seed**, the start value: the same seed produces the same sequence. For generated identifiers, inject the function (`new_id: Callable[[], str]`), or assert the property that matters: two calls give different values. Never seed a generator that creates security tokens; those come from the `secrets` module.

### 6.4 HTTP

**The problem.** The adapter that calls the provider contains real logic: it builds the request, reads the answer and translates errors. You must test it without the provider. The example uses `httpx2`, the maintained continuation of the `httpx` client with the same API; with `httpx`, only the import changes.

```python
# src/refunds/http_gateway.py
import httpx2


class ProviderUnavailable(Exception):
    """We do not know whether the refund happened."""


class HttpRefundGateway:
    def __init__(self, client: httpx2.Client) -> None:
        self._client = client

    def refund(self, payment_id: str, amount: int) -> str:
        try:
            response = self._client.post("/refunds", json={"payment": payment_id, "amount": amount})
        except httpx2.TransportError as error:               # timeout, refused connection, ...
            raise ProviderUnavailable(str(error)) from error
        if response.status_code >= 500:
            raise ProviderUnavailable(f"provider answered {response.status_code}")
        response.raise_for_status()                          # a 4xx is our mistake: raise
        return response.json()["id"]
```

An HTTP client separates *what* to send from the **transport**, the part that opens sockets. `MockTransport` replaces only the transport by a function from request to response. Building the URL, encoding JSON and reading the status stay real:

```python
# tests/unit/test_http_gateway.py
import json
from collections.abc import Callable

import httpx2
import pytest

from refunds.http_gateway import HttpRefundGateway, ProviderUnavailable

Handler = Callable[[httpx2.Request], httpx2.Response]


def gateway_with(handler: Handler) -> HttpRefundGateway:
    transport = httpx2.MockTransport(handler)
    return HttpRefundGateway(httpx2.Client(base_url="https://provider.example", transport=transport))


def test_sends_the_amount_and_returns_the_reference() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        assert request.url.path == "/refunds"
        assert json.loads(request.content) == {"payment": "p-1", "amount": 400}
        return httpx2.Response(201, json={"id": "re-77"})

    assert gateway_with(handler).refund("p-1", 400) == "re-77"


def test_server_error_means_unknown() -> None:
    with pytest.raises(ProviderUnavailable, match="503"):
        gateway_with(lambda request: httpx2.Response(503)).refund("p-1", 400)


def test_timeout_means_unknown() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("no answer", request=request)

    with pytest.raises(ProviderUnavailable, match="no answer"):
        gateway_with(handler).refund("p-1", 400)
```

`respx` (for `httpx`) and `responses` (for `requests`) do the same with a pattern syntax. `vcrpy` records a real answer once into a file and replays it later. The limit of all of them: they repeat what you believed or saw on one day. Add a contract test, or a daily job against the provider's sandbox, to notice when the provider changes.

### 6.5 Async code

Calling an `async def` function only creates a coroutine; somebody must run it on an event loop. pytest does not do that by itself: without a plugin, an `async def` test fails with a message that async functions are not natively supported. `pytest-asyncio` creates a loop per test. Mark the test with `@pytest.mark.asyncio`, or set `asyncio_mode = "auto"` in `[tool.pytest]` so that every async test is collected.

```python
# src/refunds/notify.py
import asyncio
from collections.abc import Awaitable, Callable


async def notify_all(urls: list[str], send: Callable[[str], Awaitable[None]]) -> int:
    """Notify every URL at the same time; return how many succeeded."""
    results = await asyncio.gather(*(send(url) for url in urls), return_exceptions=True)
    return sum(1 for result in results if not isinstance(result, BaseException))
```

```python
# tests/unit/test_notify.py
from unittest.mock import AsyncMock

import pytest

from refunds.notify import notify_all


@pytest.mark.asyncio
async def test_one_failure_does_not_stop_the_others() -> None:
    send = AsyncMock(side_effect=[None, TimeoutError(), None])       # the second call raises
    assert await notify_all(["a", "b", "c"], send) == 2
    assert send.await_count == 3
```

`AsyncMock` is a mock whose calls can be awaited. With an ordinary `Mock`, `await send(url)` would raise `TypeError`, because its return value is not awaitable.

**Never sleep and hope.** A test that starts a background task, calls `sleep(0.1)` and checks the result is wrong in both directions: too short on a busy CI machine, too long everywhere else. Await the task itself if you can. If not, wait for the *condition*, with a time limit:

```python
import asyncio
import time
from collections.abc import Callable


async def wait_until(condition: Callable[[], bool], timeout: float = 2.0) -> None:
    deadline = time.monotonic() + timeout
    while not condition():
        if time.monotonic() > deadline:
            raise AssertionError("condition not reached in time")
        await asyncio.sleep(0.005)               # let the other tasks run, then look again


async def main() -> None:
    done: list[str] = []

    async def worker() -> None:
        await asyncio.sleep(0.02)
        done.append("receipt sent")

    task = asyncio.create_task(worker())
    await wait_until(lambda: bool(done))         # returns after about 20 ms, not after 2 s
    print(done)
    await task


asyncio.run(main())
```

Output:

```text
['receipt sent']
```

### 6.6 Concurrency

**The problem.** Two refunds of 700 arrive at the same time for a payment of 1,000. Both read `refunded = 0`, both pass the check, and 1,400 is returned. Starting two threads and hoping for the bad order almost always passes. **Force the order instead.** A `threading.Barrier(2)` makes each thread wait until two have arrived:

```python
# tests/unit/test_race.py
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from fakes import InMemoryPayments, SpyEvents, SpyGateway
from refunds.domain import Payment
from refunds.service import RefundService


class BothReadFirst(InMemoryPayments):
    """Forces the dangerous order: nobody continues until both threads have read."""

    def __init__(self) -> None:
        super().__init__()
        self._both_have_read = threading.Barrier(2)

    def get(self, payment_id: str) -> Payment:
        payment = super().get(payment_id)
        self._both_have_read.wait(timeout=2)
        return payment


def test_without_a_lock_two_refunds_exceed_the_capture(
    gateway: SpyGateway, events: SpyEvents, now: datetime
) -> None:
    payments = BothReadFirst()
    payments.add(Payment("p-1", captured=1_000, captured_at=now))
    service = RefundService(payments, gateway, events, clock=lambda: now)

    with ThreadPoolExecutor(2) as pool:
        futures = [pool.submit(service.refund, "p-1", 700) for _ in range(2)]
        for future in futures:
            future.result(timeout=5)

    assert sum(amount for _, amount in gateway.calls) == 1_400       # the bug, on every run
```

This test documents the danger: the Python rule alone is not enough. The protection is the row lock (`FOR UPDATE`) in `SqlPayments.get`, and only a real PostgreSQL can prove it:

```python
# tests/integration/test_refund_race.py
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from fakes import SpyEvents, SpyGateway
from refunds.domain import Payment, RefundRejected
from refunds.service import RefundService
from refunds.sql_payments import SqlPayments


@pytest.mark.integration
def test_the_row_lock_allows_only_one_refund(engine: Engine, now: datetime) -> None:
    with Session(engine) as session, session.begin():                # committed: both threads see it
        SqlPayments(session).add(Payment("p-race", captured=1_000, captured_at=now))
    start = threading.Barrier(2)

    def attempt() -> str:
        with Session(engine) as session, session.begin():            # one connection per thread
            service = RefundService(SqlPayments(session), SpyGateway(), SpyEvents(), lambda: now)
            start.wait(timeout=5)                                    # both start together
            try:
                service.refund("p-race", 700)
                return "accepted"
            except RefundRejected:
                return "rejected"

    try:
        with ThreadPoolExecutor(2) as pool:
            futures = [pool.submit(attempt) for _ in range(2)]
            assert sorted(f.result(timeout=10) for f in futures) == ["accepted", "rejected"]
    finally:
        with Session(engine) as session, session.begin():            # no rollback here: clean up
            session.execute(text("DELETE FROM payment WHERE id = 'p-race'"))
```

The first transaction gets the lock. The second waits inside `get`. When the first commits, the second reads the new value 700 and the rule rejects it. The barrier now stands *before* the read: if it stood after it, as in the previous test, the thread with the lock would wait for the blocked one until the timeout. Remove `FOR UPDATE` and run the test several times; it should start to fail. **Always check once that a test can fail.**

### 6.7 Order and shared state

A module-level cache, an environment variable or a session-scoped object that one test changes can make another test pass or fail. The suite is green until somebody runs one file alone. `pytest-randomly` shuffles the order in each run and prints the seed at the top. To repeat a failing order, pass the printed seed: `pytest --randomly-seed=1234`.

The cure is always the same: create state in a function-scoped fixture, and restore globals with `monkeypatch`. A test must be able to run alone, in any order, and in parallel with the others.

### 6.8 Flaky tests

A **flaky** test gives different results for the same code. The arithmetic shows why a small rate matters. With 500 tests that each fail randomly once in 1,000 runs, the suite is green with probability 0.999⁵⁰⁰ ≈ 0.61. Four runs in ten are red for no reason, and people start to press "run again" without reading.

> 🎯 "A flaky test is worse than no test, because it trains the team to ignore failures. My rule is that a flaky test gets quarantined immediately and fixed or deleted within the sprint. The usual causes are time dependence (fix with `freezegun`), shared state between tests (fix with proper isolation — `pytest-randomly` finds these), and real async races in the code, which are the valuable ones because the test is telling you about a genuine bug."

**Quarantine** means: move the test out of the run that blocks merging, with a ticket and an owner, and keep running it separately. To find the cause:

1. Read the failure: is it a timeout, a different order, a date?
2. Repeat it: `for i in $(seq 50); do uv run pytest path::test_name || break; done` runs it up to 50 times and stops at the first failure.
3. If it never fails alone, the cause is another test. Run the whole file with the seed of the failed run.
4. If it fails only on CI, compare time zone, number of cores and parallel mode.

Automatic retries (`pytest-rerunfailures`) hide the symptom. If you use them, count the retries and look at the list.

### 6.9 The section in one minute

Same code, same result. Inject the clock, the random generator and the ID function. Replace HTTP at the transport, so that the adapter's own logic stays under test. Await tasks or poll a condition with a limit; never sleep and hope. Force dangerous interleavings with a barrier, and prove locks against the real database. Isolate state per test and shuffle the order. Quarantine flaky tests, then fix or delete them, because some of them show real races.

---

## 7. TDD — also on your list

### 7.1 One cycle, step by step

**TDD** is test-driven development: you write the test before the code. One cycle has three steps, called **Red → Green → Refactor**. Write a failing test, write the minimum code to pass it, then improve the design with the test as a safety net.

A new requirement arrives: *"Support wants to refund whatever is left, without calculating the amount."*

**Red.** Write the test for behaviour that does not exist:

```python
# tests/unit/test_refund_rest.py
from datetime import UTC, datetime

from refunds.domain import Payment

NOW = datetime(2026, 12, 1, tzinfo=UTC)


def test_refundable_is_what_is_left() -> None:
    assert Payment("p-1", captured=1_000, captured_at=NOW, refunded=600).refundable == 400
```

Run it. It fails with `AttributeError: 'Payment' object has no attribute 'refundable'`. That is the reason you expected, so the test really checks the new thing. Writing the test first also forced a design decision: the caller should ask the payment, not calculate outside.

**Green.** The smallest code that passes, inside `Payment`:

```python
@property
def refundable(self) -> int:
    return self.captured - self.refunded
```

**Refactor.** The same subtraction is hidden in `refund()`. Now that tests protect both, use the new name there: `if amount > self.refundable:` replaces `if self.refunded + amount > self.captured:`. Run all tests. They pass, and the rule reads like the sentence of the requirement.

One cycle takes a few minutes. The next test would be `service.refund_rest("p-1")`.

### 7.2 The opinion they ask for

> 🎯 "The value I get from TDD isn't primarily correctness — it's **design pressure**. Code that's hard to test is usually code with too many dependencies or unclear responsibilities, and writing the test first surfaces that before you've built on top of it. It also guarantees the test actually fails when the behaviour is absent, which is more than you can say for tests written afterwards.
>
> I'm not dogmatic about it. For a well-understood transformation with clear inputs and outputs, TDD is natural. For exploratory work where I don't yet know the shape of the solution, I'll spike first, then write the tests and refactor. What I do hold to is that the test exists before the PR."

A **spike** is a short experiment that you throw away; its result is knowledge, not code. For a bug, the test-first order is almost always right: write the test that reproduces the bug, see it fail, then fix. The test stays as protection against a regression.

### 7.3 Related words

- **Arrange-Act-Assert (AAA)**: the structure of a readable test. Prepare the data, perform *one* action, check the result, with a blank line between the parts. The first test in §3.3 has this form.
- **FIRST**: a good test is Fast, Isolated (independent of other tests), Repeatable (deterministic), Self-validating (passes or fails without a person reading output) and Timely (written close to the code).
- **BDD** (behaviour-driven development): describe behaviour in words that non-engineers share, as *Given / When / Then*. **Gherkin** is the file format for such sentences, and tools such as `behave` or `pytest-bdd` connect each sentence to a Python function. It pays off if business people really read the files. Otherwise it is an extra layer to maintain.

```text
Scenario: refund after the window
  Given a payment of CHF 10.00 captured 31 days ago
  When support refunds CHF 1.00
  Then the refund is rejected with "refund window closed"
```

### 7.4 The complete suite

Starting from nothing, the refund service now has this suite:

```text
refunds/
├── pyproject.toml                       pytest and coverage configuration (§4.2, §5.2)
├── src/refunds/                         domain, service, sql_payments, http_gateway, notify, allocation
└── tests/
    ├── fakes.py                         in-memory repository and spies (§3.2)
    ├── conftest.py                      now, payments, gateway, events, service (§4.3)
    ├── unit/                            no network, no disk, no real clock: the whole folder in seconds
    │   ├── test_domain.py               rules and their limits (§4.4)
    │   ├── test_service.py              the use case: state, provider call, event (§4.3)
    │   ├── test_http_gateway.py         requests and error translation (§6.4)
    │   ├── test_notify.py               async code (§6.5)
    │   ├── test_race.py                 the danger without a lock (§6.6)
    │   └── test_allocation.py           property-based (§5)
    └── integration/                     needs Docker
        ├── conftest.py                  container, transaction per test (§4.6)
        ├── test_payments_repository.py  fake and PostgreSQL keep the same promises (§4.6)
        └── test_refund_race.py          the lock works (§6.6)
```

Run `uv run pytest -m "not integration"` while you work, and `uv run pytest --cov=refunds --cov-branch` before you push. Missing on purpose are a contract test with the provider and one E2E test of "refund a captured payment" against a deployed environment. They live outside this repository's fast suite.

If you were asked "in which order would you add tests to an untested service?", the answer is different from this chapter's order. First one or two broad tests around the critical journey, as a safety net. Then a test for every bug you fix. Then unit tests for each part that you extract.

### 7.5 The section in one minute

Red: a test that fails for the right reason. Green: the least code. Refactor: improve with the tests as a net. The main benefit is pressure towards simple dependencies. Reproduce bugs with a test first. Structure tests as Arrange-Act-Assert, keep them FIRST, and use BDD only when non-engineers read the scenarios.

---

## 8. Self-check

1. Draw the pyramid and justify the shape. What's the trophy's counter-argument?
2. Integration vs E2E — scope, cost, and diagnostic value.
3. What is contract testing and what problem does it solve?
4. Stub vs mock vs fake vs spy. When does each fit?
5. Why does asserting on mock calls make refactoring harder?
6. Where do you `patch`, and why is that the common bug?
7. pytest vs unittest — the two things that actually matter.
8. What does fixture *scope* control? Why transaction-per-test?
9. Why is 100% coverage not a goal? What's a better measure?
10. Line vs branch coverage — why prefer branch?
11. What is TDD's main benefit, in your view?
12. How do you handle a flaky test?
13. What's in a `conftest.py`, and what do fixture scopes control?
14. Write a property-based test for a money allocation function. What does shrinking give you?
15. Name four sources of non-determinism in tests and the fix for each.
16. What is Goodhart's law and how does it apply to coverage?
17. Which integration test cases would you write for a repository, and why not repeat the business rules there?
18. What goes wrong with a plain `Mock()`, and what do you use instead?
19. How do you test that two simultaneous refunds cannot exceed the captured amount?
20. How do you test an HTTP adapter without calling the provider?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Many unit tests at the bottom, fewer integration tests, very few E2E tests at the top. Cost, duration and random failures grow towards the top, and the diagnosis gets worse, so the numbers should shrink. The trophy says that unit tests full of mocks only verify the mocks, and that most bugs live where parts meet, so integration tests deserve the most weight. Both want mostly fast, deterministic tests.

**2.** Integration: one component with one real dependency; milliseconds to seconds; a failure points to that boundary. E2E: the whole deployed system through its public interface; seconds to minutes; the highest confidence, but a failure only says "something, somewhere".

**3.** The consumer writes down the request it sends and the response fields it uses. The consumer is tested against a mock that follows this file, and the provider replays the file against its real implementation. It solves the problem that both sides are green in isolation while they no longer fit together, without deploying them together. Pact is the usual tool.

**4.** A stub returns fixed answers: use it for inputs such as a rate or the time. A spy also records the calls: use it to check afterwards what was sent. A mock carries expectations about the calls: use it when the call is the requirement. A fake is a small working implementation, such as an in-memory repository: use it for storage. (A dummy only fills a parameter.)

**5.** The assertion describes how the result is produced: which method, which arguments, how many calls. A refactoring changes exactly that while the behaviour stays the same, so the test fails although nothing is broken. Tests on results and state do not have this problem.

**6.** Where the code under test looks the name up. `from rates import fetch_rate` gives the importing module its own reference, so patching `rates.fetch_rate` does not change it; patch `service.fetch_rate`. It is common because patching the place of definition looks logical and gives no error: the real function runs silently.

**7.** Composable fixtures with scopes instead of inherited `setUp`, and `parametrize`, which turns many similar tests into one table. Plain `assert` with detailed failure output and the plugins come next. `unittest` has the advantage of needing no installation.

**8.** How long one created object is reused: per test, class, module, package or whole session. A transaction per test gives each test an empty database at almost no cost: the rollback removes everything, even after a failure, while the expensive container is shared by the session.

**9.** Because it proves execution, not verification: a suite without assertions can reach 100 %. As a target it produces tests for trivial code. A better measure of quality is the mutation score, the share of injected bugs that the tests detect. Use branch coverage to find untested decisions, and a floor to stop decay.

**10.** With `if premium: rate = 19`, one premium test runs every line, and the ordinary case is never tried. Branch coverage reports the missing exit of the `if`. Untested error paths often hide exactly there.

**11.** Design pressure: a test written first shows immediately when code has too many or hidden dependencies. It also proves that the test can fail. My limits: natural for clear rules and for bug fixes, a spike first for exploration, and tests always before the pull request.

**12.** Quarantine it at once so that it does not block or train people to ignore red, give it an owner and a deadline, then fix or delete it. Look for time, shared state or order, sleeps, and real races. Repeat it in a loop, and with the same random seed. A real race is a bug in the product, so fix the code and not the test.

**13.** Fixtures (and hooks) shared by all tests in that directory and below, without an import; a nested `conftest.py` can override them. Scopes control how often a fixture is created and destroyed. A fixture cannot use another one with a shorter scope.

**14.** Generate a total with `st.integers(0, 10**12)` and a list of weights with `st.lists(st.integers(1, 1000), min_size=1)`, call `allocate`, and assert that the parts add up to the total, that none is negative and that there is one part per weight (§5). Shrinking reduces a failing input to the smallest one that still fails, such as `total=1, weights=[1, 1]`, which shows the cause directly.

**15.** Time: inject or freeze the clock. Randomness: pass a seeded generator, or assert properties. Network: replace the transport or fake the adapter. Order and shared state: fresh fixtures, rollback, shuffled order. A fifth is concurrency: await the task or poll a condition, never a fixed sleep.

**16.** "When a measure becomes a target, it ceases to be a good measure." If the goal is 80 % coverage, people write tests that execute lines and check little; the number rises and the protection does not. So use coverage to find gaps, and keep the CI floor only as a ratchet.

**17.** Save and read back (types, time zones), an unknown id, a violated unique or check constraint, two concurrent changes to one row, and the migrations on an empty database. These are facts that only the real database knows. The business rules are already tested in memory, a thousand times faster; repeating them here adds minutes and no information.

**18.** It accepts every attribute and every signature, so a call to a method that does not exist passes the test and fails in production. `create_autospec(TheClass, instance=True)`, or `patch(..., autospec=True)`, allows only real names with their real parameters. A hand-written fake checked by the shared repository tests is even better.

**19.** Against the real database, with two connections. Commit a payment of 1,000, start two threads that wait at a barrier, let each try to refund 700 in its own transaction, and assert one acceptance and one rejection. The rollback fixture does not work here, because the second connection cannot see uncommitted data, so clean up explicitly. Remove the lock once to see the test fail.

**20.** Replace the transport of the HTTP client by a function from request to response (`MockTransport`, `respx`, `responses`). Check the request that was sent, and cover success, 4xx, 5xx, timeout and a malformed answer. Because this only repeats your own belief about the provider, add a contract test or a scheduled run against the provider's sandbox.

</details>

**Tomorrow: SDLC and methodologies — including Waterfall, which they explicitly noted they never tested.**
