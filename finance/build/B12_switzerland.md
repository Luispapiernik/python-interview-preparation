# B12 — Switzerland: from QR-bill to booked invoice

> You build the receivables side of a Swiss company: create QR-bills, read the bank's camt files, close invoices, and explain every franc that couldn't be matched.

**Level:** project, stage 6 · **Needs:** B7, S3.6 · **Look up:** R1, R3, R5, R6, R13

**Done when:** 99% of the incoming payments are booked without a person, no payment is matched wrongly, and the rest is explained.

S3.2 to S3.7 explain the bill, the account numbers, the files and the rules. B7 gave you a general reconciliation engine. Here you turn it into a product for one country, where the reference is strong and the difficulty lies in files, amounts and exceptions.

**What you take from B7:** landing and quarantine of files, the work list with class, owner and age (`recon_breaks`), the rule that a proposal closes nothing, and the generator with a truth file. **What changes:** the statement is XML, one bank line can contain many payments, and the partner of a payment is an open claim, whose amount may differ for good reasons. So the matching rules are new (section 5.4).

Work in the order of `practice/00_PRACTICE_SYSTEM.md` §2: predict, build the wrong way, break it, decide, fix, keep the evidence.

---

## 1. The real system

Beat Keller sells coffee and sends about 4,000 QR-bills a month. His bank is Bank B. He has a normal IBAN and a QR-IBAN for the same account.

```text
      YOU BUILD THIS                                      YOU SIMULATE THIS
 ┌────────────────────────────────┐        ┌─────────────────────────────────────────┐
 │ billing: invoice, reference,   │  bill  │ customers: scan, change the amount,     │
 │          QR payload            │───────▶│            pay twice, forget            │
 │ intake:  files, five proofs    │        │                 │ orders                │
 │ matcher: rules in order        │  camt  │ Bank B: credits the account, writes     │
 │ ledger, work list, reminders   │◀───────│         camt.054 and camt.053           │
 └────────────────────────────────┘        └─────────────────────────────────────────┘
```

| Who | Does what |
|---|---|
| Biller | Creates the claim and the reference. Decides about differences |
| Customer | Decides whether, when and how much to pay |
| Customer's bank | Executes the order. Refuses a formally wrong reference |
| Bank B | Credits, groups, reports. It doesn't know the invoices |
| SIX | Publishes the QR-bill guideline and the Swiss Payment Standards |

---

## 2. Simplifications

| In the project | In reality |
|---|---|
| Payload as text, no drawing | A payment part with fixed sizes, headings and a Swiss cross (R5 §9) |
| Files in a folder | EBICS or the bank's interface (S2.7) |
| Shortened camt messages | Many more elements, checked against a schema |
| One bank account in CHF, a few EUR bills as tests | Several accounts and banks |
| One VAT rate per invoice, 8.1% | Several rates, exempt sales. Coffee beans alone have the reduced rate for food, 2.6% (S8.2) |
| Refunds only as a proposal | A `pain.001` with approval by two people |
| Bank B groups credits by QR-IBAN per day | By QR-IBAN, or also by the first six digits of the reference, or not at all: a contract option |

---

## 3. The two flows

### 3.1 Information

```text
 Beat's system          customer        customer's bank        SIC         Bank B
     │ bill (QR code) ────▶│                   │                │            │
     │                     │ order ───────────▶│                │            │
     │                     │                   │ payment ──────▶│───────────▶│ credit
     │◀──────────── camt.054: single payments with references ───────────────│ (explains)
     │◀──────────── camt.053: balances and all entries ──────────────────────│ (proves, posts)
     │ invoice "paid"      │                   │                │            │
```

### 3.2 Money

```text
 customer's account −1,250.00 ─▶ customer's bank ─▶ SIC: accounts at the SNB ─▶ Beat's account +1,250.00
```

The money arrives on **Beat's own account**. Your software never holds it. Remember this sentence for section 11.

