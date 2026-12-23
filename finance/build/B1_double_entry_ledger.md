# B1 — Double-entry ledger

> After this project you own a ledger service on PostgreSQL that stays correct under random concurrent load, rebuilds any past balance, and proves both with tests. Every later project posts into it.

**Level:** project, stage 1 · **Needs:** G2, G14.1 · **Look up:** R1, R13, R14

---

**What you build:** a Python package `ledger` with its PostgreSQL schema, a small HTTP service in front of it, a daily journal file, and an attack suite. You write all code. This page fixes the behaviour, the names and the expected numbers.

**Where it starts.** If the ledger of `lab/01_PROOFS.md` already exists in your pypay repository, move it into this package and rename: `journal_entries` becomes `transactions`, `postings` becomes `entries`, `reference` becomes `idempotency_key`. Don't keep two ledgers. Otherwise begin with the schema of G14.1 §4.

**Read before you start:** G14.1, G14.2, G14.4, G14.5 and G14.9. They contain most of the DDL that this project combines.

## 1. The real system

Every bank and payment company has a component that receives postings from other systems, refuses the wrong ones, and answers questions about balances. It is called posting engine, ledger, or subledger.

```text
 wallet, cards, payouts          LEDGER                          readers
 ----------------------    ----------------------    --------------------------------
 decide what happened  --> check, store, refuse  --> support:  "Ana's entries"
 send one posting      <-- posted / refused          finance:  trial balance, close
                                                     treasury: balance now
                                                     auditor:  balance on a past day
```

| Role | Decides | Doesn't decide |
|---|---|---|
| Producing service | That an event happened, and its amounts | Whether the books accept it |
| Ledger | Whether the posting is valid | Whether the sale was a good idea |
| Finance | The chart, the rules, when a month closes | Single postings, except corrections |
| Auditor | Nothing; reads and compares | |

Three public examples show the range:

- **Stripe** describes its Ledger as an immutable log built on double-entry bookkeeping. Published transactions can't be changed or deleted, and past states can be rebuilt by processing the events up to that moment. It looks for clearing accounts that aren't zero, and checks that each id of a producing system has its event in Ledger.
- **TigerBeetle** is a database with this model built in: accounts, immutable transfers with one debit and one credit account, limits enforced inside the database.
- **PostgreSQL with constraints** is the version that you build. It is a good choice until volume or one hot account forces another (G14.4).

## 2. Simplifications

| Left out | In reality |
|---|---|
| One company, one legal entity | A ledger per entity, with postings between them |
| CHF only in the tests, although the schema has a currency per account | Currency positions and revaluation (G14.6) |
| No general ledger behind it | A daily export of totals to the finance system (G14.7) |
| Login is a fixed token per service | Workload identities, personal logins, rights per account family |
| One database server | Replica, backup, tested restore (G22.7) |

## 3. Money flow and message flow

**Message flow.** One posting, sent twice because the first answer was lost:

```text
 wallet service                 ledger                     database
   | post key=transfer:1          |                            |
   |----------------------------->| BEGIN, check, insert       |
   |                              |--------------------------->| COMMIT: sum = 0?
   |         X  answer lost       |<---------------------------| yes
   |  (state at the caller: unknown)                           |
   | post key=transfer:1          |                            |
   |----------------------------->| key known, same content    |
   |<-- 200, same transaction id -|                            |
```

**Money flow.** The ledger never moves money. It records movements that happened elsewhere, or debts that change:

| Event in the test data | What moves at a bank | What debt changes |
|---|---|---|
| `top_up` 200.00 | +200.00 on Acme's customer account | Acme owes Ana +200.00 |
| `wallet_transfer` 30.00 | Nothing | Ana −30.00, Beat +30.00 |
| `card_sale` 100.00 | Nothing yet | The acquirer owes Acme +100.00, Acme owes the café +98.50 |
| `settlement` | +98.80 | The acquirer owes −100.00 |
| Reversal of a fee | Nothing | Acme owes the café +25.00 |

## 4. Data model and postings

### 4.1 Tables

