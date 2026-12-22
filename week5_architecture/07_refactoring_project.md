# Day 35 — The Refactoring Project

> **This is the week's deliverable, and the single most useful artifact in the whole program.**
>
> When an interviewer asks "you mention hexagonal architecture and DDD on your CV — tell me about that," the strongest possible answer is *"here's a repo where I took a deliberately badly-written payment service and refactored it into ports-and-adapters with a proper domain model. Let me walk you through the commits."*
>
> Everything in `refactoring_project/` is working code. **The test suite runs in a few hundredths of a second with zero I/O** (no disk, no network, no database). That number is itself the argument.

You will take a 104-line legacy class and rebuild it in small steps, with tests first and one commit per step. This page is your guide: what to look for (§3), what to do in each stage and how to know that it's finished (§4), how to extend it (§5) and how to defend it (§6).

**What you need to know already.** Money as a value object, aggregates and domain events come from `week5_architecture/02_ddd_tactical.md`; ports and adapters from `week5_architecture/03_hexagonal_clean_onion.md`. Each term is repeated here in one sentence when it appears.

---

## 1. What's in the folder

```text
week5_architecture/refactoring_project/
├── legacy/payment_service.py       ← the "before". Deliberately awful.
├── src/
│   ├── domain/                     ← imports no framework, database or network library
│   │   ├── model/money.py          Money value object
│   │   ├── model/payment.py        Payment aggregate root
│   │   ├── events.py               domain events
│   │   └── ports.py                driven ports (Protocols)
│   ├── application/
│   │   ├── commands.py             command DTOs (plain data for one request)
│   │   └── services.py             orchestration only
│   └── infrastructure/adapters.py  in-memory fakes
├── tests/test_payment.py           18 tests, no I/O
└── pyproject.toml                  dependencies, pytest and import-linter settings
```

`src/` is the **reference**: one good solution, not the only one. It also has a few weaknesses, and finding them is Stage 9.

### 1.1 Check that it runs

You need `uv` (`tooling/13_toolchain.md`) and Python 3.11 or newer. From the root of this repo:

```bash
cd week5_architecture/refactoring_project
uv run --extra dev pytest -q
```

Expected output (your time will differ):

```text
..................                                                       [100%]
18 passed in 0.03s
```

`uv run` creates a virtual environment in `.venv` and runs the command inside it. `--extra dev` also installs the optional group `dev` from `pyproject.toml`: pytest, mypy, ruff and import-linter. `-q` means short output; each dot is one passed test.

If you see `ModuleNotFoundError: No module named 'src'`, you are in the wrong folder. pytest must start in the folder that contains `src` and `tests`.

The same folder also contains a check of the import directions. `uv run --extra dev lint-imports` should end with `Contracts: 2 kept, 0 broken.` Stage 8 explains it.

---

## 2. How to use it

**Do not only read the finished code.** The value is in performing the refactoring, because the interview question is about *your reasoning*, not the end state.

### 2.1 Set up your own repository

Work in a copy, so that this study repo stays clean and the copy can go to GitHub:

```bash
cp -r week5_architecture/refactoring_project ~/payments-refactor    # from the root of this repo
cd ~/payments-refactor
rm -rf .venv
mkdir reference
mv src tests/test_payment.py reference/                             # hide the solution
mkdir -p src/domain/model src/application src/infrastructure
touch src/__init__.py src/domain/__init__.py src/domain/model/__init__.py \
      src/application/__init__.py src/infrastructure/__init__.py
echo "reference/" >> .gitignore
git init
git add .
git commit -m "Start: legacy payment service"
```

`touch` creates empty `__init__.py` files, which make the folders Python packages. The reference folder is ignored by git, because your repository should contain *your* code.

### 2.2 The working rhythm

Repeat this loop in every stage:

```text
1. write a test for one rule          → run it: it must FAIL (red)
2. write the smallest code for it     → run it: it passes    (green)
3. improve names and structure        → run it: still green
4. stage finished? compare with reference/, then commit
```

**Why the test must fail first:** a test that passes before the code exists checks nothing, for example because it has a typo in its name and pytest never runs it.

**Compare after you finish a stage, not before.** Your version may be different and still be right. Ask of each difference: which rule can be broken in one version and not in the other?

**Commit after every stage with a descriptive message.** The commit history *is* the story you'll tell.

If you are stuck for more than 15 minutes, open the hint of the stage; after 10 more minutes, open the reference file. An evening lost on one syntax detail teaches nothing about architecture.

---

## 3. The sins in the legacy code

### 3.1 Read it like a reviewer first

Open `legacy/payment_service.py` and take 20 minutes. Write a list before you read on. These questions help you to see more than "it's ugly":

1. **What does this class need in order to run?** Could you call `capture` in a test on a train without internet?
2. **What happens if the process dies between two lines?** Put a finger on each gap between a `commit()` and the next line.
3. **Where is each business rule?** Who else could change the `payments` table without passing through it?
4. **What does the caller see when something fails?** Could it react differently to "declined" and "network down"?
5. **What must be edited** to add an acquirer, a currency, a second way to send notifications?

### 3.2 The list

