# B9 — Basic core banking system

> You build the core of a small bank: accounts, interest, overdrafts, loans, and a night that turns one business day into the next. After thirty simulated days, every detail must equal the general ledger to the cent.

**Level:** project, stage 5 · **Needs:** B2, B3, G16.5 · **Look up:** R1, R13

---

**What you start from.** `ledger.py` (G14.1, or your B1), the holds of B2, the three rails of B3, `lending.py` (G16.5). G16.1 and G16.2 are the theory. G16.2 contains a small `eod.py` that stops the bank for the night. This project removes that comfort: **the bank stays open while the day is being closed.**

**How you work.** Predict, build the wrong way, break it, decide, fix, keep the evidence (`practice/00_PRACTICE_SYSTEM.md` §2). Write these three predictions down before you start:

1. You round each night's interest to centimes and add the nights up. How far off is Ana's interest after 16 nights on 10,000.00 at 1%?
2. You store "days past due" and add one each night. What does the counter say on the evening when a payment from last week is found?
3. The process is killed at a random moment in each of thirty nights. How many entries are doubled in your first version?

Tests 2, 4 and 6 in section 8 give the answers.

## 1. The real system

A **core banking system** is a bank's official record of its contracts with customers and of every change in their balances (G16.1). The **end of day** (EOD) applies the passing of time to all of them: interest, fees, instalments, provisions, and the totals for the **general ledger** (GL), the accounting of the whole company.

*Documented:* Oracle's manual for its FLEXCUBE bank software divides the cycle into stages. After *end of transaction input*, users can enter nothing more for the day. After *end of financial input*, the system itself posts nothing more either. The first stage can't be reached while entered transactions wait for approval, or while the day's debits and credits differ. Each batch has a status, and an aborted one can be started again. You will build these ideas: closing in steps, a gate, and a repeatable step.

```text
 Channel (you)      CORE                                            Outside
 ───────────────────────────────────────────────────────────────────────────────────
 customer orders ─▶ contracts · products · posting engine ◀──▶ rails of B3
                    │                                             (Bank B, central bank)
 operator ────────▶ end of day: accrue ▸ interest ▸ fees ▸ collect ▸ provide
                    │            ▸ controls ▸ export ▸ statements
                    └─ loan engine (contract, schedule, payments)
                                       │ daily totals
 finance ◀──────────────────────── GENERAL LEDGER (a separate database)
```

## 2. Simplifications

- One bank (Bank A), one currency (CHF), one legal entity. Every calendar day is a business day.
- Interest on accounts: ACT/365, half up, paid or charged at the end of each calendar month. Loans: 30E/360, which means that each month counts 30 days and day 31 counts as day 30.
- No tax on interest, no late interest on loans, no early repayment. Default interest, tax and G16.5's new schedule versions are extensions.
- The probabilities of default are the invented ones of G16.5: 2%, 20%, 100%, with a loss of 60%.
- Identity checks, screening and monitoring belong to B13.

## 3. The two flows

**Information flow** of the close of 30 June. Orders for 1 July arrive meanwhile:

```text
 Channel          Core                     EOD worker             General ledger
   │                │ ◀── close 30 June ──────│                        │
   │                │  30 June: closing       │                        │
   │                │  1 July: open           │                        │
   │── order ──────▶│ booked on 1 July        │ accrue, interest, fees │
   │◀── done ───────│                         │ collect, provide       │
   │                │                         │ controls: all equal    │
   │                │                         │── batch 2027-06-30 ───▶│
   │                │                         │◀── accepted ───────────│
   │                │  30 June: closed ◀──────│                        │
```

**Money flow** in the same night: nothing moves between banks. All changes are inside Bank A's books.

```text
 savings interest paid      Bank A owes Ana    +4.38     Bank A owes "accrued interest"  -4.38
 overdraft interest         Carla owes Bank A  +0.69     "accrued claim"                 -0.69
 monthly fees, 3 accounts   Bank A's claims and debts change by 15.00, its income rises by 15.00
 export to the GL           nothing: it is a message about money
```

