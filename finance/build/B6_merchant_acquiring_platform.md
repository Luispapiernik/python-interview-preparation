# B6 — Merchant acquiring platform

> You build the platform behind the gateway: it accepts merchants, charges fees, claims their sales, pays them out and survives their disputes. You prove for each merchant and each day that no Rappen was invented or lost.

**Level:** project, stage 4 · **Needs:** B5, G9.8, G14.7, G8.6 · **Look up:** R1, R7, R13, R14

---

## The task in one page

B5 ends when a sale is captured. For the merchant the interesting part begins there: how much do I get, when, and why is it less than I sold? Acme Pay must answer this for every merchant on every evening.

**The invariant that decides "done"**, per merchant, after every single event:

```text
 sales - refunds - disputes - fees + losses taken over
     =  paid out + payouts in transit + pending + reserve + available
```

The left side comes from the business tables (sales, refunds, disputes, fee lines). The right side comes from the ledger and the payout table. **Never calculate both sides from the same source.** Otherwise you prove that a number equals itself.

Work as in `practice/00_PRACTICE_SYSTEM.md` §2. Predict first: *if each evening pays out everything that was sold on that day, how much of its own money does Acme need on Monday evening of the golden week (section 8)?*

| Step | You build | Done when |
|---|---|---|
| 1 | Onboarding, terms with dates, two capabilities | T1, T2 |
| 2 | **The wrong way:** one column `balance`, paid out every evening. Play the golden week, keep the numbers | You can say who loses what on Thursday |
| 3 | Fees, pending, reserve, available, refunds | T3, T4, T5 |
| 4 | Clearing file, settlement report, batches | T6 |
| 5 | Payout run with all states | T7, T8 |
| 6 | Disputes, a merchant that fails | T9, T10 |
| 7 | Random histories, then sabotage | T11, T12 |

**What you start from:** the ledger of B1, the catalogue of R1 section 17, the machines of R13, the events of B5. If you follow `workshop/05_pypay_capstone.md`, this project takes the place of its domain core and pipeline (B1 and B5 cover the rest of them). Keep its last two parts, deployment and operation, and run them on this platform.

## 1. The real system

Acme Pay is a **payment facilitator**: it has one contract with an acquirer, Bank B, and contracts of its own with thousands of small merchants (G8.5, G20.2). An acquirer with direct merchants needs the same components.

```text
 WHO DOES WHAT

 Café Luna      Acme Pay (you)                                Bank B            Bank A
 Möbel Nord                                                   (acquirer)        (our bank)
 ─────────      ──────────────────────────────────────        ──────────        ──────────
 applies        checks, decides, sets terms
 sells          records the sale, takes the fee      ──────▶  claims it from
                keeps pending, reserve, available             the scheme
                matches report and bank credit       ◀──────  reports, pays ──▶ holds the money
 gets money     orders payouts                       ───────────────────────▶   executes them
 is disputed    takes the money back, sends evidence ◀─────▶  passes disputes
```

Public documentation shows the same parts. Stripe has `pending` and `available` balances, moves each amount at its own `available_on` time, and can add a reserve balance that can't be paid out during the hold period. In the United States a card sale of Monday is available on Wednesday. For Switzerland the page lists 7 calendar days for new accounts and 3 business days later. Adyen's settlement report has one line per event, with types such as `Settled`, `Refunded`, `Chargeback`, `ChargebackReversed`, `ReserveAdjustment`, `MerchantPayout`, `BankInstructionReturned`, and `Balancetransfer` for batches that are negative and move into the next one. Your data model needs a place for each of these words.

## 2. Simplifications

| Here | In reality |
|---|---|
| CHF only, one acquirer, one bank | Several of each; currency conversion (G9.11) |
| Checks are stubs that return `pass`, `fail`, `unclear` | Registers, list screening, document checks (B13, G18.1) |
| Terminals and card data stay in B4 and B5 | Terminal logistics, certification (G10.8) |
| One simulator answers for the acquirer and our bank | Two contracts, two file formats |
| Matching is simple: the report is honest | B7 receives dishonest ones |
| No VAT and no withholding | F1 and F3 in R1; G14.10 |
| Reserve of 7 days | Often months (G8.6) |

