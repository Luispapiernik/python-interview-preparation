# U5 · Architecture Depth (DDD, Hexagonal, SOLID, Patterns) — Practice

> DDD and hexagonal architecture are where candidates most often recite definitions. Interviewers then ask "how big should an aggregate be?" or "what did the ports buy you?" — and only practice answers that. Here you'll measure aggregate size as lock contention, prove a port by swapping its adapter without touching the domain, and enforce your architecture with a test that fails the build.

| | |
|---|---|
| **Chapters** | `week5_architecture/01_ddd_strategic.md` … `07_refactoring_project.md` |
| **Exam** | `exams/EXAM_week5.md` |
| **Practice day** | P5.1 Aggregate boundaries under load, P5.2 Hexagonal pypay core, P5.3 Refactor under test (short on time: P5.1 + P5.2) |
| **Feeds pypay** | ADR-001 (architecture style), ADR-005 (ledger model), the package layout and its import rules |
| **Setup** | Postgres, `hammer.py`, `import-linter`, `radon`; the code from U1/U4 projects |

---

## Drills

**Before the first drill.** You need `practice-lab/` as described in `practice/00_PRACTICE_SYSTEM.md` §4, with PostgreSQL running. Install the two tools of this unit once, and define the shortcuts in every new terminal:

```bash
uv add --dev import-linter radon
alias dc='docker compose -f harness/docker-compose.yml'
alias pg='docker compose -f harness/docker-compose.yml exec postgres psql -U lab'
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
export RACE_DSN=postgresql://lab:lab@127.0.0.1:5432/race      # own database for the .race files
dc up -d
dc exec postgres createdb -U lab race                         # an error "already exists" is fine
```

`import-linter` checks which module imports which. `radon` measures how many paths a function has. `pg lab` opens a database prompt, and `\q` leaves it.

Create an evidence file for each drill before you start, and write your prediction into it:

```bash
python harness/evidence.py new u05-d5-2 --drill --unit U5 --project D5.2 --title "The anemic model"
python harness/evidence.py add u05-d5-2 Hypothesis "4 places in my code can set captured_minor"
```

Put the code of the drill into the same folder. All commands run from `practice-lab/`, unless a step says otherwise. The blocks "Expected results" say where their numbers come from: a real run, a calculation, or an estimate.

### D5.1 — One word, three meanings
- **After:** `week5_architecture/01_ddd_strategic.md`
- **Time:** 45 min · **Type:** modelling · **Tools:** paper or a whiteboard, `domain/01_card_payments.md`
- **Question:** Where are the bounded-context boundaries in a payments company?
- **Predict:** how many contexts you'll find and how many terms mean different things in different contexts.

**Background.** A **bounded context** is a part of the system inside which every word has exactly one meaning and one model. **Event storming** is a workshop in which people write everything that happens in the business on orange notes, in the order of time. You do it alone here, as an exercise. **Upstream** is the side that decides the format of the data, and **downstream** is the side that has to live with it. An **anti-corruption layer** (ACL) is a translator at the border that turns a foreign model into your own. (More: `week5_architecture/01_ddd_strategic.md` §3, §5 and §6.)

**Do**

1. 20-minute event storm of a card payment end to end: orange stickies for events ("PaymentAuthorized", "SettlementFileReceived" …) in time order. Start with the customer at the terminal and end when the merchant has the money and one customer has disputed a payment. Use the past tense. Write errors as events too ("AuthorizationTimedOut"). `domain/01_card_payments.md` §2 and §4 help when you are stuck.
2. Draw boundaries where the language changes. Collect terms with conflicting meanings ("account": merchant account, ledger account, bank account; "settled"; "amount"). For each candidate boundary ask three questions: do other people talk about it? Does a word change its meaning? Does only one event cross the line?
3. Draw the context map: upstream/downstream, anti-corruption layer where an external model (acquirer, ISO 8583) enters.
4. Write the conflicting terms into this table:

| Term | in context A it means | in context B it means | what goes wrong with one shared class |
|---|---|---|---|
| account | | | |
| settled | | | |
| amount | | | |

**Record:** number of events, contexts, conflicting terms; a photo of the board.

<details markdown="1">
<summary><strong>A possible result to compare with</strong> (open after your own)</summary>

There is no single correct answer. This is a reasonable one with 21 events:

| Context | Its events |
|---|---|
| Onboarding | MerchantApplied, MerchantApproved, BankAccountVerified |
| Payments | PaymentRequested, PaymentAuthorized, PaymentDeclined, AuthorizationTimedOut, AuthorizationReversed, PaymentCaptured, PaymentVoided, RefundRequested, PaymentRefunded |
| Ledger | CaptureBooked, FeeBooked, RefundBooked |
| Settlement and reconciliation | SettlementFileReceived, PaymentMatched, DifferenceFound, PayoutSent |
| Disputes | ChargebackReceived, EvidenceSubmitted |

| Term | One meaning | Another meaning |
|---|---|---|
| account | Ledger: a named sum of postings, for example "fees earned" | Onboarding: the merchant's contract · Settlement: an IBAN at a bank |
| settled | Payments: the acquirer has paid out this payment | Settlement: a whole batch is matched and closed |
| amount | Payments: what the customer agreed to pay | Settlement: what arrived, after fees · Ledger: a signed value of one posting |
| merchant | Onboarding: a company with owners and documents | Payments: an id with a limit and a status |

With one shared class `Account`, somebody adds the IBAN to it, and now the ledger, which should never change old data, has a field that changes when a merchant switches banks.

**The map:** the acquirer is upstream of Payments and of Settlement, both with an anti-corruption layer, because we can't influence its formats. Payments is upstream of the Ledger through the event `PaymentCaptured`.

</details>

**If it doesn't work:** your notes are all technical ("row inserted", "API called") → ask what an accountant would say at this moment. You find ten contexts → merge those that always change together; five or six are typical for this scope.

**Conclude:** look for a boundary in the language, not in the tables or in the team chart.

**Say it:** "I find boundaries where the same word changes meaning: 'account' meant three things in my storm, so ledger, merchant onboarding and banking are separate contexts, and the acquirer's ISO 8583 model stops at an anti-corruption layer."

### D5.2 — The anemic model lets anyone break the rule
- **After:** `week5_architecture/02_ddd_tactical.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `grep`, `pytest`
- **Question:** What does "the aggregate protects its invariants" mean in code?
- **Predict:** how many places in your code can set `captured_minor` directly.

**Background.** An **invariant** is a rule that must be true at every moment, here "captured is never more than authorized". An **anemic model** is a class that only holds data, while the rules live in services around it. An **aggregate** is an object, or a small group of objects, that can be changed only through its own methods, and these methods check the rules. (More: `week5_architecture/02_ddd_tactical.md` §2 and §5.6.)

**Do**

1. Anemic `Payment` dataclass with public fields; a service does the check `if amount <= p.authorized - p.captured`. Write a second "refund service" that forgets the check — a test proves over-capture is possible. The start, in `u05-d5-2/anemic/`:

```python
from dataclasses import dataclass


@dataclass
class Payment:
    id: str
    authorized_minor: int
    captured_minor: int = 0
    refunded_minor: int = 0


class CaptureService:
    def capture(self, payment: Payment, amount: int) -> None:
        if amount > payment.authorized_minor - payment.captured_minor:
            raise ValueError("capture exceeds authorization")
        payment.captured_minor += amount


class CorrectionService:
    """Written a year later by somebody else. A merchant refunded too much, so we capture again."""

    def undo_refund(self, payment: Payment, amount: int) -> None:
        payment.refunded_minor -= amount
        payment.captured_minor += amount            # nobody checks the limit here
