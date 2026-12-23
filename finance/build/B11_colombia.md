# B11 — Colombia: a Bre-B participant

> You build the software of an institution that joins Bre-B: it resolves keys, sends and receives orders, keeps two copies of a key directory equal, and proves every day that its books and the central bank's agree.

**Level:** project, stage 6 · **Needs:** B8, C3.12 · **Look up:** R1, R7, R8, R13

**Done when:** every order ends within its time limit in a state that both sides agree on. Section 8 turns this sentence into tests.

You already have an instant rail with a key directory (B8), a ledger (G14.1) and holds (G14.3). B11 replaces the invented rail by a model of the Colombian one. C3.4 to C3.7 explain the rules, C3.12 the design. This file says what to build and how to know that it is right.

**What you take from B8.** Its table `aliases` with the index `one_living_alias` becomes DICE. S1 and S2 each get a copy of the same table for the keys that they keep. The order in the payer's bank and the masked name stay. Not used here: the state `moving`, because Bre-B can't move keys yet (C3.4), and the entry on `transfer:in-transit`. Acme Coop holds first and posts once, after the settlement.

Work in the order of `practice/00_PRACTICE_SYSTEM.md` §2: predict, build the wrong way, break it, decide, fix, keep the evidence.

---

## 1. The real system

Bre-B joins several payment systems (*sistemas de pago de bajo valor inmediatos*, SPBVI) through two services of the *Banco de la República*: **DICE**, the central directory of keys, and the **MOL**, the settlement mechanism on the institutions' deposit accounts. A participant is connected only to its payment system or systems.

```text
        YOU BUILD THIS                     YOU SIMULATE THIS
 ┌──────────────────────────┐    ┌────────────────────────────────────────────┐
 │ Acme Coop (participant)  │    │ S1  payment system + federated directory   │
 │  order service           │◀──▶│  │                                         │
 │  ledger and holds        │    │  ├──▶ DICE  central directory              │
 │  key service             │    │  ├──▶ MOL   reserves and settles           │
 │  connectors S1, S2       │◀──▶│ S2  payment system + federated directory   │
 │  liquidity monitor       │    │  │                                         │
 │  reconciliation          │◀───│  └──▶ Bank B (a simple second participant) │
 └──────────────────────────┘    └────────────────────────────────────────────┘
              ▲ daily report of the central bank, straight to the participant
```

Your participant decides whether its customer may pay and whether an account can be credited. The payer's system applies risk controls and **declares the acceptance**. The MOL checks the paying institution's money and settles. DICE decides whether a key is unique in the country.

Acme Coop is invented. It is a *direct* participant with its own deposit account at the central bank. It sends through S1 and is also a member of S2.

---

## 2. Simplifications

| In the project | In reality |
|---|---|
| Invented JSON messages with few fields | JSON over REST with ISO 20022 content for orders. The exact fields are in documents that only applicants receive |
| Own reason names from R7 §5.5 | A standard list of codes, defined with the rules of the MOL |
| Virtual clock, 200 ms per hop | Real clocks, synchronised with the legal time (*Instituto Nacional de Metrología*) |
| No refills of the MOL at night (C3.6 has a program) | Up to nine refills, chosen by the participant |
| No tax, fees, QR codes or portability of keys | C6.1, C3.14, C3.8, C3.4 |
| Behaviour of S1 and the MOL after a lost message: own rules (section 3.3) | The technical specification isn't public |

---

## 3. The two flows

### 3.1 Messages

Each arrow has a number. The tests lose, delay and repeat them one by one. In brackets: the step of annex 2 of circular DSP-465.