## 3. The two flows

**Information:**

```text
 Merchant        Acme Pay                   Bank B                  Bank A
    │ application    │                         │                       │
    │───────────────▶│ checks, decision        │                       │
    │◀─ terms, keys ─│── register merchant ───▶│                       │
    │ sales (B5)     │                         │                       │
    │───────────────▶│── clearing file ───────▶│ 23:00                 │
    │                │◀─ accepted, rejected ───│                       │
    │                │◀─ settlement report ────│ next business day     │
    │                │◀─ "credited 2,321.80" ──────────────────────────│
    │                │── payout order ────────────────────────────────▶│
    │◀─ statement ───│◀─ executed, rejected, returned ─────────────────│
    │                │◀─ dispute ──────────────│                       │
    │── evidence ───▶│────────────────────────▶│                       │
```

**Money**, for Monday's sales of 2,350.00:

```text
 Tue   Bank B            -- 2,321.80 -->  Acme's account for customer money at Bank A
 Wed   Acme's account    --   304.75 -->  Café Luna's bank
       Acme's account    -- 1,770.00 -->  Möbel Nord's bank
 Thu   nothing moves; Bank B will keep 515.00 of the next batches for a dispute
```

Notice Thursday. The dispute reaches the books at once and the bank account later. For some days the account looks richer than it is.

## 4. Data model and postings

### 4.1 Tables

Take `merchants` from B5, `merchant_checks`, `merchant_decisions` and `merchant_capabilities` from G12.4 §8, `merchant_terms` and `reserve_item` from G8.6 §8, `settlement_batches` and `settlement_items` from G14.7 §6. (G14.7 prints them for SQLite, so translate the types. G8.6 calls the merchant table `merchant`.) The examples below use readable names in place of ids. New here:

```sql
ALTER TABLE merchants
  ADD COLUMN status          text NOT NULL DEFAULT 'applied',   -- machine `merchant` of R13
  ADD COLUMN registration_no text UNIQUE,         -- from the company register
  ADD COLUMN acquirer_no     text UNIQUE;         -- 'LUNA01', from step 3 of the activation

ALTER TABLE merchant_terms                        -- G8.6 has delay and reserve, here come the prices
  ADD COLUMN fee_bp            int     NOT NULL,  -- 150 = 1.50%
  ADD COLUMN fee_fixed_minor   bigint  NOT NULL DEFAULT 0,
  ADD COLUMN refund_returns_fee boolean NOT NULL DEFAULT false,
  ADD COLUMN dispute_fee_minor bigint  NOT NULL,
  ADD COLUMN minimum_minor     bigint  NOT NULL DEFAULT 0;      -- smallest payout

CREATE TABLE clearing_records (                   -- what we send; G9.4 shows the receiver's table
  operation       text   PRIMARY KEY,             -- 'V1/c1', 'V1/r1'
  file_number     bigint NOT NULL,
  transaction_id  uuid   NOT NULL UNIQUE REFERENCES transactions (id),
  amount_minor    bigint NOT NULL CHECK (amount_minor > 0),
  status          text   NOT NULL CHECK (status IN ('sent', 'accepted', 'rejected')),
  arn             text   UNIQUE,                  -- the scheme's number, comes with the answer
  reason          text
);

CREATE TABLE fee_lines (                          -- one per calculation, never changed
  id              uuid   PRIMARY KEY,
  merchant_id     bigint NOT NULL REFERENCES merchants (id),
  cause           text   NOT NULL UNIQUE,         -- 'sale:V1', 'refund:RF1', 'chargeback:CB1:fee'
  amount_minor    bigint NOT NULL,                -- negative: fee given back
  basis_minor     bigint NOT NULL,
  rate_bp         int    NOT NULL,
  fixed_minor     bigint NOT NULL,
  terms_from      date   NOT NULL                 -- the version of the contract that was used
);

CREATE TABLE payout_accounts (
  id              uuid   PRIMARY KEY,
  merchant_id     bigint NOT NULL REFERENCES merchants (id),
  iban            text   NOT NULL,
  holder_name     text   NOT NULL,
  proof           text   NOT NULL,                -- how we know that it belongs to the merchant
  usable_from     date   NOT NULL,                -- change date + 2 business days
  replaced_at     timestamptz
);
CREATE UNIQUE INDEX one_current_account ON payout_accounts (merchant_id)
  WHERE replaced_at IS NULL;

CREATE TABLE payouts (
  id              uuid   PRIMARY KEY,
  merchant_id     bigint NOT NULL REFERENCES merchants (id),
  business_date   date   NOT NULL,
  account_id      uuid   NOT NULL REFERENCES payout_accounts (id),
  amount_minor    bigint NOT NULL CHECK (amount_minor > 0),
  status          text   NOT NULL,                -- machine `payout` of R13
  UNIQUE (merchant_id, business_date)             -- the run may start twice
);

CREATE TABLE payout_lines (                       -- why this amount: the merchant's statement
  payout_id       uuid   NOT NULL REFERENCES payouts (id),
  transaction_id  uuid   NOT NULL REFERENCES transactions (id),
  amount_minor    bigint NOT NULL,
  PRIMARY KEY (payout_id, transaction_id)
);

CREATE TABLE disputes (
  case_id         text   PRIMARY KEY,             -- the acquirer's id: the same case opens once
  payment_id      text   REFERENCES payment_intents (id),  -- NULL: not found, but the clock runs
  amount_minor    bigint NOT NULL CHECK (amount_minor > 0),
  reason          text   NOT NULL,                -- own reasons of R7 section 4.4
  status          text   NOT NULL,                -- machine `dispute` of R13
  outcome         text   CHECK (outcome IN ('won', 'lost')),
  answer_by       date   NOT NULL,                -- partner's deadline minus our buffer
  opened_on       date   NOT NULL
);
```

