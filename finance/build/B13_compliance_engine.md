# B13 — Compliance engine

> You build the system behind four questions: may this customer start, is this name on a list, does this behaviour make sense, and can we prove what we decided? You measure it on a labelled data set, and every alert must carry its reason.

**Level:** project, stage 5 · **Needs:** B6, G18.4 · **Look up:** R13, R14

---

**What you start from.** The merchants, wallets and payouts of B6, the ledger of B1, and four pieces of code in the lessons: ownership and rating (G18.1), name matching with a test set (G18.3), three monitoring rules (G18.4), and the state machines of R13. This project joins them, feeds them with a complete stream, and proves how well they work.

The project is about defence. All names, lists, limits and patterns are invented. The real limits of a company are confidential.

**How you work** (`practice/00_PRACTICE_SYSTEM.md` §2). Three predictions first:

1. The three rules of G18.4 run over 400 customers, 25 of them planted as suspicious. How many of the 25 are found, and how many honest customers get a case?
2. The feed of cash transactions stops for the whole period. Which of your dashboards turns red?
3. You raise the name-matching threshold from 0.80 to 0.95. How many of six listed parties do you miss?

## 1. The real system

Firms that hold or move customers' money are the **first line** against money laundering: the law obliges them to know their customers, to watch, to report suspicion and to keep the proof (G18.2). Sanctions are different: a prohibition, at any amount (G18.3).

*Documented:* what happens when the machine has holes. In October 2024 the US authority FinCEN imposed a penalty of 1.3 billion dollars on TD Bank. Its announcement names, among others, trillions of dollars of transactions a year that weren't monitored, backlogs of potentially suspicious activity, and late or missing reports. Those are failures of completeness, capacity and deadlines. Tests 8, 5 and 9 below are about exactly these three.

```text
 Merchant ─ application ─▶ 1 ONBOARDING ── evidence, owners, rating ──┐
                                                                      ▼
 List issuer ─ new list ─▶ 2 SCREENING ─── hit, clearance ────▶ 4 CASE FILE ─▶ authority
                                                                      ▲  │      (simulated)
 Ledger ─ every entry ───▶ 3 MONITORING ── alert with reason ─────────┘  │
     ▲                                                                   │ only: allow / wait /
     └──────── payouts, wallets, B6 ◀──── 5 PERMISSION ◀─────────────────┘ ask question 7
```

## 2. Simplifications

- One country, one list set, one legal entity. Amounts in whole CHF for the monitoring data.
- Documents and registers are rows with a result. No images, no real identity data.
- The authority is a program that returns a receipt number.
- Rules only. A model that ranks alerts is an extension; it needs the same evidence per alert.
- Monitoring runs once per simulated day. The hot path of fraud decisions belongs to G22.8.

## 3. The two flows

**Information flow** for account 385, which deposits cash five times:

```text
 Ledger          Monitoring          Case file         Analyst        Officer      Authority
   │ entries, day 17  │                   │                │              │             │
   │─────────────────▶│ count = ledger?   │                │              │             │
   │                  │ rule fires ──────▶│ case opened    │              │             │
   │                  │                   │── facts ──────▶│              │             │
   │                  │                   │◀─ proposal ────│              │             │
   │                  │                   │── escalated ────────────────▶│             │
   │                  │                   │◀─ decision: report, hold ─────│             │
   │◀── hold, neutral code, end date ─────│── report ─────────────────────────────────▶│
   │                  │                   │◀─ receipt number ──────────────────────────│
```

**Money flow:** none, until a decision says so. An alert, a rating and a report change no balance. A *hold* and a *freeze* turn one debt of Acme Pay into another debt of Acme Pay. No bank is involved.

## 4. Data model and postings

`party`, `ownership` and `kyc_decision` are in G4.5, `evidence` and `decision_evidence` in G18.1, `list_version`, `screening_run` and `screening_hit` in G18.3, `aml_case`, `aml_alert` and `aml_case_event` in G18.4. Add:

```sql
CREATE TABLE customer_profile (                    -- versions: never updated
  party_id        bigint NOT NULL REFERENCES party,
  valid_from      date   NOT NULL,
  segment         text   NOT NULL CHECK (segment IN ('person', 'shop', 'association')),
  monthly_in_minor bigint NOT NULL,                -- declared at onboarding
  known_payers    text[] NOT NULL,                 -- employer, landlord, ...
  PRIMARY KEY (party_id, valid_from)
);
CREATE TABLE rule_version (
  rule            text NOT NULL,                   -- 'pass-through'
  version         int  NOT NULL,
  risk            text NOT NULL,                   -- the purpose, one sentence
  parameters      jsonb NOT NULL,
  test_report     text NOT NULL,                   -- result on the labelled set
  created_by      text NOT NULL,
  approved_by     text NOT NULL CHECK (approved_by <> created_by),
  valid_from      date NOT NULL,
  PRIMARY KEY (rule, version)
);
CREATE TABLE monitored_transaction (
  ledger_transaction uuid NOT NULL,
  party_id        bigint NOT NULL,                 -- a transfer between two wallets has two rows
  happened_on     date   NOT NULL,                 -- event time: decides the window
  received_at     timestamptz NOT NULL,
  amount_minor    bigint NOT NULL,
  channel         text   NOT NULL,
  counterparty    text   NOT NULL,
  PRIMARY KEY (ledger_transaction, party_id)       -- each side once, also if the event comes twice
);
CREATE TABLE completeness_run (                    -- also stored when nothing is missing
  day date, product text, ledger_count bigint, ledger_sum bigint,
  seen_count bigint, seen_sum bigint, missing jsonb NOT NULL, PRIMARY KEY (day, product)
);
CREATE TABLE permission (                          -- the only table that other systems may read
  party_id        bigint PRIMARY KEY,
  payout          text NOT NULL CHECK (payout IN ('allow', 'wait', 'stop')),
  message_key     text NOT NULL,                   -- 'under_review', 'documents_needed'
  valid_until     date,
  CHECK (payout <> 'wait' OR valid_until IS NOT NULL)      -- every 'wait' has an end
);
ALTER TABLE aml_case ADD COLUMN party_id bigint NOT NULL REFERENCES party;
ALTER TABLE aml_case ADD COLUMN task text CHECK (task IN ('write_report', 'report_unconfirmed'));
CREATE TABLE case_decision (                       -- F8 and T11: two persons, enforced here
  case_id bigint NOT NULL REFERENCES aml_case, seq int NOT NULL,
  decision text NOT NULL CHECK (decision IN ('escalate', 'dismiss', 'report', 'hold', 'freeze', 'release')),
  proposed_by text NOT NULL, decided_by text NOT NULL, reason text NOT NULL,
  legal_basis text, decided_at timestamptz NOT NULL,
  CHECK (decision = 'dismiss' OR decided_by <> proposed_by),
  PRIMARY KEY (case_id, seq)
);
```

An analyst may close a case alone as explained; everything else needs two names.

**The reason for an alert** isn't a text. `aml_alert.facts` holds rule version, window, the ids of the transactions, the computed numbers and the profile version. From this row alone, a program must be able to recompute why the rule fired:

```json
{"rule": "split-cash/v1", "window": ["2026-09-11", "2026-09-17"], "count": 3, "sum": 26100,
 "limit": 15000, "profile": {"segment": "shop", "monthly_in": 13000, "valid_from": "2026-08-20"},
 "transactions": ["9b1c…", "a07e…", "c4d2…"]}
```

**Postings.** The books are Acme Pay's. Held money has two liability accounts in R1: `held:review:<customer>` (W20) and `blocked:sanctions:<customer>` (W21). They stay two accounts, because their legal reasons and their exits differ.

A hold after an escalation. Two more payments of 1,100.00 have reached a customer whose case is open:

| Account | Debit | Credit |
|---|---|---|
| `wallet:375` | 2,200.00 | |
| `held:review:375` | | 2,200.00 |

Released, because the case ended as explained: the same entry with the sides exchanged. Or sent back to the payers' bank, on a confirmed legal basis:

| Account | Debit | Credit |
|---|---|---|
| `held:review:375` | 2,200.00 | |
| `payout:in-transit` | | 2,200.00 |

A confirmed sanctions hit on Beat, who has 700.00:

| Account | Debit | Credit |
|---|---|---|
| `wallet:beat` | 700.00 | |
| `blocked:sanctions:beat` | | 700.00 |

A refused merchant whose sales of 500.00 were held: refund them to the buyers (R1 M7), never pay them out. Application, rating, screening run, alert, case and report have no posting.

## 5. Interfaces

| Call | Used by | Answer |
|---|---|---|
| `POST /applications` | B6 onboarding | 202 and an id |
| `GET /applications/{id}` | Compliance only | Level, points, reasons, missing evidence, next review |
| `POST /screenings` | Onboarding, payouts | `clear`, `wait`; always a `run_id` |
| `POST /lists/{code}/versions` | Import job | 201, or 422 with the failed import test |
| `GET /permissions/{party}` | Payouts, wallet, support, API | `allow`, `wait`, `stop` and a `message_key` |
| `POST /cases/{id}/transitions` | Analysts, officer | New state, or 409 for a step that isn't in R13 |
| `GET /alerts/{id}/replay` | Quality, audit | Recomputed facts and "equal: true" |

```json
{"request":  "GET /permissions/375",
 "response": {"party": "375", "payout": "wait", "message_key": "under_review",
              "valid_until": "2026-11-20"}}
```

**Events in:** `ledger_transaction.posted` of B1, with entries and effective time. Take one row per wallet or merchant account in it; channel and counterparty come from the payment behind it. Also `merchant.*` from B6 and `account.*` from B2. **Events out:** `permission.changed` with the answer above, which is the only one that other systems may receive. `case.escalated` and `case.reported` carry *only the case id* (R13 §4.3) and stay on a channel inside compliance.

**Daily control file** from the ledger: `day;product;count;sum`, counted in the same way, per transaction and customer account. The ledger produces it from its own tables, never from the stream that feeds you.

**List file** (invented format), one line per entry, header with version, date and number of entries:

```text
 H;TEST-LIST;2026-10-10;5
 E;L1;Viktor Kelemann|Wiktor Keleman;1961;XA
 E;L5;Marta Oberfeld;1970;XC
```

## 6. State machines

Use `merchant`, `account` and `case` of R13. G18.4 uses other words for the same steps: its `in_analysis` is `in_review`, `information_requested` is `waiting`, `closed_explained` is `dismissed`, `to_report` is a task inside `escalated`, `follow_up` is `reported`.

A screening hit has the states of G18.3: `open`, `info_requested`, `false_positive`, `confirmed`.

**The unknown state** appears three times here, and each time the answer is "wait", never "pass":

| Unknown | State | Leaves it through |
|---|---|---|
| The identity provider or the screening service doesn't answer | Application or payout `waiting`; permission `wait` | A repeated call with the same key |
| A list is older than allowed | Everything that needs screening waits | A valid import |
| The report was sent and no receipt came | Case stays `escalated`, task `report_unconfirmed`, deadline still running | A receipt, or a query by *our* case reference. Never a second report with a new one |

## 7. Failure list

| # | Inject | What must stay true |
|---|---|---|
| F1 | Every 97th transaction disappears between ledger and monitoring (sort by customer, day, amount with its sign, counterparty as text) | The completeness run lists exactly the missing ids |
| F2 | The whole cash feed is silent | Alarm on the same day, although no rule fails |
| F3 | Events arrive twice, late, and in the wrong order | Same alerts, same facts; windows use `happened_on` |
| F4 | The list file is truncated to 10% of its entries, or yesterday's file comes again | Import refused, old list stays, alarm, age limit runs |
| F5 | The screening service is down for an hour | Payouts wait; none passes; all are screened afterwards |
| F6 | A rule changes to a new version in the middle of the period | Old alerts keep their version and can be replayed |
| F7 | Support, an API client and a data export ask about a customer with a report | None of them can see that a case exists |
| F8 | An analyst approves their own escalation | Refused by the database |

## 8. Acceptance tests

### 8.1 Onboarding

Rule set of G18.1: points 25 for a cash business, 40 for a high-risk country, 40 for a politically exposed person (PEP), 30 for opaque ownership, 15 for cross-border, 10 for a new company. From 25 medium, from 60 high. PEP and high-risk country force "high".

