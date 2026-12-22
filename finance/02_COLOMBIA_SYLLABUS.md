# Domain 2 Syllabus — Payments and Colombian Finance

> How money really moves in Colombia, who runs each piece, and what a company needs to take part. Every lesson names the global lesson it builds on and explains only the Colombian part.

**Tables:** *Level* F foundational, A advanced, X optional. *Builds on* lists global lessons (G…) and lessons from other modules of this domain that come first. **Watch** marks what is changing, with the state found on 22 December 2026. The sources are in `finance/05_SOURCES_AND_OPEN_QUESTIONS.md`.

**Language rule:** lessons are in English, but every legal and market term keeps its Spanish name at first use (*adquirencia*, *establecimiento de crédito*, *bajo valor*), because that is what documents and colleagues use.

---

### C1 · The institutions

**After it you can:** say which authority regulates, supervises, operates or guarantees any Colombian financial activity.

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C1.1 | The map: who makes rules, who supervises, who operates, who guarantees | F | G4.2 |
| C1.2 | Banco de la República I: constitutional role, board, inflation target, monetary policy in practice | F | G1.7 |
| C1.3 | Banco de la República II: bank of banks. Deposit accounts, reserve requirement (*encaje*), liquidity operations, lender of last resort | A | G3.4, G3.6 |
| C1.4 | Banco de la República III: operator, regulator and overseer of payment systems, and its role in financial stability | F | G19.7 |
| C1.5 | Superintendencia Financiera: supervision, circulars, registers, and how to look up an entity | F | G4.2 |
| C1.6 | Ministerio de Hacienda and its regulation unit (URF), Fogafín, and the other authorities: Supersolidaria, Superintendencia de Industria y Comercio, Superintendencia de Sociedades, UIAF | F | G4.2 |
| C1.7 | Credit institutions: banks, financing companies, finance corporations, cooperatives | F | G3.5 |
| C1.8 | The payment actors in the rules: SEDPE, system administrator (EASPBV), acquirer, aggregator, payment service provider | F | G8.5, G4.4 |
| C1.9 | Capital-market infrastructure: depositories, clearing house, trading systems | X | G3.7 |
| C1.10 | Financial groups and concentration: who owns the banks, networks and wallets | A | G20.10 |

### C2 · The rails

**After it you can:** classify every Colombian payment name as rail, scheme, operator, interface or product, and trace a transfer to the central-bank account where it settles.

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C2.1 | The classification table: CUD, SEBRA, CENIT, ACH Colombia, PSE, Transfiya, Entrecuentas, Bre-B, Redeban, Credibanco, Servibanca, Visionamos | F | G5.8, C1.4 |
| C2.2 | CUD and SEBRA: the large-value system and the door to the central bank | F | G5.4 |
| C2.3 | CENIT: the central bank's clearing house, and government payments | F | G6.4 |
| C2.4 | ACH Colombia: batch transfers, cycles, returns | F | G6.4 |
| C2.5 | PSE: a button that starts a transfer. What it is and what it isn't | F | G6.9, G6.14 |
| C2.6 | Transfiya: the first interbank instant transfers, and its role now | F | G6.7 |
| C2.7 | ATM and debit networks, and the cooperative network | A | G9.1 |
| C2.8 | Cash, cheques, banking correspondents and postal money transfers | F | G6.1, G6.2 |
| C2.9 | Bilateral arrangements outside the systems, and why regulators worry | A | G5.5 |
| C2.10 | One transfer over four routes: same bank, ACH, PSE, Bre-B. Minutes, messages, accounts | A | G5.9, C3.5 |

**Watch:** a draft decree on low-value payments (bilateral schemes, a National Payments Council, acquiring by cooperatives) was published by URF. No issued version was found.

### C3 · Bre-B

