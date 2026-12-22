# Finance and Payments — Curriculum Architecture

> The plan for a complete path from "what is money?" to designing, building and operating financial products, first in general, then in Colombia and in Switzerland. **This is the structure only. No lesson is written yet.** Approve or change it before the writing starts.

| Domain | Modules | Lessons | Foundational | Advanced | Optional |
|---|---|---|---|---|---|
| 1. Global finance and payments (`finance/01_GLOBAL_SYLLABUS.md`) | 21 | 191 | 86 | 100 | 5 |
| 2. Payments and Colombian finance (`finance/02_COLOMBIA_SYLLABUS.md`) | 8 | 80 | 42 | 36 | 2 |
| 3. Payments and Swiss finance (`finance/03_SWITZERLAND_SYLLABUS.md`) | 8 | 69 | 39 | 27 | 3 |
| **Total** | **37** | **340** | **167** | **163** | **10** |

Fourteen building projects run through all three (`finance/04_ENGINEERING_TRACK.md`). The evidence, and what is still unconfirmed, is in `finance/05_SOURCES_AND_OPEN_QUESTIONS.md`.

---

## 1. Audit of what exists

You are right that the scope is too narrow. Today there are two finance chapters, `domain/01_card_payments.md` and `domain/02_swiss_payments_and_regulation.md`, one practice unit, and the pypay lab. They are good at one thing: **what a backend engineer needs to handle a card payment correctly.** Around that there is nearly nothing.

### 1.1 Coverage of what you asked for

| Your topic | State | What is there |
|---|---|---|
| Money and the financial system | ❌ Missing | Central banks appear in passing |
| All payment systems | ❌ Mostly missing | Swiss transfers and instant payments. No cheques, clearing houses, direct debit, remittances; no correspondent banking at all |
| Cards end to end | ✅ Strong on the acquiring side | Life cycle, ISO 8583, EMV, 3-D Secure, fees, disputes, PCI. **Nothing on issuing**; payment facilitators, network tokens and the smaller schemes get one mention each |
| Networks, organisations, standards | ❌ Missing as a topic | Names without explanation of who they are |
| Online payment infrastructure | ⚠️ Partial | Idempotency, webhooks and unknown outcomes are excellent. No onboarding, subscriptions, orchestration or risk engine |
| Financial engineering | ⚠️ Partial | Ledger and reconciliation, as part of cards. No core banking, treasury, wallets or lending |
| Data and interoperability | ⚠️ Partial | ISO 20022 in the Swiss chapter, queues in week 4 |
| Regulation and risk | ⚠️ Swiss only | FINMA, data protection, anti-money laundering basics. No global frame, licences, safeguarding or capital |
| Fintech business models | ❌ Missing | Fee split of one card payment |
| Colombia, all six areas | ❌ Missing | Bre-B, PSE, ACH Colombia, SARLAFT and the central bank are not mentioned once; Wompi appears only as a name in code examples |
| Switzerland, all six areas | ⚠️ Partial | Rails, QR-bill and regulation as an introduction. TWINT is one subsection; the card market is one line; banking products are missing |

### 1.2 What is in the wrong place

1. **General ideas are taught inside special cases.** Double entry is explained in the middle of the card chapter, ISO 20022 and instant payments only as Swiss topics, outsourcing and resilience only as FINMA topics. A Colombian lesson could not refer to them without sending you to Switzerland.
2. **Accounting comes too late.** It is the first thing you need, not section 8 of a chapter on cards.
3. **`domain/03_cv_stack_refresh.md` is not about finance.** It covers RabbitMQ, Celery, Spark and Redis, and should leave the domain track.
4. **There is no exam for the domain.** The weeks, the foundations and the tooling track have one.

### 1.3 What is out of date or incomplete

- The Swiss chapter doesn't mention the revised Anti-Money Laundering Act and the transparency register, in force since 1 October 2026.
- It describes the move of the large-value service to SIC5 as scheduled. The outcome still has to be confirmed.

### 1.4 What is kept

Nothing good is thrown away. When a lesson replaces a section, the text moves there and the old place gets a pointer.

