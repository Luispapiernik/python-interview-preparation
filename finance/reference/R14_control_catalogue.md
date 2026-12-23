# R14 — Control catalogue

> Risk, control, evidence and owner for a payment company. Pick the rows that fit your product, adapt them, and leave out what has no risk behind it.

**Level:** reference · **Version:** 2, 23 December 2026 · **Used by:** G18.12, G22.4, G22.5, B13, B14

---

## 1. How to read the tables

| Column | Meaning |
|---|---|
| Id | Stable name, for tickets, tests and audit reports |
| Risk | What would go wrong, as one sentence |
| Control | What is done against it |
| Type | **P** prevents, **D** detects, **C** corrects. Then **A** automatic or **M** done by a person. Then how often. A slash means both |
| Evidence | What you can show to somebody who doesn't believe you |
| Owner | Function that answers for the control. In a register, replace it by a person |
| See | Lesson or reference document |

A control is complete only with all of these. "We have monitoring" isn't a control. "Every minute a job compares X with Y, writes the result to table Z, and the operations team reacts within 15 minutes" is one.

| Question to test a row | Bad answer |
|---|---|
| Which risk becomes smaller? | "The auditor wants it" |
| Would we notice if the control stopped? | "Somebody would tell us" |
| Can the person who makes the error also hide it? | "Yes, but nobody would" |
| Does the evidence come into being by itself? | "We would write it before the audit" |

The frequencies and limits here are proposals. Laws, scheme rules and contracts can ask for more.

## 2. The catalogue

### 2.1 Ledger and accounting · LED

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| LED-01 | An entry doesn't balance | Sum per transaction and currency is zero, enforced by the database at commit | P · A · each posting | Constraint in the schema; test that an unbalanced entry is refused | Ledger team | G14.1 |
| LED-02 | The same event is booked twice | Unique idempotency key per event | P · A · each posting | Unique index; count of refused duplicates | Ledger team | G14.1, G15.3 |
| LED-03 | A posting goes to the wrong account | Posting rule per kind of transaction | P · A · each posting | Rule table with history; log of refusals | Ledger team | G14.2, R1 |
| LED-04 | History is changed | Entries are immutable; the application role has no right to update or delete | P · A · always | List of database rights; test; monthly export of rights | Ledger team | G14.5, G14.9 |
| LED-05 | A wrong manual correction | Request and approval by two people; reversal generated from the original | P · M · each correction | Record with both names, reason, ticket | Finance | G14.5 |
| LED-06 | Changes in a closed month | Period lock on the effective date | P · A · always | Close calendar; log of refused postings | Finance | G14.5 |
| LED-07 | Detail and general ledger drift apart | Control account compared with the sum of its details | D · A · daily | Report with difference and sign-off | Finance | G14.7 |
| LED-08 | An event never reaches the ledger | Every id in the payment system has its ledger transaction | D · A · hourly | Report of missing ids | Ledger team | G14.7, G14.12 |
| LED-09 | Wrong fee or rate for many customers | Fee change tested on a sample of real cases and approved; total per day against forecast | P/D · M · each change | Test file, approval; forecast report | Product and finance | G2.6, G14.10 |

### 2.2 Payment processing · PAY

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| PAY-01 | A payment is executed twice | Stable key on every hop; no new attempt while the outcome is unknown | P · A · each payment | Integration test; monthly search for equal payee, amount and time | Payments team | G15.3, G9.7 |
| PAY-02 | An unknown outcome is forgotten | Alert when `unknown` is older than the limit | D · A · every minute | Alert history; list of open cases | Operations | R13, G15.2 |
| PAY-03 | An illegal step | State machine refuses everything outside the table | P · A · each step | Unit test of the table; log of refusals | Payments team | R13 |
| PAY-04 | A payout goes to a changed account | Change of payout details: strong authentication, message to the old contact, waiting time, name check | P · A · each change | Change record with evidence; payouts within the waiting time = 0 | Payments and risk | G5.7, G6.13 |
| PAY-05 | A wrong amount leaves the company | Limit per payout, per customer and per day; second person above a value | P · A/M · each payout | Limit table with history; approval record | Treasury | G4.3 |
| PAY-06 | A wrong or repeated file is sent | File has number, item count and total; the receiver or a second system checks them | P/D · A · each file | Control record per file; acknowledgement | Operations | G15.5 |
| PAY-07 | A file is missing or late | Expected files with their time; alert if one is absent | D · A · each cut-off | Calendar, alert history | Operations | G15.5 |
| PAY-08 | Forged messages from a partner | Signature or mutual TLS, time window, inbox against repetition | P · A · each message | Test with a wrong signature; log | Payments team | G12.3 |
| PAY-09 | Refund larger than the sale | Refunded + disputed ≤ captured, checked under a lock | P · A · each refund | `CHECK` constraint; concurrency test | Payments team | R13, G9.6 |
| PAY-10 | Staff refunds to their own card | Refund only to the original means of payment; report per employee | P/D · A · each refund, weekly report | Report with review | Risk | G9.6 |

