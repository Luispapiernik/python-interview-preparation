# Domain 1 Syllabus — Global Finance and Payments

> The country-agnostic domain. Every concept is taught here once. Colombia (`finance/02_COLOMBIA_SYLLABUS.md`) and Switzerland (`finance/03_SWITZERLAND_SYLLABUS.md`) refer back to these lessons and explain only what is different.

**How to read the tables.** *Level*: **F** foundational (everybody), **A** advanced (needed to build or operate), **X** optional deep dive. *Needs*: lessons or modules from *other* modules that come first. A whole module as prerequisite means its **F** lessons. Inside a module, a lesson builds on the F lessons before it. So you can finish all F lessons of the three domains without a single A lesson, and go deep later. Lesson ids are stable: later files, exercises and exams will cite them.

---

## Part I — Money, accounts and risk

The part most engineers skip, and the reason they later design wrong ledgers. No payments yet.

### G1 · Money and the two-tier system

**Needs:** nothing. **After it you can:** say who owes whom for any form of money, and explain with T-accounts how a loan creates a deposit.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G1.1 | What money is: a ledger people trust. Functions, trust, and why barter is the wrong starting story | F | |
| G1.2 | From commodity money to electronic deposits: what each step solved and what it broke | F | |
| G1.3 | The forms of money today: cash, central-bank reserves, bank deposits, e-money, stablecoins, central-bank digital currency. Who owes you in each case | F | |
| G1.4 | Fiat money and the central bank: its balance sheet, line by line | F | |
| G1.5 | How a commercial bank creates money when it lends, and what limits it | F | G2.2 |
| G1.6 | Reserves, liquidity and capital: three words that are constantly confused | F | G2.1 |
| G1.7 | Monetary policy: policy rate, open-market operations, how a rate reaches prices; inflation | F | |
| G1.8 | Money, payment instrument, payment system, settlement asset: four different things | F | |

**Exercise:** play three banks and a central bank on paper for ten operations; every balance sheet must balance after each one.

### G2 · Accounting for engineers

**Needs:** G1.1. Study it in parallel with the rest of G1. **After it you can:** post any payment as balanced entries and read a balance sheet.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G2.1 | Assets, liabilities, equity: every balance is a promise between two parties | F | |
| G2.2 | Double entry from zero: debit and credit without memorising rules | F | |
| G2.3 | Journal, ledger, chart of accounts, trial balance | F | |
| G2.4 | The three financial statements and how they connect | F | |
| G2.5 | One deposit, two books: why your asset is the bank's liability, and what "customer money" means | F | |
| G2.6 | Fees, accruals, gross and net revenue: why two payment companies report the same sale differently | A | |
| G2.7 | Rounding, minor units and foreign currency in the books | F | |
| G2.8 | A payment is a change of debts: representing obligations between people, banks and companies | F | |

**Exercise:** a month of a small shop with cash, card sales, a refund and a loan, from journal to statements.

### G3 · Banks, institutions and markets

**Needs:** G1, G2. **After it you can:** read a bank's annual report and explain where its profit and its danger come from.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G3.1 | How a bank makes money: interest margin, fees, cost of risk. A real income statement read line by line | F | |
| G3.2 | Interest: simple, compound, effective rates, day-count conventions, the yield curve | F | |
| G3.3 | Credit: how a loan works from application to repayment or default; provisions | F | |
| G3.4 | Deposits, funding, bank runs, deposit insurance, lender of last resort | F | |
| G3.5 | The zoo of institutions: commercial, investment, private, cooperative and digital banks; e-money and payment institutions; brokers, funds, insurers | F | |
| G3.6 | The interbank market, repos and money markets: how banks fund tomorrow morning | A | |
| G3.7 | Financial markets in one map: bonds, shares, derivatives, and the infrastructure behind them (exchange, depository, clearing house) | F | |
| G3.8 | Foreign exchange: quotes, spreads, spot and forward, hedging | F | |
| G3.9 | What failed in 2008 and 2023, seen through the balance sheet | X | |

**Exercise:** compare two published bank reports with a ten-line template.