| Table | From | Change for this project |
|---|---|---|
| `accounts`, `transactions`, `entries` with the triggers for balance, immutability and seal | G14.1 §4 | Rights per column, see below |
| `account_balances` | G14.4 §3 | One row for each `wallet:*` and `merchant:*` account; `held_minor` stays 0 until B2 |
| `periods`, `corrections` | G14.5 §7 | None |
| `posting_context` | G14.9 §7 | A transaction without context can't commit |
| `balance_snapshots` | G14.9 §7 | With both limits, for part E of the tests |
| `posting_kinds` | New | `kind`, `is_decision`: see the balance rule below |
| `posting_rules` | G14.2 §6, as data | `kind`, `side`, `account_pattern`; loaded from R1 §17. `reversal` has no rule: only `correct` may book it, as an exact mirror |
| `journal_exports` | New | See below |
| `outbox` | `lab/01_PROOFS.md` | Event `ledger_transaction.posted` |

`ledger_app` gets `SELECT` and `INSERT` on the new tables, and no write on `periods`, `posting_kinds` and `posting_rules`. Closing a period runs through a function with the owner's rights (`SECURITY DEFINER`).

```sql
-- the application can't choose the booking time or the seal: the database sets them
REVOKE INSERT ON transactions FROM ledger_app;
GRANT INSERT (id, idempotency_key, kind, effective_at) ON transactions TO ledger_app;

-- no database transaction that posts may stay open longer than this (PostgreSQL 17).
-- Repeat it for every login role that calls post() on its own connection.
ALTER ROLE ledger_app SET transaction_timeout = '5s';

CREATE TABLE journal_exports (
  number     bigint PRIMARY KEY CHECK (number >= 1),
  from_xid   xid8   NOT NULL,                  -- first transaction number inside; '0' in file 1
  until_xid  xid8   NOT NULL,                  -- first transaction number NOT inside
  hash       text   NOT NULL CHECK (length(hash) = 64),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_xid <= until_xid)
);
```

G14.9 prints its tables for SQLite. Here, ids are `uuid` or `bigint` and times `timestamptz`.

The test loader connects as the owner of the tables. Only this role can write a past `created_at`, which the golden data needs. The loader also writes a context for each transaction and the two rows in `corrections`, and it builds `account_balances` from the entries at the end.

**Periods.** G14.5 refuses a posting for which no period exists. So the loader first creates `2026-12` (30 November 23:00 UTC to 31 December 23:00 UTC) and `2027-01` (to 31 January 23:00 UTC). For the tests that use the real clock, it also creates the current month.

**Balance rule for guarded accounts.** For `wallet:*` and `merchant:*`, a posting may not push the balance beyond zero (debits larger than credits) if its kind is a *decision*: `wallet_transfer`, `wallet_payment`, `withdrawal_sent`, `payout_sent`. All other kinds record facts and are booked even if the account becomes overdrawn (G14.3 §5). `posting_kinds.is_decision` stores the difference.

### 4.2 The golden data

Thirteen transactions. Format: `created_at|effective_at|key|kind|account=amount|…`, amounts in Rappen, debit positive. Save it as `golden.txt`.