| # | Sin | Principle violated |
|---|---|---|
| 1 | `PaymentService.__init__` constructs its own `sqlite3` connection | **DIP** (Dependency Inversion): depends on a concretion; hard to test |
| 2 | `amount` is a `float` | **Primitive obsession**: floats and money never mix |
| 3 | `currency` is a bare string, separate from the amount | Primitive obsession; they can drift apart |
| 4 | `if acquirer == ...` fee chain | **OCP** (Open/Closed): a new acquirer edits working code |
| 5 | `urllib` HTTP call inline in business logic | **DIP**; no anticorruption layer; can't test without a network |
| 6 | Raw SQL inline | DIP; no repository |
| 7 | `raise Exception("bad amount")` | Generic exceptions; callers can't tell errors apart |
| 8 | `return None` on acquirer failure | Silent failure: "declined" and "network down" look the same, and a caller that forgets to check continues |
| 9 | The over-capture rule lives in the **service**, not the model | **Anemic domain model**: other code can write the table and skip the rule |
| 10 | Status is a magic string, transitions checked by hand | No explicit state machine |
| 11 | `_notify` runs after the commit, outside the transaction | **Dual-write problem**: a crash between them loses the notification. Needs an outbox |
| 12 | `_notify` has no retry and no idempotency | No resilience |
| 13 | `receipt_pdf` on the same class as business logic | **SRP** (Single Responsibility): layout changes and payment rules change for different reasons |
| 14 | No domain events at all | Nothing to react to; no audit trail |
| 15 | `datetime.now()` called directly | Time not injected; time-dependent rules can't be tested |

**Fifteen. If you found ten or more unprompted, you're in good shape.**

### 3.3 The bugs behind the sins

The table names design problems. An interviewer will ask "and what goes *wrong*?". These are real bugs in the file:

- **A legal capture is refused.** Authorize 0.30 and capture 0.10 three times. In binary floating point, 0.1 + 0.1 + 0.1 is 0.30000000000000004, which is more than 0.3, so the third capture raises "over capture" (sin 2; the reason is in `foundations/02_data_representation.md` §3).
- **A negative capture is accepted.** `capture(pid, -50.0)` *reduces* the captured amount. Nobody checks the sign (sin 9).
- **Two captures at the same time can exceed the authorization.** Both read `captured = 0`, both pass the check, and the second `UPDATE` overwrites the first: a lost update.
- **An error after success.** In `capture`, the commit succeeds and then `_notify` fails. The caller gets an exception and repeats the capture. With a partial capture, the amount is now recorded twice (sins 11 and 12).
- **`capture` never calls the acquirer.** The database says "captured", but no money was requested.
- **No timeout.** `urlopen` without the `timeout` argument can wait for a very long time if the acquirer doesn't answer.
- **`void` with an unknown id** fails with `TypeError: cannot unpack non-iterable NoneType object`, because `fetchone()` returned `None`.

---

## 4. The staged refactoring

Every stage has the same parts: the goal, the test to write first, hints, a checkpoint, and the sentence you should be able to say. Total time: about 3.5 hours.

```text
0 pin old behaviour → 1 Money → 2 Payment → 3 events → 4 ports → 5 service
→ 6 fakes → 7 full suite → 8 dependency rule in CI → 9 review
```

The order goes from the inside to the outside. `Money` depends on nothing, `Payment` depends on `Money`, and so on. So each stage can be tested completely with what already exists.

### Stage 0 — Characterization tests (`"Pin legacy behaviour with characterization tests"`)

**Goal.** Before you change code, record what it does today. A **characterization test** doesn't say what the code *should* do. It documents what it *does*, including its bugs, so that every difference you introduce later is a decision and not an accident.

**The obstacle.** The class opens a real database file and calls a real URL. You need a *seam*: a place where you can change behaviour without editing the code. Here the seams are two module names, `DB` and `urllib.request.urlopen`. pytest's `monkeypatch` replaces a name during one test and restores it afterwards. Save this as `tests/test_legacy_characterization.py`:

```python
"""Pins what the legacy code does TODAY, including its bugs."""
import json
import sqlite3
from pathlib import Path

import pytest

import legacy.payment_service as legacy

SCHEMA = """CREATE TABLE payments (
    id INTEGER PRIMARY KEY, merchant_id TEXT, amount REAL, currency TEXT,
    status TEXT, fee REAL, auth_code TEXT, captured REAL, created_at TEXT)"""


class FakeResponse:
    def read(self) -> bytes:
        return json.dumps({"rc": "00", "authCode": "A1"}).encode()


@pytest.fixture
def service(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> legacy.PaymentService:
    database = str(tmp_path / "test.db")
    sqlite3.connect(database).execute(SCHEMA)
    monkeypatch.setattr(legacy, "DB", database)
    monkeypatch.setattr(legacy.urllib.request, "urlopen", lambda request: FakeResponse())
    return legacy.PaymentService()


def row(service: legacy.PaymentService, payment_id: int) -> tuple[str, float]:
    return service.conn.execute(
        "SELECT status, captured FROM payments WHERE id = ?", (payment_id,)).fetchone()


def test_partial_capture_keeps_status_authorized(service: legacy.PaymentService) -> None:
    pid = service.authorize("m1", 100.0, "CHF", "4111", "visanet")
    service.capture(pid, 60.0)
    assert row(service, pid) == ("authorized", 60.0)


def test_over_capture_is_rejected(service: legacy.PaymentService) -> None:
    pid = service.authorize("m1", 100.0, "CHF", "4111", "visanet")
    with pytest.raises(Exception, match="over capture"):
        service.capture(pid, 150.0)


def test_BUG_float_rejects_the_last_legal_capture(service: legacy.PaymentService) -> None:
    pid = service.authorize("m1", 0.3, "CHF", "4111", "visanet")
    service.capture(pid, 0.1)
    service.capture(pid, 0.1)
    with pytest.raises(Exception, match="over capture"):
        service.capture(pid, 0.1)          # 0.1 + 0.1 + 0.1 > 0.3 in binary floats


def test_BUG_negative_capture_is_accepted(service: legacy.PaymentService) -> None:
    pid = service.authorize("m1", 100.0, "CHF", "4111", "visanet")
    service.capture(pid, 60.0)
    service.capture(pid, -50.0)
    assert row(service, pid) == ("authorized", 10.0)
```

**Read the setup, because it's the argument for the whole refactoring.** To test one rule you need a temporary database file, a table definition that you had to guess from the SQL statements, a fake HTTP response, and two patches of module internals. `tmp_path` is a pytest fixture: a new empty folder for each test. A *fixture* is a function whose result pytest passes to a test that has a parameter with the same name.