### G4 · Risk, rules and licences: the primer

**Needs:** G1, G3.5. **After it you can:** separate a law from a scheme rule from good practice, and name the risk behind each control. G18 goes deep; this is the vocabulary every later module uses.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G4.1 | Law, regulation, industry standard, scheme rule, contract, best practice: who can punish you for what | F | |
| G4.2 | Who regulates: central bank, prudential and conduct supervisors, financial intelligence units; what BIS, FSB and FATF can and can't do | F | |
| G4.3 | The risk map: credit, liquidity, market, operational, settlement, counterparty, fraud, compliance | F | |
| G4.4 | Why licences exist, and which activity triggers which kind | F | |
| G4.5 | Knowing the customer: the minimum everybody in payments must understand | F | |

---

## Part II — Moving money between accounts

### G5 · Anatomy of a payment

**Needs:** Part I. **The hinge of the curriculum:** every rail in every country is explained with the vocabulary and the comparison grid of this module.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G5.1 | The life of a payment: initiation, authentication, authorisation, clearing, settlement, reconciliation | F | |
| G5.2 | Actors and models: two-, three- and four-corner | F | |
| G5.3 | Push and pull; finality, irrevocability, recourse | F | |
| G5.4 | Gross and net settlement, with arithmetic: real-time gross settlement, deferred net settlement | F | |
| G5.5 | What you settle in: central-bank money, commercial-bank money, and settlement risk | F | |
| G5.6 | Two flows that are not the same: messages and money | F | |
| G5.7 | Names for accounts: IBAN, BIC, national numbers, aliases and directories | F | |
| G5.8 | Rail, scheme, operator, interface, product: how to classify anything called "a payment system" | F | |
| G5.9 | The comparison grid: reach, speed, finality, cost, limits, recourse, data, availability | F | |
| G5.10 | Four events that look like one: instruction, authorisation, clearing message, settlement | F | |
| G5.11 | What the customer sees and what has really happened: displayed balance, booked balance, settled position | F | |

**Exercise:** classify fifteen well-known names with G5.8 and defend three difficult ones.

### G6 · Account-to-account payments, cash and wallets

**Needs:** G5.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G6.1 | Cash: issue, logistics, cost, and why it is hard to replace | F | |
| G6.2 | Cheques: a pull payment on paper, clearing and return | F | |
| G6.3 | Credit transfers and wires; large-value systems | F | |
| G6.4 | Batch clearing houses: files, windows, cut-offs, returns. ACH, Bacs, SEPA | F | |
| G6.5 | Direct debit: mandates, refunds, rejects and returns | F | |
| G6.6 | Standing orders, bulk payments, payroll | F | |
| G6.7 | Instant payments: the five building blocks (directory, messages, clearing, settlement, liquidity), 24 hours a day | F | |
| G6.8 | Four designs compared: Pix, UPI, FedNow and RTP, SEPA Instant with TIPS | A | |
| G6.9 | Layers on top: request to pay, payment initiation, confirmation of payee | F | |
| G6.10 | QR payments: merchant- and customer-presented, static and dynamic, the EMVCo format, closed and interoperable | F | |
| G6.11 | Wallets: pass-through, staged and stored-value; who holds the money in each | F | G2.5 |
| G6.12 | Mobile money and agent networks | X | |
| G6.13 | Fraud in push payments: tricking the payer, recall, who carries the loss | A | |
| G6.14 | Open-banking payments: consent, redirect, what the bank still controls | F | |

**Exercise:** the same CHF 100 over five rails, with a timeline of who holds the money at each minute. Project B3.

### G7 · Cross-border payments and FX

**Needs:** G5, G6.3, G3.8.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G7.1 | Correspondent banking: nostro, vostro, and a payment through four banks | F | |
| G7.2 | SWIFT: a cooperative, a network and a set of standards. It moves messages, not money | F | |
| G7.3 | Serial and cover payments, charges (OUR, SHA, BEN), tracking with a unique reference | A | |
| G7.4 | Currency conversion and FX settlement risk: Herstatt, payment-versus-payment, CLS | A | |
| G7.5 | Remittances: operators, agents, prefunding, corridors and their price | F | |
| G7.6 | Local collection and netting: how multi-currency accounts avoid the correspondent chain | A | |
| G7.7 | Compliance friction: payment transparency (FATF Recommendation 16, revised June 2025), screening, de-risking | A | |
| G7.8 | Linking instant systems across borders | X | |
| G7.9 | Aggregating payment methods and payouts across countries | A | |