```text
2026-12-14T09:00:00Z|2026-12-14T09:00:00Z|capital:1|capital
  |bank:operating=100000|equity:capital=-100000
2026-12-15T10:00:00Z|2026-12-15T10:00:00Z|bank-credit:1|top_up
  |bank:customer-funds=20000|wallet:ana=-20000
2026-12-15T11:00:00Z|2026-12-15T11:00:00Z|transfer:1|wallet_transfer
  |wallet:ana=3000|wallet:beat=-3000
2026-12-16T12:00:00Z|2026-12-16T12:00:00Z|wallet-payment:1|wallet_payment
  |wallet:ana=2000|merchant:cafe-luna=-1980|income:merchant-fees=-20
2026-12-30T17:00:00Z|2026-12-30T17:00:00Z|sale:1|card_sale
  |receivable:acquirer=10000|merchant:cafe-luna=-9850|income:merchant-fees=-150
2026-12-31T06:00:00Z|2026-12-31T06:00:00Z|merchant-fee:cafe-luna:2026-12|merchant_fee
  |merchant:cafe-luna=2500|income:merchant-fees=-2500
2026-12-31T23:30:00Z|2026-12-31T23:30:00Z|transfer:2|wallet_transfer
  |wallet:beat=500|wallet:ana=-500
2027-01-02T07:15:00Z|2026-12-31T20:40:00Z|sale:2|card_sale
  |receivable:acquirer=5000|merchant:cafe-luna=-4925|income:merchant-fees=-75
2027-01-04T08:00:00Z|2027-01-04T08:00:00Z|batch:1|settlement
  |bank:customer-funds=9880|expense:acquirer-fees=120|receivable:acquirer=-10000
2027-01-12T09:00:00Z|2027-01-12T09:00:00Z|reversal:<id of the fee>|reversal
  |merchant:cafe-luna=-2500|income:merchant-fees=2500
2027-01-12T09:00:00Z|2027-01-12T09:00:00Z|replacement:<id of the fee>|merchant_fee
  |merchant:cafe-luna=250|income:merchant-fees=-250
2027-01-13T09:00:00Z|2027-01-13T09:00:00Z|payout:1|payout_sent
  |merchant:cafe-luna=11580|payout:in-transit=-11580
2027-01-14T09:00:00Z|2027-01-14T09:00:00Z|payout:1:confirmed|payout_confirmed
  |payout:in-transit=11580|bank:customer-funds=-11580
```

A line that starts with two spaces continues the line before it. Three traps are inside: `sale:2` was booked two days after it happened, `transfer:2` took place at 00:30 on 1 January in Zürich, and the fee of 25.00 should have been 2.50.

The correction in tables, books of Acme Pay. First the reversal (R1 E1):

| Account | Debit | Credit |
|---|---|---|
| `income:merchant-fees` | 25.00 | |
| `merchant:cafe-luna` | | 25.00 |

Then the replacement (R1 E2), in the same database transaction:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 2.50 | |
| `income:merchant-fees` | | 2.50 |

### 4.3 The expected trial balances

Debit balances are positive, credit balances negative. Both limits are exclusive. Midnight in Zürich is 23:00 UTC in winter.

| GL | Account | A: December, known on 1 January 00:10 | B: December, known at the end of January | C: January, known at the end of January |
|---|---|---|---|---|
| | *effective before (UTC)* | 2026-12-31 23:00 | 2026-12-31 23:00 | 2027-01-31 23:00 |
| | *known before (UTC)* | 2026-12-31 23:10 | 2027-01-31 23:00 | 2027-01-31 23:00 |
| 1010 | `bank:operating` | 1,000.00 | 1,000.00 | 1,000.00 |
| 1020 | `bank:customer-funds` | 200.00 | 200.00 | 183.00 |
| 1100 | `receivable:acquirer` | 100.00 | 150.00 | 50.00 |
| 2010 | `wallet:ana` | −150.00 | −150.00 | −155.00 |
| 2010 | `wallet:beat` | −30.00 | −30.00 | −25.00 |
| 2020 | `merchant:cafe-luna` | −93.30 | −142.55 | −49.25 |
| 2100 | `payout:in-transit` | 0.00 | 0.00 | 0.00 |
| 3010 | `equity:capital` | −1,000.00 | −1,000.00 | −1,000.00 |
| 4010 | `income:merchant-fees` | −26.70 | −27.45 | −4.95 |
| 5010 | `expense:acquirer-fees` | 0.00 | 0.00 | 1.20 |
| | **Sum of the debit balances** | **1,300.00** | **1,350.00** | **1,234.20** |

Each column sums to zero. B still contains the wrong fee, because December was closed when the error was found.

## 5. Interfaces

### 5.1 Python

`post` takes the caller's connection, so a service in the same database writes its own row and the posting in one commit.

