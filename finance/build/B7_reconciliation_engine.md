# B7 — Reconciliation engine

> You build the control that compares your ledger with the acquirer's report and the bank statement, day after day, and you test it like an enemy: a generator plants errors, and your engine must find all of them without matching anything wrongly.

**Level:** project, stage 4 · **Needs:** B6, G15.6, G17.5 · **Look up:** R1, R7, R13, R14

---

## The task in one page

In B6 the acquirer and the bank were honest. Now they lose lines, send some twice, change amounts and pay a payout two times. Nobody tells you.

**What decides "done":**

1. **All planted breaks are found**, with the right class, at the latest on the day when they can be known.
2. **No false match.** Two records that don't belong together are never joined automatically.
3. **Every open item has an owner and an age.**

The second rule is the hard one. A break that you miss stays in the list of open items, and somebody will see it later. A false match hides *two* problems, and the list looks clean.

Work as in `practice/00_PRACTICE_SYSTEM.md` §2. Predict: *in 12 simulated months with 159,000 records, how many false matches does an engine produce that takes the first open item with the right amount?* Think about how many different amounts exist, and how many payouts are open on one day.

| Step | You build | Done when |
|---|---|---|
| 1 | Landing, control totals, canonical records, quarantine | T1, T2 |
| 2 | **The wrong way:** greedy matching by reference, then by amount. Score it with the generator | You have its number of false matches |
| 3 | The matcher as a pure function | T3, T4, T5 |
| 4 | Many days: open items, classes, owners, ages | T6, T7 |
| 5 | Decisions of people, postings | T8, T9 |
| 6 | The generator and the score | T10, T11 |

**What you start from:** the engine in G15.6 §7, the pipeline in G17.5 §6, and proof P10 of `lab/01_PROOFS.md`. P10's day is your first smoke test. Its classes `missing_in_settlement`, `amount_mismatch` and `timing` are called `missing_at_partner`, `amount_differs` and `timing` here. The board of G22.4 §7 can later sit on top.

## 1. The real system

Every company that handles other people's money compares its books with the world. The tool sits between four parties:

```text
 WHO DOES WHAT

 Ledger (B1, B6)      Acquirer               Bank A               Reconciliation
 ───────────────      ────────               ──────               ──────────────
 says what we         reports each sale,     says what really     compares, explains,
 believe              refund, dispute, fee   moved                never corrects silently
        │                   │                     │                      │
        └───────────────────┴──────── records ────┴─────────────────────▶│
                                                                          ▼
                                                    work list: class, owner, age
                                                    proposals: matches, postings
```

Public documentation shows what a good partner gives you. Adyen's settlement report has one line per event, with your own reference, the type and the batch number. Stripe's payout reconciliation report lists each transaction of a payout, and its column `payout_reference_token` contains the reference that is printed on your bank statement. Stripe also says where this ends: if you choose time and amount of a payout yourself (instant payouts), it can't tell you which transactions are inside. Then the matching is your work.

## 2. Simplifications

| Here | In reality |
|---|---|
| Statement as a small CSV | `camt.053` (B12, G17.1) |
| One currency, one acquirer, one bank account | Many; the pair (source, account) becomes a parameter |
| Two comparisons | Also ledger against general ledger, wallets against bank (G22.4 §3) |
| Tolerance rules in code | A table with owner, dates and approval |
| Tables and a command line, no screens | Case tool with search, comments, documents |

## 3. The two flows

**Information.** Two comparisons in a chain:

```text
 14 Dec            15 Dec                          15 Dec evening
 sales in B6       report ACQ-0041                 statement 349
    │                 │                                │
    ▼                 ▼                                ▼
 ledger items ──▶ [1 acquirer] ◀── lines      [2 bank] ◀── statement lines
                       │                          ▲
                       └── net per batch ─────────┤  expected movements
                           payouts from B6 ───────┘
```

Comparison 1, `acquirer`: each movement of `receivable:acquirer` against each report line, **gross with gross**, per operation (`V1/c1`, `V1/r1`). Comparison 2, `bank`: what should move on the account (net sum per batch, each payout) against the statement.

**Money:** none. The engine reads and proposes. Only its results lead to postings, and sometimes to a real payment, when somebody returns a duplicate.

## 4. Data model and postings

### 4.1 Tables

