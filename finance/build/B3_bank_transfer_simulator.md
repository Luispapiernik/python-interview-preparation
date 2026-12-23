# B3 — Bank-transfer simulator

> After this project you can send the same CHF 100 over a gross-settlement system, a batch clearing house and an instant rail, say to the millisecond when it was final on each, and show what happens on each when a bank runs out of money.

**Level:** project, stage 2 · **Needs:** B1, G6.7, G5.4 · **Look up:** R1, R3, R7, R13

---

**What you build:** four banks with their own ledgers, a central bank, three rails and a network that loses messages, all driven by one simulated clock. You write all code. This page fixes the rules, the constants and the expected results, so two correct solutions give the same timeline.

## 1. The real system

Many countries run three kinds of rail for transfers between accounts, and all three usually settle on accounts at the central bank.

| | Gross settlement (G6.3) | Batch clearing house (G6.4) | Instant rail (G6.7) |
|---|---|---|---|
| Examples | T2, Fedwire, SIC (RTGS service) | ACH in the US, Bacs, STEP2 | TIPS, FedNow, SIC (IP service) |
| Unit | One payment | A file | One payment |
| Settlement here | Each payment, at once | Net position per cycle | Each payment, at once |
| No money | The payment waits in a queue | The cycle is in danger | The payment is refused |
| Open | Business days | Business days | Always |

The Swiss system SIC is a useful model, because its public disclosure report describes two of the three. Both services settle gross, in central-bank money, and each bank has one settlement account per service. In the RTGS service, a payment without cover stays in a wait file, and what is left at the end of the day is deleted. The IP service first reserves the amount, then asks the payee's bank, and settles after a yes. In principle this takes at most ten seconds; if it takes too long, the payment is cancelled.

```text
             customers              customers
                 |                      |
             +--------+             +--------+
             | Bank A |             | Bank B |          (and Banks C and D)
             +--------+             +--------+
              |  |  |                |  |  |
              |  |  +--- RTGS -------+  |  |           messages
              |  +------ ACH -----------+  |
              +--------- instant ----------+
                           |
              +--------------------------+
              | central bank: accounts   |             money
              +--------------------------+
```

## 2. Simplifications

- One currency, one calendar: Monday to Friday, closed on 1 and 2 January 2027.
- Every bank is a direct participant. No fees, no fraud checks, no name check.
- Processing times are constants. Real ones vary, and their slowest one percent decides.
- Messages use a small part of ISO 20022, not a real scheme's guideline.
- The ACH settles net and accepts no direct debits. (Some batch systems settle gross, G6.4 §4.)
- The payee's bank credits ACH payments only after settlement.
- The instant rail has one limit, 10 seconds. The European scheme has steps: a time-out after 7 seconds at the payee's side, and after 10 the payer's money must be free (G6.7 §3.1).
- No directory: accounts are given directly. B8 adds aliases.

## 3. Money flow and message flow

**Messages.** Ana (Bank A) pays Beat (Bank B) 100.00:

```text
 RTGS      A --pacs.008--> RTGS (settles) --pacs.008--> B
           A <--pacs.002-- RTGS
 ACH       A --file-----> ACH ... cut-off ... --file--> B
           A <--accepted-- ACH --positions--> central bank --settled--> ACH --> A, B, C, D
 instant   A --pacs.008--> IPS (reserves) --pacs.008--> B
                           IPS <--pacs.002 yes/no------ B
           A <--pacs.002-- IPS (settles) --pacs.002---> B
```

**Money,** in the books of the central bank:

```text
 RTGS      reserve:bank-a          -100.00 --> reserve:bank-b           at once
 ACH       only net positions, once per cycle; Ana's 100.00 is not visible
 instant   reserve:bank-a:instant  -100.00 --> reserve:bank-b:instant   after B's yes
```

The order of message and money differs. RTGS: money first, then the message for Bank B. ACH: message first, money hours later. Instant: question, answer, money, confirmation.

