# Finance and Payments — Map and Guide

> A complete path from "what is money?" to designing, building and operating financial products: first in general, then in Colombia, then in Switzerland, then side by side. It starts from zero and is self-contained.

| Part | Modules | Lessons | Foundational | Advanced | Optional |
|---|---|---|---|---|---|
| 1. Global finance and payments (`finance/01_GLOBAL_SYLLABUS.md`) | 22 | 209 | 92 | 112 | 5 |
| 2. Payments and Colombian finance (`finance/02_COLOMBIA_SYLLABUS.md`) | 8 | 80 | 42 | 36 | 2 |
| 3. Payments and Swiss finance (`finance/03_SWITZERLAND_SYLLABUS.md`) | 8 | 69 | 39 | 27 | 3 |
| 4. Comparison and design studios (`finance/06_COMPARATIVE_SYLLABUS.md`) | 3 | 22 | 0 | 22 | 0 |
| **Total** | **41** | **380** | **173** | **197** | **10** |

Beside the lessons there are fourteen **building projects** (`finance/04_ENGINEERING_TRACK.md`), fourteen **reference documents** (`finance/07_REFERENCE_INDEX.md`) and seven **exams** with answers. Sources, and what is still unconfirmed, are in `finance/05_SOURCES_AND_OPEN_QUESTIONS.md`.

**The goal.** At the end you can design a simplified equivalent of a merchant payment company such as Bold, or a wallet such as PayPal, from an empty page. You know which real infrastructure it must connect to, how the money and the messages move, and which legal and operational requirements would stop you from launching. K3.1, K3.3 and K3.6 test exactly that.

---

## 1. Five ideas that hold it together

1. **Accounting first.** Six questions decide whether you understand a transfer of 100: what happens to the sender's balance, to the recipient's balance, if it fails halfway, if it is reversed, if the two use different banks, and if settlement hasn't happened yet. G2 gives the tools, G14.11 answers all six with postings.
2. **Money and information move separately.** An instruction, an authorisation, a clearing message and a settlement are four events, not one. G5.6, G5.10 and G5.11 teach the difference. After that, lessons that trace a payment show two pictures: who tells whom what, and which balances change in whose books.
3. **Building financial systems is a subject of its own.** Ledger invariants, consistency, exactly-once processing against effectively-once outcomes, duplicates, state machines, reconciliation, audit, recovery and risk engines are taught in G14, G15 and G22, and built in the projects.
4. **Compare last.** The same function has three designs. Domain 4 puts them side by side after you know each one.
5. **Learning and looking up are different.** Lessons explain why. The reference shelf holds fields, codes, formats, limits and rules, with version and date.

---

## 2. The map

```text
                    DOMAIN 1 · GLOBAL (taught once)

  I  MONEY, ACCOUNTS, RISK        G1 Money ── G2 Accounting ── G3 Banks ── G4 Rules
                                             │
  II MOVING MONEY                 G5 ANATOMY OF A PAYMENT  ◀── the hinge
                                    │            │            │
                               G6 Accounts   G7 Cross-     III CARDS
                               & wallets       border      G8 Model ─ G9 Life cycle
                                    │            │         G10 Security ─ G11 Issuing
                                    └─────┬──────┘            │
  V  FINANCIAL ENGINEERING        G14 Ledgers ── G15 Processing ── G16 Core banking
                                    │                 G17 Data and messages
  IV PLATFORMS                    G12 Online payments ── G13 Company cases
                                    │         G22 SYSTEMS ENGINEERING FOR MONEY ★
  VI RULES AND BUSINESS           G18 Compliance ── G20 Business models ── G21 Digital assets
                                    │
        reference for all:        G19 Atlas of networks, organisations, standards
                                    │
              ┌─────────────────────┴─────────────────────┐
              ▼                                           ▼
   DOMAIN 2 · COLOMBIA                         DOMAIN 3 · SWITZERLAND
   C1 Institutions                             S1 Institutions
   C2 Rails                                    S2 Rails
   C3 Bre-B  ★                                 S3 QR-bill ★     S4 TWINT ★
   C4 Cards (Bold case)                        S5 Cards
   C5 QR and wallets                           (part of S3, S4)
   C6 Products                                 S6 Products
   C7 Regulation and licences                  S7 Regulation and licences
   C8 Building for Colombia                    S8 Building for Switzerland
              └─────────────────────┬─────────────────────┘
                                    ▼
             DOMAIN 4 · COMPARISON   K1 Infrastructures ── K2 Institutions ── K3 Design studios ★

  alongside:  ENGINEERING TRACK  B1 ─▶ B14 (from ledger to capstone)
              REFERENCE SHELF    R1 ─▶ R14 (to look up, not to read)
```