Only transfers over B3's rails change Bank A's balance at the central bank (`bank:central-bank`).

## 4. Data model and postings

Add these tables to the ledger. The other tables (`customers`, `arrangements`) are in G16.1, `loan_schedules` and `loan_payments` in G16.5, `gl_batches`, `gl_batch_items` and `gl_lines` in G14.7. `product_terms` below replaces the table `products` of G16.1, so an arrangement names only its product, and the day decides which terms apply. `loan_payments` has three dates; `known_on` in section 5 means `booked_on`, because "what did we know on day *d*" is a question about business days. The export takes the transactions with `booked_on = d`, not all that are new.

```sql
CREATE TABLE transaction_dates (
  transaction_id uuid PRIMARY KEY REFERENCES transactions (id),
  booked_on      date NOT NULL,                  -- business day: statement, controls, GL
  value_on       date NOT NULL                   -- counts for interest from this night on
);
CREATE TABLE product_terms (                     -- versions; a row is never changed
  product        text   NOT NULL,
  valid_from     date   NOT NULL,
  credit_bps     int    NOT NULL,                -- 100 = 1.00 % a year on positive balances
  debit_bps      int    NOT NULL,                -- on negative balances
  overdraft_minor bigint NOT NULL CHECK (overdraft_minor >= 0),
  monthly_fee_minor bigint NOT NULL,
  created_by     text   NOT NULL,
  approved_by    text   NOT NULL CHECK (approved_by <> created_by),
  PRIMARY KEY (product, valid_from)
);
CREATE TABLE accruals (                          -- sub-ledger behind the accrued-interest accounts
  account        text   NOT NULL,
  side           text   NOT NULL CHECK (side IN ('credit', 'debit')),
  period_start   date   NOT NULL,                -- first night of the month it belongs to
  posted_on      date   NOT NULL,                -- the business day that was being closed
  change_minor   bigint NOT NULL CHECK (change_minor <> 0),
  PRIMARY KEY (account, side, period_start, posted_on)
);
CREATE TABLE provisions (loan_id bigint, day date, target_minor bigint NOT NULL,
                         PRIMARY KEY (loan_id, day));
CREATE TABLE bank_days (
  day            date PRIMARY KEY,
  state          text NOT NULL CHECK (state IN ('open', 'closing', 'stopped', 'controlled',
                                                'export_unknown', 'exported', 'closed'))
);
CREATE TABLE eod_steps (day date REFERENCES bank_days, step text, finished_at timestamptz NOT NULL,
                        PRIMARY KEY (day, step));
CREATE TABLE eod_rates (                         -- the rates that this night really used: never changed
  day date REFERENCES bank_days, product text, credit_bps int NOT NULL, debit_bps int NOT NULL,
  PRIMARY KEY (day, product));
```

**The chart** (invented numbers; the second column is what the export maps to):

| Ledger account | GL | Detail behind it |
|---|---|---|
| `bank:central-bank` | 1000 | B3's settlement statement |
| `loan:<id>` | 1200 | Loan engine: principal owed |
| `interest-receivable:loans` | 1210 | Loan engine: interest accrued minus paid |
| `allowance:credit-losses` | 1290 | `provisions`, latest target per loan |
| (no ledger account) overdrafts | 1300 | Accounts below zero |
| `interest-receivable:overdrafts` | 1310 | `accruals`, side debit, minus interest already charged |
| `deposit:<customer>:current`, `…:savings` | 2100, 2200 | The accounts |
| `interest-payable:savings` | 2300 | `accruals`, side credit, minus interest already paid out |
| `transfer:in-transit`, `clearing:interbank` | 2500, 2510 | Transfers by state |
| `loan-unapplied` | 2600 | Loan engine: `unapplied` |
| `suspense:receipts` | 2900 | Work list |
| Equity, interest income, fees, interest expense, credit losses | 3000, 4000, 4100, 5000, 5100 | – |

R1 uses one accrual account per customer. Here there is one per product, with a sub-ledger behind it, because one posting per account and night is too much for a real bank (G16.2 §4). This choice makes the final check worth something: **the detail comes from other tables than the total.**

