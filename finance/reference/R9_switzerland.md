# R9 — Switzerland

> Authorities, rules with their dates, registers and official documents for payments and finance in Switzerland. Look up the text here; the lessons of Domain 3 explain it.

**Level:** reference · **Version:** 1, 23 December 2026 · **Used by:** S1 to S8, B12, B14

---

## 1. How to read the tables

Every row has a mark that says how far the statement and its link were checked on 22 and 23 December 2026.

| Mark | Meaning |
|---|---|
| **R** | The document or the official page was opened and read, completely or in the part used here |
| **P** | Read in PwC's overview of Swiss financial regulation, October 2026, and not in the law itself |
| **S** | Title, address and statement come from search results that show the official page. The page wasn't opened |
| **T** | Same as S, but the statement comes from a secondary source, such as a law firm |
| **N** | Named from general knowledge. Open the official text before you rely on it |

Some official sites time out for automated access, so an S link may still need a check by hand. This page isn't legal advice, and a lawyer in Switzerland must confirm any licence question.

| Kind of rule | Issued by | Binding? |
|---|---|---|
| Federal act (*Bundesgesetz*) | Parliament; the people can demand a vote | Yes |
| Ordinance (*Verordnung*) | Federal Council, or an authority such as FINMA or the SNB | Yes |
| FINMA circular (*Rundschreiben*) | FINMA | Explains how FINMA applies the law. In practice you follow it or show an equivalent |
| FINMA guidance (*Aufsichtsmitteilung*) | FINMA | Information about risks and expectations |
| Recognised self-regulation | An association, recognised by FINMA as a minimum standard | Yes for the supervised institutions it covers |
| Scheme and system rules | SIX, TWINT, card schemes | By contract |

