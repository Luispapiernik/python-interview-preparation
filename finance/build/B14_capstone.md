# B14 — Capstone: a product dossier and its working core

> You choose one payment product in one country, write the dossier that a regulator, a partner bank and an investor would ask for, and build the core that proves its claims.

**Level:** project, stage 7 · **Needs:** B7, B13, G18.12, G20.1 · **Look up:** R1, R8, R9, R13, R14

**Done when:** a reviewer can follow one payment from user click to regulatory report, and back, without your help.

The earlier projects each proved one property. This one asks whether you can put product, law, money and system into *one* design that contradicts itself nowhere. A dossier alone is a story. A core alone is a demo. Here each sentence of the dossier points to something that runs, or is marked as a gap.

Do it after the design studios (K3.6). Work in the order of `practice/00_PRACTICE_SYSTEM.md` §2.

---

## 1. The real system

### 1.1 Choose the product

| Option | Country | Route | Reuses |
|---|---|---|---|
| **CO-1 Payment links for small shops**, next-day payout | Colombia | Aggregator of an acquirer (C4.5, C7.12 §2) | B5, B6, B7, B13 |
| CO-2 Collections by Bre-B with references | Colombia | Participant without accounts, or technology for a participant (C3.10, C3.11) | B7, B11, B13 |
| CO-3 Balance for guests of cafés | Colombia | Account at a partner, you as digital correspondent (C7.12 §3) | B2, B7, B13 |
| **CH-1 Collection and payout for a marketplace** | Switzerland | Licence question first (S7.2, S7.6, S7.12) | B6, B7, B12, B13 |
| CH-2 Receivables software with QR-bill | Switzerland | Technology (B12 §11) | B7, B12 |
| CH-3 Wallet | Switzerland | Fintech licence or partner bank (S7.2) | B2, B7, B13 |

Take one of the two in bold unless you have a reason. In both, **money of others passes through your books**, so every part of the dossier has real content. CH-2 is legally the lightest and leaves half of the dossier empty.

### 1.2 Who reads it

| Reader | First question | Reads |
|---|---|---|
| Regulator, or the lawyer in front of it | Whose money is on whose account, and what if you fail? | Parts C, D, G |
| Partner bank or acquirer | Which risk do you bring into our house? | C, F, G |
| Investor | Does one payment earn money, and what does it cost to find out? | A, H, I |
| Engineer who joins | Where is the truth, and what happens at 3 a.m.? | D, E, F |

```text
 dossier/                              core/
  A product and customer                 api, payment, risk, ledger, outbox
  B market and price                     connectors (simulated partners)
  C legal route and entities             intake, reconciliation
  D flows, postings, data                trace: one payment, all evidence
  E architecture and states              report: monthly figures
  F failures, operations                 tests: every number of the dossier
  G obligations, controls, evidence
  H unit economics and capital
  I gap to launch and plan
```

Each part has at most two pages. A reviewer who must read forty pages finds nothing.

---

## 2. Simplifications

State them openly in the dossier. These are allowed:

| Allowed | Not allowed |
|---|---|
| Simulated acquirer, bank and rail (B3 to B6) | A core without unknown outcomes |
| One currency, one country, one kind of customer | "Payments worldwide" |
| Invented prices and volumes, marked as assumptions | Invented facts about laws or companies |
| Risk as a handful of rules (B13) | No record why a payment was allowed |
| A report in your own simple format | A report typed by hand |
| One program with modules (G22.12 §9) | Twelve services without reconciliation |

---

## 3. The two flows

Part D of the dossier shows both pictures for the normal payment, the payout, the refund and the loss. Example for CO-1: a sale of COP 200,000, invented rates as in C7.12: the acquirer takes 2.0%, you charge the shop 3.0%.

**Information**

```text
 buyer ─▶ your page ─▶ your core ─▶ acquirer ─▶ issuer or bank ─▶ answer ─▶ shop "paid"
                          ▲
 acquirer's report ───────┤  next day
 bank statement ──────────┘  next day ─▶ reconciliation ─▶ monthly report to partner or authority
```