**Two rules decide the project:**

> **Target minus posted.** Interest, provisions, loan allocation and the overdraft line in the GL are all computed as a correct total, and only the change is posted.
>
> **Closing day *d* sees only entries with `booked_on <= d`.** Inside this set, `value_on` decides from which night an entry counts.

The accrual of day *d* for one account and one month, by hand:

```text
 target = sum over the nights n of the month, n <= d, of
          balance(booked_on <= d, value_on <= n) x rate valid on night n / 365       round once
 change = target - sum of change_minor already stored for this month
```

Compute it for the current month *and* for each earlier month whose balances were changed by a late value date. Months belong to the interest engine only; the entry is always booked today. Whatever the night itself books on customer accounts (interest, fees, collection) has `booked_on = d` and `value_on = d + 1`. The rows in `accruals` are written in the same database transaction as their posting.

One exception has two sides. A collection is debited from Beat's account with `value_on = d + 1`, but in the loan engine it is a payment *of day d*: `value_date = booked_on = d`. Otherwise everybody who pays by collection would be one day late.

**Entries.** Payments follow R1: A1 (internal), A2 to A4 (batch), A5 (instant), A8 (unknown receiver), L1 (loan paid out). The entries of the night are below, with the amounts of the golden run in section 8.

Books of Bank A, accrual for savings, closing 2 July. It contains 0.39 for July and 0.17 for June, repaired:

| Account | Debit | Credit |
|---|---|---|
| `expense:interest` | 0.56 | |
| `interest-payable:savings` | | 0.56 |

Books of Bank A, accruals for overdrafts and loans, closing 20 June:

| Account | Debit | Credit |
|---|---|---|
| `interest-receivable:overdrafts` | 0.10 | |
| `interest-receivable:loans` | 1.67 | |
| `income:interest` | | 1.77 |

Books of Bank A, interest credited to Ana, closing 30 June:

| Account | Debit | Credit |
|---|---|---|
| `interest-payable:savings` | 4.38 | |
| `deposit:ana:savings` | | 4.38 |

Books of Bank A, overdraft interest and fee charged to Carla, closing 30 June (two transactions, shown together):

| Account | Debit | Credit |
|---|---|---|
| `deposit:carla:current` | 5.69 | |
| `interest-receivable:overdrafts` | | 0.69 |
| `income:customer-fees` | | 5.00 |

Books of Bank A, collection from Beat, closing 1 July. 1,029.37 is due and 300.00 is there:

| Account | Debit | Credit |
|---|---|---|
| `deposit:beat:current` | 300.00 | |
| `interest-receivable:loans` | | 26.67 |
| `loan:L1` | | 273.33 |

Books of Bank A, 8 July, the rest is found in suspense and assigned with value date 1 July:

| Account | Debit | Credit |
|---|---|---|
| `suspense:receipts` | 729.37 | |
| `loan:L1` | | 729.37 |

Books of Bank A, provision, closing 8 July (target 59.97, before 68.72):

| Account | Debit | Credit |
|---|---|---|
| `allowance:credit-losses` | 8.75 | |
| `expense:credit-losses` | | 8.75 |

**The overdraft line.** Carla's account is one ledger account, mapped to 2100. In the GL her −205.69 must appear as an asset (G16.1 §6). So the export adds one journal per day: target of 1300 = sum of all balances below zero, minus what 1300 already has. General ledger of Bank A, 30 June (200.00 were there since the 28th):

| Account | Debit | Credit |
|---|---|---|
| 1300 Overdrafts | 5.69 | |
| 2100 Current accounts | | 5.69 |

## 5. Interfaces

**Core, called by channels and by the payment hub** (names of G16.4):