`landing`, `canonical` and `quarantine` are those of G17.5 §6, printed there for SQLite. The canonical record needs these fields: source, file, line, event, kind, our reference, partner's reference, batch, name, gross, fee, currency, time, business date, mapping version. B10 will feed other providers into the same shape.

`recon_records`, `recon_matches` and `recon_match_items` are those of G15.6 §6, with the constraint `one_active_match`. Changed or new:

```sql
ALTER TABLE recon_records ADD COLUMN due_on date;      -- ours: when the partner must show it

CREATE TABLE recon_runs (
  recon          text        NOT NULL,                 -- 'acquirer' or 'bank'
  as_of          date        NOT NULL,
  rules_version  int         NOT NULL,
  input_hash     text        NOT NULL,
  difference     bigint      NOT NULL,                 -- sum of ours - sum of theirs
  explained      bigint      NOT NULL,                 -- open ours - open theirs + accepted differences
  finished_at    timestamptz NOT NULL,
  PRIMARY KEY (recon, as_of, rules_version),
  CHECK (difference = explained)                       -- a run without proof can't be stored
);

CREATE TABLE recon_breaks (
  id             bigint  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  record_id      bigint  NOT NULL REFERENCES recon_records (id),
  class          text    NOT NULL,
  status         text    NOT NULL,                     -- machine `break` of R13
  owner          text    NOT NULL,
  opened_on      date    NOT NULL,                     -- never changed
  due_on         date    NOT NULL,
  candidates     jsonb   NOT NULL DEFAULT '[]',        -- record ids that a person should look at
  reopens        bigint  REFERENCES recon_breaks (id), -- after an undone match
  resolution     text,
  transaction_id uuid    REFERENCES transactions (id)
);
CREATE UNIQUE INDEX one_open_break ON recon_breaks (record_id, (class = 'fee_differs'))
  WHERE status IN ('open', 'in_work');
```

The strange index has a reason: a line can be matched correctly by its gross amount and still have a wrong fee. So `fee_differs` can stand on a matched record. All other classes stand on unmatched ones.

### 4.2 Classes, owners, deadlines

| Class | On | Meaning | Owner | Due |
|---|---|---|---|---|
| `timing` | ours | `as_of ≤ due_on` | payments team | `due_on` |
| `missing_at_partner` | ours | The due date is over | payments team | 1 business day |
| `amount_differs` | both sides | Same reference, other amount | finance operations | 2 days |
| `duplicate` | theirs | The reference has already been used by an earlier line | finance operations | Same day |
| `missing_in_ledger` | theirs | Report line that we don't know | payments team | 1 day |
| `unbooked_dispute` | theirs | A chargeback without entry | dispute team | Same day: a deadline runs |
| `fee_differs` | theirs | Fee isn't what the contract says | finance | 5 days |
| `bank_fee` | theirs | Charge of the bank | finance | 5 days |
| `unknown_receipt` | theirs | Money in, no reason | operations | 2 days |
| `unknown_debit` | theirs | **Money out**, no reason | risk | **Same day** |

If several classes fit one of their lines, the first in this order counts: `duplicate`, `amount_differs`, `unbooked_dispute`, `bank_fee`, then the one that is left for the source (`missing_in_ledger`, `unknown_receipt` or `unknown_debit`). `fee_differs` is separate. The kinds `chargeback` and `account_fee` are set by the translation, the second from the text `account fee`.

A class can change (`timing` becomes `missing_at_partner`). `opened_on` doesn't.

### 4.3 Postings

**Rule: every statement line is booked on the day it arrives.** If nobody knows its reason, it goes to suspense. Then the ledger's bank balance always equals the closing balance of the statement, and the open questions stand in accounts that have a name.

Report ACQ-0041 of the fixture in section 8, when the bank has credited 343.87. First the chargeback line, with D1 and D2 of R1 (50.00 from the café, 15.00 as dispute cost, both credited to `receivable:acquirer`). Then, in the books of Acme Pay, the settlement of the lines that we accept, key `batch:ACQ-0041`:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 288.87 | |
| `expense:acquirer-fees` | 6.13 | |
| `receivable:acquirer` | | 295.00 |

