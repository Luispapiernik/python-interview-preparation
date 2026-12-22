# The Proofs — Failure Injected, Invariant Asserted, Evidence Kept

> Each proof below is a specification: the failure to inject, the invariant to assert, the mechanism that makes it hold, a test sketch, and the sentence you'll say in an interview. The sketches target the API you'll build, so names will change — the shape won't. **Build the mechanism, then make the proof pass. That's the lab.**

**How each proof is written.** *Background* says what goes wrong without the mechanism. *Steps* tell you what to build, in order. *The test* defines exactly what to check. *Evidence* is what you commit. The collapsed *Hints* go from a small push to nearly the answer: open them one at a time, after you have tried for twenty minutes. *When it goes wrong* lists the usual problems.

**One rule for all proofs: see it fail first.** A test that has never been red proves nothing. For each proof you find a line **Sabotage**, a small change that removes the mechanism. Make the change, run the test, watch it fail, and undo it.

The set-up (project, Compose file, Makefile, ports) and the HTTP contract are in `lab/00_THE_LAB.md` §2 and §6. The commands below assume that you are in the `pypay/` folder and that `make up` was successful. Two variables point to the practice tools and to PostgreSQL:

```bash
export HARNESS="/path/to/this/repo/practice/harness"
export DSN=postgresql://pypay:pypay@127.0.0.1:5440/pypay
```

---

## The core schema

Start here — every proof leans on it. Save the block as `0001_core.sql` in the folder `migrations/`.

```sql
CREATE TABLE payments (
  id                uuid PRIMARY KEY,
  merchant_id       uuid        NOT NULL,
  currency          char(3)     NOT NULL,                -- 'CHF'
  authorized_minor  bigint      NOT NULL CHECK (authorized_minor > 0),
  captured_minor    bigint      NOT NULL DEFAULT 0 CHECK (captured_minor >= 0),
  refunded_minor    bigint      NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  status            text        NOT NULL CHECK (status IN
                      ('authorizing', 'authorized', 'declined', 'unknown',
                       'reversed', 'captured', 'voided', 'refunded')),
  acquirer_stan     char(6),                             -- our number for the request
  acquirer_rrn      char(12),                            -- the acquirer's reference
  version           int         NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (captured_minor <= authorized_minor),           -- the invariant, in the database too
  CHECK (refunded_minor <= captured_minor)
);

-- double-entry ledger: entries group postings; postings of one entry sum to zero
CREATE TABLE journal_entries (id bigserial PRIMARY KEY, payment_id uuid, kind text NOT NULL,
                              reference text UNIQUE,     -- the cause, e.g. 'capture:<capture id>'
                              created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE postings (
  id           bigserial PRIMARY KEY,
  entry_id     bigint  NOT NULL REFERENCES journal_entries(id),
  account      text    NOT NULL,                         -- e.g. 'merchant:<id>:pending'
  amount_minor bigint  NOT NULL CHECK (amount_minor <> 0),  -- debit > 0, credit < 0
  currency     char(3) NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX postings_entry ON postings (entry_id);      -- the trigger below reads by entry

-- the books must balance, enforced at COMMIT by the database itself
CREATE FUNCTION assert_entry_balanced() RETURNS trigger AS $$
DECLARE
  bad record;
BEGIN
  SELECT entry_id, currency, sum(amount_minor) AS total INTO bad
    FROM postings
   WHERE entry_id IN (NEW.entry_id, OLD.entry_id)        -- NEW is empty on DELETE, OLD on INSERT
   GROUP BY entry_id, currency                           -- +100 CHF and -100 EUR is not balanced
  HAVING sum(amount_minor) <> 0
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'journal entry % does not balance', bad.entry_id
      USING DETAIL = format('%s is off by %s', bad.currency, bad.total);
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER postings_balanced AFTER INSERT OR UPDATE OR DELETE ON postings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_entry_balanced();

CREATE TABLE idempotency_keys (
  merchant_id   uuid NOT NULL, key text NOT NULL,
  request_hash  text NOT NULL,
  payment_id    uuid,                                    -- which payment this key created
  response_code int, response_body jsonb,                -- NULL = still in progress
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, key)
);

CREATE TABLE outbox (id bigserial PRIMARY KEY, event_id uuid UNIQUE NOT NULL, aggregate_id uuid NOT NULL,
                     type text NOT NULL, payload jsonb NOT NULL,
                     created_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz);
CREATE INDEX outbox_unpublished ON outbox (id) WHERE published_at IS NULL;

CREATE TABLE inbox (event_id text PRIMARY KEY, source text NOT NULL, received_at timestamptz DEFAULT now());
```

Read it table by table:

- **`payments`** holds the current state. The amounts are integers in Rappen. The two last `CHECK` rules compare columns of one row, so the database can test them at every write.
- **`journal_entries` and `postings`** are the ledger. One entry is one business event; its postings say which accounts change. `reference` is unique: the same capture can't be booked twice, even by a bug. Several rows may have no reference, because `UNIQUE` accepts many `NULL` values.
- **`postings_entry`** looks unimportant. Without it, the trigger scans the whole table for every new posting, and with a million postings each capture would take a long time.
- **`idempotency_keys`** remembers requests, **`outbox`** messages to send, **`inbox`** messages already processed.
- `outbox_unpublished` is a *partial index*: it contains only rows that are not sent yet, so it stays small when the table grows.

> 🎯 **Say this about the constraint trigger:** "The domain enforces that every journal entry balances, and so does the database: a deferred constraint trigger checks the sum at commit. Two layers on purpose — the domain check gives a good error message, the database check makes it impossible for any normal code path, including a future one I didn't write, to commit unbalanced books."

A `CHECK` can't do this job, because it sees one row and the rule needs all postings of the entry. A normal trigger would run after the first `INSERT`, when the second posting is still missing. A trigger that is `DEFERRABLE INITIALLY DEFERRED` waits until `COMMIT`. So `commit()` itself can raise an error, and your code must expect that. The details are in `week1_databases/05_schema_triggers_sp.md` §3.8, and drill D1.6 lets you try it.

"Normal code path" is a careful phrase. The owner of the table can disable the trigger, and `TRUNCATE` doesn't fire it. That is why the application should not connect as the owner of the ledger tables.

### The states and the postings

This table is the whole state machine. Everything that is not in it is refused.

| From | Operation or event | To | Condition |
|---|---|---|---|
| – | authorize | `authorizing` | amount > 0 |
| `authorizing` | approved | `authorized` | |
| `authorizing` | declined | `declined` | |
| `authorizing` | timeout | `unknown` | |
| `unknown` | reversal acknowledged | `reversed` | |
| `unknown` | approved, too late | `unknown` | keep reversing |
| `authorized` | capture | `authorized`, or `captured` when nothing is left | captured + amount ≤ authorized |
| `authorized` | void | `voided` | captured = 0 |
| `authorized`, `captured` | refund | same; from `captured` to `refunded` when everything is returned | refunded + amount ≤ captured |

**A void must also release the hold.** The status changes in our database at once, but the acquirer still blocks Alice's money. So from P5 on, `void` also writes a row into the table `reversals`, in the same transaction, and the reversal worker sends it. The payment stays `voided`; only an `unknown` payment moves to `reversed`.

Two simplifications for version 1. A payment that is captured in part can't be voided for the rest; you'd need a "release remainder" operation. And a merchant can't void an `unknown` payment, because the system is already reversing it. Write both in the list of known limitations.

Only operations that move money create an entry:

| Operation | Posting 1 | Posting 2 | `reference` |
|---|---|---|---|
| authorize, decline, void, reverse | none | none | |
| capture 10.00 | `acquirer:receivable` +1000 | `merchant:<id>:pending` −1000 | `capture:<capture id>` |
| refund 4.00 | `merchant:<id>:pending` +400 | `acquirer:receivable` −400 | `refund:<refund id>` |

A capture means that the acquirer owes us 10.00 (an asset, positive) and that we owe the merchant 10.00 (a liability, negative). An authorization is only a hold, so nothing is booked. Fees are left out here; `domain/01_card_payments.md` §8.2 shows the same entries with fees.

This gives you a second invariant that is stronger than "sums to zero": **`captured_minor` on the payment equals the positive postings of its capture entries.** The sum-to-zero rule can't notice an entry that is *missing*. The comparison can. `invariants.py` checks both:

```bash
python "$HARNESS/invariants.py" "$HARNESS/invariants/ledger.sql" --once --dsn "$DSN"; echo "exit code $?"
```

Exit code 0 means that no rule is violated.

### The domain interface

The same rules in Python, without a database. These are the names that the proofs use. The bodies are your work.

```python
from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID


class DomainError(Exception):
    """A business rule refused the operation. Nothing has changed."""


class PaymentStatus(StrEnum):
    AUTHORIZING = "authorizing"
    AUTHORIZED = "authorized"
    DECLINED = "declined"
    UNKNOWN = "unknown"
    REVERSED = "reversed"
    CAPTURED = "captured"
    VOIDED = "voided"
    REFUNDED = "refunded"


@dataclass(frozen=True, slots=True)
class Posting:
    account: str
    amount_minor: int
    currency: str


@dataclass(frozen=True, slots=True)
class JournalEntry:
    kind: str
    reference: str
    postings: tuple[Posting, ...]       # __post_init__ refuses entries that don't balance


class Ledger:
    entries: list[JournalEntry]

    def post(self, entry: JournalEntry) -> None: ...
    def balance(self, account: str, currency: str) -> int: ...


class Payment:
    id: UUID
    status: PaymentStatus
    authorized_minor: int
    captured_minor: int
    refunded_minor: int

    @classmethod
    def start(cls, merchant_id: UUID, amount_minor: int, currency: str) -> "Payment": ...
    def approve(self, rrn: str) -> None: ...
    def decline(self) -> None: ...
    def mark_unknown(self) -> None: ...
    def confirm_reversal(self) -> None: ...
    def capture(self, amount_minor: int, capture_id: UUID) -> JournalEntry: ...
    def void(self) -> None: ...
    def refund(self, amount_minor: int, refund_id: UUID) -> JournalEntry: ...
```

`capture` returns the entry instead of writing it, so the payment doesn't need to know the ledger. The application service stores both in one transaction. If you prefer `Money` instead of `amount_minor`, use it everywhere in the domain and convert at the border.

### The test tools

Copy these two files. They are tools, not part of the solution. `tests/proofs/tools.py`:

```python
"""Clients for the running containers, and two helpers for concurrency and waiting."""
import os
import subprocess
import threading
import time
import uuid
from collections.abc import Callable

import httpx
import pytest

DSN = os.environ.get("DSN", "postgresql://pypay:pypay@127.0.0.1:5440/pypay")
FULL = os.environ.get("PROFILE") == "full"
full_only = pytest.mark.skipif(not FULL, reason="long proof: run make prove-full")
MERCHANT = "11111111-1111-4111-8111-111111111111"


def burst[T](n: int, call: Callable[[int], T]) -> list[T]:
    """Run call(0) … call(n-1) in n threads that all start at the same moment."""
    barrier = threading.Barrier(n)
    results: list[T | None] = [None] * n
    errors: list[BaseException] = []

    def one(i: int) -> None:
        barrier.wait()
        try:
            results[i] = call(i)
        except BaseException as error:
            errors.append(error)

    threads = [threading.Thread(target=one, args=(i,)) for i in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    if errors:
        raise errors[0]
    return results  # type: ignore[return-value]


def eventually(check: Callable[[], bool], timeout_s: float = 30, every_s: float = 0.2) -> None:
    """Wait until check() is true, or fail after timeout_s."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if check():
            return
        time.sleep(every_s)
    raise AssertionError(f"condition not reached within {timeout_s} s")


def compose(*args: str) -> None:
    subprocess.run(["docker", "compose", *args], check=True, capture_output=True)


class Api:
    def __init__(self, base: str = "http://127.0.0.1:8000") -> None:
        self.http = httpx.Client(base_url=base, timeout=30, headers={"X-Merchant-Id": MERCHANT},
                                 limits=httpx.Limits(max_connections=None))

    def post(self, path: str, body: dict[str, str], key: str | None = None) -> httpx.Response:
        headers = {"Idempotency-Key": key or str(uuid.uuid4())}
        return self.http.post(path, json=body, headers=headers)

    def authorize(self, amount: str, key: str | None = None) -> httpx.Response:
        return self.post("/payments", {"amount": amount, "currency": "CHF"}, key)

    def capture(self, payment_id: str, amount: str, key: str | None = None) -> httpx.Response:
        return self.post(f"/payments/{payment_id}/capture", {"amount": amount}, key)

    def status(self, payment_id: str) -> str:
        return self.http.get(f"/payments/{payment_id}").json()["status"]


class Toxiproxy:
    def __init__(self, base: str = "http://127.0.0.1:8474") -> None:
        self.http = httpx.Client(base_url=base)

    def add(self, kind: str, stream: str = "downstream", **attributes: int) -> None:
        body = {"type": kind, "stream": stream, "attributes": attributes}
        self.http.post("/proxies/acquirer/toxics", json=body).raise_for_status()

    def reset(self) -> None:
        self.http.post("/reset").raise_for_status()


class Acquirer:
    def __init__(self, base: str = "http://127.0.0.1:8099") -> None:
        self.http = httpx.Client(base_url=base)

    def mode(self, mode: str) -> None:
        self.http.post("/admin/mode", json={"mode": mode}).raise_for_status()

    def hold_references(self) -> set[str]:
        return {hold["reference"] for hold in self.http.get("/admin/holds").json()}

    def reset(self) -> None:
        self.http.post("/admin/reset").raise_for_status()
```

`tests/proofs/conftest.py`. pytest loads this file by itself; a test receives a **fixture** by naming it as a parameter:

```python
from collections.abc import Iterator

import psycopg
import pytest
from psycopg.rows import DictRow, dict_row
from tools import DSN, Acquirer, Api, Toxiproxy


@pytest.fixture
def db() -> Iterator[psycopg.Connection[DictRow]]:
    """An autocommit connection to empty tables."""
    with psycopg.connect(DSN, autocommit=True, row_factory=dict_row) as conn:
        conn.execute("TRUNCATE payments, journal_entries, postings, idempotency_keys, outbox, inbox "
                     "RESTART IDENTITY CASCADE")
        yield conn


@pytest.fixture
def api() -> Api:
    return Api()


@pytest.fixture
def toxiproxy() -> Iterator[Toxiproxy]:
    proxy = Toxiproxy()
    proxy.reset()
    yield proxy
    proxy.reset()                     # also after a failed test


@pytest.fixture
def acquirer() -> Acquirer:
    admin = Acquirer()
    admin.reset()
    return admin
```

What the parts are for:

- **`burst`** uses a `Barrier`, a gate that opens when all `n` threads have arrived. Without it, the first request would be finished before the last thread starts. In a run on a small Linux machine, 200 threads passed the gate within 3 ms.
- `httpx.Limits(max_connections=None)` is important. The default allows 100 connections at a time, so half of the 200 requests would wait inside the *client* and you'd test less concurrency than you think.
- **`eventually`** replaces `time.sleep(10)`. It returns as soon as the condition is true and fails with a clear message.
- `autocommit=True` gives every query a new view of the data. With an open transaction you would see old rows in stricter isolation levels and keep locks.
- `TRUNCATE … CASCADE` also empties tables that refer to these, such as `reversals` later.
- Don't add an `__init__.py` to `tests/proofs/`. Without it, pytest puts the folder on the import path, and `from tools import …` works.

---

## P1 — Concurrency: captures never exceed the authorization

**Failure injected:** 200 concurrent requests, each capturing CHF 1.00 against one CHF 100.00 authorization.
**Invariant:** final `captured_minor ≤ authorized_minor`; exactly 100 captures succeed; the ledger balances and agrees with the payment.

**Background.** The obvious code reads the payment, checks the rule in Python and writes the new total:

```text
request A                              request B
SELECT captured → 9900
                                       SELECT captured → 9900
9900 + 100 ≤ 10000, ok
                                       9900 + 100 ≤ 10000, ok
UPDATE SET captured = 10000, COMMIT
                                       UPDATE SET captured = 10000, COMMIT
two captures booked, one counted
```

This is a **lost update**: B overwrites A's result with a value calculated from old data. The `CHECK` constraint doesn't help, because 10000 is a legal value. The merchant has shipped 101 francs of goods, or the customer pays 101 for an authorization of 100. The anomaly is explained in `week1_databases/01_acid_and_isolation.md` §3.4.

**Three mechanisms — implement all three behind a flag and measure (ADR 003):**

```sql
-- (a) pessimistic: lock the row, decide in Python, write
SELECT authorized_minor, captured_minor, status FROM payments WHERE id = $1 FOR UPDATE;
UPDATE payments SET captured_minor = captured_minor + $2, version = version + 1 WHERE id = $1;

-- (b) optimistic: read, decide, write only if nobody changed it; retry on 0 rows
UPDATE payments SET captured_minor = $new, version = version + 1 WHERE id = $1 AND version = $read_version;

-- (c) guarded atomic update: the condition IS the check — one statement, no read
UPDATE payments SET captured_minor = captured_minor + $2
 WHERE id = $1 AND status = 'authorized' AND captured_minor + $2 <= authorized_minor
RETURNING captured_minor;                       -- no row returned → reject
```