| Call | Idempotent by | Refusals |
|---|---|---|
| `POST /accounts` | `Idempotency-Key` | unknown product |
| `GET /accounts/{id}/balance?booked_on=…` | – | – |
| `POST /holds` = `reserve` | `payment_id` | `not_enough_money`, `account_blocked` |
| `POST /postings` = `book` | `payment_id` + `event_kind` | `no_rule`, `account_blocked` |
| `DELETE /holds/{payment_id}` = `release` | `payment_id` | – |
| `POST /credits` = `credit` | `rail_reference` | `account_closed` → suspense |
| `POST /loans` | `Idempotency-Key` | – |
| `GET /loans/{id}/position?as_of=…&known_on=…` | – | – |
| `POST /suspense/{transaction_id}/assign` ✱ | `transaction_id` | `already_assigned` |

✱ waits until another person confirms it with `POST /approvals/{id}`.

```json
{"request":  {"payment_id": "o3", "event_kind": "transfer_out", "account": "deposit:carla:current",
              "amount_minor": 90000, "currency": "CHF"},
 "response": {"transaction_id": "5b0e…", "booked_on": "2027-06-28", "value_on": "2027-06-28",
              "balance_minor": -20000, "available_minor": 30000}}
```

The other two bodies that the golden run needs:

```json
{"POST /loans": {"loan_id": "L1", "account": "deposit:beat:current", "principal_minor": 600000,
                 "rate_bps": 1000, "first_due": "2027-07-01", "instalments": 6},
 "POST /suspense/7c1f…/assign": {"to": "loan:L1", "value_on": "2027-07-01", "reason": "found by name"}}
```

The caller never sends `booked_on`; the core sets it to the open day. A `value_on` in the past needs a reason and a second person. For a payment from outside, the rail's message gives the value date.

**Operator:** `POST /days/{day}/close` starts or continues the run, `GET /days/{day}` shows state, steps and failed controls. `POST /days/{day}/corrections` ✱ is the only call that names a day: it books an entry on the day that is `stopped`, and answers `day_closed` in every other state. **Events** (R13 §4, where the first three are called `bank_day.*`): `day.closing`, `day.stopped`, `day.closed`, `account.*`, `loan.in_arrears`, `loan.current`, `loan.defaulted`.

**File for the general ledger,** one per day. The batch number is the date, so a repetition is recognisable:

```text
 H;BANK-A;2027-07-08;CHF
 L;1200;0.00;729.37
 L;1210;1.38;0.00
 L;1290;8.75;0.00
 …
 T;<number of lines>;<sum of debits>;<sum of credits>
```

**Statement:** opening balance, entries by `booked_on` with their value date, closing balance, a number without gaps.

## 6. State machines

`account`, `loan`, `hold`, `transfer_out`, `transfer_in` and `bank_day` come from R13. The last one was made for this project (R13 §3.23):

```text
 open ──▶ closing ──▶ controlled ──▶ exported ──▶ closed
             │ ▲           │            ▲
 control     ▼ │ corrected │ no answer  │ "batch 2027-07-08 is here", or sent again
 fails     stopped         ▼            │ with the same number
                      export_unknown ───┘
```

- There is always exactly one `open` day. `close` changes it to `closing` and opens the next one in **one** database transaction.
- At most one day is between `closing` and `exported`. A day can't be closed before the day before it.
- `stopped`: a control failed. Tomorrow's payments go on. No figure leaves the bank.
- `export_unknown`: the GL didn't answer. Ask for the batch by number, or send the *same* file again. Never build a new batch.
- A dead worker leaves `closing`. That isn't an error state: the next start continues with the first step that isn't in `eod_steps`.
- An outgoing transfer in state `unknown` doesn't stop the night. Its amount stays in `transfer:in-transit`, on a list with an age.

⚠️ `eod_steps` only saves time. If the process dies after a step and before its row, the step runs twice. The posting keys (`accrual:savings:2027-07-02`, `interest:<account>:2027-06-30`, `fee:<account>:2027-06-30`, `collect:L1:2027-07-01`, `provision:L1:2027-07-08`) must make that harmless.

## 7. Failure list