**The centrepiece of the domain.** Primary sources: the central bank's technical paper of February 2026 and the rulebook, circular DSP-465, replaced in full on 20 November 2026.

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C3.1 | The problem: many wallets, closed gardens, 96% of wallet transfers inside one entity in 2022 | F | G6.7, C2.6 |
| C3.2 | Legal basis and governance: Law 2294 of 2023 (article 104), Resolution 6 of 2023, circular DSP-465, the interoperability committee | F | C1.4 |
| C3.3 | Architecture: participants, several competing instant systems (SPBVI), and two central pieces: the key directory (DICE) and the settlement mechanism (MOL) | F | G6.7 |
| C3.4 | Keys: five types, uniqueness, federated and central directories, resolution, portability, blocking | F | G5.7 |
| C3.5 | The transaction, step by step: reservation, validation, acceptance, settlement, confirmation; within one system and between two | F | G15.2 |
| C3.6 | Settlement and liquidity: gross, in central-bank money, all day and night; direct and indirect participants | A | G16.6, C2.2 |
| C3.7 | When it fails: the 20-second limit, rejections, exception flows, returns | A | G9.7 |
| C3.8 | QR codes and merchants: acquirers and aggregators inside Bre-B, merchant codes, changing acquirer | F | G6.10 |
| C3.9 | Fraud, errors, complaints and disputes: what exists instead of a chargeback | A | G6.13 |
| C3.10 | Companies, payment references, collections and payroll: what the November 2026 rules add | A | G16.9 |
| C3.11 | Joining: participant, client of a participant, participant without accounts, technology provider; certification | A | C1.8, G4.4 |
| C3.12 | Building the integration: messages, directory synchronisation, timeouts, reconciliation, 24-hour operation | A | G17.1, G15.8 |
| C3.13 | Compared with PSE, Transfiya, ACH, cards, and with Pix and SIC Instant Payments | A | G6.8, G5.9 |
| C3.14 | Who earns what: fees between systems, participants and merchants | A | G20.1 |

**Watch:** the start of two more systems, Gou Payments (Grupo Aval) and Drixi (central bank), was planned for 2026 and couldn't be confirmed. The transition dates in annex 7 of the new circular must be read before writing C3.10. **Project B8 and country project B11.**

### C4 · Card payments

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C4.1 | The structure: acquirer, processor, network, clearing. How Decree 1692 of 2020 separated acquiring from operating a system | F | G8.2, G8.5, C1.8 |
| C4.2 | Redeban and Credibanco: from bank-owned networks to processors and system operators | F | C2.1 |
| C4.3 | Issuers and products: debit, credit, instalments (*cuotas*); what Visa and Mastercard do locally (*franquicias*) | F | G8.1, G11.4 |
| C4.4 | The price of a sale: interchange, acquiring commission, and the tax withholdings on each payout | F | G8.7 |
| C4.5 | Becoming an acquirer or an aggregator: supervised entities, the register of unsupervised acquirers (RANV), separated funds | A | G18.10 |
| C4.6 | Merchant onboarding: documents, categories, risk | A | G12.4 |
| C4.7 | One domestic and one international transaction, end to end | F | G9.1, G9.5 |
| C4.8 | Payout to the merchant: timing, aggregator in the middle, reserves | A | G9.5 |
| C4.9 | Two rights that look alike: the scheme's chargeback and the legal *reversión del pago* | A | G9.8 |
| C4.10 | Terminals, contactless, tokenisation, 3-D Secure and fraud in the local market | A | G10 |
| C4.11 | Case study Bold I, documented: two companies, their roles, the processor, the clearing, the price list | F | C4.1, G13.1 |
| C4.12 | Case study Bold II, hypothesis: an architecture that would fit the documented facts, with each inference marked | A | C4.11, G15, G16 |
| C4.13 | Wompi, ePayco, PayU, Mercado Pago and others: who is acquirer and who is aggregator, with the same grid for each | A | G13.11, C4.5 |
| C4.14 | Accepting payments online in Colombia: card, PSE, Bre-B, cash vouchers in one checkout | A | G12.5, C2.5 |

**Watch:** on 22 December 2026 the register of unsupervised acquirers listed twelve companies: ten active (among them Kushki, Nuvei and Worldpay), one being renewed, one cancelled. Wompi, ePayco, PayU, Mercado Pago and Bold.Co S.A.S. are not in it, so C4.13 must find out through which acquirer each one works.