The fee of 6.13 contains 0.36 and 0.30 for the two lines that aren't ours. The acquirer has kept them, and gives them back if it takes the lines back. Those two lines, 30.00 and 25.00, are one transaction each, with the keys `bank-credit:349/1:4` and `bank-credit:349/1:7`, since both came with statement line 349/1. Here together:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 55.00 | |
| `suspense:receipts` | | 55.00 |

Check: 288.87 + 55.00 = 343.87. The receivable was 520.00. Minus 50, 15 and 295 leaves 160.00 = 80.00 (V02) + 20.00 (rest of V03) + 60.00 (V04). **The balance of the receivable is the list of open items.** Test it after each batch.

Batch ACQ-0042 arrives 3.00 short, within the tolerance:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 130.38 | |
| `expense:acquirer-fees` | 1.62 | |
| `expense:bank-fees` | 3.00 | |
| `receivable:acquirer` | | 135.00 |

| Other results | Posting in R1 |
|---|---|
| `unknown_receipt` | W3: debit bank, credit `suspense:receipts` |
| `unknown_debit`, `bank_fee` | E6: debit `suspense:payments`, credit bank; for the fee, E7 follows |
| Payout found on the statement | P2 |
| Amount corrected, difference given up | E1 and E2, E5 with approval |
| A person finds the payout behind an unknown debit | E11, kind `bank_debit_assigned`: debit `payout:in-transit`, credit `suspense:payments` |
| The unknown debit was a second execution | As E8, but out of suspense: debit `receivable:recall`, credit `suspense:payments` |

For the last line, widen the rule `duplicate_execution`: in R1 it credits only the bank, because there the duplicate is known at once. Acme then puts the same amount of its own money into the customer account (W13), since the missing money belonged to customers. The costs of Acme (6.13, 1.62, 3.00, 12.00, 15.00) are paid out of the customer account at first, so W13 or the next margin sweep has to respect them.

## 5. Interfaces

### 5.1 Files

The settlement report has the format of B6 §5.3, with a line number implied by its position. The statement:

```text
statement,line,booked_on,amount_minor,reference,name,text
349,OPENING,2026-12-15,500000,,,
349,1,2026-12-15,34387,ACQ-0041,,
349,2,2026-12-15,-35000,RUN-9,,
349,3,2026-12-15,-50000,PAY-3,Carla,
349,4,2026-12-15,-7500,,Ivo,
349,5,2026-12-15,-1200,,,account fee
349,CLOSING,2026-12-15,440687,,,
```

Our sign is already applied: plus means that we have more.

### 5.2 The matcher

```python
from collections.abc import Callable, Iterable
from datetime import date
from typing import Literal, NamedTuple


class Record(NamedTuple):
    id: str
    day: date
    amount: int                                   # minor units, plus = we have more
    ref: str | None = None                        # cleaned; the original stays in `raw`
    name: str | None = None
    batch: str | None = None                      # ours: the payout file in which we sent it
    kind: str = ""
    fee: int = 0
    due: date | None = None                       # ours only


class Match(NamedTuple):
    rule: str
    ours: tuple[str, ...]
    theirs: tuple[str, ...]
    difference: int                               # ours minus theirs


class Finding(NamedTuple):
    record_id: str
    side: Literal["ours", "theirs"]
    cls: str
    candidates: tuple[str, ...]


class Result(NamedTuple):
    matches: tuple[Match, ...]                    # new, automatic
    findings: tuple[Finding, ...]                 # one per open record, plus wrong fees


class Rules(NamedTuple):
    version: int
    tolerance_minor: int                          # 0 for `acquirer`, 500 for credits at the bank
    days_apart: int
    expected_fee: Callable[[Record], int] | None


def reconcile(ours: Iterable[Record], theirs: Iterable[Record], matched: Iterable[Match],
              rules: Rules, as_of: date) -> Result: ...
```

No database, no clock, no randomness. `ours` and `theirs` contain **all records of the window**, also those that are already matched. Section 5.3 shows why.

### 5.3 The matching rules

They run in this order, over the open records, sorted by day and id.

| Pass | Belongs together | Extra condition | Result |
|---|---|---|---|
| 1 | Same reference, same amount | The reference exists once on our side. If theirs has it several times, only the first line | Automatic |
| 2 | A line whose reference is the name of our payout file = the sum of **all** items of this file | No item of the file is matched already | Automatic |
| 3 | Same reference, credit up to 5.00 short | `bank` only; one record on each side has this reference | Automatic, difference booked |
| 4 | Same amount and same name, no reference on their line, at most 3 days apart | **Unique on both sides, counted over all records of the window, matched or not** | Automatic |
| 5 | Same amount, at most 3 days apart, no reference, names not in contradiction | None | Candidates for a person. Both records stay open |

