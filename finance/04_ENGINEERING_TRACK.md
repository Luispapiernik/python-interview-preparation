# Engineering Track — Build What You Study

> Fourteen projects that turn the three domains into working software. They grow: each one reuses parts of the earlier ones, so at the end you own a small but complete financial platform.

**The rules are those of the existing practice system** (`practice/00_PRACTICE_SYSTEM.md`): predict, build the wrong way on purpose, break it, decide, fix, keep the evidence. You get the specification, the interfaces, the tests described precisely, and hints. **You write the solution.**

⚠️ **Every project is a simulator with invented data.** Running it for real customers would need a licence or a licensed partner, contracts with schemes and banks, audits, and people on duty. Each project ends with that gap written out, because knowing the gap is part of the skill.

---

## 1. The projects

Each specification is a file in `finance/build/`.

| Id | Project | Stage | Needs | Real system behind it |
|---|---|---|---|---|
| B1 | **Double-entry ledger** | 1 | G2, G14.1 | The posting engine inside every bank and payment company |
| B2 | **Wallet** | 2 | B1, G14.3, G14.8, G6.11 | Stored-value wallets such as those of banks and e-money institutions |
| B3 | **Bank-transfer simulator**: one gross-settlement system, one batch clearing house, one instant rail | 2 | B1, G6.7, G5.4 | A large-value system, an ACH and an instant system side by side |
| B4 | **Card authorisation simulator**: terminal, acquirer, scheme, issuer | 3 | B1, G9.7, G10.2 | The four-party model |
| B5 | **Payment gateway** | 4 | B4, G12.3, G15.3 | The API layer of a PSP |
| B6 | **Merchant acquiring platform**: onboarding, fees, clearing, payouts, disputes | 4 | B5, G9.8, G14.7, G8.6 | An acquirer or payment facilitator |
| B7 | **Reconciliation engine** | 4 | B6, G15.6, G17.5 | The control function between processor, scheme, bank and ledger |
| B8 | **QR payment system on an instant rail**, with a key directory | 3 | B3, G6.10, G5.7 | A national instant-payment system with aliases |
| B9 | **Basic core banking system**: accounts, interest, loans, end of day | 5 | B2, B3, G16.5 | A small bank's core |
| B10 | **Payment orchestration platform**: several providers, routing, failover | 5 | B5, B7, G12.8 | An orchestration layer over several PSPs |
| B11 | **Colombia: a Bre-B participant** with federated and central directory, reservation and settlement, 20-second limit | 6 | B8, C3.12 | What a bank or wallet builds to join |
| B12 | **Switzerland: from QR-bill to booked invoice**, with camt files | 6 | B7, S3.6 | A business or PSP that collects by QR-bill |
| B13 | **Compliance engine**: onboarding risk, name screening, transaction monitoring, case file | 5 | B6, G18.4 | The first line of defence of any regulated firm |
| B14 | **Capstone: a product dossier and its working core**, for one product in one country | 7 | B7, B13, G18.12, G20.1 | What a founding engineer brings to a regulator, a partner bank and an investor |

---

## 2. What each project must contain

Each specification will have the same eleven parts:

1. **The real system**, with sources, and a diagram of who does what.
2. **Simplifications**, listed openly.
3. **Money flow and message flow**, drawn separately.
4. **Data model and postings**: tables, constraints, and the ledger entries for every event.
5. **Interfaces**: API contract, events, file formats, with example requests, responses and messages.
6. **State machine**, including the unknown state.
7. **Failure list**: what is injected, what must stay true.
8. **Acceptance tests**, described precisely enough to write without guessing.
9. **Operations**: metrics, alerts, runbook, deployment.
10. **Security and compliance notes**: which data is sensitive, which rule applies.
11. **The gap to production**: licence, contracts, certification, controls, staff.

## 3. What to prove, project by project