**SR number.** Every federal rule has a number in the *Systematische Rechtssammlung*. It stays the same when the text is amended. Search [Fedlex](https://www.fedlex.admin.ch/) for the number. Its pages need JavaScript, and a program gets only an empty page; the PDF files behind them open directly. A PDF address contains the date of the version. German, French and Italian texts are binding; English is a translation without legal force. S7.1 explains the hierarchy.

## 2. Authorities and other bodies

| Body | Names | Role in one line | Doesn't | Website | Mark | Lesson |
|---|---|---|---|---|---|---|
| Swiss National Bank | SNB, *Schweizerische Nationalbank* | Monetary policy; commissions and manages SIC; oversees important systems | Supervise banks | [snb.ch](https://www.snb.ch/en/) | R | S1.2, S1.3 |
| Swiss Financial Market Supervisory Authority | FINMA | Licenses and supervises banks, fintech licence holders, insurers, markets | Authorise or supervise SIC | [finma.ch](https://www.finma.ch/en) | R | S1.4 |
| Federal Department of Finance | FDF, *EFD* | Prepares financial law | | [efd.admin.ch](https://www.efd.admin.ch/en) | R | S1.5 |
| State Secretariat for International Finance | SIF | The FDF's office for financial-market policy | Supervise | [sif.admin.ch](https://www.sif.admin.ch/en) | R | S1.5 |
| Money Laundering Reporting Office | MROS, part of fedpol | Financial intelligence unit. Reports only through goAML | Supervise | [fedpol.admin.ch](https://www.fedpol.admin.ch/en/money-laundering) | S | S7.5 |
| Self-regulatory organisations | SRO | Supervise anti-laundering duties of non-bank intermediaries; recognised by FINMA | Give a licence to take deposits | [Member search through FINMA](https://www.finma.ch/en/finma-public/) | S | S7.5 |
| Swiss Bankers Association | SBA, *SwissBanking* | Association; writes the CDB and other self-regulation | Supervise by law | [swissbanking.ch](https://www.swissbanking.ch/en) | S | S1.5 |
| esisuisse | | Deposit insurance, an association of the banks | Insure fintech licence holders | [esisuisse.ch](https://www.esisuisse.ch/en) | S | S1.5 |
| Competition Commission | COMCO, *WEKO* | Competition; agreements on interchange | | [weko.admin.ch](https://www.weko.admin.ch/en/press-releases) | S | S5.5 |
| Federal Data Protection and Information Commissioner | FDPIC, *EDÖB* | Data protection | | edoeb.admin.ch | N | S7.7 |
| National Cyber Security Centre | NCSC, *BACS* | Receives reports of cyberattacks | | [bacs.admin.ch](https://www.bacs.admin.ch/en) | P | S7.8 |
| State Secretariat for Economic Affairs | SECO | Sanctions lists | | [seco.admin.ch](https://www.seco.admin.ch/en/searching-for-subjects-sanctions) | S | G18.3 |
| Swiss Banking Ombudsman | | Mediates between banks and customers | Decide | bankingombudsman.ch | N | S1.5 |

### Infrastructures and operators

| System | Kind | Operator | Rulebook | Mark |
|---|---|---|---|---|
| **SIC**, RTGS service and instant payment (IP) service | Gross settlement in central-bank francs | SIX Interbank Clearing (SIC Ltd) on behalf of the SNB | SIC contracts, SIC service handbooks (for participants), SNB instruction sheets | R |
| **euroSIC** | Euro payments between Swiss banks | SIX group | S2.5 | N |
| **eBill**, **QR-bill** | Presentation of invoices; invoice format | SIX | Guidelines in section 7 | R for the QR-bill |
| **bLink** | Interfaces for open finance | SIX | [Documentation](https://docs.blink.six-group.com/api-reference/introduction) | S |
| **TWINT** | Mobile payment scheme | TWINT AG, owned by BCV, PostFinance, Raiffeisen, UBS, ZKB, SIX and Worldline | Merchant terms, [twint.ch](https://www.twint.ch/en/about-us/) | R |
| **ep2** | Standard for card terminals | An association | S5.4 | N |
| Exchange, depository, clearing | Securities | SIX group | S1.9 | N |

## 3. Federal acts

| Act | Short | SR | For payments | Mark | Text |
|---|---|---|---|---|---|
| Banking Act, 8 November 1934 | BankA, *BankG* | 952.0 | Who may take deposits; article 1b: fintech licence; deposit insurance; banking secrecy, article 47 | R | [Fedlex](https://www.fedlex.admin.ch/eli/cc/51/117_121_129/de), [English by KPMG, 1 January 2024](https://assets.kpmg.com/content/dam/kpmgsites/ch/pdf/ch-banking-act-en.pdf) |
| National Bank Act, 3 October 2003 | NBA, *NBG* | 951.11 | Article 5: tasks, cashless payments; articles 19 to 21: oversight | R, through the SNB's report | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2004/221/de) |
| Currency and Payment Instruments Act, 22 December 1999 | CPIA, *WZG* | 941.10 | Legal tender | S | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2000/186/en) |
| Financial Market Supervision Act, 22 June 2007 | FINMASA, *FINMAG* | 956.1 | FINMA's tasks and tools; article 29: duty to report | S | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2008/736/en) |
| Financial Market Infrastructure Act, 19 June 2015 | FinMIA, *FinfraG* | 958.1 | Payment systems; article 4(3): SIC needs no FINMA licence. Revision expected 2027 or 2028 | R, P | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2015/853/en), [PDF](https://www.fedlex.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/2015/853/20210801/en/pdf-a/fedlex-data-admin-ch-eli-cc-2015-853-20210801-en-pdf-a.pdf) of 1 August 2021 |
| Financial Services Act, 15 June 2018 | FinSA, *FIDLEG* | 950.1 | Conduct towards clients of investment services | R | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2019/758/en), [PDF](https://www.fedlex.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/2019/758/20240301/en/pdf-a/fedlex-data-admin-ch-eli-cc-2019-758-20240301-en-pdf-a.pdf) of 1 March 2024 |
| Financial Institutions Act, 15 June 2018 | FinIA, *FINIG* | 954.1 | Portfolio managers, securities firms. The planned licences for payment and crypto institutions would go here | R | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2018/801/en), read in the version of 1 March 2024 (S7.3) |
| **Anti-Money Laundering Act**, 10 October 1997 | AMLA, *GwG* | 955.0 | Duties of intermediaries. Revised text since **1 October 2026** | R | [Fedlex](https://www.fedlex.admin.ch/eli/cc/1998/892_892_892/en), [PDF](https://www.fedlex.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/1998/892_892_892/20261001/en/pdf-a/fedlex-data-admin-ch-eli-cc-1998-892_892_892-20261001-en-pdf-a.pdf) in force |
| **Transparency act**, 26 September 2025 | LETA, *TJPG* | | Register of beneficial owners. In force since **1 October 2026**. Existing companies report within one month after their next change in the commercial register, at the latest after 3 to 6 months, depending on their form and audit; after 2 years if all owners already stand in the commercial register (article 51) | R | [Official gazette](https://www.fedlex.admin.ch/eli/fga/2025/2900/de), [PDF](https://www.fedlex.admin.ch/filestore/fedlex.data.admin.ch/eli/fga/2025/2900/de/pdf-a/fedlex-data-admin-ch-eli-fga-2025-2900-de-pdf-a.pdf) |
| Collective Investment Schemes Act, 23 June 2006 | CISA, *KAG* | 951.31 | Funds | S | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2006/822/en) |
| Intermediated Securities Act, 3 October 2008 | FISA, *BEG* | 957.1 | Securities in accounts | S | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2009/450/en) |
| Data Protection Act, 25 September 2020 | FADP, *DSG* | 235.1 | Personal data. Fines up to CHF 250,000 against the responsible person (S7.7) | R | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2022/491/en), [PDF](https://www.fedlex.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/2022/491/20230901/en/pdf-a/fedlex-data-admin-ch-eli-cc-2022-491-20230901-en-pdf-a.pdf) of 1 September 2023 |
| Information Security Act | ISA, *ISG* | 128 | Report cyberattacks to the NCSC within 24 hours, since 1 April 2025 | P | |
| Cartel Act, 6 October 1995 | CartA, *KG* | 251 | Basis for agreements on interchange | S | [Fedlex](https://www.fedlex.admin.ch/eli/cc/1996/546_546_546/en) |
| Consumer Credit Act | CCA, *KKG* | 221.214.1 | Loans, cards with instalments | N | |
| Code of Obligations | CO, *OR* | 220 | Contracts, payment instructions, bookkeeping, tokens as securities | N | |
| Embargo Act | EmbA, *EmbG* | 946.231 | Basis for sanctions | N | |

There is no payment services act. S7.6 shows which of these acts answers which question.

## 4. Ordinances

| Ordinance | Short | SR | Content | Mark | Text |
|---|---|---|---|---|---|
| Banking Ordinance, 30 April 2014 | BankO, *BankV* | 952.02 | Details of deposits, exemptions, sandbox (article 6), fintech licence (article 17a), depositor protection (articles 42a to 44) | R | [English by KPMG, 1 January 2025](https://assets.kpmg.com/content/dam/kpmgsites/ch/pdf/ordinance-on-banks-and-savings-banks-en.pdf) |
| Capital Adequacy Ordinance, 1 June 2012 | CAO, *ERV* | 952.03 | Capital. Change on 1 January 2027: software of systemically important banks (transition until 1 January 2029) and information on liquidity. The planned changes for deferred taxes and AT1 were dropped for now | S, P | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2012/629/en) |
| Liquidity Ordinance, 30 November 2012 | LiqO, *LiqV* | 952.06 | Liquidity | S | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2012/883/en) |
| National Bank Ordinance, 18 March 2004 | NBO, *NBV* | 951.131 | Articles 22 to 34: requirements for important systems; 25a: finality | R, through the SNB's report | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2004/233/en) |
| Financial Market Infrastructure Ordinance, 25 November 2015 | FinMIO, *FinfraV* | 958.11 | Details of FinMIA | S | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2015/854/en) |
| Financial Services Ordinance; Financial Institutions Ordinance, 6 November 2019 | FinSO; FinIO | 950.11; 954.11 | Details of FinSA and FinIA | S; FinIO R | [FinSO](https://www.fedlex.admin.ch/eli/cc/2019/759/de), [FinIO](https://www.fedlex.admin.ch/eli/cc/2019/763/en), [PDF](https://www.fedlex.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/2019/763/20240301/en/pdf-a/fedlex-data-admin-ch-eli-cc-2019-763-20240301-en-pdf-a.pdf) of 1 March 2024 |
| Anti-Money Laundering Ordinance, 11 November 2015 | AMLO, *GwV* | 955.01 | Who is an intermediary by profession | R, German text of 1 October 2026 | [Fedlex](https://www.fedlex.admin.ch/eli/cc/2015/791/en) |
| **FINMA Anti-Money Laundering Ordinance** | AMLO-FINMA, *GwV-FINMA* | 955.033.0 | Due diligence of supervised institutions. **Revised text from 1 January 2027**, published 10 November 2026 | R | [FINMA news with the texts](https://www.finma.ch/en/news/2026/11/20261110-mm-gwv-finma), [English by KPMG, status 2021](https://assets.kpmg.com/content/dam/kpmgsites/ch/pdf/swiss-anti-money-laundering-ordinance-finma-en.pdf) |
| Data Protection Ordinance | DPO, *DSV* | 235.11 | Security, countries with adequate protection (annex 1; Colombia isn't in it) | R, version of 1 December 2025 (S7.7) | |
| FINMA Insolvency Ordinance | | | Restructuring and bankruptcy, one text since 1 October 2025 | P | |
| Cybersecurity Ordinance | CSO | | Details of the duty to report | P | |

## 5. Circulars, guidance and self-regulation

| Document | Subject | State | Mark | Text |
|---|---|---|---|---|
| Circular 2008/3 | Deposits from the public: more than twenty clients (mn. 9), settlement accounts up to 60 days (mn. 16), prepaid means up to CHF 3,000 (mn. 18.1) | In force | L, S7.2 | |
| Circular 2011/1 | Who is a financial intermediary under the AMLA | Last change 4 November 2020. Not yet adapted to the revised AMLA: read it together with guidance 06/2026 | R | [PDF, German](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2011-01-01-01-2017.pdf) |
| **Circular 2016/7** | Video and online identification | Partly revised, in force **1 November 2026**: e-ID, QR code on documents, liveness check. The document keeps the number 2016/7; only its file name says 2026-07 | R | [FINMA news](https://www.finma.ch/en/news/2026/10/20261008-mm-video-und-onlineid/) |
| **Circular 2018/3** | Outsourcing | In force 1 April 2018, last change 4 November 2020 | R | [PDF](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2018-03-01012021_de.pdf?la=en) |
| **Circular 2023/1** | Operational risks and resilience of banks | In force 1 January 2024, fully since 1 January 2026 | R, P | [PDF](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2023-01-20221207.pdf?la=en) |
| Circular 2026/1 | Nature-related financial risks | In force 1 January 2026, steps until 1 January 2028 | P | |
| Guidance 02/2019 | Payments on the blockchain | 26 August 2019 | R (page) | [PDF](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/4dokumentation/finma-aufsichtsmitteilungen/20190826-finma-aufsichtsmitteilung-02-2019.pdf) |
| Guidance 05/2020 and 03/2024 | Reporting cyberattacks to FINMA: 24 hours for the first report, 72 hours for the full one. They count on bank working days, except for "severe" attacks | In effect, beside the report to the NCSC | P, L S7.8 | |
| Guidance 08/2024 | Governance and risk when using AI | 18 December 2024 | P | |
| Guidance 01/2026 | Custody of crypto-assets | 12 January 2026 | P | |
| Guidance 02/2026 | Digital fraud, for banks and fintech licence holders | 9 April 2026 | P | |
| Guidance 04/2026 | Money-laundering risk analysis, adds to 05/2023 | 4 June 2026 | P | |
| **Guidance 06/2026** | Scope of circular 2011/1 after the revision of the AMLA; supervision of advisers. Announces changes to the circular, among others to margin numbers 3, 60, 96 and 124 to 141 (search summary, S7.5) | 10 November 2026 | R (news) | [FINMA news](https://www.finma.ch/en/news/2026/11/20261110-mm-gwv-finma) |
| Guidance 05/2026 | Quantum computing and encryption | 9 July 2026 | P | |
| **CDB 20** | Banks' agreement on due diligence | Until 31 December 2026 | S | [Page](https://www.swissbanking.ch/en/topics/regulation-and-compliance/the-fight-against-money-laundering) |
| **CDB 27** | Its successor, recognised by FINMA as a minimum standard | Published 30 October 2026. In force **1 January 2027**, four months of transition (article 68). Fines up to CHF 10 million (article 62) | R | [Text](https://www.swissbanking.ch/_Resources/Persistent/7/f/3/9/7f3974e31fc5be5676a73baf160a7ec1360fe545/CDB27_EN.pdf), [news](https://www.swissbanking.ch/en/media-politics/news/cdb-27-revised-code-of-conduct-on-combating-money-laundering-from-2027) |
| Cloud guidelines, 2025 edition | Banks' association: cloud services, not binding | November 2025 | R | [PDF](https://www.swissbanking.ch/_Resources/Persistent/c/3/7/8/c378dbe9e1dafa45f4e4f8783cacddf7436cd1e6/Cloud%20Guidelines%20%282025%29.pdf) |

PwC's overview of October 2026 still lists the revisions of AMLO-FINMA and circular 2016/7 as open. FINMA's publications of 8 October and 10 November 2026 settle both.

## 6. Numbers in the rules

| Subject | Value | Mark | Source |
|---|---|---|---|
| Fintech licence: maximum of public deposits | CHF 100 million; not invested, no interest | R | [FINMA](https://www.finma.ch/en/authorisation/fintech/) |
| Fintech licence: minimum capital | 3% of the deposits, at least CHF 300,000 | R | Banking Ordinance, article 17a; [FINMA guidelines of 24 April 2025](https://www.finma.ch/en/~/media/finma/dokumente/dokumentencenter/myfinma/1bewilligung/fintech/w_bewillligungfintech_20250424.pdf) for the procedure |
| Banking licence: minimum capital | CHF 10 million | R | Banking Ordinance, article 15 |
| Sandbox without a licence | Up to CHF 1 million of public deposits. Above it: tell FINMA within 10 days, apply within 30 days | R | Banking Ordinance, article 6 |
| Deposits "from the public" | More than twenty clients, or advertising for deposits | R | FINMA, same page |
| Prepaid means for goods and services, no licence | Up to CHF 3,000 per customer | R | FINMA, same page |
| Deposit insurance | CHF 100,000 per customer and bank. Not for fintech licence holders. Payout within 7 working days | R | [esisuisse](https://www.esisuisse.ch/en/protection-of-deposits/facts-and-figures) |
| Banks' maximum contribution to esisuisse | 1.6% of protected deposits; CHF 8.1 billion from 1 July 2026 to 30 June 2027 (protected deposits: CHF 506.3 billion on 31 December 2025) | R | esisuisse, same page |
| Report of a cyberattack to the NCSC | 24 hours after detection | P | |
| Record keeping under the AMLA | 10 years after the end of the relationship or the transaction | R | AMLA, article 7(3) |
| Interchange, Mastercard debit, Swiss card used in Switzerland | Settlement: 0.12% with the plastic card, at most 30 centimes from CHF 300. Can't be ended before 2033. Outside the settlement, agreed with COMCO's secretariat: phones and online at most 0.28% on average since 1 November 2025 | R | [COMCO, 16 May 2024](https://admin.ch/gov/en/start/documentation/media-releases.msg-id-101037.html), [PDF](https://www.newsd.admin.ch/newsd/message/attachments/87675.pdf) |
| Interchange, Visa debit, Swiss card used in Switzerland | At the till, also with a phone: at most 0.15% on average per year. Single sales: up to 0.20%, without a cap in francs; everyday spending (food shops, public transport and others) up to 0.12%, and only there at most 36 centimes from CHF 300. Online: 0.25% since 1 November 2025 (S5.5) | R; rates for single sales S | [COMCO, 24 July 2025](https://www.admin.ch/en/newnsb/TN62E0Z5SBWkDtlngfknQ); decision of 18 July 2025 |
| Interchange, Visa cards from the EEA in Swiss shops | Debit 0.2%, credit 0.44% | R | Same release |
| Interchange, consumer credit cards | 0.44% on average | S | [COMCO, 2014](https://admin.ch/gov/en/start/documentation/media-releases.msg-id-55663.html); G8.7 |

Check of the capital rule: a licence holder with CHF 8 million of deposits needs the minimum, because 3% would be CHF 240,000. With CHF 50 million it needs CHF 1.5 million. The two values meet at CHF 10 million.

## 7. Payment documents

| Document | Version | Valid | Mark | Text |
|---|---|---|---|---|
| **Implementation guidelines QR-bill** | 2.4, 24 February 2026 | From 14 November 2026. 2.3 stays valid until November 2027 | R | [PDF](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/ig-qr-bill-v2.4-en.pdf) |
| QR-bill, style guide; alternative procedures | | | R (addresses) | [Style guide](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/style-guide-qr-bill-en.pdf), [procedures](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/alternative-procedures-en.pdf) |
| **Swiss Payment Standards 2026**, credit transfer | 2.3, 20 February 2026, schema `pain.001.001.09` | From 14 November 2026 | R | [PDF](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-credit-transfer-sps-2026-en.pdf) |
| SPS 2026, business rules | 3.3, 20 February 2026 | Same release | R | [PDF](https://www.six-group.com/dam/download/banking-services/standardization/sps/business-rules-sps-2026-en.pdf) |
| SPS 2026, cash management (`camt`) | 2.3, 20 February 2026 | From 14 November 2026 | R | [PDF](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-cash-management-sps-2026-en.pdf) |
| SPS 2026, changes since 2025 | | | S | [PDF](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-delta-guide-sps2026-en.pdf) |
| SIC platform, release notes | Release 5.3, version 1.3 of 21 September 2026 | From 13 November 2026. The end of unstructured addresses was taken out of this release (R3 §2.2) | R | [PDF](https://www.six-group.com/dam/download/banking-services/standardization/sic-eurosic/5-3/sic-platform-releasenotes-2026-en.pdf) |
| All of them | | | R | [Download centre](https://www.six-group.com/en/products-services/banking-services/payment-standardization/downloads-faq/download-center.html) |
| SIC system: report and disclosure 2024 | September 2025 | | R | [PDF](https://www.snb.ch/public/asset/en/www-snb-ch/publications/sicsystem-disclosure/sicsystem-disclosure-all/sicsystem_disclosure_2024/publications0_en/sicsystem_disclosure_2024.en.pdf) |
| SNB, instruction sheet on admission to SIC and sight deposit accounts | November 2023 is the latest version seen | | S | [PDF](https://www.snb.ch/dam/jcr:76cdd7c1-828e-47eb-8d5f-d580fdc1881e/sicgiro_access_2023.en.pdf) |

### SIC: dates

| Date | Event | Mark |
|---|---|---|
| November 2023 | IP service starts on the new platform (SIC5) | R |
| 20 August 2024 | Larger banks must be reachable: over 100 institutions, more than 95% of customer payments | R |
| November 2026 | At the latest, every participant that is active in retail payments must be able to receive instant payments | R (duty) |
| 13 November 2026 | Planned move of the RTGS service to the new platform, with release 5.3 | R (plan) |
| November 2027 | Planned: RTGS service on seven days | S (plan) |
| End of 2027 | *Payment System Support Facility*: liquidity of the SNB at any hour | R (plan) |
| 31 December 2027 | Last day of euroSIC (R12) | S |

⚠️ No official report was found that the steps of November 2026 were completed. SIX's page says "end of 2026" for the duty; the SNB's report says November. Whether one bank can be reached today stands in the Bank Master, column "IP customer payments, CHF".

## 8. Registers and lists

| Question | Register | Keeper | Mark |
|---|---|---|---|
| Does this company have a licence? | [Authorised institutions, individuals and products](https://www.finma.ch/en/finma-public/authorised-institutions-individuals-and-products/). FINMA says the lists can lag behind | FINMA | S |
| Is there a warning? | [Warning list](https://www.finma.ch/en/finma-public/warnungen/warning-list/). Not complete | FINMA | S |
| Is this intermediary a member of an SRO? | [Links to the members' lists](https://www.finma.ch/en/finma-public/) | SROs | S |
| Does the company exist, and who signs? | [Zefix](https://www.zefix.admin.ch/en/search/entity/welcome), daily data, also as a REST API. Details in the cantonal registers | Federal Commercial Registry Office | S |
| What is its company number (*UID*)? | UID register, uid.admin.ch | Federal Statistical Office | N |
| Who owns it in the end? | [Transparency register](https://www.transpareg.admin.ch/en). Open to certain authorities and to persons under the AMLA, not to the public | Federal Department of Justice and Police | R |
| Which bank has this clearing number (*IID*), and is it reachable? | [Bank Master](https://www.six-group.com/en/products-services/banking-services/interbank-clearing/online-services/download-bank-master.html), also as [CSV without a login](https://api.six-group.com/api/epcd/bankmaster/v3/bankmaster_V3.csv) | SIX | R |
| On which days does SIC settle? | [Clearing days, CSV](https://api.six-group.com/api/epcd/clearingday/v1/calendar.csv), about four months ahead | SIX | R |
| Is this person sanctioned? | [Search and download](https://www.seco.admin.ch/en/searching-for-subjects-sanctions) | SECO | S |
| Is the consumer over-indebted? | Credit register ZEK and information office IKO; access for members | Associations of lenders | N |
| How is a suspicion reported? | [goAML](https://www.fedpol.admin.ch/en/entering-and-submitting): form or XML, at most 100 transactions per report | MROS | S |

## 9. Bills and consultations

| Project | State on 22 December 2026 | Mark | Text |
|---|---|---|---|
| **FinIA reform**: payment instrument institutions and crypto-institutions | Consultation closed on 6 February 2026. A dispatch to parliament was announced for the second half of 2026 at the earliest; none found. **Today the fintech licence applies** | R, S | [Fact sheet](https://www.sif.admin.ch/dam/en/sd-web/dUviLBIEgTjT/Faktenblatt%20Stablecoins%20EN.pdf) |
| FinMIA, partial revision | Consultation closed on 11 October 2024; expected 2027 or 2028. Would add a threshold for the authorisation of payment systems | P | |
| E-ID act | Accepted by the voters in September 2025; start announced for 1 December 2026. An official confirmation of the start wasn't found. The official site still wrote "will enable" when it was read | T; site R | [eid.admin.ch](https://www.eid.admin.ch/en) |
| Too-big-to-fail package | Capital for foreign units: dispatch of 22 April 2026, in parliament. The National Council's debate was moved from 16 December 2026 to the spring session of March 2027 (S7.11). Second part (liquidity, managers' responsibility, FINMA's tools): consultation closed on 19 November 2026, dispatch planned for 2027 | P | |
| Open finance | No legal duty; market solution | P | |
| Review of financial regulation | Report to the Federal Council by the end of 2027 | P | |

What the FinIA reform would change, compared with today:

| | Fintech licence today | Payment instrument institution, proposal |
|---|---|---|
| Limit of customers' funds | CHF 100 million | None |
| If the institution fails | Funds aren't privileged or insured | Customers' funds are kept apart from the bankrupt estate |
| Lending and interest | Not allowed | Not allowed |
| Stablecoins | FINMA practice | Swiss stablecoins only from these institutions, with a white paper |

## 10. Official documents worth reading

| Document | Use it for | Mark |
|---|---|---|
| [FINMA, fintech page](https://www.finma.ch/en/authorisation/fintech/) | First answer to "do I need a licence?" | R |
| [FINMA, types of authorisation](https://www.finma.ch/en/authorisation/types-of-licensing/) | All categories | S |
| [SIF, anti-money laundering](https://www.sif.admin.ch/en/anti-money-laundering-act-amla) | State of the law | R |
| [SIX, instant payments](https://www.six-group.com/en/products-services/banking-services/billing-and-payments/instant-payments.html) and [QR-bill](https://www.six-group.com/en/products-services/banking-services/payment-standardization/standards/qr-bill.html) | Documents, questions, contacts | R |
| [PwC, regulatory developments, October 2026](https://www.pwc.ch/en/publications/2026/pwc_overview_regulatory_developments_en_202610.pdf) | Quarterly list of all projects with dates. Not official | R |
| [SNB, survey on payment methods, 30 March 2026](https://www.snb.ch/en/publications/communication/press-releases/2026/pre_20260330) | How people pay | S |

## 11. Old names in documents

| If a text cites | Read today |
|---|---|
| AMLA without advisers for company structures and real estate | Revised AMLA since 1 October 2026 |
| CDB 20 | CDB 27 from 1 January 2027 |
| BIO-FINMA, IBO-FINMA, CISBO-FINMA | FINMA Insolvency Ordinance since 1 October 2025 |
| Circular 2008/21, operational risks | Circular 2023/1 |
| Circular 2008/7, outsourcing | Circular 2018/3 |
| QR-bill 2.2 with combined addresses | Structured addresses only since November 2025; guideline 2.4 |
| *SFBC* or *EBK* as the banking supervisor | FINMA |

## 12. When to look again

| Point | Look at | When |
|---|---|---|
| AMLO-FINMA and CDB 27 in force | FINMA, SwissBanking | 1 January 2027; end of the transition about 30 April 2027 |
| Capital for foreign units of the largest banks: National Council | Parliament | Spring session, March 2027 |
| Dispatch on the FinIA reform | SIF, Federal Council | Quarterly |
| SIC: completion of the steps of November 2026 | SNB report on 2025, SIX | Quarterly |
| QR-bill 2.3 ends; next SPS | SIX download centre | November 2027 |
| Contribution of the banks to esisuisse | esisuisse | 1 July each year |

## Sources

- R and P rows: the documents linked in sections 5, 7, 9 and 10. SNB report: chapter 5 for the legal basis, chapter 3 for participation and the date of November 2026.
- S rows: search results for the linked official pages. For the content of the change of AMLO-FINMA also [CMS](https://cms.law/en/che/legal-updates/switzerland-revises-finma-anti-money-laundering-ordinance-main-changes). For the SIC plan: [SIX, summit of June 2026](https://www.six-group.com/dam/download/banking-services/events/2026/billing-and-payments-summit-2026-de.pdf).
- E-ID: [Biometric Update, March 2026](https://www.biometricupdate.com/202603/swiss-e-id-delayed-to-december-renewed-focus-on-security-and-trustworthiness) and other press.
- Acts and ordinances marked R were read in the version named in the row, for S1.2, S7.1 to S7.7 and this page. A newer version may exist.
- The Consumer Credit Act, the Code of Obligations and the Embargo Act weren't opened. Their SR numbers are general knowledge.

Checked on 22 and 23 December 2026.