```text
 Acme Coop          S1                 MOL                S2               Bank B
     │ hold (1)      │                  │                  │                  │
     │──M1 order ───▶│                  │                  │                  │  (2)
     │               │──M2 order ──────▶│ reserve          │                  │  (3, 4)
     │               │                  │──M3 order ──────▶│                  │  (5)
     │               │                  │                  │──M4 order ──────▶│  (6, 7)
     │               │                  │                  │◀─M5 yes / no ────│  (8)
     │               │                  │◀─M6 yes / no ────│                  │  (9)
     │               │◀─M7 yes / no ────│                  │                  │  (10)
     │          ACCEPTED (11)           │                  │                  │
     │               │──M8 settle ─────▶│ SETTLED          │                  │  (12)
     │               │◀─M9 settled ─────│──M10 settled ───▶│                  │  (12)
     │◀─M11 go ──────│                  │                  │──M12 go ────────▶│  (13)
     post            │                  │                  │                  post
```

With 200 ms per hop and no other delay, both customers are booked at 2.0 seconds.

Before all this, the key is resolved, with its own clock of 10 seconds:

```text
 Acme Coop ──C120──▶ S1: in my federated directory? ── yes ──▶ answer        (DICE isn't asked)
                                 └─ no ──C215──▶ DICE ──C320──▶ S1 ──▶ answer, or "blocked", "unknown"
```

### 3.2 Money

```text
 until M8        nothing moves; 80,000 are reserved twice: Ana's, and Acme Coop's at the central bank
 at the MOL      books of the central bank:   Acme Coop −80,000  ─────▶  Bank B +80,000
 after M11, M12  books of Acme Coop: Ana −80,000        books of Bank B: Beat +80,000
```

### 3.3 Rules of the simulated world

1. **S1 decides about acceptance, nobody else.** If M7 reaches S1 *before* 45.000 s, counted from the customer's confirmation, the order is accepted. Otherwise S1 declares a time-out, tells Acme Coop and the MOL, and the MOL releases the reservation.
2. The MOL gives up alone only if it has no answer from S2 at 45 s. Once it has sent M7, it waits for S1.
3. After acceptance S1 repeats M8 every 5 s until M9 arrives. The MOL settles an order once and answers every repetition.
4. S1 refuses an order that is older than 45 s when it arrives. This makes the answer `not_found` final after the time-out.
5. A status query goes through the participant's system to the MOL. The answer is `settled`, `rejected` with a reason, `in_progress` or `not_found`.

*Documented* (annex 5, version of March 2026): the 45 seconds, where they begin and end, the three parties that watch them, and the query. *Our design:* rules 2 to 4.

⚠️ **20 seconds isn't the time-out.** It is a target for 99.5% of a system's orders per week. An order that needs 24 seconds is slow and valid. Putting 20 into the wrong `if` is the mistake that you make on purpose first.

---

## 4. Data model and postings

### 4.1 Tables

Beside `accounts`, `transactions`, `entries` (G14.1), `holds` (G14.3) and the outbox of `lab/01_PROOFS.md`:

```sql
CREATE TABLE resolution (                               -- what the customer saw; never changed
  id               uuid PRIMARY KEY,
  key              text NOT NULL,  asked_by text NOT NULL,      -- our customer
  holder           text NOT NULL,  masked   text NOT NULL,      -- only `masked` goes to the app
  participant      text NOT NULL,  account  text NOT NULL,      -- of the payee
  receiving_system text NOT NULL,
  source           text NOT NULL CHECK (source IN ('federated', 'central')),
  resolved_at      timestamptz NOT NULL
);
CREATE TABLE instant_order (
  id           uuid        PRIMARY KEY,                 -- created before sending, used in every query
  role         text        NOT NULL CHECK (role IN ('payer', 'payee')),
  client_key   text        UNIQUE,                      -- from the app; NULL for incoming orders
  account      text,                                    -- 'deposit:ana'; NULL while the payee is unknown
  amount       bigint      NOT NULL CHECK (amount > 0), -- whole pesos
  counterparty text        NOT NULL,                    -- the other participant
  counterparty_account text NOT NULL,                   -- its customer's account: needed for a return
  resolution_id uuid       REFERENCES resolution (id),
  return_of    uuid        REFERENCES instant_order (id),
  confirmed_at timestamptz NOT NULL,                    -- T110: all limits count from here
  state        text        NOT NULL,
  reason       text,
  CHECK ((state IN ('rejected', 'refused', 'expired')) = (reason IS NOT NULL)),
  CHECK ((role = 'payer' AND return_of IS NULL) = (resolution_id IS NOT NULL))
);
CREATE TABLE order_step (                               -- append-only: every change of state
  order_id uuid NOT NULL REFERENCES instant_order (id), step_no int NOT NULL,
  from_state text, to_state text NOT NULL, trigger text NOT NULL, at timestamptz NOT NULL,
  PRIMARY KEY (order_id, step_no)
);
CREATE TABLE order_mark (                               -- the official time marks
  order_id uuid NOT NULL REFERENCES instant_order (id), mark text NOT NULL, at timestamptz NOT NULL,
  PRIMARY KEY (order_id, mark)
);
CREATE TABLE inbox (                                    -- one row per received message
  message_id text PRIMARY KEY, received_at timestamptz NOT NULL,
  body jsonb NOT NULL, answer jsonb                     -- what we replied, to be repeated word for word
);
CREATE TABLE key_record (
  key text PRIMARY KEY, kind text NOT NULL, account text NOT NULL, chosen_system text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'blocked', 'cancelled')), version int NOT NULL
);
CREATE TABLE key_change (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, key text NOT NULL, wanted jsonb NOT NULL,
  state text NOT NULL CHECK (state IN ('queued', 'at_chosen', 'copying', 'done', 'refused'))
);
CREATE UNIQUE INDEX one_change_in_work ON key_change (key) WHERE state IN ('at_chosen', 'copying');
CREATE TABLE rule_value (
  name text, valid_from date, value numeric NOT NULL, source text NOT NULL,
  PRIMARY KEY (name, valid_from)
);
```

Start values of `rule_value`:

| Name | Value | Source |
|---|---|---|
| `uvb_pesos` | 12,110, from 1 January 2026 | R8. A new value applies from 1 January 2027 |
| `order_max_uvb` | 1,000 | DSP-465 §3.2 |
| `order_target_s`, share | 20, 99.5% | DSP-465 §5.1 |
| `order_timeout_s` | 45 | Annex 5 §1.3 |
| `lookup_target_s`, share | 5, 99.5% | Annex 5 §1.4.5 |
| `lookup_timeout_s` | 10 | Annex 5 §1.4.5 |

The maximum order in 2026 is therefore 1,000 × 12,110 = COP 12,110,000.

### 4.2 Postings

Two accounts have local names here. Amounts are whole pesos (C8.2).

| Ledger code | Type | Meaning | In R1 |
|---|---|---|---|
| `bank:central-bank:cud` | asset | Our money at the central bank, outside the MOL | `bank:central-bank` |
| `bank:central-bank:mol` | asset | The part assigned to instant orders | `bank:central-bank:instant` |
| `incoming:to-credit` | liability | Received orders, customer not credited yet | The same |

All entries are in the books of Acme Coop.

**Assign liquidity**, key `liquidity:<movement id>`:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank:mol` | 1,000,000 | |
| `bank:central-bank:cud` | | 1,000,000 |

**Order sent, result `settled` known**, key `settled:<order id>`. The hold is captured in the same database transaction:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 80,000 | |
| `bank:central-bank:mol` | | 80,000 |

**Order received, result `settled` known**, key `settled:<order id>`:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank:mol` | 30,000 | |
| `incoming:to-credit` | | 30,000 |

**Customer credited**, key `credited:<order id>`:

| Account | Debit | Credit |
|---|---|---|
| `incoming:to-credit` | 30,000 | |
| `deposit:diego` | | 30,000 |

C3.5 uses the intermediate account only when the core system is down. Here it is *always* used, so there is one path to test.