The files move nothing. If one is missing, the money is there and the books are late. So a missing file isn't a zero. It is *unknown*.

---

## 4. Data model and postings

### 4.1 Tables

```sql
CREATE TABLE creditor (                                -- our own data on the bill; a change is a new row
  valid_from date PRIMARY KEY, qr_iban text NOT NULL, iban text NOT NULL,
  name text NOT NULL, street text, building text, postcode text NOT NULL, town text NOT NULL,
  country char(2) NOT NULL, vat_uid text NOT NULL,     -- '109322551', for line 32
  created_by text NOT NULL, approved_by text NOT NULL CHECK (approved_by <> created_by)
);
CREATE TABLE customer (
  code text PRIMARY KEY, name text NOT NULL, street text, building text,
  postcode text NOT NULL, town text NOT NULL, country char(2) NOT NULL,
  known_iban text                                      -- evidence for a proposal, never for a match
);
CREATE TABLE invoice (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  number        text   NOT NULL UNIQUE,
  customer      text   NOT NULL REFERENCES customer (code),
  issued_on     date   NOT NULL,
  due_on        date   NOT NULL,
  currency      text   NOT NULL CHECK (currency IN ('CHF', 'EUR')),
  total_minor   bigint NOT NULL CHECK (total_minor > 0),
  vat_minor     bigint NOT NULL CHECK (vat_minor >= 0),
  settled_minor bigint NOT NULL DEFAULT 0,             -- money, discounts, charges, small differences
  discount_bp   int    NOT NULL DEFAULT 0,             -- 200 = 2%
  discount_days int    NOT NULL DEFAULT 0,
  state         text   NOT NULL CHECK (state IN ('issued', 'part_paid', 'paid', 'cancelled')),
  CHECK (settled_minor BETWEEN 0 AND total_minor)
);
CREATE TABLE payment_reference (                       -- one invoice may have two: QRR and SCOR
  reference  text   PRIMARY KEY,                       -- unique for ever, also after closing
  invoice_id bigint NOT NULL REFERENCES invoice (id)
);
CREATE TABLE bill_document (                           -- one claim, many printed forms
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, invoice_id bigint NOT NULL REFERENCES invoice (id),
  kind text NOT NULL CHECK (kind IN ('invoice', 'reminder', 'corrected')),
  payload text NOT NULL, template text NOT NULL, created_at timestamptz NOT NULL
);
CREATE TABLE bank_file (
  sha256 text PRIMARY KEY, message_id text NOT NULL, kind text NOT NULL,
  received_at timestamptz NOT NULL, raw bytea NOT NULL
);
CREATE TABLE statement (
  account_iban text NOT NULL, year int NOT NULL, number int NOT NULL, day date NOT NULL,
  opening_minor bigint NOT NULL, closing_minor bigint NOT NULL,
  file_sha text NOT NULL REFERENCES bank_file (sha256),
  PRIMARY KEY (account_iban, year, number)
);
CREATE TABLE statement_day (                           -- one row per bank day, created before the file comes
  account_iban text NOT NULL, day date NOT NULL, deadline timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('expected', 'received', 'proven', 'reconciled', 'missing', 'refused')),
  reason text, PRIMARY KEY (account_iban, day)
);
CREATE TABLE bank_credit (
  account_iban text NOT NULL, credit_key text NOT NULL,  -- see 4.2
  statement_year int, statement_number int,              -- NULL while only announced
  booked_on date NOT NULL, amount_minor bigint NOT NULL, -- signed: plus = we have more
  charge_minor bigint NOT NULL DEFAULT 0,                -- deducted by the bank
  ref_kind text NOT NULL CHECK (ref_kind IN ('QRR', 'SCOR', 'NON')),
  reference text NOT NULL DEFAULT '', payer text, text_line text,
  state text NOT NULL CHECK (state IN ('announced', 'unassigned', 'assigned', 'returned')),
  PRIMARY KEY (account_iban, credit_key)
);
CREATE TABLE allocation (                              -- append-only: where the money of a credit went
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_iban text NOT NULL, credit_key text NOT NULL, invoice_id bigint REFERENCES invoice (id),
  target text NOT NULL CHECK (target IN ('claim', 'customer_credit', 'unassigned')),
  amount_minor bigint NOT NULL, rule text NOT NULL, rule_version int NOT NULL,
  decided_by text NOT NULL, reverses bigint REFERENCES allocation (id),
  FOREIGN KEY (account_iban, credit_key) REFERENCES bank_credit
);
```