For `acquirer`, only pass 1 is allowed: a card report without a reference is an error, not a puzzle. Items of a payout file are never joined by pass 4 or 5, but they count when pass 4 looks for twins.

Three details decide the project:

- **Pass 4 counts matched records too.** G15.6 counts only the open ones. Suppose Acme sends Carla two payouts of 500.00. The bank executes the first one twice and the second never, and the repetition comes without a reference. After pass 1, exactly one payout and one line are open, same amount, same name. They look like a perfect pair. If you join them, a lost payout and a double payment disappear together.
- **A proposal doesn't close anything.** If a proposed pair disappears from the list of breaks, an unconfirmed guess hides two open items.
- **Pass 5 has no uniqueness condition**, because it only collects candidates. Show all of them.

### 5.4 Commands

| Command | Does |
|---|---|
| `recon load <source> <file>` | Lands, checks, translates. Exit code 1 and an alert if a control total is wrong |
| `recon run --as-of 2026-12-16` | Both comparisons, for the day that has ended. Refuses to run if an expected file is missing |
| `recon breaks --owner risk` | The work list, oldest first |
| `recon confirm`, `recon undo`, `recon close <break> --reason … --evidence …` | Decisions, with the person's name |
| `recon score <truth file>` | Section 8, T10. Test systems only |

**What a run as of day D sees:** reports and statements dated up to D, payouts ordered and batches reported up to D, but our card operations only if they were captured *before* D. A sale of day D can't be in a report yet, so it would only fill the list.

Events: `batch.reconciled`, `batch.part_matched`, `break.open`, `break.written_off` (R13).

## 6. State machines

`batch` and `break` come from R13. A match has its own small life:

```text
 pass 1 to 4 ─────────────▶ confirmed ──▶ undone
 person proposes ─▶ proposed ─┬─▶ confirmed   (second person)
                              └─▶ undone
```

| Situation | Rule |
|---|---|
| A match is undone | Its items become inactive. New breaks open with `reopens` and with the **old** `opened_on` |
| A partner appears late | `open` or `in_work` → `matched`, by the engine |
| Unknown | `timing` is the honest "we don't know yet". It ends by itself: matched, or `missing_at_partner` when `due_on` is over |
| Closing by hand | Needs reason and evidence. A write-off needs a limit and a second person |

## 7. Failure list

| # | Injected | What must stay true |
|---|---|---|
| F1 | File missing, empty, cut, sent twice, or with a wrong total | No run on incomplete data; nothing is loaded twice |
| F2 | Statement 351 arrives before 350, or its opening balance isn't the last closing balance | Refused, with a clear message |
| F3 | Every error of the generator (T10) | The three rules of "done" |
| F4 | Two errors that cancel each other: +80.00 and −80.00 | Two breaks, although the balances agree |
| F5 | The engine is killed in the middle of a run | No half run is visible; the repetition gives the same result |
| F6 | A corrected report replaces an old one | Matches of vanished lines are undone, and the ledger is corrected by a new entry |
| F7 | One person tries to confirm the own proposal | Refused by the database |

## 8. Acceptance tests

**The fixture.** Three days, small enough for paper. Work it out by hand before you run anything. The contract: 1.20% per sale, no fee on refunds, CHF 15.00 per dispute. Cut-off 23:00.

Our items on `receivable:acquirer`:

| Reference | Amount | Captured | Due |
|---|---|---|---|
| V01/c1 | 42.50 | Mon 14, 12:01 | Tue 15 |
| V02/c1 | 80.00 | Mon 14, 13:20 | Tue 15 |
| V03/c1 | 120.00 | Mon 14, 15:05 | Tue 15 |
| V04/c1 | 60.00 | Mon 14, 23:40 | Wed 16 |
| V05/c1 | 30.00 | Mon 14, 16:30 | Tue 15 |
| V06/c1 | 200.00 | Mon 14, 17:10 | Tue 15 |
| V01/r1 | −12.50 | Mon 14, 18:00 | Tue 15 |
| V11/c1 | 75.00 | Tue 15, 11:00 | Wed 16 |