### 2.3 Reconciliation · REC

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| REC-01 | Our books differ from the bank | Bank statement compared with `bank:*`, line by line | D · A · daily | Report: opening, matched, open items, closing; sign-off | Finance operations | G15.6, G9.10 |
| REC-02 | The acquirer pays too little | Three-way match: our sales, acquirer's report, bank credit | D · A · each batch | Batch in state `reconciled`; breaks with reason | Finance operations | G9.10 |
| REC-03 | Open items grow old | Owner and age for each break; escalation after fixed days | D · M · daily | Ageing table; escalation messages | Finance operations | G15.6, G22.4 |
| REC-04 | Differences disappear quietly | Write-off limit per role; reason code; monthly total to finance | P · M · each write-off | Write-off list with approver | Finance | R1 E5 |
| REC-05 | The reconciliation itself doesn't run | Heartbeat: job finished, number of lines, both totals not zero | D · A · daily | Run record per job | Finance operations | G22.4 |
| REC-06 | Money stays in suspense | Balance and age of `suspense:*` reported | D · A · daily | Report; items older than the limit | Finance operations | G14.13 |
| REC-07 | Money sits in the wrong account of the right merchant, for example a reserve that is never released | Item check: each reserve has a release date and a release; sum per payment over `:pending`, `:available`, `:reserve` | D · A · daily | List of reserves past their date = 0 | Finance operations | G9.5, B6 |
| REC-08 | Claims on others are forgotten | Balance of `receivable:recall` equals the open recalls; age and deadline per case | D · A · daily | Case list with answers of the banks | Finance operations | G15.3, R1 E8 to E10 |

### 2.4 Customer money, liquidity, treasury · MON

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| MON-01 | Customer money is missing | `bank:customer-funds` ≥ what is owed to customers | D · A · daily, before any sweep | Signed calculation with sources; correction on the same day | Finance, reported to the board | R1, G16.7, G18.9 |
| MON-02 | Customer money is mixed with own money | Separate accounts; posting rule; only a defined sweep connects them | P · A · always | Bank's letter on the status of the account; sweep records | Treasury | G14.2, G18.9 |
| MON-03 | Payouts can't be paid on a long weekend | Forecast per business day and holiday; buffer; credit line | P · M · daily | Forecast against result; line agreement | Treasury | G16.6, G4.3 |
| MON-04 | The partner bank fails | More than one bank; limit per bank | P · M · monthly | Exposure report; test of the second route | Treasury | G4.3 |
| MON-05 | A prefunded account runs empty | Alert at two levels; automatic refill within a limit | D · A · every minute | Alert history; refusals for missing funds | Treasury | G16.6 |
| MON-06 | An open currency position | Limit per currency; revaluation at the closing rate; alert | D · A · daily, limit at once | Position report; rate source and time | Treasury | G14.6, G3.8 |
| MON-07 | A wrong exchange rate | Refuse rates that are old or far from the last one | P · A · each rate | Refusal log; test | Treasury | G14.6 |
| MON-08 | One person moves company money | Two people for payments and for new payees at the bank | P · M · each payment | Bank's user list and rights; approval record | Finance | G4.3 |