**Checkpoint.** `uv run --extra dev pytest -q` prints `4 passed`. Write down the time as well; you'll compare it in Stage 7.

**Do you keep these tests?** In a real migration they run against the old and the new code until the old one is removed. Here the new code has a different interface, so they stay as documentation. For each `BUG` test, the new suite gets a test that shows the correct behaviour.

### Stage 1 — Value objects (`git commit -m "Introduce Money value object"`)

**Goal.** Replace `float` + `str` with a frozen `Money` in `src/domain/model/money.py`. A *value object* has no identity: two objects with equal content are interchangeable, like two CHF 10 notes.

**Tests first** (in `tests/test_payment.py`):

- A `float` amount is rejected at construction.
- An amount with three decimals, `10.005`, is rejected.
- Adding COP to USD raises `CurrencyMismatch`.
- Two `Money` objects with the same content are equal and have the same hash.

<details markdown="1">
<summary><strong>Hints</strong></summary>

- `@dataclass(frozen=True, slots=True)` writes `__init__`, `__eq__` and `__hash__`, and forbids changes.
- Checks go in `__post_init__`, which the generated `__init__` calls at the end.
- `value.quantize(Decimal("0.01"))` rounds to two decimals. If the result differs from the original, there were more than two.
- Create `class DomainError(Exception)` as the parent of all your business errors. Callers can then catch business refusals and let programming errors pass.
- Write one private method that compares the currencies, and call it from `__add__`, `__sub__`, `__gt__` and `__ge__`.

The core of the reference:

```python
from dataclasses import dataclass
from decimal import Decimal
from enum import Enum


class Currency(str, Enum):
    COP = "COP"
    USD = "USD"


class DomainError(Exception): ...


@dataclass(frozen=True, slots=True)
class Money:
    amount: Decimal
    currency: Currency

    def __post_init__(self) -> None:
        if not isinstance(self.amount, Decimal):
            raise DomainError("Money.amount must be Decimal, never float")
        if self.amount != self.amount.quantize(Decimal("0.01")):
            raise DomainError("Money supports at most 2 decimal places")
```

</details>

**Checkpoint.** 4 new tests pass. In a Python shell, `Decimal("0.10") * 3 == Decimal("0.30")` is `True`: the float bug from Stage 0 is gone.

> **Two representations, one rule.** This codebase keeps `Decimal` amounts with at most two decimals (it only knows COP and USD). pypay, your lab project, and the other Week 5 chapters use **integer minor units** (`Money(10_000, Currency.CHF)` is CHF 100.00). Both eliminate float errors; minor units are simpler to store, sum and compare. In either design the number of decimals must come from the currency's ISO 4217 exponent, the official number of decimal places (JPY 0, CHF 2, KWD 3). The fixed two-place rule here is a simplification that you should name if asked.

**What you should be able to say:** *"This eliminated a class of bug by construction rather than by validation. You can't add COP to USD because the type refuses, and the currency can never drift from the amount because they're one object."*

### Stage 2 — The aggregate (`"Extract Payment aggregate with enforced invariants"`)

**Goal.** Move every business rule out of the service and into `Payment` (`src/domain/model/payment.py`). An *aggregate* is an object, or a small group of objects, that is changed only through one entry point, its *root*. An *invariant* is a rule that must be true after every change. The four invariants:

1. The authorized amount is positive.
2. The captured total never exceeds the authorized amount.
3. Only legal status transitions happen.
4. Nothing can be voided after a capture.

**Tests first.** Write one for each line: authorizing zero fails; a partial capture keeps `AUTHORIZED`; a full capture gives `CAPTURED`; 150 of 100 fails; **60 and then 50 of 100 fails**; void before a capture works; void after a partial capture fails; capture after void fails; `payment.captures` can't be changed from outside. The bold one matters most. An implementation that compares only the new amount with the authorization passes the simple test and fails this one.

<details markdown="1">
<summary><strong>Hints</strong></summary>

- Keep a private list `_captures` and compute `captured_total` from it. Don't store the total as well: two copies of one fact can disagree.
- The property `captures` returns `tuple(self._captures)`, so a caller can't append to your list.
- Use the transition table from `week5_architecture/05_design_patterns.md` §3 and send every status change through one method.
- Two constructors: `Payment.authorize(...)` for a new payment, and `Payment.rehydrate(...)` for one that comes from storage and must not repeat the "new payment" logic.
- **Check everything before you change anything.** If `capture` appended first and raised afterwards, a refused capture would leave a changed object behind.
- Pass the time in as a parameter (`at: datetime`). The aggregate never asks for the current time.

</details>

**Checkpoint.** 13 tests in `tests/test_payment.py` pass. Then do a small *mutation test* by hand: change `>` to `>=` in the over-capture check and run the tests. The full-capture test must fail. If everything stays green, a test is missing.

**Say:** *"The invariant that captures never exceed the authorization now lives in one place, and the code can't change a payment without passing through it. Before, any code path that wrote to the payments table could violate it."* If they ask about concurrency, add: "The object protects one process. Two simultaneous requests load two copies, so the repository also needs a version check or a row lock."

### Stage 3 — Domain events (`"Record domain events on the aggregate"`)

**Goal.** A *domain event* is an immutable record of something that happened, named in the past tense: `PaymentCaptured`. The aggregate *records* events in a private list; it does not publish them. Add `pull_events()`, which returns the list and empties it.

**Tests first.** A capture records exactly one `PaymentCaptured`; a second `pull_events()` returns an empty list.

<details markdown="1">
<summary><strong>Hint</strong></summary>

The swap in one line returns the old list and installs a new one:

```python
class Recorder:
    def __init__(self) -> None:
        self._events: list[str] = []

    def pull_events(self) -> list[str]:
        events, self._events = self._events, []
        return events
```