The reports (gross, fee). ACQ-0041 on Tuesday, net 343.87, and ACQ-0042 on Wednesday, net 133.38:

| ACQ-0041 | Reference | Gross | Fee | | ACQ-0042 | Reference | Gross | Fee |
|---|---|---|---|---|---|---|---|---|
| 1 | V01/c1 | 42.50 | 0.51 | | 1 | V04/c1 | 60.00 | 0.72 |
| 2 | V03/c1 | 100.00 | 1.20 | | 2 | V11/c1 | 75.00 | 0.90 |
| 3 | V05/c1 | 30.00 | 0.36 | | | | | |
| 4 | V05/c1 | 30.00 | 0.36 | | | | | |
| 5 | V06/c1 | 200.00 | 3.40 | | | | | |
| 6 | V01/r1 | −12.50 | 0.00 | | | | | |
| 7 | V09/c1 | 25.00 | 0.30 | | | | | |
| 8 | CB-7 (chargeback) | −50.00 | 15.00 | | | | | |

Payouts of Tuesday, due on Wednesday: PAY-1 Beat 250.00 and PAY-2 Dana 100.00, both in file `RUN-9`; single orders PAY-3 Carla 500.00, PAY-4 Carla 500.00, PAY-5 Ivo 75.00, PAY-6 Sol 40.00.

| Statement 349, Tue 15 | Amount | Reference, name | | Statement 350, Wed 16 | Amount | Reference, name |
|---|---|---|---|---|---|---|
| Opening | 5,000.00 | | | Opening | 4,406.87 | |
| 1 | 343.87 | ACQ-0041 | | 1 | 130.38 | ACQ-0042 |
| 2 | −350.00 | RUN-9 | | 2 | −500.00 | –, Carla |
| 3 | −500.00 | PAY-3, Carla | | 3 | −40.00 | –, – |
| 4 | −75.00 | –, Ivo | | 4 | 77.00 | –, C. Meier |
| 5 | −12.00 | account fee | | | | |
| Closing | 4,406.87 | | | Closing | 4,074.25 | |

- **T1, intake.** Each file once with a missing line, a changed digit, twice, and empty: refused, with nothing in `canonical`. A line with an unknown kind goes to quarantine, and lines read = good + quarantined.
- **T2, translation.** `V03/c1`, ` v03/C1 ` and `V03/c1/INV` lead to the same clean reference, and the original text is kept. A bank file that writes `DBIT 500.00` gives −50000.
- **T3, pass by pass.** For each pass one example that matches and one that just doesn't: 5.00 and 5.01 of tolerance; 3 and 4 days; a payout file with one item missing in the sum; a reference that exists twice on our side.
- **T4, the pair that isn't one.** Only PAY-3, PAY-4 and the lines 349/3 and 350/2. Expected: one match, two breaks. Then change pass 4 so that it counts only open records, and see the false match.
- **T5, invariants**, on the fixture and on 1,000 random inputs: each record is in at most one active match; matched + open = all; `difference = explained`; the result doesn't depend on the order of the input; a second run changes nothing.
- **T6, the fixture.** After the run of Thursday 17:

<details markdown="1">
<summary><strong>Expected result</strong> (open after your work on paper)</summary>

| Comparison | Day | Sum ours − sum theirs | Explained by |
|---|---|---|---|
| acquirer | Tue | 520.00 − 365.00 = 155.00 | (80 + 120 + 60) − (100 + 30 + 25 − 50) |
| acquirer | Wed, Thu | 595.00 − 500.00 = 95.00 | (80 + 120) − (100 + 30 + 25 − 50) |
| bank | Tue | −1,121.13 − (−593.13) = −528.00 | (−500 − 40) − (−12) |
| bank | Wed, Thu | −987.75 − (−925.75) = −62.00 | (−500 − 40) − (−12 − 500 − 40 + 77) + 3.00 tolerance |

