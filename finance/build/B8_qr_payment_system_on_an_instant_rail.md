# B8 — QR payment system on an instant rail

> You put three things on top of the instant rail of B3: a directory that turns a key into an account, QR codes that carry the key, and a till that knows for certain when it has been paid. The hard part is the day on which the café changes its bank.

**Level:** project, stage 3 · **Needs:** B3, G6.10, G5.7 · **Look up:** R1, R5, R7, R13

---

## The task in one page

Café Luna has a sticker with the key `@cafeluna`. Ana scans it, sees the name of the café, confirms, and 1.5 seconds later the till says *paid*. Behind the key stands an account at Bank B. Tomorrow the café moves to Bank C, and the sticker stays on the counter.

**What decides "done":** a key always resolves to exactly one account, also during a change of provider. In detail:

1. At every moment between registration and cancellation, a lookup gives **one** account: never none, never two.
2. Every payment goes to the account whose name the payer saw, or it isn't executed. It never goes silently to another one.
3. The till says *paid* once per charge, and only on the word of the café's own bank.

Work as in `practice/00_PRACTICE_SYSTEM.md` §2. Predict two numbers for the wrong ways of step 2: *(a)* a move is done as "cancel, then register two seconds later", while 50 lookups per second arrive: how many fail? *(b)* Bank A keeps answers of the directory for one hour, and its customers pay the café 30 times per hour: how many payments go to the old account after the move?

| Step | You build | Done when |
|---|---|---|
| 1 | Directory: register, resolve, block, cancel | T1, T2 |
| 2 | **The wrong ways** (a) and (b). Measure them | Two numbers beside your predictions |
| 3 | The move as one step | T3, T4 |
| 4 | Codes: write, read, refuse | T5 |
| 5 | The payment from scan to `completed` | T6, T7 |
| 6 | Till and charges | T8, T9 |
| 7 | Limits, comparison, random histories | T10 to T12 |

**What you start from:** the clock, the network, the banks and the instant rail of B3, the QR functions of R5 section 11, `advance` of R13. In B3, accounts were given directly. That is what changes.

## 1. The real system

```text
 WHO DOES WHAT

 Café Luna          Payer's bank        Directory          Instant rail     Payee's bank
 ─────────          ────────────        ─────────          ────────────     ────────────
 shows the code     reads the code      knows key ──▶      reserves,        checks the account,
 waits for its      asks the directory  bank, account,     asks, settles,   credits it,
 own bank           shows the name      name               keeps the time   tells the till
                    debits Ana          never sees money
```

Two public systems are worth reading beside this project.

**Brazil.** The central bank publishes the interface of DICT, the directory of Pix, as an open document (version 2.13.0 in the copy read). A move is a *claim* with five states: `OPEN`, `WAITING_RESOLUTION`, `CONFIRMED`, `COMPLETED`, `CANCELLED`. The **new** provider opens it, and the existing entry stays unchanged until the **old** provider confirms. The confirmation removes the entry, and the completion by the new provider creates the next one. Read literally, the key has no entry between these two calls. Your directory closes this gap.

**Colombia.** The directory DICE of Bre-B defines moving a key (*portabilidad*), but the process can start only when the central bank has issued its technical specification. In the circular of 20 November 2026 it was still to come (C3.4). Until then the way is: cancel, register again.

## 2. Simplifications

| Here | In reality |
|---|---|
| One central directory | Often several that copy each other; B11 has two levels |
| Keys: `@` + 5 to 20 letters or digits, and mobile numbers | Also e-mail, tax number, merchant code (R6 §8) |
| The café has its own bank account | Often a payment company stands in between (C3.8), and B6 pays out |
| A customer's consent is a flag | A confirmation in the app of the old bank |
| No claim by a new owner of a phone number | A second process with waiting periods |
| No fees, no fraud score | G20.3, G6.13 |
| Merchant-presented codes only | G6.10 §3 |

## 3. The two flows

**Information**, with the times of B3 (100 ms per hop) and a directory that needs 50 ms. The customer confirms at second 5:

```text
 Till          Ana          Bank A          Directory        Rail            Bank B
  │ code        │              │                │              │                │
  │────────────▶│ scan         │                │              │                │ 0.000
  │             │─────────────▶│── @cafeluna ──▶│              │                │
  │             │◀─ "Café Luna"│◀─ B, account ──│              │                │ 0.250
  │             │  23.50?      │                │              │                │
  │             │── yes ──────▶│ debit          │              │                │ 5.000
  │             │              │── pacs.008 ──────────────────▶│ reserve        │ 5.400
  │             │              │                │              │── pacs.008 ───▶│ 5.550
  │             │              │                │              │◀── yes ────────│ 5.950
  │             │              │                │              │ FINAL          │ 6.100
  │             │◀─ done ──────│◀───────────── settled ────────│── settled ────▶│ 6.200
  │◀──────────── "23.50 received, reference T4-0091" ──────────────────────────│ 6.500
```

**Money:**

```text
 5.300   Ana's deposit at Bank A                 -23.50   (into "in transit", still at Bank A)
 6.100   central bank: Bank A's instant account  -23.50
                       Bank B's instant account  +23.50
 6.400   Café Luna's deposit at Bank B           +23.50
```

The directory and the till don't appear in the second picture. **A move of the key moves no money either.** The old balance stays at Bank B until the café transfers it.

## 4. Data model and postings

### 4.1 Directory

```sql
CREATE TABLE aliases (                              -- one row per key AND account; old rows stay
  id          uuid        PRIMARY KEY,
  kind        text        NOT NULL CHECK (kind IN ('handle', 'mobile')),
  value_norm  text        NOT NULL,                 -- '@cafeluna', '+41790000001'
  holder_id   text        NOT NULL,                 -- same person or company at every bank
  holder_name text        NOT NULL,
  is_merchant boolean     NOT NULL,
  provider    text        NOT NULL,
  account     text        NOT NULL,
  status      text        NOT NULL CHECK (status IN ('active', 'blocked', 'moving', 'cancelled')),
  valid_from  timestamptz NOT NULL,
  valid_to    timestamptz,
  end_reason  text        CHECK (end_reason IN ('moved', 'cancelled')),
  CHECK ((status = 'cancelled') = (valid_to IS NOT NULL)),
  CHECK ((valid_to IS NULL) = (end_reason IS NULL))
);
CREATE UNIQUE INDEX one_living_alias ON aliases (value_norm) WHERE status <> 'cancelled';

CREATE TABLE alias_moves (
  id           uuid        PRIMARY KEY,
  alias_id     uuid        NOT NULL REFERENCES aliases (id),
  new_provider text        NOT NULL,
  new_account  text        NOT NULL,                -- complete from the start: checked before opening
  status       text        NOT NULL CHECK (status IN ('open', 'confirmed', 'refused', 'expired')),
  expires_at   timestamptz NOT NULL
);
CREATE UNIQUE INDEX one_open_move ON alias_moves (alias_id) WHERE status = 'open';

CREATE TABLE resolutions (                          -- the evidence: who saw what, and when
  id          uuid        PRIMARY KEY,
  alias_id    uuid        NOT NULL REFERENCES aliases (id),
  asked_by    text        NOT NULL,                 -- bank
  payer_ref   text        NOT NULL,                 -- pseudonym of the customer, for the limits
  uetr        uuid        NOT NULL UNIQUE,          -- chosen by the bank for the order that may follow
  resolved_at timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,                 -- resolved_at + 60 s
  sent_at     timestamptz                           -- the bank reports: the order has left
);
```

### 4.2 Banks and till

A lookup reads the living row: `active` and `moving` answer with the account, `blocked` with `key_blocked`, no living row with `key_unknown`. A refused lookup has no `alias_id`, so count it for the limits of section 5.4 outside this table.

Bank A stores with each order what G5.7 §8 asks for: the text that was scanned, `resolution_id`, resolved bank and account, the name shown. The columns are filled *before* the customer confirms and never change.