**Rejected, refused, expired, time-out:** no entry. The hold is released.

**A return** is a new order with `return_of`. It has its own id and the postings above. It needs no lookup: the account comes from the order that it returns. The old order keeps its state.

---

## 5. Interfaces

### 5.1 For the app

```text
POST /v1/key-resolutions            {"key": "3001234567"}
  200  {"resolution_id": "r-91", "payee": "BeXX KeXXXr", "expires_at": "2026-12-22T21:18:40.000"}
  404  {"error": "key_unknown"}     409 {"error": "key_blocked"}     504 {"error": "lookup_timeout"}
  429  {"error": "too_many_lookups"}

POST /v1/instant-orders             Idempotency-Key: app-5512
     {"resolution_id": "r-91", "from_account": "deposit:ana", "amount": 80000}
  202  {"order_id": "5b0c1e7a-0000-4000-8000-000000000001", "state": "submitted"}

GET  /v1/instant-orders/{order_id}
  200  {"state": "unknown", "text": "Your payment is in progress. Don't send it again."}
```

- The app gets the masked name and a `resolution_id`. **Document number, full name and account number never leave the server.** The circular forbids storing them in the channel.
- The order refers to the resolution that the customer *saw*. If it is older than five minutes (own rule; B8 uses 60 seconds), resolve again and show the name again.

### 5.2 For a payment system

```python
from typing import Literal, NamedTuple, Protocol

Status = Literal["settled", "rejected", "in_progress", "not_found"]


class Resolved(NamedTuple):
    key: str
    holder: str                     # full name: mask it before it leaves the server
    participant: str
    account: str
    receiving_system: str
    source: Literal["federated", "central"]


class PaymentSystem(Protocol):
    def resolve(self, key: str, marks: dict[str, str]) -> Resolved: ...
    def change_key(self, change_id: str, wanted: dict[str, str]) -> Literal["ok", "refused"]: ...
    def send(self, message: dict) -> None: ...              # M1 or M5; the answer comes later
    def status(self, order_id: str) -> tuple[Status, str | None]: ...
```

`send` returns nothing on purpose: the HTTP answer to M1 is a receipt, not the result.

M1 as an example. In reality this is ISO 20022 content; that it corresponds to a `pacs.008` is inferred, while `pacs.002` (answer) and `pacs.028` (query) are named by the central bank.

```json
{
  "type": "order", "message_id": "coop-m-7001",
  "order_id": "5b0c1e7a-0000-4000-8000-000000000001",
  "payer_participant": "COOP", "payee_participant": "BANKB", "receiving_system": "S2",
  "payer_account": "C-1", "payee_account": "B-7", "amount": "80000.00", "currency": "COP",
  "return_of": null,
  "marks": {"T110": "2026-12-22T21:14:03.512", "T120": "2026-12-22T21:14:03.598"}
}
```

Four more types are enough for the simulator, each with `message_id` and `order_id`: `answer` (M5 to M7: yes, or no with a reason), `settle` (M8), `result` (M9 to M12 and the time-out: `settled` or `rejected` with a reason), and `status_query` with its `status_answer`.

**Time marks.** Local time, milliseconds, no offset. Each station keeps the marks that it received and adds its own. Yours are:

| Situation | Marks |
|---|---|
| You send | `T110` customer's confirmation received, `T120` order sent, `T130` settlement received, `T140` customer told |
| You receive | `T310` order received, `T320` answer sent |
| You look up a key | `C110` request, `C120` sent, `C130` answer, `C140` customer told |
| You register a key | `R101` request, `R103` sent, `R105` answer, `R107` customer told |

The 20 seconds run from `T110` to `T140`.

### 5.3 Events and the daily report

Events follow R13: `instant_order.completed`, `instant_order.rejected`, `instant_order.unknown`, `instant_in.credited`, `alias.blocked`, `alias.cancelled`.

The central bank sends each participant a report of all orders, settled or rejected (**BREB100**), and one of movements between MOL and CUD (**BREB101**). Their official structure isn't public. Use this:

```text
at;order_id;role;counterparty;amount;result;reason
2026-12-22T21:14:05.112;5b0c1e7a-…-000000000001;payer;BANKB;80000;settled;
2026-12-22T21:20:41.007;5b0c1e7a-…-000000000002;payer;BANKB;50000;rejected;institution_no_liquidity
```

```text
at;movement_id;direction;amount
2026-12-22T06:00:00.000;mv-118;cud_to_mol;100000
```

---

## 6. State machines

```text
 payer side
 created ─▶ reserved ─▶ submitted ─┬─────────────▶ settled ─▶ completed
    │                              ├─ silence ─▶ unknown ─┬─▶ settled
    └─▶ rejected ◀─────────────────┴──────────────────────┘ definite "no"

 payee side
 received ─┬─▶ refused
           └─▶ confirmed ─┬───────────────▶ settled ─▶ credited
                          ├─ silence ─▶ unknown ─┬─▶ settled
                          └─▶ expired ◀──────────┘ definite "no"
```

The payer's names are those of R13 §3.8. Its states `guaranteed` and `accepted` belong to the record of S1, because nobody tells you about these steps. So your table gets the direct step from `submitted` to `settled`. The payee's machine is `instant_in` of R13 §3.21.

| Rule | Reason |
|---|---|
| `created` → `reserved` writes order, hold and outbox row in **one** database transaction | No message without a hold |
| Silence until `T110` + 50 s → `unknown`, hold stays, first query | 45 s belong to the systems; 5 s are your margin |
| First query at 50 s, then pauses of 5, 10, 20, 40 s and so on, none longer than 5 minutes | `in_progress` means: ask again |
| `rejected` needs a definite answer: a message, or `not_found` *after* 45 s | Silence isn't a no |
| `settled` arrives earlier than expected, for example while your state is still `reserved` | Post it. The money has moved |
| `settled` arrives after `rejected` | The state stays `rejected`, since final states have no exits. Alarm, open a case, and book the normal entry with the key `settled:<order id>`. The hold is gone, so Ana's balance may fall below zero: the case decides what happens then |
| Payee side: no credit before `settled` | Your own "yes" is only an offer |

### Keys

`active` ↔ `blocked`, both → `cancelled` (R13 §3.9). Each change runs through `queued → at_chosen → copying → done`: first the system that you chose for synchronisation, which asks DICE; after its yes, immediately the copy in the other system. A no at the chosen system ends in `refused`, and your own table stays as it was.

---

## 7. Failure list

| No. | Inject | Must stay true |
|---|---|---|
| F1 | Lose each of M1 to M12 once | Both sides agree; no hold is left |
| F2 | Delay M5 by 22 s, and by 50 s | First: completed. Second: rejected on both sides |
| F3 | Deliver any message twice, also hours later | Same answer, one posting |
| F4 | Kill the process after each commit and before each send | Work continues; one order |
| F5 | MOL balance too low | Rejected without entry; the customer isn't told "no funds" |
| F6 | Core system down for ten minutes | Money in `incoming:to-credit`, no refusal of settled orders |
| F7 | The day changes between M1 and M11 | One order, one booking day, both reports right |
| F8 | DICE not available | Section 7.1 |
| F9 | S2 answers a key change with silence | The change stays in `copying`; the next change of this key waits |
| F10 | Report with an unknown order | Booked to `incoming:to-credit`, case opened, nobody credited by guess |

### 7.1 When DICE is down

The rules of 24 November 2026 (DSP-470, annex 2) are precise:

| Process | During the outage |
|---|---|
| Resolve a key found in the federated directory | Continues, and the order is settled as usual |
| Resolve any other key | Error to the customer |
| Register, change, reactivate, move a key | **Suspended.** Disable the buttons; send nothing |
| Block, cancel | **Continue**, final in the federated directory without DICE |

