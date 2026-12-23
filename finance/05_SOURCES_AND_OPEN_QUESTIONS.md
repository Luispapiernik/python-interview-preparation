# Sources and Open Questions

> The main sources of the curriculum, the questions that are settled, the ones that are still open, and the dates to watch. State of **23 December 2026**. Each lesson has its own list of sources.

---

## 1. Rules for every lesson

1. **Label the claim.** *Documented* (an official or first-party source says it), *inferred* (it follows from documented facts; the reasoning is shown), *not public*. No label means documented.
2. **Prefer the owner of the fact**: central bank, regulator, law, standard, operator, then the company itself, then the press. Blogs are never the only source.
3. **Date and version** every rule, standard and figure. Each lesson ends with "Checked on …" and its sources with links.
4. **Say what replaced what.** Old rules stay visible as history, clearly marked.
5. **Show conflicts.** If two sources disagree, the lesson says so and explains which one it follows.
6. **Private companies:** never describe internal systems from imagination. A hypothesis is allowed only in a section with that title.
7. **Your employer:** public sources only. Nothing learned at work goes into this public repository.
8. **Review date.** Lessons on Bre-B, Swiss licences, open finance and European payment law are reviewed every six months.

This curriculum explains law for engineers. It is not legal advice. Before launching anything, a lawyer in that country has to confirm the licence question.

---

## 2. What was read, and what it settled

**Read directly** means the document itself was opened, completely or in the relevant parts.

