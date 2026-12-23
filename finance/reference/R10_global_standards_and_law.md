# R10 — Global standards and law

> Who publishes which standard or law, which version is current, where the text is, and from which date it applies. The lessons of G4, G10, G17, G18 and G19 explain the content.

**Level:** reference · **Version:** 1, 23 December 2026 · **Used by:** G3, G4, G10, G12, G17, G18, G19, all projects

---

## 1. How to read the tables

| Mark | Meaning |
|---|---|
| **R** | The document or the publisher's page was read |
| **S** | Version, date and address come from search results that show the publisher's page. The page wasn't opened |
| **T** | The statement comes from a secondary source |
| **L** | Taken from the lesson named in the row, which lists its source |
| **N** | General knowledge. Confirm before you rely on it |

Many publishers block or time out automated access, so an S link may still need a check by hand. This page isn't legal advice.

**Three questions before you quote a standard:** which edition or version, from which date does *your partner* demand it, and who enforces it?

| Instrument | Example | Binding for a company? |
|---|---|---|
| EU regulation | DORA | Directly, in all EU countries |
| EU directive | PSD2 | Through national law |
| Law of one country | Regulation E in the US | In that country |
| Technical standard of an authority | RTS on strong authentication | Directly in the EU |
| International standard of authorities | FATF Recommendations, PFMI | No; states put it into their rules |
| ISO standard | ISO 20022 | Only if a contract, scheme or law refers to it |
| Industry standard | PCI DSS, EMV | By contract with schemes and acquirers |
| Scheme rulebook | SCT Inst | By adherence |

## 2. ISO standards