**Exercise:** trace USD 1,000 from Bogotá to Bern over three routes; compute what arrives.

### G19 · Atlas of networks, organisations and standards

**Needs:** G5. Lessons on schemes and security come later, as the table says. The module has a high number because you return to it, but read G19.1 now. After that, each entry stands alone. Each entry has the same card: what it is, why it exists, who owns and funds it, members, what it publishes, how it touches a payment, what it does *not* do.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G19.1 | How to tell an organisation, a network, a protocol, a standard and a regulator apart | F | |
| G19.2 | Card schemes: Visa, Mastercard, American Express, Discover, UnionPay | F | G8.3 |
| G19.3 | Account-payment schemes and operators: SWIFT, SEPA and the European Payments Council, Nacha | F | G6.4, G7.2 |
| G19.4 | The ISO financial standards: 8583, 20022, currency and account codes; how a standard is made and versioned | A | |
| G19.5 | Security bodies: EMVCo, PCI SSC, FIDO Alliance | F | G10 |
| G19.6 | Global standard setters: BIS, CPMI, Basel Committee, FSB, IOSCO, FATF | F | G4.2 |
| G19.7 | Central banks as operators, overseers and catalysts of payment systems | F | |

---

## Part III — Cards

### G8 · The card model and its economics

**Needs:** G5.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G8.1 | Why cards exist: from store credit to a global network. Credit, debit, prepaid, charge, virtual, commercial | F | |
| G8.2 | The four-party and three-party models: who promises what to whom | F | |
| G8.3 | What a scheme really does: rules, routing, settlement, brand, dispute court | F | |
| G8.4 | What is on a card: PAN, BIN/IIN, check digit, expiry, CVV family, service code | F | |
| G8.5 | Acquirer, processor, gateway, PSP, payment facilitator, reseller, merchant of record: who has a contract with whom | F | |
| G8.6 | The merchant account: category code, underwriting, reserves | A | G4.5 |
| G8.7 | Where the fee goes: interchange, scheme fees, acquirer margin; blended and interchange-plus pricing; caps by law | F | |

### G9 · The card transaction, including everything that goes wrong

**Needs:** G8. Absorbs most of `domain/01_card_payments.md`.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G9.1 | Authorisation in 400 milliseconds: every hop, stand-in processing, the issuer's decision | F | |
| G9.2 | ISO 8583: message types, bitmap, fields, decoded by hand and in code | A | |
| G9.3 | Single and dual message; pre-authorisation, incremental, partial approval, completion | A | |
| G9.4 | Clearing: presentment files and what can differ from the authorisation | A | |
| G9.5 | Settlement and merchant funding: net positions, delays, reserves, payout | F | G5.4 |
| G9.6 | Void, reversal, refund, advice: four ways back, four effects on the books | F | G2.3 |
| G9.7 | Timeouts, duplicates, late answers: the unknown outcome | A | |
| G9.8 | Disputes and chargebacks: stages, deadlines, evidence, liability, monitoring programmes | A | |
| G9.9 | Stored credentials: customer- and merchant-initiated, recurring payments, account updater | A | |
| G9.10 | Three-way reconciliation of card sales | A | G2.3 |
| G9.11 | Cross-border card payments and currency choice at the terminal | A | G3.8 |

**Exercise:** existing drill D10.1 and project P10.1. Project B4.

### G10 · Card security