Record the event as the *last* step of `capture`, after all checks and changes. In the first test, call `pull_events()` once before the capture, to remove the `PaymentAuthorized` event.

</details>

**Checkpoint.** 15 tests pass.

**Say:** *"The aggregate records rather than publishes, because publishing from the domain would both couple it to infrastructure and risk announcing a transaction that later rolls back."*

### Stage 4 — Ports (`"Define driven ports in the domain"`)

**Goal.** Write `PaymentRepository`, `EventPublisher`, `AcquirerGateway` and `Clock` as `Protocol` classes **in `src/domain/ports.py`**. A *driven port* is an interface that the inside needs and the outside implements.

```python
from datetime import datetime
from typing import Protocol


class Clock(Protocol):
    def now(self) -> datetime: ...
```

There's nothing to test yet, because a port has no behaviour. The rule for this stage is vocabulary: **no word in this file may come from a technology or a vendor.** `save(payment)` is good; `execute_upsert(row)` is not. `request_capture(payment_id, amount)` is good; `do_transaction_v2(txn_ref)` is not.

**The critical detail:** the ports live in the *domain*, not in infrastructure. *"If the interface lives next to its SQLAlchemy implementation, you've added indirection but not inverted the dependency: the domain still points outward."*

```text
wrong:   domain ──imports──► infrastructure/ports.py ◄── infrastructure/sql.py
right:   domain/ports.py ◄──imports── infrastructure/sql.py
```

**Checkpoint.** This command prints nothing: `grep -rnE --include='*.py' "^(from|import) .*(sqlite3|urllib|infrastructure)" src/domain`. It searches the import lines of all Python files in the domain.

### Stage 5 — Application service (`"Add application layer"`)

**Goal.** Orchestration only: load, delegate, save, publish. **Zero business rules.** Commands (`AuthorizePayment`, `CapturePayment`, `VoidPayment`) are frozen dataclasses in `src/application/commands.py`. `PaymentApplicationService` in `services.py` receives the four ports in its constructor.

**A test for yourself:** read each `if` in the service. If a product manager would have an opinion about it, it's a business rule and belongs in the aggregate. `if not outcome.approved: raise CaptureDeclined` may stay: it reacts to the outside world.

<details markdown="1">
<summary><strong>Hint: the shape of capture</strong></summary>

```text
payment = payments.get(id)
ask the payment whether this capture is allowed       ← think about this line in Stage 9
outcome = acquirer.request_capture(...)
not approved?  raise CaptureDeclined
payment.capture(amount, clock.now())
payments.save(payment)
publisher.publish(payment.pull_events())
```

</details>

**Checkpoint.** The file has no SQL, no HTTP, no `datetime.now()` and no arithmetic with money. Commit it together with Stage 6, where it gets its tests.

### Stage 6 — Adapters and fakes (`"Add in-memory adapters"`)

**Goal.** `InMemoryPaymentRepository`, `RecordingPublisher`, `AlwaysApproves` / `AlwaysDeclines`, `FixedClock`, in `src/infrastructure/adapters.py`.

**Tests first,** now for the service: authorize and capture lead to `CAPTURED`; a declined acquirer raises `CaptureDeclined` *and leaves the captured total at zero*; after authorize and void, the publisher has both events.

**Say:** *"These are fakes, not mocks. A fake is a working implementation, so the test asserts on outcomes rather than on call choreography. Tests that check which methods were called break when you refactor; these don't."*

The difference in one line each. With a mock: `repo.save.assert_called_once_with(payment)`, which fails if you rename `save`, though the behaviour is the same. With a fake: `assert repo.get("p1").status is PaymentStatus.CAPTURED`, which fails only if the result is wrong.

**Checkpoint.** 18 tests pass in `tests/test_payment.py`.

### Stage 7 — Tests (`"Add test suite: 18 tests, zero I/O"`)

**Goal.** Complete and compare the suite.

1. Run `diff tests/test_payment.py reference/test_payment.py | less` and look for *rules* that you didn't test, not for different names.
2. Run `uv run --extra dev pytest --durations=0`. The option lists the time of every test (add `-vv` to see also the very short ones).
3. Compare the time of the four legacy tests with the 18 new ones.

In one run on a small Linux machine, the bodies of the four legacy tests took about 60 ms and the bodies of the 18 new tests about 1 ms. pytest adds its own start-up time to both. Your numbers will differ, but the ratio will be similar: the legacy tests create files and commit to disk.

**Say:** *"The full suite runs in a few hundredths of a second with no database, no network, and no mocking library. Testing the same rules in the legacy code needed a real SQLite file, a guessed schema and a patched `urllib`."*

### Stage 8 — The fitness function (`"Enforce the dependency rule in CI"`)

**Goal.** Make the build fail when the domain imports infrastructure. A *fitness function* is an automated test of an architectural rule (`week5_architecture/06_architecture_practices.md` §4). `import-linter` reads *contracts* from `pyproject.toml` and checks all imports, also indirect ones.

**First, read the configuration.** It is already in the `pyproject.toml` that you copied:

```toml
[tool.importlinter]
root_package = "src"
include_external_packages = true

[[tool.importlinter.contracts]]
name = "Domain depends on nothing external"
type = "forbidden"
source_modules = ["src.domain"]
forbidden_modules = [
    "src.application", "src.infrastructure",
    "sqlalchemy", "boto3", "fastapi", "requests", "sqlite3", "urllib",
]

[[tool.importlinter.contracts]]
name = "Layers point inward"
type = "layers"
layers = ["src.infrastructure", "src.application", "src.domain"]
```

- `root_package` is the package whose imports are analysed.
- A `forbidden` contract says that `source_modules` may not import `forbidden_modules`, directly or through another module.
- `include_external_packages = true` is required because the contract names packages outside `src`. The standard library (`sqlite3`, `urllib`) counts as outside too.
- A `layers` contract lists the layers from the outside to the inside. A layer may import the ones after it, never the ones before it. Name only packages that exist, because a missing layer fails the contract. That is why `src.entrypoints` is not in the list yet.