⚠️ Don't write `CHECK (refunded + disputed <= captured)`. It looks right, and it fails on the day when a customer disputes a sale that was already refunded. The acquirer takes the money anyway, so the event must be stored. The limit belongs to *your own* action: refuse the **refund** that would exceed it.

### 4.2 Accounts

B5 books on one account, `merchant:<id>`. From now on each merchant has three: `merchant:<id>:pending`, `:available` and `:reserve`. The postings of B5 stay the same apart from this. In the rules of R1 section 17, replace `merchant:*` by `merchant:*:pending` for `card_sale` and `reserve_held`, and by `merchant:*:available` everywhere else.

### 4.3 The entry for every event

| Event | Kind, key | R1 | Debit → credit |
|---|---|---|---|
| Sale captured | `card_sale`, `sale:<capture id>` | M1 | acquirer → pending, fee income |
| Reserve held | `reserve_held`, `reserve:<id>` | M9 | pending → reserve |
| Due date reached | `funds_available`, `available:<id>` | M6 | pending → available |
| Refund | `refund`, `refund:<id>` | M7, M8 | available, perhaps fee income → acquirer |
| Refund refused by the acquirer | `refund_failed`, `refund:<id>:failed` | M13 | acquirer → available, perhaps fee income |
| Batch credited | `settlement`, `batch:<id>` | M2 | bank, acquirer's fee → acquirer |
| Reserve released, one per item, so per merchant and sales day (G8.6 §8) | `reserve_released`, `reserve-release:<merchant>:<sales date>` | M9 | reserve → available |
| Payout ordered, executed, rejected, returned | `payout_…`, `payout:<id>…` | P1 to P4 | available → in transit → bank, and back |
| Dispute opened | `chargeback`, `dispute_fee_cost`, `dispute_fee` | D1 to D3 | three entries |
| Dispute won | `chargeback_won` | D4 | acquirer → available |
| Merchant fails | `reserve_used`, `merchant_write_off`, `own_funds_in` | D5 to D7 | see T10 |

The sale of Möbel Nord, CHF 2,000.00 at 1.50% with a reserve of 10%. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 2,000.00 | |
| `merchant:moebel-nord:pending` | | 1,970.00 |
| `income:merchant-fees` | | 30.00 |

| Account | Debit | Credit |
|---|---|---|
| `merchant:moebel-nord:pending` | 200.00 | |
| `merchant:moebel-nord:reserve` | | 200.00 |