**Needs:** G8, G9.1. Cryptography basics come from `week7_security_design/03_secrets_crypto_cloud.md`.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G10.1 | From stripe to chip: a threat model of card fraud | F | |
| G10.2 | EMV contact, step by step: application selection, risk management, cryptogram | A | |
| G10.3 | Contactless and NFC: kernels, limits, relay, tap on phone | A | |
| G10.4 | PINs, hardware security modules and key management | A | |
| G10.5 | Card-not-present fraud; 3-D Secure and strong authentication; liability shift | F | |
| G10.6 | Three kinds of token: PSP, network and device. What a phone wallet stores | A | G6.11 |
| G10.7 | PCI DSS and its family: scope, reduction, evidence | F | |
| G10.8 | The terminal: hardware, certification, parameters, remote management | A | |

### G11 · Issuing

**Needs:** G8, G9. Not covered anywhere in the current material.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G11.1 | What an issuer is responsible for; sponsor bank, programme manager, issuer processor | F | |
| G11.2 | The authorisation decision: balance, controls, fraud score, stand-in, in a time budget | A | G14.3 |
| G11.3 | Life of a card: personalisation, activation, tokens, replacement | A | |
| G11.4 | A credit card is a loan: statement, grace period, revolving balance, minimum payment | F | G3.2 |
| G11.5 | Prepaid, virtual and commercial cards; funding each payment at the last moment | A | |
| G11.6 | The issuer's profit and loss; rewards | X | G3.1 |

---

## Part IV — Online payments and the companies behind them

### G12 · Online payment infrastructure

**Needs:** G9, G10.5. Web skills from `tooling/02_http.md` and `tooling/08_fastapi_api_design.md`.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G12.1 | Checkout designs: redirect, hosted, embedded, payment link; what each means for PCI scope | F | |
| G12.2 | Designing a payment API: intents, states, idempotency keys, errors | A | |
| G12.3 | Webhooks as a product: signing, retries, ordering, replay | A | |
| G12.4 | Merchant onboarding: application, business checks, underwriting, activation | A | G8.6 |
| G12.5 | Adding other payment methods: when the result comes minutes or days later | A | G6 |
| G12.6 | Subscriptions: billing engine, proration, failed-payment recovery | A | G9.9 |
| G12.7 | Raising the approval rate: decline codes, retries, data quality, tokens | A | |
| G12.8 | Orchestration and smart routing: several acquirers, failover, portable vault | A | |
| G12.9 | Marketplaces: split payments, sub-accounts, payouts | A | G14.8 |
| G12.10 | Processing across borders: local acquiring, settlement currency | A | G7 |
| G12.11 | Risk engines: rules, features, models, review queues, the cost of a false positive | A | |
| G12.12 | Authentication of the payer: passkeys, FIDO, exemptions | A | |
| G12.13 | Operating it: service levels, incident on a payment day, communicating with merchants | A | |
| G12.14 | Embedded payments: payments inside software that isn't a payment product | A | |

**Projects B5, B10.**

### G13 · Company case studies

**Needs:** G12, G20.1. Every case uses only public sources (filings, licences, documentation, engineering blogs) and marks each statement *documented*, *inferred* or *not public*.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G13.1 | How to investigate a payment company: registers, filings, terms of service, API documentation | F | |
| G13.2 | Stripe | A | |
| G13.3 | PayPal and Braintree | A | G6.11 |
| G13.4 | Adyen | A | |
| G13.5 | Checkout.com | A | |
| G13.6 | Worldpay, part of Global Payments since January 2026 | A | |
| G13.7 | Block: Square and Cash App | A | |
| G13.8 | Payoneer | A | G7.6 |
| G13.9 | Wise | A | G7.6 |
| G13.10 | Rapyd and dLocal | A | G7.9 |
| G13.11 | The same payment through five companies: who holds the licence, the risk and the money | A | |

---

## Part V — Financial engineering

G14 and G15 can start right after Part II. Don't wait for cards.

### G14 · Ledgers, balances and wallets