**T1.** All owners are identified, unless the table says otherwise:

| Applicant | Facts | Points, level | Result |
|---|---|---|---|
| Café Luna | Cash business | 25, medium | Approved |
| Nova Snack | Cash business, new company; register extract missing | 35, medium | `waiting`: register |
| Ski club | None | 0, low | Approved |
| Seeblick Shop | One owner is a PEP | 40, **high** (forced) | Second person decides |
| Berg Trading | Cash, opaque, cross-border, new company | 80, high | Second person decides |
| Delgrano Imports | Opaque, cross-border; two listed persons own 30% and 25% | 45, medium | **Stop.** Sanctions ownership 55%, no rating can overrule it |

**T2.** The structure with the circle in G18.1 §3 gives Ana 31.25%, Beat 47.92%, Carla 14.58%, and Beat directs 70% of the votes. Changing the threshold is a change of configuration with a source and a date.

### 8.2 Screening

**T3.** With the list and the twelve cases of G18.3, and the word "limited" added to the noise words, the threshold 0.80 finds 6 of 6 with no false alarm. The threshold 0.95 misses 3. This test runs at every build. A change that misses one case fails the build.

**T4.** On 10 October the list gets the entry *Marta Oberfeld, 1970*. In the data set of 8.3, customer 42 is called Marta Oberfeld, birth year unknown, accepted in August; the others are called `Muster 000` to `Muster 399`. The delta run compares 400 customers with one entry, finds one hit, and sets the permission to `wait` before a person looks. After the confirmation the freeze is booked. A second import of the same file changes nothing.

### 8.3 Monitoring: the labelled data set

Build it by the following table, without random numbers. Customers 0 to 399, days 1 to 60 (day 1 is 1 September 2026). `D = 10 + i mod 20`. *Suspicious* is the label; the engine never sees it.

| Customers *i* | Declared per month | What happens | Label |
|---|---|---|---|
| 0–299 | 3,000 + 100 × (*i* mod 40) | Employee (E) | honest |
| – of them 0–9 | | also sells a car: +12,000 on day D | honest |
| – 10, 11 | | also sells a flat: +80,000 on D | honest |
| – 12–16 | | also collects 6 × 900 from friends on D, pays 5,300 to a travel agency on D+1 | honest |
| 300–339 | 10,000 + 500 × (*i* mod 10) | Shop: a tenth of it in cash every third day, from day 3 to 60 | honest |
| 340–359 | 60,000 | Shop: 6,000 in cash every third day, from day 3 to 60 | honest |
| 360–374 | 2,000 | Association: 45 × 120 from members on D, 5,300 to a hotel on D+1 | honest |
| 375–384 | 2,000 | E, and 6 × 1,100 from strangers on D, 6,500 to a new payee on D+1 | **suspicious** |
| 385–391 | 13,000 | Shop: cash 9,000, 8,700, 8,400, 8,100, 7,800 on D to D+4 | **suspicious** |
| 392–395 | 4,000 | E, and 5 × 900 from strangers on D, 4,400 out on D+1 | **suspicious** |
| 396, 397 | 4,000 | E, and 6 × 1,100 from strangers on D, 2,100 out on D+2, D+3, D+4 | **suspicious** |
| 398, 399 | 4,000 | E, and 4 × 900 from strangers on D, 3,500 out on D+1 | **suspicious** |

The *segment* is `shop` for shops, `association` for associations, and `person` for all others. E, an employee, means in both months: the declared amount from the employer on days 25 and 55; 40% of it to the landlord on the next day; eight card payments of 50, on days 3, 6, … 24 and 33, 36, … 54. Each stranger, friend and member is a different counterparty. Check your generator: **8,454 transactions, 7,200,400 in, 1,676,200 out**, 1,235 of them in cash.

**The rules.** Version 1 is the program of G18.4, whatever version its labels show. A window of *n* days is the period of *n* days that ends with a transaction. A rule fires at most once per customer. In `pass-through`, all money out counts, card payments too. Version 2 keeps every condition that the table doesn't change:

| Rule | Version 1 | Version 2 |
|---|---|---|
| `split-cash` | 3 or more deposits below 10,000 in 7 days, together 15,000 or more | The limit is the larger of 15,000 and 1.5 × declared × 7/30 |
| `pass-through` | 2 days; 5,000 or more from 5 or more senders; 90% leaves | 5 days; 4,000 or more; associations from 3 × declared; known payers (employer, landlord) don't count on either side |
| `above-profile` | More than 3 × declared in 30 days | The same, but only with 4 or more incoming payments, or above 50,000 |

**T5. The result that decides "done":**

| | Version 1 | Version 2 |
|---|---|---|
| Alerts | 83 | 47 |
| Cases (one per customer) | 67 | 30 |
| Suspicious customers found, of 25 | 17 (68%) | 23 (92%) |
| Honest customers with a case | 50 | 7 |
| Share of cases that are right | 25% | 77% |
| Analyst hours at 40 minutes per case | 44.7 | 20.0 |
| `split-cash`: alerts, right ones | 27, 7 | 7, 7 |
| `pass-through` | 27, 9 | 21, 16 |
| `above-profile` | 29, 17 | 19, 17 |

Version 2 finds more *and* bothers fewer people. No limit was simply raised. The rules learned about the customer: segment, declared volume, known payers.

⚠️ **Don't believe this table too much.** Version 2 was designed by somebody who knew the data. Split the customers into even and odd numbers. Tune on the even ones and report the odd ones. (For version 2: 11 of 12 even, 12 of 13 odd.) Then invent a pattern that nobody planned for, and see what happens.

**T6. What do we miss?** Version 2 misses 398 and 399. Find them without the label: list everything that passes `pass-through` with 4 senders and 3,000 in every segment. You get 38 customers and not 21, among them the two missed ones and the fifteen ski clubs. This is below-the-line testing. Write down whether you would change the limit, and why.

**T7. The reason is stored.** For each of the 47 alerts, `replay` recomputes the facts from the stored ids, parameters and profile version, and they are equal. Change the customer's profile first; the replay still agrees.

**T8. Completeness.** With F1, 87 transactions are missing and the control names all 87. The rules alone hide it: version 2 gives the same 47 alerts as before. With F2, all seven customers 385 to 391 disappear from the results, the engine reports 23 cases as if nothing had happened, and no rule complains. Only the comparison with the ledger is red.

### 8.4 The case file

**T9. Deadline.** Take 30 days from detection as the configured limit. For customer 385 (D = 15), the rule fires with the third deposit on day 17, 17 September. The run is late and the case is opened on 25 September. `report_due` is 17 October and not 25 October.

**T10. The wall.** With the roles *support*, *payouts* and *API client*, try to read cases, alerts and hits: 0 rows, and the same neutral message for a missing document, an open case and a sent report. Search all logs, events and exports of a full test run for the words `split-cash`, `pass-through`, `escalated`: no result outside the compliance store.

**T11. Two persons.** No escalation is decided by its author. No freeze is released by one person. Every read of a case leaves a row in the access log.

**T12. No forgotten hold.** Move the clock past `valid_until`: an alarm, not an automatic release and not an endless hold.

## 9. Operations

| Metric | Alert |
|---|---|
| Ledger against monitored: count and sum per product and day | Any difference |
| Age of each list; entries against the last version | Older than the limit; more than 5% fewer (AML-04) |
| Daily hidden test customer with a listed name | Not found: call somebody |
| Open cases by age; days until `report_due` | Any below 7 days (AML-06, AML-07) |
| Per rule: alerts, share of right ones, last review | No alert in 90 days; no right one in a year |
| Holds without a future end date | Any |

**Capacity.** 30 cases × 40 minutes for 400 customers in two months is 10 hours a month. For 200,000 customers with the same mix it would be 5,000 hours a month. Real portfolios contain far fewer patterns than this set, so measure yours, and then plan people *before* you change a limit (G18.4 §4).

**Runbook "monitoring is incomplete":** list the missing ids by product and time. Repair the feed. Load them with their original `happened_on`, run the rules over the affected windows, and open the late cases. The compliance officer decides, in writing, which detection date counts for them. Record how long the gap lasted and who was told.