`allocation` contains only money that arrived. Discounts, deducted charges and small differences are in `settled_minor` and in the ledger. A debit entry without `RvslInd`, such as the account fee, isn't a credit and gets no row here. It is posted at once: a known fee to `expense:bank-fees`, everything else to `suspense:payments` with a break.

### 4.2 The key of a credit

The reference can't be the key, because one invoice can be paid twice. Use, in this order:

1. `AcctSvcrRef` inside `TxDtls`, the bank's number for the *single payment*;
2. `AcctSvcrRef` of the entry plus the position inside it.

The Swiss business rules for 2026 name number 1 for this purpose. They require it when a bank reports an instant payment **twice**: at once in its own `camt.054`, and later inside the batch. Without it you book the coffee of 14:03 again at midnight.

### 4.3 Postings

All entries are in Beat's books, amounts in CHF. Accounts that R1 doesn't have: `receivable:<invoice>` (asset; one account per invoice below `receivable:customers`), `credit:<customer>` (liability, "we owe the customer"), `income:discounts` (reduces income).

**Invoice issued**, key `invoice:<number>`:

| Account | Debit | Credit |
|---|---|---|
| `receivable:2026118` | 1,250.00 | |
| `income:sales` | | 1,156.34 |
| `tax:vat-payable` | | 93.66 |

**Batch entry of the statement**, key `bank-entry:<iban>:<entry ref>`. One bank line, as many counter-lines as payments. An example with two:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 2,475.00 | |
| `income:discounts` | 23.13 | |
| `tax:vat-payable` | 1.87 | |
| `receivable:2026118` | | 1,250.00 |
| `receivable:2026119` | | 1,250.00 |

The first customer paid in full. The second paid 1,225.00 within the discount period.

**Paid at the post counter, charge deducted:**

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 88.40 | |
| `expense:bank-fees` | 1.60 | |
| `receivable:2026130` | | 90.00 |

**Paid twice**, or too much:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 100.00 | |
| `credit:hotel-adler` | | 100.00 |

**Owner unknown:**

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 60.00 | |
| `suspense:receipts` | | 60.00 |

**Credit reversed by the bank** (`DBIT` with `RvslInd` true). The invoice is open again:

| Account | Debit | Credit |
|---|---|---|
| `receivable:2026131` | 100.00 | |
| `bank:operating` | | 100.00 |

A corrected or repeated *document* has no entry. The claim exists already.

---

## 5. Interfaces

### 5.1 API

```text
POST /v1/invoices
  {"customer": "luna-gastro", "net": "1156.34", "vat_rate": "8.1", "currency": "CHF",
   "issued_on": "2026-12-01", "days": 30, "discount": null, "message": "Kaffee November"}
  201 {"number": "2026118", "total": "1250.00", "reference": "000000000000000000020261183",
       "payload": "SPC\n0200\n1\nCH4431999123000889012\n…", "state": "issued"}

POST /v1/bank-files          Content-Type: application/xml
  202 {"sha256": "9f3c…", "message_id": "S-245", "state": "received"}
  200 the same answer, if the file is known already

GET  /v1/worklist
  200 [{"credit": "B-502-1", "amount": "60.00", "payer": "Bar Sole", "age_days": 1,
        "why": "no reference", "proposal": {"invoice": "2026124", "evidence": ["amount", "payer"]}}]

POST /v1/worklist/B-502-1/assign    {"invoice": "2026124", "reason": "customer confirmed by phone"}
```