Run it:

```bash
uv run --extra dev lint-imports
```

The output ends with (expected, shortened):

```text
Domain depends on nothing external KEPT
Layers point inward KEPT

Contracts: 2 kept, 0 broken.
```

**Now break it on purpose.** Add `import boto3` to `src/domain/model/payment.py` and run it again. The first contract is reported as `BROKEN`, with the line `src.domain.model.payment -> boto3` and its line number. boto3 doesn't have to be installed, because the tool reads the source and doesn't run it. **That failure is the demo.** Remove the line again.

**Put it in CI.** Save this as `.github/workflows/ci.yml`. GitHub then runs it on every push:

```yaml
name: ci
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2
      - run: uv run --extra dev pytest -q
      - run: uv run --extra dev lint-imports
```

`checkout` downloads your code and `setup-uv` installs uv. The long value after `@` is the commit hash of version 10.4.2. A hash can't be moved to other code later, which a tag can (`week3_infra/04_cicd.md` explains this protection). A step whose command returns a non-zero exit code fails the build.

**Say:** *"This is what makes the architecture real rather than aspirational. A documented convention gets violated because the violation is the fastest path for one urgent ticket. A failing build is noticed the same day."*

### Stage 9 — Review the reference (`"Check capture rules before calling the acquirer"`)

The reference passes its 18 tests and still has weaknesses. Finding them is what a senior does in a review. Take 20 minutes with `services.py` and `adapters.py` in your `reference/` folder, and answer:

1. In `capture`, what happens at the *acquirer* if the amount is too high?
2. The in-memory repository returns the stored object itself. Which bug can the tests then not see?
3. Which behaviours of the legacy class are missing in the new code?

<details markdown="1">
<summary><strong>Answer 1: the acquirer is called before the rule is checked</strong></summary>

The reference calls `request_capture` first and `payment.capture` second. For a capture of 150 on an authorization of 100, the acquirer is asked for 150. Only then does the aggregate raise `OverCapture`. If the acquirer accepted, money moved and your system has no record of it. All 18 tests pass, because the fakes don't record what they were asked.

The test that shows it uses a *spy*, a fake that also records its calls:

```python
from datetime import datetime
from decimal import Decimal

import pytest

from src.application.commands import AuthorizePayment, CapturePayment
from src.application.services import PaymentApplicationService
from src.domain.model.money import Currency, Money
from src.domain.model.payment import OverCapture
from src.infrastructure.adapters import (
    FixedClock, InMemoryPaymentRepository, Outcome, RecordingPublisher,
)


class SpyAcquirer:
    def __init__(self) -> None:
        self.requested: list[Money] = []

    def request_capture(self, payment_id: str, amount: Money) -> Outcome:
        self.requested.append(amount)
        return Outcome(True)


def test_acquirer_is_not_called_for_an_illegal_capture() -> None:
    acquirer = SpyAcquirer()
    service = PaymentApplicationService(
        payments=InMemoryPaymentRepository(), publisher=RecordingPublisher(),
        acquirer=acquirer, clock=FixedClock(datetime(2026, 7, 29, 12, 0)))
    service.authorize(AuthorizePayment("p1", "m1", Money(Decimal("100.00"), Currency.COP)))
    with pytest.raises(OverCapture):
        service.capture(CapturePayment("p1", Money(Decimal("150.00"), Currency.COP)))
    assert acquirer.requested == []
```

The fix: move the three checks of `Payment.capture` into a public method `ensure_can_capture(amount)`. `capture` calls it first, so the aggregate stays safe alone. The service calls `payment.ensure_can_capture(cmd.amount)` before `request_capture`. The rule still exists once, in the domain.

This is a case where asserting on a call is right: *not* contacting the acquirer is the behaviour we want.

</details>

<details markdown="1">
<summary><strong>Answer 2: a forgotten save is invisible</strong></summary>

`get` returns the same object that the dict holds. If the service forgets `payments.save(payment)`, the stored object has changed anyway and the tests pass. With a real database the change would be lost. The fake is *too friendly*. Copy on both sides:

```python
from copy import deepcopy


class InMemoryStore:
    def __init__(self) -> None:
        self._store: dict[str, object] = {}

    def get(self, id: str) -> object:
        return deepcopy(self._store[id])

    def save(self, id: str, item: object) -> None:
        self._store[id] = deepcopy(item)
```

After the same change in `InMemoryPaymentRepository`, all 18 tests still pass, and deleting a `save` line now breaks them. The first extension in §5 turns this into a permanent test.

</details>

<details markdown="1">
<summary><strong>Answer 3: what was lost</strong></summary>

- **`authorize` doesn't contact the acquirer.** The legacy code did. The port has only `request_capture`; a complete version needs `request_authorization` too.
- **The fee calculation is gone.** It was the example for Open/Closed. It would come back as a fee policy per acquirer, in a dict (`week5_architecture/05_design_patterns.md` §1 and §3).
- **Notifications are only recorded in memory.** A real publisher needs the outbox.
- **The PDF receipt is gone,** correctly: it belongs in a different module.
- **There is still no idempotency key** in `CapturePayment`, so a client that repeats a request after a timeout captures twice.

A refactoring keeps behaviour, by definition. This project changes some of it, so call it a "rebuild with a new domain model" and list the open points yourself. An interviewer who finds them alone will wonder whether you noticed.

</details>

---

## 5. Extensions (do these if you have time — each is a talking point)

They are ordered by value for an interview. The first one is worth doing even if you skip the rest.

