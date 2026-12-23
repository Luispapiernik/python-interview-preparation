# R8 — Colombia

> Authorities, rules with their dates, registers and official documents for payments and finance in Colombia. Look up the text here; the lessons of Domain 2 explain it.

**Level:** reference · **Version:** 1, 23 December 2026 · **Used by:** C1 to C8, B11, B14

---

## 1. How to read the tables

Every row has a mark that says how far the statement and its link were checked on 22 and 23 December 2026.

| Mark | Meaning |
|---|---|
| **R** | The document or the official page was opened and read, completely or in the part used here |
| **S** | Title, address and statement come from search results that show the official page. The page wasn't opened |
| **T** | Same as S, but the statement comes from a secondary source, such as a law firm |
| **N** | Named from general knowledge. Open the official text before you rely on it |

Some official sites block or time out automated access, so an S link may still need a check by hand. Rules change by amendment: `Decree 2555 of 2010` is always meant *as amended*. This page isn't legal advice, and a lawyer in Colombia must confirm any licence question.

| Kind of rule | Who issues it | Can be changed by |
|---|---|---|
| *Ley* (law) | Congress | A later law |
| *Decreto* (decree) | Government, here the finance ministry | A later decree |
| *Resolución Externa* | Board of the central bank (*Junta Directiva*) | A later resolution of the board |
| *Circular Reglamentaria Externa* | Central bank, regulation below a resolution | A new version of the circular |
| *Circular Externa Operativa y de Servicios* | Central bank, conditions of its own services | A new version |
| *Circular Externa* | A superintendency, instruction to the entities it supervises | A later circular |
| *Carta Circular* | A superintendency, information or a small instruction | |

C7.1 explains the hierarchy.

## 2. Authorities and other bodies