| Existing text | Becomes the base of |
|---|---|
| `domain/01_card_payments.md` §1–§4 | G8.2, G8.4, G9.1 to G9.7 |
| `domain/01_card_payments.md` §5–§7 | G10.2, G10.5 to G10.7 |
| `domain/01_card_payments.md` §8–§9 | G8.7, G2.2, G14.1, G9.8, G9.10 |
| `domain/01_card_payments.md` §10, §10b | G15.2 to G15.4 |
| `domain/02_swiss_payments_and_regulation.md` §1–§4 | S2, S3, S4.2, and the general part of G17.1 and G6.7 |
| `domain/02_swiss_payments_and_regulation.md` §5–§6 | S7, and the general part of G18.7 and G18.8 |
| `lab/`, `practice/U10_payments_domain.md` | Projects B1, B5, B7 |

The old chapters stay online until their replacement is complete, because the Bern Sprint and the ready bar point to them.

---

## 2. The architecture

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
                                    │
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
                    ENGINEERING TRACK  B1 ─▶ B14 (from ledger to capstone)
```

### 2.1 Where I changed your outline, and why

- **Accounting moved to the start (G2).** You listed it under financial engineering. Without it, "the bank owes you" and "settlement" stay words.
- **A new module, G5, carries the general theory of payments.** Every rail is then described with the same vocabulary and the same nine questions. This is what makes Bre-B, PSE, SIC and TWINT comparable without pretending that they are the same.
- **Issuing is a module of its own (G11).** You listed it as one word; it is half of the card business.
- **Regulation is split.** A primer comes early (G4), the engineering depth late (G18), when there is a system to apply it to.
- **Bre-B gets a full module in Colombia, and the QR-bill and TWINT get one each in Switzerland.** The two countries are deliberately not symmetrical.
- **Digital assets are a small side module (G21).**

### 2.2 The parallel pairs, and where they stop being parallel

| Global idea | Colombia | Switzerland | The trap |
|---|---|---|---|
| Instant payments (G6.7) | C3 Bre-B | S2.3 SIC Instant Payments | Bre-B is a consumer scheme with keys over several competing systems. SIC Instant Payments is a settlement service between banks; whether it offers anything like keys is an open question |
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

**Rule for authors:** a country lesson opens with two or three sentences that recall the global idea, links to it, and then spends its length on the difference.

---

## 4. Prerequisites

The exact prerequisites are in the syllabus tables, lesson by lesson. A script, `maintenance/check_finance.py`, verifies them: every id exists, there are no circles, and **no foundational lesson depends on an advanced one**. It also answers "what do I need for this?":

| Goal | Lessons on the way |
|---|---|
| B1, the ledger | 8 |
| B8, a QR payment system | 26 |
| S7.12, licence decisions in Switzerland | 42 |
| S4.8, QR-bill, TWINT, cards and instant transfers compared | 64 |
| C3.5, a Bre-B payment step by step | 62 |
| C4.11, Bold from public documents | 64 |
| B11, a Bre-B participant | 67, plus projects B1, B3 and B8 |

From the rest of the program you need `week1_databases/01_acid_and_isolation.md` before G14, `week4_architecture/02_pubsub_messaging.md` and `foundations/06_distributed_systems.md` before G15, `tooling/08_fastapi_api_design.md` before G12, and `week7_security_design/03_secrets_crypto_cloud.md` before G10.

---

## 5. Progression from beginner to architect

| Stage | You are able to | Modules | Projects | Proof that you passed |
|---|---|---|---|---|
| **1. Literate** | Explain money, banks and books without notes | G1 to G4, G14.1 | B1 | Post twenty mixed events correctly; read a bank report |
| **2. Payment thinker** | Take any payment system apart with the same nine questions | G5 to G7, G19.1, and G14.2, G14.3, G14.8 | B2, B3 | Analyse a rail you have never seen, in one page |
| **3. Card specialist** | Follow a card payment through success and failure on both sides | G8 to G11 | B4, B8 | Explain a reconciliation difference and a late reversal at the whiteboard |
| **4. Platform builder** | Build a gateway that survives crashes and doubles nothing | the rest of G14, then G15, G17, G12 | B5, B6, B7 | The invariants of the projects hold under fault injection |
| **5. Institution thinker** | Reason about cores, liquidity, controls and margins | G16, G18, G20, G13 | B9, B10, B13 | Defend a control matrix and a unit-economics sheet |
| **6. Country practitioner** | Say how it works, who decides and what it takes to enter, in both countries | C1 to C8, S1 to S8 | B11, B12 | Two licence decisions with reasons, two traced payments |
| **7. Architect** | Put product, law, money and system into one coherent design | all | B14 | A reviewed dossier with a working core |

You don't have to finish a stage to open the next. Three shortcuts respect the prerequisites:

- **Foundations first:** all 167 foundational lessons, then the advanced ones where you need them.
- **Colombia early:** after stage 2, add the foundational lessons of G8 plus G15.1 and G15.2. Then all foundational lessons of C1 to C3 are open, Bre-B included.
- **Switzerland early:** after stage 2, all foundational lessons of S1 to S3 are open, except S1.8 on neobanks, which also needs G8 and the first lessons of G20.

⚠️ **Before your move, the Bern Sprint has priority.** This curriculum is larger than the time until February. For interviews, twelve lessons give most of the benefit: G5.4, G5.5, G5.8, G6.7, G7.1, G14.3, S2.3, S3.8, S4.8, S5.1, S7.5 and S7.6. They can be written first, each with a short recap so that it works without the rest.

---

## 6. What a lesson looks like

One idea per lesson, 2,000 to 3,500 words, in the self-contained style of the foundations chapters. Your fifteen questions become a fixed skeleton:

| Part | Your points | Contents |
|---|---|---|
| Opening | 1, 2, 3 | A concrete situation, the problem before the solution, the definition |
| Picture | 4, 6 | Who takes part, and the components |
| Mechanism | 5, 7, 8 | Step by step, with **two separate diagrams**: messages, and money with ledger entries |
| Reality | 9, 10, 13 | Who earns, who supervises, who does it in practice |
| Trouble | 11 | What fails, how it shows, what each party does |
| Engineering | 12 | Data model, interface, states, tests |
| Judgement | 14, 15 | Alternatives, trade-offs, links to other lessons |
| Close | | One-minute summary, self-check with answers, sources with date |

Not every part fits every topic: "interest" has no message flow. A lesson leaves a part out and says so; it doesn't fill it with air. Each module adds drills and a quiz, and each stage an exam.

---

## 7. How to produce it

340 lessons at this length are about as much text as the whole present program. So the order matters:

| Step | Content | Why now |
|---|---|---|
| 0 | Prepare the site (below) | Otherwise it gets too slow |
| 1 | The twelve interview lessons, and one complete pilot module, G5 | Useful before February; you judge the format on something real |
| 2 | Stage 1 and 2 with B1 to B3, stage 1 exam | Everything stands on it |
| 3 | C1 to C3 and S1 to S4 | You live in one system and move to the other |
| 4 | Stage 3 and 4 with B4 to B8 | Reuses the most existing text |
| 5 | C4 to C5 and S5 | Need the card modules |
| 6 | Stage 5, then C6 to C8 and S6 to S8, capstone | Depth |

Each step is one pull request, written and then reviewed by a second reader who checks facts against the sources.

**Site work first.** The hub loads all documents at once, today about 5.5 MB compressed. Doubling that would hurt, above all on a phone. Before step 2 it should load a document when you open it, and the sidebar should group lessons by module. Lessons will live in one file each, for example `finance/global/g05/`.

---

## 8. Where each part of your request went

| Your request | Modules |
|---|---|
| 1.1 Money and the financial system | G1, G2, G3 |
| 1.2 Payment systems | G5, G6, G7, G12.8 and G12.14 |
| 1.3 Card payments | G8, G9, G10, G11 |
| 1.4 Networks, organisations, standards | G19, with G9.2, G17.1, G10.7 |
| 1.5 Online payments, company cases | G12, G13 |
| 1.6 Financial engineering | G2, G14, G15, G16 |
| 1.7 Data and interoperability | G17 |
| 1.8 Regulation, risk, compliance | G4, G18 |
| 1.9 Business models | G20 |
| 2.1 to 2.6 Colombia | C1; C2 and C3; C4; C5; C6; C7 |
| 3.1 to 3.6 Switzerland | S1; S2; S5; S3 and S4; S7; S6 |
| Engineering track, ten projects | B1 to B10, plus B11 to B14 |

---

## 9. Decisions I need from you

1. **Size.** Is 340 lessons what you want? The alternative is to write only the 167 foundational lessons and the advanced ones that projects need.
2. **Pilot.** Do you agree to start with the twelve interview lessons and module G5, and to judge the format there?
3. **Bold.** The case study uses public documents only. Do you want it in a public repository at all, while you work there?
4. **Old chapters.** Is it fine to move `domain/03_cv_stack_refresh.md` to the tooling track?
