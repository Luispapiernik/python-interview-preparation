# Domain 3 Syllabus — Payments and Swiss Finance

> The Swiss system to the same depth as the Colombian one. Every lesson names the global lesson it builds on and explains only the Swiss part. German, French or Italian official names appear next to the English term where documents use them.

**Tables:** *Level* F foundational, A advanced, X optional. *Builds on* lists global lessons (G…) and lessons from other modules of this domain that come first. **Watch** marks what is changing, with the state found on 22 December 2026. The sources are in `finance/05_SOURCES_AND_OPEN_QUESTIONS.md`.

---

### S1 · The institutions

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S1.1 | The map: rule makers, supervisors, operators, self-regulation. Why Switzerland relies on the last one so much | F | G4.2 |
| S1.2 | Swiss National Bank I: mandate, policy rate, interest on sight deposits, the franc | F | G1.7 |
| S1.3 | Swiss National Bank II: liquidity, lender of last resort, oversight and commissioning of payment systems | A | G3.4, G19.7 |
| S1.4 | FINMA: licences, supervision categories, circulars, enforcement | F | G4.2 |
| S1.5 | The federal departments, the Swiss Bankers Association, deposit insurance (esisuisse), self-regulatory organisations and the reporting office MROS | F | G4.2 |
| S1.6 | SIX: owned by banks, running the interbank payments, the exchange and the standards | F | G19.1 |
| S1.7 | The banks: UBS, cantonal banks, Raiffeisen, PostFinance, regional, private and foreign banks | F | G3.5 |
| S1.8 | Neobanks, fintechs and the crypto cluster | F | G20.4 |
| S1.9 | Securities infrastructure: exchange, depository, clearing | X | G3.7 |

### S2 · The rails

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S2.1 | The classification table: SIC, SIC5, SIC Instant Payments, euroSIC, SEPA, SWIFT, eBill, QR-bill, TWINT, cards | F | G5.8 |
| S2.2 | SIC: one gross-settlement system for large and small payments, unusual in the world | F | G5.4 |
| S2.3 | SIC Instant Payments on the SIC5 platform: flow, limits, obligation to be reachable | F | G6.7 |
| S2.4 | Settlement accounts and liquidity at the SNB, day and night | A | G16.6 |
| S2.5 | Euros: euroSIC, and Switzerland inside SEPA without being in the EU | A | G6.4, G19.3 |
| S2.6 | International transfers from a Swiss account | F | G7.1, G7.2 |
| S2.7 | Swiss Payment Standards: customer-to-bank ISO 20022, EBICS and APIs | A | G17.1, G17.3 |
| S2.8 | Direct debit (LSV+) and eBill: two ways to collect | F | G6.5, G6.9 |
| S2.9 | Cash, the post and the old payment slips: why the system looks as it does | F | G6.1 |
| S2.10 | One transfer from order to statement, with messages and postings | F | G5.9 |

**Watch:** all banks active in retail payments must be able to receive instant payments by the end of 2026, and the large-value service was to move to SIC5 in November 2026. Neither completion could be confirmed.

### S3 · The QR-bill

Not an instant payment and not a wallet: an **invoice format** that starts an ordinary credit transfer.

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S3.1 | What it replaced and why | F | S2.9 |
| S3.2 | Inside the code: every field; creditor, debtor, amount, currency | F | G6.10 |
| S3.3 | IBAN, QR-IBAN and the reference types; the pairing rule and check digits | F | G5.7 |
| S3.4 | Structured addresses and guideline versions: how a printed standard is migrated | A | G19.4 |
| S3.5 | From scan in e-banking to booking: what each bank does | F | S2.10 |
| S3.6 | Automatic reconciliation with camt.054 and camt.053 | A | G15.6, G17.1 |
| S3.7 | How a business uses it: ERP, partial payments, missing references | A | G9.10 |
| S3.8 | Compared with instant QR payments such as Bre-B or Pix: same picture, different machine | F | G6.10 |

**Watch:** a guideline version 2.4 from November 2026 is reported by one software vendor; confirm with SIX. **Country project B12.**

### S4 · TWINT