## 4. Data model and postings

### 4.1 Five ledgers

Each bank and the central bank has its own database, built with the package of B1. No component reads another one's tables.

| Books | Accounts |
|---|---|
| Each bank | `deposit:<customer>`, `transfer:in-transit`, `clearing:interbank`, `suspense:receipts`, `bank:central-bank`, and from R1 §2.2 also `bank:central-bank:instant`, `bank:clearing-deposit` (assets) and `repo:central-bank` (liability) |
| Central bank | `reserve:<bank>`, `reserve:<bank>:instant`, `guarantee:<bank>` (liabilities), `assets:other` as the opposite account for the opening |
| Rails | No ledger. They keep payments, queues, files, cycles and reservations, and ask the central bank to book (section 5.1) |

### 4.2 Rail tables

```sql
CREATE TABLE rail_payments (
  uetr         uuid   PRIMARY KEY,                       -- the same reference settles once
  rail         text   NOT NULL CHECK (rail IN ('rtgs', 'ach', 'instant')),
  payer_bank   text   NOT NULL,
  payee_bank   text   NOT NULL CHECK (payee_bank <> payer_bank),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  status       text   NOT NULL,
  reason       text,                                     -- ISO 20022 code (R7)
  priority     int    NOT NULL DEFAULT 0,
  arrival_no   bigint GENERATED ALWAYS AS IDENTITY,      -- order in the queue
  received_at  timestamptz NOT NULL,                     -- from the simulated clock
  final_at     timestamptz,
  return_of    uuid   REFERENCES rail_payments (uetr),
  cycle_id     text,                                     -- ACH only
  CHECK ((rail = 'ach') = (cycle_id IS NOT NULL))
);
CREATE TABLE closed_references (                         -- asked about, never seen: see section 6
  uetr uuid PRIMARY KEY, asked_by text NOT NULL, asked_at timestamptz NOT NULL
);
CREATE TABLE files (msg_id text PRIMARY KEY, sender text NOT NULL, sha256 text NOT NULL);
CREATE TABLE cycles (
  id         text PRIMARY KEY,                           -- '2027-01-18/1'
  status     text NOT NULL CHECK (status IN ('open', 'closed', 'calculated', 'settled', 'failed')),
  settled_at timestamptz
);
```

A reservation of the instant rail is the row in status `reserved`, not a ledger entry (R1 A5): usable money = balance − sum of reserved payments. G6.7 shows the variant with a posting. A refused ACH file creates no rows except the one in a log.

### 4.3 Postings

The payer's bank always starts with R1 A2. **Books of Bank A, order accepted:**

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 100.00 | |
| `transfer:in-transit` | | 100.00 |

**Books of Bank A, RTGS or instant payment settled.** On the instant rail the credit goes to `bank:central-bank:instant`:

| Account | Debit | Credit |
|---|---|---|
| `transfer:in-transit` | 100.00 | |
| `bank:central-bank` | | 100.00 |

**Books of the central bank, the same moment:**

| Account | Debit | Credit |
|---|---|---|
| `reserve:bank-a` | 100.00 | |
| `reserve:bank-b` | | 100.00 |

**Books of Bank B, when it gets the settled payment:**

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 100.00 | |
| `deposit:beat` | | 100.00 |

For the ACH, the cycle is calculated at the cut-off, and each bank gets the list of payments that are in it. Then Bank A books A3 for each outgoing payment on the list. Bank B books each incoming one on `clearing:interbank` against `suspense:receipts`. At settlement each bank books A4 with its *net* position. Thirty minutes later Bank B moves the payments from `suspense:receipts` to the customers. A return follows A7 with `suspense:receipts` on the debit side; a rejection follows A6.

## 5. Interfaces

### 5.1 Clock and network

Nothing reads the computer's time. All components get the same clock object.