The dispute over 500.00 of this sale, three transactions in one database transaction. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:moebel-nord:available` | 500.00 | |
| `receivable:acquirer` | | 500.00 |

| Account | Debit | Credit |
|---|---|---|
| `expense:dispute-fees` | 15.00 | |
| `receivable:acquirer` | | 15.00 |

| Account | Debit | Credit |
|---|---|---|
| `merchant:moebel-nord:available` | 20.00 | |
| `income:dispute-fees` | | 20.00 |

### 4.4 Rules for amounts

1. Percentages are in basis points. Amounts are integers in Rappen and rounded **half up**: `(amount * bp + 5_000) // 10_000`. Several captures of one payment follow the cumulative rule of B5 §4.
2. If the contract returns the fee on refunds, return `fee still held × refund / amount not yet refunded`. The last refund then closes the fee at exactly zero (G14.10).
3. The payable date is the sale date plus *n* business days. The release date of a reserve is the sale date plus *n* calendar days.
4. A refund needs cover: `available + pending ≥ amount`. A chargeback needs none. It is booked even if the balance becomes negative.
5. Each evening, in this order: due amounts to available, reserves to available, then the payouts.

## 5. Interfaces

### 5.1 For merchants

| Request | Success | Refusals |
|---|---|---|
| `POST /v1/merchants` with the application | `201`, state `applied` | `409` same registration number |
| `GET /v1/merchants/{id}` | State, capabilities, open requirements | `404` |
| `PUT …/{id}/payout-account` | `202`, with `usable_from` | `403` without a second factor |
| `GET …/{id}/balance` | Below | |
| `GET /v1/payouts/{id}/statement` | Below | |
| `POST /v1/disputes/{case_id}/evidence` | `202`, state `in_review` | `409` after the deadline |
| `POST /v1/disputes/{case_id}/accept` | `200`, state `lost` | `409` not open |

Refunds stay at the endpoint of B5. This platform adds two answers: `409 insufficient_balance` and `409 amount_disputed`. Errors, headers and `amount_minor` as in B5 §5.

```json
{"merchant": "cafe-luna", "currency": "CHF", "as_of": "2026-12-16T18:00:00Z",
 "pending_minor": 8175, "available_minor": 0, "reserve_minor": 0, "in_transit_minor": 30475,
 "next_payable": [{"date": "2026-12-18", "amount_minor": 8175}]}
```

```json
{"payout": "cafe-luna:2026-12-16", "amount_minor": 30475, "status": "executed",
 "lines": [{"type": "sale", "id": "V1", "gross_minor": 10000, "fee_minor": -150, "net_minor": 9850},
           {"type": "sale", "id": "V2", "gross_minor": 25000, "fee_minor": -375, "net_minor": 24625},
           {"type": "refund", "id": "RF1", "gross_minor": -4000, "fee_minor": 0, "net_minor": -4000}]}
```

### 5.2 The clearing file

It replaces the simple daily batch of B5. One line per operation, sent at 23:00 local time. The operation is the payment id plus `/c1`, `/c2` for captures and `/r1` for refunds, because one payment can have several. `H` has sender, number, day and currency. `S` is a sale, `R` a refund: reference, merchant number, category, amount in Rappen, approval code, day. `T` has the count, the sum of the sales and the sum of the refunds.

```text
H|ACME|000041|2026-12-14|CHF
S|V1/c1|LUNA01|5812|10000|K11111|2026-12-14
S|V2/c1|LUNA01|5812|25000|K22222|2026-12-14
S|V3/c1|NORD01|5712|200000|K33333|2026-12-14
T|3|235000|0
```

The acquirer answers with a file of the same number: `A|V1/c1|<ARN>` for accepted, `J|V1/c1|<reason>` for rejected. Accepted plus rejected must equal sent.

### 5.3 The settlement report

```text
batch,reference,kind,gross_minor,fee_minor,net_minor,settlement_date
ACQ-0041,V1/c1,sale,10000,120,9880,2026-12-15
ACQ-0041,V2/c1,sale,25000,300,24700,2026-12-15
ACQ-0041,V3/c1,sale,200000,2400,197600,2026-12-15
ACQ-0041,TOTAL,3,235000,2820,232180,2026-12-15
```