```sql
CREATE TABLE instant_orders (
  uetr          uuid   PRIMARY KEY,                 -- fixed before sending, used in every question
  request_key   text   NOT NULL UNIQUE,             -- two taps on "pay", one order
  resolution_id uuid,                               -- NULL only for a refund: nobody looked up a key
  payer_account text   NOT NULL,
  payee_bank    text   NOT NULL,                    -- refund: bank, account and name of the first payer
  payee_account text   NOT NULL,
  name_shown    text   NOT NULL,
  amount_minor  bigint NOT NULL CHECK (amount_minor > 0),
  reference     text,
  refund_of     uuid   UNIQUE,                      -- a payment is given back at most once
  status        text   NOT NULL,                    -- machine `instant_order` of R13
  confirmed_at  timestamptz NOT NULL,
  CHECK ((resolution_id IS NULL) = (refund_of IS NOT NULL))
);
```

The till uses `qr_charge` of G6.10 §9 (`WAITING`, `PAID`, `EXPIRED`, `CANCELLED`) and one more table, `till_receipts`: one row per notification, with `uetr` as primary key, bank, amount, reference, and `charge_id` or the reason why there is none.

### 4.3 Postings

| Event | Entry |
|---|---|
| Register, resolve, block, move, cancel a key | **None.** Test it |
| Charge created, code shown, code expired | None |
| Payment | The four entries of B3 §4.3 |
| Payment refused or timed out | Bank A's first entry reversed (A6 in R1) |

The payment of Ana. Books of Bank A, first when the order is accepted, then when it is settled:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 23.50 | |
| `transfer:in-transit` | | 23.50 |

| Account | Debit | Credit |
|---|---|---|
| `transfer:in-transit` | 23.50 | |
| `bank:central-bank:instant` | | 23.50 |

Books of the central bank:

| Account | Debit | Credit |
|---|---|---|
| `reserve:bank-a:instant` | 23.50 | |
| `reserve:bank-b:instant` | | 23.50 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank:instant` | 23.50 | |
| `deposit:cafe-luna` | | 23.50 |

A refund, for example of a second payment for the same charge, is a **new** order from the café's bank with `refund_of`. It repeats these entries in the other direction, and nothing is reversed. The payment was final.

## 5. Interfaces

### 5.1 Directory, for banks

Every call carries the bank's identity, and every `POST` a `Request-Id`. The same `Request-Id` gives the same answer.

| Request | Success | Refusals |
|---|---|---|
| `POST /aliases` | 201 | 409 `held_by_other`; 409 `held_elsewhere_by_same_holder`: offer a move |
| `POST /resolutions` | 201, below | 404 `key_unknown`, 409 `key_blocked`, 429 `too_many_lookups` |
| `POST /resolutions/{id}/sent`, when the order leaves the bank | 200 | 404 |
| `POST /aliases/{key}/block`, `/reactivate`, `/cancel` | 200 | 403 if the caller isn't the provider; 409 while a move is open |
| `POST /moves`, by the **new** bank | 201, `open` | 404, 403 `holder_differs`, 409 `move_open` or `key_blocked` |
| `POST /moves/{id}/confirm`, `/refuse`, by the **old** bank | 200 | 409 `not_open` |
| `GET /aliases?provider=me&changed_since=…` | All own keys, for the daily comparison | |

The two answers 409 for `POST /aliases` copy an idea of DICT, which also tells the bank whether the same person or somebody else holds the key.

The bodies for a registration, for the opening of a move, and for its confirmation. The provider is the bank that calls:

```json
[{"key": "@cafeluna", "account": "acc-luna", "holder_id": "h-501", "holder_name": "Café Luna",
  "is_merchant": true},
 {"key": "@cafeluna", "account": "acc-luna-c", "holder_id": "h-501"},
 {"customer_consent": true}]
```

A lookup and its answer:

```json
{"key": "@CafeLuna", "payer_ref": "a-7f31", "uetr": "5b0c1e7a-0000-4000-8000-000000000001"}
```

```json
{"resolution_id": "91f0c7de-0000-4000-8000-000000000001", "bank": "BBBBCHZZXXX", "account": "acc-luna",
 "holder_name": "Café Luna", "is_merchant": true, "valid_until": "2027-01-13T12:01:00.150+01:00"}