**Needs:** G2. Database skills from `week1_databases/01_acid_and_isolation.md`.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G14.1 | From bookkeeping to a schema: immutable entries, balanced transactions, constraints | F | |
| G14.2 | A chart of accounts for a payment company | F | G5 |
| G14.3 | Actual, available and pending balance; holds and reservations | F | G5 |
| G14.4 | Concurrency on a busy account: locks, guarded updates, sharded balances | A | |
| G14.5 | You never delete: reversals, compensation, corrections across a closed period | A | |
| G14.6 | Several currencies in one ledger; FX positions | A | G3.8 |
| G14.7 | Payment ledger, settlement ledger, general ledger: how detail becomes accounting | A | |
| G14.8 | Wallet infrastructure: pooled accounts, float, customer funds | A | G6.11 |
| G14.9 | Audit trail and balance at a point in time | A | |
| G14.10 | Fees, taxes and splits in the postings | A | |
| G14.11 | One transfer of 100, six questions: sender, recipient, failure halfway, reversal, another bank, settlement still open | F | G5 |
| G14.12 | Accounting invariants: what must always be true, and where to enforce it | F | |
| G14.13 | Clearing, suspense and settlement accounts: how a ledger shows money that is promised, in transit or final | A | G5.4 |

**Projects B1, B2.** The existing lab `lab/00_THE_LAB.md` becomes the practical companion of G14 and G15.

### G15 · Transaction processing

**Needs:** G14, G5. Messaging and distributed systems from `week4_architecture/02_pubsub_messaging.md` and `foundations/06_distributed_systems.md`.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G15.1 | Four layers: accounting, transaction, payment, banking. Which layer owns which truth | F | |
| G15.2 | State machines for money and the unknown outcome | F | |
| G15.3 | Idempotency and duplicate prevention from client to rail | A | |
| G15.4 | Distributed transactions: sagas, outbox, compensation | A | |
| G15.5 | Batch and real time: windows, cut-offs, value dates, holiday calendars | F | |
| G15.6 | Designing a reconciliation engine: matching rules, tolerances, breaks, ageing | A | |
| G15.7 | Event-driven design and event sourcing: when the log is the product | A | |
| G15.8 | Systems that never close: failover, replay, degraded modes for money | A | |
| G15.9 | Testing money: invariants, property tests, simulators, shadow runs | A | |

**Project B7.** Existing proofs P1 to P10 in `lab/01_PROOFS.md` map here.

### G16 · Core banking and treasury

**Needs:** G14, G15, G3.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G16.1 | What a core banking system does: customers, accounts, products, postings | F | |
| G16.2 | The end of the day: accruals, interest, fees, statements | A | |
| G16.3 | Three generations: mainframe, packaged suite, cloud-native; what public documentation shows | A | |
| G16.4 | Between the core and the rails: the payment hub | A | |
| G16.5 | A lending engine: schedules, arrears, provisions | A | G3.3 |
| G16.6 | Treasury: liquidity during the day, prefunding, cash forecasting | A | G3.6 |
| G16.7 | Safeguarding in practice: segregated accounts and the daily check | A | G14.8 |
| G16.8 | Replacing a core without stopping the bank | A | |
| G16.9 | Business banking: cash management, collections, host-to-host | A | |

**Project B9.**

### G22 · Financial systems engineering

**Needs:** G14, G15. **The engineering heart of the curriculum:** what separates a CRUD application that handles money from a financial platform. It joins what G12, G14, G15, G17 and G18 teach separately. It has a late number because ids are stable; study it after G16.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G22.1 | More than CRUD: the twelve properties of a financial platform, and how to test an existing system for them | F | |
| G22.2 | Consistency for money: what must be strongly consistent, what may lag, and how to show the lag honestly | A | |
| G22.3 | Exactly-once processing and effectively-once business outcomes, proved with failure timelines | A | G15.3, G15.4 |
| G22.4 | Reconciliation as a first-class system: controls, ownership, service levels | A | G15.6 |
| G22.5 | Auditability: evidence, tamper detection, four eyes, access to production data | A | G14.9 |
| G22.6 | High availability for money: zones, regions, quorums, and what to refuse when a part is down | A | G15.8 |
| G22.7 | Disaster recovery: restoring a ledger when the rails went on without you | A | |
| G22.8 | Architecture of a fraud and risk engine: decision path, features, models, feedback | A | G12.11, G17.9 |
| G22.9 | Change without damage: migrating schemas, postings and products with a parallel run | A | G16.8 |
| G22.10 | Peak days: capacity, hot accounts, back-pressure and cost | A | G14.4 |
| G22.11 | A money incident: detect, stop, repair, explain, report | A | G12.13 |
| G22.12 | The reference architecture: one diagram that holds everything, and its weak points | A | |