`kind` is `sale`, `refund`, `chargeback` or `chargeback_won`. The fee is a cost if positive, and `net = gross − fee`. In the line `TOTAL`, the column `kind` holds the number of lines. Of the bank statement you only need amount, date and the text `ACQ-0041`. A batch whose net isn't above zero isn't closed: its lines wait for the next one. B7 uses the same format.

### 5.4 Python ports and events

```python
from datetime import date
from typing import Literal, Protocol

Answer = Literal["executed", "rejected", "not_found", "in_progress"]


class PayoutBank(Protocol):
    def send(self, reference: str, iban: str, amount_minor: int, currency: str) -> None: ...
    def status(self, reference: str) -> Answer: ...            # the only way out of `unknown`


class Acquirer(Protocol):
    def register(self, merchant: str, mcc: str, descriptor: str, key: str) -> str: ...
    def send_file(self, number: int, content: bytes) -> None: ...
    def send_evidence(self, case_id: str, document: str, key: str) -> None: ...


class Calendar(Protocol):
    def add_business_days(self, day: date, count: int) -> date: ...
```

Answers don't come back through these calls. The simulator delivers files and messages to one function of yours, `on_message(name: str, content: bytes)`: the answer to a clearing file, the settlement report, answers and lines of the bank, and two messages about disputes:

```json
{"case": "CB1", "reference": "V3/c1", "amount_minor": 50000, "reason": "not_received",
 "answer_by": "2027-01-07"}
```

```json
{"case": "CB1", "outcome": "won"}
```

Our buffer is 7 calendar days, so the merchant's `answer_by` is 31 December.

| Direction | Events (envelope of R13 section 4.2) |
|---|---|
| In | `payment.captured`, `refund.pending` from B5; dispute messages, files and bank lines from the partners |
| Out | `merchant.active`, `merchant.suspended`, `payout.created`, `payout.executed`, `payout.returned`, `payout.unknown`, `dispute.open`, `dispute.won`, `dispute.lost`, `batch.reconciled` |

```json
{"type": "dispute.open", "version": 1, "subject": "CB1", "sequence": 1,
 "occurred_at": "2026-12-17T08:05:00Z",
 "data": {"merchant_id": "moebel-nord", "payment_id": "V3", "amount_minor": 50000,
          "currency": "CHF", "reason": "not_received", "answer_by": "2026-12-31"}}
```

## 6. State machines

Copy `merchant`, `refund`, `payout`, `dispute` and `batch` from R13. Four additions:

| Topic | Rule |
|---|---|
| **Two capabilities** | `payments` and `payouts` are switched separately (G12.4). `suspended` stops sales. Whether it stops payouts is a decision of its own |
| **`unknown` payout** | The amount stays in `payout:in-transit`. Only `status` or a bank line leads out. Never a second order |
| **Returned payout** | The money goes back to `available`, and `payouts` is switched off until a new account is usable |
| **`closing`** | No sales, but refunds, disputes and reserves continue until the last dispute period is over |

Onboarding is a saga of the six activation steps in G12.4 §7. Each step has its own key. The state is `active` only when all six are done.

## 7. Failure list

| # | Injected | What must stay true |
|---|---|---|
| F1 | Crash after each commit of the evening run; run started twice at the same time | One payout per merchant and day; no release twice |
| F2 | The bank doesn't answer a payout order | `unknown`, money in transit, no second order |
| F3 | A payout is returned four days later | Balance restored, no payout to the old account |
| F4 | Refund and payout run at the same moment | The payout never exceeds `available` at the moment of posting |
| F5 | The dispute message arrives twice, or before the capture event | One case; an unknown payment goes to a work list on the same day |
| F6 | Two of 500 clearing records are rejected | They stay in the receivable, with owner and deadline |
| F7 | The merchant changes its bank account, then a large payout is due | Nothing goes to the new account before `usable_from` |
| F8 | New terms start on a date | Old sales keep the old fee and the old reserve |
| F9 | A merchant closes with open disputes | The loss is visible, approved by a person and covered with own money |

## 8. Acceptance tests