```

**Name on the screen:** full for merchants, masked for private persons (`BeXX KeXXXr`). The bank masks it, before the answer leaves its server.

### 5.2 The codes

EMVCo format, written and read with `seal`, `group` and `read_emv` of R5. Field 26 contains `00` = `example.alias` (invented) and `01` = the key.

Sticker, 96 characters. The payer types the amount:

```text
00020101021126300013example.alias0109@cafeluna5204581453037565802CH5909CAFE LUNA6004BERN63046A53
```

Till, one charge of 23.50 with reference `T4-0091`, 120 characters, folded here:

```text
00020101021226300013example.alias0109@cafeluna520458145303756540523.505802CH5909CAFE LUNA
6004BERN62110507T4-00916304E39A
```

Notice that the code contains the **key** and not the account. That is why the sticker survives the move.

### 5.3 The payer's bank and the till

```python
from typing import Literal, NamedTuple, Protocol


class Offer(NamedTuple):                          # what the app shows before "yes"
    resolution_id: str
    name_shown: str                               # from the directory, never field 59
    amount_minor: int | None                      # None: the payer types it
    reference: str | None
    valid_until: str


class PayerBank(Protocol):
    def scan(self, customer: str, text: str) -> Offer: ...
    def confirm(self, customer: str, resolution_id: str, amount_minor: int,
                request_key: str) -> str: ...     # returns the uetr
    def status(self, uetr: str) -> Literal["in_progress", "completed", "rejected"]: ...


class PayeeBank(Protocol):                        # what the till may ask of the café's bank
    def credits(self, account: str, after: str) -> list[tuple[str, int, str | None]]: ...
    # uetr, amount, reference; `after` is the last uetr that the till has stored
    def refund(self, uetr: str, request_key: str) -> str: ...   # uetr of the new payment


class Till(Protocol):
    def charge(self, amount_minor: int, expires_in_s: int) -> tuple[str, str]: ...   # reference, code
    def on_credit(self, bank: str, uetr: str, amount_minor: int, reference: str | None) -> None: ...
    def state(self, reference: str) -> Literal["WAITING", "PAID", "EXPIRED", "CANCELLED"]: ...
```

The café's bank calls `on_credit` after each credit, one hop of 100 ms away. The till calls `credits` when it starts, and every 30 seconds while a charge is `WAITING`, so a lost call repairs itself.

Between bank and rail, use the `pacs.008`, `pacs.002` and `pacs.028` of B3 §5.3. The reference goes into `RmtInf` (R3). Events: `alias.active`, `alias.cancelled`, `instant_order.completed`, `instant_order.rejected`, `instant_order.unknown`.

### 5.4 Limits against harvesting

A directory that answers everybody is a telephone book for criminals. DICT publishes its rule: a natural person has 100 points for lookups, and gets 2 back per minute. A lookup of an existing key costs 1, an unknown key **20**, and a payment that follows gives 1 back. Use the same numbers per `payer_ref`, with one more rule: a lookup starts only if at least 20 points are left, otherwise the answer is 429. The cost is taken after the answer. If the limit depended on the result, a 429 would reveal which keys exist.

## 6. State machines

**Key** (`alias` in R13). While it is `moving`, no other change of the key is allowed. What a lookup gets in this time is left to each directory by R13. Here it still gets the old account, because of rule 1.

```text
          register          move opened             old bank confirms
 (none) ───────────▶ active ───────────▶ moving ───────────────────────▶ cancelled (moved)
                      │  ▲                 │                              + new row: active
                block │  │ reactivate      │ refused, expired                at the same instant
                      ▼  │                 ▼
                    blocked              active