| Open on Thursday | Class | Opened | Candidates |
|---|---|---|---|
| V02/c1 | `missing_at_partner` (`timing` on Tuesday) | Tue | |
| V03/c1 and ACQ-0041 line 2 | `amount_differs`, both | Tue | each other |
| ACQ-0041 line 4 | `duplicate` | Tue | line 3 |
| ACQ-0041 line 5 | `fee_differs`: 3.40 instead of 2.40 | Tue | |
| ACQ-0041 line 7 | `missing_in_ledger` | Tue | |
| ACQ-0041 line 8 | `unbooked_dispute` | Tue | |
| 349 line 5 | `bank_fee` | Tue | |
| PAY-4 | `missing_at_partner` (`timing` until Wednesday) | Tue | 350 line 2 |
| PAY-6 | `missing_at_partner` (`timing` until Wednesday) | Tue | 350 line 3 |
| 350 line 2 | `unknown_debit` | Wed | PAY-4 |
| 350 line 3 | `unknown_debit` | Wed | PAY-6 |
| 350 line 4 | `unknown_receipt` | Wed | |

V04 was `timing` on Tuesday and matched on Wednesday: no person ever saw it. PAY-5 is matched by pass 4, RUN-9 by pass 2, ACQ-0042 by pass 3. A break disappears from this list only after a decision. Booking CB-7, for example, adds our entry, and then pass 1 finds the partner.

</details>

- **T7, owners and ages.** Every open row has an owner and a due date. On 24 December, V02 is 9 calendar days old, also after its class changed and after a match was made and undone.
- **T8, decisions.** A person confirms PAY-6 with 350/3: the posting `bank_debit_assigned`, both breaks `matched`. The bank admits that 350/2 repeats PAY-3: its 500.00 move from suspense to `receivable:recall`, the break is `solved`, and PAY-4 stays open and is sent again *with the same reference*.
- **T9, books.** After the postings of 4.3, `bank:customer-funds` equals 4,074.25 on Wednesday, and `receivable:acquirer` 100.00 = 80.00 + 20.00.
- **T10, the generator.** Seeds, 20 business days each. Write the truth (which records belong to the same event) to a separate file that the engine can't read.

| Part | Normal life | Planted |
|---|---|---|
| Card operations | 300 a day, 10% refunds; half of the amounts from five values such as 4.50 and 20.00; 3% after the cut-off | 0.2% each: dropped, other amount, doubled in the report, unknown to us, wrong fee. A dispute on 30% of the days |
| Batches | One credit per report, 8% of them up to 5.00 short | 5% never credited, 7% short by more than 5.00 |
| Payouts | 40 a day to eight names, half of the amounts from four values; 20 in a file, 20 single. Of the single lines, 4% lose the reference and 1% also the name | 1% never executed, 1% executed again on the next day, half of these without a reference |
| Statement | – | Account fee on 20% of the days, unknown credit on 40% |

Run at least 12 seeds and three days beyond the last one. Score:

| Number | Target |
|---|---|
| Planted items that never appear with the right class, from the day when they can be known | 0 |
| Automatic matches whose two sides don't come from the same events | 0 |
| Open items without owner or due date | 0 |
| Items without a planted cause in the list, apart from `timing` and items with candidates | 0 |
| Items with candidates, for a person | As few as the first four allow |

- **T11, sabotage.** Switch each condition of 5.3 off, one at a time, and score again.

<details markdown="1">
<summary><strong>Results of a reference engine</strong> (open after your own run)</summary>

12 seeds, 159,173 records, 1,183 planted items.

| Engine | Planted items missed | False matches | Items for a person |
|---|---|---|---|
| Rules of 5.3 | 0 | 0 | 242 |
| Pass 4 counts only open records | 1 | 1 | 80 |
| Greedy: the first open item with the right amount | 9 | 8 | 0 |

Eight false matches among 77,000 don't look like much, 0.01%. But look at what they hid: payouts that were never executed, joined with debits that nobody ordered. The error rate among the *planted* payout problems is what counts.

The second line is the lesson of this project. Its match rate is higher, its list is shorter, and one lost payout is gone. The price of safety is 162 more items for people in twelve simulated months. Whether that is too many is a decision of finance. It isn't one that a developer takes by loosening a rule.

</details>

- **T12, size.** Double the number of records per day. The time of a run may grow by at most 2.5 times. If it grows four times, a pass compares everything with everything.

## 9. Operations

| Metric | Alert |
|---|---|
| Run finished, lines read, both sums not zero (REC-05) | No result by 09:00. Alert on the *missing* result |
| `difference − explained` | Not zero: engine bug, stop postings |
| Automatic share per pass and per source | A fall of 0.3 points; also a sudden **rise** |
| Open breaks: number, sum of absolute amounts, franc-days (G22.4 §6) | Rises for five days |
| `unknown_debit` | Each one, at once, to risk |
| Batches without report, reports without credit | One business day |
| Planted errors found, weekly, on a copy of real data | Fewer than all |