### 5.2 The bill

Payload as in R5 §6. Rules that your writer enforces, each with an own error text:

- QR-IBAN with `QRR`, IBAN with `SCOR` or `NON`. **`QRR` only in CHF** (guideline 2.4, valid from 14 November 2026).
- Only structured addresses. Name of the account holder, not the brand.
- Reference from the invoice number, padded to 26 digits, with check digit (R6).
- Every payload is **read back** by your own strict reader before it leaves the system. Compare field by field.

The reader is used twice: strictly in your own quality gate, and with two dates per feature (S3.4 §6) in the simulated customer app.

### 5.3 The bank's files

The skeletons are in S3.6 §3 and R3 §5.9. Three details that your simulator must produce. First, a payment in a batch with its own bank reference:

```xml
<TxDtls>
  <Refs><AcctSvcrRef>B-501-2</AcctSvcrRef><EndToEndId>NOTPROVIDED</EndToEndId></Refs>
  <Amt Ccy="CHF">480.00</Amt><CdtDbtInd>CRDT</CdtDbtInd>
  <RmtInf><Strd><CdtrRefInf>
    <Tp><CdOrPrtry><Prtry>QRR</Prtry></CdOrPrtry></Tp><Ref>000000000000000000020261206</Ref>
  </CdtrRefInf></Strd></RmtInf>
</TxDtls>
```

Second, a deposit at the counter with a deducted charge:

```xml
<Ntry>
  <Amt Ccy="CHF">88.40</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts>
  <AcctSvcrRef>B-503</AcctSvcrRef>
  <Chrgs><Rcrd>
    <Amt Ccy="CHF">1.60</Amt><CdtDbtInd>DBIT</CdtDbtInd><ChrgInclInd>true</ChrgInclInd>
  </Rcrd></Chrgs>
</Ntry>
```

Third, the reversal of a credit:

```xml
<Ntry>
  <Amt Ccy="CHF">100.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><RvslInd>true</RvslInd>
  <Sts><Cd>BOOK</Cd></Sts><AcctSvcrRef>B-504</AcctSvcrRef>
</Ntry>
```

⚠️ Charges can be deducted from the entry *or* collected later. `ChrgInclInd` tells which, but the standard leaves its use to the bank. Make it a setting per bank, with a test file.

### 5.4 The matcher

```python
from collections.abc import Callable
from datetime import date
from typing import Literal, NamedTuple


class Credit(NamedTuple):
    key: str
    amount: int                          # Rappen, signed
    charge: int                          # Rappen, deducted by the bank
    kind: Literal["QRR", "SCOR", "NON"]
    reference: str
    payer: str
    text: str
    booked_on: date


class Decision(NamedTuple):
    rule: str                            # name of the rule that decided
    automatic: bool
    lines: tuple[tuple[str, int], ...]   # account, amount: debit > 0, credit < 0
    evidence: tuple[str, ...]


type Decide = Callable[[Credit], Decision]      # no clock, no file, no network inside
```

Events (R13): `invoice.issued`, `invoice.part_paid`, `invoice.paid`, `batch.reconciled`, `break.open`.

---

## 6. State machines

**Invoice.** `issued` → `part_paid` → `paid`, or `issued` → `cancelled`. As in S3.7, an overpaid invoice is `paid`, and the excess stands on `credit:<customer>`. A reversal leads from `paid` back to `part_paid` or `issued`.

**Credit.** `announced` (only in a notice) → `unassigned` or `assigned` (on a statement) → `returned`.