```python
from collections.abc import Sequence
from datetime import datetime
from typing import NamedTuple, Protocol
from uuid import UUID


class Entry(NamedTuple):
    account: str
    amount_minor: int                       # debit > 0, credit < 0
    currency: str


class Context(NamedTuple):
    source: str                             # 'acquirer-report ACQ-91, line 12'
    actor: str                              # taken from the login, never from the request
    rule_version: str
    approved_by: str | None = None


class Posted(NamedTuple):
    transaction_id: UUID
    repeated: bool                          # True: the key was already booked


class Ledger[Conn](Protocol):
    def open_account(self, conn: Conn, code: str, currency: str) -> None: ...
    def post(self, conn: Conn, kind: str, key: str, entries: Sequence[Entry],
             context: Context, effective_at: datetime | None = None) -> Posted: ...
    def correct(self, conn: Conn, original: UUID, replacement: Sequence[Entry] | None,
                reason: str, requested_by: str, approved_by: str,
                effective_at: datetime | None = None) -> list[Posted]: ...
    def balance(self, conn: Conn, account: str, effective_before: datetime | None = None,
                known_before: datetime | None = None) -> int: ...
    def close_period(self, conn: Conn, name: str, actor: str) -> None: ...
```

- `effective_at` is the current time if it's missing.
- `balance` shows the normal side as positive, like G14.1: a healthy wallet has a positive balance. The trial balance keeps the signs of §4.3. Without `effective_before` and `known_before`, you get everything booked until now.
- `correct` books the reversal and, if there is a replacement, also that one, in one database transaction.

### 5.2 HTTP

| Request | Success | Refusals |
|---|---|---|
| `POST /v1/accounts` | `201`; `200` if it exists with the same data | `422 not_in_chart` |
| `POST /v1/transactions` | `201` booked, `{"transaction_id": …}`; `200` repeated, same body as the first time | `422` `unbalanced`, `rule_violation`, `key_reused`; `409` `insufficient_funds`, `period_closed`, `no_period` |
| `POST /v1/transactions/{id}/corrections` | `201` with one or two ids | `409 already_reversed`; `422 same_person` |
| `GET /v1/accounts/{code}/balance?effective_before=&known_before=` | `200` | `404`; `422 too_recent` |
| `GET /v1/accounts/{code}/entries?after=&limit=` | `200`, ordered by entry id | `404` |
| `GET /v1/trial-balance?effective_before=&known_before=` | `200` | `422 too_recent` |
| `POST /v1/periods/{name}/close` | `200`, also when repeated | `409 earlier_period_open` |

```json
{
  "key": "sale:1",
  "kind": "card_sale",
  "effective_at": "2026-12-30T17:00:00Z",
  "source": "acquirer-report ACQ-90, line 4",
  "rule_version": "prices-v12",
  "entries": [
    {"account": "receivable:acquirer", "amount_minor": 10000, "currency": "CHF"},
    {"account": "merchant:cafe-luna", "amount_minor": -9850, "currency": "CHF"},
    {"account": "income:merchant-fees", "amount_minor": -150, "currency": "CHF"}
  ]
}
```

The actor of the context isn't in the body: it's the owner of the token. `POST /v1/accounts` takes `{"code": …, "currency": …}`; name and type come from the chart. A correction takes `{"reason": …, "requested_by": …, "effective_at": …, "replacement": [entries] or null}`, and the owner of the token is the person who approves.

A refusal uses Problem Details, as in the lab, and changes nothing:

```json
{"type": "/problems/unbalanced", "title": "The entries don't sum to zero", "status": 422,
 "detail": "CHF is off by 150", "key": "sale:1"}
```

**`too_recent`.** `created_at` is the *start* of a database transaction, so a payment that is still open can appear later inside a past moment (G14.9 §4). Refuse a `known_before` that is less than 10 seconds old. With a transaction timeout of 5 seconds, every earlier answer is then stable for ever.

### 5.3 Event

`ledger_transaction.posted` (R13 §4.3), in the envelope of R13 §4.2, with `subject` = transaction id and `data` = key, kind, effective time and entries. The outbox row is written in the same commit.

### 5.4 The journal file

One file per export, for an independent party. UTF-8, one record per line, `\n` at each end, times in UTC with six decimals. Transactions are ordered by `written_by`, and inside one database transaction by the id of their first entry (`created_at` is equal there). Entries are ordered by id.