(`$1` is a placeholder in PostgreSQL's own notation; in psycopg you write `%s`.) Why each one is safe:

- **(a)** `FOR UPDATE` locks the row until the transaction ends. B waits at its `SELECT` and then reads A's new total.
- **(b)** Both read version 7. A writes version 8. B's `UPDATE … WHERE version = 7` finds no such row, so B must read again and decide again.
- **(c)** B's `UPDATE` waits for A's row lock. After A's commit, PostgreSQL evaluates the `WHERE` condition again **on the new row version**. This re-check is what Read Committed does for an `UPDATE`, and it is why the condition can't be outdated.

**Steps**

1. Write the capture use case in one transaction: change the payment, insert the entry with `reference = 'capture:<capture id>'`, insert two postings, insert the outbox row (from week 4). Commit.
2. When nothing is left, the status must become `captured`. In variant (c), do it in the same `UPDATE` with a `CASE` expression.
3. When the `UPDATE` returns no row, read the payment once more, only to find the reason: not found → `404`, otherwise `409` with a `detail` such as "capture of 1.00 exceeds the remaining 0.00".
4. Select the strategy with the environment variable `CAPTURE_STRATEGY`. Add a fourth value `naive`, the wrong version above. You need it for the sabotage.

**The test**

```python
# tests/proofs/p01_concurrency.py
from collections import Counter

import psycopg
from psycopg.rows import DictRow
from tools import Api, burst


def test_concurrent_captures_never_exceed_authorization(api: Api, db: psycopg.Connection[DictRow]) -> None:
    payment_id = api.authorize("100.00").json()["id"]

    answers = burst(200, lambda i: api.capture(payment_id, "1.00"))

    assert Counter(a.status_code for a in answers) == {201: 100, 409: 100}
    row = db.execute("SELECT * FROM payments WHERE id = %s", (payment_id,)).fetchone()
    assert row is not None
    assert row["captured_minor"] == row["authorized_minor"] == 10_000
    assert row["status"] == "captured"
    booked = db.execute("SELECT sum(amount_minor) AS total FROM postings "
                        "WHERE account = 'acquirer:receivable'").fetchone()
    assert booked is not None and booked["total"] == 10_000        # the ledger agrees with the payment
```

**Sabotage:** `CAPTURE_STRATEGY=naive docker compose up -d --wait api`. The test must fail with far more than 100 successes. If the naive version passes, your requests don't overlap: check that the endpoint is not `async def` with blocking calls inside (they would run one after another), and that the pool has more than one connection.

**Measure for ADR-003.** One hot payment with a large authorization, so that nothing is refused:

```bash
M='X-Merchant-Id: 11111111-1111-4111-8111-111111111111'
ID=$(curl -s -X POST localhost:8000/payments -H "$M" -H "Idempotency-Key: $(uuidgen)" \
     -H 'Content-Type: application/json' -d '{"amount": "1000000.00", "currency": "CHF"}' \
     | python3 -c 'import json, sys; print(json.load(sys.stdin)["id"])')
for C in 10 50 200; do
  python "$HARNESS/hammer.py" "http://127.0.0.1:8000/payments/$ID/capture" -X POST -H "$M" \
    --idem unique -d '{"amount": "0.01"}' -c $C -n 3000
done
```

`-c` is the number of concurrent clients and `-n` the number of requests. Restart the API with the next strategy (`CAPTURE_STRATEGY=pessimistic docker compose up -d --wait api`) and repeat. Count the retries of (b) yourself, with a counter that you log at the end.

**Evidence:** a table in ADR 003 — throughput, p99 latency and conflict/retry rate for (a), (b), (c) at 10, 50 and 200 concurrent clients.

| Strategy | Clients | req/s | p99 | retries per success |
|---|---|---|---|---|
| guarded | 10 / 50 / 200 | | | 0 |
| pessimistic | 10 / 50 / 200 | | | 0 |
| optimistic | 10 / 50 / 200 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

**The ceiling is the row, not the CPU.** Only one transaction at a time can hold the lock on this payment. If a transaction holds it for 4 ms, at most 1000 / 4 = 250 captures per second are possible, with 10 clients or with 200. More clients only make the queue, and therefore p99, longer.

**The guarded update holds the lock for the shortest time**, because it saves one round trip between Python and PostgreSQL. But the lock lasts until `COMMIT`, not until the end of the statement. The inserts and the commit after it count too. So expect a visible difference to (a), not a factor of ten. You can shorten the time further if you insert the entry and postings first and run the `UPDATE` last; if it returns no row, you roll back.

**The optimistic version loses most races.** Of all requests that read version 7, only one can write. The others did their work for nothing. With one hot row the number of retries grows with the number of clients. If you limit the retries, some requests give up although money is left, and "exactly 100 succeed" no longer holds.

On 3,000 *different* payments the three strategies are nearly equal, because nobody waits for anybody. Measure that as well: it shows that the ranking depends on contention. Between 50 and 200 clients little changes inside the database, because FastAPI runs 40 `def` endpoints at a time and your pool has 20 connections. The others wait in front.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In psycopg 3, `with pool.connection() as conn, conn.transaction():` begins a transaction, commits at the end and rolls back on an exception.
2. `conn.execute(sql, params).fetchone()` returns `None` when `RETURNING` produced no row. That is your "refused".
3. `SET captured_minor = captured_minor + %s, status = CASE WHEN captured_minor + %s = authorized_minor THEN 'captured' ELSE status END`. On the right side of `SET`, column names mean the *old* values.
4. For (b), put the *whole* attempt (read, decide, write) in a loop, each attempt in a new transaction. A short random pause between attempts reduces the collisions.

</details>

**When it goes wrong.** *101 or more successes only sometimes:* the check happens in Python before the lock. *Deadlock detected:* two transactions lock the same rows in a different order; always lock the payment first. *The payment says 100.00 and the ledger 97.00:* the entry is written in another transaction than the update. *`500` with `CheckViolation`:* the database refused what your code accepted. The protection worked, but the domain check is missing.

> 🎯 Say this with **your** numbers, after you have them: "Under high contention on one row, the guarded atomic UPDATE won: one statement, one round trip less while the lock is held, and nothing to retry. Optimistic locking degraded badly at 200 concurrent clients — most attempts lost the race and retried. Pessimistic locking was correct and predictable but held the lock across an extra round trip. The general rule I took away: if the invariant can be written as a WHERE clause, let the database check it atomically."

---

## P2 — Idempotency, including the concurrent duplicate

**Failure injected:** the same `Idempotency-Key` and body sent 50 times *concurrently*; then the same key with a different body.
**Invariant:** one effect and one set of postings; every client that gets a final answer gets the *same* answer; the different body returns `422`.

**Background.** A client that receives no answer sends the request again. The key tells us that it is the same request. The easy case is a repetition five seconds later. The hard case is two copies at the same moment: both look for the key, both find nothing, both do the work. So the *database* must decide who is first, with the primary key `(merchant_id, key)`.

**There are two kinds of operations, and they need different designs.**

**Kind 1: the effect is only in our database** (capture, void, refund). Insert the idempotency row **in the same transaction as the effect**:

```text
BEGIN
  INSERT INTO idempotency_keys (merchant_id, key, request_hash) … ON CONFLICT DO NOTHING RETURNING 1
  a row came back?   I am the owner:
                         do the work (payment, entry, postings, outbox)
                         UPDATE idempotency_keys SET response_code = …, response_body = …
  no row came back?  somebody else has finished this request:
                         SELECT request_hash, response_code, response_body
                         other hash → 422, same hash → return the stored response
COMMIT
```

> 💡 **The subtle part — and the reason this works:** when two transactions insert the same primary key concurrently, PostgreSQL makes the second one **wait** for the first to commit or roll back. If the first commits, the second's `ON CONFLICT DO NOTHING` returns nothing and it reads the stored response. If the first rolls back, the second proceeds as the owner. The database serialises duplicates for you.
>
> This relies on **Read Committed**, where the follow-up `SELECT` takes a fresh snapshot and sees the row the first transaction committed. Under Repeatable Read the second transaction would instead fail with a serialization error (SQLSTATE 40001) — still safe, but you'd need a retry. Note which level you chose in ADR 004.

**Kind 2: the effect calls an external system** (authorize calls the acquirer). You must not hold a transaction open across a network call. It would keep a connection and locks for as long as the partner needs, and a rollback can't undo the call anyway. So authorize uses two transactions:

```text
transaction 1    claim the key (response still NULL), INSERT payment 'authorizing' with its STAN
                 COMMIT
(no transaction) call the acquirer
transaction 2    UPDATE payments … WHERE id = … AND status = 'authorizing'
                 store the response in idempotency_keys
                 COMMIT
```

A duplicate arriving in between finds the row without a response and gets `409 Conflict` with the header `Retry-After: 1`, "come back in one second". Write that trade-off in ADR 004. What happens if the process dies between the two transactions is part of P5.

**Steps**

1. Calculate `request_hash`: SHA-256 over method, path and the raw body bytes. Raw bytes are simple and strict: the same JSON with other spaces counts as different.
2. Implement kind 1 as one function that takes the work as a parameter, so capture, void and refund share it.
3. Store the refusals too. A `409` for "exceeds the remaining amount" is a final answer to this key. But an unexpected error (`500`) must roll back everything, key included, so that the client may try again.
4. Implement kind 2 for `POST /payments`.
5. Return stored answers with an extra header `Idempotency-Replayed: true`. It helps when you debug.

**The test**

```python
# tests/proofs/p02_idempotency.py
import uuid

import psycopg
from psycopg.rows import DictRow
from tools import Api, burst, eventually


def count(db: psycopg.Connection[DictRow], table: str) -> int:
    row = db.execute(f"SELECT count(*) AS n FROM {table}").fetchone()   # table names come only from this file
    assert row is not None
    return row["n"]


def test_local_effect_fifty_identical_answers(api: Api, db: psycopg.Connection[DictRow]) -> None:
    payment_id = api.authorize("100.00").json()["id"]
    key = str(uuid.uuid4())
    answers = burst(50, lambda i: api.capture(payment_id, "10.00", key))
    assert {a.status_code for a in answers} == {201}
    assert len({a.json()["id"] for a in answers}) == 1             # one capture id in all 50 answers
    assert count(db, "journal_entries") == 1


def test_external_effect_one_authorization(api: Api, db: psycopg.Connection[DictRow]) -> None:
    key = str(uuid.uuid4())
    answers = burst(50, lambda i: api.authorize("42.50", key))
    assert {a.status_code for a in answers} <= {201, 409}
    assert all("retry-after" in a.headers for a in answers if a.status_code == 409)

    eventually(lambda: api.authorize("42.50", key).status_code == 201)
    late = burst(50, lambda i: api.authorize("42.50", key))
    assert len({a.text for a in late}) == 1                        # now everybody gets the same answer
    assert count(db, "payments") == 1

    assert api.authorize("99.00", key).status_code == 422
```

From week 3 on, also assert that the acquirer has exactly one hold.

**Sabotage:** replace the `INSERT … ON CONFLICT` with a `SELECT` followed by an `INSERT`. Some of the 50 requests then fail with `500` (duplicate key), or, if you insert the key only at the end, several payments exist.

**Evidence:** the two green tests, and in ADR-004 the price of idempotency in milliseconds, measured with `hammer.py --idem unique` on an endpoint with and without the table (project P1.2 describes the measurement).

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. FastAPI gives you the raw body with `await request.body()`, but only in an `async def` function. Put it in a small `async def` dependency that returns the hash. The endpoint itself stays `def`.
2. `response_body` is `jsonb`. PostgreSQL doesn't keep the order of keys or spaces of `jsonb`, so a replayed answer may be ordered differently from the first one. If you want identical bytes, store the body as `text`.
3. psycopg passes a Python dictionary to a `jsonb` column with `psycopg.types.json.Jsonb(value)`.
4. For step 3, let the work function return a response object for business refusals and raise only for unexpected errors.
5. If a capture is refused, its changes must not be committed, but the key row must. Decide this *before* you change anything, or use a savepoint: `with conn.transaction():` inside an open transaction creates one (`week1_databases/01_acid_and_isolation.md` §5.7).

</details>

**When it goes wrong.** *The second request waits forever:* the first transaction is still open; look for an acquirer call inside it. *The late answers differ:* you build the response again instead of returning the stored one, and a field such as a timestamp changed. *`409` never ends:* the owner crashed; the sweeper of P5 is missing. *Merchant B gets the answer of merchant A:* the key alone is the primary key. It must include the merchant.

> 🎯 "The key row is claimed by a unique constraint, not by a lookup. For work inside my database, the key and the effect share a transaction, so concurrent copies wait and then read the stored answer. For the authorization I can't do that, because it calls the acquirer. There I commit the claim first, call, and commit the outcome; a copy that arrives in between gets a 409 with Retry-After."

---

## P3 — Duplicate and out-of-order provider events

**Failure injected:** the mock acquirer sends every callback 10 times, and sometimes sends `captured` before `authorized`.
**Invariant:** each event applied once; final state correct; illegal transitions never applied.

**Background.** Some acquirers answer later, with a **callback**: they call *our* endpoint when the result is known. They must repeat a callback when our `200` gets lost, so duplicates are normal. They send from several servers, so the order is not guaranteed either. If you apply everything blindly, one capture is booked ten times. If you refuse everything that is out of order, you lose events that were only early.

**The scenario.** The mock runs in mode `async`: it answers `202` to the authorization, so the payment stays `authorizing`, and it captures the sale itself, as many shop terminals do. It then sends two events per payment:

```json
{"event_id": "evt-000017", "type": "captured", "reference": "<payment id>", "amount_minor": 4250}
```

The `authorized` event has the same fields plus `rrn`. For the journal entry of a `captured` event, use `capture:<event_id>` as the reference, because there is no capture id of ours.

50 payments × 2 events × 10 copies = 1,000 callbacks, 100 of them unique.

**Mechanism:** an **inbox** table (`event_id` primary key) written in the same transaction as the effect; the state machine rejects illegal transitions; out-of-order events are **parked** and retried, or the handler fetches the authoritative state from the acquirer.

```text
BEGIN
  INSERT INTO inbox … ON CONFLICT DO NOTHING RETURNING 1
  no row → duplicate: COMMIT, answer 200
  SELECT the payment … FOR UPDATE
  is the transition legal?
      yes → change the payment, entry and postings, outbox row; delete a parked copy; COMMIT, answer 200
      no  → ROLLBACK                       (the inbox row disappears: the event is not "done")
            new transaction: INSERT INTO parked_events … ON CONFLICT DO NOTHING; COMMIT, answer 202
```

**Why the rollback alone is not enough.** After it, nothing in our database knows the event. If we answered `200`, the acquirer would never send it again, and it would be lost. We have two honest options: answer with an error and rely on the sender's retries, or store the event ourselves and promise to handle it. The parked table is the second one. It doesn't depend on how patient the sender is.

```sql
CREATE TABLE parked_events (
  event_id        text PRIMARY KEY,
  payment_id      uuid        NOT NULL REFERENCES payments(id),
  body            jsonb       NOT NULL,
  attempt         int         NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  dead            boolean     NOT NULL DEFAULT false      -- gave up: a human must look
);
```

**Steps**

1. Add the table as a second migration. Verify the signature of the callback before anything else. The mock signs with the function `sign` of P6 and the secret `ACQUIRER_WEBHOOK_SECRET`, and sends the result in the header `X-Signature`.
2. Write `handle_event(event)` as shown. Keep it free of HTTP, because the worker calls it too.
3. Write the park worker: every 200 ms, take due rows, call `handle_event`, and after a failure set `attempt + 1` and a later `next_attempt_at`. After 10 attempts set `dead = true` and write an error log. A `refunded` event for a declined payment, for example, will never become legal.
4. In the mock: collect all callbacks until no new authorization has arrived for one second, multiply by 10, shuffle, and send with 20 threads to `http://api:8000/acquirer/events`. Don't wait much longer: the sweeper of P5 treats a payment that is `authorizing` for ten seconds as unknown.

**The test**, `tests/proofs/p03_duplicate_events.py`. Write it yourself from this description:

1. Set the acquirer to `async`. Authorize 50 payments of different amounts; each answer is `202`.
2. Wait with `eventually` until all payments are `captured` (30 s at most).
3. Check: 50 rows in `journal_entries`, 100 in `inbox`, none in `parked_events`.
4. Check for each payment: `captured_minor = authorized_minor`.
5. Send one of the old `authorized` events again. The answer is `200`, and the status is still `captured`.

**Sabotage:** (a) remove the inbox insert. A second `captured` is now refused by the state machine, parked, and ends as `dead`: the money is safe, but up to 100 good events raise a false alarm. (b) Commit the inbox row although the transition was illegal. Then some payments stay `authorized` for ever, because the early `captured` counts as done.

**Evidence:** the counts of applied, duplicate and parked events from your log. A simulation of this logic with SQLite and shuffled events gave 100 applied, 849 duplicates and 51 parked. Applied is always 100; the other two numbers depend on the order.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In psycopg, raise your own exception inside `with conn.transaction():` to roll back, and catch it *outside* the block. Then open the next transaction.
2. Ten copies can arrive at the same moment. They all insert the same inbox key, so nine wait. If the first rolls back, the next one becomes the owner, fails in the same way and parks. `ON CONFLICT DO NOTHING` in the parked table makes this harmless.
3. The parked copy must be deleted in the *same* transaction as the successful effect. The inbox protects you if you forget, but the table never becomes empty.
4. To process a parked event sooner, wake it up when the payment changes: `UPDATE parked_events SET next_attempt_at = now() WHERE payment_id = …`.

</details>

**When it goes wrong.** *Foreign key error when parking:* the callback was faster than your transaction 1. Commit the payment before you call the acquirer, as P2 requires. *Parked events are never processed:* the worker selects `next_attempt_at > now()` instead of `<=`. *The inbox has 100 rows but only 48 entries exist:* the inbox row and the effect are in different transactions.

> 🎯 "Inbox for deduplication, state machine for ordering. If an event arrives that the state machine can't accept yet, I roll back, so the inbox row disappears, and I park the event in its own table and retry it, rather than applying it out of order. For events that can never become valid, a retry limit marks them as dead and alerts."

---

## P4 — Transactional outbox and crash recovery

**Failure injected:** under steady load, kill the API and the relay with SIGKILL at random moments and start them again. Full run: ten minutes and 20 kills. Short run: one minute and 4 kills.
**Invariant:** every committed state change produces its event at least once; deduplicated, the set of delivered events equals the set of committed outbox rows; nothing is delivered for rolled-back work.

**Background.** After a capture, two things must happen: the database changes, and the merchant is told. They are two systems, so no single transaction covers both. If you commit first and publish second, a crash in between loses the event. If you publish first, you may announce a capture that is then rolled back. This is the **dual-write problem** (`week4_architecture/02_pubsub_messaging.md` §3.2). The outbox solves it: write the event as a row in the *same* transaction, and let a separate process publish it later, as often as necessary.

**Mechanism:** state change, postings and outbox row in **one transaction**; the relay publishes and only then marks rows published:

```sql
-- relay loop (one transaction per batch)
SELECT id, event_id, type, payload FROM outbox
 WHERE published_at IS NULL ORDER BY id LIMIT 100
 FOR UPDATE SKIP LOCKED;
-- publish each to RabbitMQ with publisher confirms, then:
UPDATE outbox SET published_at = now() WHERE id = ANY($1);
```

`FOR UPDATE SKIP LOCKED` locks the rows of this batch, and a second relay passes over them instead of waiting. A **publisher confirm** is RabbitMQ's answer "I have stored it". Without it, you'd mark events as published that only reached a network buffer.

**Crash points and what happens:**

| Crash between… | Result | Why it's fine |
|---|---|---|
| API commit and response | Client retries with the same idempotency key → stored response | P2 |
| Relay publish and `UPDATE published_at` | Events republished → duplicates | Consumers dedupe on `event_id` (P3's inbox) |
| Relay select and publish | Rows still unpublished → next loop picks them up | Lock released on crash |
| API's transaction 1 and transaction 2 of an authorization | Payment stays `authorizing` | The sweeper resolves it (P5) |

> ⚠️ **Ordering caveat for the ADR:** several relays with `SKIP LOCKED` can publish events of the *same payment* out of order. Either run one relay, partition the relay by `aggregate_id`, or make consumers order-tolerant (P3). Pick one and say why.

**Steps**

1. Fix the event types: `payment.authorized`, `payment.declined`, `payment.captured`, `payment.voided`, `payment.refunded`, `payment.reversed`. The payload carries `event_id`, `payment_id`, the amounts and the time.
2. Write the relay. Declare the exchange and queues of `lab/00_THE_LAB.md` §7.4 at the start. Publish with `message_id = event_id`, persistent, `mandatory=True`.
3. Write the **audit consumer**, a small process for this proof. Its queue `audit` is bound with `#` (everything). For each message it inserts one row, *without* removing duplicates, and acknowledges after the commit. Add it to the Compose file as the service `audit`, in the same form as `relay`:

```sql
CREATE TABLE received_events (id bigserial PRIMARY KEY, event_id uuid NOT NULL,
                              received_at timestamptz NOT NULL DEFAULT now());
```

4. Save this load script as `authorize_capture.js` in the folder `load/`. It starts a fixed number of sales per second, and it behaves like a good client: after a broken connection, a `5xx` or a `409` with `Retry-After`, it repeats the request **with the same key**.

```javascript
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    steady: {
      executor: 'constant-arrival-rate',          // new sales start on schedule, even if the API is slow
      rate: Number(__ENV.RATE || 25), timeUnit: '1s',
      duration: __ENV.DURATION || '60s',
      preAllocatedVUs: 50, maxVUs: 400,           // VU = virtual user, one running copy of the function
    },
  },
};

function post(path, body, key) {
  const params = {
    timeout: '10s',
    headers: {
      'Content-Type': 'application/json',
      'X-Merchant-Id': '11111111-1111-4111-8111-111111111111',
      'Idempotency-Key': key,
    },
  };
  let r;
  for (let attempt = 0; attempt < 8; attempt++) {
    r = http.post(`http://api:8000${path}`, JSON.stringify(body), params);
    const retry = r.status === 0 || r.status >= 500 || (r.status === 409 && r.headers['Retry-After']);
    if (!retry) return r;
    sleep(Math.random() * Math.min(5, 0.25 * 2 ** attempt));
  }
  return r;
}