- [ ] **A second repository adapter** — SQLite. **The same test suite must pass against both**, parameterised. *If a test needs changing, the abstraction leaked.* (60 min, solution below)
- [ ] **Two driving adapters** — a FastAPI route and a CLI, both calling the same application service. *This is a common real trigger for hexagonal: the same use case is needed from HTTP and from a worker.* (45 min, CLI below)
- [ ] **The Outbox** — an `outbox` table written in the same transaction; a relay that drains it. Solves sin #11. (60 min)
- [ ] **Decorator stack on the gateway** — `Instrumented(CircuitBreaking(Retrying(Http())))`. Demonstrates OCP and the object-form Decorator. (45 min)
- [ ] **An ACL** — an adapter translating a hostile third-party payload into your domain (the Headcount365 pattern). (30 min)
- [ ] **`mypy --strict`** passing on `src/domain/`. (15 min)
- [ ] **Two ADRs** in `docs/adr/` — one for the Outbox decision, one for hexagonal adoption. (40 min)
- [ ] **A README** with a C4 Level-2 diagram in Mermaid. (30 min)

<details markdown="1">
<summary><strong>Solution: SQLite repository and a contract test</strong></summary>

A *contract test* describes what every implementation of a port must do, and runs against all of them. `tests/test_repository_contract.py`:

```python
import sqlite3
from collections.abc import Callable
from datetime import datetime
from decimal import Decimal

import pytest

from src.domain.model.money import Currency, Money
from src.domain.model.payment import Payment
from src.domain.ports import PaymentRepository
from src.infrastructure.adapters import InMemoryPaymentRepository, PaymentNotFound
from src.infrastructure.sqlite_repository import SqlitePaymentRepository

AT = datetime(2026, 7, 29, 12, 0)
FACTORIES = [
    InMemoryPaymentRepository,
    lambda: SqlitePaymentRepository(sqlite3.connect(":memory:")),
]


def money(value: str) -> Money:
    return Money(Decimal(value), Currency.COP)


@pytest.mark.parametrize("make", FACTORIES)
def test_saved_payment_comes_back_equal(make: Callable[[], PaymentRepository]) -> None:
    repo = make()
    payment = Payment.authorize("p1", "m1", money("100.00"), AT)
    payment.capture(money("60.00"), AT)
    repo.save(payment)
    loaded = repo.get("p1")
    assert (loaded.status, loaded.captures) == (payment.status, payment.captures)


@pytest.mark.parametrize("make", FACTORIES)
def test_missing_payment_raises(make: Callable[[], PaymentRepository]) -> None:
    with pytest.raises(PaymentNotFound):
        make().get("nope")


@pytest.mark.parametrize("make", FACTORIES)
def test_changes_are_invisible_until_saved(make: Callable[[], PaymentRepository]) -> None:
    repo = make()
    repo.save(Payment.authorize("p1", "m1", money("100.00"), AT))
    repo.get("p1").capture(money("60.00"), AT)          # changed, but not saved
    assert repo.get("p1").captured_total == money("0.00")
```

`parametrize` runs each test once per factory, so you get 6 tests. The last one fails for the in-memory version of the reference, 5 passed and 1 failed. This is the weakness from Stage 9, question 2. Add the two `deepcopy` calls and all 6 pass.

`src/infrastructure/sqlite_repository.py`:

```python
import sqlite3
from datetime import datetime
from decimal import Decimal

from src.domain.model.money import Currency, Money
from src.domain.model.payment import Capture, Payment, PaymentStatus
from src.infrastructure.adapters import PaymentNotFound

SCHEMA = """
CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, amount TEXT NOT NULL,
    currency TEXT NOT NULL, status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS captures (
    payment_id TEXT NOT NULL REFERENCES payments (id), amount TEXT NOT NULL, at TEXT NOT NULL
);
"""


class SqlitePaymentRepository:
    def __init__(self, db: sqlite3.Connection) -> None:
        self._db = db
        db.executescript(SCHEMA)

    def get(self, id: str) -> Payment:
        row = self._db.execute(
            "SELECT merchant_id, amount, currency, status FROM payments WHERE id = ?", (id,)
        ).fetchone()
        if row is None:
            raise PaymentNotFound(id)
        merchant_id, amount, code, status = row
        currency = Currency(code)
        captures = [
            Capture(Money(Decimal(value), currency), datetime.fromisoformat(at))
            for value, at in self._db.execute(
                "SELECT amount, at FROM captures WHERE payment_id = ? ORDER BY rowid", (id,))
        ]
        return Payment.rehydrate(id, merchant_id, Money(Decimal(amount), currency),
                                 PaymentStatus(status), captures)

    def save(self, payment: Payment) -> None:
        with self._db:                                   # one transaction
            self._db.execute(
                "INSERT INTO payments VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT (id) DO UPDATE SET status = excluded.status",
                (payment.id, payment.merchant_id, str(payment.authorized.amount),
                 payment.authorized.currency.value, payment.status.value))
            self._db.execute("DELETE FROM captures WHERE payment_id = ?", (payment.id,))
            self._db.executemany(
                "INSERT INTO captures VALUES (?, ?, ?)",
                [(payment.id, str(c.amount.amount), c.at.isoformat()) for c in payment.captures])
```

Reading notes: amounts are stored as text, because SQLite has no decimal type and `REAL` would bring the floats back. `ON CONFLICT ... DO UPDATE` inserts a new row or updates the existing one (an *upsert*). `save` deletes and rewrites the captures: simple and correct for a short list. `rehydrate` builds the object without recording a new event.

This is the mapping code you'll name as the cost of the architecture: about 50 lines for one aggregate. It also still has the lost-update problem. The usual fix is a `version` column: `UPDATE ... SET version = 6 WHERE id = ? AND version = 5`; if no row changed, somebody else was faster, and you load and try again.

</details>

<details markdown="1">
<summary><strong>Solution: a CLI as a driving adapter</strong></summary>

A *driving adapter* is the side that calls your application. Create `src/entrypoints/__init__.py` (empty) and `src/entrypoints/cli.py`:

```python
import argparse
import sqlite3
from decimal import Decimal

from src.application.commands import AuthorizePayment, CapturePayment
from src.application.services import PaymentApplicationService
from src.domain.model.money import Currency, DomainError, Money
from src.infrastructure.adapters import AlwaysApproves, RecordingPublisher, SystemClock
from src.infrastructure.sqlite_repository import SqlitePaymentRepository


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="payments")
    parser.add_argument("action", choices=["authorize", "capture"])
    parser.add_argument("payment_id")
    parser.add_argument("amount", type=Decimal)
    args = parser.parse_args(argv)
    amount = Money(args.amount, Currency.COP)

    service = PaymentApplicationService(          # the composition root
        payments=SqlitePaymentRepository(sqlite3.connect("payments.db")),
        publisher=RecordingPublisher(), acquirer=AlwaysApproves(), clock=SystemClock())
    try:
        if args.action == "authorize":
            service.authorize(AuthorizePayment(args.payment_id, "m1", amount))
        else:
            service.capture(CapturePayment(args.payment_id, amount))
    except DomainError as error:
        print(f"refused: {error}")
        return 1
    print("ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

```bash
uv run python -m src.entrypoints.cli authorize p1 100.00
uv run python -m src.entrypoints.cli capture p1 60.00
uv run python -m src.entrypoints.cli capture p1 50.00
```

Output:

```text
ok
ok
refused: capturing 50.00 COP on top of 60.00 COP exceeds authorized 100.00 COP
```

Three separate processes, and the rule holds, because the state is in SQLite and the rule is in `Payment`. A FastAPI route would do the same three things: translate the input to a command, call the service, translate the result or the `DomainError` to a response (409 for a conflict with the current state is a common choice). Now that `src.entrypoints` exists, add it as the *first* entry of the `layers` contract, and to `forbidden_modules` of the first contract.

One detail for a reviewer: `SystemClock` in the reference returns a time without a time zone. In your version use `datetime.now(timezone.utc)`.

</details>

<details markdown="1">
<summary><strong>Guides for the other extensions</strong></summary>

**Outbox.** The working code is exercise 5 in `week5_architecture/05_design_patterns.md` §7. To bring it here: `save(payment)` and the event insert must share one transaction, so the repository should insert the pulled events itself, or both should share a unit of work. Test: make the event insert fail and assert that the payment change was rolled back too.

**Decorator stack.** Retry and metrics are in `week5_architecture/05_design_patterns.md` §2, the circuit breaker in its §7. Add an idempotency key to `CapturePayment` and to the port *before* you add a retry. Finished when `git diff` shows no change in `src/domain/model/`.

**ACL.** Invent an ugly payload such as `{"TXN": {"rc": 51, "amt": "100,00", "ccy": 170}}` (170 is the ISO numeric code of COP). Write an adapter that returns your own types, and three tests: approved, declined, and an unknown code. An unknown code must raise a clear error; it must not become "approved".

**mypy.** Run `uv run --extra dev mypy --strict src/domain`. Expected: `Success: no issues found`. If you check the whole project, you will probably meet an interesting error: `Outcome` is frozen, so its attributes are read-only, but the Protocol `CaptureOutcome` declares `approved: bool`, which promises a writable attribute. Declare it as a read-only `@property` in the Protocol. A port should ask for no more than it needs.

**ADRs.** Use the template in `week5_architecture/06_architecture_practices.md` §2. For hexagonal adoption, the honest negative consequences are the mapping code, more files, and too much structure for simple CRUD.

**README outline:**

```text
# Payments refactor
What this is: an exercise. A deliberately bad service, rebuilt in stages.
Run it:       two commands and the expected output
Before/after: the sins (link to legacy/), the diagram of the result
Read the commits in this order: 1 ... 9
Decisions:    links to the two ADRs
What is missing: concurrency control, real acquirer, outbox   ← be the first to say it
```

GitHub draws a fenced block with the language `mermaid` as a diagram. Take the boxes and arrows from §6.2 of the architecture-practices chapter.

</details>

---

## 6. 🎯 The walkthrough — rehearse this

### 6.1 Three minutes

**"Walk me through this project."** Adapt every sentence to what your commits really show.

> "It's an exercise I built: a payment service refactored from a deliberately bad starting point into ports and adapters with a DDD domain model.
>
> **The starting point** was a single `PaymentService` class that opened its own SQLite connection, called the acquirer over HTTP inline, held money as floats, kept the over-capture rule in a service method rather than the model, and sent webhook notifications after the commit with no guarantee. I first pinned its behaviour with characterization tests. They even showed a real bug: with floats, three captures of 0.10 on 0.30 are refused.
>
> **The refactoring went in stages**, each a separate commit, because that's how you'd have to do it on a live system. You can't stop a payment processor to re-architect it.
>
> First, **value objects.** `Money` as a frozen dataclass that refuses floats and refuses to mix currencies. That kills a bug class by construction rather than by validating everywhere and hoping.
>
> Then the **`Payment` aggregate.** Every invariant moved into it: captures never exceed the authorization, void is illegal after capture, and status changes go through an explicit table. Previously any code path touching the table could violate those.
>
> Then **ports**, defined as Protocols *in the domain package*: repository, event publisher, acquirer gateway, and a clock. Putting them in the domain is the part people skip; if the interface lives beside its implementation you've indirected without inverting.
>
> Then the **application service**, orchestration only, no rules, and **fakes** for testing.
>
> **The result I'd point at is the test suite: 18 tests covering the business invariants, in a few hundredths of a second, with no database, no network, and no mock library.** That's the practical argument. And `import-linter` enforces the dependency rule in CI, so if someone imports boto3 into the domain the build fails rather than the architecture quietly rotting.
>
> **What I'd flag as the cost** is the mapping layer between persistence rows and domain objects. That's real boilerplate, and for a straightforward CRUD service I wouldn't pay it. It earns its keep when the business rules are intricate enough that you want to test them independently of infrastructure, or when the same use case has to be callable from an API and a queue consumer."

**That last paragraph, volunteering the cost, is what makes it a senior answer rather than advocacy.**

### 6.2 The follow-up questions

**"Isn't this over-engineered for 100 lines?"** "For 100 lines that never change, yes. The reference is about 360 lines. I use a small example to show the steps. In real code I'd start with one port for the most painful dependency and stop where the benefit stops."

**"What happens with two simultaneous captures?"** "The aggregate protects one copy in memory, not two processes. I'd add a version column with an optimistic check, or lock the row with `SELECT ... FOR UPDATE`. Optimistic is my default here, because two captures on the same payment at the same moment are rare."

**"What if the acquirer approves and your database write fails?"** "Then money moved and we don't know it. I can't make the two atomic. So I'd store the intention first (`capture_pending` with an idempotency key), call the acquirer with that key, then store the result. A reconciliation job asks the acquirer about everything that stays pending."

**"Why not simply use Django models with the rules in the model?"** "That's a good choice for many services: the rules are still in one place. I'd separate the domain when the rules are complex, when tests with a database get too slow, or when the tables and the domain need different shapes."

**"What did you find hard?"** Have a true answer from your own work. Stage 9 is a good source: "All tests were green, and the service still called the acquirer before checking the rule. My fakes were too friendly to show it."

---

## 7. Today's plan

| Block | Work | Finished when |
|---|---|---|
| 30 min | Set up your repo (§2.1). Read `legacy/payment_service.py`. **List the sins yourself.** Compare with §3. | You have a written list |
| 30 min | Stage 0: characterization tests | 4 tests pass |
| 150 min | Stages 1 to 7: rebuild `src/` stage by stage, one commit each | 18 tests pass, 6 or more commits |
| 45 min | Stages 8 and 9: break the rule deliberately and watch it fail; review the reference | You saw `BROKEN`; the order bug has a test |
| 45 min | **Record the §6 walkthrough.** Under 3 minutes, in English. Re-record until fluent. | One take without reading |
| 30 min | Push to GitHub with a README. This is now a CV line and an interview artifact. | A stranger can run it with two commands |

That is about 5.5 hours. **If you have only two hours:** do the sins list, Stages 0, 1 and 2, and the review in Stage 9 on the reference code. Those parts produce most of the interview answers. Continue on another day from the last commit.

**Common ways to lose time:** polishing names in Stage 1; adding FastAPI and PostgreSQL before the core works; copying the reference file "to check later". If you copied it, you can't explain it.

---

## 8. Self-check

1. Name eight problems with the legacy code, each with the principle it violates.
2. Why is `Money` a value object rather than two parameters?
3. Which invariants belong in the aggregate, and why not in the service?
4. Why do the ports live in `domain/` rather than `infrastructure/`?
5. Why does the aggregate record events rather than publish them?
6. Fake vs mock — why does this suite use fakes?
7. What does `import-linter` buy you that a documented convention doesn't?
8. What's the honest cost of this architecture, and when would you not pay it?
9. What would you change to add a second acquirer? How many existing files does it touch?
10. What's the first thing you'd add if this went to production tomorrow?
11. What is a characterization test, and why does it come before the refactoring?
12. The 18 tests pass, but the service has an ordering bug. What is it, and why didn't the tests see it?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** For example: own database connection (DIP), HTTP inline (DIP), raw SQL (no repository), float amounts (primitive obsession), acquirer `if` chain (Open/Closed), over-capture rule in the service (anemic model), notification after the commit (dual write), receipt PDF in the same class (SRP). Also: generic exceptions, `return None` on failure, `datetime.now()` inside the logic.

**2.** Amount and currency only have a meaning together. As one immutable object they can't be separated, floats are refused at construction, and adding two currencies raises an error. With two parameters each function must repeat these checks.

**3.** Positive authorization, captures never above the authorization, legal transitions only, no void after a capture. In a service, any other service or script can change the data without the check. In the aggregate there is no way around it, inside one process.

**4.** The one who needs the interface owns it. Then infrastructure imports the domain. If the port were in infrastructure, the domain would have to import infrastructure, and the dependency would still point outward.

**5.** Publishing needs a broker client, which is infrastructure. And at that moment the transaction hasn't committed; if it rolls back, you announced something that never happened. The service publishes after saving, and an outbox makes it safe against crashes.

**6.** A fake is a small working implementation, so tests check results: status, captured total, published events. Mock-based tests check which methods were called, so they break when the structure changes and the behaviour doesn't. Exception: when the call itself matters, as in "the acquirer must not be contacted", a spy is right.

**7.** It checks every commit, finds indirect imports too, and fails the build. A convention depends on every person remembering it, and nobody notices the first violation.

**8.** Mapping code between rows and objects, more files, more indirection when you read the code, and time for the team to learn it. Don't pay it for simple CRUD, prototypes, or services with almost no rules.

**9.** Write a new adapter class that implements `AcquirerGateway`, and add one entry to the registry at the composition root. Domain and application stay unchanged: one new file and one edited file. In the legacy class you would edit the `if` chain, the URL, the request format and the response codes, all inside `authorize`.

**10.** Safety of the money: an idempotency key on capture and a stored "pending" state before the acquirer call, so that a timeout or crash can't lose or double a capture. Next: optimistic locking, the outbox, timeouts on every remote call, and metrics.

**11.** A test that records what the code does today, including bugs. It shows whether a change altered behaviour. Without it, you can't tell a refactoring from an accidental change.

**12.** The service asks the acquirer to capture before the aggregate checks the amount, so an illegal amount is requested and only afterwards refused locally. The fakes `AlwaysApproves` and `AlwaysDeclines` don't record what they were asked, so no assertion could see it. A spy that records its calls shows it.

</details>

---

# ➡️ Now take `exams/EXAM_week5.md`, then re-run `FINAL_MOCK_INTERVIEW.md`.