| Body | Short | Role in one line | Doesn't | Website | Lesson |
|---|---|---|---|---|---|
| *Banco de la República* | BanRep | Central bank; operates CUD, CENIT, DCV, DICE and MOL; regulates instant payments | Supervise single institutions | [banrep.gov.co](https://www.banrep.gov.co/es) | C1.2 to C1.4 |
| *Ministerio de Hacienda y Crédito Público* | MHCP | Drafts and signs the financial decrees | Supervise | [minhacienda.gov.co](https://www.minhacienda.gov.co/) | C1.6 |
| *Unidad de Regulación Financiera* | URF | Writes the drafts and studies behind the decrees; secretary of the National Payments Council | Issue rules itself | [urf.gov.co](https://www.urf.gov.co/) | C1.6 |
| *Superintendencia Financiera de Colombia* | SFC | Licenses and supervises banks, SEDPE, system operators, insurers, markets | Supervise ordinary companies | [superfinanciera.gov.co](https://www.superfinanciera.gov.co/) | C1.5 |
| *Superintendencia de la Economía Solidaria* | Supersolidaria | Supervises cooperatives outside the SFC | | supersolidaria.gov.co | C1.6 |
| *Superintendencia de Sociedades* | Supersociedades | Supervises companies; anti-laundering rules for the non-financial sector | | [supersociedades.gov.co](https://www.supersociedades.gov.co/) | C7.3 |
| *Superintendencia de Industria y Comercio* | SIC ⚠️ | Consumers, personal data, competition | Run a payment system: the Swiss SIC is something else | [sic.gov.co](https://www.sic.gov.co/) | C7.5, C7.6 |
| *Fondo de Garantías de Instituciones Financieras* | Fogafín | Deposit insurance for banks, financing companies, finance corporations and SEDPE | Insure cooperatives | [fogafin.gov.co](https://www.fogafin.gov.co/) | C1.6 |
| *Fondo de Garantías de Entidades Cooperativas* | Fogacoop | The same for registered cooperatives | | fogacoop.gov.co | C1.6 |
| *Unidad de Información y Análisis Financiero* | UIAF | Financial intelligence unit; receives suspicion reports (*ROS*) | Supervise or prosecute | [uiaf.gov.co](https://www.uiaf.gov.co/) | C7.3 |
| *Dirección de Impuestos y Aduanas Nacionales* | DIAN | Taxes, tax number (*NIT*), electronic invoices | | dian.gov.co | C8.2 |
| *Consejo Nacional de Pagos* | | Advisory council on payments since Decree 1069 of 2025 | Decide | Secretary: URF | C7.2 |
| *Comité de Interoperabilidad de Pagos Inmediatos* | CIPI | Advisory committee of Bre-B | Decide | Secretary: BanRep | C3.2 |

Marks: BanRep, URF, SFC and the two advisory bodies **R**; Fogafín, Supersociedades, SIC and UIAF **S**; the rest **N**.

### Infrastructures

| System | Kind | Operator | Rulebook |
|---|---|---|---|
| **CUD** (*Sistema de Cuentas de Depósito*) | Large value, central-bank accounts | BanRep | DSP-158; accounts in DSP-157; prices in DSP-272 |
| **CENIT** | Batch clearing house | BanRep | DSP-152 |
| **CEDEC** | Cheques | BanRep | See the [service page](https://www.banrep.gov.co/es/sistemas-pago/compensacion-cheques-cedec-ccsd) |
| **ACH Colombia** | Batch clearing house; also PSE and Transfiya | ACH Colombia | The operator's own *reglamento* |
| Card clearing | Redeban, Credibanco, Visa Colombia Support Services, Mastercard Colombia Administradora | One company each | Own *reglamento*; C2.1, C4.2 |
| **DICE** | Central directory of Bre-B keys | BanRep | DSP-470 |
| **MOL** | Settlement of Bre-B payments | BanRep | DSP-471 |
| Instant systems (*SPBVI*) | Transfiya, Entrecuentas, Credibanco, Servibanca, Visionamos, Gou Payments | One company each | Own *reglamento* under DSP-465. Drixi, the central bank's own system: start not confirmed |
| **DCV**, **SEN** | Depository and trading of government securities | BanRep | Own circulars |
| **Deceval**, **CRCC** | Depository for other securities; central counterparty | Private companies | C1.9 |

Marks: names of the rulebooks for CUD, accounts, prices, DICE and MOL **R** (cited in DSP-471); DSP-152 **R** (manual and list of return codes); start of Gou Payments in May 2026 **S**. C3.3 has the list of instant systems.

## 3. The base laws

| Rule | Date | Content for payments | Mark | Text |
|---|---|---|---|---|
| *Constitución Política* | 1991 | Articles 371 to 373: central bank and its board | N | [Función Pública](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4125) |
| Ley 31 | 1992 | Statute of the central bank | R | [i=68762](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=68762) |
| Decreto 663, *Estatuto Orgánico del Sistema Financiero* (EOSF) | 1993 | Kinds of financial institution, their business, the SFC's powers | R | [i=1348](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=1348) |
| Decreto 1746 | 1991 | Fines of the exchange regime, cases of the Supersociedades: up to 200% of the violation (C6.7) | S | |
| Ley 526 | 1999 | Created the UIAF | N | |
| Ley 964 | 8 July 2005 | Securities market | R | [i=22412](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=22412) |
| Ley 1266 | 2008 | Financial and credit data (*habeas data*) | S | [i=34488](https://funcionpublica.gov.co/eva/gestornormativo/norma.php?i=34488) |
| Decreto 4334 | 2008 | Intervention against illegal deposit-taking | N | |
| Ley 1328 | 15 July 2009 | Rights of the financial consumer | R | [i=36841](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=36841) |
| **Decreto 2555** | 2010 | The single decree of the financial sector (section 4) | R | [i=40032](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=40032) |
| Decreto Ley 2245 | 2011 | Fines of the exchange regime, cases of the DIAN: 100% of the amount paid outside the obligatory channel (C6.7) | S | |
| Ley 1480, *Estatuto del Consumidor* | 12 October 2011 | Article 51: *reversión del pago* for electronic purchases: fraud, operation not requested, product not received, wrong or defective. The customer has 5 working days for the complaint to the seller and the notice to the issuer | R | [PDF i=44306](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=44306) |
| Ley 1581 | 2012 | Personal data; article 25: register of databases | S | [i=49981](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981) |
| **Ley 1735** | 2014 | SEDPE: deposits and payments, no lending, obligatory registration with Fogafín. Original minimum capital COP 5,846 million, adjusted each year to inflation | R | [i=59835](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=59835) |
| Decreto 1491 | 2015 | SEDPE: leverage ratio of at least 2% | R | [i=65311](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=65311) |
| Decreto 587 | 2016 | Procedure for the *reversión del pago*, now in Decree 1074 of 2015. Not for payments in person | S | [i=69037](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=69037) |
| Ley 2157 | 2021 | Changes Ley 1266: negative credit data | S | [PDF i=173246](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=173246) |
| **Ley 2294**, article 104 | 2023 | Instant payment systems must interoperate; the central bank's board writes the rules | R | Full article in the [technical paper on Bre-B](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/publicaciones/archivos/documento-tecnico-bre-b-febrero-2026.pdf) |
| Ley 2294, article 313 | 2023 | Created the *Unidad de Valor Básico* (UVB) | R | [Resolution for 2026](https://cijuf.org.co/node/28793) |
| **Ley 2573**, statutory law | 19 May 2026, in force 19 November 2026 | Victims of impersonation (*suplantación*): collection stops at once, copies of the documents, deadlines for the answer (C7.4) | S | [MinTIC](https://normograma.mintic.gov.co/mintic/compilacion/docs/ley_2573_2026.htm) |

**Units in rules.** UVB: COP 11,552 for 2025 and COP 12,110 for 2026 (Resolution 3488, signed on 31 December 2025). It follows consumer prices without food and regulated prices. The finance ministry publishes the next value before 1 January; none for 2027 was found on 23 December 2026. UVT, the tax unit: COP 52,374 for 2026 (general knowledge, see R12). Monthly minimum wage 2026: COP 1,750,905 (C4.5). R12 lists operating values.

## 4. Decree 2555 of 2010: where payments are

### Part 2, book 17: low-value payments

Book name since Decree 1069 of 2025: *Normas aplicables a los sistemas de pago de bajo valor y a las órdenes de pago y transferencias de fondos*.

| Title | Articles | Subject | From |
|---|---|---|---|
| 1 | 2.17.1.1.1 to 2.17.1.1.5 | 29 definitions, principles, free access, card brands | Decree 1692 of 2020; numbers 26 and 27 from Decree 1297 of 2022, 28 and 29 from Decree 1069 of 2025 |
| 2 | 2.17.2.1.1 to 2.17.2.1.19 | System operators (EASPBV): authorisation, duties, access committee, interchange, *reglamento*, finality | Decree 1692 |
| 3 | 2.17.3.1.1 to 2.17.3.1.6 | Acquiring; register of unsupervised acquirers | Decree 1692, changed by 1069 |
| 4 | 2.17.4.1.1 to 2.17.4.1.5 | Payment initiation | Decree 1297; last paragraph of 2.17.4.1.3 changed by Decree 368 of 2026 |
| 5 | 2.17.5.1.1 to 2.17.5.1.6 | Instant orders, orders inside one institution, availability | Decree 1069 |
| 6 | 2.17.6.1.1 to 2.17.6.1.5 | National Payments Council | Decree 1069 |
| 7 | 2.17.7.1.1 | Bilateral schemes outside the systems | Decree 1069 |

### Definitions that other rules quote (article 2.17.1.1.1)

| No. | Term | Meaning, shortened |
|---|---|---|
| 1, 2 | *Adquirencia*, *adquirente* | Bringing merchants into the system, giving them access technology, processing their orders, paying them out |
| 3 | *Agregador* | Service provider of the acquirer that brings in merchants and collects their funds on their behalf |
| 7 | *Entidad administradora* (EASPBV) | Clears and settles; supervised by the SFC |
| 8, 9 | *Entidad emisora*, *entidad receptora* | Institution of the payer; institution where the payee has the account |
| 10 | *Franquiciador* | Owner of a card brand |
| 18, 19 | *Procesador adquirente*, *procesador emisor* | Processors of each side |
| 20 | *Proveedor de servicios de pago* | Does one or more functions by delegation of the acquirer or issuer. Includes 3, 18 and 19 |
| 21 | *Sistema de pago* | Counts as one only with three or more participants that are supervised by the SFC or are savings and credit cooperatives registered with Fogacoop |
| 23 | *Tarifa de intercambio* | Interchange |
| 26, 27 | *Iniciación de pagos*, *iniciador* | A third party sends the order with the payer's authorisation |
| 28, 29 | Orders *interentidad*, *intra-entidad* | Payer's and payee's institutions differ; or are the same |

### Other books

| Place | Subject | From |
|---|---|---|
| Part 2, book 35, title 8 | Open finance system; chapter 8: portability of credit | Decree 368 of 2026, replacing Decree 1297's text; chapter 8 from Decree 977 of 2026 |
| Part 2, book 35, title 9 | Digital ecosystems, offering third parties' products | Decree 1297 of 2022 |
| Part 2, book 35, title 10 | Repealed by Decree 368 | |

Mark of this section: **R** for Decrees 1692, 1297 and 368; Decree 1069 was read in a scanned copy with gaps and compared with a law firm's note.

## 5. Decrees since 2020, with their deadlines

| Decree | Date | What it does | Mark | Text |
|---|---|---|---|---|
| 222 | 2020 | Correspondents, low-amount deposits, low-amount credit | S | [i=106654](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=106654) |
| 1459 | 2022 | Low-amount *consumer* credit: at most 106 UVT, COP 5,551,644 in 2026 (C6.2) | S | |
| 1234 | 2020 | Regulatory sandbox (*espacio controlado de prueba*); certificate for at most two years | S | [i=142005](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=142005) |
| **1692** | 18 December 2020 | Low-value systems: separates acquiring from operating a system; opens acquiring to unsupervised companies | R | [i=153787](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=153787) |
| **1297** | 25 July 2022 | Payment initiation; first, voluntary open finance | R | [i=190426](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=190426) |
| **1069** | 15 October 2025 | Instant transfers as a duty, availability, council, bilateral schemes, cooperatives as acquirers | R | [Copy](https://www.valoraanalitik.com/wp-content/uploads/2025/10/DECRETO-1069-DEL-15-DE-OCTUBRE-DE-2025.pdf), [DIAN compilation](https://normograma.dian.gov.co/dian/compilacion/docs/decreto_1069_2025.htm) |
| **368** | 7 April 2026 | Obligatory open finance | R | [i=275576](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=275576) |
| **977** | 4 August 2026 | Portability of **credit products**: commercial, consumer and housing loans, housing leasing. No deposits. New chapter 8 in book 35, title 8. Certificate from the old institution within 3 working days; decision of the new one within 5 calendar days, 30 with registered security | R | [Bogotá's legal register](https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?i=193877) |
| 1489 | 6 October 2026, in force the next day | Extends the SFC's deadlines in 368 and 977 by six months | R | [Text](https://normativa.colpensiones.gov.co/colpensiones/compilacion/docs/decreto_1489_2026.htm) |

### Decree 1069 of 2025: calendar

In force from the day after publication. A law firm counts the first 30 days from 16 October 2025, so the dates below start there. They are calculated here, not quoted.

| Time | About | Duty |
|---|---|---|
| 30 days | 15 November 2025 | Institutions above 1,500,000 active demand-deposit products tell the SFC |
| 6 months | 16 April 2026 | Orders inside one institution also work in the Bre-B area of the app (2.17.5.1.3); operators control the risk of a settlement bank |
| 6 months after the notice | May 2026 | Institutions above the threshold offer instant transfers to other institutions |
| Twice a year since 2026 | | SFC publishes the list of these institutions |
| 12 months | 16 October 2026 | SFC instructions on bilateral schemes: issued as Circular Externa 009 of that day |
| 18 months | 16 April 2027 | Rules for orders inside one institution *outside* Bre-B: return, fraud, reversal, name of the payee before confirmation (2.17.5.1.4); SFC instructions on reports |
| 18, 24, 36 months | April 2027, October 2027, October 2028 | Minimum availability (next table) |

| Active demand-deposit products | Minimum monthly availability per channel | Applies after |
|---|---|---|
| More than 5,000,000 | 99.5% | 18 months |
| 500,001 to 5,000,000 | 99.0% | 24 months |
| Up to 500,000 | 98.5% | 36 months |

The scan of the signed decree has a gap in this table. The three pairs stand in the URF's technical document behind the decree (section 10), read directly, and a [law firm's note](https://www.hklaw.com/en/insights/publications/2025/11/nuevo-decreto-regula-las-ordenes-de-pago-y-las-transferencias) on the signed text gives the same range. Compare with the [Bogotá register](https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?i=184293) before you design for a limit. Planned maintenance and *force majeure* don't count.

### Decree 368 of 2026: calendar

| Step | Who | Original time | After Decree 1489 |
|---|---|---|---|
| Publish the work plan for the standards | SFC | 6 months from entry into force | 12 months |
| Open the directory of participants | SFC | 12 months | 18 months |
| Define the indicators | SFC | 12 months | 18 months |
| Publish the standards for portability (Decree 977) | SFC | 24 months from entry into force of 977 | 30 months, so about February 2029 |
| Give access to a category of data | Obliged institutions | 12 months **after each standard is issued**; one extension of up to 6 months, and up to 6 more for company customers that aren't small | Unchanged |

Both columns are **R**. Decree 368 counts from April 2026, so the work plan is due by about April 2027 and the directory by about October 2027. For portability, institutions have 12 months after the standard, with one extension of up to 6. No published work plan and no final standard were found on 22 December 2026.

## 6. Rules of the central bank

| Document | Date in force | Subject | Mark | Text |
|---|---|---|---|---|
| **Resolución Externa 6** | 31 October 2023 | Interoperability of instant low-value systems: duty to interoperate, free prices, keys and QR codes, directories, finality, advisory committee | R | [Bulletin 40](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/bjd_40_2023.pdf), [English, unofficial](https://www.banrep.gov.co/en/board-directors/compendium/resolution-6-2023) |
| **DSP-465**, *Asunto* 18 | 20 November 2026, in force on publication | Rulebook of Bre-B, eight annexes | R, up to annex 3; annex 5 in the [version of 5 March 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-8-2026.pdf) | [Compendium](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/compendio-dsp-465.pdf), [page](https://www.banrep.gov.co/es/normatividad/compendios/dsp-465-bre-b) |
| **DSP-470**, *Asunto* 19 | 24 November 2026 | DICE, the directory | R | [PDF](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/ceos_dsp-470_Asunto_19_nov_24_2026.pdf) |
| **DSP-471**, *Asunto* 20 | 24 November 2026 | MOL, the settlement | R | [Compendium](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/reglamentacion/archivos/compendio-dsp-471.pdf) |
| DSP-152, *Asunto* 1 | 27 February 2025 is the latest version seen; list of return codes of 28 November 2023 | CENIT | R | [Page](https://www.banrep.gov.co/es/normatividad/sistemas-pago/reglamentacion-ach-cenit), [manual](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/manual_dsp_cenit.pdf), [return codes](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/ceos-dsp-152-asunto-1-anexo-2-anexo-a-2023-11-28.pdf) (R7 §5.6) |
| DSP-157, *Asunto* 7 | Version not checked | Deposit accounts (*cuentas de depósito*) | R (name) | [Regulation page](https://www.banrep.gov.co/es/normatividad-sistemas-pago) |
| DSP-158, *Asunto* 8 | 5 May 2026 is the latest version seen | CUD | R | [PDF](https://www.banrep.gov.co/sites/default/files/reglamentacion/dsp_158.pdf) |
| DSP-272, *Asunto* 16 | Version not checked | Prices for accounts, CUD and the central pieces of instant payments | R (name) | [Regulation page](https://www.banrep.gov.co/es/normatividad-sistemas-pago) |
| Resolución Externa 1 | 25 May 2018; compendium of 30 March 2023 | Foreign-exchange regime. Article 7: intermediaries, article 8: what each may do | R | [Compendium](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/compendio-res-ext-1-de-2018.pdf) |
| DCIP-83 | Text of 12 September 2023, with changes up to at least 27 February 2025 | Procedures for foreign exchange. 1.3, no. 8: imports and exports paid through payment aggregators | R | [Chapter 1](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/dcip-83-compendio-capitulo1.pdf) |

### DSP-465: values to know

| Point | Value | Place |
|---|---|---|
| Maximum per order | 1,000 UVB. With the value of 2026: 1,000 × 12,110 = COP 12,110,000 | Section 3 |
| Time | Target: at most 20 seconds, for at least 99.5% of the orders | 3.1 d and 5.1 |
| Time-out of a payment | 45 seconds, from the payer's confirmation to the first confirmation of the MOL | Annex 5 |
| Lookup of a key | Target 5 seconds for 99.5%, time-out 10 seconds | Annex 5, 1.4.5 |
| Availability of a system | At least 99.8% per month | 5.1 |
| Earlier versions, all replaced | 15 May and 3 September 2025; 6 March, 31 March and 6 August 2026 | First page |

Annexes: 1 keys, 2 clearing and settlement, 3 customer experience, 4 fraud, errors and complaints, 5 operating and message standards, 6 brand, 7 transitional rules, 8 participants that offer no accounts. C3.2 explains them. ⚠️ Older texts use other annex numbers (section 11).

Latest dates for institutions in annex 7. They come from press reports, because the text of the annex wasn't read (**T**; C3.10 lists the reports):

| Until | Subject |
|---|---|
| 31 March 2027 | Blocking keys after fraud; protection of data seen in a lookup |
| 30 June 2027 | Common experience for company customers |
| 31 August 2027 | Payment reference |
| 30 September 2027 | Commercial name of the payee |
| 30 November 2027 | Own limit for Bre-B no different from the limit for other transfers |

## 7. Rules of the superintendencies

| Document | Issuer | Date | State | Mark | Text |
|---|---|---|---|---|---|
| **Circular Básica Jurídica** (CBJ), re-issued by Circular Externa **006 of 2025** | SFC | 25 June 2025 | Current text. The older frame was Circular Externa 029 of 2014 | R (list) | [Text](https://www.superfinanciera.gov.co/10115528), [general rules](https://www.superfinanciera.gov.co/publicaciones/19167/normativa/normativa-general-19167/), [news](https://www.superfinanciera.gov.co/10115666) |
| **Circular Básica Financiera** (CBF), Circular Externa **004 of 2026** | SFC | 14 April 2026 | In force since 1 June 2026. Replaces the *Circular Básica Contable y Financiera* (Circular 100 of 1995) | R (page) | [Text](https://www.superfinanciera.gov.co/10116084), [index](https://www.superfinanciera.gov.co/10116238) |
| Circular Externa 001 of 2026 | SFC | 3 February 2026 | Transition for the technical standards of open finance | R (list) | [List 2026](https://www.superfinanciera.gov.co/publicaciones/10115974/circulares-externas-2026/) |
| Circular Externa **009 of 2026** | SFC | 16 October 2026 | Reports on bilateral schemes; first half-yearly report by 31 January 2027 | R (list), T (date) | [Official file](https://www.superfinanciera.gov.co/loader.php?lServicio=Tools2&lTipo=descargas&lFuncion=descargar&idFile=1083647), [summary](https://www.cerlatam.com/normatividad/superintendencia-financiera-de-colombia-circular-externa-009-16-oct-2026/) |
| Circular Externa **100-000020** of 2026 | Supersociedades | 2 July 2026 | New *Circular Básica Jurídica* of this authority. Chapter IX joins SAGRILAFT and the ethics programme PTEE in one system. Existing systems must be adapted by **31 May 2027** | S, T | [Page](https://www.supersociedades.gov.co/web/asuntos-economicos-societarios/sagrilaft) |

The SFC's list of 9 December 2026 ends with circular 012. Of the twelve, 001, 004 and 009 matter for payments.

### Where subjects are

| Subject | Place | Mark |
|---|---|---|
| SARLAFT, anti-money laundering of supervised entities | CBJ, part I, title IV, chapter IV. How long the files are kept, 5 or 10 years depending on the kind of entity: *Carta Circular* 79 of 27 November 2026 (C7.3) | S |
| Open finance | CBJ, chapter IX | S |
| SIAR, the integrated risk system | CBF, part on risk management, chapter 1 | S |
| SARE, operational risk for entities outside SIAR | CBF, same part, chapter 2 | S |
| SAGRILAFT, companies outside the SFC | Supersociedades, chapter IX of the new circular. Thresholds, income or assets on 31 December of the year before: **4,929,017 UVB** for the full system (about COP 59,690 million); 3,696,762 UVB in special sectors such as real estate, legal and accounting services, construction and vehicles; minimum measures in other listed sectors from 369,676 UVB of income or 616,127 UVB of assets. Before: 40,000 minimum wages | T |

### Drafts, not in force

| Draft | Subject | Mark |
|---|---|---|
| SFC, April 2026 | Experience required of the compliance officer | S |
| SFC, project 10 of July 2026 | New rules for open finance after Decree 368; would give existing cases until 7 April 2027 | S |
| SFC, October 2026 | Stronger SARLAFT | S |
| Congress, *Ley de Rescate Económico* | Tax law. Final text approved on 21 December 2026; the president's signature wasn't found on 23 December. According to the press it frees transfers between accounts of the same holder at different institutions from the GMF (C6.1) | T |
| Congress, bill 545 of 2026 | Crypto-asset providers. The earlier bill 510 of 2025 was shelved. No comprehensive law in force | T |

## 8. Licences and capital: the numbers

| Activity | Who may do it | Numbers | Rule |
|---|---|---|---|
| Operating a low-value system | EASPBV, supervised by the SFC; may not be an acquirer or issuer | | Book 17, title 2; 2.17.2.1.14 |
| Acquiring, supervised | Credit institutions, SEDPE, and since Decree 1069 savings and credit cooperatives (multi-purpose ones only in the full category) | No extra capital | 2.17.3.1.1 and 2.17.3.1.6 |
| Acquiring, unsupervised | *Sociedad anónima* in the register RANV | Paid capital of at least 1,700 monthly minimum wages, COP 2,976,538,500 with the wage of 2026; from the first year, at least 2% of the funds received in the last 12 months; customers' funds separated. SFC decides within 2 months | 2.17.3.1.2 |
| Payment initiation | Credit institutions, SEDPE, system operators, unsupervised companies | May not hold the payer's funds | 2.17.4.1.1 |
| Aggregator | Service provider of an acquirer; the definition names no kind of company | None in book 17 | 2.17.1.1.1 no. 3 |
| Electronic deposits | SEDPE. May not lend in any case, also not from its own capital | Section 3 | Ley 1735 |
| Foreign exchange and transfers abroad, without deposits | SICSFE, a special exchange company supervised by the SFC | COP 8,100 million in the decree, adjusted each year (search summary) | Decree 2555 |
| Deposit insurance | | COP 50 million per depositor and institution | [Fogafín](https://www.fogafin.gov.co/que-es-el-seguro-de-depositos) (S) |

Example for the 2% rule: an acquirer that received COP 300,000 million in twelve months needs paid capital of COP 6,000 million, if that is more than the 1,700 minimum wages.

## 9. Registers and lists

| Question | Register | Keeper | Mark |
|---|---|---|---|
| Is this company supervised, and as what? | [*Entidades vigiladas*](https://www.superfinanciera.gov.co/publicaciones/13067/industrias-supervisadasentidades-vigiladas-por-la-superintendencia-financiera-de-colombia-13067/), one file per class, with minimum capital | SFC | R |
| Is it an unsupervised acquirer? | [RANV](https://www.superfinanciera.gov.co/RegistroAdquirente/faces/reporteRegistroAdquirente.xhtml): twelve companies, ten active, one in renewal, one cancelled | SFC | R |
| Which system operators exist? | [*Administradoras de sistemas de pago de bajo valor*](https://www.superfinanciera.gov.co/publicaciones/10106968/industrias-supervisadasadministradoras-de-sistemas-de-pago-de-bajo-valor-10106968/) | SFC | R (page exists; file not read) |
| Who must offer instant transfers? | [List, first half of 2026](https://www.superfinanciera.gov.co/10115956) | SFC | R |
| Is there a warning about illegal deposit-taking? | [Warnings and measures](https://www.superfinanciera.gov.co/publicaciones/10082419/sala-de-prensaadvertencias-y-medidas-administrativas-por-ejercicio-ilegal-de-actividad-financiera-10082419/) | SFC | R (page exists) |
| Which databases does a company register? | *Registro Nacional de Bases de Datos* (RNBD) | SIC | S |
| Official exchange rate (*TRM*) | [TRM page](https://www.superfinanciera.gov.co/publicaciones/60819/trm/) | SFC | S |
| Does this company exist? | Company register of the chambers of commerce (RUES) | Chambers of commerce | N |

**The list of 21 August 2026** (more than 1,500,000 active products, first half of 2026). The numbers are the SFC's type and code.

| Code | Institution | Code | Institution |
|---|---|---|---|
| 1–1 | Banco de Bogotá | 1–39 | Banco Davivienda |
| 1–7 | Bancolombia | 4–128 | Nu Colombia Compañía de Financiamiento |
| 1–13 | BBVA Colombia | 128–1 | Movii (SEDPE) |
| 1–30 | Banco Caja Social | 128–3 | Aval Soluciones Digitales (SEDPE) |

Nequi became a separate financing company on 1 September 2026, after the date of these data, so its absence says nothing.

## 10. Official documents worth reading

| Document | Use it for | Mark |
|---|---|---|
| [Bre-B, technical paper, February 2026](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/publicaciones/archivos/documento-tecnico-bre-b-febrero-2026.pdf) | Design, history, text of article 104 | R |
| [Bre-B, glossary](https://www.banrep.gov.co/bre-b/glosario), [questions](https://www.banrep.gov.co/es/bre-b/preguntas-frecuentes), [indicators](https://www.banrep.gov.co/es/bre-b/indicadores), [brand tools](https://www.banrep.gov.co/es/bre-b/caja-herramientas) | Terms, current figures, logo | R (addresses) |
| [Report on financial infrastructure and payment instruments 2026](https://banrep.gov.co/es/publicaciones-investigaciones/reporte-infraestructura-financiera-instrumentos-pago/2026) | Yearly figures of all systems | R (web page) |
| [Survey on the use of payment instruments 2026](https://www.banrep.gov.co/es/publicaciones-investigaciones/encuesta-percepcion-uso-instrumentos-pagos/2026) | How people pay | R (address) |
| [URF, technical document on low-value payments](https://www.urf.gov.co/documents/283253/2115364/002_Documento_t%C3%A9cnico.pdf/d683bec5-d870-d5b2-d94c-7a72949dadd9) | Reasons behind Decree 1069 | R |
| [Central bank, drafts for comment](https://www.banrep.gov.co/es/normatividad/proyectos-de-regulacion) and [bulletins of the board](https://www.banrep.gov.co/es/boletines-junta) | What comes next | R (addresses) |
| [SFC, circulars 2026](https://www.superfinanciera.gov.co/publicaciones/10115974/circulares-externas-2026/) and [2025](https://www.superfinanciera.gov.co/publicaciones/10115459/circulares-externas-2025/) | Every instruction, by number | S |
| [Bold CF, acquiring policy](https://bold.co/cf/legal/adquirencia) | A published example of the roles in Decree 1692 | R |

## 11. Old names in documents

| If a text cites | Read today |
|---|---|
| Circular Externa 029 of 2014 | CBJ as re-issued by Circular Externa 006 of 2025 |
| *Circular Básica Contable y Financiera*, Circular 100 of 1995 | CBF, Circular Externa 004 of 2026 |
| Title 4, book 1, part 2 of Decree 2555 | Book 17 (since Decree 1692) |
| Title 10, book 35 | Repealed; title 8 as written by Decree 368 |
| DSP-465, "annex 6, message standards of DICE and MOL" (numbering in the paper of February 2026) | Annex 5. Annex 6 is now the brand manual |
| SAGRILAFT, Circular 100-000016 of 2020 | Circular 100-000020 of 2026 |
| "The draft decree on low-value payments" | Decree 1069 of 2025 |
| "Nequi, a product of Bancolombia" | Nequi S.A. Compañía de Financiamiento, since 1 September 2026 ([Nequi](https://ayuda.nequi.com.co/hc/es/articles/47777570492557-Nequi-S-A-Compa%C3%B1%C3%ADa-de-Financiamiento-lo-que-necesitas-saber)) |

## 12. Open points and when to look again

| Point | Look at | When |
|---|---|---|
| UVB and minimum wage for 2027 | Finance ministry; labour ministry | From 31 December 2026 |
| Transitional rules of DSP-465, annex 7: confirm the dates of section 6 | Compendium | Before any project on Bre-B |
| Tax law of December 2026: signature and final text | Congress, presidency | January 2027 |
| Start of Drixi | Bre-B page | Quarterly |
| Work plan and standards of open finance | SFC, circulars 2027 | About April 2027 |
| SARLAFT drafts, crypto bill | SFC, Congress | Quarterly |
| Next list of obliged institutions | SFC list page | About February 2027 |

## Sources

- Sections 2, 4, 5, 6 and 9 rest on the documents marked R, linked in the tables. The norms of *Función Pública* marked R were opened on 23 December 2026 and checked for title and subject, not article by article. The dates for Decree 1069 are calculated from the periods in its articles 10 and 11.
- Changes of 2025 and 2026 in the SFC's circulars: the SFC's page of general rules, its list for 2026 and the page of the CBF, opened on 23 December 2026; [INCP on the CBF](https://incp.org.co/publicaciones/2026/04/superfinanciera-expide-nueva-circular-basica-financiera/) and [INCP on the CBJ](https://incp.org.co/publicaciones/2025/07/superfinanciera-expidio-nueva-version-de-su-circular-basica-juridica/). No source says in words that circular 006 of 2025 repeals 029 of 2014.
- SAGRILAFT thresholds and the date of 31 May 2027: [Crowe](https://www.crowe.com/co/news/boletin-informativo-circular-externa-100-000020-de-2026), read directly; a law firm gives the same numbers (C7.3). The page of the Supersociedades couldn't be opened.
- Decrees 977 and 1489: the texts linked in section 5, read directly.
- Law 2573: search result; the minimum wage and the capital of the register: C4.5.
- Crypto bills: press and industry sources in search results.

Checked on 22 and 23 December 2026.