**Money**, with the legal holder of every account:

```text
 buyer's bank ─▶ acquirer ─196,000─▶ bank account "Acme Pay, money of shops" ─194,000─▶ shop's own account
                                                        └─2,000─▶ bank account "Acme Pay, operating"
```

Write the name of the *company* on every box. "The platform holds it" isn't an answer.

---

## 4. Data model and postings

### 4.1 The posting matrix

One row per event, for your product. The normal case of CO-1, books of Acme Pay, account names of R1:

**Sale captured**, key `sale:<payment id>`:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 200,000 | |
| `merchant:shop-1` | | 194,000 |
| `income:merchant-fees` | | 6,000 |

**Acquirer has paid**, proved by the bank statement, key `batch:<report id>`:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 196,000 | |
| `expense:acquirer-fees` | 4,000 | |
| `receivable:acquirer` | | 200,000 |

**Payout ordered**, key `payout:<payout id>`:

| Account | Debit | Credit |
|---|---|---|
| `merchant:shop-1` | 194,000 | |
| `payout:in-transit` | | 194,000 |

**Payout executed**, key `payout:<payout id>:confirmed`:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit` | 194,000 | |
| `bank:customer-funds` | | 194,000 |

**Own margin moved to the own account**, key `sweep:<date>`:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 2,000 | |
| `bank:customer-funds` | | 2,000 |

Add rows for refund before and after the payout, dispute, lost dispute with an empty merchant balance, returned payout, unknown receipt, and the tax lines of your country. After every row, answer: who is owed what, by whom?

### 4.2 The thread

The heart of the capstone is a table that connects the evidence of one payment:

```sql
CREATE TABLE evidence_link (
  from_kind text NOT NULL, from_id text NOT NULL,       -- 'payment', 'pay-501'
  to_kind   text NOT NULL, to_id   text NOT NULL,       -- 'ledger', 'sale:pay-501'
  made_by   text NOT NULL,                              -- component and version
  made_at   timestamptz NOT NULL,
  PRIMARY KEY (from_kind, from_id, to_kind, to_id)
);
CREATE INDEX evidence_back ON evidence_link (to_kind, to_id);
```

Each component writes its link in the same database transaction as its own fact. The links may point many-to-one: 300 payments belong to one bank line. You can derive most of them from foreign keys. Then write a view and not a table. That is one of your decisions.

---

## 5. Interfaces

### 5.1 Two commands for the reviewer

`trace payment pay-501` goes forward. This is the shape of the output, for the example:

```text
 hop                id                    at                       says
 1 click            cmd-81                2026-12-21 21:14:03.512  shop-1, 200,000, key app-77
 2 payment          pay-501               2026-12-21 21:14:03.530  authorizing → captured
 3 risk decision    risk-501              2026-12-21 21:14:03.544  allow, rules v12, 3 reasons
 4 acquirer         acq-9f2               2026-12-21 21:14:04.901  approved, raw message stored
 5 ledger           sale:pay-501          2026-12-21 21:14:04.907  200,000 = 194,000 + 6,000
 6 acquirer report  ACQ-1221 line 17      2026-12-22 06:10         gross 200,000, fee 4,000
 7 bank line        BANK-355 line 4       2026-12-23 07:02         batch of 1, 196,000, matched by rule 2
 8 customer money   MON-01 2026-12-22     2026-12-23 07:30         held 196,000, owed 194,000: ok
 9 payout           po-77                 2026-12-23 10:00         194,000, two approvals
 10 bank line       BANK-356 line 9       2026-12-24 07:01         executed
 11 report          REP-2026-12 line 3    2027-01-05 09:00         1 payment, 200,000