### 2.1 The parallel pairs, and where they stop being parallel

| Global idea | Colombia | Switzerland | The trap |
|---|---|---|---|
| Instant payments (G6.7) | C3 Bre-B | S2.3 SIC Instant Payments | Bre-B is a consumer scheme with keys over several competing systems. SIC Instant Payments is a settlement service between banks; no directory of keys was found (S2.3) |
| QR payments (G6.10) | C3.8, C5 | S3 QR-bill, S4 TWINT | A Bre-B code starts an instant payment. A QR-bill code is an invoice that starts an ordinary transfer |
| Large-value settlement (G5.4) | C2.2 CUD | S2.2 SIC | SIC also carries ordinary retail transfers |
| Payment from a web shop out of the account (G6.14) | C2.5 PSE | S4.4 TWINT, S2.8 eBill | Three different legal and technical designs |
| Acquiring (G8.5) | C4 Redeban, Credibanco, Bold | S5 Worldline and others | In Colombia the rules separate operating a system from acquiring |
| Licences (G18.10) | C7.10 | S7.12 | Neither country copies the European categories |

---

## 3. What is taught once, and what each country teaches itself

| Taught once, in Domain 1 | Taught in the country | Reason |
|---|---|---|
| Money creation, monetary policy as a mechanism | How each central bank does it, with its instruments and numbers | Same theory, different practice |
| Double entry, ledgers, balances, reconciliation | Local taxes, rounding, calendars | Accounting is universal; details break software |
| Clearing, settlement, finality, liquidity | Which system settles where, at what time, for whom | The core of C2 and S2 |
| Card model, EMV, 3-D Secure, tokens, PCI, chargebacks | Who plays each role, prices, local consumer rights, terminals | Schemes and EMV are global, markets aren't |
| QR as a technology | Bre-B QR, QR-bill, TWINT | Different purposes |
| KYC, anti-money laundering, sanctions as systems | SARLAFT and SAGRILAFT; AMLA, the due-diligence agreement and self-regulation | The duties differ in who, when and to whom |
| Types of licences | The decision matrix of each country | **Needs fully independent treatment** |
| Open-banking technology | Mandatory system in Colombia, market solution in Switzerland | **Independent: opposite policies** |
| Banking products as contracts | Usury limit, GMF, payroll loans; pillars, mortgages, private banking | **Independent: products are local** |
| Company analysis method | Bold, Wompi, Nequi; Worldline, TWINT, neobanks | Method once, facts locally |

A country lesson opens with two or three sentences that recall the global idea, points to it, and then spends its length on the difference.

---

## 4. Prerequisites

The syllabus tables name the prerequisites lesson by lesson. A module as prerequisite means its foundational lessons, and no foundational lesson depends on an advanced one. This is the full path to some goals:

| Goal | Lessons on the way |
|---|---|
| B1, the ledger | 9 |
| B8, a QR payment system | 29, plus B1 and B3 |
| G22.12, the reference architecture of a financial system | 29 |
| S7.12, licence decisions in Switzerland | 45 |
| S4.8, QR-bill, TWINT, cards and instant transfers compared | 67 |
| C3.5, a Bre-B payment step by step | 67 |
| C4.11, Bold from public documents | 67 |
| B11, a Bre-B participant | 72, plus B1, B3 and B8 |
| K3.1, the first design studio | 109 |

For any other goal: `python3 maintenance/check_finance.py C5.4` prints the number.

From the rest of the program you need `week1_databases/01_acid_and_isolation.md` before G14, `week4_architecture/02_pubsub_messaging.md` and `foundations/06_distributed_systems.md` before G15, `tooling/08_fastapi_api_design.md` before G12, and `week7_security_design/03_secrets_crypto_cloud.md` before G10.

---

## 5. Progression from beginner to architect