A **payment scheme with its own app**: the opposite end from the QR-bill.

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S4.1 | Why banks built one app together: history and owners | F | G6.11 |
| S4.2 | The bank versions and the prepaid version: where the money is in each | F | G6.11 |
| S4.3 | Between people: the payment and its settlement, as far as it is public | A | G5.6 |
| S4.4 | In the shop and online: codes, terminals, app switch | F | G6.9, G6.10 |
| S4.5 | Fees and business model | A | G20.1 |
| S4.6 | Integrating it: directly or through a PSP; asynchronous results, refunds, reconciliation | A | G12.2 |
| S4.7 | Competition questions and connections with European wallets | A | G20.10 |
| S4.8 | QR-bill, TWINT, card and instant transfer: four answers to four questions | F | S3.8, S5.1 |

### S5 · Card payments

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S5.1 | Market structure: issuers, acquirers, processors; what SIX sold to Worldline in 2018 and what it kept | F | G8.2, G8.5 |
| S5.2 | Issuing: bank debit cards, credit-card companies, Visa and Mastercard, the change of debit brands | F | G11.1 |
| S5.3 | Acquirers: Worldline, Nexi and others | F | G8.5 |
| S5.4 | Terminals and the ep2 standard | A | G10.8 |
| S5.5 | Fees, interchange and the competition commission | A | G8.7 |
| S5.6 | Onboarding, settlement and reconciliation for a Swiss merchant | A | G9.5, G12.4 |
| S5.7 | Online: 3-D Secure and strong authentication without PSD2 | A | G10.5, G18.13 |
| S5.8 | Tokenisation, contactless, fraud and chargebacks | A | G10.6, G9.8 |
| S5.9 | One purchase in Bern, followed end to end and compared with the global model | F | G9.1 |

### S6 · Banking and financial products

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S6.1 | Private accounts, savings, and the pension pillars that shape saving | F | G3.4 |
| S6.2 | Mortgages: why Swiss households often don't repay them fully | F | G3.3 |
| S6.3 | Consumer credit, leasing and the credit register | A | G3.3 |
| S6.4 | Business banking: accounts, payroll, collections, foreign currency | A | G16.9 |
| S6.5 | Foreign exchange and multi-currency life in a small open economy | F | G3.8 |
| S6.6 | Wealth management and private banking | F | G3.5 |
| S6.7 | Corporate treasury and trade finance | X | G16.6 |
| S6.8 | Neobanks and digital offers: who holds the licence behind the app | F | G20.4 |
| S6.9 | How Swiss banks make money, read from published statements | A | G3.1 |

### S7 · Regulation and licences

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S7.1 | The hierarchy: act, ordinance, FINMA circular, recognised self-regulation | F | G4.1 |
| S7.2 | Banking Act: what counts as a deposit, the exemptions, the sandbox, the fintech licence | F | G18.10 |
| S7.3 | FinSA and FinIA: services and institutions | A | G3.5 |
| S7.4 | The reform of FinIA: payment instrument institutions and crypto-institutions | A | S7.2, G21.2 |
| S7.5 | Anti-money laundering: AMLA, the banks' due-diligence agreement, self-regulatory organisations; the revised act and the transparency register in force since 1 October 2026 | F | G18.2 |
| S7.6 | Payment services without a payment services act: National Bank Act, market-infrastructure act, and who needs what | F | G18.10 |
| S7.7 | Data protection and banking secrecy | F | G18.7 |
| S7.8 | Outsourcing, operational resilience, cyber reporting (circulars 2018/3 and 2023/1) | A | G18.8 |
| S7.9 | Distributed-ledger law, tokens and FINMA practice | A | G21.4 |
| S7.10 | Open finance by the market: bLink, multibanking, no legal duty | A | G17.10 |
| S7.11 | Capital and liquidity after Credit Suisse: the too-big-to-fail package | X | G18.11 |
| S7.12 | The decision matrix: banking licence, fintech licence, self-regulatory membership, partner bank, technology only | F | G18.10 |

**Watch:** the consultation on the FinIA reform closed on 6 February 2026. No dispatch to parliament was found, so today's law is still the fintech licence.

### S8 · Building for Switzerland

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| S8.1 | Reference architecture of a payment product in Switzerland | A | G15, S2.7, S7.12 |
| S8.2 | Local details that break software: five-rappen rounding, four languages, addresses, cantonal holidays | F | G2.7, G15.5 |
| S8.3 | Test tools and public documentation: SIX validators, sandboxes, sample files | A | S2.7 |
| S8.4 | Operating here: evidence for auditors, data location, client data in logs | A | S7.7, S7.8 |

**Capstone B14 (Switzerland option).**