export default function () {
  const key = `${__ENV.RUN}-${exec.scenario.iterationInTest}`;
  const sale = post('/payments', { amount: '10.00', currency: 'CHF' }, `${key}-auth`);
  if (!check(sale, { authorized: (r) => r.status === 201 })) return;
  const capture = post(`/payments/${sale.json('id')}/capture`, { amount: '10.00' }, `${key}-cap`);
  check(capture, { captured: (r) => r.status === 201 });
}
```

Try it alone first: `docker compose run --rm -e RUN=$(date +%s) -e DURATION=10s k6 run /load/authorize_capture.js`. k6 prints a summary; the lines under `checks` must show 100 %.

5. Write the test.

**The test**

```python
# tests/proofs/p04_outbox_crash.py
import random
import subprocess
import time

import psycopg
from psycopg.rows import DictRow
from tools import FULL, compose, eventually

SECONDS, RATE, KILLS = (600, 50, 20) if FULL else (60, 25, 4)


def scalar(db: psycopg.Connection[DictRow], sql: str) -> int:
    row = db.execute(sql).fetchone()                       # type: ignore[arg-type]
    assert row is not None
    return row["n"]


def test_no_event_lost_under_crashes(db: psycopg.Connection[DictRow]) -> None:
    db.execute("TRUNCATE received_events")
    load = subprocess.Popen(["docker", "compose", "run", "--rm", "-e", f"RUN={time.time_ns()}",
                             "-e", f"RATE={RATE}", "-e", f"DURATION={SECONDS}s",
                             "k6", "run", "--quiet", "/load/authorize_capture.js"])
    for _ in range(KILLS):
        time.sleep(random.uniform(0.4, 0.8) * SECONDS / KILLS)
        victim = random.choice(["api", "relay"])
        print(time.strftime("%H:%M:%S"), "kill -9", victim)
        compose("kill", "-s", "SIGKILL", victim)
        compose("up", "-d", "--no-deps", victim)
    load.wait(timeout=SECONDS + 120)

    # every event has left the outbox, and the audit consumer has caught up
    eventually(lambda: scalar(db, "SELECT count(*) AS n FROM outbox WHERE published_at IS NULL") == 0, 120)
    eventually(lambda: scalar(db, "SELECT count(*) AS n FROM (SELECT event_id FROM outbox "
                                  "EXCEPT SELECT event_id FROM received_events) lost") == 0, 60)

    phantom = scalar(db, "SELECT count(*) AS n FROM (SELECT event_id FROM received_events "
                         "EXCEPT SELECT event_id FROM outbox) phantom")
    assert phantom == 0                                    # nothing announced that was rolled back

    silent = scalar(db, """
        SELECT count(*) AS n FROM payments p
         WHERE p.status IN ('authorized', 'declined', 'captured', 'reversed')
           AND NOT EXISTS (SELECT 1 FROM outbox o
                            WHERE o.aggregate_id = p.id AND o.type = 'payment.' || p.status)""")
    assert silent == 0                                     # no state change without its event

    total = scalar(db, "SELECT count(*) AS n FROM received_events")
    unique = scalar(db, "SELECT count(DISTINCT event_id) AS n FROM received_events")
    assert unique > 0
    print(f"events {unique}, duplicates {total - unique}")
```

Three details of this test decide whether it proves anything:

- **`docker compose up -d` after each kill is necessary.** A restart policy such as `restart: always` doesn't help here: Docker treats a container that *you* killed as stopped on purpose, and leaves it down.
- **The check `silent`.** Comparing outbox and deliveries can't notice a code path that forgets to write the outbox row at all. This query compares the *state* with the outbox.
- The pauses are chosen so that all kills happen while the load is running: at most 0.8 × 60 = 48 s in the short run.

**Sabotage:** (a) in the relay, mark the rows before you publish. (b) In the API, publish directly to RabbitMQ after the commit and write no outbox row. Run the *full* profile for these; four kills may miss the small window. To hit it for certain, add `time.sleep(0.05)` between the two steps.

**Evidence:** the crash log (kill timestamps), the delivered/duplicate counts, and, when you have Grafana, a panel of outbox lag during the run. The lag is the age of the oldest unpublished row: `SELECT extract(epoch FROM now() - min(created_at)) FROM outbox WHERE published_at IS NULL`.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after the run)</summary>

- **Lost: 0. Phantom: 0. Silent: 0.** Any other number is a bug, not bad luck.
- **Duplicates:** some, if a kill hit the relay between publishing and committing. One such hit sends up to one batch again, at most 100 events. With a low rate the batches are small, and a short run may have none.
- **k6 reports some failed checks.** Sales that were in the middle of an authorization when the API died end as `unknown` and are reversed, so the client gets `202` instead of `201`. That is correct behaviour.
- **Outbox lag** jumps to a few seconds when the relay dies and falls quickly after the restart, because the relay sends 100 rows per batch.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. If the relay publishes events one by one and waits for each confirm, 50 sales per second (100 events) may be close to its limit on a laptop. Measure it alone: stop the relay, produce 5,000 events, start it and take the time.
2. RabbitMQ starts slower than the relay. Wrap the connection in a loop: try, log the error, wait one second, try again.
3. For a clean stop, handle SIGTERM: set a flag, finish the batch, close the connection. SIGKILL can't be handled, and that is the reason for this proof.
4. Unacknowledged messages of the audit consumer come back after its restart. That gives duplicates too, and they are as harmless.

</details>

**When it goes wrong.** *The outbox never becomes empty:* the relay is not running (`docker compose ps`) or fails on the same row every time (`docker compose logs relay`). *Events are published, but `audit` receives nothing:* the queue was declared after the first messages; declare it before the load. *`phantom` is greater than 0:* messages of an earlier run are still in the queue; purge it in the RabbitMQ page. *Many payments stay `authorizing`:* the sweeper of P5 is missing.

> 🎯 "The state change and its event are committed in one transaction, and a relay publishes from that table. I killed the API and the relay twenty times under load: no event lost, some delivered twice, which the consumers' inbox removes. I also check the other direction, that no payment changed its state without an event, because the outbox can't notice an event nobody wrote."

---

## P5 — The unknown outcome

**Failure injected:** Toxiproxy drops the acquirer's response *after* the acquirer has approved (the mock acquirer records the hold).
**Invariant:** the payment ends in `reversed` (or `authorized`, if a later status query confirms it), never stuck; the mock acquirer reports **zero orphaned holds**.

**Background.** We ask for CHF 25.00. The acquirer approves and blocks the money. The answer is lost. Our timeout expires after five seconds, and we know nothing. Treating it as a decline leaves Alice's money blocked for a purchase that didn't happen. Asking again may block it twice. An **orphaned hold** is a hold at the acquirer that no payment of ours claims. The recovery is the **timeout reversal**: tell the acquirer to undo the request with our number (STAN), and repeat until it confirms. `domain/01_card_payments.md` §4, "The reversal is the one to understand deeply", explains the protocol.

**Mechanism:** a timeout moves the payment to `unknown` and stores the *intent to reverse* in the same transaction. The reversal worker sends a reversal that refers to the original STAN, and retries until it is acknowledged. The acquirer treats a reversal of an unknown original as "nothing to undo".

```sql
CREATE SEQUENCE stan_seq MINVALUE 1 MAXVALUE 999999 CYCLE;      -- six digits, then start again