### 2.5 Merchants, credit and disputes · MER

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| MER-01 | A bad merchant is accepted | Identity, owners, business model, website, lists; approval by risk class | P · M · each merchant | Onboarding file with decision and rule version | Risk | G12.4, G8.6, G18.1 |
| MER-02 | A merchant changes its business | Monitoring of category, average amount, countries, refunds; periodic review | D · A · daily; review by risk class | Alerts and decisions | Risk | G8.6 |
| MER-03 | Loss after a merchant closes | Reserve, delayed payout, limit on open exposure | P · A · always | Exposure per merchant against its limit | Risk | G4.3, G8.6 |
| MER-04 | Too many disputes | Ratio per merchant and in total against an internal limit below the scheme's | D · A · daily | Ratio report; action plan per merchant | Risk | G9.8 |
| MER-05 | A dispute deadline is missed | Internal deadline with buffer; alert for cases without a decision | D · A · daily | List of cases closed by `deadline_passed` = 0 | Dispute team | G9.8, R13 |
| MER-06 | Paying twice for one complaint | Refunds are locked for the disputed part | P · A · each refund | Test; list of cases with refund and dispute | Payments team | G9.8 |
| MER-07 | Loans to people who can't repay | Credit policy, limit, affordability check, monitoring of arrears | P/D · M/A · each loan, daily | Decision record with data used; arrears report | Credit | G3.3, G16.5 |

### 2.6 Fraud · FRD

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| FRD-01 | Stolen card or account | Risk score before authorisation; stronger authentication when needed | P · A · each payment | Score, version and reason stored per decision | Fraud team | G12.11, G10.5 |
| FRD-02 | Account takeover | Alert and cooling period after new device, new password or new phone number | P · A · each change | Events and blocks; tests | Fraud team | G12.12 |
| FRD-03 | A payer is deceived into paying | Name check, warning before the first payment to a payee, delay for unusual payments | P · A · each payment | Warning shown, answer of the customer | Fraud team | G6.13, G5.7 |
| FRD-04 | Many small tests with card numbers | Limits per card, device, address and merchant | D/P · A · each payment | Rule hits; blocked series | Fraud team | G12.11 |
| FRD-05 | Harvesting of names from a key directory | Limit on lookups without payment; shortened names | P/D · A · each lookup | Lookup statistics per user | Fraud team | G5.7, C3.4 |
| FRD-06 | Rules block good customers | Sample review; false-positive rate per rule; control group | D · M · weekly | Report per rule; decision to change or remove | Fraud team | G22.8 |
| FRD-07 | Fraud by an employee | Separate duties, logging of access, review of unusual lookups | P/D · A/M · always, monthly review | Access log review with signature | Security and compliance | G22.5 |
| FRD-08 | An unauthorised payment isn't refunded, or too late | Case with the legal deadline of the country; refund first and investigate afterwards where the law asks for it; alert before the deadline | D · A · daily | Per case: time of the claim, time of the refund, reason of a refusal | Fraud team and customer service | G6.14, G18.13 |

### 2.7 Money laundering, sanctions · AML

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| AML-01 | Unknown customer | Identify and verify customer and beneficial owner before use | P · A/M · each customer | Data, source, time and method per check | Compliance | G4.5, G18.1 |
| AML-02 | Customer data gets old | Review by risk class and after events | D · M · by class | Due list; share overdue | Compliance | G18.1 |
| AML-03 | A listed person is served | Screening at start, at every list change and per payment where the law asks; planted test names every day | P · A · each event | List version, score, decision per hit; test names found = all | Compliance | G18.3 |
| AML-04 | A list update doesn't arrive | Check of list date and number of entries | D · A · daily | Run record; alert | Compliance | G18.3 |
| AML-05 | Suspicious pattern isn't seen | Monitoring rules with documented purpose; tests with constructed cases | D · A · daily or at once | Rule list, test results, alerts per rule | Compliance | G18.4 |
| AML-06 | Alerts pile up | Age limit and capacity plan | D · M · daily | Backlog by age | Compliance | G18.4 |
| AML-07 | A report is late or missing | Decision steps with deadline; second person | D · M · each case | Case file; confirmation of the authority | Compliance | G18.4 |
| AML-08 | The customer learns about a report | Case data separated from support tools; training | P · A/M · always | Rights list; access log | Compliance | G18.4 |
| AML-09 | Payer data missing in a transfer | Required fields checked on sending and on receipt | P/D · A · each payment | Refusals and requests for data | Payments and compliance | G18.3 |
| AML-10 | Payments never reach the monitoring | Count and sum of the monitored payments compared with the ledger, per account and day | D · A · daily | Report with difference; reason for each gap | Compliance and ledger team | B13, G18.12 |
| AML-11 | Money is held without a reason, or released too early | Balances of `held:*` and `blocked:*` equal the open cases; release only by a decision in the case | P/D · A · daily and each release | Tie-out; decision per release | Compliance and finance | R1 W20, W21, G18.3 |