| Stage | You are able to | Modules | Projects | Exam |
|---|---|---|---|---|
| **1. Literate** | Explain money, banks and books without notes | G1 to G4, G14.1 | B1 | `exams/EXAM_finance_stage1.md` |
| **2. Payment thinker** | Take any payment system apart with the same nine questions | G5 to G7, G19.1, and G14.2, G14.3, G14.8, G14.11 | B2, B3 | `exams/EXAM_finance_stage2.md` |
| **3. Card specialist** | Follow a card payment through success and failure on both sides | G8 to G11 | B4, B8 | `exams/EXAM_finance_stage3.md` |
| **4. Platform builder** | Build a gateway that survives crashes and doubles nothing | the rest of G14, then G15, G17, G12, and G22.1 to G22.5 | B5, B6, B7 | `exams/EXAM_finance_stage4.md` |
| **5. Institution thinker** | Reason about cores, liquidity, controls and margins | G16, G18, G20, G13, G21, the rest of G22 | B9, B10, B13 | `exams/EXAM_finance_stage5.md` |
| **6. Country practitioner** | Say how it works, who decides and what it takes to enter, in both countries | C1 to C8, S1 to S8 | B11, B12 | `exams/EXAM_finance_colombia.md`, `exams/EXAM_finance_switzerland.md` |
| **7. Architect** | Put product, law, money and system into one coherent design | K1 to K3 | B14 | The studios K3.1 to K3.7 and the dossier of B14 |

You don't have to finish a stage to open the next. Three shortcuts respect the prerequisites:

- **Foundations first:** all 173 foundational lessons, then the advanced ones where you need them.
- **Colombia early:** after stage 2, add the foundational lessons of G8 plus G15.1 and G15.2. Then all foundational lessons of C1 to C3 are open, Bre-B included.
- **Switzerland early:** after stage 2, all foundational lessons of S1 to S3 are open, except S1.8 on neobanks, which also needs G8 and the first lessons of G20.

⚠️ **How long it takes.** The whole curriculum has about 1.5 million words with code and tables. Reading alone is roughly 130 hours, and exercises, exams and projects take several times that. It is a companion for one or two years, not a plan for the weeks before an interview.

**Before your move, the Bern Sprint has priority.** For interviews, these twelve lessons give most of the benefit: G5.4, G5.5, G5.8, G6.7, G7.1, G14.3, S2.3, S3.8, S4.8, S5.1, S7.5 and S7.6. With four more you can hold a senior design conversation about money: G5.10, G14.11, G22.3 and G22.4. Terms from other lessons are explained at first use, so you can read them out of order.

---

## 6. How to study a lesson

1. Read the opening situation and stop. Say how you would solve it.
2. Read to the end. Redraw both flows from memory: messages, then money with postings.
3. Answer the self-check aloud before you open the answers. The questions are also flashcards.
4. Do the quiz. Mark the lesson as read only when you can say "In one minute" without looking.
5. After each stage, sit the exam closed-book. Under 80 points, read the lessons named under "Read again".

---

## 7. How far you can trust it

- Every lesson ends with its sources and the date they were checked (22 or 23 December 2026). A second reader went through every lesson, project, reference document and exam and corrected what was wrong.
- **Many official pages could not be opened while this was written.** In about half of the files, some facts therefore rest on search summaries. The Sources section marks them. Before you use such a fact in a decision, open the source.
- Python examples were run, and the output shown is real. **The PostgreSQL statements were not executed on a server**, only read, and in part tested in SQLite. The projects make you run them.
- Rules move. Bre-B, Swiss licences, open finance and European payment law need a new check every six months. The dates to watch are in `finance/05_SOURCES_AND_OPEN_QUESTIONS.md` §3.3.
- It explains law for engineers and isn't legal advice.

`domain/01_card_payments.md` and `domain/02_swiss_payments_and_regulation.md` stay as the short versions for interviews.

---

## 8. Where to find each topic

| Topic | Modules |
|---|---|
| Money and the financial system | G1, G2, G3 |
| Payment systems | G5, G6, G7, G12.8 and G12.14 |
| Card payments | G8, G9, G10, G11 |
| Networks, organisations, standards | G19, with G9.2, G17.1, G10.7 |
| Online payments, company cases | G12, G13 |
| Financial engineering | G2, G14, G15, G16 |
| Data and interoperability | G17 |
| Regulation, risk, compliance | G4, G18 |
| Business models | G20 |
| Colombia | C1; C2 and C3; C4; C5; C6; C7 |
| Switzerland | S1; S2; S5; S3 and S4; S7; S6 |
| Financial systems engineering: ledgers, state machines, idempotency, reconciliation, audit, recovery, risk engines | G14, G15, G22 |
| Global, Colombia and Switzerland compared | K1, K2, K3 |
| Building projects | B1 to B14 |