**Projects B5 to B10** are the practice of this module.

### G17 · Financial data and interoperability

**Needs:** G5, G15.1.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G17.1 | ISO 20022: the model, message families, one payment from pain to camt | F | |
| G17.2 | Between ISO 8583 and ISO 20022: mapping, truncation, lost data | A | G9.2 |
| G17.3 | How institutions connect: files, SFTP, host-to-host, APIs, message networks | F | |
| G17.4 | Queues and streams in a payment hub | A | |
| G17.5 | ETL and ELT for scheme, bank and processor files; one common format | A | |
| G17.6 | Data reconciliation: completeness, accuracy, timeliness | A | |
| G17.7 | Financial and regulatory reporting pipelines | A | |
| G17.8 | Governance, lineage, retention, auditability | A | |
| G17.9 | Real-time fraud analytics: features, windows, serving | A | |
| G17.10 | Open-banking and open-finance APIs: consent, security profile, data model | A | |

---

## Part VI — Rules, business and new money

### G18 · Compliance engineering

**Needs:** G4, G5. Each lesson ends with the components, data and evidence the rule creates.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G18.1 | KYC and KYB systems: identity evidence, beneficial owners, risk rating, refresh | A | |
| G18.2 | Money laundering and terrorist financing: how it works, what the law asks | F | |
| G18.3 | Sanctions screening: lists, name matching, false positives | A | |
| G18.4 | Transaction monitoring and case management | A | G17.4 |
| G18.5 | Fraud, AML and credit risk: three teams, one transaction | A | |
| G18.6 | Consumer protection: disclosure, errors, liability, complaints | A | |
| G18.7 | Privacy against retention: deleting a person, keeping the booking | F | G2.3 |
| G18.8 | Operational resilience and outsourcing: critical functions, exit plans, evidence | A | |
| G18.9 | Safeguarding customer money: segregation, insurance, trust; what happens in insolvency | A | G16.7 |
| G18.10 | Licences compared: bank, e-money, payment institution, money transmitter, sponsored | F | |
| G18.11 | Capital and liquidity rules for banks: the Basel framework, computed on a small bank | A | G3 |
| G18.12 | From rule to architecture: a control matrix an auditor accepts | A | |
| G18.13 | European payment law: PSD2, open banking, and the reform (PSD3 and PSR) | A | |

### G20 · Fintech business models

**Needs:** G8.7, G3.1. Every model gets a small spreadsheet: revenue, cost, risk, break-even.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G20.1 | Unit economics of a payment: volume, take rate, gross profit, losses | F | |
| G20.2 | Acquiring, processing, payment facilitation | F | |
| G20.3 | Gateways and orchestration as software businesses | A | |
| G20.4 | Wallets and neobanks | F | G6.11 |
| G20.5 | Remittances and cross-border platforms | A | G7 |
| G20.6 | Banking as a service, issuing platforms, embedded finance, and what goes wrong | A | G11 |
| G20.7 | Buy now, pay later | A | G3.3 |
| G20.8 | Lending platforms and merchant cash advance | A | G3.3 |
| G20.9 | Open banking and financial APIs as a business | A | G17.10 |
| G20.10 | Network effects, two-sided markets, regulation as barrier and as moat | A | |
| G20.11 | Two failures studied: missing money and broken ledgers | A | G18.9 |

### G21 · Digital assets

**Needs:** G1, G5, G18.2. Outside the main path. The lessons on crypto regulation in both countries need it.

| Id | Lesson | Level | Needs |
|---|---|---|---|
| G21.1 | A blockchain as a settlement ledger: what is new and what isn't | A | |
| G21.2 | Stablecoins: reserves, redemption, who earns the interest | A | |
| G21.3 | Central-bank digital currency and tokenised deposits | X | |
| G21.4 | Regulation of crypto-assets, and custody | A | |