```text
H|LEDGER-JOURNAL|1|2|1b6e8ad6cf830d7b764290ab561302084854a12b339db5397e4c30f51ba9002a
T|bank-credit:1|top_up|2026-12-15T10:00:00.000000Z|2026-12-15T10:00:00.000000Z
E|bank:customer-funds|20000|CHF
E|wallet:ana|-20000|CHF
T|transfer:1|wallet_transfer|2026-12-15T11:00:00.000000Z|2026-12-15T11:00:00.000000Z
E|wallet:ana|3000|CHF
E|wallet:beat|-3000|CHF
S|2|4
C|CHF|23000
Z|987671d84fa7147c334c75abb8f609610d3902cf9ba8ea23acc6953581549171
```

- `H`: format, version, number, hash of the file before it. File 1 uses 64 zeros.
- `T`: key, kind, effective time, booking time. `E`: account, amount, currency.
- `S`: number of transactions and entries. `C`: sum of the debits, one line per currency.
- `Z`: SHA-256 over all bytes before this line, as hexadecimal text.
- An export without transactions still writes a file, with `S|0|0` and no `C`. Otherwise a missing file and a quiet night look the same.

This is file 2 of the golden data. File 1 contains only `capital:1` and has the hash that you see in the `H` line. So you can test your writer byte by byte.

## 6. State machine

A ledger transaction has no life of its own: it exists or it doesn't. Two other things have states.

**The caller's request** (`provider_call` in R13 §3.17). The unknown state is on the caller's side:

```text
 ready --> sent --+--> succeeded      201 or 200
            ^     +--> failed         409 or 422: a definite refusal
            |     +--> unknown        timeout, 5xx, connection lost
            |            |
            +------------+            same key, same content, any number of times
```

**The accounting period:**

| From | Trigger | To | Condition |
|---|---|---|---|
| `open` | `close` | `closed` | All earlier periods are closed; running postings into it have ended |

`closed` is final here. A correction of a closed month goes into the open one.

## 7. Failure list

| Inject | How | Must stay true |
|---|---|---|
| The same command 100 times at once | `burst(100, …)` from the lab | One transaction, 100 equal answers |
| Two decisions on one wallet | Two sessions, `isorace.py` | Never beyond zero |
| Opposite transfers, Ana ⇄ Beat | Two groups of threads | No deadlock |
| Process killed before `COMMIT` | `kill -9` during load | No half transaction, no drift |
| Answer lost after `COMMIT` | `fault_proxy.py`, `lose_response_rate` 0.2 | A repetition books nothing new |
| Period closed while postings run | Close in a second session | No entry in a closed month |
| Entry id 1,001 visible before 1,000 | Hold one transaction open during an export | The next export contains it, once |
| Direct SQL by the application role | `UPDATE`, `DELETE`, own `created_at` | Refused |
| Owner edits an old entry | Trigger switched off, on a copy | The hash chain shows the first wrong file |

## 8. Acceptance tests

Run against PostgreSQL 17 from `practice/harness/docker-compose.yml`, not SQLite.

**A. Golden data**

1. Load `golden.txt`. The three trial balances equal §4.3, to the Rappen.
2. The balance of `merchant:cafe-luna` for "effective before 2026-12-31 23:00 UTC" is 93.30 (known 1 January 00:10) and 142.55 (known end of January), shown with the normal side positive.
3. Close December after line `batch:1` of the golden data. The lines before it, with `sale:2`, were accepted. A new sale with an effective time of 31 December 20:40 UTC is now refused with `period_closed`, and the two corrections, dated January, are accepted.
4. After the golden data, a payout of 49.26 is refused and one of 49.25 is accepted.
5. Reversing the fee a second time gives `already_reversed`. The same name as requester and approver gives `same_person`. The corrections and payouts of tests 3 to 5 carry an `effective_at` in January 2027, so the result doesn't depend on today's date.
6. The two journal files have the hashes of §5.4.

**B. Refusals.** The ten attacks of G14.1 §6, each through Python *and* as direct SQL. For each: an error, and unchanged counts of `transactions`, `entries` and `outbox`.

**C. Concurrency**