**Terms.** Café Luna: 1.50%, fee kept on refunds, no reserve. Möbel Nord: the same, with a reserve of 10% for 7 calendar days. Both: payable after 2 business days, no minimum, dispute fee CHF 20.00. The acquirer charges 1.20% per sale line and CHF 15.00 per dispute, and pays on the next business day. 25 December is a holiday.

- **T1, onboarding.** Use the five applicants of G12.4 §6 and expect its five outcomes. Then let step 3 (registration at the acquirer) time out and repeat it: one merchant number, state still `in_review`. A sale before `active` gives `409`.
- **T2, capabilities.** With `payments` on and `payouts` off, sales are booked and become available, and the evening run creates nothing. No payout row exists whose merchant had `payouts` off at that moment.
- **T3, fees.** 83.00 → 1.25, because 1.245 is rounded half up. 1.00 → 0.02. A sale of 10.00 has a fee of 0.15. Refund it in ten parts of 1.00 with returned fees: the ten parts add up to exactly 0.15.
- **T4, the golden week.** Event by event:

| Day | Events, then the evening run |
|---|---|
| Mon 14 | Café Luna sells V1 100.00 and V2 250.00. Möbel Nord sells V3 2,000.00 |
| Tue 15 | Batch ACQ-0041 arrives. Refund RF1: 40.00 of V1 |
| Wed 16 | Café Luna sells V4 83.00. Two payouts are ordered; during the night the bank executes both |
| Thu 17 | Batch ACQ-0042 (V4 and RF1) arrives. The café's payout is **returned**, account closed; it sends a new account, usable from Monday. Dispute CB1: 500.00 of V3 |
| Fri 18 | Nothing new |
| Mon 21 | CB1 is won. The reserve of V3 is released |

Expected after each evening run. "Net" is sales − refunds − disputes − fees, and must equal the sum of the last five columns:

| Day | Merchant | Net | Paid | In transit | Pending | Reserve | Available |
|---|---|---|---|---|---|---|---|
| Mon | Luna | 344.75 | 0.00 | 0.00 | 344.75 | 0.00 | 0.00 |
| Mon | Nord | 1,970.00 | 0.00 | 0.00 | 1,770.00 | 200.00 | 0.00 |
| Tue | Luna | 304.75 | 0.00 | 0.00 | 344.75 | 0.00 | −40.00 |
| Wed | Luna | 386.50 | 0.00 | 304.75 | 81.75 | 0.00 | 0.00 |
| Wed | Nord | 1,970.00 | 0.00 | 1,770.00 | 0.00 | 200.00 | 0.00 |
| Thu | Luna | 386.50 | 0.00 | 0.00 | 81.75 | 0.00 | 304.75 |
| Thu | Nord | 1,450.00 | 1,770.00 | 0.00 | 0.00 | 200.00 | −520.00 |
| Fri | Luna | 386.50 | 0.00 | 0.00 | 0.00 | 0.00 | 386.50 |
| Mon 21 | Luna | 386.50 | 0.00 | 386.50 | 0.00 | 0.00 | 0.00 |
| Mon 21 | Nord | 1,950.00 | 1,770.00 | 180.00 | 0.00 | 0.00 | 0.00 |

When the bank has executed the last two payouts: `bank:customer-funds` 27.30, `receivable:acquirer` −15.00, all merchant accounts and `payout:in-transit` 0.00. Acme's result is 36.50 + 20.00 − 29.20 − 15.00 = 12.30, and 27.30 − 15.00 = 12.30.