```python
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import NamedTuple, Protocol


class Clock(Protocol):
    def now(self) -> datetime: ...
    def call_at(self, when: datetime, action: Callable[[], None]) -> None: ...
    def run_until(self, when: datetime) -> None: ...        # runs due actions in order of time


class Fault(NamedTuple):
    lose: float = 0.0                                       # probability per message
    duplicate: float = 0.0
    delay: tuple[timedelta, timedelta] | None = None        # added to the normal hop


class Network(Protocol):
    def send(self, sender: str, receiver: str, xml: bytes) -> None: ...
    def set_fault(self, sender: str, receiver: str, fault: Fault, seed: int) -> None: ...


class Rail(Protocol):
    def receive(self, sender: str, xml: bytes) -> None: ... # answers are always new messages


class CentralBank(Protocol):                                # called by rails and tests, not over Network
    def balance(self, account: str) -> int: ...
    def settle(self, key: str, moves: dict[str, int]) -> bool: ...  # debit > 0; False: no cover


class Bank(Protocol):
    def receive(self, sender: str, xml: bytes) -> None: ...
    def order(self, rail: str, payer: str, payee_bank: str, payee_account: str,
              amount_minor: int, end_to_end_id: str) -> str: ...    # UETR; error if the rail is closed
```

`settle` books all moves or none, and a known key returns the first result without booking again. Its time is part of the rail's 50 ms.

Two actions at the same instant run in the order in which they were planned.

### 5.2 Constants

| Step | Time |
|---|---|
| Payer's bank checks and debits an order | 300 ms |
| One hop between two parties | 100 ms |
| A rail's processing: settle, reserve, or release | 50 ms each |
| Payee's bank answers on the instant rail | 400 ms |
| Payee's bank credits the account, or finds that it can't; payer's bank gives money back | 200 ms |
| Bank prepares a return on RTGS | 300 ms |

| Rail | Rules |
|---|---|
| RTGS | Open 07:00 to 18:00 on business days. A customer payment must *arrive* before 17:00:00, otherwise `rejected`, `TM01`. When closed, the bank refuses the order. At 18:00 the queue is rejected with `AM04` |
| ACH | Two cycles per business day. Banks build files at 09:30 and 14:30 from orders debited *before* that moment. Cut-off 10:00 and 15:00, settlement 11:00 and 16:00, credit to customers 30 minutes after settlement. Returns until the end of the third business day after settlement |
| Instant | Always open. The limit is 10 seconds from arrival at the rail; an answer at exactly 10.000 s is still in time. No queue: `AM04` at once. Time-out: `AB05` |

### 5.3 Messages