| # | Inject | What must stay true |
|---|---|---|
| F1 | Kill the process after a random posting, every night | The final books are the same as without crashes |
| F2 | Two workers start the same close | One does the work; no doubled entry |
| F3 | Orders for *d + 1* arrive before and during the close of *d* | The figures of *d* don't change |
| F4 | An entry with a value date in an interest month that is already paid | The missing interest is posted now; no old entry changes |
| F5 | Somebody overwrites the rate in `product_terms` instead of adding a version | The control stops the night |
| F6 | A manual posting of 0.01 on `interest-payable:savings`, balanced against an expense | Books balance; the control against `accruals` stops the night |
| F7 | The GL takes the file and the answer is lost | One batch in the GL |
| F8 | Beat spends his money at 00:10, while the close of 1 July wants to collect it | Never below zero through a collection; what was collected is stored once and never recomputed |

F8 is the exception to the rule of repeatable calculation. A collection is an *action* on live money: it needs the lock and the live balance (G14.4). It takes the smaller of the open amount, the balance booked up to *d* and the live balance, never the overdraft. The result is a fact that a second run reads and doesn't decide again.

## 8. Acceptance tests

**The golden run.** Start on 15 June 2027, close thirty days, the last one is 14 July. Terms: *everyday* 0% credit, 12% debit interest, overdraft 500.00, fee 5.00 a month in full, also in the month of opening. *Savings* 1%, no fee. Money from other banks arrives by gross settlement (A5). Batch orders are given after the last file of B3, 14:30, so they settle on the next day. (B3 is closed at weekends; no batch payment here falls on one.)

| Booked on | Event | CHF |
|---|---|---|
| 15 June | Capital paid in | 50,000.00 |
| | From other banks: Ana current, Ana savings, Carla current | 3,000.00, 10,000.00, 200.00 |
| | Loan L1 to Beat's current account, 10%, six instalments on the 1st, July to December | 6,000.00 |
| 16 June | Beat → Bank B, batch; settled 17 June | 5,695.00 |
| 20 June | Carla → Ana's current account, internal | 500.00 |
| 25 June | Carla's salary from outside | 1,000.00 |
| 28 June | Carla → Bank B, batch; settled 29 June | 900.00 |
| 1 July | From Bank B, no usable reference → suspense | 729.37 |
| 2 July | To Ana's savings, **value date 28 June** | 2,000.00 |
| 8 July | The 729.37 is assigned to L1, value date 1 July | |
| 14 July | Ana's current account → Bank B, batch, accepted, not cleared yet | 100.00 |

**The schedule of L1.** The instalment is the annuity for six full months, 1,029.37. The first period has only 16 days, so its interest is 6,000 × 10% × 16 / 360 = 26.67. The last instalment takes the rest:

| Due | Interest | Principal | | Due | Interest | Principal |
|---|---|---|---|---|---|---|
| 1 Jul | 26.67 | 1,002.70 | | 1 Oct | 25.11 | 1,004.26 |
| 1 Aug | 41.64 | 987.73 | | 1 Nov | 16.74 | 1,012.63 |
| 1 Sep | 33.41 | 995.96 | | 1 Dec | 8.31 | 996.72 |

The nightly accrual follows this schedule: interest of the period × days elapsed under 30E/360 / days of the period, rounded, minus what is posted. When day *d* is closed, the days count from the start of the period to *d + 1*, since the night is included: 10 days on 24 June, 16 on 30 June.

**Checkpoints after the close of each day:**

| Day | Savings interest owed | Overdraft interest | Loan interest receivable | Principal L1 | Days past due | Allowance |
|---|---|---|---|---|---|---|
| 24 June | 2.74 | 0.49 | 16.67 | 6,000.00 | 0 | 72.00 |
| 29 June | 4.11 | 0.62 | 25.00 | 6,000.00 | 0 | 72.00 |
| 30 June | 0.00 | 0.00 | 26.67 | 6,000.00 | 0 | 72.00 |
| 1 July | 0.27 | 0.07 | 1.39 | 5,726.67 | 0 | 68.72 |
| 2 July | 0.83 | 0.14 | 2.78 | 5,726.67 | 1 | 68.72 |
| 7 July | 2.47 | 0.47 | 9.72 | 5,726.67 | 6 | 68.72 |
| 8 July | 2.80 | 0.54 | 11.10 | 4,997.30 | 0 | 59.97 |
| 14 July | 4.77 | 0.95 | 19.43 | 4,997.30 | 0 | 59.97 |