- **T5, refunds.** For V1 after RF1: another 60.01 is refused, 60.00 is accepted. While 500.00 of V3 are disputed, a refund of 1,500.01 is refused with `amount_disputed`, before anybody looks at the balance.
- **T6, clearing.** Change one digit in a line of the report: the whole file is refused, and nothing is booked. The same file twice changes nothing. After ACQ-0042, `settlement_items` contains V1 to V4 and RF1 once each, and the receivable is −515.00: the open dispute with its fee.
- **T7, payout states.** One test for each cell of the machine `payout`. After `timeout`, start the run again: no new order. `not_found` allows a new attempt with the *same* reference only.
- **T8, concurrency.** Available 100.00, pending 0.00. Start 20 refunds of 10.00 and two payout runs together, 100 rounds. Each round ends with refunds + payout = 100.00, at most one payout, and never a negative balance.
- **T9, disputes.** Case twice: one set of entries. Refunded sale, then chargeback for the full amount: booked, balance negative. Nobody acts until `answer_by`: `lost`, plus an alert. Won, then second chargeback: a new posting with a new key.
- **T10, failure of a merchant.** Only V3 exists. It is paid out on Wednesday, and on Thursday the full 2,000.00 are disputed. Available: −2,020.00. Use the reserve: −1,820.00. A person approves the loss. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:merchant-losses` | 1,820.00 | |
| `merchant:moebel-nord:available` | | 1,820.00 |

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 1,820.00 | |
| `bank:operating` | | 1,820.00 |

The invariant: 2,000 − 2,000 − 50 + 1,820 = 1,770 = paid out.

- **T11, random histories.** 60 seeds, each with four merchants of different terms and 40 days with 3 to 12 random events: sales, partial refunds, disputes, wins, and every payout outcome. Check the invariant after each event, for each merchant. A reference model generated 17,861 events: 0 violations, 834 refused refunds, and 73 sales in which refunds plus disputes exceeded the sale. If your run has no such sale, your generator is too kind.
- **T12, sabotage.** Remove or double one posting at a time, and also raise the fee rate by 0.10 percentage points. Predict which errors the invariant finds.

<details markdown="1">
<summary><strong>Expected results of the sabotage</strong> (open after your own run)</summary>

100 random histories of 20 days per row. The number says in how many of them the test turned red.

| Sabotage | Invariant alone | With the item checks below |
|---|---|---|
| Refund, dispute fee or win not posted | 100 | 100 |
| Payout posted twice | 100 | 100 |
| Returned payout not posted | 35 | 35 |
| Reserve never released, or released twice | **0** | 86 |
| Due amounts never made available, or twice | **0** | 100 |
| A won dispute credited to the reserve | **0** | 100 |
| Fee rate wrong | **0** | **0** |

The famous invariant is blind to errors *between* the merchant's own accounts, because its right side is a sum. Möbel Nord could wait for its reserve for ever, and the proof would stay green. So add two checks per merchant:

- `:reserve` = sum of `held − used − released` over `reserve_item`, and no item is overdue;
- `:pending` = sum of the amounts that aren't due yet.

(35 and 86 instead of 100: not every short history contains such an event.) A wrong price is invisible to all three, because it is wrong everywhere in the same way. Only a comparison with the contract finds it: T3 and T4 with numbers calculated by hand.

**The wrong way of step 2:** on Monday evening Acme pays out 344.75 + 1,970.00 = 2,314.75 and has received nothing. That is a loan to two merchants, with Acme's own money or, worse, with the money of others. On Thursday Möbel Nord owes 520.00, and there is no reserve to take it from.

</details>

## 9. Operations

| Metric | Alert |
|---|---|
| Difference of the invariant, per merchant | Anything but zero: stop the payout run |
| Payouts sent by the agreed hour; amount compared with the forecast | Missing, or 30% away from the forecast |
| Age of the oldest `unknown` payout | 1 hour |
| **Sum of negative merchant balances**, and how many | Daily, never netted with the positive ones (R1 section 16, rule 8) |
| Exposure per merchant against its limit (G8.6) | Above 100% |
| Sales captured but in no accepted clearing record | Older than one business day |
| Dispute cases without a decision | 3 days before `answer_by` |

**Cover of customer money**, every morning before margin is moved out (M10): bank balance + receivable *if it is negative* ≥ everything owed to merchants. On Thursday evening of the golden week: 593.80 − 515.00 = 78.80, against 304.75 + 81.75 + 200.00 = 586.50. The account alone looks fine. In truth 507.70 are missing, and Acme must put them in (D7).

**Runbook "a payout is wrong".** 1. Switch off the run, not the sales. 2. Which merchants, since when? Compare `payout_lines` with the ledger. 3. Paid too little: pay the difference today. Paid too much: agree on set-off with the merchant. 4. Correct with a reversal and a replacement (E1, E2), never with an `UPDATE`.

**Deployment.** The evening run is a job with a lease and one database transaction per merchant, so one broken merchant doesn't stop the others. Deploy never between cut-off and the end of the run. A change of the fee code first runs beside the old one on last month's sales, and every different Rappen is explained.

## 10. Security and compliance notes

| Data or action | Rule |
|---|---|
| Identity documents of owners | Separate store, few readers, access log, deletion date (G18.7) |
| Payout account | The favourite target of thieves: second factor, message to the *old* contact, waiting period (R14, PAY-04) |
| Card numbers | None here. B5 gives you a payment id and, at most, the last four digits |
| Evidence for disputes | Contains customers' names and addresses: send only what the reason needs |
| Write-off, manual release of a reserve, early payout | Two people (R14, REC-04) |
| Merchants' money | Separate account; in many countries a legal duty (G18.9) |
| Suspicion of money laundering | Hold the payout, tell the compliance team, don't tell the merchant the reason (G18.2) |

## 11. The gap to production

| Missing | What it takes |
|---|---|
| Role | As a facilitator: an acquirer that sponsors you, registration with the schemes, and in most countries a licence or a registration for handling other people's money. A lawyer in that country must confirm this (G8.5, G18.10; Colombia C4.5, Switzerland S5.6) |
| Contracts | Merchant terms with reserve, set-off and termination that hold in an insolvency |
| Partners | The acquirer's file formats and certification, a bank that accepts customer-money accounts |
| Risk | Real registers and list screening, monitoring of merchants, and capital for the losses of T10 |
| Tax | VAT on fees, withholdings, invoices per country |
| Control | Independent reconciliation (B7), an audit of the separation of funds |
| People | Underwriting, dispute team, finance operations, merchant support, someone on call on payout days |

## Hints

<details markdown="1">
<summary><strong>1 · Where to begin</strong></summary>

Write the golden week as a list of events and the expected table as data. Then write one function `bridge(merchant)` that returns the ten numbers. You will call it after every event in every test. Only then write the first posting.

</details>

<details markdown="1">
<summary><strong>2 · The payout and the refund collide (T8)</strong></summary>

Both change `:available`. Lock one row per merchant, for example in `merchants`, with `SELECT … FOR UPDATE`, as the *first* statement of both transactions. Read the balance after the lock and not before. G14.4 compares this with other ways.

</details>

<details markdown="1">
<summary><strong>3 · The lines of a payout don't add up to its amount</strong></summary>

A payout is "everything in `:available`", not "the sales of day X". So its lines are all entries on `:available` since the last payout: due sales, refunds, dispute entries, releases, returned payouts. If their sum differs from the amount, you have an entry that isn't in any statement, and a merchant who will call.

</details>

<details markdown="1">
<summary><strong>4 · T11 fails rarely</strong></summary>

Print the last event and the ten numbers before and after it. Frequent causes: the fee of a refund calculated from the original amount; a win of a dispute that also gives back the dispute fee; a rejected payout that is still counted as in transit.

</details>

## Decisions to write down

1. Do you pay on the agreed date, or only after the acquirer has paid? Who carries the risk in each case?
2. When available is negative, do you take the reserve at once or wait for new sales? What does the contract have to say?
3. Would you refund the fee on refunds? Calculate it for a shop with 20% returns.

🎯 **Interview sentence:** "I prove per merchant that net sales equal payouts plus balances, with both sides from different sources. Then I sabotaged my own code and learned that this proof can't see a reserve that is never released, so I also check the items behind each balance."

## Sources

- [Stripe, balances and settlement time](https://docs.stripe.com/payments/balances): pending, available, `available_on`, reserve balance, days per country. Page read.
- [Adyen, settlement details report](https://docs.adyen.com/reporting/settlement-reconciliation/transaction-level/settlement-details-report): line types, batch number, transfers between batches. Page read.
- [Visa, payment facilitator model](https://usa.visa.com/dam/VCOM/global/support-legal/documents/visa-payment-facilitator-model.pdf): the role between acquirer and merchant. Read as a search summary for G8.5.
- Merchants, terms, files and amounts are invented. The golden week, T10 and T11 and the sabotage table come from a reference model that was run.

Checked on 22 December 2026.