### 2.8 Card data · CRD

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| CRD-01 | Card numbers in our systems | Hosted fields or tokens; the full number only in one zone | P · A · always | Data-flow diagram; scope document | Security | G10.7, G12.1 |
| CRD-02 | Security code stored after authorisation | Never written to disk, logs or queues | P · A · always | Search over logs and databases; result kept | Security | G10.7 |
| CRD-03 | Card numbers visible to staff | Masked: at most BIN and last four, more only with a business need | P · A · always | Screens reviewed; list of roles | Security | G10.7 |
| CRD-04 | Card numbers in logs | Filter at the source and a scanner behind it | P/D · A · always | Scanner report | Security | G10.7 |
| CRD-05 | A manipulated terminal | List of devices with serial numbers; inspection; staff trained | D · M · by risk | Inspection list | Merchant operations | G10.8 |
| CRD-06 | Keys are exposed | Keys only in a hardware security module or key service; rotation; two people for key ceremonies | P · A/M · always | Key inventory; ceremony record | Security | G10.4 |
| CRD-07 | A changed script on the payment page | Inventory and approval of scripts; alert on change | P/D · A · always | Script list; alert history | Security | G10.7, G12.1 |

### 2.9 Access and change · ACC

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| ACC-01 | Too many rights | Rights by role; request and approval; review | P · M · each request, quarterly review | Review list with decisions | Security | G22.5 |
| ACC-02 | Rights stay after departure | Removal triggered by the personnel system | P · A · each departure | Time between departure and removal | Security | G22.5 |
| ACC-03 | Somebody changes production data by hand | No standing access; time-limited access with reason and recording | P/D · A · each access | Session record; link to the ticket | Platform team | G22.5 |
| ACC-04 | One person writes and releases a change | Review by a second person; protected main branch; automatic release | P · A · each change | Pull request, pipeline record | Engineering | G22.9 |
| ACC-05 | A change breaks money flows | Tests of invariants; gradual release; automatic stop; way back | P/D · A · each change | Test report; release record | Engineering | G15.9, G22.9 |
| ACC-06 | A database change loses data | Rehearsal on a copy; counts and sums before and after | P · M · each migration | Rehearsal record with sums | Engineering | G22.9 |
| ACC-07 | Secrets leak | Secret store; scanner in the repository; rotation after a finding | P/D · A · always | Scanner report; rotation record | Security | G10.4 |
| ACC-08 | A known weakness stays open | Scan of dependencies and images; deadline by severity | D · A · daily | Age of open findings | Security | G22.5 |

### 2.10 Operation and resilience · OPS

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| OPS-01 | Failure isn't noticed | Alert on business signals: approval rate, payouts sent, age of the queue | D · A · every minute | Alert test; time to detection | Operations | G12.13 |
| OPS-02 | A zone or provider fails | Second zone or provider; switch practised | P/C · A/M · twice a year | Exercise report with times | Platform team | G15.8, G22.6 |
| OPS-03 | The ledger is lost or damaged | Backup in another place; restore practised; comparison with banks and rails afterwards | C · A/M · daily backup, regular restore | Restore report: time, last transaction, sums | Platform team | G22.7 |
| OPS-04 | Overload on a peak day | Forecast, load test, limits, order of what is switched off | P · M · before each peak | Load-test report | Platform team | G22.10 |
| OPS-05 | A certificate or key expires | Inventory with expiry dates; alerts at 60, 30 and 7 days | D · A · daily | Inventory; alert history | Platform team | G4.3 |
| OPS-06 | An incident is reported too late | Classification with deadlines per authority and partner; contact list tested | P · M · each incident | Timeline from detection to report | Compliance and operations | G18.8, G22.11 |
| OPS-07 | The same incident happens again | Review without blame; actions with owner and date | C · M · each incident | Share of actions done in time | Engineering | G22.11 |
| OPS-08 | A path to the outside is broken, and our own metrics look normal | Small real payments of our own over each route, booked like all others | D · A · hourly | Result per route; test wallets tied to the ledger | Operations | G15.9, R1 W22 |

