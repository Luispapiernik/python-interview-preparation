# Sources and Open Questions

> The evidence behind the architecture, and the list of things that must be checked again before a lesson states them. Everything here was looked up on **22 December 2026**.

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

| Topic | Source | How | What it settled for the architecture |
|---|---|---|---|
| Bre-B design | [Banco de la República, technical paper, February 2026](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/publicaciones/archivos/documento-tecnico-bre-b-febrero-2026.pdf) | Read directly | Several competing systems joined by a central directory (DICE) and a settlement mechanism (MOL). Full operation since 6 October 2025. In January 2026: 218 participants, five systems |
| Bre-B rules | [Board bulletin 29 with circular DSP-465, 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf) | Read in part (fetched text ends inside annex 3) | It replaces all earlier versions. Adds companies as payers and payees, payment references and participants that don't offer accounts. Limit of 20 seconds and 1,000 UVB per order |
| Bold | [Bold CF, acquiring policy](https://bold.co/cf/legal/adquirencia) | Read directly | Bold CF is the acquirer, Bold.Co S.A.S. its aggregator and payment service provider, Redeban the acquirer processor; clearing is contracted with Visa and Mastercard. A documented case study is possible |
| Unsupervised acquirers | [Superintendencia Financiera, RANV list](https://www.superfinanciera.gov.co/RegistroAdquirente/faces/reporteRegistroAdquirente.xhtml) and [registration form](https://www.superfinanciera.gov.co/RegistroAdquirente/) | Read directly | Twelve companies: ten active, one in renewal, one cancelled. Registration asks for a mechanism that separates customer funds. Acquirers that are supervised entities, such as Bold CF, are not in this list |
| Low-value payment rules, draft | [URF technical document](https://www.urf.gov.co/documents/283253/2115364/002_Documento_t%C3%A9cnico.pdf/d683bec5-d870-d5b2-d94c-7a72949dadd9) | Read in part | Bilateral schemes, risk of interruption, a National Payments Council. Explains which systems settle through whose account |
| Swiss regulation overview | [PwC, Regulatory Developments, October 2026](https://www.pwc.ch/en/publications/2026/pwc_overview_regulatory_developments_en_202610.pdf) | Read in part | FinIA reform still a proposal; revised AMLA and transparency act in force since 1 October 2026; circular 2023/1 fully applicable since 1 January 2026; open finance without legal duty |

**Search summary only** means that the statement comes from a search result and the page must be opened before a lesson uses it.

| Topic | Source | State found |
|---|---|---|
| Decrees 1692 of 2020 and 1297 of 2022 | [Función Pública, 1692](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=153787), [1297](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=190426) | Current frame for acquirers, aggregators and system operators |
| Open finance in Colombia | [Decree 368 of 7 April 2026](https://dapre.presidencia.gov.co/normativa/normativa/DECRETO%20No.%200368%20DEL%2007%20DE%20ABRIL%20DE%202026.pdf) | Mandatory system for supervised entities. The file came back empty when opened |
| Central bank payment report | [Banco de la República, 2026 report](https://banrep.gov.co/es/publicaciones-investigaciones/reporte-infraestructura-financiera-instrumentos-pago/2026) | Published July 2026; base for C1 and C2 |
| SARLAFT | [Superintendencia Financiera](https://www.superfinanciera.gov.co/publicaciones/10116062/cumplimiento-tecnico-laftfpadm/) | Rules in the *Circular Básica Jurídica*; two drafts in 2026 |
| Nequi | [Nequi help centre](https://ayuda.nequi.com.co/hc/es/articles/47777570492557-Nequi-S-A-Compa%C3%B1%C3%ADa-de-Financiamiento-lo-que-necesitas-saber) | Own financing company, announced for 1 September 2026 |
| SIC | [SNB disclosure report 2024](https://www.snb.ch/public/asset/en/www-snb-ch/publications/sicsystem-disclosure/sicsystem-disclosure-all/sicsystem_disclosure_2024/publications0_en/sicsystem_disclosure_2024.en.pdf), [SIX on instant payments](https://www.six-group.com/en/products-services/banking-services/billing-and-payments/instant-payments.html) | Reachability by end of 2026; large-value migration planned for 2026 |
| QR-bill | [SIX, QR-bill](https://www.six-group.com/en/products-services/banking-services/payment-standardization/standards/qr-bill.html) | Guideline 2.3 in force since November 2025; structured addresses only |
| FinIA reform | [Swiss State Secretariat for International Finance, fact sheet](https://www.sif.admin.ch/dam/en/sd-web/dUviLBIEgTjT/Faktenblatt%20Stablecoins%20EN.pdf) | Consultation closed 6 February 2026 |
| SWIFT and ISO 20022 | [SWIFT, end of coexistence](https://www.swift.com/news-events/migrated-news/press-releases/global-financial-community-completes-switch-iso-20022-paving-way-new-levels-cross-border-payment-speed-and-innovation-around-world) | Coexistence for cross-border payments ended 22 November 2025 |
| Payment transparency | [FATF, Recommendation 16, June 2025](https://www.fatf-gafi.org/en/publications/Fatfrecommendations/update-Recommendation-16-payment-transparency-june-2025.html) | Implementation expected by the end of 2030 |
| PCI DSS | [PCI SSC, v4.0.1](https://blog.pcisecuritystandards.org/just-published-pci-dss-v4-0-1) | 4.0.1 is current; comments for the next version were collected in 2026 |
| Worldpay | [Global Payments, January 2026](https://www.businesswire.com/news/home/20260112224066/en) | Worldpay now belongs to Global Payments; FIS took over the issuing business |

---

## 3. Open questions

These block the lesson named in the last column until they are answered from an official source.

| # | Question | What was found | Blocks |
|---|---|---|---|
| 1 | Have Drixi and Gou Payments started? | Planned for 2026, no confirmation | C3.3 |
| 2 | From which date can companies pay through Bre-B? | The circular applies from publication; its annex 7 has transition rules that weren't in the fetched text. Press expected 2027 | C3.10 |
| 3 | Was the draft decree on low-value payments issued? | Only drafts found | C2.9, C7.2 |
| 4 | Through which acquirer and processor do Wompi, ePayco, PayU and Mercado Pago work? | None of them is in the register of unsupervised acquirers under its brand name; the legal names behind the brands still have to be checked | C4.13 |
| 5 | Which supervised entities act as acquirers today? | Bold CF says so itself; no complete list found | C4.1, C4.5 |
| 6 | Did Nequi's separation take effect as announced? | Announcements only | C5.4 |
| 7 | Do all Swiss retail banks receive instant payments, and did the large-value service move to SIC5? | Targets only, no completion report | S2.3 |
| 8 | Is QR-bill guideline 2.4 official, and what changes? | One vendor's blog | S3.4 |
| 9 | Has the Federal Council sent the FinIA reform to parliament? | No dispatch found up to late November | S7.4 |
| 10 | Current owners and merchant fees of TWINT; competition proceedings | Third-party pages only | S4.1, S4.5, S4.7 |
| 11 | Interchange rules in Switzerland and Colombia today | Not searched in depth | S5.5, C4.4 |
| 12 | Were PSD3 and the PSR adopted? | A parliament vote was indicated for December 2026; not confirmed | G18.13 |
| 13 | Current versions of ISO 8583, EMV 3-D Secure and the EMV contactless kernels | Not confirmed | G9.2, G10.3, G10.5 |
| 14 | Does Swiss instant payment have an alias directory or plans for one? | Not searched | S2.3 |

---

## 4. Source plan for the lessons

| Domain | First sources |
|---|---|
| Money, banking, risk | BIS and CPMI publications, central-bank explainers, IMF, Basel framework, university open courses |
| Cards | EMVCo specifications and guides, Visa and Mastercard public rules, PCI SSC, public PSP documentation |
| Rails | Operators and central banks: SWIFT, European Payments Council, Nacha, Federal Reserve, Banco Central do Brasil, NPCI |
| Companies | Annual reports and stock-exchange filings, licence registers, official documentation, their engineering blogs |
| Colombia | Banco de la República, Superintendencia Financiera, URF, Función Pública (consolidated law), ACH Colombia, Redeban, Credibanco, terms published by each company |
| Switzerland | SNB, FINMA, SIX, Fedlex (federal law), Swiss Bankers Association, State Secretariat for International Finance, TWINT |

Some official Colombian sites block automated reading. For those, the lesson author has to open the document by hand, or you download it, before a claim is marked as documented.