| Topic | Source | How | What it settled |
|---|---|---|---|
| Bre-B design | [Banco de la República, technical paper, February 2026](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/publicaciones/archivos/documento-tecnico-bre-b-febrero-2026.pdf) | Read directly | Several competing systems joined by a central directory (DICE) and a settlement mechanism (MOL). Full operation since 6 October 2025. In January 2026: 218 participants, five systems |
| Bre-B rules | [Board bulletin 29 with circular DSP-465, 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf) | Read in part (fetched text ends inside annex 3) | It replaces all earlier versions. Adds companies as payers and payees, payment references and participants that don't offer accounts. A target of 20 seconds for 99.5% of orders, and a limit of 1,000 UVB per order |
| Bold | [Bold CF, acquiring policy](https://bold.co/cf/legal/adquirencia) | Read directly | Bold CF is the acquirer, Bold.Co S.A.S. its aggregator and payment service provider, Redeban the acquirer processor; clearing is contracted with Visa and Mastercard. A documented case study is possible |
| Unsupervised acquirers | [Superintendencia Financiera, RANV list](https://www.superfinanciera.gov.co/RegistroAdquirente/faces/reporteRegistroAdquirente.xhtml) and [registration form](https://www.superfinanciera.gov.co/RegistroAdquirente/) | Read directly | Twelve companies: ten active, one in renewal, one cancelled. Registration asks for a mechanism that separates customer funds. Acquirers that are supervised entities, such as Bold CF, are not in this list |
| Low-value payment rules | [Decree 1069 of 15 October 2025](https://www.valoraanalitik.com/wp-content/uploads/2025/10/DECRETO-1069-DEL-15-DE-OCTUBRE-DE-2025.pdf) and its [technical document](https://www.urf.gov.co/documents/283253/2115364/002_Documento_t%C3%A9cnico.pdf/d683bec5-d870-d5b2-d94c-7a72949dadd9) | Read directly (scan with gaps) | Bilateral schemes, a National Payments Council, the duty to offer immediate transfers, minimum availability |
| Swiss regulation overview | [PwC, Regulatory Developments, October 2026](https://www.pwc.ch/en/publications/2026/pwc_overview_regulatory_developments_en_202610.pdf) | Read in part | FinIA reform still a proposal; revised AMLA and transparency act in force since 1 October 2026; circular 2023/1 fully applicable since 1 January 2026; open finance without legal duty |
| Bre-B messages and time-outs | [Annex 5 of DSP-465, 5 March 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-8-2026.pdf) | Read directly | Time-out of 45 seconds, key lookup within 5 seconds, time marks, handling of errors |
| Bre-B directory and settlement | [DSP-470](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/ceos_dsp-470_Asunto_19_nov_24_2026.pdf) and [DSP-471](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/compendio-dsp-471.pdf), November 2026 | Read in part | Rules of DICE and MOL |
| Open finance in Colombia | [Decree 368 of 7 April 2026](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=275576) | Read directly | Mandatory for supervised entities. The deadlines run from the standards that the supervisor still has to issue |
| Payment initiation, acquiring | Decrees [1692 of 2020](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=153787) and [1297 of 2022](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=190426) | Read directly | Roles of operators, acquirers, aggregators and initiators |
| Nequi | [Nequi help centre](https://ayuda.nequi.com.co/hc/es/articles/47777570492557-Nequi-S-A-Compa%C3%B1%C3%ADa-de-Financiamiento-lo-que-necesitas-saber) | Read directly | A financing company of its own since 1 September 2026 |
| SIC | [SNB disclosure report 2024](https://www.snb.ch/public/asset/en/www-snb-ch/publications/sicsystem-disclosure/sicsystem-disclosure-all/sicsystem_disclosure_2024/publications0_en/sicsystem_disclosure_2024.en.pdf) | Read directly | Accounts, finality, liquidity, instant service |
| QR-bill | [SIX, guideline 2.4](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/ig-qr-bill-v2.4-en.pdf) | Read directly | Valid since 14 November 2026. A QR-IBAN with QR reference only in francs |
| Swiss debit interchange | COMCO on [Mastercard](https://www.newsd.admin.ch/newsd/message/attachments/87675.pdf) and [Visa](https://www.weko.admin.ch/dam/de/sd-web/fCSuYDGBS0i6/interchange_fees_fuer_debitkarten_von_visa_verfuegung_vom_18_juli_2025.pdf) | Read directly; the Visa decision in part | 0.12% for the physical Mastercard debit card; a settlement on Visa debit in July 2025 |
| Swiss outsourcing and resilience | FINMA circulars [2018/3](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2018-03-01012021_de.pdf?la=en) and [2023/1](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2023-01-20221207.pdf?la=en) | Read directly | Duties behind S7.8, G18.8 and G22.6 |
| Swiss deposit insurance | [esisuisse](https://www.esisuisse.ch/en/faq) | Read directly | CHF 100,000 per client and bank; what is not covered |
| Payment habits in Switzerland | [SNB survey 2025](https://www.snb.ch/pmsp) | Read directly, from a copy | Shares of cash, cards and apps |
| European payment law | [Stibbe on PSD3 and the PSR](https://www.stibbe.com/publications-and-insights/what-changes-now-that-the-european-parliament-has-adopted-psd3-and-the) | Read directly (law firm) | Approved on 15 December 2026, not yet published |

**Search summary only** means that the statement comes from a search result. Open the page before you rely on it.

| Topic | Source | State found |
|---|---|---|
| Central bank payment report | [Banco de la República, 2026 report](https://banrep.gov.co/es/publicaciones-investigaciones/reporte-infraestructura-financiera-instrumentos-pago/2026) | Published July 2026; base for C1 and C2 |
| SARLAFT | [Superintendencia Financiera](https://www.superfinanciera.gov.co/publicaciones/10116062/cumplimiento-tecnico-laftfpadm/) | Rules in the *Circular Básica Jurídica*; two drafts in 2026 |
| FinIA reform | [Swiss State Secretariat for International Finance, fact sheet](https://www.sif.admin.ch/dam/en/sd-web/dUviLBIEgTjT/Faktenblatt%20Stablecoins%20EN.pdf) | Consultation closed 6 February 2026 |
| SWIFT and ISO 20022 | [SWIFT, end of coexistence](https://www.swift.com/news-events/migrated-news/press-releases/global-financial-community-completes-switch-iso-20022-paving-way-new-levels-cross-border-payment-speed-and-innovation-around-world) | Coexistence for cross-border payments ended 22 November 2025 |
| Payment transparency | [FATF, Recommendation 16, June 2025](https://www.fatf-gafi.org/en/publications/Fatfrecommendations/update-Recommendation-16-payment-transparency-june-2025.html) | Implementation expected by the end of 2030 |
| PCI DSS | [PCI SSC, v4.0.1](https://blog.pcisecuritystandards.org/just-published-pci-dss-v4-0-1) | 4.0.1 is current; comments for the next version were collected in 2026 |
| Worldpay | [Global Payments, January 2026](https://www.businesswire.com/news/home/20260112224066/en) | Worldpay now belongs to Global Payments; FIS took over the issuing business |

---

## 3. Questions

### 3.1 Settled

| Question | Answer | Lesson |
|---|---|---|
| Was the draft decree on low-value payments issued? | Yes: Decree 1069 of 15 October 2025, phased in until 2028 | C7.2 |
| Did Nequi's separation take effect? | Yes, on 1 September 2026 | C5.4 |
| Is QR-bill guideline 2.4 official? | Yes, valid since 14 November 2026; version 2.3 may be used until November 2027 | S3.4 |
| Were PSD3 and the PSR adopted? | Parliament approved both on 15 December 2026. PSD2 applies until the new rules start, 21 months after they enter into force | G18.13 |
| Interchange in the two countries | Colombia: no cap, the brand sets it. Switzerland: settlements between the competition commission and the schemes | C4.4, S5.5 |
| Current versions of ISO 8583 and EMV 3-D Secure | ISO 8583:2023; 3-D Secure 2.3.1.1 (search results) | G9.2, G10.5 |
| From when can companies order Bre-B payments? | Since the circular of 20 November 2026. For payroll no start date was found | C3.10 |

### 3.2 Still open

| Question | What was found | Lesson |
|---|---|---|
| Has Drixi, the central bank's own system, started? | Planned for 2026, no confirmation. Gou Payments started in May 2026 | C3.3 |
| Through which acquirers do Wompi, ePayco, PayU and Mercado Pago work? | Wompi names Bancolombia in its rules. Nothing found for ePayco and Mercado Pago; PayU doesn't name its bank | C4.13 |
| Which supervised entities act as acquirers? | Several are named by the schemes. No complete official list | C4.1, C4.5 |
| Do all Swiss retail banks receive instant payments? Did the large-value service move to SIC5? | No completion report. The move is probably done, from SIX's status page | S2.2, S2.3 |
| Has the Federal Council sent the FinIA reform to parliament? | No dispatch found | S7.4 |
| Shares of TWINT's owners, and how banks settle TWINT payments | Not public | S4.1, S4.3 |
| Was the 1.5% withholding on Colombian card sales ended? | Announced for 2026, no final decree found | C4.4 |
| Does a pure acquirer fall under the Swiss Anti-Money Laundering Act? | Depends on the contract; the lessons label their reading | S7.5, S7.6 |
| How does Bre-B's list of official error codes look? | Not public | R7 |

### 3.3 Dates to watch

| Date | What happens | Check then |
|---|---|---|
| January 2027 | Whether the Colombian tax law, approved on 21 December 2026, was signed, and what it changes for the GMF and payroll | C6.1, C6.5, C4.4 |
| 1 January 2027 | FINMA's revised anti-money laundering ordinance and the new due-diligence agreement of the banks apply | S7.5 |
| 14 January 2027 | Judgment in the Wirecard trial, as announced | G20.11, `exams/EXAM_finance_stage5.md` |
| Early 2027 | Publication of PSD3 and the PSR | G18.13, G6.13 |
| March 2027 | The National Council debates the capital rules for UBS | S7.11 |
| 31 August 2027 and 30 September 2028 | End of the Swiss direct debits LSV+ and BDD, in euros and in francs | S2.8 |
| November 2027 | End of QR-bill guideline 2.3 | S3.4 |
| 31 December 2027 | End of euroSIC | S2.5 |
| Every six months | Bre-B circulars, Colombian open-finance standards, Swiss licence reform | C3, C7.8, S7.4 |

---

## 4. Where to look first

| Domain | First sources |
|---|---|
| Money, banking, risk | BIS and CPMI publications, central-bank explainers, IMF, Basel framework, university open courses |
| Cards | EMVCo specifications and guides, Visa and Mastercard public rules, PCI SSC, public PSP documentation |
| Rails | Operators and central banks: SWIFT, European Payments Council, Nacha, Federal Reserve, Banco Central do Brasil, NPCI |
| Companies | Annual reports and stock-exchange filings, licence registers, official documentation, their engineering blogs |
| Colombia | Banco de la República, Superintendencia Financiera, URF, Función Pública (consolidated law), ACH Colombia, Redeban, Credibanco, terms published by each company |
| Switzerland | SNB, FINMA, SIX, Fedlex (federal law), Swiss Bankers Association, State Secretariat for International Finance, TWINT |

Some official Colombian sites block automated reading. Open those by hand.