| Standard | Subject | Current edition | State | Register or list | Mark |
|---|---|---|---|---|---|
| [ISO 4217](https://committee.iso.org/standard/64758.html) | Currency codes | 2015, 8th | Confirmed 2021; under review since January 2026 | SIX keeps the lists. Amendment 180 (`BGN` ends) is the last one seen | S |
| [ISO 3166-1](https://www.iso.org/standard/72482.html) | Country codes | 2020, 4th | Confirmed 2025 | ISO | S |
| [ISO 9362](https://www.iso.org/standard/84108.html) | BIC | 2022 | | Swift | S |
| [ISO 13616-1](https://www.iso.org/standard/81090.html) | IBAN structure | 2020 | Confirmed January 2026 | Swift, register of national formats | S |
| ISO 17442-1 | LEI | 2020 | Confirmed | [GLEIF](https://www.gleif.org/en/lei-data/gleif-api) | S |
| [ISO 11649](https://www.iso.org/standard/50649.html) | Creditor reference `RF` | 2009 | Confirmed 2025 | None | S |
| [ISO/IEC 7812-1](https://www.iso.org/standard/70484.html) | Card numbers | 2017, 5th | Confirmed | Registration authority | S |
| [ISO 18245](https://www.iso.org/standard/79450.html) | Merchant category codes | 2023 | | Maintenance agency | S |
| [ISO 8583](https://www.iso.org/standard/79451.html) | Card messages | 2023 | Networks use dialects of older editions (G9.2) | | S |
| [ISO 20022-1](https://www.iso.org/standard/84854.html) | Method for financial messages | April 2026, 3rd | | [Message catalogue](https://www.iso20022.org/iso-20022-message-definitions), free | S |
| [ISO 9564-1](https://www.iso.org/standard/68669.html) | PIN handling | 2017, 4th | Confirmed 2023; a new edition is in work | | S |
| ISO 11568 | Key management | Not confirmed | | | N |
| ISO/IEC 14443 | Contactless cards | Not confirmed | | | N |
| ISO/IEC 27001 | Information security management | 2022 | | | N |
| ISO 22301 | Business continuity | 2019 | | | N |

R6 explains the identifiers, R12 the currencies, R3 the messages. A message version, for example `pacs.008.001.08`, is independent of the edition of ISO 20022-1.

**Yearly rhythm of ISO 20022:** change requests until 1 June, publication in April or May of the next year ([process](https://www.iso20022.org/iso-20022-standard-maintenance-process), R). External code sets change every quarter.

## 3. Card technology: EMVCo

| Specification | Version | Date | Mark |
|---|---|---|---|
| Contact chip, Books 1 to 4 | 4.4 | October 2022 | S, L G10.2 |
| Contactless: entry point and several kernels | 2.12 | 6 July 2026 | S, L G10.3 |
| Contactless: common kernel C-8 | 1.2 | 6 July 2026 | S, L G10.3 |
| 3-D Secure, protocol and core functions | 2.3.1.1 | Draft 2.4 was open for comments until 1 July 2026; no final text found | S, L G10.5 |
| Payment tokenisation, technical framework | 2.4 | 9 July 2026 | S, L G10.6 |
| QR code, merchant-presented | 1.1 | 27 November 2020 | S |
| QR code, consumer-presented | 1.1 | 27 November 2020 | S |

Text, free: [specifications](https://www.emvco.com/specifications/), [QR codes](https://www.emvco.com/emv-technologies/qr-codes/), [drafts for comment](https://www.emvco.com/public-review/). EMVCo's newsletter for the first quarter of 2023 also mentions version 4.4 of the chip books, so a source may date it 2023.

## 4. Security of card data: PCI SSC

| Standard | Object | Version | Date and transition | Mark |
|---|---|---|---|---|
| **PCI DSS** | Organisations with card data | 4.0.1 | Requirements once marked as future apply since 31 March 2025. Comments for the next version were collected in June and July 2026 | S, L G10.7 |
| **PTS POI** | Terminals | 7.0 | 29 May 2025. Approvals of version 5 expire on 30 April 2027, of version 6 in April 2032. Version 7: new approvals until June 2029, expiry in April 2035 | S, L G10.8 |
| **PTS HSM** | Hardware security modules | 5.0, after 4.0 | Date not confirmed | S |
| **PCI PIN** | PIN and its keys | 3.1 | No newer one found | S, L G10.4 |
| **KMO**, *Key Management and Operations* | Keys in general | 1.0 | 2026. Collects the key-management rules of several standards, beginning with PCI PIN and P2PE. No end date for PCI PIN has been set | S, L G10.4 |
| **P2PE** | Encryption from terminal to decryption | **3.2** | 30 June 2025. Obligatory for new submissions since 1 January 2026; solutions listed under 3.0 or 3.1 aren't affected | S |
| **MPoC** | Phones as terminals | 1.1 | November 2024. The older SPoC and CPoC take no new submissions after 31 October 2026 | S, L G10.3 |
| **Secure Software Standard** | Payment software | 2.0 | January 2026 | S |
| **Secure SLC** | Development process | 2.0 | Twelve months of transition from 1.1 once the training exists | S |
| **Card Production and Provisioning** | Factories for cards and tokens | Not confirmed | | S |
| **PCI 3DS Core** | Systems for 3-D Secure | Not confirmed | | S |

Text: [document library](https://www.pcisecuritystandards.org/document_library/), [blog with announcements](https://blog.pcisecuritystandards.org/), [P2PE 3.2](https://blog.pcisecuritystandards.org/pci-ssc-releases-version-3-2-of-the-pci-point-to-point-encryption-p2pe-standard), [PTS HSM 5.0](https://blog.pcisecuritystandards.org/pci-ssc-publishes-pci-pts-hsm-v5.0), [Secure Software 2.0](https://blog.pcisecuritystandards.org/pci-ssc-releases-version-2.0-of-the-pci-secure-software-standard).

## 5. Authentication, interfaces and cryptography

| Standard | Publisher | Version | Mark | Text |
|---|---|---|---|---|
| WebAuthn (passkeys) | W3C | Level 3, Recommendation of 25 August 2026 | S, L G12.12 | [News](https://www.w3.org/news/2026/web-authentication-an-api-for-accessing-public-key-credentials-level-3-is-now-a-w3c-recommendation/) |
| CTAP, UAF, U2F | FIDO Alliance | Versions not checked | S | [Specifications](https://fidoalliance.org/specifications/) |
| Secure Payment Confirmation | W3C | Not a Recommendation yet | S, L G12.12 | [Draft](https://www.w3.org/TR/secure-payment-confirmation/) |
| **FAPI 2.0** Security Profile | OpenID Foundation | Final, February 2025 | S | [Text](https://openid.net/specs/fapi-security-profile-2_0-final.html) |
| FAPI 2.0 Message Signing | OpenID Foundation | Announced as final for 2025; not confirmed | S | [Specifications](https://openid.net/wg/fapi/specifications/) |
| UK Open Banking Standard | Open Banking Limited | 4.0.1, March 2026 | S | [Text](https://standards.openbanking.org.uk/api-specifications/latest/) |
| Berlin Group, NextGenPSD2 and openFinance | The Berlin Group | Not confirmed | N | berlin-group.org |
| Digital identity: authentication | NIST | SP 800-63B-4 | L G12.12 | [Text](https://pages.nist.gov/800-63-4/sp800-63b.html) |
| Triple DES | NIST | Not allowed for new encryption since the end of 2023; card systems still use it widely | L G10.4 | [News](https://csrc.nist.gov/news/2023/nist-to-withdraw-sp-800-67-rev-2) |
| **EBICS** | EBICS society | 3.0.2. A Swiss bank announced the end of version 2.5 for 13 November 2026 | S, L G17.3 | [News](https://www.ebics.org/en/current-topics/technical-news) |

## 6. Rulebooks for account payments

| Rulebook | Publisher | Version | From | Mark |
|---|---|---|---|---|
| SCT, SEPA credit transfer | European Payments Council (EPC) | 2025, version 1.2 | Autumn 2026 | S, L G19.3 |
| SCT Inst, instant | EPC | [2025, version 1.2](https://www.europeanpaymentscouncil.eu/sites/default/files/kb/file/2026-09/EPC004-16%202025%20SCT%20Instant%20Rulebook%20v1.2.pdf) | Autumn 2026 | R (part) |
| SDD Core, direct debit | EPC | [2025, version 1.2](https://www.europeanpaymentscouncil.eu/document-library/rulebooks/2025-sepa-direct-debit-core-rulebook-version-1-2) | 30 September 2026 | S, L G6.5 |
| Request to pay (SRTP) | EPC | [4.0](https://www.europeanpaymentscouncil.eu/what-we-do/other-schemes/sepa-request-pay) | October 2025 | S, L G6.9 |
| Verification of payee (VOP) | EPC | [Page](https://www.europeanpaymentscouncil.eu/what-we-do/other-schemes/verification-payee), version not checked | October 2025 | S |
| Next regular edition of the EPC rulebooks | EPC | | Third quarter of 2028 at the earliest. The end of free-text addresses in SEPA, planned for November 2026, was postponed ([EPC, 10 September 2026](https://www.europeanpaymentscouncil.eu/news-insights/news/epc-delays-address-format-migration-timeline)) | S; address R, L G19.3 |
| Nacha Operating Rules | Nacha | New book each year; sold | Same Day ACH limit of USD 10 million from [17 September 2027](https://www.nacha.org/rules/increasing-same-day-ach-dollar-limit-10-million-0) | R (limit), L G19.3 |
| CBPR+, ISO 20022 across borders | Swift | Yearly release | MT for payments between banks ended on 22 November 2025. The payment changes of November 2026, among them the end of free-text addresses, were [deferred](https://www.swift.com/insights/news/swift-accepts-community-request-extend-structured-address-migration-iso-20022-payment-messages) | R |

National systems have their own rulebooks: R8 for Bre-B, R9 for SIC.

## 7. Global standard setters

| Document | Publisher | Date | Subject | Mark | Text |
|---|---|---|---|---|---|
| **PFMI**, Principles for financial market infrastructures | CPMI and IOSCO | April 2012 | 24 principles, 5 responsibilities of authorities | R (part) | [PDF](https://www.bis.org/cpmi/publ/d101a.pdf) |
| **Basel Framework** | Basel Committee | Consolidated, kept current online | Capital, liquidity, exposures | N | [Framework](https://www.bis.org/basel_framework/) |
| Principles for operational risk | Basel Committee | Revision of 2021 | Twelve principles | S | [Summary](https://www.bis.org/fsi/fsisummaries/psmor.pdf) |
| **FATF Recommendations** | FATF | Last change June 2026 (Recommendation 6, humanitarian exceptions) | Money laundering, terrorism, proliferation | S | [Page](https://www.fatf-gafi.org/en/publications/Fatfrecommendations/Fatf-recommendations.html) |
| Recommendation 16, payment transparency | FATF | Agreed June 2025; countries ready by the end of 2030. Draft guidance of June 2026, no final text found | Payer and payee data | S | [Update](https://www.fatf-gafi.org/en/publications/Fatfrecommendations/update-Recommendation-16-payment-transparency-june-2025.html) |
| Lists of countries | FATF | 30 October 2026. "Call for action": North Korea, Iran, Myanmar. The other list changes at each meeting | Extra checks | S | [Lists](https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html) |
| Cross-border payments: targets and progress | FSB | Report for 2026, 16 November 2026 | Cost, speed, access, transparency | R (part) | [PDF](https://www.fsb.org/uploads/P161126.pdf) |
| Questionnaire and guidance for correspondent banks | Wolfsberg Group, a group of banks | | Due diligence between banks | S | [Resources](https://wolfsberg-group.org/resources) |

FATF meets several times a year. A country list belongs in a table with dates, never in code (G18.2).

## 8. European Union

### Payments

| Rule | Number | Subject | State on 22 December 2026 | Mark | Text |
|---|---|---|---|---|---|
| **PSD2** | Directive (EU) 2015/2366 | Payment services, licences, liability, access to accounts | Applies until the new law does | S | [EUR-Lex](https://eur-lex.europa.eu/eli/dir/2015/2366/oj) |
| RTS on strong authentication | Delegated Regulation (EU) 2018/389 | Two factors, exemptions, interfaces | Applies | S | [EUR-Lex](https://eur-lex.europa.eu/eli/reg_del/2018/389/oj) |
| **PSR and PSD3** | Numbers not found | Successors of PSD2 and the e-money directive | **Adopted, not in application.** Parliament approved on 15 December 2026. Publication in the Official Journal not confirmed; one law firm expects January 2027 | R (law firm), S | [Stibbe](https://www.stibbe.com/publications-and-insights/what-changes-now-that-the-european-parliament-has-adopted-psd3-and-the), [Parliament](https://www.europarl.europa.eu/news/en/press-room/20261210IPR49330/new-eu-payment-rules-for-better-protection-against-fraud-and-hidden-fees) |
| E-money directive | 2009/110/EC | E-money, redemption, issuers | Applies until the new law does | S | [EUR-Lex](https://eur-lex.europa.eu/eli/dir/2009/110/oj/eng) |
| **Instant Payments Regulation** | (EU) 2024/886 | Duty to offer instant transfers in euro, check of the payee's name, price | Euro area: receiving since January 2025, sending and name check since 9 October 2025. Later dates for countries outside the euro and for non-banks | S; dates in part N | [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/886/oj) |
| SEPA regulation | (EU) No 260/2012 | Technical rules for euro transfers and direct debits | Applies | N | |
| **Interchange regulation** | (EU) 2015/751 | Caps of 0.2% debit and 0.3% credit for consumer cards | Applies | S | [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2015/751/oj/eng) |
| Cross-border payments | (EU) 2021/1230 | Equal prices for euro payments, display of currency mark-ups | Applies | S | [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2021/1230/oj/eng) |
| Settlement finality | 98/26/EC | Orders in a system survive an insolvency | Applies | S | [EUR-Lex](https://eur-lex.europa.eu/eli/dir/1998/26/oj/eng) |
| Consumer credit | (EU) 2023/2225 | Loans, ability to repay | Applies since 20 November 2026; the directive of 2008 is repealed | S | [EUR-Lex](https://eur-lex.europa.eu/legal-content/EN/ALL/?uri=CELEX:32023L2225) |
| Deposit protection, reform | (EU) 2026/804 | Covers client funds of payment institutions at banks | From 11 May 2028 | R (part), L G16.7 | [EUR-Lex](https://eur-lex.europa.eu/eli/dir/2026/804/oj/eng/pdf) |

What the reports say about the new payment law: entry into force 20 days after publication; the PSR applies 21 months later, and countries have the same time to put PSD3 into national law. The name check for all transfers applies after 27 months. Existing payment and e-money institutions may continue for up to 27 months and must show in that time that they fulfil the new rules. With publication in January 2027 the PSR would apply in the last quarter of 2028; Stibbe writes "late 2028 or early 2029". This date is *inferred*. G18.13 has the content.

### Money laundering

| Rule | Number | State | Mark | Text |
|---|---|---|---|---|
| Transfer of funds, "travel rule" | (EU) 2023/1113 | Applies since 30 December 2024 | S, L G7.7 | [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2023/1113/oj/eng) |
| **AMLR**, one rulebook | (EU) 2024/1624 | From **10 July 2027**; football clubs and agents from 10 July 2029 | S | [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1624/oj/eng) |
| Sixth directive | (EU) 2024/1640 | National law by 10 July 2027; parts on registers of owners by 10 July 2026, on linked account registers by 10 July 2029 | S | [EUR-Lex](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32024L1640) |
| **AMLA**, the authority | (EU) 2024/1620 | Exists and writes technical standards | S | [amla.europa.eu](https://www.amla.europa.eu/) |

⚠️ AMLA has two meanings in this curriculum: the EU's authority, and the Swiss Anti-Money Laundering Act (R9).

### Technology, data, crypto-assets

| Rule | Number | State | Mark | Text |
|---|---|---|---|---|
| **DORA**, digital operational resilience | (EU) 2022/2554 | Applies since 17 January 2025 | S, L R14 | [Summary](https://eur-lex.europa.eu/EN/legal-content/summary/digital-operational-resilience-for-the-financial-sector.html) |
| Incident reports under DORA | Delegated Regulation (EU) 2025/301 | Time limits in article 5 | L G12.13 | [EUR-Lex](https://eur-lex.europa.eu/eli/reg_del/2025/301/oj/eng) |
| **GDPR**, personal data | (EU) 2016/679 | Applies since 25 May 2018 | N | |
| **MiCA**, crypto-assets | (EU) 2023/1114 | Tokens with a reference value since 30 June 2024, the rest since 30 December 2024. National transition ended on **1 July 2026** | S | [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2023/1114/oj/eng), [ESMA](https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica) |
| **FiDA**, access to financial data | Proposal of 2023 | **Not law.** The Commission announced on 4 November 2026, in its work programme for 2027, that it plans to withdraw the proposal. The withdrawal itself isn't final | S, L G18.13 | [Work programme](https://commission.europa.eu/strategy-and-policy/strategy-documents/commission-work-programme/commission-work-programme-2027_en), older [Council paper](https://data.consilium.europa.eu/doc/document/WK-5041-2026-INIT/en/pdf) |

**Who to ask:** [EBA questions and answers](https://www.eba.europa.eu/single-rule-book-qa) for single points, and the [EBA register](https://www.eba.europa.eu/risk-and-data-analysis/data/registers/payment-institutions-register) for licensed payment and e-money institutions.

## 9. United Kingdom

| Rule | Subject | State | Mark | Text |
|---|---|---|---|---|
| Payment Services Regulations 2017 | National version of PSD2 | Apply | N | legislation.gov.uk |
| Electronic Money Regulations 2011 | E-money institutions | Apply | N | legislation.gov.uk |
| FCA rules on safeguarding, PS25/12 | Daily reconciliation, monthly reports, audits | Since 7 May 2026 | R, L G14.8 | [FCA](https://www.fca.org.uk/publications/policy-statements/ps25-12-changes-safeguarding-regime-payments-and-e-money-firms) |
| Reimbursement of deceived payers | Transfers by Faster Payments and CHAPS | In force; details in the lesson | L G6.13 | [PSR](https://www.psr.org.uk/information-for-consumers/app-fraud-reimbursement-protections/) |

⚠️ "PSR" has three meanings: the EU regulation in section 8, the UK regulations of 2017, and the UK's Payment Systems Regulator.

## 10. United States

| Rule | Subject | State | Mark | Text |
|---|---|---|---|---|
| Regulation E, 12 CFR 1005 | Electronic transfers of consumers: errors, liability | Applies | S, L G18.6 | [CFPB](https://www.consumerfinance.gov/rules-policy/regulations/1005/) |
| Regulation Z, 12 CFR 1026 | Consumer credit and credit cards | Applies | S, L G11.1 | [CFPB](https://www.consumerfinance.gov/rules-policy/regulations/1026/) |
| Regulation II, 12 CFR 235 | Debit interchange, routing | The cap is in dispute in court; G8.7 has the state | L G8.7 | |
| Regulation CC, 12 CFR 229 | Cheques, availability of funds | Applies | L G6.2 | [Cornell](https://www.law.cornell.edu/cfr/text/12/229.31) |
| Uniform Commercial Code, article 4A | Transfers between companies and banks | State law | N | |
| Bank Secrecy Act, 31 CFR chapter X | Anti-money laundering; registration of money services businesses | Applies | L G18.2 | [FinCEN](https://www.fincen.gov/resources/money-services-business-msb-registration) |
| Money transmitter licences | One licence per state | State law; G18.10 compares licences | N | |
| **GENIUS Act**, July 2025 | Payment stablecoins | Rules of the authorities in work | L G1.3 | [OCC](https://occ.gov/news-issuances/bulletins/2026/bulletin-2026-3.html) |
| OFAC sanctions | Lists, 50% rule for owned companies | Change without notice | S, L G18.3 | [OFAC](https://ofac.treasury.gov/faqs/topic/1521) |

## 11. Calendar of known dates

| Date | Event | Section |
|---|---|---|
| 1 January 2027 | Swiss AMLO-FINMA and CDB 27 in force | R9 |
| 30 April 2027 | Approvals of terminals under PTS POI 5 expire | 4 |
| 10 July 2027 | EU: AMLR applies, directive in national law | 8 |
| 17 September 2027 | Nacha: Same Day ACH up to USD 10 million | 6 |
| 11 May 2028 | EU: deposit protection reaches client funds | 8 |
| Third quarter of 2028, at the earliest | New EPC rulebooks | 6 |
| Late 2028 or early 2029, inferred | EU: PSR applies | 8 |
| End of 2030 | FATF: changes of Recommendation 16 in place | 7 |

## 12. A table for your own project

Versions change while a project runs. Keep one row per standard that your system depends on:

| Column | Example |
|---|---|
| Standard and version | Swiss QR-bill 2.4 |
| Why we depend on it | Invoices with payment part |
| Valid from, valid until | 14 November 2026, open; 2.3 until November 2027 |
| Where the version sits in our system | Parser module `qrbill`, configuration `spec_version` |
| Who reads the announcements | A named person |
| Last checked | 22 December 2026 |

## Sources

- Every version has its publisher's page in its section. For PSD3 and the PSR: [Stibbe](https://www.stibbe.com/publications-and-insights/what-changes-now-that-the-european-parliament-has-adopted-psd3-and-the), 15 December 2026, read directly, and [Forvis Mazars](https://www.forvismazars.com/lu/en/insights/our-publications2/articles/psd3-and-psr-eu-payments-framework), search result.
- Read directly: the PFMI (part), the maintenance process of ISO 20022, Swift's news of 27 August 2026, the EPC's news of 10 September 2026, Nacha's rule on the Same Day ACH limit, the FCA's page on PS25/12, the FSB's report for 2026 (part), Directive (EU) 2026/804 (part). Everything marked S rests on search results: open the page before you quote a version.
- The dates of the Instant Payments Regulation for receiving, the GDPR's date, the SEPA regulation and the UK and US rules marked N are general knowledge.

Checked on 22 and 23 December 2026.