```

| Case | Rule |
|---|---|
| Fraud is found during a move | End the move first (`refused`), then block. No move of a blocked key |
| The old bank is silent | The move expires after 24 hours (own rule), the key stays where it is, an alert goes to a person |
| The café closes its account at Bank B | Only after the move, and at least 75 s later: 60 s for old lookups, 10 s for the rail, 5 s of margin |

**Order** (`instant_order` in R13). Bank A sees `created`, `reserved`, `submitted`, `settled`, `completed`, `rejected` and `unknown`. The steps `guaranteed` and `accepted` happen at the rail, so your table gets the direct step from `submitted` to `settled`. As in B3, Bank A posts at once when it accepts the order: in `reserved`, the amount already stands on `transfer:in-transit`, and no separate hold is needed. (B11 does it the other way: a hold first, one posting after the settlement.) The café's bank uses `instant_in` of R13. After 15 seconds without an answer the state is `unknown`, and `pacs.028` asks. The rail closes unknown references as in B3 §6.

**Charge:** only a credit reported by the café's bank leads from `WAITING` to `PAID`.

## 7. Failure list

| # | Injected | What must stay true |
|---|---|---|
| F1 | Two banks register the same key at the same moment | One wins, the other gets 409 |
| F2 | Crash of the directory in the middle of a confirmation | Old state or new state, nothing between |
| F3 | Lookups during the move, thousands per second | One account each |
| F4 | A payer reads the name, waits 5 minutes, confirms | New lookup, name shown again |
| F5 | The key moves between "name shown" and "yes" | Within 60 s: to the account shown. Later: F4 |
| F6 | The bank's answer comes after 10 s; confirmations get lost | As in B3; the till shows no false *paid* |
| F7 | Notification to the till lost, doubled, or 10 minutes late | The till asks its bank; one receipt |
| F8 | Two people pay the same code; one pays after the expiry | One keeps the coffee; the other gets the money back |
| F9 | A sticker of a stranger is glued over the café's | The code is valid. The *name* reveals it |
| F10 | A program looks up phone numbers in sequence | Stopped after a few |
| F11 | The directory is down | No new payments by key, and orders already confirmed continue |

## 8. Acceptance tests

All banks have enough money. Payers Ana, Beat and Dana have accounts at Bank A with 500.00 each. The café has `acc-luna` at Bank B and `acc-luna-c` at Bank C, both with 0.00. `@cafeluna` points to Bank B.

- **T1, keys.** `@CafeLuna`, ` @cafeluna ` and `@CAFELUNA` are one key. `@café1`, `@abcd` (four characters) and `cafeluna` are refused. 50 parallel registrations of one free key by two banks: exactly one 201. The same `Request-Id` again: 201 with the same id.
- **T2, evidence.** Block the key: `key_blocked`. Cancel it and let somebody else register it. The question "to which account did `@cafeluna` point on 13 January at 12:00:30?" still gets the old answer.
- **T3, the move, minute by minute.** 13 January 2027:

| Time | Event | Lookup answers |
|---|---|---|
| 12:10:00 | Bank C opens the move | Bank B |
| 12:10:20 | Ana scans the sticker | Bank B, valid until 12:11:20 |
| 12:10:40 | Beat scans the sticker | Bank B, valid until 12:11:40 |
| 12:10:45 | Bank B confirms | **Bank C** from this instant |
| 12:10:50 | Dana scans | Bank C |
| 12:10:55 | Dana confirms 12.00 | |
| 12:11:00 | Ana confirms 23.50: her lookup is still valid | |
| 12:11:41 | Beat confirms 40.00: refused, his lookup is too old | |
| 12:11:42 | Beat's app looks up again and shows the name again | Bank C |
| 12:11:50 | Beat confirms | |

Expected: `acc-luna` 23.50, `acc-luna-c` 52.00. Instant accounts: Bank A −75.50, Bank B +23.50, Bank C +52.00. No ledger entry has a time between 12:10:00 and 12:10:55. `valid_to` of the old row equals `valid_from` of the new one.

- **T4, the move under load.** 200 readers look up without pause while the key moves 100 times between B and C. Every lookup gets exactly one row. Then kill the directory between the two writes of a confirmation, 20 times. Afterwards this query returns nothing:

```sql
SELECT value_norm, valid_to
  FROM (SELECT value_norm, valid_to, end_reason,
               lead(valid_from) OVER (PARTITION BY value_norm ORDER BY valid_from) AS next_from
          FROM aliases) AS h
 WHERE end_reason = 'moved' AND next_from IS DISTINCT FROM valid_to;