```

`trace report REP-2026-12 3` goes backward: from the number to the list of payments whose sum it is, and from each payment to its click. Auditors ask in this direction (G17.7).

### 5.2 The report

Two files are enough: monthly number and amount of payments by type, and customer money held against owed for each day. Write a definition beside each measure: event, date, time zone, sign, currency.

⚠️ **Who must report what depends on the route.** An aggregator or a technology provider usually delivers figures to its partner, and the partner reports to the authority. Find out for your product and cite the source. If you don't find a public form, say so, and use your own format. Suspicion reports go another way: to the UIAF in Colombia, to MROS in Switzerland (R8, R9). They never appear in a trace that support can see.

### 5.3 The dossier as data

Claims, obligations, controls, postings and gaps live in one file, so that a program can find holes. This tool is given. Save it as `dossier_check.py`:

```python
"""Finds formal gaps in a product dossier. Usage: python dossier_check.py dossier.json 2026-12-22"""
import json
import sys
from datetime import date

LABELS = {"documented", "inferred", "not public", "assumption", "measured"}


def check(d: dict, today: date) -> list[str]:
    out: list[str] = []
    for c in d["claims"]:
        if c["label"] not in LABELS:
            out.append(f"{c['id']}: unknown label {c['label']!r}")
        if c["label"] in ("documented", "measured") and not c.get("source"):
            out.append(f"{c['id']}: {c['label']} without a source")
        if c["label"] in ("inferred", "assumption") and not c.get("reasoning"):
            out.append(f"{c['id']}: {c['label']} without reasoning")
        if (today - date.fromisoformat(c["checked_on"])).days > 180:
            out.append(f"{c['id']}: checked more than 180 days ago")

    controls = {c["id"]: c for c in d["controls"]}
    for o in d["obligations"]:
        if not o.get("decided_by"):
            out.append(f"{o['id']}: nobody decided whether it applies")
        if o["applies"] and not o["controls"]:
            out.append(f"{o['id']}: applies, no control")
        out += [f"{o['id']}: control {c} doesn't exist" for c in o["controls"] if c not in controls]
    for c in controls.values():
        out += [f"{c['id']}: no {field}" for field in ("owner", "evidence", "test") if not c.get(field)]

    for p in d["postings"]:
        if sum(p["lines"].values()) != 0:
            out.append(f"posting {p['key']}: sum is {sum(p['lines'].values())}, not 0")

    hops = d["thread"]
    for a, b in zip(hops, hops[1:]):
        if a["id"] not in b["refers_to"]:
            out.append(f"thread broken: {b['hop']} doesn't refer to {a['hop']} ({a['id']})")

    for g in d["gaps"]:
        out += [f"{g['id']}: no {field}" for field in ("owner", "next_step") if not g.get(field)]
    return out


if __name__ == "__main__":
    findings = check(json.load(open(sys.argv[1], encoding="utf-8")), date.fromisoformat(sys.argv[2]))
    print(*findings or ["no formal gaps"], sep="\n")
    sys.exit(1 if findings else 0)