| Message | From, to | Must contain |
|---|---|---|
| `pacs.008` | Bank → rail → bank | `MsgId`, `NbOfTxs`, `CtrlSum`; per payment `EndToEndId`, `TxId`, `UETR`, amount with currency, settlement date, both parties, accounts and banks |
| `pacs.002` | Rail → bank; on the instant rail also bank → rail | `OrgnlUETR`, `TxSts` = `ACSP` (yes from the payee's bank), `PDNG` (still in the RTGS queue), `ACSC` (settled) or `RJCT` with a reason. For an ACH file: `GrpSts` = `ACTC` (accepted) or `RJCT` |
| `pacs.028` | Bank → rail | `OrgnlUETR` |
| `pacs.004` | Bank → rail → bank | Own `RtrId`, all original references, amount, reason |
| Cycle report | ACH → each bank, central bank | JSON, below |

R3 has complete samples of all four. An ACH file is one `pacs.008` with many payments:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">
 <FIToFICstmrCdtTrf>
  <GrpHdr>
   <MsgId>BANKA-20270118-1</MsgId>
   <CreDtTm>2027-01-18T09:30:00+01:00</CreDtTm>
   <NbOfTxs>2</NbOfTxs>
   <CtrlSum>350.00</CtrlSum>
   <SttlmInf><SttlmMtd>CLRG</SttlmMtd><ClrSys><Prtry>SIMACH</Prtry></ClrSys></SttlmInf>
  </GrpHdr>
  <CdtTrfTxInf>
   <PmtId>
    <EndToEndId>RENT-JAN</EndToEndId>
    <TxId>A-0001</TxId>
    <UETR>3f0c1a52-7b1e-4c39-9d55-0a1b2c3d4e01</UETR>
   </PmtId>
   <IntrBkSttlmAmt Ccy="CHF">100.00</IntrBkSttlmAmt>
   <IntrBkSttlmDt>2027-01-18</IntrBkSttlmDt>
   <ChrgBr>SLEV</ChrgBr>
   <Dbtr><Nm>Ana</Nm></Dbtr>
   <DbtrAcct><Id><Othr><Id>acc-ana</Id></Othr></Id></DbtrAcct>
   <DbtrAgt><FinInstnId><BICFI>AAAACHZZXXX</BICFI></FinInstnId></DbtrAgt>
   <CdtrAgt><FinInstnId><BICFI>BBBBCHZZXXX</BICFI></FinInstnId></CdtrAgt>
   <Cdtr><Nm>Beat</Nm></Cdtr>
   <CdtrAcct><Id><Othr><Id>acc-beat</Id></Othr></Id></CdtrAcct>
  </CdtTrfTxInf>
  <!-- the second payment, 250.00, has the same form -->
 </FIToFICstmrCdtTrf>
</Document>
```

The accounts use `Othr` and not `IBAN`, so that no test account looks like a real one.

```json
{"cycle": "2027-01-18/1", "status": "settled", "bank": "bank-d",
 "sent_minor": 13000000000, "received_minor": 8000000000, "net_minor": -5000000000,
 "deferred": [], "settled_at": "2027-01-18T11:00:00+01:00"}
```

## 6. State machine

**The payer's bank** uses `transfer_out` of R13 §3.6, on all three rails:

```text
 accepted --> submitted --+--> cleared --> settled            ACH
                 |  ^     +--> settled                        RTGS, instant: one message, both steps
     time limit  |  |     +--> rejected   give the money back
                 v  | still queued
              unknown --- pacs.028 ---> settled | rejected
```

The bank sets `unknown` after 15 seconds without an answer on the instant rail, and after 60 seconds on RTGS, where "queued" is a legitimate answer: the payment then stays `submitted`. For the ACH it is a missing acknowledgement of the file 5 minutes after sending. **The payee's bank** uses `transfer_in`.

**The rails:**

| Rail | From | Trigger | To |
|---|---|---|---|
| RTGS | `queued` | Cover is there | `settled` |
| RTGS | `queued` | Close of day | `rejected`, `AM04` |
| ACH | `accepted` | The payer's cap would be exceeded | Stays `accepted`, moves to the next cycle |
| ACH | `accepted` | Cycle settled | `settled` |
| ACH | `accepted` | The payer's bank is closed before the cycle that contains the payment | `rejected`, with our own reason `BANK_CLOSED` |
| Instant | `reserved` | Yes in time | `settled` |
| Instant | `reserved` | No in time | `rejected`, code of the payee's bank |
| Instant | `reserved` | 10 seconds over | `rejected`, `AB05` |

A cycle goes `open` → `closed` → `calculated` → `settled`, or from `calculated` to `failed` and, after a repair, to `settled`.

⚠️ **A status question for an unknown reference must close it.** Bank A asks about a payment that the instant rail has never seen. The rail stores the reference in `closed_references` and answers `RJCT`. If the delayed order arrives a second later, it is refused. Order and question must meet on a lock for this reference, because they can arrive together. Without this rule, Bank A gives Ana her money back, and the late order still pays Beat. (In B2, the bank only said "not so far", so the wallet repeated the same reference. Here a person waits at the phone, and the answer must be final.)

## 7. Failure list

| Inject | Rail | Must stay true |
|---|---|---|
| Order lost, delayed, doubled | All | One reference settles at most once |
| Confirmation lost | Instant, RTGS | `unknown`, question, same end state on both sides |
| Payee's bank answers after 10 seconds | Instant | Money back at A; B credits nobody |
| Payee's account closed | All | Refusal on instant, return on the other two |
| File sent twice; wrong control sum | ACH | Second file ignored; whole file refused |
| Bank without money | All | Queue, failed cycle, refusal |
| Bank closed by its supervisor between cut-off and settlement | ACH | With deposits: the cycle settles |
| Restart of a bank between "yes" and the credit | Instant | Beat is credited once |

## 8. Acceptance tests

**A. One payment, three rails.** CHF 100.00 from Ana to Beat, all banks have enough money. `t` is the order time.

| | RTGS | ACH | Instant |
|---|---|---|---|
| Ana debited | t + 0.300 s | t + 0.300 s | t + 0.300 s |
| **Final between the banks** | t + 0.450 s | At settlement | t + 1.100 s |
| Beat credited | t + 0.750 s | 30 minutes later | t + 1.400 s |

| Order | RTGS, final | ACH, final · credited · last day for a return | Instant, final |
|---|---|---|---|
| Wed 13 January 2027, 09:00 | 09:00:00.450 | Wed 11:00 · 11:30 · Mon 18 January | 09:00:01.100 |
| Fri 15 January, 16:40 | 16:40:00.450 | **Mon 18** 11:00 · 11:30 · Thu 21 January | 16:40:01.100 |
| Sat 16 January, 10:00 | Refused, closed | Mon 18 11:00 · 11:30 · Thu 21 January | 10:00:01.100 |

RTGS is faster than instant here. It asks nobody. Test C shows the price of that.

**B. The cut-off.** An RTGS order at 16:59:59.500 arrives at 16:59:59.900 and settles. One at 16:59:59.600 arrives at 17:00:00.000 and gets `TM01`.

**C. Beat's account is closed.** Order on Friday 15 January, 16:40. Ana has her money again:

| RTGS | ACH | Instant |
|---|---|---|
| t + 1.500 s, by a return (`AC04`): two final settlements | Monday 18 January, 16:30, by a return in the second cycle | t + 1.400 s, by a refusal: nothing settled |

**D. The morning of four banks** (G5.4), in CHF million. Twelve payments arrive in this order: A→B 90, B→A 70, C→A 60, D→B 40, A→C 40, B→D 50, D→C 60, C→B 20, A→D 20, B→C 30, D→A 30, C→D 10.

*RTGS, no offsetting.* After each arrival and each settlement, look at the queue from the oldest payment, settle the first one with cover, and start again.

| Opening balance | Settled | Waiting | Balances A, B, C, D |
|---|---|---|---|
| 50 each | 12 | 0 | 60, 50, 90, 0 |
| 40 each | 11 | 1: D→A 30 | 20, 40, 80, 20 |
| Only D: 50 | 4 | 8, value 420 | 0, 30, 0, 20 |

*RTGS with offsetting.* In the third case, after the last arrival, test whether all waiting payments together leave every account at zero or above. They do: all settle in one instant, and the balances are 10, 0, 40, 0.

*ACH.* Net positions: A +10, B 0, C +40, D −50. In all books, `clearing:interbank` is zero after settlement.

**E. A bank without money**

1. *ACH without protection.* D has 20 on its reserve account. The cycle is `failed`, no reserve account has moved, no customer is credited, and the clearing accounts still show +10, 0, +40, −50. At 11:20 the central bank lends D 30, and the operator repeats the settlement at 11:25: `settled`, D has 0, and customers are credited at 11:55. For the loan, the central bank debits `assets:other` and credits `reserve:bank-d`; Bank D books R1 A20.
2. *ACH with deposits.* All reserve accounts hold 100. A, B and C have also deposited 100 each, D 30. The rule, applied in order of arrival: a payment enters the cycle only if the payer's net position after it is not below −deposit. Exactly one payment, D→B 40, moves to the next cycle. Positions: A +10, B −40, C +40, D −10. At 10:30 D is closed. The cycle settles at 11:00 with D's deposit, and D→B 40 is rejected and given back.
3. *Instant over a weekend.* Bank A starts on Friday 15 January, 18:00, with 3,000,000.00 on its instant account. Payments of 1,000.00: number *k* goes out at k/130 hours, number *j* comes in at j/60 hours, both from 0, incoming first if the times are equal. Until Monday 08:00 there is no refill. Of 8,060 outgoing payments, 1,340 are refused, the first one on **Sunday at 12:51:41**. With 100 per hour going out, none is refused.

The cycle with deposits at settlement, books of the central bank, CHF million:

| Account | Debit | Credit |
|---|---|---|
| `reserve:bank-b` | 40 | |
| `guarantee:bank-d` | 10 | |
| `reserve:bank-a` | | 10 |
| `reserve:bank-c` | | 40 |

In its own books, Bank D closes the cycle with a debit of 10 on `clearing:interbank` and a credit of 10 on `bank:clearing-deposit`.

**F. The lying network.** 2,000 instant payments in one simulated hour between random banks, amounts from 0.01 to 60.00, each bank starts with 500.00 on its instant account, and its customers have enough money. Per message: 10% lost, 10% doubled, 10% delayed by up to 20 seconds. Every twentieth payee account is closed. Banks repeat their status question every 5 seconds until they get an answer. Run until no action is left, with five seeds. Then:

1. For each payment, payer's bank, rail and payee's bank agree: settled and credited, or rejected and given back. None is `unknown`.
2. In each bank's books `transfer:in-transit` is zero, and `bank:central-bank:instant` equals `reserve:<bank>:instant` in the central bank's books.
3. The sum of all reserves is 2,000.00, and no account was ever below zero.
4. The same seed gives the same result, byte by byte.

**G. After every test:** five trial balances that sum to zero, and the mirror between each bank and the central bank: `bank:central-bank` with `reserve:<bank>`, the same for the instant account, and `bank:clearing-deposit` with `guarantee:<bank>`.

## 9. Operations

| Metric | Alert |
|---|---|
| RTGS: value and age of the queue per bank | Oldest above 15 minutes; any at 16:30 |
| ACH: expected files per cut-off | One missing 10 minutes before |
| ACH: cycle state | Not `settled` 10 minutes after its time |
| Instant: p99 from arrival to final | Above 5 seconds |
| Instant: hours left = balance ÷ net outflow per hour | Shorter than the time until the next possible refill |
| `unknown` at a bank | Older than 1 minute (instant) |
| `clearing:interbank` after a cycle | Not zero |

**Runbook: the instant account runs dry on Saturday.** Compute the hours left with the outflow of the last hour. Is a transfer from another participant possible? If not, lower the limit per outgoing payment, so that many small ones pass before a few large ones. Tell customers *before* refusals begin. On Monday: raise the opening balance and write down the calculation.

**Deployment.** The simulator runs as one process for tests and as nine processes (four banks, central bank, three rails, network) with `docker compose` for demonstrations. Rails and banks deploy separately, so both must accept the old and the new version of a message.

## 10. Security and compliance notes

- **Authenticity.** Real participants sign messages or use protected networks with certificates. In your simulator, sign each message with a key per bank, and test that a wrong signature is refused before the XML is read.
- **XML is input from outside.** Switch off external entities and limit the size.
- **Personal data** in each `pacs.008`: names, accounts, purpose. Logs contain `UETR` and codes only.
- **Rules that touch a bank here:** information about payer and payee travels with the payment, sanctions screening before sending and before crediting (G18.3), time limits by scheme or law (G6.7), finality by law (G5.3).

## 11. The gap to production

- **Access:** a direct participant is normally a bank or another institution that the central bank or operator admits. Others go through a sponsor (G17.3).
- **Certification:** each operator has its own guidelines, test cases and versions. A valid schema isn't enough.
- **Liquidity:** real money at the central bank, day and night, and a treasurer (G16.6).
- **Operators** of such systems are supervised as financial market infrastructures, with international principles for credit, liquidity and settlement risk (G19.6).
- **Operation:** two sites, no maintenance window for the instant rail, people who may decide on a Sunday.

---

## Order of work

1. **Predict:** which rail is final first on Wednesday morning? How many of the twelve payments settle gross with 50 for Bank D only? What share of the payments in test F will become `unknown` at the payer's bank?
2. **Wrong way first:** a bank that treats a time-out as a refusal and gives the money back. Run test F. Every bank's own books still balance, and yet the mirror with the central bank breaks: a bank has paid from its own pocket. Count the cases and the amount.
3. **Decide:** queue order (strictly first in, first out, or may small payments overtake)? Who carries the loss when an unprotected cycle fails? What does Bank B do between its yes and the confirmation?
4. **Build:** clock and network → four ledgers and the opening → RTGS (A, B, D) → ACH (A, C, D, E) → instant (A, C, E) → faults (F).

## Hints

<details markdown="1">
<summary><strong>Hint 1: the clock</strong></summary>

A heap of `(time, counter, action)`. The counter breaks ties in planning order and stops Python from comparing functions. `run_until` takes the next action, sets `now` to its time, and runs it. If any component calls `datetime.now()`, the same seed gives different results. For your prediction about test F: in one model with these numbers, about a quarter of the payments became `unknown` for some seconds.

</details>

<details markdown="1">
<summary><strong>Hint 2: opening the books</strong></summary>

Every bank needs something on the other side. Bank A: debit `bank:central-bank`, credit customers' deposits and `equity:capital`. Central bank: debit `assets:other`, credit `reserve:bank-a`. Run the mirror test once before the first payment.

</details>

<details markdown="1">
<summary><strong>Hint 3: a late answer and the time-out</strong></summary>

Both are guarded updates from `reserved`. The first one wins, the second changes nothing and only repeats the stored result. Plan the time-out for just after the limit, so an answer at exactly ten seconds is still accepted.

</details>

<details markdown="1">
<summary><strong>Hint 4: Bank B said yes and hears nothing</strong></summary>

A yes is a promise to accept, not a permission to credit. Bank B stores its yes and plans its own status question, for example 12 seconds later. It credits only when the rail says `ACSC`.

</details>

<details markdown="1">
<summary><strong>Hint 5: the clearing account isn't zero</strong></summary>

Compare per cycle, not in total. Usual causes: a deferred payment was booked in the old cycle, a return was booked with the original's cycle, or a bank booked its gross amounts at settlement instead of the net position. The key of A3 is per payment, the key of A4 per cycle.

</details>

<details markdown="1">
<summary><strong>Hint 6: the deposit rule</strong></summary>

Keep one running net position per bank while you go through the payments in order of arrival. Incoming payments raise it, so the same payment can fail early and would pass later. The specification doesn't retry inside a cycle. Trying again gives another result, which is a good question for your decision log.

</details>

## Done when

- [ ] One command prints the timeline of test A for all three rails.
- [ ] Tests A to G pass, F with five seeds.
- [ ] You can show the gridlock of test D and its solution on one page.
- [ ] You can explain in one minute what "instant" says about settlement, and what it doesn't.

## Sources

- [SNB, disclosure report on the SIC system 2024](https://www.snb.ch/public/asset/en/www-snb-ch/publications/sicsystem-disclosure/sicsystem-disclosure-all/sicsystem_disclosure_2024/publications0_en/sicsystem_disclosure_2024.en.pdf): two services, gross settlement, accounts per service, wait file, reservation and answer, ten seconds. Text read.
- The other systems in §1 are named after G5.4, G6.3, G6.4 and G6.7, where their sources are listed.
- The message elements follow R3. The rails, constants, cycles and limits are invented. The expected results were calculated by a program; those of test D also appear in G5.4.

Checked on 23 December 2026.