A block protects somebody *now* and can't create a second owner. A registration without DICE can. (The manual gives the systems a later date for the parts on key management. This date isn't confirmed here.)

---

## 8. Acceptance tests

Common start: Ana has 200,000 at Acme Coop, Beat 5,000 at Bank B. MOL balances: Acme Coop 1,000,000, Bank B 700,000. Order 80,000. Virtual clock, 200 ms per hop. Times are seconds after `T110`.

| No. | Do | Expected |
|---|---|---|
| A1 | Normal order | Both completed at 2.0. Ana 120,000, Beat 85,000, MOL 920,000 and 780,000 |
| A2 | Lose M1 | `unknown` at 50.0, `rejected` at 50.8 (`not_found`) |
| A3 | Lose M2, M3 or M4 | Acme Coop `rejected` at 45.2; Bank B knows nothing |
| A4 | Lose M5, M6 or M7 | Acme Coop `rejected` at 45.2; Bank B `expired` at 50.8 |
| A5 | Lose M8 or M9 | Completed at 7.0 at Acme Coop, because S1 repeats |
| A6 | Lose M10 or M12 | Acme Coop at 2.0; Bank B credits at 50.8 |
| A7 | Lose M11 | Bank B at 2.0; Acme Coop completes at 50.8 |
| A8 | Delay M5 by 18 s, by 22 s | Completed at 20.0 (within the target) and 24.0 (outside it, valid) |
| A9 | Delay M5 by 43.4 s, by 43.6 s | Completed at 45.4; `rejected` at 45.2 |
| A10 | Beat's account closed | `refused`, Acme Coop `rejected` at 1.6 with `payee_account_unusable`, no entry in any book |
| A11 | MOL balance 50,000 | `rejected` at 0.8, reason `institution_no_liquidity`, treasury alarm |
| A12 | Any delay of M5 from 0 to 60 s together with any single loss | The four assertions below |
| A13 | Order of COP 12,110,000, and of 12,110,001 | Accepted; refused before the hold with the limit in the text |
| A14 | Same `Idempotency-Key` 20 times in parallel | One order. With another amount: error |
| A15 | M4 to *your* participant, then close the account, then M4 again | The first answer, word for word |
| A16 | Register `@beat01` through S1 and S2 at the same moment | Exactly one success; three directories agree |
| A17 | 1,000 orders in a week, 5 above 20.000 s, then 6 | 99.5% passes; 99.4% fails. Exactly 20.000 s counts as within |
| A18 | Order finished on Sunday at 23:59:59.999, another at Monday 00:00:00.000 | Two different weeks |
| A19 | Resolve a key stored in S1, one stored only in S2, a blocked one, an unknown one | `federated` without a call to DICE; `central`; 409; 404 |
| A20 | The first two lookups of A19 while DICE is down; then register a key, then block one | Works; error. Registration refused by your own app; block effective at once |
| A21 | Move a key to another account, S2 silent for 5 minutes, then a second change | Payments through S1 use the new account. The second change waits. In the end S1, S2, DICE and your table agree |

The four assertions of A12, checked after each run:

```text
 1  Ana + Beat = 205,000    and   MOL Acme Coop + MOL Bank B = 1,700,000
 2  no active hold, and nothing reserved at the MOL
 3  MOL settled  ⇔  Acme Coop completed  ⇔  Bank B credited
 4  both participants in a final state at the latest 60 s after T110
```

A9 is the test that catches most designs: the order is accepted at 44.8 s and arrives at 45.4 s. A participant that decides alone at 45.0 s is wrong.

### 8.1 Reconciliation test

Opening balance in the MOL: 1,000,000 in both books. Plant nine lines:

| Id | Role | Amount | Our state | Central bank | Expected action |
|---|---|---|---|---|---|
| P1 | payer | 80,000 | completed | settled | None |
| P2 | payer | 50,000 | unknown | settled | Post, close |
| P3 | payee | 30,000 | credited | settled | None |
| P4 | payer | 20,000 | rejected | rejected | None |
| P5 | payee | 70,000 | settled | settled | Credit the customer; age it |
| P6 | payer | 10,000 | completed | missing | Alarm. After confirmation, a reversing entry |
| P7 | payee | 45,000 | missing | settled | `incoming:to-credit`, case |
| P8 | payer | 25,000 | **rejected** | settled | Alarm: we guessed. Post, look for a double payment |
| P9 | – | 100,000 | – | CUD to MOL | Post the movement from BREB101 |

Before the repair the ledger says 1,010,000 and the central bank 1,090,000. The difference of 80,000 is the sum of five breaks: −50,000 + 10,000 + 45,000 − 25,000 + 100,000. After the repair both say 1,090,000, and `incoming:to-credit` is 45,000 as long as nobody has found the owner of P7. Run the job twice: the second run posts nothing.

---

## 9. Operations

| Metric | Alarm |
|---|---|
| Orders `T110` to `T140` above 20 s, this week | Above 0.4%, before the limit of 0.5% |
| Lookups above 5 s | The same |
| Orders in `unknown`; age of the oldest | Older than 2 minutes |
| Balance and age of `incoming:to-credit` | Older than 1 minute |
| MOL balance ÷ net outflow per minute (last half hour) = minutes left | Less than the time to the next levelling |
| Key changes in `copying` | Older than 5 minutes |
| Lookups without an order, per customer | Own limit; possible harvesting of names |

**Runbook, first screen at night.** Is it us, the system or the central bank? How many minutes of liquidity are left? Which orders are `unknown`? Write one page for each of: MOL balance runs out (incoming orders still work; the parameters can only be changed while the CUD is open), our core is down, S1 is silent, DICE is down, the daily report is missing.

**Outages.** After 20 minutes in which your customers can't pay, you must inform your payment system, with an estimated end. Planned changes that may interrupt the service: eight calendar days before.

**Deployment.** Two versions run side by side during a release, so both must read each other's outbox rows. Stop a process with orders in flight and count what the other one continues.

---

## 10. Security and compliance notes

- **Personal data.** A resolution returns name, document number and account of a stranger. Law 1581 of 2012 applies. The circular adds: show only the masked name and the commercial name, don't store more in the channel, protect data in transit and at rest, and stop automated queries. Log the `resolution_id`, never the content.
- **Blocking is a duty** when you find fraud or impersonation. Support must be able to do it in one step, with a reason and a name.
- **A key belongs to an authenticated customer.** Registration needs authentication and consent to use the data. Mobile number and e-mail must be the ones on file.
- **Messages** between you and a system need mutual TLS and signatures (G10.4). A forged M11 would debit customers, a forged M12 would create money.
- **Money laundering.** Speed doesn't suspend SARLAFT (C7.3). Checks that can stop an order run before the hold or as the reason for a refusal in step 7. After acceptance only a later report and a block remain.
- **Records.** Order, steps, marks and messages are evidence for complaints and for the supervisor. Directory changes, also of cancelled keys, must be kept.

---

## 11. The gap to production

| Missing | What it takes |
|---|---|
| **Licence** | Holding deposits needs one: bank, financing company, SEDPE, or a cooperative with that activity (C7.10). A lawyer in Colombia must confirm the role |
| **Settlement account** | A deposit account at the central bank, an amended contract that allows the MOL to use it, or a sponsor as an indirect participant |
| **Contract and certification** | Admission by a payment system. It certifies you for each process: sending, receiving, resolving, managing keys. The central bank tells all others your start at least five banking days before |
| **Real specifications** | Field lists, code lists, connection and test guides, sent during the admission |
| **Liquidity** | Real money in the MOL, day and night, and a treasurer who decides on Friday (C3.6) |
| **Fraud and complaints** | Investigation, returns within the deadlines of annex 4 (C3.9), trained people |
| **People** | Somebody who answers at 3 a.m., and a second person for releases of money |