**Bold rule.** These two lessons use only what Bold publishes. Nothing you know from working there goes into a public repository: no internal names, volumes, diagrams, vendors or incidents.

### C5 · QR and wallets

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C5.1 | QR before interoperability: two big closed networks | F | G6.10, C3.1 |
| C5.2 | The common QR standard and the 2024 migration; static and dynamic codes today | A | C3.8 |
| C5.3 | Low-amount deposits and simplified opening: the legal product behind a wallet | F | G6.11, C1.8 |
| C5.4 | Nequi: from a product of Bancolombia to its own financing company | F | C1.7 |
| C5.5 | Daviplata, Bancolombia and the other bank wallets and QR products | F | G6.11 |
| C5.6 | Wallets on a SEDPE licence and other non-bank wallets | A | G18.10 |
| C5.7 | Where the money is: one QR sale in a closed wallet, in Bre-B and on a card rail | F | G2.5, C4.7 |

**Watch:** Nequi's separation was announced for 1 September 2026; press and Nequi's help pages agree on the plan, completion wasn't confirmed.

### C6 · Banking and financial products

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C6.1 | Accounts and deposits: savings, current, term deposits (CDT), electronic deposits; the tax on movements (GMF) | F | G3.4 |
| C6.2 | Credit in Colombia: certified rate, usury limit, consumer, micro, payroll-deducted and housing loans | F | G3.3 |
| C6.3 | Credit bureaus, scoring and the rights of the person in the file | A | G18.7 |
| C6.4 | How Colombian banks make money, read from published statements | A | G3.1 |
| C6.5 | Business banking: collections, mass payments, payroll and social security | A | G16.9 |
| C6.6 | Treasury services, factoring and electronic invoices as collateral | X | G16.6 |
| C6.7 | Foreign exchange rules: market, intermediaries, declarations | A | G3.8 |
| C6.8 | Remittances and international transfers, in and out | F | G7.1, G7.5 |
| C6.9 | Digital banks and neobanks: licences and strategies compared | F | G20.4 |

### C7 · Regulation and licences

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C7.1 | The hierarchy: law, financial statute, Decree 2555 of 2010, circulars, central-bank resolutions | F | G4.1, C1.1 |
| C7.2 | Payment regulation: Decrees 1692 of 2020 and 1297 of 2022, and the pending draft | F | C1.8 |
| C7.3 | SARLAFT: the anti-money-laundering system of supervised entities, and who falls under SAGRILAFT instead | F | G18.2 |
| C7.4 | Digital customer identification in practice | A | G18.1 |
| C7.5 | Consumer protection: financial consumer, statute of the consumer, ombudsman, complaints | A | G18.6 |
| C7.6 | Personal and credit data: Laws 1581 and 1266 and what they ask from a system | F | G18.7 |
| C7.7 | Electronic deposits and SEDPE (Law 1735 of 2014) | F | C5.3 |
| C7.8 | Open finance: from voluntary to mandatory with Decree 368 of April 2026 | A | G17.10 |
| C7.9 | Risk, cybersecurity, cloud and outsourcing requirements | A | G18.8 |
| C7.10 | The decision matrix: needs a licence, works with a regulated partner, or is technology only | F | G18.10 |
| C7.11 | Illegal deposit-taking, the regulatory sandbox, and the open question of crypto-assets | A | G21.4 |
| C7.12 | Walk-through: five product ideas and the shortest legal way to launch each | A | C7.10 |

**Watch:** open-finance standards and deadlines after Decree 368; two draft circulars of 2026 on SARLAFT; bills on crypto-asset providers.

### C8 · Building for Colombia

| Id | Lesson | Level | Builds on |
|---|---|---|---|
| C8.1 | Reference architecture of a merchant-payments company in Colombia | A | C4.12, C3.12, G15 |
| C8.2 | Local details that break software: pesos and rounding, holidays, document types, tax withholdings, electronic invoicing | F | G2.7, G15.5 |
| C8.3 | Test environments and documentation of local providers: what is public and how to practise | A | G12.2 |
| C8.4 | Operating here: cut-offs, outages, complaints, reports to the authorities | A | G12.13, C7.9 |

**Capstone B14 (Colombia option).**