### 2.11 Data and privacy · DAT

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| DAT-01 | Data kept too long | Retention period per type of data; deletion job | P · A · monthly | Schedule; job record; sample | Data protection | G18.7 |
| DAT-02 | Booking data deleted too early | Legal retention has priority; personal data separated from entries | P · A · always | Data model; test of a deletion request | Finance and data protection | G18.7 |
| DAT-03 | Personal data in logs, test systems or analytics | Pseudonyms; no production copies for tests | P/D · A · always | Scanner report; list of test data sources | Data protection | G18.7 |
| DAT-04 | The audit trail is changed | Written to a store where nobody can delete; chained hashes or external copy | P/D · A · always | Check of the chain; rights list | Platform team | G14.9, G22.5 |
| DAT-05 | Clocks differ | Time from a common source; alert on deviation | D · A · every minute | Deviation report | Platform team | G15.5 |

### 2.12 Outsourcing · OUT

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| OUT-01 | A provider for a critical function is weak | Assessment before the contract and every year; reports of its auditors read | P · M · yearly | Assessment with findings and follow-up | Vendor owner | G18.8 |
| OUT-02 | No way out | Exit plan with data export, tested in part | C · M · yearly | Plan; result of the export test | Vendor owner | G18.8 |
| OUT-03 | No right to look | Contract gives audit, information and incident reporting rights, also for the supervisor | P · M · each contract | Clause list per contract | Legal | G18.8 |
| OUT-04 | Too much depends on one provider | List of critical providers and what depends on them | D · M · quarterly | Concentration report | Risk | G4.3 |

### 2.13 Governance and customers · GOV

| Id | Risk | Control | Type | Evidence | Owner | See |
|---|---|---|---|---|---|---|
| GOV-01 | Acting without a licence | Legal check of each product and country before launch | P · M · each product | Opinion with date and assumptions | Legal | G18.10, G4.4 |
| GOV-02 | A rule changes unnoticed | Watch list of laws, standards and scheme rules with owner | D · M · weekly | Register with entries and decisions | Compliance | G19.6, G4.1 |
| GOV-03 | A control exists only on paper | Independent test of design and operation | D · M · yearly, by risk | Test record with sample and result | Internal audit | G18.12 |
| GOV-04 | Wrong report to an authority | Figures tied to the ledger; second person; version stored | P · M · each report | Tie-out, approval, file as sent | Finance and compliance | G14.7 |
| GOV-05 | Hidden prices or unclear errors | Fees and rate shown before confirmation; texts reviewed | P · A/M · each change | Screens per version; approval | Product | G18.6 |
| GOV-06 | Complaints are lost | Register with deadline and cause; monthly analysis | D · M · each complaint | Register; answers in time | Customer service | G18.6 |

## 3. A first set for a small company

If you can start with only twelve, take these. They cover the errors that lose customer money or end the company.

| Id | Risk | Why it is in the first set |
|---|---|---|
| LED-01 | An entry doesn't balance | Without it, no other number can be trusted |
| LED-02 | The same event is booked twice | Repetition is normal in every payment system |
| LED-04 | History is changed | Otherwise the evidence for all others is worthless |
| PAY-01 | A payment is executed twice | The most expensive engineering error in payments |
| PAY-02 | An unknown outcome is forgotten | The place where money is lost silently |
| PAY-04 | A payout goes to a changed account | One changed account can receive every payout from then on |
| REC-01 | Our books differ from the bank | The only check by an independent party |
| REC-03 | Open items grow old | A control without follow-up finds the same error every day |
| MON-01 | Customer money is missing | The question that a supervisor asks first |
| MON-02 | Customer money is mixed with own money | Can't be repaired after a failure |
| ACC-04 | One person writes and releases a change | Stops both errors and dishonest changes |
| OPS-03 | The ledger is lost or damaged | The company can't restart without its books |

## 4. Numbers that show whether the controls work

| Indicator | Calculation | Warning sign |
|---|---|---|
| Difference in customer money | Money at the bank − claims of customers | Any negative value |
| Age of the oldest break | Today − date of the oldest open item | Older than your limit |
| Share matched automatically | Matched without a person / all lines | Falls suddenly |
| Unknown outcomes | Payments in `unknown`, count and oldest | Oldest above the limit |
| Duplicates stopped | Requests refused by an idempotency key | Jumps: somebody is repeating |
| Write-offs | Sum per month, per approver | Many just below the limit |
| False positives | Dismissed alerts / all alerts, per rule | A rule with nearly only dismissed alerts |
| Coverage of the monitoring | Monitored payments / payments in the ledger, count and sum | Anything below 100% without a written reason |
| Backlog of cases | Cases older than the target time | Grows for three weeks |
| Overdue controls | Controls without a run in their period | More than zero |
| Overrides | Manual exceptions per control | The exception becomes the rule |