At the end, add a column to this table: what does your code already prove?

---

## Order of work and decisions

1. **Predict.** In how many of the twelve cases of F1 are the books of Acme Coop or Bank B wrong if both treat 20 seconds of silence as "failed"? Write the number.
2. **Wrong version:** no `unknown`, hold released after 20 s, later messages ignored. Run A1 to A12.
3. World, then payer side, payee side, keys, reconciliation, operations.
4. **Decisions you make live:** Is a payment between two customers of Acme Coop sent to the MOL or booked at once? (The circular leaves it to you.) Which checks run before the hold? What does the app show between 20 and 50 seconds? Do you credit a customer whose account was closed between M5 and M12?
5. Explain in 60 seconds why 45 seconds on *your* clock prove nothing.

<details markdown="1">
<summary><strong>Expected result of the wrong version (open after your own run)</strong></summary>

Three of twelve: M10, M11 and M12. After the loss of M11, Ana's hold is released although 80,000 have left Acme Coop. After M10 or M12, Bank B has the money and Beat doesn't. The seven losses before the acceptance end correctly by luck, and M8 and M9 are repaired by S1 within 20 seconds. The 24-second order of A8 is wrong as well. So most tests pass, and the bug lives where the money is.

</details>

<details markdown="1">
<summary><strong>Hint 1: the virtual clock</strong></summary>

Keep a heap of `(time, sequence number, function)`. `send(name, function, delay)` looks into a table of faults: lose, delay, repeat. Nothing in the participant calls the real clock; it asks a `now()` that you pass in. Sixty seconds then run in microseconds, and A12 becomes a loop over some thousand worlds.

</details>

<details markdown="1">
<summary><strong>Hint 2: one place for results</strong></summary>

M11, the time-out message and the answer to a query all say the same kind of thing. Let all three call one function `result(order_id, status, reason)` that locks the row, does nothing in a final state with the same result, and raises an alarm if a final state is contradicted.

</details>

<details markdown="1">
<summary><strong>Hint 3: the receiving side</strong></summary>

Store M4 in the inbox and decide, then write the order, the answer and the outbox row in one transaction. When the same `order_id` arrives again, read the stored answer. The check "account open?" must not run a second time.

</details>

<details markdown="1">
<summary><strong>Hint 4: key changes</strong></summary>

`one_change_in_work` lets the database refuse a second active change of one key. A worker takes the oldest `queued` row of a key only if none is in work. Give each change an id, and send this id to both systems, so that a repetition is recognised. For the daily comparison, look for three differences: only here, only there, another account.

</details>

---

## Sources

- [Banco de la República, bulletin 29 with circular DSP-465, 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf): maximum, limits, rules for keys and synchronisation (3.1 to 3.4), protection of looked-up data (3.4.5), directories (4), 20 seconds and 99.5% (5.1), rejection before acceptance (5.2.1), the thirteen steps (annex 2).
- [Banco de la República, bulletin 8 with annex 5 of DSP-465, 5 March 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-8-2026.pdf): time marks, start and end of the 20 and 45 seconds, lookup in 5 and 10 seconds, weekly calculation, query by pacs.028, messages to customers, daily reconciliation. This annex may have changed with the circular of November; check the current version.
- [DSP-471, rules of the MOL, 24 November 2026](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/reglamentacion/archivos/compendio-dsp-471.pdf): reports (6), access and certification (7.2), rejection for lack of funds (10), liquidity (11), controls and settlement on the system's instruction (12), outages and notices (20).
- [DSP-470, rules of DICE, 24 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/ceos_dsp-470_Asunto_19_nov_24_2026.pdf): controls (9), resolution of active keys (10), operation during an outage (annex 2).
- Value of the UVB for 2026: R8. Messages, reason names, rules 2 to 4 of the simulated world, tests and amounts are invented for this project.

Checked on 23 December 2026.