```

- **T5, codes.** Your output for the two samples in 5.2 is identical, character by character. Change `23.50` to `28.50`: refused by the checksum. Refuse also: a code without field 26, one with another scheme only, one with currency 978, one with 600 characters. A code for `@cafe1una` with a correct checksum is **accepted**, and the app shows the name of its real holder.
- **T6, the good case.** With the constants of B3: name shown at 0.250 s; after "yes" at 5.000 s, final at 6.100, café credited at 6.400, till `PAID` at 6.500. The two entries of Bank A, one of the central bank, one of Bank B.
- **T7, the bad cases.** Account closed at the café's bank: `AC04`, Ana has her money at 6.400, the charge stays `WAITING`. Settled, but the confirmation to Bank A is lost: `unknown` at 20.300 s, 15 seconds after the debit, then `completed` by question. "Yes" tapped twice with the same `request_key`: one order.
- **T8, charges.** For a charge of 23.50:

| Arrives | Till |
|---|---|
| 23.50 with the reference | `PAID` |
| The same `uetr` again | No change |
| Another payment of 23.50 with the reference | Stays `PAID`; refund ordered, once, also if this notification is repeated |
| 23.00 with the reference | Stays `WAITING`; a person decides |
| 23.50 after the expiry | Stays `EXPIRED`; refund ordered |
| 23.50 without a reference (sticker) | A receipt without a charge, for the list "who was this?" |

- **T9, a charge that lives through a move.** The till shows a code at 12:10:30. Beat looks up at 12:10:50 and pays. The money arrives at **Bank C**, with a reference that Bank C has never seen. The till must become `PAID`. So the charge belongs to the till and not to a bank, and the till listens to both banks for as long as old codes can be paid.
- **T10, harvesting.** One payer asks for unknown keys. The first five get 404, the sixth in the same minute gets 429. After ten minutes, exactly one more is answered with 404. Another payer isn't affected. A customer who looks up and pays 200 times in a day never sees a 429.
- **T11, daily comparison.** Bank B's own list still contains `@cafeluna` after the move, because its process died before it stored the result. The comparison with the directory finds one key, class *only here*. Then change an account in Bank C's copy by hand: class *different account*, which is the dangerous one.
- **T12, random histories.** 200 seeds with 400 random steps each: lookups, confirmations after random pauses, moves opened, confirmed, refused and expired, answers of the payee's bank after 1, 2, 3 or 12 seconds. After each step: exactly one living row; the sum of all instant accounts and reservations is constant; every settled order went to the account in its resolution. A reference model did 27,988 lookups, 759 moves and 5,838 payments with 0 violations, and gave the money back in 1,866 cases of a late answer.

<details markdown="1">
<summary><strong>Expected results of the wrong ways</strong> (open after your own run)</summary>

**(a)** 50 × 2 = 100 lookups get "unknown key" per move. A simulation gave 100.5 on average. The failed payments aren't the worst part. In these two seconds the key is *free*, and a stranger may register it.

**(b)** On average about 14 payments per move, up to 43 in 1,000 simulated moves. An entry that was fetched at a random moment lives 30 more minutes on average, and 30 payments per hour make 15. It is slightly less, because after each expiry some time passes before the next payment fills the cache again. If Bank B has closed the account, they all fail. If not, they arrive where nobody looks any more.

A cache isn't forbidden. DICT allows it, within the limits that its answer states. Your 60 seconds of validity are a cache too, but one with a written promise and a name that the customer saw.

</details>

## 9. Operations

| Metric | Alert |
|---|---|
| Lookups: p99, share of `key_unknown` | p99 over 500 ms; share twice as high as last week |
| **Lookups without a following payment**, per bank | Harvesting, or an app that breaks after the scan |
| Open moves by age | 20 hours: call the old bank before the expiry |
| Differences in the daily comparison, by age | Any *different account*: at once |
| Time from the final settlement to `PAID` at the till | p99 over 2 s |
| `unknown` orders | Older than 1 minute |
| Refunds for second and late payments | A rise: the till shows codes too long |

**Runbook "customers say the money went to the old bank".** 1. Take the `uetr`, find the order and its resolution. 2. Was the lookup before the switch and less than 60 seconds old? Then everything is right, and the money lies at Bank B. 3. If not, compare the answer with `aliases` at that time. 4. Different? Some bank uses a copy: find it with `asked_by`. 5. Bank B transfers the money by a new payment. Nobody changes an entry.

**Deployment.** The directory is the only part that all payments need, so give it two instances and one primary database. Replicas may answer lookups only if you count their delay into the 60 seconds. Changes of the schema happen in two steps, since the service has no closing time (G15.8).

## 10. Security and compliance notes

- **A key is personal data**, and so is the answer. The bank uses it for this payment and keeps it as evidence, not for marketing. The app gets only the name to show.
- **Proof of ownership.** A mobile number needs a code sent to that phone, and a handle for a merchant needs the check of the company (B6). A move needs the consent of the holder at the old bank, otherwise a move is the best tool for stealing a shop's income.
- **Treat the scanned text as hostile input**: length first, then checksum, then fields. Never open an address from a code.
- **No signature in the code.** The checksum stops dirt, not a thief. The defence is the name from the directory, in large letters, before "yes".
- **Log lookups** with bank and pseudonym, and delete them after a fixed time.
- **Rules.** Real directories state who may ask, what is masked and what must be blocked. For Bre-B see C3.4 and C3.9.

## 11. The gap to production

| Missing | What it takes |
|---|---|
| Membership | Only participants reach a national rail and its directory: a licence, or a contract with a participant (C3.11, S2.3, G18.10). A lawyer in that country must confirm which one |
| The real formats | The scheme's QR profile (R5 §4 for Colombia), its message guidelines, certification tests |
| Scale | Millions of keys, answers in milliseconds, several sites that agree on *one* owner per key (G22.6) |
| Claims | The process for reassigned numbers, disputes between holders, deceased customers |
| Fraud | Risk score before "yes", blocking across all banks, a contact at each bank (G6.13) |
| Merchants | Onboarding, fees, statements, a till that shop staff understand |
| People | Day and night. An instant system has no Monday morning on which errors are repaired |

## Hints

<details markdown="1">
<summary><strong>1 · The switch in one step</strong></summary>

One database transaction with three writes, in this order: the move from `open` to `confirmed`, guarded by its status and expiry; the old row to `cancelled` with `valid_to = now()`; the new row with `valid_from = now()`. In PostgreSQL, `now()` is the start of the transaction, so both times are equal without any effort. The old row must be ended before the new one is inserted, because the unique index is checked at once.

</details>

<details markdown="1">
<summary><strong>2 · T4 finds lookups with no row</strong></summary>

Look for `FOR SHARE` or `FOR UPDATE` in the lookup. Under Read Committed, such a query waits for the switch, checks its condition again on the changed old row, and drops it, since it is now `cancelled`. The new row wasn't in the snapshot of the query. Result: nothing. A plain `SELECT` sees the state before or after, and is never empty. A lookup doesn't change anything, so it needs no lock.

</details>

<details markdown="1">
<summary><strong>3 · The refund is sent twice</strong></summary>

The order for the refund and the row in `till_receipts` belong to one transaction, and `refund_of` is unique. A repeated notification then hits the primary key of the receipt before it can order anything.

</details>

<details markdown="1">
<summary><strong>4 · T10 blocks honest customers</strong></summary>

Give the point back when the *order* is sent (`POST /resolutions/{id}/sent`) and not when it is settled. Give it back once per lookup. The upper limit stays 100.

</details>

## Decisions to write down

1. How long is a lookup valid? Compare 10 seconds, 60 seconds and 10 minutes for the payer, for the café that moves, and for Bank B that must keep an account open.
2. The old bank loses a customer by confirming. What stops it from being slow, and who should decide after 24 hours?
3. The directory is down on Saturday at noon. Would you let banks pay by an old answer? Up to which amount?

🎯 **Interview sentence:** "Moving a key is one database transaction that ends the old row and starts the new one at the same instant. Payments carry the lookup that the customer saw, valid for 60 seconds. So a key never points nowhere, never to two accounts, and nobody pays an account whose name they haven't seen."

## Sources

- [Banco Central do Brasil, DICT API](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/API-DICT.html): claim states, who opens and confirms, what confirmation and completion do, error codes for a held key, points for lookups, cache. Page read, version 2.13.0. That the key has no entry between confirmation and completion is inferred from the text of the two operations.
- [Banco de la República, circular DSP-465 of 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf): *portabilidad* and its missing specification (annex 1).
- [PostgreSQL, transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html): how a locking `SELECT` checks its condition again. Page read.
- [EMVCo, QR codes](https://www.emvco.com/emv-technologies/qr-codes/): the format; details and sources in R5.
- Banks, keys, times and limits are invented, except the points of DICT. The codes, the random histories and the two numbers for the wrong ways were calculated with a reference model.

Checked on 23 December 2026.