```

2. Write the test that authorizes 10,000, captures 10,000, refunds 2,000 through a `RefundService` of your own, and then calls `undo_refund` with 2,000. What is `captured_minor` now?
3. Make `Payment` own the rule: `payment.capture(amount)` raises `CaptureExceedsAuthorization`; fields private; state transitions only through methods. Work in `u05-d5-2/rich/`. The interface:

```python
class CaptureExceedsAuthorization(Exception): ...


class Payment:
    def __init__(self, id: str, authorized_minor: int) -> None: ...
    @property
    def captured_minor(self) -> int: ...
    @property
    def refunded_minor(self) -> int: ...
    def capture(self, amount: int) -> None: ...
    def refund(self, amount: int) -> None: ...
```

4. Count the places that assign the field, before and after. `-r` searches folders, `-n` prints line numbers, and `-E` allows the pattern `[+-]?=`, which finds `=`, `+=` and `-=`:

```bash
grep -rnE "captured_minor *[+-]?= " u05-d5-2/anemic
grep -rnE "captured_minor *[+-]?= " u05-d5-2/rich
```

5. Try to break the second version from a test: `payment.captured_minor = 99999`, a negative amount, zero, a refund above the captured amount.

**Record:** assignment sites before/after; the bypass test result before/after.

| | places that assign `captured_minor` | bypass test | negative amount |
|---|---|---|---|
| anemic | | | |
| rich | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| | places that assign `captured_minor` | bypass test | negative amount |
|---|---|---|---|
| anemic | 2 in the services, plus the default in the dataclass and every test that sets it | captured is 12,000 of 10,000 authorized | accepted: `capture(p, -5000)` *lowers* the captured amount |
| rich | 2, both inside `Payment`: `__init__` and `capture` | `undo_refund` can't be written any more; assigning gives `AttributeError` | refused by `capture` |

- The correction service is not careless. Its author read "undo" and wrote the opposite of a refund. Nothing in the data class said that a limit exists.
- The class with private fields doesn't make mistakes impossible. Python allows `payment._captured_minor = …`. But the underscore makes it visible in a code review, and a search for it finds the few places.
- **What it doesn't solve:** two *processes* that load the same payment at the same time. Each object is correct, and the database ends up wrong. That is D5.3.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. A property without a setter raises `AttributeError` when you assign to it.
2. Check the sign first: `if amount <= 0: raise ValueError(...)`.
3. How does the repository rebuild a payment with an existing captured amount? Give the class a separate class method, for example `restore(...)`, and use it only in the repository.

</details>

**If it doesn't work:** `grep` finds too much → it also finds the property definition or comparisons with `==`; the pattern needs the space after `=`.

**Conclude:** count the places that can break a rule. If the number grows with the number of services, the rule is in the wrong place.

**Say it:** "If the invariant lives in a service, every new service must remember it. Moving `capture()` into the aggregate made it impossible to bypass by accident: the number of places that could break the rule went from N to one class."

### D5.3 — Aggregate size is a concurrency decision
- **After:** `week5_architecture/02_ddd_tactical.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `hammer.py`, Postgres
- **Question:** Why not make `Merchant` the aggregate that contains all its payments?
- **Predict:** version-conflict rate for 50 concurrent captures on *different* payments of the same merchant, with Merchant as the aggregate (one version column) vs Payment as the aggregate.

**Background.** An aggregate is saved as a whole, so two changes of the same aggregate at the same time must not both succeed. **Optimistic locking** does this with a version number. You read the version, calculate, and write with `WHERE version = <the one I read>`. If no row matches, somebody else was faster: a **conflict**, and you have to start again. (More: `week5_architecture/02_ddd_tactical.md` §2.6 and §4.3.)

**Do**

1. Load this data as `reset.sql` before every run, with `dc exec -T postgres psql -U lab lab < u05-d5-3/reset.sql`. The authorized amounts are huge, so the limit plays no role here:

```sql
DROP TABLE IF EXISTS payments, merchants CASCADE;
CREATE TABLE merchants (id int PRIMARY KEY, version int NOT NULL DEFAULT 0);
CREATE TABLE payments (
    id               int    PRIMARY KEY,
    merchant_id      int    NOT NULL REFERENCES merchants,
    authorized_minor bigint NOT NULL,
    captured_minor   bigint NOT NULL DEFAULT 0,
    version          int    NOT NULL DEFAULT 0
);
INSERT INTO merchants (id) VALUES (1);
INSERT INTO payments (id, merchant_id, authorized_minor)
SELECT g, 1, 1000000 FROM generate_series(1, 500) g;
```

2. Write one service with a switch `DESIGN=merchant|payment`. Take the frame (FastAPI, connection pool) from P1.1 in `practice/U01_databases.md`:

```text
POST /payments/{id}/capture      body {"amount": n}
one transaction:
    design merchant:  read merchants.version and the payment
    design payment:   read the payment with its version
    check the limit in Python
    UPDATE the payment
    design merchant:  UPDATE merchants SET version = version + 1 WHERE id = … AND version = <read>
    design payment:   the version condition is in the UPDATE of the payment
    0 rows changed → roll back, answer 409
```

3. Run both designs with the same load. `{rand:500}` becomes a random number from 1 to 500, so nearly all captures concern different payments:

```bash
python harness/hammer.py http://127.0.0.1:8000/payments/{rand:500}/capture -X POST -d '{"amount": 1}' -c 50 -n 5000
```

4. Add a retry to both (at most five attempts, with a short random wait) and run again.

**Record:** conflict rate and throughput for A and B.

| Design | retry | `200` | `409` | conflict rate | successful captures per second | p99 |
|---|---|---|---|---|---|---|
| Merchant | no | | | | | |
| Payment | no | | | | | |
| Merchant | yes | | | | | |
| Payment | yes | | | | | |

`hammer.py` counts the `409` answers in its throughput. Calculate the successful ones yourself: number of `200` / duration.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

From a stand-in with 40 threads, a version check in memory, and 4 ms between reading and writing. A real PostgreSQL gives other times, but a similar pattern:

| Design | successful | conflicts | rate | successful per second |
|---|---|---|---|---|
| Merchant | 126 | 4,874 | 97.5% | 217 |
| Payment | 4,654 | 346 | 6.9% | 7,943 |

- **Merchant:** FastAPI works on 40 requests at once. All of them read the same version, one wins, and 39 lose: 39/40 = 97.5%. More threads make it worse, not better.
- **Payment:** two requests conflict only if they concern the same payment. With 39 others in progress and 500 payments, the probability is at most about 39/500 = 8%. This is still high, because 500 payments under this load is artificial. In production, two captures of the same payment in the same milliseconds are rare.
- **With retries**, the merchant design finishes more requests, but p99 grows and some still give up after five attempts. The payment design repairs almost everything with one retry.
- **The upper limit of the merchant design** is 1 / (time from read to commit). With 4 ms it is 250 per second for the whole merchant, no matter how many servers you add.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In psycopg, `cursor.rowcount` after the `UPDATE` tells how many rows changed.
2. Raise an exception inside `with conn.transaction():` to roll back, and turn it into a `409` outside.
3. The retry loop goes around the whole transaction, including the read. A retry with the old version fails for ever.

</details>

**If it doesn't work:** no conflicts at all in the merchant design → the version is read in the same statement that writes it, or the service handles one request at a time (an `async def` handler with blocking database calls). Only `422` → the body or the header `Content-Type` is wrong; test with `curl` first.

**Conclude:** everything inside one aggregate is changed one after the other. Put only those things together that a rule really connects.

**Say it:** "An aggregate is a consistency boundary, so it's also a contention boundary. With Merchant as the aggregate, unrelated captures conflicted N % of the time; with Payment as the aggregate, only when two requests hit the same payment. Keep aggregates small and reference others by id."