**T1. The general ledger after thirty days:**

| GL | Debit | Credit | | GL | Debit | Credit |
|---|---|---|---|---|---|---|
| 1000 | 60,334.37 | | | 2300 | | 4.77 |
| 1200 | 4,997.30 | | | 2500 | | 100.00 |
| 1210 | 19.43 | | | 3000 | | 50,000.00 |
| 1290 | | 59.97 | | 4000 | | 47.74 |
| 1300 | 205.69 | | | 4100 | | 15.00 |
| 1310 | 0.95 | | | 5000 | 9.15 | |
| 2100 | | 3,395.00 | | 5100 | 59.97 | |
| 2200 | | 12,004.38 | | **Total** | **65,626.86** | **65,626.86** |

2510 and 2900 are zero.

**T2. Rounding.** 16 nights on 10,000.00 give 4.38. A version that rounds each night to 0.27 gives 4.32. Your suite contains both, and the wrong one fails.

**T3. The detail equals the GL.** For every line of the chart and every one of the thirty days, compute the detail from its own source and compare. Difference allowed: 0.00.

**T4. The found payment.** On 8 July days past due go from 6 to 0 (a counter would say 7). `position(as_of=7 July, known_on=7 July)` still answers 6, `position(as_of=7 July, known_on=8 July)` answers 0.

**T5. The late value date.** Remove `value_on` from your accrual and use `booked_on`: the balance of 2300 on 14 July is 4.55 and not 4.77. Explain the 0.22: 0.17 for three June nights and 0.05 for the night of 1 July.

**T6. Crashes.** At least 50 runs with random kills (F1) end with the T1 table and the same number of transactions.

**T7. The open bank.** Book all events of day *d + 1* before you close day *d*. The GL lines of every single day are identical to the golden run. This test finds each query that forgot `booked_on <= d`.

**T8. A new rate.** Add the terms "savings 0.80%, valid from 8 July". 2300 ends at 4.31. Then overwrite the 1% instead (F5) with the control switched off: it ends at 2.94, because June is recalculated too. Then switch the control on.

**T9. The long run.** Continue to 30 October without another payment from Beat. The allowance is 599.68 on 1 September (31 days past due, more than 30) and 2,998.38 on 30 October (90 days).

**T10. Statements.** Ana's savings statement for June closes at 10,004.38, that of July opens with it. The 2,000.00 stand in July with value date 28 June. Reprinting June on 14 July gives the same bytes.

**T11. An oracle.** Generate random deposits, withdrawals and late value dates for 30 days. Compare your accrued total with a slow function that builds a table of evening balances from the *final* entries and uses the rate once per month.

**T12. Speed.** 100,000 savings accounts, a month of entries. Measure accounts per second, then calculate the workers needed for 1,500,000 accounts in 40 minutes (625 per second).

## 9. Operations