**Statement day.** This machine holds the unknown (table `statement_day`; it isn't the `bank_day` of B9):

```text
 expected ──file──▶ received ──five proofs──▶ proven ──posted──▶ reconciled
    │                   │ proof fails
    │ deadline          ▼
    └────────▶ missing / refused ──new file──▶ received
```

The five proofs of S3.6 §5: the statement is new; its number and its opening balance follow the last one; opening + entries = closing; the payments in a notice add up to their entry; each pointer finds exactly one notice with the same bank reference and amount.

As long as a statement day is `expected`, `missing` or `refused`, you **don't know** who has paid. Two actions are forbidden in this state: sending reminders, and posting a later statement.

---

## 7. Failure list

| No. | Inject | Must stay true |
|---|---|---|
| F1 | The same file twice; the same statement in a new file | One posting. The second is answered and logged |
| F2 | Statement 247 before 246 | 247 waits. Nothing posted |
| F3 | Year change: number 251 on 31 December 2026, then number 1 | Accepted. **The numbers start again with 1 each year**, only the balances form the chain |
| F4 | Details that don't add up to the entry; a pointer to a missing notice | The whole statement waits, with a reason |
| F5 | An instant payment in a notice at 14:03 and in the batch at night | One credit |
| F6 | An entry with status `PDNG`, later `BOOK` | Posted once, after `BOOK` |
| F7 | The process dies between posting and state change | Impossible: one database transaction |
| F8 | A customer pays a stranger's reference by two typing errors that happen to keep the check digit valid | Booked to the wrong claim. Correctable by a new allocation, and both steps visible |
| F9 | Two `Stmt` in one file | Both processed |
| F10 | A reminder run while a file is missing | Refused with a clear text |

---

## 8. Acceptance tests

### 8.1 Bill

| No. | Input | Expected |
|---|---|---|
| A1 | Invoice 2026118, CHF 1,250.00, with the creditor and the customer of R5 §6 | The payload of R5 byte for byte, 237 bytes with the billing information |
| A2 | The same in EUR with the QR-IBAN | Refused: QR reference only in CHF |
| A3 | In EUR with IBAN `CH5604835012345678009` | `SCOR`, `RF052026118`. The invoice has two references if it was sent in both forms |
| A4 | Change each digit of the reference to each other digit (27 × 9 = 243 cases) | All 243 refused |
| A5 | A payload with address type `K`, scanned on 1 March 2026 and on 22 December 2026 | Accepted with a warning; refused. Dates come from data |

### 8.2 One day

Use the pair of files of S3.6 §6: opening 5,000.00, closing 7,108.00.

| No. | Do | Expected |
|---|---|---|
| A6 | Process both files in any order | Bank +2,108.00. Invoice 2026118 paid, 2026120 short by 20.00, 390.00 unassigned |
| A7 | Repeat ten times, in parallel | The same balances |
| A8 | Remove one entry from the statement | Refused: 5,000.00 plus entries isn't 7,108.00 |

### 8.3 One month

Generate December 2026. All invoices are issued on 1 December, 30 days, VAT 8.1% included. There are 3,974 invoices with a total of CHF 533,099.25 and 4,000 incoming items:

| Class | Items | Invoice | Item | Expected | Person? |
|---|---|---|---|---|---|
| Exact | 3,780 | 100.00 | 100.00 | Paid | No |
| 2% discount, day 8 of 10 | 90 | 1,250.00 | 1,225.00 | Paid; 23.13 + 1.87 VAT | No |
| The same, day 21 | 20 | 1,250.00 | 1,225.00 | 25.00 stay open | No |
| Typed a little less | 15 | 99.95 | 99.90 | Paid; 0.05 difference | No |
| Part payment | 20 | 500.00 | 200.00 | 300.00 stay open | No |
| Too much | 10 | 300.00 | 310.00 | Paid; 10.00 customer credit | No |
| Second payment of an exact one | 15 | – | 100.00 | Customer credit | No |
| No reference, but `INV-<number>` in the text and the exact amount | 10 | 100.00 | 100.00 | Paid | No |
| Counter, charge deducted | 12 | 90.00 | 88.40 | Paid; 1.60 charge | No |
| Reversal of an exact one | 3 | – | −100.00 | Open again | No |
| Valid reference of another system | 8 | – | 80.00 | Unassigned | **Yes** |
| Neither reference nor number | 17 | 60.00 | 60.00 | Unassigned, with a proposal | **Yes** |

In addition, one account fee of 12.00. The opening balance is zero.

| Account at the end | Balance |
|---|---|
| `bank:operating` | 526,257.30 debit |
| All `receivable:*` | 7,820.00 debit |
| `credit:*` | 1,600.00 credit |
| `suspense:receipts` | 1,660.00 credit |
| `income:discounts` | 2,081.70 debit |
| `expense:bank-fees` | 31.20 debit |
| `expense:rounding` | 0.75 debit |
| `tax:vat-payable` | 39,765.33 credit |
| `income:sales` | 493,165.62 credit |

Automatic: 3,975 of 4,000 = **99.4%**. The other 25 stand on the work list with reason, age and owner.

Then the tests that decide:

| No. | Check | Expected |
|---|---|---|
| A9 | False matches. Give five of the 17 payments without a reference an amount that also fits exactly one invoice of *another* customer | None is assigned automatically |
| A10 | Shuffle the files of the month; send each twice | Same final balances |
| A11 | Change the discount rule to version 2 on 15 December | Earlier decisions keep version 1. A new run on old data shows each difference |
| A12 | A clerk assigns one unassigned payment to the wrong invoice, then to the right one | Three allocations, original visible, books right |

Two invariants after every step: the ledger's bank account equals `CLBD` of the last posted statement, and for each credit the allocations add up to its amount.

💡 The 99% depends on this mix. Report the rate per class. A total can hide that one class fails completely.

---

## 9. Operations

| Metric | Alarm |
|---|---|
| Files expected and not received | At the agreed time, before the staff arrives |
| Automatic rate per day and per class | Two points below the average of the last weeks |
| Wrong matches, from a weekly sample of 50 | Any |
| Oldest item in `suspense:receipts` | 5 business days |
| Share of invoices paid by the due date, per bill template | A drop: often a bill that banks refuse (S3.4) |
| `credit:*`, older than 30 days | Ask the customer: refund or next invoice |

**Runbook.** *File missing:* ask the bank for the same statement again; never type the sum. *Proof fails:* keep the file, look at the raw text, compare with e-banking. *Rate drops:* first question, "what did **we** change in the bills?"

**Deployment.** Run new rules in shadow on the last month and compare every decision. A change in the bill template goes live only after one real bill of 0.05 has been scanned and paid with two banks' apps.

---

## 10. Security and compliance notes

- **Bank files are personal data:** names, accounts, habits of customers. Encrypt the raw files, limit access, and keep names out of logs (S7.7).
- **Accounting records must be kept for ten years** in Switzerland (general rule; confirm the details with an accountant). Raw file, decision and rule version belong together.
- **Refund only to the account from which the money came**, or to one that was confirmed by a known channel. "Paid by mistake, please return it elsewhere" is a known pattern (S3.7).
- **XML from outside** can contain entity definitions that read files or exhaust memory. Switch them off, limit the size, check the schema.
- **Two people** for a changed creditor account in the bill settings. Whoever can change this IBAN can redirect all income.
- Line 32 of the code carries invoice data only, no personal data.

---

## 11. The gap to production

| Missing | What it takes |
|---|---|
| **Contract with the bank** | QR-IBAN, single or batch booking, notices, channel, test files |
| **Real formats** | The Swiss Payment Standards in the valid version, schema checks, each bank's differences. New release every November |
| **EBICS** | Keys, the signed letter, renewal of certificates |
| **The printed bill** | Layout tests, four languages, scan tests |
| **Accounting** | Chart of accounts, VAT return, credit notes, write-offs, review by an accountant |
| **Money of others** | See below |

**Licence.** Beat collects his own claims on his own account. For this he needs no financial licence, and neither does the company that sells him the software, *as long as the money never touches its account*. If you collect for many billers on **your** account and pay them out, you accept money from the public. Then the questions of S7.2, S7.6 and S7.12 begin: a deposit, or an exception such as the settlement account (no interest, as a rule at most 60 days); fintech licence; anti-money-laundering duties. A lawyer in Switzerland must confirm the answer. One IBAN in a settings page decides which company you are.

---

## Order of work and decisions

1. **Predict:** the automatic rate if you match only "reference and amount equal". Write a number for the month of section 8.3.
2. **Wrong version:** post every entry of `camt.053` *and* every payment of `camt.054`. Run A6 and look at the bank account.
3. Bill writer and reader, bank simulator, intake with five proofs, matcher, ledger, work list.
4. **Decisions you make live:** Up to which amount is a small difference written off, and who may change it? Is a late discount accepted? Does a payment without a reference that matches amount *and* payer's account close the invoice? Do you react to notices during the day, and with which account in between (S3.6 §4)?
5. Explain in 60 seconds why the statement posts and the notice explains.

<details markdown="1">
<summary><strong>Expected results (open after your own run)</strong></summary>

Step 1: 3,780 of 4,000 are exact, so 94.5%. The rules for discounts, small differences, part payments, overpayments, double payments, text numbers, charges and reversals add 195 items, 4.9 points. They are most of the code, and they decide about the target.

Step 2: the bank account grows by 3,928.00 and not by 2,108.00, because the batch of 1,820.00 is posted twice. The check "ledger = closing balance" finds it at once. Without this check, the month looks excellent.

</details>

<details markdown="1">
<summary><strong>Hint 1: the simulator first</strong></summary>

Write a function that takes a list of payments and returns the two files and the closing balance. Give each payment a label with its class. The matcher never sees the label, and the test compares decision and label. That is how you measure false matches.

</details>

<details markdown="1">
<summary><strong>Hint 2: order of the rules</strong></summary>

Bank reversal → reference known → number in the text → proposal → unassigned. Within "reference known": already closed, exact (with charge added), discount in time, small difference, part, too much. The first rule that fits decides, and it writes its name.

</details>

<details markdown="1">
<summary><strong>Hint 3: the counter payment</strong></summary>

Two amounts matter. The *bank line* gets 88.40. The *claim* gets 88.40 + 1.60. If you compare 88.40 with the invoice before you add the charge, the program writes a reminder for 1.60.

</details>

<details markdown="1">
<summary><strong>Hint 4: which reversal belongs to which payment?</strong></summary>

A reversal may carry the reference of the original, or only the bank's text. Try the bank's reference of the original, then reference and amount if exactly one assigned credit fits. Otherwise it goes to a person, at once: money is leaving.

</details>

---

## Sources

- [SIX, Implementation Guidelines QR-bill 2.4, 24 February 2026](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/ig-qr-bill-v2.4-en.pdf): content of the code, allowed pairs of account and reference, currency, validity.
- [SIX, Swiss Business Rules for Payments and Cash Management, SPS 2026, version 3.3](https://www.six-group.com/dam/download/banking-services/standardization/sps/business-rules-sps-2026-en.pdf): batch criteria (4.3), notices for instant payments and the bank reference of the single payment for finding duplicates (2.4.5), credits to a QR-IBAN without a reference (4.3.3).
- [SIX, Implementation Guidelines Cash Management, SPS 2026, version 2.3](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-cash-management-sps-2026-en.pdf): statement number restarting each year, reversal indicator, charges, pointer to the `camt.054`, bank reference for duplicate checks.
- Ten years for accounting records: general knowledge (Swiss Code of Obligations, Article 958f). Confirm it with the current text.
- Beat, his customers, all files and amounts are invented. The rules for differences are design advice.

Checked on 23 December 2026.