## 5. The control register as a table

Two tables are enough: what should happen, and what did. The query finds controls that are silent, which is the most dangerous state of all.

```sql
CREATE TABLE controls (
  id           text PRIMARY KEY,                 -- 'REC-01'
  risk         text NOT NULL,
  description  text NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('prevent', 'detect', 'correct')),
  automatic    boolean NOT NULL,
  every_hours  int CHECK (every_hours > 0),      -- NULL = with each event, no schedule
  owner        text NOT NULL,                    -- a person, not a team
  legal_basis  text                              -- which rule asks for it, if any
);
CREATE TABLE control_runs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  control_id   text        NOT NULL REFERENCES controls (id),
  ran_at       timestamptz NOT NULL DEFAULT now(),
  result       text        NOT NULL CHECK (result IN ('ok', 'findings', 'failed')),
  findings     int         NOT NULL DEFAULT 0 CHECK (findings >= 0),
  evidence_ref text        NOT NULL,             -- file, report or query result, immutable
  checked_by   text,                             -- for manual controls: who
  CHECK ((result = 'findings') = (findings > 0))
);
```

The same in Python with sqlite3, reduced to the columns that the query needs:

```python
import sqlite3
from datetime import datetime, timedelta

conn = sqlite3.connect(":memory:")
conn.executescript("""
CREATE TABLE controls (id TEXT PRIMARY KEY, every_hours INTEGER, owner TEXT NOT NULL) STRICT;
CREATE TABLE control_runs (
  control_id   TEXT NOT NULL REFERENCES controls (id),
  ran_at       TEXT NOT NULL,
  result       TEXT NOT NULL CHECK (result IN ('ok', 'findings', 'failed')),
  findings     INTEGER NOT NULL DEFAULT 0,
  evidence_ref TEXT NOT NULL,
  CHECK ((result = 'findings') = (findings > 0))
) STRICT;
""")
now = datetime(2026, 12, 22, 9, 0)
conn.executemany("INSERT INTO controls VALUES (?, ?, ?)", [
    ("LED-02", None, "Ana"), ("MON-01", 24, "Beat"), ("REC-01", 24, "Ana"), ("REC-05", 24, "Beat")])
conn.executemany("INSERT INTO control_runs VALUES (?, ?, ?, ?, ?)", [
    ("MON-01", (now - timedelta(hours=50)).isoformat(), "ok", 0, "report/mon-01/2026-12-20"),
    ("REC-01", (now - timedelta(hours=2)).isoformat(), "findings", 3, "report/rec-01/2026-12-22")])

SILENT = """
SELECT c.id, c.owner, max(r.ran_at) AS last_run
  FROM controls c
  LEFT JOIN control_runs r ON r.control_id = c.id AND r.result <> 'failed'
 WHERE c.every_hours IS NOT NULL
 GROUP BY c.id, c.owner, c.every_hours
HAVING max(r.ran_at) IS NULL
    OR julianday(:now) - julianday(max(r.ran_at)) > c.every_hours / 24.0
 ORDER BY c.id
"""
for control, owner, last_run in conn.execute(SILENT, {"now": now.isoformat()}):
    print(f"{control} is silent. Last good run: {last_run or 'never'}. Ask {owner}.")
```

Output:

```text
MON-01 is silent. Last good run: 2026-12-20T07:00:00. Ask Beat.
REC-05 is silent. Last good run: never. Ask Beat.
```

`REC-01` ran with a finding and is fine as a control: it did its work. `MON-01` hasn't run for two days, and `REC-05` never. A dashboard that shows only results would show nothing for both.

## 6. How a control is tested

| Test | Question | How |
|---|---|---|
| Design | Would it stop or find the risk, if it runs as written? | Read it, walk through one case with the owner |
| Operation | Did it run every time in the period? | Take a sample of runs and look at the evidence |
| Injection | Does it react? | Create the error on purpose in a test system, or a marked case in production with permission |
| Completeness | Does it see all the data? | Compare the number and the sum of its input with the source |

Three levels: the owner runs and checks the control, risk or compliance checks the owner, and internal audit checks both independently. This division is called the *three lines*. In a small company, one person may hold several roles, but never both the action and its check.