| Metric | Alert |
|---|---|
| State and age of the oldest day that isn't `closed` | Not `closed` at 06:00: wake somebody |
| Duration per step against the last 30 days | 50% longer than usual |
| Interest of this one night per product (balance × tonight's rate / 365, without repairs of earlier nights) against balance × the rate in `eod_rates` for the night before. If an approved version starts today, against its rate | More than 5% and more than 0.02 per account: `stopped` |
| Items and age in `suspense:receipts`, `transfer:in-transit`, `unknown` | Older than one day |
| Failed controls, by name | Any |

**Runbook "the day is stopped":**

1. Read the failed control: detail, total, difference, list of accounts.
2. Don't touch the closed days and don't switch off the control. Payments of the new day continue.
3. Find the cause: a posting without detail, a detail without posting, a wrong parameter.
4. Correct with a new entry (G14.5) on the stopped day, through `POST /days/{day}/corrections`, with reason and second person.
5. Start the close again. It repeats the controls and then exports.

**Deployment.** One database, one API process, one EOD worker with a lease, so that a second one waits. Never deploy a change of the calculation between `closing` and `closed`. A new version of the interest code first runs beside the old one for a month of data, and the difference must be explained account by account.

**Decisions you make live:** Which day does an order get that was checked at 21:59:59 and commits at 22:00:01? Does one damaged account stop the night, or is it put aside, and how many may be? Who can release a `stopped` day?

## 10. Security and compliance notes

- **Sensitive data:** names, balances, salaries, arrears. Test data are invented; never copy production data.
- **Separation of duties:** who writes `product_terms` can't approve them. Nobody posts to `interest-*`, `allowance:*` or a customer account by hand without a second person.
- **Audit:** each figure in the GL can be followed to its transactions, terms version and accruals (G22.5). The loan position answers "what did we know on 2 July?" through `known_on`.
- **Rules that apply:** in most countries, taking deposits from the public needs a banking licence, and lending to consumers has its own law on costs, information and collection. The order in which you charge and collect can be regulated. A lawyer in the country must confirm.
- **Regulatory reports** use the same GL figures (G17.7). A wrong classification of overdrafts is then a wrong report.

## 11. The gap to production

| Here | A real bank |
|---|---|
| Invented products, one currency | Licence, capital and liquidity rules (G18.11), deposit insurance, several currencies |
| Provision by days past due | An approved model for expected losses, audited (G3.3) |
| A statement as text | Documents and tax certificates required by law, *camt* files (G17.1) |
| Calendar without holidays | Holidays per country and rail (G15.5) |
| You are developer, operator and approver | Three separate groups, an operations team at night, internal and external audit |
| One database | A tested second site, restored within a promised time (G22.7) |
| New system, no history | Migration from an old core, often the largest risk of all (G16.8) |

🎯 **Say it in an interview:** "I built a small core that stays open at night. The close of a day only sees entries booked up to that day, and each figure is a target minus what was posted. So a crash, a late value date and a found loan payment all repair themselves, and after thirty days the sub-ledgers equal the general ledger to the cent."

## Hints

<details markdown="1">
<summary><strong>Hint 1: my figures of day d change when the bank stays open</strong></summary>

Look for `balance(account)` without a date inside the night. Give every function of the EOD the parameter `day`, and let one single function read balances: `balance(account, booked_up_to, value_up_to)`. The collection is the only step that may also look at the live balance.

</details>

<details markdown="1">
<summary><strong>Hint 2: a repaired month is paid twice</strong></summary>

At the end of the month, don't pay "the target of this month". Pay what the sub-ledger says is still owed to this account: the sum of all `change_minor` up to today minus all interest already credited. The 0.17 for June is stored under `period_start` June, posted on 2 July, and is paid with July's interest.

</details>

<details markdown="1">
<summary><strong>Hint 3: the split of a found payment</strong></summary>

Don't compute the split for the new payment alone. Run `position` with all payments known today and derive three totals: interest paid, principal paid, unapplied. Subtract the three totals that are already in the ledger. With a found payment, a part that was booked as unapplied can become principal, and the entry follows by itself.

</details>

<details markdown="1">
<summary><strong>Hint 4: 0.01 of difference in the loan interest</strong></summary>

You probably round 1/30 of the interest each night. Compute the accrued total up to tonight and subtract last night's total. On the last night before the due date, the total is exactly the interest of the schedule. In a month with 31 days, one night adds nothing under 30E/360: test July.

</details>

## Sources

- [Oracle FLEXCUBE, end of cycle operations](https://docs.oracle.com/cd/E64763_01/html/AEOD/Oper_03.htm): the stages, what blocks the first one, the status and rerun of a batch.
- Interest methods, the order of the night and the control accounts are general banking knowledge, explained in G3.2, G14.7, G16.2 and G16.5. All products, rates, probabilities and account numbers are invented. The figures of the golden run were calculated with a reference implementation.

Checked on 23 December 2026.