**Runbook "300 breaks this morning, normally 20".** 1. One source or all? 2. Look at the files first: number, count, total, format, date. 3. Group by class and by hour. Hundreds of equal breaks have one cause, such as a new cut-off or a changed reference. 4. Close nothing by hand. Repair the input or the rule and run again. 5. Inform treasury if payouts may be affected.

**Deployment.** A rule change gets a new `rules_version` and first runs beside the old one on the last month. A person looks at every pair that only one version matches. Finance approves tolerances, engineering can't. Postings by the engine are switched on class by class, after weeks of proposals that were always accepted.

## 10. Security and compliance notes

- **Separation.** Who can create a payout may not close its break. Who writes a rule may not approve it (R14, ACC-04, REC-04). The table forbids `confirmed_by = created_by`.
- **The write-off is an attack surface.** Many write-offs just below the limit are a warning sign. Report them per person and month.
- **Names and texts of bank statements are personal data.** Keep the raw lines as long as the booking evidence has to be kept, with few readers (G18.7). The generator uses invented names. Never copy production files into a test system.
- **Card numbers:** a report that contains them is refused at landing or cleaned there (G17.5 §2).
- **Evidence:** the run, its input hash, the rules version and every decision stay readable for years. An auditor will pick one closed break and ask why.

## 11. The gap to production

| Missing | What it takes |
|---|---|
| Sources | Contracts for reports and statements, formats per partner, a contact who answers |
| Law | In many places a duty to reconcile customer money daily and to keep evidence (G18.9, G22.4 §9). Bre-B, for example, has its own rules (C3.12) |
| Volume | Partitions per day, parallel runs per account, archives |
| Variety | Currencies, several captures per payment, reserves at the acquirer, corrections of old months |
| People | Finance operations with cover for holidays, a rules owner, a deadline for each class |
| Trust | Months of running beside the old process before anybody switches that one off |

## Hints

<details markdown="1">
<summary><strong>1 · Where to begin</strong></summary>

Write the proof before the first pass: a function that takes records and matches and checks "each record once" and "difference = explained". With zero matches it already holds: everything is open. Add one pass at a time, and call it after each.

</details>

<details markdown="1">
<summary><strong>2 · Duplicates disturb pass 1</strong></summary>

Don't demand that the reference is unique on *their* side. Then a doubled line would open three breaks instead of one, and the good sale would look bad as well. Take the first line, and let the class `duplicate` look at all lines with this reference, matched ones included.

</details>

<details markdown="1">
<summary><strong>3 · The score reports false alarms at the end of the simulation</strong></summary>

Sales after the last cut-off belong to a report that your generator never sent. Let it send one more report, and evaluate three days later.

</details>

<details markdown="1">
<summary><strong>4 · A planted break isn't found on time</strong></summary>

Check `due_on`. Sales are due with the next report, payouts one business day after the order, and batch credits one business day after the report. `timing` is allowed *on* the due date and not after it.

</details>

## Decisions to write down

1. What is your tolerance for a credit from the acquirer, who approved it, and what does it cost per year?
2. Would you let the engine send PAY-4 again automatically? Which mistake would that cause in the case of T4?
3. Your manager wants a match rate of 99.9% by Friday. What do you offer instead of a weaker pass 4?

🎯 **Interview sentence:** "I tested my reconciliation with planted errors: 1,183 in 159,000 records, all found, no false match. The bug that taught me most was a uniqueness check that looked only at open items. It paired a lost payout with a double payment, and the report was green."

(Use your own numbers.)

## Sources

- [Stripe, payout reconciliation report](https://docs.stripe.com/reports/payout-reconciliation): transactions per payout, `payout_reference_token`, limits with instant payouts. Page read.
- [Adyen, settlement details report](https://docs.adyen.com/reporting/settlement-reconciliation/transaction-level/settlement-details-report): own reference, type and batch number per line. Page read.
- The rules, classes, deadlines, fixture and generator are designs for this course with invented data. The expected results and the scores come from a reference engine that was run.

Checked on 22 December 2026.