## 7. Where the obligations come from

This table helps you to find the binding rule. It isn't complete, and a lawyer in the country must confirm what applies to your company.

| Source | Applies to | Groups it touches |
|---|---|---|
| PCI DSS 4.0.1 | Everybody who stores, processes or transmits card data, by contract | CRD, ACC, OPS, OUT |
| Rules of the card schemes | Acquirers, and through them merchants and payment facilitators | MER, FRD, CRD |
| FATF recommendations, through national law | Financial institutions and other obliged companies | AML, DAT |
| Basel Committee, principles for operational risk (2021, twelve principles) | Banks, through national supervision | All, above all ACC, OPS, OUT |
| EU: DORA, Regulation 2022/2554, applies from 17 January 2025 | Among others banks, payment and e-money institutions | ACC, OPS, OUT |
| Switzerland: FINMA circular 2023/1, in force since 1 January 2024, fully applicable since 1 January 2026 | Banks, holders of the fintech licence, securities firms; simplifications for small institutions | OPS, DAT, OUT, ACC |
| Switzerland: Anti-Money Laundering Act, revised version since 1 October 2026 | Financial intermediaries | AML |
| Colombia: SIAR, now in the *Circular Básica Financiera* (circular 004 of 2026, in force since 1 June 2026), part on risk management, chapter 1. Older texts cite chapter XXXI of the circular that it replaced | Supervised entities, with exceptions; the others follow SARE, chapter 2 | All risk groups |
| Colombia: SARLAFT in the *Circular Básica Jurídica* of the SFC (circular 006 of 2025), part I, title IV, chapter IV | Supervised entities. Others may fall under SAGRILAFT (C7.3) | AML |
| Colombia: circular DSP-465 of the central bank | Operators and participants of Bre-B | PAY, FRD, REC, OPS |

Details with a paragraph number, as examples:

| Rule | Content in one line | Controls |
|---|---|---|
| PCI DSS 3.3.1 | No sensitive authentication data after the authorisation | CRD-02 |
| PCI DSS 3.4.1 | Card number masked when shown; more than BIN and last four only with a business need | CRD-03 |
| PCI DSS 10.5.1 | Audit logs for 12 months, three of them at once available | DAT-04 |
| FINMA circular 2023/1 | Inventory of ICT assets with the storage places of critical data; board approves critical functions at least once a year | OPS-02, OUT-04 |
| DSP-465, 5.1 | At least 99.5% of orders within 20 seconds; monthly availability of at least 99.8%; operational reconciliation. Duty of the system operators, who pass parts of it to participants | OPS-01, OPS-02, REC-01 |
| DSP-465, 3.4.4 | Participants must block keys when they find fraud or impersonation | FRD-02, FRD-05 |

R10 lists the global standards, R8 and R9 the national rules.

## Sources

- The catalogue is a design for this curriculum. It uses general professional practice and the lessons named in each row, and it isn't taken from one standard.
- [PCI SSC, PCI DSS v4.0.1](https://blog.pcisecuritystandards.org/just-published-pci-dss-v4-0-1): current version. The content of 3.3.1, 3.4.1 and 10.5.1 was read as a search summary of secondary sources.
- [Basel Committee, summary of the principles for operational risk](https://www.bis.org/fsi/fsisummaries/psmor.pdf): revision of 2021, twelve principles. Search summary.
- [EUR-Lex, summary of DORA](https://eur-lex.europa.eu/EN/legal-content/summary/digital-operational-resilience-for-the-financial-sector.html): scope and date. Search summary.
- [FINMA, circular 2023/1](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2023-01-20221207.pdf): scope, entry into force, transition of two years, inventory, critical functions. Read directly.
- SIAR and SARLAFT: Superintendencia Financiera, [text of the *Circular Básica Financiera*](https://www.superfinanciera.gov.co/10116084) and [news on the *Circular Básica Jurídica*](https://www.superfinanciera.gov.co/10115666). Search summary; R8 has the details.
- [Banco de la República, circular DSP-465 of 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf), sections 3.4.4 and 5.1. Read directly.
- The date of the revised Swiss Anti-Money Laundering Act: [PwC, Regulatory Developments, October 2026](https://www.pwc.ch/en/publications/2026/pwc_overview_regulatory_developments_en_202610.pdf). The three lines and the methods of testing controls are general knowledge of the profession.

Checked on 23 December 2026.