| Id | The invariant or number that decides "done" |
|---|---|
| B1 | The sum of all entries is zero under random concurrent load; a balance at any past moment can be rebuilt |
| B2 | Available balance never goes negative; customer funds equal the pooled account every day |
| B3 | The same payment on three rails, with a measured timeline of when it is final, and a participant that runs out of liquidity |
| B4 | No approved answer is lost: every timeout ends as approved, declined or reversed |
| B5 | One logical payment, one charge, with duplicated requests, repeated webhooks and killed processes |
| B6 | For each merchant: sales minus refunds, disputes and fees equals payouts plus balance |
| B7 | All planted breaks found; no false match; every open item has an owner and an age |
| B8 | A key always resolves to one account, also during a change of provider |
| B9 | After thirty simulated days, the detail equals the general ledger to the cent |
| B10 | One provider fails for ten minutes: success rate, cost and duplicate charges before and after |
| B11 | Every order ends within its time limit in a state both sides agree on |
| B12 | 99% of incoming payments booked without a person, and the rest explained |
| B13 | Detection against false positives on a labelled synthetic data set, with the reason for each alert stored |
| B14 | A reviewer can follow one payment from user click to regulatory report |

## 4. The theory behind the projects

The nine subjects that separate a financial platform from an ordinary application, with the lesson that explains each and the project that proves it:

| Subject | Lessons | Proved in |
|---|---|---|
| Ledger architecture and accounting invariants | G14.1, G14.12, G14.13 | B1 |
| Distributed transactions and eventual consistency | G15.4, G22.2 | B5, B8 |
| Exactly-once processing against effectively-once outcomes | G22.3 | B5 |
| Idempotency and duplicate prevention | G15.3 | B5, B10 |
| Transaction state machines | G15.2 | B4, B11 |
| Reconciliation as a first-class system | G15.6, G22.4 | B7, B12 |
| Financial auditability | G14.9, G22.5 | B9, B13 |
| High availability and disaster recovery | G15.8, G22.6, G22.7 | B8, B10 |
| Fraud detection and risk engines | G12.11, G17.9, G22.8 | B13 |

## 5. Where the technical artefacts are taught

You asked for a list of artefacts. Each has a home where it is explained, and projects where you produce it.

| Artefact | Taught in | Produced in |
|---|---|---|
| Architecture and data-flow diagrams | G5.6, G15.1 | all |
| Sequence diagrams | G9.1, C3.5, S2.10 | B3, B4, B11 |
| State machines | G15.2 | B4, B5, B11 |
| Database schemas | G14.1, G14.3 | B1, B2, B9 |
| API contracts, example requests and responses | G12.2 | B5, B10 |
| ISO 8583 and ISO 20022 messages | G9.2, G17.1 | B4, B3, B12 |
| Event models | G15.7 | B5, B6 |
| Ledger entries and accounting examples | G2.2, G14.2, G14.10 | B1, B6, B9 |
| Failure handling | G9.7, G15.8 | B4, B5, B10 |
| Idempotency | G15.3 | B5 |
| Reconciliation algorithms | G15.6 | B7, B12 |
| Security architecture | G10.4, G10.7 | B5, B6 |
| Deployment and observability | G12.13 | B5, B10 |
| Testing strategies | G15.9 | all |

## 6. How this fits what you already have

- **`lab/00_THE_LAB.md` (pypay)** already contains a ledger, a gateway with idempotency, an outbox, an unknown-outcome flow and a reconciliation proof. It covers the core of **B1 and B5 and part of B7**. Keep building it. The new projects start from it; you don't write a second ledger.
- **`practice/U10_payments_domain.md`** stays as the short practice unit. D10.1 belongs to G9.2, D10.2 to G5.7 and S3.3, D10.3 to G17.1, P10.1 to G9.7, P10.2 to G15.6.
- **`practice/harness/`** (fault proxy, load generator, chaos script) is reused by every project.
- `workshop/05_pypay_capstone.md` overlaps with B5 and B6. When B6 is written, it replaces the overlapping milestones.