CREATE TABLE reversals (
  payment_id      uuid PRIMARY KEY REFERENCES payments(id),     -- at most one reversal per payment
  original_stan   char(6)     NOT NULL,
  attempt         int         NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  acked_at        timestamptz,                                  -- NULL = the acquirer has not confirmed yet
  last_error      text
);
```

It is the outbox idea again: a row that says "this must be sent", committed together with the decision. The worker reads the table directly, so P5 works before you have RabbitMQ.

```text
API                                 PostgreSQL                 acquirer
 | tx 1: payment 'authorizing', STAN 000123 -->|                   |
 |--------------------------- 0100, STAN 000123 ------------------>| hold 25.00
 |                                             |     X<-- 0110 ----|  answer lost
 | timeout after 5 s                           |                   |
 | tx 2: 'unknown' + row in reversals -------->|                   |
 |<- answer 202 "unknown" to the merchant      |                   |
                      reversal worker <-- due -|                   |
                            |------------- 0420, STAN 000123 ----->| hold released
                            |<------------ 0430 -------------------|
                            | tx: 'reversed', acked_at ----------->|
```

This simple picture has three holes that you must close.

**The first hole: a STAN that exists only in memory.** After a crash you couldn't name the hold that must be released. So the STAN is stored *before* the call, in transaction 1.

**The second hole: the API dies during the call.** Then no code runs that could write `unknown`, and the payment stays `authorizing` for ever. So you need a **sweeper**, a loop that runs every few seconds and does the same as transaction 2 for old rows: payments that are `authorizing` for longer than the timeout plus a margin (5 s + 5 s) become `unknown` with a reversal. It also stores the final `202` response for the idempotency key, so that the client's retries stop getting `409`.

**The third hole: the sweeper is faster than a slow API process.** Both want to write an outcome. Let the database decide: every outcome is written with `… WHERE id = … AND status = 'authorizing'`. Whoever comes second changes 0 rows, reads the current state and returns that. If the API's late answer was "approved", the reversal still runs, and the hold disappears.

**Steps**

1. Migration with the sequence and the table. `lpad(nextval('stan_seq')::text, 6, '0')` gives the STAN.
2. Transaction 1, call, transaction 2 with the guard, as in P2. The adapter returns `APPROVED`, `DECLINED`, `PENDING` (only in the mode `async` of P3) or `UNKNOWN`.
3. The reversal worker: take due rows (`acked_at IS NULL AND next_attempt_at <= now()`), commit the claim, call `/reversals`, then in one transaction set `acked_at`, move the payment from `unknown` to `reversed` and write the outbox row (a `voided` payment keeps its status). On an error: `attempt + 1`, later `next_attempt_at`.
4. The sweeper, in the same process.
5. Let `void` write a row into `reversals` too, as "The states and the postings" says.
6. In the mock acquirer: a reversal for an unknown original is *remembered*. If the original arrives afterwards, it is declined.

**Why step 6?** The request can be delayed in the network and arrive *after* its reversal. If the acquirer has forgotten the reversal, it creates a hold that nobody will ever release.

**The test**

```python
# tests/proofs/p05_unknown_outcome.py
import psycopg
from psycopg.rows import DictRow
from tools import Acquirer, Api, Toxiproxy, compose, eventually


def orphaned_holds(db: psycopg.Connection[DictRow], acquirer: Acquirer) -> set[str]:
    rows = db.execute("SELECT id::text AS id FROM payments WHERE status IN ('authorized', 'captured')")
    return acquirer.hold_references() - {row["id"] for row in rows}


def test_lost_approval_is_reversed(api: Api, db: psycopg.Connection[DictRow],
                                   toxiproxy: Toxiproxy, acquirer: Acquirer) -> None:
    toxiproxy.add("timeout", timeout=0)                    # swallow every answer of the acquirer
    answer = api.authorize("25.00")
    assert answer.status_code == 202 and answer.json()["status"] == "unknown"
    payment_id = answer.json()["id"]
    assert payment_id in acquirer.hold_references()        # it WAS approved: the customer's money is blocked

    toxiproxy.reset()
    eventually(lambda: api.status(payment_id) == "reversed", 30)
    assert orphaned_holds(db, acquirer) == set()
```

The toxic `timeout` with the value 0 on the stream `downstream` (from server to client) lets the request pass and drops the answer, until the toxic is removed. `toxiproxy.add("timeout", stream="upstream", timeout=0)` drops the *request* instead.

Add four more tests:

1. **The request is lost** (`stream="upstream"`). The end is the same, `reversed`, and there was never a hold.
2. **The API dies during the call.** Add the toxic, start the authorization in a thread, wait one second, `compose("kill", "-s", "SIGKILL", "api")`, start it again, remove the toxic. Within 30 s the payment is `reversed`.
3. **The reversal overtakes the request.** Talk to the mock directly on port 8099: first `POST /reversals`, then `POST /authorizations` with the same STAN and reference. The answer has code `05`, and there is no hold.
4. **A void.** Authorize, void, and wait until the hold is gone. The status stays `voided`.

**Sabotage:** treat the timeout as `declined`. The first test then fails at once, and `/admin/holds` still shows the blocked money.

**Evidence:** the time from `unknown` to `reversed`, and this table from a run with 200 authorizations of which some lose the answer (use `toxicity` in the toxic, for example 0.2, to hit 20 % of the *connections*; close the connection after each request for this run, otherwise one hit connection loses many answers).

| Version | authorized | declined | reversed | stuck | orphaned holds |
|---|---|---|---|---|---|
| timeout = declined | | | | | |
| reversal, no sweeper, API killed | | | | | |
| complete | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong></summary>

The complete version ends with 0 stuck and 0 orphaned. A small simulation of this design with 10,000 authorizations (lost requests, lost answers, late requests, crashes, slow processes; 20 % of the reversals lost in each direction) gave these numbers:

| Variant | Orphaned holds | "authorized" without a hold | Stuck |
|---|---|---|---|
| Complete design | 0 | 0 | 0 |
| Acquirer forgets reversals of unknown originals | 1,443 | 0 | 0 |
| No sweeper | 1,404 | 0 | 2,865 |
| No `WHERE status = 'authorizing'` guard | 0 | 1,385 | 0 |

Each protection closes a different hole. The last row is the most expensive for a merchant: we say "authorized", he ships, and the hold has been released.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `httpx.TimeoutException` and `httpx.TransportError` cover timeouts and broken connections. `TimeoutException` is a subclass of `TransportError`.
2. Don't keep a transaction open while you call `/reversals`. Claim the row by moving `next_attempt_at` 30 s into the future and commit. If the worker dies, the row becomes due again by itself.
3. If two workers send the same reversal, nothing bad happens. The acquirer sees that it is already reversed. This is why the reversal may be repeated and the authorization may not.
4. The transaction after the `0430` needs a guard too: `… WHERE status = 'unknown'`.

</details>

**When it goes wrong.** *The answer is `201`:* the API talks to the mock directly and not through the proxy; check `ACQUIRER_URL`. *The answer takes 30 s:* no timeout is set on the httpx client. *`reversed`, but the hold is still there:* the mock compares the STAN as a number, and `000123` became `123`.

**A question for the ADR: reverse, or ask first?** Some acquirers offer a status query. If it says "approved", you can keep the sale and move from `unknown` to `authorized`. That is better when the customer is still waiting, and wrong when they have already left or paid in cash. If the query itself times out, you are back at the reversal. So the reversal is needed in any case, and the query is an optimisation.

> 🎯 This is the proof to show a payments interviewer first. It demonstrates that you understand the hardest state in card payments and that your recovery is idempotent by design.

---

## P6 — Webhook retries and dead-lettering

**Failure injected:** (a) the mock merchant returns `500` five times, then `200`; (b) another merchant always returns `500`.
**Invariant:** (a) delivered, with attempts spaced by the backoff schedule; (b) after N attempts the delivery is dead-lettered, an alert fires, and `POST /admin/webhooks/{id}/replay` delivers once the endpoint recovers.

**Background.** The merchant's server is not under your control. It is down during deployments, slow on Black Friday and sometimes gone. If you try once, merchants miss payments. If you try again at once and for ever, you hammer a server that is trying to recover, and one dead merchant blocks the others.

**Two halves.** Don't call the merchant from the RabbitMQ consumer. A message that waits an hour for its next attempt would have to stay unacknowledged for an hour. Instead:

```text
RabbitMQ --> consumer: INSERT one delivery row per endpoint, commit, ack        (fast, never waits)
             sender:   take due rows, POST to the merchant, store the result    (slow, retries, durable)
```

```sql
CREATE TABLE webhook_endpoints (
  id uuid PRIMARY KEY, merchant_id uuid NOT NULL, url text NOT NULL, secret text NOT NULL
);
CREATE TABLE webhook_deliveries (
  id              bigserial PRIMARY KEY,
  endpoint_id     uuid        NOT NULL REFERENCES webhook_endpoints(id),
  event_id        uuid        NOT NULL,
  body            text        NOT NULL,                  -- the exact text that is signed and sent
  status          text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'dead')),
  attempt         int         NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error      text,
  UNIQUE (endpoint_id, event_id)                         -- this is the inbox of the consumer
);
CREATE INDEX webhook_due ON webhook_deliveries (next_attempt_at) WHERE status = 'pending';

CREATE TABLE webhook_attempts (                          -- history, for support and for this proof
  delivery_id bigint      NOT NULL REFERENCES webhook_deliveries(id),
  attempt     int         NOT NULL,
  started_at  timestamptz NOT NULL,
  result      text        NOT NULL,                      -- '200', '500', 'timeout'
  retry_at    timestamptz,                               -- the scheduled time of the next attempt
  PRIMARY KEY (delivery_id, attempt)
);
```

"DLQ" means two things here. A *delivery* that failed too often is a row with `status = 'dead'`: queryable, and easy to replay. The RabbitMQ queue `webhooks.dead` is for *messages* that the consumer can't even turn into a row, such as broken JSON.

You may use these two functions as they are. Backoff is explained in `week3_infra/06_networks.md` §8, and the signature in `week7_security_design/03_secrets_crypto_cloud.md` §1.3.

```python
import hashlib
import hmac
import random


def next_delay(attempt: int, base: float = 2.0, cap: float = 3600.0) -> float:
    """Exponential backoff with full jitter — spreads retries so recovering merchants aren't stampeded."""
    return random.uniform(0, min(cap, base * 2 ** attempt))