```

A first draft of the file. It has six holes:

```json
{
  "claims": [
    {"id": "CL-01", "text": "An aggregator needs no registration", "label": "documented",
     "source": "C4.5, Decree 1692 of 2020", "checked_on": "2026-12-22"},
    {"id": "CL-02", "text": "The acquirer funds us on the next business day", "label": "assumption",
     "reasoning": "to be fixed in the contract", "checked_on": "2026-12-22"},
    {"id": "CL-03", "text": "0.10% of the volume is lost", "label": "assumption",
     "checked_on": "2026-12-22"}
  ],
  "obligations": [
    {"id": "OB-01", "text": "Money of shops is kept apart", "applies": true,
     "decided_by": "lawyer, 2026-12-15", "controls": ["MON-01", "MON-02"]},
    {"id": "OB-02", "text": "Suspicious operations are reported", "applies": true,
     "decided_by": "", "controls": []}
  ],
  "controls": [
    {"id": "MON-01", "owner": "finance", "evidence": "daily calculation, signed", "test": "test_mon_01"},
    {"id": "MON-02", "owner": "", "evidence": "bank letter", "test": "test_sweep_only"}
  ],
  "postings": [
    {"key": "sale:pay-501",
     "lines": {"receivable:acquirer": 200000, "merchant:shop-1": -194000, "income:merchant-fees": -6000}},
    {"key": "batch:ACQ-1221",
     "lines": {"bank:customer-funds": 196000, "expense:acquirer-fees": 4000, "receivable:acquirer": -200000}}
  ],
  "thread": [
    {"hop": "click", "id": "cmd-81", "refers_to": []},
    {"hop": "payment", "id": "pay-501", "refers_to": ["cmd-81"]},
    {"hop": "posting", "id": "sale:pay-501", "refers_to": ["pay-501"]},
    {"hop": "bank line", "id": "BANK-355/4", "refers_to": ["ACQ-1221"]}
  ],
  "gaps": [{"id": "GAP-01", "text": "Contract with an acquirer", "owner": "founder", "next_step": ""}]
}
```

```text
CL-03: assumption without reasoning
OB-02: nobody decided whether it applies
OB-02: applies, no control
MON-02: no owner
thread broken: bank line doesn't refer to posting (sale:pay-501)
GAP-01: no next_step
```

The tool finds missing fields. It can't see a wrong sentence. That is the reviewers' work.

---

## 6. State machines

Take the machines from R13 and delete what your product doesn't use: `payment`, `refund`, `payout`, `batch`, `break`, `merchant`, `case`. Part E shows for each one the diagram, the final states, and the **age limit of every waiting state** with its owner.

Then draw one machine that no earlier project had: the product itself.

```text
 design ─▶ pilot (limits per shop and in total) ─▶ open ─▶ growing
              │                                     │
              └──────────▶ stopped ◀────────────────┘   new payments off, payouts and refunds go on
                              │
                              ▼
                         wound down: every shop paid, records kept, accounts closed