### D5.4 — Swap the adapter, keep the tests
- **After:** `week5_architecture/03_hexagonal_clean_onion.md`
- **Time:** 50 min · **Type:** build · **Tools:** `pytest` (parametrized fixtures)
- **Question:** What does a port actually buy you?
- **Predict:** runtime of the same repository contract suite on the in-memory vs the Postgres adapter.

**Background.** A **port** is an interface that the business code defines for something it needs. An **adapter** implements it with a concrete technology. Two adapters are interchangeable only if they *behave* the same, including the errors. An interface in Python can't express that, so a **contract test** does: the same tests run against every adapter. (More: `week5_architecture/03_hexagonal_clean_onion.md` §2.2, §3.4 and §3.10.)

**Do**

1. `PaymentRepository` Protocol (port). Two adapters: `InMemoryPaymentRepository`, `PostgresPaymentRepository`. The docstrings are part of the contract:

```python
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Payment:
    id: str
    authorized_minor: int
    captured_minor: int = 0
    version: int = 0                                # the version this object was loaded with


class PaymentNotFound(Exception): ...


class ConcurrentUpdate(Exception): ...


class PaymentRepository(Protocol):
    def add(self, payment: Payment) -> None: ...

    def get(self, payment_id: str) -> Payment:
        """Raise PaymentNotFound if it doesn't exist. Never return None."""

    def save(self, payment: Payment) -> None:
        """Store it with version + 1. Raise ConcurrentUpdate if the stored version isn't payment.version."""
```

2. One contract test module, parametrized over both adapters (save/get, optimistic conflict, not-found). A fixture with `params=["memory", "postgres"]` runs every test twice; P4.3 in `practice/U04_architecture_delivery.md` has a complete one. The conflict test: load the same payment twice, save the first copy, and expect `ConcurrentUpdate` when you save the second.
3. Measure each adapter. `-k` selects tests whose name contains a word, and pytest puts the parameter into the name:

```bash
python -m pytest u05-d5-4 -q -k memory
python -m pytest u05-d5-4 -q -k postgres
```