def sign(secret: bytes, body: bytes, ts: int) -> str:
    mac = hmac.new(secret, f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={ts},v1={mac}"            # merchant verifies with hmac.compare_digest and a timestamp window
```

**The schedule in numbers.** `attempt` counts from 0. With the base of 2 seconds, the longest possible waits after the first five failures are 2, 4, 8, 16 and 32 seconds, together 62. **Full jitter** picks a random time between 0 and that limit, so the average is half, 31 seconds. With 12 attempts there are 11 waits, at most 1.1 hours together. A merchant with an outage of a day needs more attempts: with the cap of one hour, about 24 more waits at the cap give one more day at most, half of it on average. Decide the horizon first, then calculate the number.

**Steps**

1. Migration, plus two endpoints for the test merchant: `/hooks/recovers` and `/hooks/broken`.
2. The consumer: insert with `ON CONFLICT DO NOTHING`, commit, ack.
3. The sender: claim due rows, commit, send with a timeout of 5 s and the signature in the header `X-Signature`, store the attempt and either `delivered`, a new `next_attempt_at`, or `dead`. Every `2xx` is a success. A `410 Gone` may end the retries at once. Don't follow redirects: they could lead your server to an internal address (`week7_security_design/01_owasp_web_security.md` §4).
4. Make base, cap and the maximum number of attempts configurable. The proof uses base 0.1 s and 8 attempts, so it ends in seconds.
5. The replay endpoint: `dead` → `pending`, `attempt = 0`, due now. Keep the history.
6. Alert: a counter `webhook_dead_total`; the rule fires on `increase(webhook_dead_total[5m]) > 0`.
7. The mock merchant: per path a plan ("fail the first n attempts **of each event**", "always fail"), and a list of received requests with headers. Counting per event matters, because a sale produces two events, `payment.authorized` and `payment.captured`, and both are delivered to both endpoints. The practice harness has a similar server, `flaky_server.py`, with `GET /received` and `POST /admin`. It counts failures over *all* requests, so if you use it, first let the `authorized` delivery succeed, then arm it with `{"fail_first": 5}` and capture.

**The test**, `tests/proofs/p06_webhooks.py`. Write it from this description:

1. Authorize and capture one payment. Wait until the delivery of its `payment.captured` event to `/hooks/recovers` is `delivered`. The next checks look at this delivery.
2. `webhook_attempts` has 6 rows for it: five with `500`, one with `200`. The merchant received the same `event_id` six times.
3. For each pair of attempts n and n+1: the next one started **not before** `retry_at` of the previous one, and at most 1 second after it. And `retry_at − started_at` is at most `0.1 × 2ⁿ` seconds plus the duration of the request.
4. Verify the signature of the last request with `hmac.compare_digest`. Change one byte of the body, and the check must fail.
5. The delivery of the same event to `/hooks/broken` is `dead` after exactly 8 attempts, and the metric has increased.
6. Tell the merchant to recover, call replay, and wait for `delivered`.
7. While `/hooks/broken` fails, 20 other deliveries to `/hooks/recovers` finish. One bad merchant doesn't stop the others.

Why "not before" and not "about 0.4 s"? With full jitter the wait may be nearly zero. The only promise is that the sender respects the time that it has stored itself.

**Sabotage:** acknowledge the message before the insert, and kill the dispatcher in between: the webhook is lost.

**Evidence:** a timeline of the attempts (`SELECT attempt, started_at, result, retry_at FROM webhook_attempts …`), and the alert.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Claim and lease in one statement: `UPDATE webhook_deliveries SET next_attempt_at = now() + interval '30 seconds' WHERE id IN (SELECT id … WHERE status = 'pending' AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING *`. If the sender dies, the rows become due again after 30 s.
2. The lease must be longer than the HTTP timeout. Otherwise a second sender takes a row that is still being sent.
3. Send several rows in parallel with a thread pool, but limit the requests per endpoint, for example to 2. Otherwise one slow merchant occupies all threads.
4. Sign the bytes that you send: `body.encode()` goes into `sign` *and* into `content=` of httpx. With `json=…`, httpx formats the text again and the signature may not match.

</details>

**When it goes wrong.** *The merchant gets the event twice although it answered `200`:* the sender died before it stored the result, or the lease is too short. That is at-least-once; the merchant must dedupe on `event_id`. *The signature never matches:* you sign other bytes than you send, or the timestamp in the header differs from the signed one. *Retries come too early:* the clocks of the database and the container differ. Use only the database's `now()`.

> 🎯 "Webhooks are at-least-once with exponential backoff and full jitter, signed with HMAC over a timestamp and the body so merchants can reject tampering and replays. Retries are scheduled in the database rather than as broker delays, so every pending retry is queryable — support can see exactly why a merchant isn't receiving events. After the attempt limit a delivery is dead-lettered, which alerts, and replay is a single API call."

---

## P7 — Ledger invariants under random operations

**Failure injected:** thousands of random operation sequences (partial captures, void, refunds, late events), including invalid ones.
**Invariant:** after every step: each journal entry sums to zero; `captured ≤ authorized`; `refunded ≤ captured`; account balances agree with the payment; invalid operations raise and change nothing.

**Background.** Your unit tests contain the sequences that you thought of. The bug is in the one you didn't: capture, refund, capture again, then void. **Property-based testing** turns it around. You state rules, and the tool searches for a sequence that breaks one. The library is Hypothesis (`week4_architecture/03_testing.md` §5 introduces it). For objects with a history it has the **rule-based state machine**: a class whose `@rule` methods are possible steps and whose `@invariant` methods are checked after each step.

```python
# tests/proofs/p07_ledger_machine.py: needs no containers
import os
import uuid
from collections.abc import Callable

from hypothesis import settings
from hypothesis import strategies as st
from hypothesis.stateful import RuleBasedStateMachine, initialize, invariant, rule

from pypay.domain.ledger import JournalEntry, Ledger
from pypay.domain.payment import DomainError, Payment

MERCHANT = uuid.UUID("11111111-1111-4111-8111-111111111111")
amounts = st.integers(min_value=1, max_value=1_000)


class PaymentMachine(RuleBasedStateMachine):
    @initialize(amount=amounts)                       # runs once, before all rules
    def start(self, amount: int) -> None:
        self.ledger = Ledger()
        self.payment = Payment.start(MERCHANT, amount, "CHF")
        self.payment.approve(rrn="634812000123")

    def snapshot(self) -> tuple[object, ...]:
        p = self.payment
        return p.status, p.captured_minor, p.refunded_minor, len(self.ledger.entries)

    def attempt(self, operation: Callable[[], JournalEntry | None]) -> None:
        before = self.snapshot()
        try:
            entry = operation()
        except DomainError:
            assert self.snapshot() == before          # a refused operation must change nothing
            return
        if entry is not None:
            self.ledger.post(entry)

    @rule(amount=amounts)
    def capture(self, amount: int) -> None:
        self.attempt(lambda: self.payment.capture(amount, uuid.uuid4()))

    @rule(amount=amounts)
    def refund(self, amount: int) -> None:
        self.attempt(lambda: self.payment.refund(amount, uuid.uuid4()))

    @rule()
    def void(self) -> None:
        self.attempt(self.payment.void)

    @invariant()
    def books_balance(self) -> None:
        assert all(sum(p.amount_minor for p in e.postings) == 0 for e in self.ledger.entries)

    @invariant()
    def limits_hold(self) -> None:
        p = self.payment
        assert 0 <= p.refunded_minor <= p.captured_minor <= p.authorized_minor

    @invariant()
    def ledger_agrees_with_payment(self) -> None:
        owed = self.payment.captured_minor - self.payment.refunded_minor
        assert self.ledger.balance("acquirer:receivable", "CHF") == owed
        assert self.ledger.balance(f"merchant:{MERCHANT}:pending", "CHF") == -owed


TestPayment = PaymentMachine.TestCase
EXAMPLES = 25_000 if os.environ.get("PROFILE") == "full" else 200
TestPayment.settings = settings(max_examples=EXAMPLES, stateful_step_count=30, deadline=None)
```

How to read it:

- `st.integers(…)` is a *strategy*, a description of possible values. Hypothesis chooses them, and likes small and extreme ones.
- The amounts go only to 1,000 on purpose. With amounts up to a million, nearly every second capture is refused, and the interesting states with several captures are rare.
- `max_examples` is the number of sequences (default 100), `stateful_step_count` the maximum number of steps in one (default 50).
- `TestCase` makes the machine a normal test that pytest collects.
- `Payment.start` must create its own id. A random UUID in the domain is a small impurity; if you prefer, pass the id as an argument.

**Steps**

1. Write the domain so that this runs. Then add rules for the start of a payment: `decline`, `mark_unknown`, late `approve`, `confirm_reversal`. Remove the `approve` from `start`.
2. Check that the machine reaches interesting states: call `hypothesis.event(self.payment.status)` in an invariant, and run `uv run pytest tests/proofs/p07_ledger_machine.py --hypothesis-show-statistics`. If `refunded` never appears, your rules rarely succeed.
3. Do the sabotage and save the output.
4. Add `uv run pytest tests/proofs/p07_ledger_machine.py` as a step in CI. It uses 200 examples there and 25,000 in the full profile. The file is with the proofs and not in `tests/unit/`, so that the unit tests stay under one second.

**Sabotage:** in `capture`, compare only the new amount with the authorization, and forget what is already captured: `if amount_minor > self.authorized_minor`. Hypothesis finds it and **shrinks** it, that is, it looks for the shortest and smallest sequence that still fails. The result has this form (expected output; newer versions also print a line for each invariant they checked):

```text
Falsifying example:
state = PaymentMachine()
state.start(amount=2)
state.capture(amount=1)
state.capture(amount=2)
state.teardown()
```

Three steps with the smallest possible numbers: 1 + 2 > 2. In a plain random search of the same model without shrinking, the bug appeared in about 29 % of the sequences, but with numbers like 586, 440 and 212, among many irrelevant steps.

**Evidence:** the shrunk example in `docs/evidence/`, with one sentence about the bug.

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Check all conditions first, then change the attributes. If you change `captured_minor` and raise afterwards, the snapshot test catches you.
2. Hypothesis keeps failing examples in the folder `.hypothesis/` and tries them first in the next run. Add it to `.gitignore`.
3. `Flaky` errors mean that the same steps gave different results. Look for a clock or a random value that influences a decision.

</details>

**When it goes wrong.** *`DeadlineExceeded`:* one example was slower than the time limit; the setting `deadline=None` switches the limit off. *Everything passes at once, also with the sabotage:* the `except` is too broad and hides `AssertionError`; catch only `DomainError`.

> 💡 Runs in the pure domain — no database — so it's fast enough to explore thousands of sequences in CI. This is a direct benefit of the hexagonal structure.

> 🎯 "I describe the operations and the invariants, and Hypothesis searches for a sequence that breaks them. When I removed a check on purpose, it found the bug and reduced it to three steps: authorize 2, capture 1, capture 2."

---

## P8 — Query optimisation on realistic volume

**Setup:** seed ~10M postings across ~5,000 merchants and 18 months with `generate_series`.
**Targets (put them in the ADR):** merchant available balance p99 < 50 ms; one month's statement, paginated, p99 < 100 ms.

**Background.** On a laptop with 1,000 rows every query is fast. The plan changes with the volume, so you can only learn on realistic data. Realistic also means **skewed**: real platforms have a few huge customers. With 5 million payments spread evenly over 5,000 merchants, each has 1,000, and an index solves everything. The biggest merchant is the one who will call you.

The practice project P1.3 (`practice/U01_databases.md`) trains the same skill on another schema. Reading a plan is explained in `week1_databases/04_explain_analyze.md` §2.

**The seed.** Save it as `seed.sql` in the folder `load/` and run `make seed`. It creates a separate database `pypay_perf`, because the other proofs empty the tables of `pypay`. Open it with `docker compose exec postgres psql -U pypay pypay_perf`. The seed takes some minutes and needs a few gigabytes of disk.

```sql
-- Test data only. This switches off ALL triggers and foreign key checks in this session (needs a superuser).
SET session_replication_role = replica;
SELECT setseed(0.42);                                    -- the same random numbers in every run

CREATE UNLOGGED TABLE seed AS
SELECT g AS entry_id,
       CASE WHEN random() < 0.10 THEN 1                  -- merchant 1 gets 10 % of everything
            ELSE 2 + floor(random() * 4999)::int END AS merchant,
       100 + floor(random() * 20000)::bigint AS amount,
       timestamptz '2025-06-01 00:00+00' + g * (interval '540 days' / 5000000) AS at
FROM generate_series(1, 5000000) AS g;

INSERT INTO journal_entries (id, kind, reference, created_at)
SELECT entry_id, 'capture', 'capture:seed-' || entry_id, at FROM seed;

INSERT INTO postings (entry_id, account, amount_minor, currency, created_at)
SELECT entry_id, 'acquirer:receivable', amount, 'CHF', at FROM seed
UNION ALL
SELECT entry_id, 'merchant:' || merchant || ':pending', -amount, 'CHF', at FROM seed
ORDER BY 1;

SELECT setval('journal_entries_id_seq', 5000000);
DROP TABLE seed;
RESET session_replication_role;
VACUUM ANALYZE postings;
SELECT count(*) AS postings, sum(amount_minor) AS must_be_zero FROM postings;
```

- With `session_replication_role = replica`, ordinary triggers don't fire. That saves ten million runs of the balance check. The last line checks the total once, and `invariants.py` checks each entry.
- The rows are stored in time order, as in a real ledger. That matters for step 5.
- `VACUUM ANALYZE` collects statistics for the planner and updates the *visibility map*, which step 2 needs.

**Steps, each with an `EXPLAIN (ANALYZE, BUFFERS)` committed to `docs/evidence/`:**

1. **Baseline:** `SELECT sum(amount_minor) FROM postings WHERE account = 'merchant:1:pending'` — expect a sequential scan: PostgreSQL reads the whole table, ten million rows, to find 500,000. Do the same for `merchant:4242:pending` (about 900 rows). Both need nearly the same time, because the *reading* is the same.
2. **Covering index:** `CREATE INDEX CONCURRENTLY postings_account_time ON postings (account, created_at, id) INCLUDE (amount_minor);` Repeat both queries. The plan becomes an `Index Only Scan`: the index has all columns, so the table isn't needed. Look at `Heap Fetches`. It should be 0 after `VACUUM`. Now run `UPDATE postings SET created_at = created_at WHERE account = 'merchant:1:pending' AND id < 200000;`. It changes no value but writes about 10,000 new row versions. Repeat the query and see `Heap Fetches` grow; run `VACUUM postings` and see it fall. (Why: `week1_databases/03_indexes.md` §4.3.)
3. **Balance snapshots.** The small merchant is now fast. Merchant 1 still adds up 500,000 values each time, and next year it will be a million. Store a balance per month, and add only what came later:

```sql
CREATE TABLE account_balances (
  account       text    NOT NULL,
  currency      char(3) NOT NULL,
  as_of         timestamptz NOT NULL,                    -- all postings BEFORE this moment are included
  balance_minor bigint  NOT NULL,
  PRIMARY KEY (account, currency, as_of)
);
```

Balance = latest snapshot + sum of postings with `created_at >= as_of`. Measure again.

4. **Statement:** one month of one merchant, 50 rows per page. Compare `ORDER BY created_at, id LIMIT 50 OFFSET 24950` (page 500) with **keyset pagination**: `WHERE account = … AND (created_at, id) > (last values of the previous page) ORDER BY created_at, id LIMIT 50`. Measure page 1 and page 500 for both.
5. **Partition** `postings` by month (`week1_databases/06_scaling.md` §4.2 and §4.5). Show *partition pruning*: a query for one month touches one partition. Show retention as `ALTER TABLE … DETACH PARTITION`. Then decide in ADR-011 whether you need it.

**The test**, `tests/proofs/p08_queries.py`, marked with `full_only`. Don't use the `db` fixture here. Connect to `pypay_perf` directly, and use the query functions of your repository class. Run the balance query 500 times, 100 of them for merchant 1, the rest for random merchants. Measure each with `time.perf_counter()`, sort the times, take number 495 of 500 as p99, and compare it with the target. Do the same for the statement with random pages. Also check that the snapshot balance equals the plain sum for ten random accounts. A fast wrong balance is worse than a slow one.

**Evidence**

| Step | Merchant 1 | Merchant 4242 | Plan node | Buffers |
|---|---|---|---|---|
| Baseline | | | | |
| Covering index | | | | |
| Snapshot | | | | |
| Page 1 / page 500, `OFFSET` | | – | | |
| Page 1 / page 500, keyset | | – | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

- **Baseline:** a (parallel) sequential scan, some hundred milliseconds or more, depending on the disk and on how much is cached. `Rows Removed by Filter` is almost the whole table.
- **Index:** the small merchant needs well under a millisecond. Merchant 1 needs tens of milliseconds: 500,000 index entries must still be read and added. It is near the target of 50 ms and gets worse every month. *The index removed the unnecessary rows; these are all necessary.*
- **Snapshot:** a few milliseconds for merchant 1, because at most one month of postings is left to add, about 28,000. The small merchant gains nothing.
- **`OFFSET 24950`** reads and throws away 24,950 rows. Keyset jumps to the position in the index, so page 500 costs the same as page 1. The price: no "jump to page 317".
- **Partitioning** doesn't make these queries faster. The index already finds the rows. Its value is retention: detaching a month takes milliseconds, while deleting it creates half a million dead rows. "Not needed yet" is a good ADR.
- The index is large, several hundred megabytes, because the account name is text and is repeated in every entry. An `accounts` table with a `bigint` id would make it smaller. Write it down as a follow-up.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In psql, `\timing on` shows the time of each statement. To save a plan in a file on your machine, use `docker compose exec -T postgres psql -U pypay pypay_perf -c "EXPLAIN (ANALYZE, BUFFERS) …" > docs/evidence/p08_1_baseline.txt`.
2. Run each query three times and keep the last. The first one fills the cache.
3. The primary key of a partitioned table must contain the partition key: `PRIMARY KEY (id, created_at)`. Create the balance trigger on the new parent table; PostgreSQL then adds it to every partition.
4. The snapshot job has a trap. `created_at = now()` is the time when the transaction *started*. A transaction that starts at 23:59:59 and commits at 00:00:03 belongs to the old month, but a job at 00:00:01 can't see it. Run the job some hours later, longer than your longest transaction can last.

</details>

**When it goes wrong.** *The planner ignores the index:* the statistics are old (`ANALYZE postings`), or the query casts the column. *The seed is extremely slow:* the triggers are active; check `SHOW session_replication_role`, and that your user is a superuser (the user of the PostgreSQL image is one). *`No space left on device`:* give Docker more disk, or use 1 million entries and say so in the evidence.

> 🎯 Insert your numbers: "With ten million postings, the naive balance query was a sequential scan at `<baseline>`. A covering index made it an index-only scan, which was enough for normal merchants. The largest one still had half a million postings to add up, so the real fix there was a balance snapshot plus the delta since — the work is limited to one month, regardless of history. I kept the before-and-after plans in the repo, because 'I added an index' isn't evidence, the plan is."

---

## P9 — Observability and operational debugging

**Background.** All proofs so far end with an assertion. In production nobody asserts anything. A customer calls, or a phone rings. This proof tests the *operation*: does the system tell you that something is wrong, and does it lead you to the cause?

**Define the SLIs and SLOs first** (in `docs/ARCHITECTURE.md`). An **SLI** (service level indicator) is a measured share of good events. An **SLO** (service level objective) is the target for it. The **error budget** is the rest: with 99.5 %, half a percent of the requests may be bad. `tooling/10_observability.md` §5 explains them with arithmetic.

| SLI | SLO (28 days) |
|---|---|
| Authorization requests answered without a server error in < 800 ms. The acquirer's time **counts**: the merchant waits for it too. A decline that arrives in time is a good event | 99.5% |
| Webhooks delivered within 5 min of the event | 99.0% |
| Outbox lag < 10 s (share of the measurements) | 99.9% |

**Alerts:** multi-window burn-rate alerts — page when the budget burns at ~14× over 1 h (confirmed over 5 min); ticket at ~6× over 6 h (confirmed over 30 min). **Burn rate** is the observed share of bad events divided by the allowed share. At 14.4, a 30-day budget would last two days.

**Failure injected:** Toxiproxy adds 2 s latency to the acquirer.
**Invariant (operational):** the authorization burn-rate alert fires; the trace for an affected request shows the acquirer span as the slow one; the runbook's first three steps identify the cause in under five minutes.

**Steps**

1. Expose a histogram `http_request_duration_seconds` with the labels `method`, `route` and `status`. **One bucket limit must be exactly 0.8**, because Prometheus can only count "faster than a bucket limit". Use the route template (`/payments/{id}`), never the real path, or every payment creates a new time series.
2. Create the rules. The form is explained line by line in `tooling/10_observability.md` §5.6:

```yaml
groups:
  - name: authorization-slo
    interval: 15s
    rules:
      - record: authorization:bad:ratio_rate5m
        expr: |
          1 - sum(rate(http_request_duration_seconds_bucket{method="POST", route="/payments", status!~"5..", le="0.8"}[5m]))
            / sum(rate(http_request_duration_seconds_count{method="POST", route="/payments"}[5m]))
      - record: authorization:bad:ratio_rate1h
        expr: |
          1 - sum(rate(http_request_duration_seconds_bucket{method="POST", route="/payments", status!~"5..", le="0.8"}[1h]))
            / sum(rate(http_request_duration_seconds_count{method="POST", route="/payments"}[1h]))
      - alert: AuthorizationBudgetBurnFast
        expr: |
          authorization:bad:ratio_rate1h > 14.4 * 0.005
          and
          authorization:bad:ratio_rate5m > 14.4 * 0.005
        labels: {severity: page}
        annotations:
          summary: "Authorizations burn the error budget more than 14 times too fast"
          runbook: "docs/runbooks/authorization-latency.md"
```

3. Write the runbook *before* the experiment, for somebody who has never seen the system. Each step has a command or a link, and says what the answer means:

    1. Is it all requests or one route? → dashboard panel "p99 by route".
    2. Which part is slow? → open a slow trace in Jaeger and look for the longest span. (A **span** is one timed step inside a request.)
    3. Is it the acquirer or our connection to it? → compare the client span with the acquirer's own latency metric.
    4. What to do: inform the acquirer, watch the number of `unknown` payments, don't lower the timeout in panic.

4. Start a constant load, 10 sales per second for 20 minutes, with the script of P4: `docker compose run --rm -e RUN=$(date +%s) -e RATE=10 -e DURATION=20m k6 run /load/authorize_capture.js`.
5. After ten healthy minutes, inject the fault: `curl -X POST localhost:8474/proxies/acquirer/toxics -d '{"name": "slow", "type": "latency", "attributes": {"latency": 2000}}'`. Note the time.
6. Wait for the alert on http://localhost:9090/alerts. Follow only the runbook. Stop the clock when you can name the cause.
7. Remove the fault with `curl -X DELETE localhost:8474/proxies/acquirer/toxics/slow`, and note when the alert ends.

**Why 10 per second and not 50?** Each request now waits a bit more than 2 s in one of FastAPI's 40 threads. 10 × 2.1 = 21 threads are busy: slow, but stable. At 50 per second you'd need 105, the queue would grow without end, and you'd study a different failure, an overload. Try that one afterwards. And the acquirer timeout must be longer than the fault (5 s), otherwise every payment becomes `unknown`.

<details markdown="1">
<summary><strong>When should the alert fire?</strong> Calculate first, then open</summary>

The threshold is 14.4 × 0.5 % = 7.2 % bad requests, in both windows. All requests are bad after the fault.

- **5-minute window:** 7.2 % of 5 minutes = 22 seconds.
- **1-hour window:** there are only 10 healthy minutes of data. After t bad minutes the share is t / (10 + t). It reaches 7.2 % at t = 0.072 × 10 / 0.928 = 0.78 minutes, about 47 seconds. After a full healthy hour it would take 7.2 % of 60 minutes = 4.3 minutes.

Add the scrape interval and the evaluation interval, up to about 30 seconds together. So expect the alert after one to one and a half minutes. A 14× burn rate in a production system with one hour of history needs a few minutes for the same fault.

After the repair, the 5-minute window falls below 7.2 % after about 4.6 minutes. Then the alert ends, although the 1-hour value is still high. That is the job of the short window.

</details>

**The automated part of the test**, `tests/proofs/p09_alert.py`, marked `full_only`: start the load, wait ten minutes, add the toxic, and poll `GET http://127.0.0.1:9090/api/v1/alerts` until an alert with this name has the state `firing` (at most 5 minutes). Then remove the toxic and wait until it is gone.

**Evidence:** screenshots of the alert, the trace and the dashboard during the incident; the runbook; a short blameless postmortem written as if it were real. *Blameless* means: describe which information and which protection were missing, not who made a mistake. Its parts are summary, impact in numbers, timeline, causes, what went well, and actions with an owner and a date.

**When it goes wrong.** *The alert never fires and the ratio has no value:* the label values don't match; type the inner part of the expression into the Prometheus page and look at the real labels. *The ratio is 1 although all is well:* there is no bucket `le="0.8"`. *There are two separate traces instead of one:* the trace context isn't passed on; instrument httpx (`tooling/10_observability.md` §2.8).

> 🎯 "I alert on the symptom, authorizations slower than 800 ms, and not on CPU. When I added two seconds to the acquirer, the burn-rate alert fired after `<your time>`, the trace showed the acquirer span, and the runbook led to the cause in `<your time>`. My own connection pool stayed healthy, because no transaction is open during the call."

---

## P10 — Reconciliation

**Background.** All mechanisms so far live inside your system, and your system can be wrong. Reconciliation compares three independent records of the same money: what we booked, what the acquirer says it settled, and what the bank says it received. `domain/01_card_payments.md` §8, "Reconciliation — three-way", works through one day by hand.

**Inputs for a business date:** the ledger's captures; the mock acquirer's settlement report (CSV: reference, gross, fee, net, settlement date); a **camt.053** statement with the acquirer's payout credit.

**Failure injected:** the mock acquirer is told to drop one transaction, change one amount, settle one after the cut-off, duplicate one, and settle one that we don't know. (The **cut-off** is the time at which the acquirer closes the batch of the day. Later sales go into the next one.)

**Invariant:** every reference lands in exactly one class:

| Class | Meaning |
|---|---|
| `matched` | Ledger, settlement and payout agree |
| `missing_in_settlement` | We captured; the acquirer didn't settle (often: a reversal we didn't record) |
| `missing_in_ledger` | The acquirer settled something we don't know about — **the dangerous one** |
| `amount_mismatch` | Partial capture, FX (currency conversion) or fee difference |
| `timing` | Settled in the next batch (cut-off) — re-check tomorrow |
| `duplicate` | Settled twice |

Plus the totals check: Σ net settlement = camt.053 payout amount for that batch.

**The fixture.** Use this day in your unit test, so you can check every number by hand. The cut-off is 23:00. Our ledger for 2026-12-14:

```csv
reference,amount_minor,captured_at
C01,4250,2026-12-14T10:12:00
C02,8000,2026-12-14T13:20:00
C03,12000,2026-12-14T15:05:00
C04,6000,2026-12-14T23:40:00
C05,3000,2026-12-14T16:30:00
C06,1999,2026-12-14T18:02:00
```

The acquirer's settlement report:

```csv
reference,gross_minor,fee_minor,net_minor,settlement_date
C01,4250,51,4199,2026-12-14
C03,10000,120,9880,2026-12-14
C05,3000,36,2964,2026-12-14
C05,3000,36,2964,2026-12-14
C06,1999,24,1975,2026-12-14
C09,2500,30,2470,2026-12-14
```

The bank statement has one credit entry (`CRDT`) of CHF 244.52 on 15 December, with the batch reference `BATCH-20261214`. Predict the class of each reference before you go on.

**Steps**

1. Write the matcher as a pure function in the domain: lists in, classified breaks out, no SQL and no files. You developed it in project P6.1.

```python
from dataclasses import dataclass
from datetime import datetime, time
from enum import StrEnum


class BreakClass(StrEnum):
    MATCHED = "matched"
    MISSING_IN_SETTLEMENT = "missing_in_settlement"
    MISSING_IN_LEDGER = "missing_in_ledger"
    AMOUNT_MISMATCH = "amount_mismatch"
    TIMING = "timing"
    DUPLICATE = "duplicate"


@dataclass(frozen=True, slots=True)
class Capture:
    reference: str
    amount_minor: int
    captured_at: datetime


@dataclass(frozen=True, slots=True)
class SettlementLine:
    reference: str
    gross_minor: int
    fee_minor: int
    net_minor: int


@dataclass(frozen=True, slots=True)
class Result:
    reference: str
    cls: BreakClass
    difference_minor: int               # ledger amount minus everything the acquirer settled for it


def reconcile(captures: list[Capture], lines: list[SettlementLine], cut_off: time) -> list[Result]:
    """One result per reference, sorted by reference."""
    raise NotImplementedError
```

2. Decide the **order of the checks** and write it as a comment. A reference can be a duplicate *and* have a wrong amount; it must still get exactly one class.
3. Read the camt.053 file with the parser of `domain/02_swiss_payments_and_regulation.md` §2 ("A camt.053 entry, trimmed"), and check the total.
4. Write the job around it (project P10.2): one run per business date (unique constraint), all results in one transaction, a second start of the same date changes nothing. Read the captures from `journal_entries`, not from `payments`: you are checking the books.
5. Use one consistent view of the data for the whole job: isolation level Repeatable Read for the reading, or Serializable as ADR-009 proposes if the job also writes rows that depend on what it read. With Read Committed, each query sees a different moment, and a capture between two queries looks like a break.
6. For each settlement line with a capture, book the settlement: `bank:clearing` + net, `expense:acquirer_fees` + fee, `acquirer:receivable` − gross.

**The test**, `tests/proofs/p10_reconciliation.py`: run ten captures through the API. The cut-off depends on the time of day, so fix it: with the `db` connection, set `created_at` of the ten journal entries to 10:00 Swiss time of the business date, and one of them to 23:40. That one is the late capture that the acquirer leaves out. Send all ten to `/admin/settle` with the five breaks, run the job, and compare the table of results with the list of injected breaks. All other references are `matched`. Then run the job again: no new rows. The next day's report contains the late capture: its `timing` break is closed.

**Sabotage:** remove one `matched` line *and* add an unknown one of the same amount. The totals agree, and only the comparison line by line finds both breaks.

<details markdown="1">
<summary><strong>Expected classes for the fixture</strong> (open after your prediction)</summary>

| Reference | Class | Difference |
|---|---|---|
| C01 | `matched` | 0 |
| C02 | `missing_in_settlement` | +8000 |
| C03 | `amount_mismatch` | +2000 |
| C04 | `timing` (23:40 is after the cut-off) | +6000 |
| C05 | `duplicate` | −3000 |
| C06 | `matched` | 0 |
| C09 | `missing_in_ledger` | −2500 |

**The bank agrees with the report:** the net amounts add up to 4199 + 9880 + 2964 + 2964 + 1975 + 2470 = 24452, which is CHF 244.52. So the acquirer paid exactly what it reported, duplicates included. A correct total proves nothing about the lines.

**The breaks explain the whole difference:** ledger 35249 − report 24749 = 10500, and 8000 + 2000 + 6000 − 3000 − 2500 = 10500. If this second sum doesn't match, your classification has forgotten something.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Build two dictionaries by reference; the one for the report holds a *list* of lines. Then go through the union of the keys: `sorted(ledger.keys() | report.keys())`.
2. An order that works: not in the ledger → more than one line → no line (after the cut-off or not) → amounts differ → matched.
3. `timing` is only a guess until tomorrow. Store it as an open break. If the next report doesn't contain the reference, change it to `missing_in_settlement`.
4. Never compare amounts with a tolerance "to be safe". One Rappen of difference has a reason.

</details>

**When it goes wrong.** *All references are missing on both sides:* one file uses `capture:C01` and the other `C01`; normalise in the adapter. *The total differs by exactly the fees:* you compare gross with the bank, which receives net. *Sales around midnight appear on two days:* UTC against Swiss time. Convert to `Europe/Zurich` before you compare with the cut-off.

> 🎯 "Reconciliation is the safety net that catches bugs every other mechanism missed. The class I care most about is *missing in our ledger*, because it means money moved that our system doesn't know about. Each break gets a reason, and the job's own metrics — breaks by class, age of the oldest open break — are on the dashboard and alert."

---

## How to present the proofs

`make prove` runs the short profile live. For the long proofs, show the saved log of `make prove-full`. A summary like this one is easier to read than pytest's output; write it with a small script or a pytest hook that prints one line per proof.

```text
$ make prove-full
P01 concurrency ............ PASS  (200 clients, 100 captures, captured=100.00/100.00, books balanced)
P02 idempotency ............ PASS  (50 concurrent duplicates → 1 effect; reused key → 422)
P03 duplicate events ....... PASS  (1,000 callbacks, 100 unique, 0 illegal transitions)
P04 outbox under crashes ... PASS  (20 kills, 58,214 events, 0 lost, 217 duplicates deduped)
P05 unknown outcome ........ PASS  (lost approval → reversed 1.3 s after the timeout, 0 orphaned holds)
P06 webhooks + DLQ ......... PASS  (6 attempts → delivered; failing endpoint → DLQ → replayed)
P07 ledger properties ...... PASS  (25,000 examples)
P08 query performance ...... PASS  (balance p99 11 ms, statement p99 38 ms @ 10.0M postings)
P09 alert on latency ....... PASS  (burn-rate alert fired after 1m18s)
P10 reconciliation ......... PASS  (5 injected breaks, 5 classified)
```

*(The numbers above are illustrative — yours go there.)* A screen recording of this run is the most persuasive two minutes of your job search.

---

## Self-check

1. Why enforce "the books balance" in both the domain and the database? How does a deferred constraint trigger do it?
2. Three ways to make concurrent captures safe — which wins under heavy contention, and why?
3. Why does inserting the idempotency row in the effect's transaction handle concurrent duplicates? When can't you do that?
4. How does the inbox combine with the state machine to handle duplicates *and* reordering?
5. Walk through the three relay crash points and why each is safe.
6. What is the unknown outcome, and what proves no hold is orphaned?
7. Why full jitter, and why schedule retries in the database?
8. What do the burn-rate thresholds (~14× over 1 h, ~6× over 6 h) mean?
9. Name the six reconciliation classes and which one is most dangerous.
10. The process dies between the acquirer's approval and your second transaction. What repairs it?
11. P4 compares the outbox with the deliveries. Which kind of bug can this comparison not see?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** The domain check runs early and gives a clear error. The database check covers every other writer: scripts, future code, bugs. The trigger is put in a queue at each write and runs at `COMMIT`, when all postings of the entry exist. If a currency of the entry doesn't sum to zero, it raises, and the whole transaction is rolled back.

**2.** Row lock with `SELECT … FOR UPDATE`, optimistic version check with retry, guarded atomic `UPDATE`. The guarded `UPDATE` wins on one hot row: it saves a round trip while the lock is held and never retries. The optimistic one loses, because most attempts read a version that is already old when they write. With little contention all three are similar.

**3.** The primary key lets only one transaction insert the key. The others wait at their `INSERT` until the first one ends, then find the row and return the stored answer. If the first one rolls back, key and effect disappear together, and another copy does the work. It isn't possible when the effect is a call to another system, because you must not keep a transaction open during the call and can't roll the call back. Then you commit the claim first, and a copy in between gets `409`.

**4.** The inbox row and the effect share a transaction. A duplicate finds the row and stops. An early event is refused by the state machine; the rollback removes its inbox row too, so it doesn't count as processed. It is stored in the parked table and tried again, and after a limit it is marked dead with an alert.

**5.** After the API's commit, before the response: the client retries with the same key and gets the stored answer. Between the relay's select and publish: the lock ends with the connection, the rows are still unpublished, the next loop takes them. Between publish and the update: the rows are published again, and consumers dedupe on `event_id`.

**6.** We asked for an authorization and got no answer, so a hold may or may not exist. We store `unknown` together with the intent to reverse, and repeat the reversal until it is acknowledged. The proof compares the acquirer's active holds with our authorized and captured payments. The difference must be empty.

**7.** With the same delays for all, all deliveries that failed together come back together and hit the recovering server at once. Full jitter spreads them over the whole interval. A schedule in the database survives restarts, can be queried ("when is the next attempt, what was the last error?") and doesn't block a consumer.

**8.** They say how many times faster than allowed the budget is being used. 14.4 for one hour uses 2 % of a 30-day budget and pages somebody. 6 for six hours uses 5 % and creates a ticket here. The short window confirms that the problem is still happening.

**9.** `matched`, `missing_in_settlement`, `missing_in_ledger`, `amount_mismatch`, `timing`, `duplicate`. The most dangerous is `missing_in_ledger`: money moved, and our system knows nothing about it.

**10.** The sweeper. It finds payments that are `authorizing` for longer than the timeout plus a margin, sets them to `unknown` and creates a reversal. This is possible because the payment and its STAN were committed before the call. The guard `WHERE status = 'authorizing'` decides if the old process is still alive and writes late.

**11.** A state change for which no outbox row was ever written. Both sides of the comparison miss it. You need a second check that compares the state of the payments with the outbox.

</details>