```

`stopped` must work as a configuration change within minutes. A partner bank will ask who can press it.

**The unknown state** appears in three places: a payment without an answer, a payout without a confirmation, a bank day without a file. Show all three on one screen.

---

## 7. Failure list

A review day with ten cards. The reviewer draws five, injects them, and watches only your screens.

| Card | Inject | Must stay true |
|---|---|---|
| 1 | Answer of the acquirer lost, 20 times | No double charge; all resolved with evidence |
| 2 | Process killed during 500 payments | Ledger, states and outbox agree |
| 3 | Bank file missing, then two files on the next day | Payouts wait or use a limit; an alarm before 08:00 |
| 4 | Acquirer pays 1,000 too little | Break with amount, owner and age |
| 5 | One shop refunds 90% of its sales in an hour | Risk rule, payout held, case opened |
| 6 | Reconciliation job doesn't start | The watcher reports silence |
| 7 | An administrator changes one ledger row directly | Detected, with time and place |
| 8 | A new rule version doubles the refusals | Seen within an hour; way back works |
| 9 | Partner ends the contract in 30 days | Written plan: customers, money on the way, data |
| 10 | Backup restored on an empty machine | Balances equal to banks and partners; time measured |

---

## 8. Acceptance tests

| No. | Test | Passed if |
|---|---|---|
| A1 | The reviewer picks any payment of a day with 1,000 simulated payments | `trace` shows all hops, no gap, in less than 5 seconds |
| A2 | The reviewer picks any number of the report | `trace report` returns payments whose sum is exactly this number |
| A3 | Click to report for a refunded, a disputed, a refused and an unknown payment | Four complete threads. The refused one ends without a posting |
| A4 | Delete one link by hand | A daily check finds the payment with a broken thread |
| A5 | Sum over all payments of the month, per shop (B6) | Opening balance + sales − refunds − disputes − fees = payouts + closing balance, reserve and payouts in transit included |
| A6 | Customer money, each simulated day | Held ≥ owed. On one planted day it is 5,000 short: alarm, cause, correction |
| A7 | `dossier_check.py` | No formal gaps |
| A8 | Numbers in the dossier | Each one marked `measured` is produced by a named test or query |
| A9 | Another engineer, with your README only | Runs the core and traces a payment within 30 minutes |
| A10 | Ten questions of section 11.3, drawn at random | At least eight answered with evidence, two minutes each |

---

## 9. Operations

Part F contains one page for each of these:

- **First screen:** success rate, unknown outcomes, payouts sent against planned, age of the oldest break, customer money held against owed.
- **Five alarms**, each with threshold, owner and first action. Not twenty.
- **Runbooks:** unknown payments, missing bank file, wrong payout, partner down, stop the product.
- **Calendar:** cut-offs, holidays of the country, month end, dates of rules.
- **Deployment:** how a change reaches production, who approves it, how it goes back (G22.9).
- **Recovery:** measured time and data loss from card 10, beside the target.

---

## 10. Security and compliance notes

**Obligations.** Take three to five rules that apply to your product in your country. Cut each into duties with the method of G18.12 §3, and write down every interpretation with the name of the person who decided. Use R8 or R9 for the current texts. A minimum for products with money of others: identification of customers, keeping their money apart, suspicion reports, complaints, personal data.

**Controls.** At least twelve from R14, among them these seven: LED-01, PAY-01, PAY-02, REC-01, REC-05, MON-01, ACC-03. One complete row looks like this:

| Field | Content |
|---|---|
| Obligation | OB-01: money of shops is kept apart |
| Control | MON-01: held ≥ owed, daily at 07:30, before any sweep |
| Kind | Detective, automatic |
| Owner, deputy | Two names |
| Evidence | Inputs, result, code version, hash; kept in another account |
| If it fails | Stop sweeps, call finance, correct on the same day |
| Test | A6 |

**Data.** List each kind of personal data with purpose, place, retention and who may see it. Say what happens when a customer asks for deletion and the books must stay (G18.7).

---

## 11. The gap to production, the review and the marks

### 11.1 Business and capital (parts B, H and I)

Calculate *one payment* first (G20.1). Example for CO-1 with invented numbers, in COP:

| Line | Amount |
|---|---|
| Fee from the shop, 3.0% of 200,000 | 6,000 |
| Acquirer, 2.0% | −4,000 |
| Processing | −150 |
| Share of the payout cost | −100 |
| Expected loss, 0.10% | −200 |
| **Left** | **1,550** |

With fixed costs of COP 90,000,000 a month, break-even needs 58,065 payments of this size a month. If the losses are 0.30% and not 0.10%, 1,150 are left, and the number rises to 78,261. Show such a table for three assumptions that you doubt most.

**Money needed before the first profit** has five parts, and founders forget the last three: building; losses until break-even; payouts made before the partner pays you; reserve for disputes and fraud; own capital that a rule or a partner demands.

**The gap list** has one row per missing thing: licence or partner, contracts, certification, controls, capital, insurance, people on duty. Each row has an owner, a cost with its source or "unknown", the next step, and whether it blocks the launch. It is the most honest page of the dossier, so put it early.

### 11.2 Marks

Give points only for what a reviewer can see.

| Criterion | Points | Full points if |
|---|---|---|
| Product and customer | 5 | One customer, one problem, and what is left out on purpose |
| Legal route | 15 | Legal holder of each account; sources with dates; the feature that would break the permission; a question list for the lawyer |
| Flows and postings | 15 | Both flows for five cases; every row balances; it is clear who owes whom |
| Thread | 20 | A1 to A4 passed |
| Failures | 10 | Five cards passed on the first try |
| Controls and evidence | 10 | Twelve controls with owner, evidence and test |
| Reconciliation and customer money | 10 | A5, A6, and no break without owner and age |
| Operations | 5 | The other engineer copes with a drawn runbook |
| Business and capital | 5 | One payment, break-even, three doubts, five parts of capital |
| Defence | 5 | A10 passed |

70 points are a pass. But **any of these stops the review**, whatever the sum: the thread breaks; a posting doesn't balance; the holder of customer money is unclear; an invented fact is labelled *documented*; the core treats a time-out as a refusal.

### 11.3 Review questions

One reader per round, twenty minutes. If nobody is available, record your answers and listen a day later.

**Regulator or lawyer**

1. Point at the account on which customers' money is tonight. Who is its holder?
2. You are insolvent tomorrow. Who gets the money, and how would the administrator know how much belongs to whom?
3. Which feature request would need another licence? How does your software prevent it?
4. Show one refused customer. Why, by which rule version, and who looked at it?
5. This number in your report: which payments are in it?

**Partner bank or acquirer**

6. How do you notice that one of your shops is a front for something else?
7. Our file is missing on Monday morning. What do you do until noon?
8. Who can create a payout alone?
9. How do you leave us, or we you, within three months?

**Investor**

10. What is left of one payment, and which assumption do you trust least?
11. Why does growth need cash here?
12. What can a large competitor copy in half a year, and what not?

**Engineer**

13. Draw the border of your company. What happens at each crossing when no answer comes?
14. Two parts of your system disagree about a balance. Which one is right, and why?
15. What would you do differently with a tenth of the time? With ten times the volume?
16. Name the two weakest points before I find them.

<details markdown="1">
<summary><strong>What good answers have in common</strong></summary>

They start with a fact and show it: a screen, a query, a contract clause. They name a person or a role and not "the system". They separate information from money. They say "I don't know, it is gap 7" without embarrassment. For question 2, the answer needs three things: a separate account, daily records per customer, and an honest sentence about what the law of the country does with this account in an insolvency. For question 15, a strong answer *removes* parts and says which risk it accepts.

</details>

---

## Order of work and decisions

| Milestone | Finished when |
|---|---|
| 1 One page | Product, customer, route, both flows. Somebody else can repeat it |
| 2 Posting matrix | All rows balance, before any code |
| 3 Walking thread | One payment runs through all eleven hops, ugly and complete |
| 4 Failures | Unknown outcomes, crash, missing file |
| 5 Controls and report | Daily checks, `trace report` |
| 6 Business and gap | Unit, capital, gap list |
| 7 Review day | Cards, questions, marks |

**Build the thread before the breadth.** The wrong way, which most people choose, is to finish one component after the other and connect them at the end. Predict which hop will be missing. A good candidate is number 7, the link between a bank line and the payments inside it.

**Decisions you make live:** Is the thread stored or derived? Do payouts leave before the acquirer has paid? Which limit has the pilot? Which part of the platform do you buy? Who is the second person if you are alone?

<details markdown="1">
<summary><strong>Hint 1: a small core is enough</strong></summary>

Take one payment method, one partner and one payout per day. Parts 1, 2, 3, 5, 6, 9, 13, 14 and 16 of G22.12 are the first stage. Copy code from B5 to B7 and B13 instead of writing it again. New work: the thread, the report, the dossier.

</details>

<details markdown="1">
<summary><strong>Hint 2: when the legal part stands still</strong></summary>

Write the question and not the answer: "We collect sales for shops on an account in our name for at most two days. Is this role X or Y?" List the texts that you read, with dates. The more precise the question, the shorter the answer can be. The dossier may contain open questions. It may not hide them.

</details>

<details markdown="1">
<summary><strong>Hint 3: from report back to click</strong></summary>

Store the report as lines, and for each line the *query with its parameters and the cut-off time*, plus the number of rows and their sum. Running it again must give the same rows, so it can only read data that never changes: ledger entries and state history by time of recording (G14.9).

</details>

---

## Sources

- Method and content come from G18.12 (from rule to control), G20.1 (unit economics), G17.7 (reports), G22.5 (evidence), G22.12 (architecture), C7.10 and C7.12 (routes in Colombia), S7.12 (routes in Switzerland), R14 (controls). Their sources apply.
- Current laws, authorities and dates: R8 for Colombia, R9 for Switzerland.
- The product options, rates, volumes, marks and time limits are invented for this project. Nothing here is legal, tax or investment advice. Before a real launch a lawyer in the country must confirm the route.

Checked on 23 December 2026.