4. Make the in-memory adapter subtly wrong (doesn't raise on version conflict) — the contract suite must catch it. Then try two more errors: `get` returns `None` for an unknown id, and `get` returns the stored object itself while `Payment` is not frozen.

**Record:** runtime per adapter; the bug the contract caught.

| Planted error in the fake | caught by which test? |
|---|---|
| no exception on a version conflict | |
| `None` for an unknown id | |
| returns the stored, mutable object | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

- **Runtime** (estimates): a few milliseconds for the whole suite in memory. With PostgreSQL about 5 to 20 ms per test for the connection and the statements, and 2 to 5 seconds more if a container has to start.
- **No exception:** the conflict test fails for `[memory]` and passes for `[postgres]`. The name in brackets tells you at once which side is wrong.
- **`None`:** the not-found test fails.
- **The mutable object:** the three tests above may all pass, depending on how your `save` works. But code can change the object *without* saving, and the change is visible in the next `get`. With a real database this can't happen. So you need a fourth test: "a change without save is not stored". This is the most frequent error in handwritten fakes.

What the port buys you is therefore not "we can change the database one day". It is a fast suite that you can trust, every day.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The PostgreSQL `save` is one statement: `UPDATE … SET captured_minor = %s, version = version + 1 WHERE id = %s AND version = %s`. If `rowcount` is 0, raise.
2. After a `save`, the object in your hand has the old version. Load it again, or let `save` return the new one, but then for both adapters.
3. `dataclasses.replace(payment, captured_minor=100)` creates a changed copy of a frozen dataclass.

</details>

**If it doesn't work:** the PostgreSQL variants influence each other → roll back after each test, or use a new random id in each test.

**Conclude:** an interface without a contract suite is a promise that nobody checks.

**Say it:** "The port is the domain's own interface; adapters are replaceable. One contract suite runs against both, so my fast in-memory fake is guaranteed to behave like Postgres where the suite looks. It caught a fake that silently ignored conflicts."

### D5.5 — Make the build fail on a dependency rule
- **After:** `week5_architecture/04_solid_deep.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `import-linter`
- **Question:** How do you keep "the domain doesn't import infrastructure" true after six months?
- **Predict:** whether your current code already violates it.

**Background.** **Dependency inversion** says that business code must not depend on technical details; both depend on an interface that the business code owns. In Python you can see this in the imports: the domain package imports no driver and no framework. **CI** (continuous integration) is the server that runs your checks after each push. A **fitness function** is an automatic test for a property of the architecture. `import-linter` reads all import statements of a package, builds a graph and compares it with rules, called **contracts**. (More: `week5_architecture/06_architecture_practices.md` §4.)

**Do**

1. Create a minimal package in `u05-d5-5/`. An `__init__.py`, also an empty one, marks a folder as a package:

```bash
mkdir -p u05-d5-5/pypay/domain u05-d5-5/pypay/application u05-d5-5/pypay/adapters
touch u05-d5-5/pypay/__init__.py u05-d5-5/pypay/{domain,application,adapters}/__init__.py
```

Put your `Payment` from D5.4 into `pypay/domain/payment.py`, the port into `pypay/domain/ports.py`, a small use case into `pypay/application/capture.py`, and the PostgreSQL repository into `pypay/adapters/postgres.py`.

2. `.importlinter` with a layers contract: `pypay.adapters` → `pypay.application` → `pypay.domain`, and a forbidden contract `pypay.domain` ↛ `sqlalchemy`, `psycopg`, `httpx`. Save it as `u05-d5-5/.importlinter`:

```ini
[importlinter]
root_package = pypay
include_external_packages = True

[importlinter:contract:layers]
name = Layers point inward
type = layers
layers =
    pypay.adapters
    pypay.application
    pypay.domain

[importlinter:contract:pure-domain]
name = The domain imports no driver and no framework
type = forbidden
source_modules =
    pypay.domain
forbidden_modules =
    sqlalchemy
    psycopg
    httpx
    fastapi
```

The list of layers goes from the outside to the inside. A layer may import the ones below it, never the ones above. `include_external_packages` is needed to name packages that are not yours.

3. Run `lint-imports` in the folder `u05-d5-5/`; then add `from psycopg import Connection` in a domain module and run again. Print the exit code directly after each run with `echo $?`. `0` means success, and every other number makes a CI job fail.
4. Two more attempts to cheat: import `pypay.adapters.postgres` in the use case; and create `pypay/helpers.py`, which imports `httpx`, and import *it* in the domain.
5. Add it to CI (P3.2's workflow): one more step. The tool looks for `.importlinter` in the current folder, so the step needs the right one:

```yaml
      - run: uv run lint-imports
        working-directory: u05-d5-5
```

**Record:** violations found initially; the failure message for the planted one.

| Planted import | which contract breaks? | exit code |
|---|---|---|
| none | | |
| `psycopg` in the domain | | |
| adapter in the application layer | | |
| `httpx` through a helper | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Expected output; the exact text depends on the version:

- **None:** `Contracts: 2 kept, 0 broken.`, exit code 0.
- **`psycopg` in the domain:** the forbidden contract is `BROKEN`. The report names the chain, `pypay.domain.payment -> psycopg`, with the line number. Exit code 1.
- **Adapter in the application layer:** the layers contract is broken, because `application` is below `adapters`.
- **Through a helper:** the forbidden contract is broken too, and the chain has two steps, `pypay.domain.payment -> pypay.helpers -> httpx`. A simple `grep` for `import httpx` in the domain folder would have missed it.

All your tests stay green the whole time. Tests check behaviour, and this check looks at structure. That is why the violation is so easy to miss in a review: the code works.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. If the use case needs the repository, it gets one through its constructor, typed as the port. Only the program's entry point imports the adapter.
2. For an old project with 50 violations, don't fix everything first. `ignore_imports` in a contract lists known exceptions, for example `pypay.domain.old -> psycopg`. New ones fail, and the list only gets shorter.

</details>

**If it doesn't work:** `Could not find package 'pypay'` → you are in the wrong folder. An error about a missing layer → an `__init__.py` is missing. An error about external packages → `include_external_packages = True` is missing.

**Conclude:** a rule that no machine checks is a wish.

**Say it:** "Dependency inversion only survives if a machine checks it. import-linter fails the build when the domain imports a driver — it's an architecture test, like a fitness function."

### D5.6 — Every illegal transition, enumerated
- **After:** `week5_architecture/05_design_patterns.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `pytest` parametrize
- **Question:** How do you know your payment state machine has no illegal transitions?
- **Predict:** how many (state, event) pairs your if/else implementation handles wrongly.

**Background.** A **state machine** has a fixed set of states and a table that says which event leads from which state to which other state. Everything that is not in the table is illegal. People test the legal paths, because they think of them. The bugs are in the pairs that nobody thought of, and there are not many: states × events. (More: `week5_architecture/05_design_patterns.md` §3.4 and `domain/01_card_payments.md` §4.4.)

**Do**

1. States: authorizing, authorized, unknown, captured, partially_refunded, refunded, voided, reversed, declined. Events: authorize_ok, authorize_declined, timeout, capture, refund, void, reverse. The words: `unknown` means that the acquirer has not answered; `void` cancels an authorization before the capture; `reverse` cancels one whose outcome is unknown.
2. **First** write the if/else version, quickly and from your head: a class with `handle(event)` that has one branch per event and raises `IllegalTransition` where you think of it. Commit it before you write the table.
3. Write the transition table (dict) as the spec. Think about each state for a moment: what may happen now? Test **all** 9 × 7 pairs against your if/else version — count failures. For `refund`, ignore the amount and always expect `refunded`; the amounts are the subject of step 5.

```python
import itertools

import pytest

from machine import IllegalTransition, Payment
from spec import EVENTS, STATES, TRANSITIONS        # TRANSITIONS: dict[tuple[str, str], str]


@pytest.mark.parametrize(("state", "event"), itertools.product(STATES, EVENTS))
def test_every_pair(state: str, event: str) -> None:
    payment = Payment(state)
    expected = TRANSITIONS.get((state, event))
    if expected is None:
        with pytest.raises(IllegalTransition):
            payment.handle(event)
        assert payment.state == state               # a refused event changes nothing
    else:
        payment.handle(event)
        assert payment.state == expected
```

`itertools.product` builds all combinations, and `parametrize` makes one test for each, so the summary line of pytest is your count.

4. Replace with a table-driven state machine (or the State pattern); rerun. The production code should have its own copy of the table. If the test imports the same table as the code, it checks nothing: a wrong entry is then wrong on both sides.
5. Think about `refund`: 30 of 100 lead to `partially_refunded`, 100 of 100 to `refunded`. How do you express that?

**Record:** wrong pairs before/after.

| | pairs | legal | wrong: accepted but illegal | wrong: refused but legal | wrong target |
|---|---|---|---|---|---|
| if/else | 63 | | | | |
| table | 63 | | | | |

<details markdown="1">
<summary><strong>A possible table, and a measured example</strong> (open after writing yours)</summary>

| State | legal events |
|---|---|
| authorizing | `authorize_ok` → authorized · `authorize_declined` → declined · `timeout` → unknown |
| unknown | `reverse` → reversed · `authorize_ok` → unknown (a late approval: keep reversing) |
| authorized | `capture` → captured · `void` → voided |
| captured, partially_refunded | `refund` → partially_refunded or refunded |
| reversed | `reverse` → reversed (a repeated confirmation is harmless) |
| refunded, voided, declined | none |

That is 10 legal pairs and 53 illegal ones. Two entries are decisions and can be discussed: the late approval, and the repeated reversal. If your table refuses them, say what the caller should do with the message then.

A deliberately careless if/else version, which checked the state only for `capture`, `refund` and `void`, was wrong for **42 of 63** pairs. Most of them came from events that "can't happen": `authorize_ok` on a refunded payment set it back to authorized. Acquirers do send messages late and twice, so it can happen. Others were `void` on a refunded payment and `refund` on a voided one.

Step 5: the table answers "is this event legal in this state?", and a second check looks at the amounts. The method `refund(amount)` first asks the table, then checks `refunded + amount <= captured`, and then chooses one of the two target states.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Write the table row by row (by state), not event by event. "What may happen to a voided payment?" is an easier question than "when is a refund allowed?"
2. The table-driven `handle` has four lines: look up, raise if missing, assign, return.
3. Type the states as an `Enum`. Then a spelling mistake is an error and not a new state.

</details>

**Conclude:** for a small finite set, test everything. A complete table is also the best documentation of the business rule.

**Say it:** "I enumerate the whole state × event matrix in a test — 63 cases — instead of testing the happy path. The if/else version got N of them wrong, mostly late or repeated messages that I had assumed can't happen."

### D5.7 — A fitness function for coupling
- **After:** `week5_architecture/06_architecture_practices.md`
- **Time:** 35 min · **Type:** measurement · **Tools:** `radon`, `import-linter`, `git log`
- **Question:** How do you measure architecture health over time, not just once?
- **Predict:** the module with the highest change frequency × complexity in one of your old projects.

**Background.** **Cyclomatic complexity** counts the independent paths through a function: 1, plus 1 for each `if`, `elif`, loop, `except`, and each `and`/`or`. **Churn** is how often a file was changed. A file that is complex *and* changes often is a **hotspot**: that is where work is slow and bugs appear. (More: `week5_architecture/06_architecture_practices.md` §5.5.)

**Do**

1. `radon cc -s -a src/` (cyclomatic complexity) and `git log --format= --name-only | sort | uniq -c | sort -rn | head` (churn). Run both in the root folder of one of your own older repositories, and replace `src/` with its code folder:

```bash
radon cc -s -a src/
git log --format= --name-only -- '*.py' | sort | uniq -c | sort -rn | head -20
```

`-s` prints the number next to the letter, and `-a` adds the average. `--format=` hides the commit messages, and `--name-only` prints the changed files. `sort | uniq -c` counts equal lines.

2. Rank files by churn × complexity — the hotspots. Use the most complex function of each file as its complexity. Ten files are enough.
3. Write one test that fails if any function exceeds complexity 10. `radon cc --min C` only prints the functions with grade C (11) or worse, and its exit code doesn't tell you that it found some. A check in CI needs an exit code. `ruff`, a fast linter, has one:

```bash
uvx ruff check --select C901 --config "lint.mccabe.max-complexity = 10" src/
echo $?
```

`C901` is the rule "function is too complex". `uvx` runs a tool without installing it. The exit code is 1 if the rule is broken. The alternative is a pytest test that runs `radon cc --min C src/` with `subprocess.run(..., capture_output=True, text=True)` and asserts that the output is empty.

4. Open the first hotspot and read its last five commits (`git log -5 -p -- FILE`). Why did it change so often?

**Record:** top 3 hotspots with both numbers.

| File | changes | highest complexity | product | why it changes |
|---|---|---|---|---|
| | | | | |

<details markdown="1">
<summary><strong>How to read the result</strong> (open after measuring)</summary>

- **High complexity, few changes:** leave it alone. An ugly parser that nobody has touched for three years costs nothing today.
- **Many changes, low complexity:** normal for configuration, routes and lists. No problem.
- **Both high:** here a refactoring pays back. Read the commits. If they have different reasons ("new fee", "new report column", "fix time zone"), the file has several responsibilities, and that shows you where to cut.
- In a repository with one author and few commits, churn is a weak signal. Say that if you show the numbers.

A limit for *all* functions fails at once in an old project. Start with a limit just above your worst value, so that nothing gets worse, and lower it over time.

</details>

**If it doesn't work:** `radon` prints nothing → the path contains no Python files. The churn list shows files that no longer exist → they were deleted or renamed; skip them.

**Conclude:** measure where change hurts, and turn the limits that matter into checks that can fail.

**Say it:** "I look for hotspots — files that are both complex and changed often — because that's where refactoring pays. And I turn the rules I care about into tests so architecture doesn't erode silently."

---

## Practice day

The setup is the one from the start of the drills. Read each project once completely before you begin.

### P5.1 — Aggregate boundaries under load
- **Type:** strategy comparison + failure-first · **Time:** 150 min · **Tools:** `hammer.py`, `isorace.py`, `invariants.py`
- **Question:** "How do you enforce a rule that spans many payments — like a daily payout limit per merchant?"
- **Hypothesis to write first:** how many times 100 concurrent payout requests exceed a CHF 1 000 daily limit with a check-then-insert in READ COMMITTED.

**Background.** Until now each rule concerned one row. A daily limit concerns the *sum* of many rows, and each request inserts a new row that the others can't see yet. Two requests read the same sum, both find room, and both insert. This is **write skew**: no row is changed twice, so a normal row lock or an atomic `UPDATE` of one payout doesn't help. In the language of DDD the question is: which aggregate owns this rule? (More: `week1_databases/01_acid_and_isolation.md` §3.5 and `week5_architecture/02_ddd_tactical.md` §2.6.)

**Prepare** (15 min). Save this as `reset.sql` (in the folder `p5-1-limits/`). Load it before every run with `dc exec -T postgres psql -U lab lab < p5-1-limits/reset.sql`:

```sql
DROP TABLE IF EXISTS payouts, merchant_daily_limits, payments, merchants CASCADE;
CREATE TABLE merchants (
    id           int    PRIMARY KEY,
    daily_limit  bigint NOT NULL                     -- in CHF, to keep the numbers readable
);
CREATE TABLE payouts (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    merchant     int    NOT NULL REFERENCES merchants,
    day          date   NOT NULL,
    amount       bigint NOT NULL CHECK (amount > 0)
);
CREATE INDEX ON payouts (merchant, day);
INSERT INTO merchants (id, daily_limit) SELECT g, 1000 FROM generate_series(1, 100) g;
```

Save the rule as `limits.sql` for `invariants.py`. The query returns the rows that *break* the rule:

```sql
-- name: daily_limit
-- why: no merchant is paid more than its limit per day
SELECT p.merchant, p.day, sum(p.amount) AS paid, m.daily_limit
FROM payouts p JOIN merchants m ON m.id = p.merchant
GROUP BY p.merchant, p.day, m.daily_limit
HAVING sum(p.amount) > m.daily_limit;
```

**Build the wrong way** (15 min). `POST /merchants/{id}/payouts {"amount": n}`: sum today's payouts, check `sum + n <= limit`, insert. (This is `harness/races/write_skew.race` as a service.) Answer `201`, or `409` if the limit would be exceeded. Take the frame (FastAPI, pool, `VARIANT`) from P1.1 in `practice/U01_databases.md`. Commit and tag it `p5.1-wrong`.

**Break it** (15 min)

```bash
python harness/isorace.py harness/races/write_skew.race --all-levels --dsn "$RACE_DSN"
python harness/hammer.py http://127.0.0.1:8000/merchants/1/payouts -X POST -d '{"amount": 100}' -c 50 -n 100
#  → SELECT sum(amount) FROM payouts WHERE merchant = 1  (should be ≤ 1000)
python harness/invariants.py p5-1-limits/limits.sql --once
```

⚠️ Don't forget `--dsn "$RACE_DSN"`. The race file begins with `DROP TABLE IF EXISTS payouts`, and that is the name of your table too.

**Decisions you make live** — four designs, pick at least three to build:

1. Make the merchant's daily limit an aggregate: a `merchant_daily_limits(merchant, day, used)` row updated atomically (`UPDATE … SET used = used + :n WHERE used + :n <= limit`).
2. Lock the merchant row (`SELECT … FOR UPDATE` on `merchants`) before summing.
3. SERIALIZABLE + retry.
4. Accept eventual consistency: allow, then detect and compensate (and when that's acceptable — not for payouts?).

For each: correctness, throughput at -c 50 on one merchant and across 100 merchants, and what other operations it blocks.

Also decide: in which time zone does a "day" begin? What happens to the used amount when a payout fails later at the bank?

**Fix and re-measure** (75 min). For each design:

1. **Correctness:** reset, run the hammer command above, then `invariants.py … --once`. Exactly ten requests may get `201`, and the sum must be exactly 1,000. A design that allows only 800 is wrong too.
2. **Throughput.** With a limit of 1,000, ten requests succeed and the rest are only refusals, which measures nothing. So raise the limit first, then compare hot and spread load:

```bash
pg lab -c "UPDATE merchants SET daily_limit = 1000000000000"
python harness/hammer.py http://127.0.0.1:8000/merchants/1/payouts -X POST -d '{"amount": 1}' -c 50 -n 5000
python harness/hammer.py http://127.0.0.1:8000/merchants/{rand:100}/payouts -X POST -d '{"amount": 1}' -c 50 -n 5000
```

3. **What it blocks.** Start a payout in one `psql` session with `BEGIN`, stop before the `COMMIT`, and try these in a second session: another payout of the same merchant, an `INSERT` into another table that references this merchant, an `UPDATE` of its limit. `SET lock_timeout = '2s'` in the second session turns waiting into an error. For design 2, this is the complete test:

```sql
-- once: a table that references the merchant
CREATE TABLE merchant_notes (merchant int NOT NULL REFERENCES merchants, note text NOT NULL);

-- session 1: hold the lock of design 2
BEGIN;
SELECT daily_limit FROM merchants WHERE id = 1 FOR UPDATE;

-- session 2: which of these wait and fail after 2 s?
SET lock_timeout = '2s';
INSERT INTO payouts (merchant, day, amount) VALUES (1, CURRENT_DATE, 1);
INSERT INTO merchant_notes VALUES (1, 'hello');
UPDATE merchants SET daily_limit = 2000 WHERE id = 1;
```

End session 1 with `ROLLBACK;`. For designs 1 and 3, replace the `SELECT … FOR UPDATE` by the statements of your design.

**Record**

| Design | sum after 100 requests | limit violations | hot: ok/s, p99 | spread: ok/s, p99 | retries | what it blocks |
|---|---|---|---|---|---|---|
| check, then insert | | | | | | |
| 1 limit row | | | | | | |
| 2 lock the merchant | | | | | | |
| 3 SERIALIZABLE | | | | | | |
| 4 detect later | | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

- **The race file:** at READ COMMITTED and REPEATABLE READ, 800 + 700 = 1,500 are paid out against a limit of 1,000. At SERIALIZABLE one transaction fails with `40001`, and the sum is 800.
- **Check, then insert:** about CHF 4,000 to 5,000. FastAPI works on 40 requests at once. The first wave of 40 reads a sum of 0, and each sees room for its 100. A stand-in with 40 threads and 4 ms between reading and inserting paid out 4,900 in each of five runs. The limit is not exceeded by one payout, but by a multiple.
- **Designs 1 to 3:** exactly 1,000. With SERIALIZABLE this needs enough attempts. If many clients give up, the sum can be lower than the limit.

The pattern for throughput (reasoning, not measured):

| Design | hot merchant | 100 merchants | blocks |
|---|---|---|---|
| 1 limit row | payouts wait for one row, held for a short time: usually the best | almost no waiting | only payouts of the same merchant and day |
| 2 lock the merchant | the same queue, but the lock is held during the sum as well | almost no waiting | with `FOR UPDATE`: also every insert that references this merchant |
| 3 SERIALIZABLE | many `40001`, the worst | good, with an index | nothing waits, but others fail and repeat |

- **The surprise in design 2:** an `INSERT` with a foreign key takes a small lock (`FOR KEY SHARE`) on the referenced merchant row, and `FOR UPDATE` conflicts with it. So a payout blocks new payments of the same merchant. `FOR NO KEY UPDATE` is enough here and doesn't conflict with it.
- **The surprise in design 3:** PostgreSQL remembers what a transaction has *read*. Without the index on `(merchant, day)`, it reads the whole table and remembers the whole table. Then payouts of different merchants conflict as well. Drop the index and run the spread test to see this.
- **Design 1 is fast because it doesn't sum.** The running total is already there. The price is a second place for the same information. It must be changed in the same transaction as the payout, and you should compare both regularly.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

- **Design 1** wins for a hard limit. In DDD language: *the invariant defines the aggregate.* The rule "used ≤ limit per merchant and day" needs exactly two numbers, so the aggregate is `DailyAllowance(merchant, day)`, and not `Merchant` with all its payouts. A payout is an aggregate of its own that refers to it.
- **Design 2** is good when the limit logic is complicated and doesn't fit into one `UPDATE`.
- **Design 3** is good when there are several such rules and few conflicts. All code needs the retry, and all transactions that take part must be SERIALIZABLE, otherwise the protection has holes.
- **Design 4** is acceptable if the damage is small and can be repaired: a soft limit for a risk report. Money that has left to another bank rarely comes back, so not here.
- **Day:** the business decides, probably Europe/Zurich. Calculate the date once at the start of the request and store it in the row. Don't use `CURRENT_DATE` of a server that runs in UTC.
- **Failed payouts:** give the amount back with `used = used - n`, in the same transaction that marks the payout as failed, and only once.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Design 1 needs the row for today. `INSERT … ON CONFLICT DO NOTHING` first, then the guarded `UPDATE`. If the `UPDATE` changes 0 rows, the limit is reached: roll back.
2. One statement can do both: `INSERT … ON CONFLICT (merchant, day) DO UPDATE SET used = … WHERE …`. But the first insert of a day doesn't go through this `WHERE`. A first payout above the limit would pass, so check that case separately.
3. For design 3, catch `psycopg.errors.SerializationFailure` outside the transaction and repeat everything, including the sum. The error can appear at the `COMMIT` as well.
4. In design 2, take the lock *before* the sum. With the opposite order you have the old bug and a lock.

</details>

**If it doesn't work:** the wrong version stays within the limit → the handler is `async def` with blocking calls, so requests run one after the other; use `def`. `relation "payouts" does not exist` → the race file ran in the database `lab`. A design gives less than 1,000 without SERIALIZABLE → you compare with `<` instead of `<=`.

**Done when**

- [ ] Table: design → limit violations, throughput (hot / spread), retries, what it blocks
- [ ] One paragraph mapping the winner to DDD language ("the invariant defines the aggregate")
- [ ] `evidence.py check` passes

**Say it:** "Summing the payouts and then inserting is write skew: with 100 concurrent requests, my version paid out N francs against a limit of 1,000. I compared a counter row, a lock on the merchant and SERIALIZABLE. All three were correct. I chose the counter row per merchant and day, because it is the smallest thing that can protect the rule: the invariant defines the aggregate. The price is that payouts of one merchant wait for each other for a short moment."

**Feeds the lab:** ADR-005 and the aggregate list in pypay's architecture doc.

### P5.2 — The hexagonal pypay core
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** `import-linter`, `pytest`, `flaky_server.py`
- **Question:** "Show me how you structure a service so the business logic doesn't depend on frameworks."
- **Hypothesis to write first:** how long the domain + application test suite takes with in-memory adapters, and how many files change when you swap the acquirer adapter.

**Background.** In a **hexagonal architecture** the business code is in the middle and defines the interfaces it needs, the **ports**. Technology is outside and implements them as **adapters**. A **use case** is one function of the application, for example "capture a payment": it loads, calls the domain, and saves. A **unit of work** represents one transaction: everything that is saved inside it becomes visible together or not at all. The **composition root** is the one place where the program decides which adapters are used. (More: `week5_architecture/03_hexagonal_clean_onion.md` §2 and §3. That chapter contains a complete solution for capture. Read it before or after this project, but not during it.)

**Build.** `pypay/domain` (Payment, Money, ledger postings — no I/O), `pypay/application` (use cases: authorize, capture, refund; ports: `PaymentRepository`, `AcquirerPort`, `EventPublisher`, `UnitOfWork`), `pypay/adapters` (Postgres, HTTP acquirer → `flaky_server`, outbox publisher, FastAPI routes).

```text
p5-2-hexagon/
├── .importlinter                    from D5.5
├── pypay/
│   ├── domain/        money.py  payment.py  ledger.py  events.py  errors.py
│   ├── application/   ports.py  use_cases.py
│   ├── adapters/      memory.py  postgres.py  acquirer_http.py  api.py
│   └── main.py                      the composition root
└── tests/             test_domain.py  test_use_cases.py  test_contracts.py
```

The ports, as a proposal. Change them if your decisions need something else:

```python
from enum import Enum
from types import TracebackType
from typing import Protocol, Self

from pypay.domain.events import DomainEvent
from pypay.domain.ledger import JournalEntry
from pypay.domain.money import Money
from pypay.domain.payment import Payment


class AcquirerOutcome(Enum):
    APPROVED = "approved"
    DECLINED = "declined"
    UNKNOWN = "unknown"                              # a timeout: we don't know whether it happened


class AcquirerPort(Protocol):
    def authorize(self, payment_id: str, amount: Money, idempotency_key: str) -> AcquirerOutcome: ...


class PaymentRepository(Protocol):
    def add(self, payment: Payment) -> None: ...
    def get(self, payment_id: str) -> Payment: ...   # raises PaymentNotFound
    def save(self, payment: Payment) -> None: ...    # raises ConcurrentUpdate


class LedgerRepository(Protocol):
    def post(self, entry: JournalEntry) -> None: ...


class EventPublisher(Protocol):
    def publish(self, events: list[DomainEvent]) -> None: ...      # the real one writes outbox rows


class UnitOfWork(Protocol):
    payments: PaymentRepository
    ledger: LedgerRepository
    events: EventPublisher

    def __enter__(self) -> Self: ...
    def __exit__(
        self, exc_type: type[BaseException] | None, exc: BaseException | None, tb: TracebackType | None
    ) -> None: ...                                   # without commit(): roll back
    def commit(self) -> None: ...
```

Work in five steps, and make a commit after each:

| Step | Minutes | Result | Its test |
|---|---|---|---|
| 1. Domain | 30 | `Payment` with authorize result, capture, refund; a `JournalEntry` that refuses postings whose sum isn't 0 | capture above the limit; an unbalanced entry; every operation records an event |
| 2. Fakes | 20 | `memory.py`: unit of work, repositories, an acquirer whose next answers you set in the test | without `commit()`, nothing is stored |
| 3. Use cases | 30 | `authorize`, `capture`, `refund`, each with a `UnitOfWork` and what else they need as parameters | the unknown outcome: payment is `unknown`, and nothing is posted to the ledger |
| 4. Real adapters | 40 | `postgres.py`, `acquirer_http.py` | the contract tests of D5.4 against both units of work |
| 5. HTTP | 15 | routes that translate JSON ↔ use case, and errors ↔ status codes | one test per route with FastAPI's `TestClient` |

A posting is one signed amount on one ledger account. A capture of 4,250 is, for example, +4,250 on "acquirer receivable" and −4,250 on "merchant payable".

**Break it.**

1. The "framework leak": put a SQLAlchemy model class in the domain, then rename a column — count files changed. Move it back behind the repository and repeat. Do it on a branch. Rename `captured_minor` to `captured_amount_minor` in the table, repair everything until all tests pass, and count with `git diff --stat main`.
2. Swap the acquirer adapter for an in-memory fake that simulates timeouts; the use-case tests for the unknown outcome must pass without touching the domain. Then do the opposite: run the service with `HttpAcquirer` against `python harness/flaky_server.py --port 8099 --dedupe --drop-response-rate 0.3`, and count the files that you changed for the swap.
3. `lint-imports` in CI. Plant one forbidden import and see it fail.

**Decisions you make live**

1. Unit of Work: who opens and commits the transaction — the use case, a decorator, the route?
2. Domain events: collected on the aggregate and published via the outbox by the UoW?
3. Mapping between domain objects and rows: hand-written mappers vs imperative ORM mapping.
4. Where validation lives: HTTP schema (Pydantic), use case, or aggregate — and the rule for which.

**Imperative mapping** is SQLAlchemy's way to connect an ordinary class with a table without a base class; the mapping lives in the adapter.

**Record**

| Measurement | Value |
|---|---|
| runtime of domain + application tests | |
| files changed for the renamed column: leaked model / behind the repository | |
| files changed for the acquirer swap | |
| contract tests: memory / PostgreSQL | |
| `lint-imports`: normal / with the planted import | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

These follow from the structure; your file counts depend on your code:

- **Runtime:** clearly below one second for 20 to 40 tests, because nothing waits for a disk or a network. Most of the time is the start of pytest. If it takes longer, a test probably opens a real connection.
- **Renamed column, leaked model:** the domain class *is* the table, so its attribute changes, and with it the domain methods, use cases and tests. Typically four to eight files.
- **Renamed column, behind the repository:** the migration and `postgres.py`. The word in the domain is independent of the word in the table.
- **Acquirer swap:** one file, `main.py`, plus the new adapter itself. No test of the domain changes.
- **The unknown outcome** is the best test of the design. If the fake returns `UNKNOWN`, the payment must be stored as `unknown`, the client gets something like `202`, and the ledger stays untouched. If you need a real timeout to test this, the port isn't right yet.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. **The use case.** It knows which steps belong together. The route doesn't know it, and a decorator hides it. Important for authorize: no transaction is open while you wait for the acquirer. So there are two short units of work, one before the call and one after it.
2. **Yes.** The aggregate records what happened in a list. At the commit, the unit of work takes the events and writes them to the outbox in the same transaction. The domain doesn't know that an outbox exists.
3. **Hand-written mappers** for a handful of tables: 20 lines, explicit and easy to debug. Imperative mapping saves work with many tables, but SQLAlchemy then adds its own attributes to your objects.
4. **Form at the edge, business rules in the domain.** "Amount is a positive integer" is the job of the HTTP schema, "capture ≤ authorized" of the aggregate, "this merchant may use this payment method" of the use case. The aggregate checks its own rules even if the edge has checked them, because there are other callers.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In the in-memory unit of work, keep a committed and a working copy of the dictionaries. `commit()` replaces the committed copy, and leaving the block without it throws the working copy away. `copy.deepcopy` is good enough.
2. An acquirer fake takes a list of answers: `FakeAcquirer([UNKNOWN, APPROVED])`. It also stores the keys it received, so a test can check that a second attempt uses the same key.
3. Use cases can be plain functions: `def capture(uow: UnitOfWork, payment_id: str, amount: Money) -> None`. You need no class and no framework for dependency injection.
4. Out of time? Leave out `refund` and the HTTP layer. The unit of work, the unknown outcome and the two swaps are the core of the project.

</details>

**If it doesn't work:** circular imports → the domain imports from `application`; only the other direction is allowed. `lint-imports` complains about `pypay.main` → it must not be in the list of layers, or it must be at the top. The PostgreSQL contract tests see nothing after a commit → the test's connection still has an old transaction open.

**Done when**

- [ ] Domain + application suite runtime (target < 1 s) and file counts for both swaps
- [ ] `lint-imports` green in CI, and red on a planted violation
- [ ] `evidence.py check` passes

**Say it:** "The domain and the use cases import no framework. They define ports, and adapters for PostgreSQL, HTTP and the outbox implement them. What it bought me: N business tests in under a second, a renamed column that changed only the repository, and an acquirer swap in one file. A linter in CI keeps the direction of the imports. For a small CRUD service I wouldn't do it, because the mapping code costs more than it gives."

**Feeds the lab:** ADR-001 and pypay's package layout.

### P5.3 — Refactor under test
- **Type:** failure-first · **Time:** 120 min · **Tools:** `radon`, `pytest`, `git`
- **Question:** "Tell me about a refactoring you did. How did you make sure nothing broke?"
- **Hypothesis to write first:** how many behaviour changes slip through if you refactor `week5_architecture/refactoring_project/legacy/payment_service.py` without characterization tests.

**Background.** **Refactoring** means changing the structure of code without changing its behaviour. A **characterization test** records what the code does today, right or wrong. The **golden master** is the automatic version: you run the old code with hundreds of generated inputs, store all outputs, and compare the new code with them. A **seam** is a place where you can observe or replace something without editing the code. (More: `week5_architecture/07_refactoring_project.md` §3 and §4, Stage 0.)

**Build the wrong way** (25 min). Copy `legacy/payment_service.py` into your lab repo (don't open the chapter's `src/` — that's one possible answer; compare at the end). Refactor its worst function quickly with no new tests. Commit.

```bash
mkdir -p p5-3-refactor/legacy
cp "$HUB/week5_architecture/refactoring_project/legacy/payment_service.py" p5-3-refactor/legacy/original.py
cp p5-3-refactor/legacy/original.py p5-3-refactor/legacy/refactored.py
radon cc -s p5-3-refactor/legacy/original.py
```

`HUB` is the path of this repository, as in `practice/00_PRACTICE_SYSTEM.md` §4.1. Set it again if this is a new terminal. Edit only `refactored.py`. Its worst function is `authorize`. Give yourself 15 minutes: replace the `if`/`elif` chain, improve the errors, treat money better. Keep the class name, the method signatures and the module variable `DB`, so that the comparison works. Write down now whether you believe that the behaviour is unchanged.

**Break it** (20 min). Now write characterization ("golden master") tests against the *original* version (record inputs → outputs for a few hundred generated inputs), and run them against your refactor. Count differences.

The class opens a database file and calls a URL. This recorder replaces both, runs 300 scenarios and writes everything that can be observed from outside into a file: return values, errors, database rows and sent requests. Save it as `golden.py` (in the folder `p5-3-refactor/`):

```python
"""Record what a PaymentService does for generated scenarios: python golden.py MODULE OUTFILE"""
import importlib
import json
import random
import sqlite3
import sys
import urllib.request
from pathlib import Path
from typing import Any

SCHEMA = """CREATE TABLE payments (
    id INTEGER PRIMARY KEY, merchant_id TEXT, amount REAL, currency TEXT,
    status TEXT, fee REAL, auth_code TEXT, captured REAL, created_at TEXT)"""


class FakeResponse:
    def __init__(self, body: dict[str, str]) -> None:
        self._body = body

    def read(self) -> bytes:
        return json.dumps(self._body).encode()


def scenario(rng: random.Random) -> list[tuple[Any, ...]]:
    amount = rng.choice([0, -5.0, 0.3, 10.0, round(rng.uniform(0.01, 500), 2)])
    acquirer = rng.choice(["credibanco", "redeban", "visanet", "visanet", "nobody"])
    steps: list[tuple[Any, ...]] = [("authorize", "m1", amount, "CHF", "4111", acquirer)]
    for _ in range(rng.randint(0, 3)):
        part = rng.choice([0.1, amount, round(amount / 2, 2), amount + 1, -1.0])
        steps.append(rng.choice([("capture", 1, part), ("capture", 1, part), ("void", 1)]))
    return steps


def record(module: Any, steps: list[tuple[Any, ...]], answer: str) -> list[Any]:
    sent: list[Any] = []

    def fake_urlopen(request: Any) -> FakeResponse:
        sent.append([request.full_url, json.loads(request.data)])
        if answer == "network down" and "acquirer" in request.full_url:
            raise OSError("network down")
        return FakeResponse({"rc": "00" if answer != "declined" else "05", "authCode": "A1"})

    Path("golden.db").unlink(missing_ok=True)
    sqlite3.connect("golden.db").execute(SCHEMA)
    module.DB = "golden.db"
    urllib.request.urlopen = fake_urlopen
    service = module.PaymentService()
    log: list[Any] = []
    for name, *args in steps:
        try:
            log.append(["returned", getattr(service, name)(*args)])
        except Exception as error:                       # the type and the text are behaviour too
            log.append(["raised", type(error).__name__, str(error)])
    rows = service.conn.execute("SELECT amount, status, fee, captured FROM payments").fetchall()
    service.conn.close()
    return [log, [list(row) for row in rows], sent]


def main() -> None:
    module = importlib.import_module(sys.argv[1])
    rng = random.Random(1)
    cases = []
    for _ in range(300):
        steps = scenario(rng)
        answer = rng.choice(["approved", "approved", "approved", "declined", "network down"])
        cases.append({"steps": steps, "answer": answer, "result": record(module, steps, answer)})
    Path(sys.argv[2]).write_text(json.dumps(cases, indent=1))


if __name__ == "__main__":
    main()
```

And `compare.py`, next to it:

```python
import json
import sys
from pathlib import Path

old, new = (json.loads(Path(name).read_text()) for name in sys.argv[1:3])
different = [(a, b) for a, b in zip(old, new, strict=True) if a["result"] != b["result"]]
print(f"{len(different)} of {len(old)} scenarios differ")
for a, b in different[:5]:
    print(a["steps"], a["answer"], "\n  old:", a["result"][:2], "\n  new:", b["result"][:2])
```

```bash
python p5-3-refactor/golden.py legacy.original old.json
python p5-3-refactor/golden.py legacy.original old2.json && cmp old.json old2.json      # the recording is repeatable
python p5-3-refactor/golden.py legacy.refactored new.json
python p5-3-refactor/compare.py old.json new.json
```

`cmp` prints nothing if two files are identical. This check comes first: if the *old* code gives two different recordings, the comparison is worthless. That is why the recorder leaves out the column `created_at`. The lines "acquirer failed" come from the service's own logging and are expected. The recorder leaves a file `golden.db` behind; delete it at the end.

**Decisions you make live**

1. Which seam to test at (public function, CLI, HTTP)?
2. Behaviour differences found: bugs you fixed on purpose, or regressions?
3. Order of refactorings (extract function, introduce parameter object, replace conditional with polymorphism) and commit size.

**Fix and re-measure** (50 min). Redo it test-first in small commits. Measure radon complexity, function length and test count before/after. Then compare your structure with the chapter's `src/` and note one thing you'd do differently and why.

1. Start again from the original: `cp p5-3-refactor/legacy/original.py p5-3-refactor/legacy/refactored.py`, and commit.
2. Make one small change, record, compare, commit. The number of differences must stay **0**. Good first steps: a dictionary for the fee rates; a method that calls the acquirer; a method that stores the payment; a constant for each status.
3. Only when the structure is good, change *behaviour*, one decision per commit, with a message that says so: "Reject a negative capture". Now differences appear, and they must be exactly the ones you wanted. After you have checked them, the new recording becomes the reference.

**Record**

| Version | differences of 300 | `authorize`: complexity, lines | other functions added | commits |
|---|---|---|---|---|
| original | 0 | | – | – |
| hasty refactoring | | | | 1 |
| small steps | | | | |

| Difference found | how many scenarios | fixed on purpose, or regression? |
|---|---|---|
| | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

A real run with one hasty version. It changed only the first 14 lines of `authorize`: a dictionary for the rates, `ValueError` instead of `Exception`, and a rounded fee. It looked harmless, and **221 of 300 scenarios differed**:

| Difference | scenarios | judgement |
|---|---|---|
| the error for an unknown acquirer is now `KeyError: 'nobody'` | 66 | regression: a caller that shows the text gets nonsense |
| the fee is rounded to two decimals | 62 | perhaps wanted, but nobody decided it, and stored values change |
| amount 0 is accepted, because `<= 0` became `< 0` | 47 | regression, and a dangerous one |
| `ValueError` instead of `Exception` for a negative amount | 46 | harmless for callers that catch `Exception`, but visible |

The high share comes from the inputs: the generator uses difficult values (0, negative, unknown acquirer) much more often than real customers do. That is its purpose.

The complexity of `authorize` was 7 in the original and 4 after the hasty version, counted by the definition in D5.7. So the *metric* improved while the behaviour got worse. A complexity number says nothing about correctness.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. The highest level that is fast and that survives the refactoring. Here these are the public methods of the class. If you test private helpers, the tests break with every step, and they are supposed to give you safety.
2. Judge each group separately, with the question "would a caller notice?" Never mix a wanted change into a structural commit. Known bugs, such as the accepted negative capture, are kept first and fixed later in a commit of their own.
3. From safe to risky: rename, extract function, introduce a parameter object (for example `Money` instead of amount and currency), and only then replace the conditional with one object per acquirer. A commit is small enough if you could undo it without regret.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Look at one difference at a time, and begin with the shortest scenario.
2. `git bisect` finds the commit that introduced a difference, if you have many small commits: `git bisect start BAD GOOD`, then `git bisect run COMMAND`. The command must exit with 0 for good commits, so let `compare.py` end with `sys.exit(1)` when it finds differences.
3. Does the recording cover all lines? Check it: `uvx coverage run p5-3-refactor/golden.py legacy.original old.json`, then `uvx coverage report -m`. Only `receipt_pdf` has nothing to run.

</details>

**If it doesn't work:** `no such table: payments` → your version connects to another file; it must read the module variable `DB` when the object is created. A real network call → you import `urlopen` directly (`from urllib.request import urlopen`), and the recorder can't replace that; call `urllib.request.urlopen`.

**Done when**

- [ ] Differences found by the golden master on the hasty refactor
- [ ] Complexity before/after table; small-commit history
- [ ] `evidence.py check` passes

**Say it:** "I took a legacy payment service and first refactored it without tests. Then I recorded 300 generated scenarios on the original and compared: N of them behaved differently, for example an amount of zero was suddenly accepted. The second time I recorded first, moved in small commits with zero differences, and changed behaviour only in separate commits. Complexity went from 7 to N."

**Feeds the lab:** your answer to "describe a refactoring", with numbers — and pypay's rule "characterize before you change".

---

## Exam gate

To see your state, run `python harness/evidence.py status .` in `practice-lab/`. It lists every evidence file with ✓ or the number of gaps.

- [ ] D5.2, D5.3 and D5.4 done
- [ ] P5.1 and P5.2 pass `evidence.py check`
- [ ] Then: `exams/EXAM_week5.md`