**Deployment of a rule:** reason, simulation on the last three months, list of cases that appear and disappear, second person, new version, date. Run old and new side by side for two weeks.

**Decisions you make live:** Which rules must run before a payout and which after? Do you hold money on an alert, or only after an escalation? What does support say to customer 12, who only organised a trip?

## 10. Security and compliance notes

- **The most sensitive data you have:** identity evidence, suspicions, reports. Separate database, separate keys, short list of persons, access log that somebody reads.
- **Tipping off.** Telling the customer about a report is forbidden in most systems. US rules, for example, cover the report *and any information that would reveal its existence*. T10 tests this in software.
- **Deadlines are national.** In the US a bank files within 30 calendar days after the first detection, and within 60 at most if no suspect is known. Other countries have other triggers, forms and duties to block (C7.3 for Colombia, S7.5 for Switzerland, where the revised act applies since 1 October 2026).
- **Data protection.** Collect what the purpose needs, keep it as long as the law asks, then delete (G18.7). Don't use origin or religion as a factor. Segment limits need a documented reason.
- **Who is obliged, and to what,** depends on the licence and the country. A lawyer there must confirm.

## 11. The gap to production

| Here | A regulated firm |
|---|---|
| Twelve test names, one invented list | Bought list data and engine, several scripts, thousands of test names of your own |
| 400 invented customers with labels | No labels: only the decisions of analysts, which are late and incomplete |
| Rules by you, approved by you | A responsible officer, a written risk assessment, management approval, independent audit |
| A simulated authority | Registration with the financial intelligence unit, its format, its portal |
| Evidence as rows | Contracts with identity providers and registers, checks of their quality |
| No customers harmed by an error | Complaints, appeals, and compensation when an honest person waited too long |

🎯 **Say it in an interview:** "I built screening, monitoring and a case file, and measured them on a labelled set. Better context, not higher limits, raised detection from 68 to 92 percent and cut false cases from 50 to 7. But the test I value most is the boring one: when the cash feed stopped, no rule complained, and only the daily comparison with the ledger noticed."

## Hints

<details markdown="1">
<summary><strong>Hint 1: my numbers differ slightly</strong></summary>

Check the generator first with the three totals. Then the windows: "5 days that end on day *t*" are the days *t* − 4 to *t*. Look at customer 375: D is 25, the day on which the salary arrives. In version 1 the salary makes 8,600 come in, so 6,500 plus rent is less than 90%, and `pass-through` stays silent. In version 2 the known payers are ignored and it fires.

</details>

<details markdown="1">
<summary><strong>Hint 2: windows without a quadratic loop</strong></summary>

Sort by day, keep a queue per customer and rule, add the new transaction, and remove from the front what is too old. Keep the running sum and a counter per sender. For late events, recompute only the windows that contain the late day.

</details>

<details markdown="1">
<summary><strong>Hint 3: one case, several alerts</strong></summary>

Look for an open case of the same party in the same database transaction in which you insert the alert, and protect it with a partial unique index: one case per party in the states `open`, `in_review`, `waiting`, `escalated`. A new alert may move `detected_at` to an *earlier* time, never to a later one.

</details>

<details markdown="1">
<summary><strong>Hint 4: the wall</strong></summary>

Don't filter fields in the API. Let the case system *push* the permission into a small table that has no other content, and give the other services no database rights and no network path to the case store. What isn't there can't leak.

</details>

## Sources

- [FinCEN, penalty against TD Bank, 10 October 2024](https://www.fincen.gov/news/news-releases/fincen-assesses-record-13-billion-penalty-against-td-bank): unmonitored transactions, backlogs, late reports. Opened.
- [31 CFR § 1020.320](https://www.law.cornell.edu/cfr/text/31/1020.320): 30 and 60 days from initial detection; confidentiality of a report and of information that would reveal it. Opened.
- [State Secretariat for International Finance, Anti-Money Laundering Act](https://www.sif.admin.ch/en/anti-money-laundering-act-amla): the revised Swiss act and the transparency act in force since 1 October 2026.
- The data set, rules, limits, list entries and points are invented. The results in T3, T5, T6 and T8 were calculated with a reference implementation.

Checked on 23 December 2026.