1. *Same key.* 100 threads, one barrier, one command: 1 × `201`, 99 × `200`, one transaction id.
2. *Same key, two contents.* 50 threads send 10.00, 50 send 11.00: one content wins and 50 callers get success. The other 50 get `key_reused`.
3. *Last franc.* A wallet with 100.00 and 50 simultaneous withdrawals of 3.00: exactly 33 succeed, 17 get `insufficient_funds`, the balance is 1.00.
4. *Opposite directions.* 1,000 transfers of 0.01 Ana → Beat and 1,000 back, on 20 threads: all succeed, both balances are unchanged, `deadlocks` in `pg_stat_database` didn't grow.

**D. The decisive test: random load.** 200 wallets with 100.00 each and 5 merchants. 16 workers send 20,000 commands with a fixed random seed: 60% wallet transfers and 30% wallet payments, each of 0.01 to 60.00, and 10% repetitions of an earlier command. The merchant fee is 1%, rounded half up; if it is zero, the posting has only two entries. The proxy loses 10% of the answers, and the worker repeats with the same key. Kill the ledger process three times. Afterwards:

1. The sum of all entries is 0, and so is the sum of each transaction.
2. No wallet is beyond zero.
3. `drift()` from G14.4 is empty.
4. Number of transactions = 200 top-ups + number of different keys that got a success. No more, no fewer.
5. Wallets + merchants + fee income = 20,000.00, the amount that was loaded.

**E. The past stays the past.** During test D, every second ask for the balance of a random account with `known_before` = 11 seconds ago, and store question and answer. After the test, repeat all questions. Every answer is identical. Then compare 500 random pairs of times: snapshot plus rest equals the full sum.

**F. Exports.** Export every two seconds during test D, and once after its end. Each transaction is in exactly one file, the hash chain verifies, and the entries of all files together give today's balances.

## 9. Operations

| Metric | Alert |
|---|---|
| Postings per second, by kind and result | A kind that normally runs has stopped |
| p99 of `post` | Above your measured normal value × 3 |
| Sessions with `wait_event_type = 'Lock'` | More than 10 for one minute |
| `drift()` on a sample, every minute; complete at night | Any row |
| Age of the oldest unpublished outbox row | 60 seconds |
| Last export | Missing at its time |
| Refusals `key_reused`, `unbalanced` | Any: a producer has a bug |

**Runbook: `drift()` returned an account.**

1. Block decisions on this account. Money coming in continues.
2. Compare the sum of the entries with the source events. The entries are the truth; the stored row is a copy.
3. Find the writer: `posting_context` names actor and rule version.
4. Rebuild the row from the entries under its lock. Record who did it and why.
5. Write the test that would have found it.

**Deployment.** Schema changes run as the owner in a separate step, and add before they remove (`week1_databases/05_schema_triggers_sp.md` describes the tools). Old and new versions run side by side, so a new `kind` needs its rule in the database *before* the code that uses it. Restore a backup into an empty server and run part A, test 2 there; a backup that nobody restored is a hope.

## 10. Security and compliance notes

- **Sensitive data.** Account codes with names are personal data. Use internal ids in real code (`wallet:c_8841`), and keep the mapping elsewhere. That also makes deletion requests possible while the books stay (G18.7).
- **Rights.** Three roles: `ledger_owner` for migrations, `ledger_app` for posting, `ledger_read` for reports. No person uses the first two in daily work.
- **Four eyes** for corrections (R14: LED-05). Both names come from logins.
- **Controls you produce:** LED-01 to LED-06 of R14. Keep the test report of part B as their evidence.
- **Retention.** Books must be kept for years. The period depends on the country, and a lawyer there must confirm it.
- The journal file contains balances of customers. Encrypt it, and give the receiver only what the agreement allows.

## 11. The gap to production

- **Licence:** a ledger alone needs none. The company whose customer money it records usually does.
- **Accounting:** chart, posting rules and closing must be accepted by finance and the auditor. Without that you have correct arithmetic, not books.
- **Controls:** reconciliation with outside records (B7). The ledger can't see a missing posting or a wrong merchant.
- **Continuity:** a second site, a tested restore, a target for lost data of zero for committed postings.
- **Scale:** partitioned entries, an archive, a plan for hot accounts.
- **People:** a team on duty, an owner of the chart in finance, a second person for each correction.

---

## Order of work

Follow the protocol of `practice/00_PRACTICE_SYSTEM.md` §2 and keep one `EVIDENCE.md`.

1. **Predict**, with numbers. How many of 50 withdrawals of 3.00 succeed in a naive version on a wallet of 100.00? How many postings per second does your laptop reach if every payment updates one fee row, and if none does? (Commit time from a small measurement, then G14.4 §5.)
2. **Build the wrong way**: insert-only entries, "read the sum, check in Python, insert", all in Read Committed. Run part C, test 3, and keep the overdrawn wallet as evidence.
3. **Decide**, before you repair: guarded row, lock, or serializable with retries. Which accounts get a stored balance? Who creates the hash, database or job?
4. **Build in this order:** schema and attacks (part B) → `post` with keys (C, tests 1 and 2) → guarded balances (C, tests 3 and 4) → times and trial balance (A, tests 1 and 2) → periods and corrections (A, tests 3 and 5) → HTTP and faults (D, E) → export (A, test 6, and F).
5. **Measure** test D with and without a stored row for `income:merchant-fees`.

## Hints

<details markdown="1">
<summary><strong>Hint 1: a duplicate arrives while the first is still running</strong></summary>

Let the unique index do the waiting. Insert the header *first* with `ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`. The second session waits until the first has ended. If the first committed, the second gets no row back, and a *new* statement can read the stored transaction and compare it. If the first rolled back, the second simply inserts. Do this before you touch any balance.

</details>

<details markdown="1">
<summary><strong>Hint 2: comparing content</strong></summary>

Compare kind, effective time and the sorted list of entries. The order of entries in the request must not matter. If the caller sent no `effective_at`, don't compare it: the default differs at every attempt. Two entries for the same account in one posting are legal, so compare lists and not sets.

</details>

<details markdown="1">
<summary><strong>Hint 3: deadlocks although you sort</strong></summary>

You sort inside one posting, but does every path use the same order? Corrections and period closing also take locks. Write the order down once: header, customer accounts by code, company accounts by code. Sort by the same column with the same collation in Python and SQL.

</details>

<details markdown="1">
<summary><strong>Hint 4: the commit fails, not the insert</strong></summary>

The balance check is a deferred trigger. `commit()` raises the error. If your HTTP handler builds the answer before the commit, it will say `201` for a transaction that doesn't exist.

</details>

<details markdown="1">
<summary><strong>Hint 5: the export misses a transaction</strong></summary>

Don't cut by entry id or by time. Take `until_xid = pg_snapshot_xmin(pg_current_snapshot())` and export all transactions with `written_by >= from_xid AND written_by < until_xid`. Everything below this number has ended for good. A slow transaction pushes the cut back, and its content lands in the next file (G14.4 §6.2). In the golden data, call the export after line 1 and again after line 3.

</details>

<details markdown="1">
<summary><strong>Hint 6: closing a period while postings run</strong></summary>

A check without a lock can pass just before the period closes. Every posting takes a shared lock on the period row, closing takes the exclusive one. Closing then waits for the running postings, at most five seconds.

</details>

## Done when

- [ ] Parts A to F pass three times in a row from an empty database.
- [ ] `git diff` shows the wrong version and the repaired one, with numbers for both.
- [ ] You can answer in one minute: "How do you know that your balances are right, and what was this balance on 31 December?"
- [ ] The package is installed in the next project, B2, without copying code.

## Sources

- [Stripe, Ledger](https://stripe.dev/blog/ledger-stripe-system-for-tracking-and-validating-money-movement): immutable log, rebuilding past states, clearing accounts, completeness check by id. Page read.
- [TigerBeetle, debit and credit as a schema](https://docs.tigerbeetle.com/concepts/debit-credit/): accounts, immutable transfers, limits inside the database. Page read.
- [PostgreSQL 17, INSERT](https://www.postgresql.org/docs/17/sql-insert.html): rights on single columns, `ON CONFLICT`. [Client defaults](https://www.postgresql.org/docs/17/runtime-config-client.html): `transaction_timeout`. Pages read.
- The golden data is invented. Its balances and hashes were calculated by a program.

Checked on 23 December 2026.
