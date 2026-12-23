# R5 — QR payloads

> The text inside payment QR codes, field by field: EMVCo merchant-presented, the Colombian fields used with Bre-B, the Swiss QR Code, with tested code and samples.

**Level:** reference · **Version:** 1, 23 December 2026 · **Used by:** G6.10, C3.8, S3.2, S3.3, B8, B12

---

## 1. Overview

| Format | Starts with | Structure | Error check in the text | Defined by, version |
|---|---|---|---|---|
| EMVCo merchant-presented (MPM) | `000201` | Tag, length, value as digits and text | CRC, last field | EMVCo, 1.1, November 2020 |
| EMVCo consumer-presented (CPM) | `hQVDUFYwMW` | Chip-card data (BER-TLV) in Base64 | None | EMVCo, 1.1, November 2020 |
| Colombia, payment codes including Bre-B | `000201` | EMVCo MPM plus industry fields | CRC | Industry document of the system operators, 1.5, valid from 6 February 2026 |
| Swiss QR Code | `SPC`, line break, `0200` | One element per line, fixed order | None; check digits in IBAN and reference | SIX, guideline 2.4, valid from 14 November 2026 |
| European credit transfer | `BCD`, line break | One element per line, fixed order | None; check digits in the IBAN | European Payments Council, EPC069-12 |

⚠️ No format contains a signature. A correct text proves that it was read without error, and nothing about who wrote it (G6.10 §8).

| Common rule | Detail |
|---|---|
| Treat the text as foreign input | Check format, length and character set before anything is shown or looked up |
| Name of the payee | Show the name from the directory or the payee's bank, never the one in the code |
| Unknown optional fields | Ignore, keep the original text for the log |
| Damaged required fields | Refuse. Never repair |

## 2. EMVCo merchant-presented: encoding

| Item | Rule |
|---|---|
| Field | Two digits tag, two digits length, value |
| Length | `01` to `99`, counted in **characters**, not bytes |
| Encoding | UTF-8 |
| Templates | Tags 02–51, 62, 64 and 80–99. Tags 26–51, 62, 64 and 80–99 contain fields of the same form |
| Order | Tag 00 first, tag 63 last, the rest in any order |
| Repetition | A tag occurs once per level |
| Size | The whole text should stay within 512 characters |
| Amount | Digits with an optional point. No thousands separator, no currency sign, no comma |

### 2.1 Checksum

| Parameter | Value |
|---|---|
| Method | CRC-16, polynomial `1021`, start value `FFFF`, no reflection, no final change |
| Input | UTF-8 bytes of the whole text **including** `6304` |
| Written as | Four hexadecimal characters, capitals |
| Check value | `123456789` gives `29B1` |

### 2.2 Root fields

M = mandatory, C = conditional, O = optional. "Text" means the printable characters of basic Latin.

| Tag | Name | Format | Length | | Content |
|---|---|---|---|---|---|
| 00 | Payload format indicator | Digits | 2 | M | `01` |
| 01 | Point of initiation | Digits | 2 | O | `11` static, `12` dynamic |
| 02–51 | Merchant account information | Text | 1–99 | M | At least one; section 2.3 |
| 52 | Merchant category code | Digits | 4 | M | ISO 18245; `5814` fast food, `0000` unknown |
| 53 | Currency | Digits | 3 | M | ISO 4217 number: CHF 756, COP 170, EUR 978 (R12) |
| 54 | Amount | Digits, point | 1–13 | C | Absent if the payer types it |
| 55 | Tip or fee | Digits | 2 | O | `01` ask for a tip, `02` fixed fee, `03` percentage |
| 56 | Fixed fee | Digits, point | 1–13 | C | Only with 55 = `02` |
| 57 | Percentage fee | Digits, point | 1–5 | C | Only with 55 = `03`; `3.5` means 3.5% |
| 58 | Country | Letters | 2 | M | ISO 3166 |
| 59 | Merchant name | Text | 1–25 | M | |
| 60 | City | Text | 1–15 | M | |
| 61 | Postcode | Text | 1–10 | O | |
| 62 | Additional data | Template | 1–99 | O | Section 2.4 |
| 64 | Other language | Template | 1–99 | O | `00` language, `01` name (25), `02` city (15); any script |
| 65–79 | Reserved by EMVCo | | 1–99 | O | Ignore if unknown |
| 80–99 | Free for schemes and countries | Template | 1–99 | O | `00` says whose fields they are |
| 63 | Checksum | Text | 4 | M | Section 2.1 |

⚠️ Colombia writes tag 57 as a fraction, `0.10` for 10% (section 4.2). A bulletin of May 2022 adds the merchant's country of origin. Its tag isn't confirmed here.

### 2.3 Merchant account information

| Tag | Owner |
|---|---|
| 02–03 | Visa |
| 04–05 | Mastercard |
| 09–10 | Discover |
| 11–12 | American Express |
| 13–14 | JCB |
| 15–16 | UnionPay |
| 06–08, 17–25 | Reserved by EMVCo |
| 26–51 | Anyone. Template with `00` = globally unique identifier, `01` to `99` as its owner decides |

The unique identifier (*GUI*) is an application identifier of a chip card, a UUID or a reversed domain name such as `CO.COM.RBM.LLA`. Look for the GUI, not for the tag: the same scheme can stand under 26 in one code and under 31 in another.

### 2.4 Additional data, tag 62

| Tag | Content | Tag | Content |
|---|---|---|---|
| 01 | Bill number | 07 | Terminal |
| 02 | Mobile number | 08 | Purpose |
| 03 | Store | 09 | Data that the app should ask for: `A` address, `M` mobile, `E` e-mail |
| 04 | Loyalty number | 10 | Tax number of the merchant |
| 05 | Reference | 11 | Channel |
| 06 | Customer | 50–99 | Templates of payment systems |

Each value has at most 25 characters. The value `***` asks the app to let the payer type it.

### 2.5 Sample from the specification

```text
00020101021229300012D156000000000510A93FO3230Q31280012D15600000001030812345678520441115802CN
5914BEST TRANSPORT6007BEIJING64200002ZH0104最佳运输0202北京540523.7253031565502016233030412340603***
0708A60086670902ME91320016A0112233449988770708123456786304A13A
```

One text, folded here. Use it as a test vector, because it settles two questions that often go wrong:

| Question | Answer from the sample |
|---|---|
| Characters or bytes in the length? | `0104最佳运输`: four characters, twelve bytes. **Characters** |
| Characters or bytes in the checksum? | Only the UTF-8 bytes give `A13A` |

## 3. EMVCo consumer-presented

| Step | Rule |
|---|---|
| 1 | Build chip-card data objects: tag, length and value in binary |
| 2 | Encode the bytes in Base64. That text goes into the QR code |

| Tag | Content | |
|---|---|---|
| `85` | Format indicator, always first, value `CPV01` | M |
| `61` | Application template, one per card scheme | M |
| `4F`, `57`, `5A`, `50` | Inside `61`: application identifier, track 2 equivalent, card number, label | |
| `63` | Inside `61`: chip data for the cryptogram, not encoded as readable fields | O |
| `62`, `64` | Common data, for all applications | O |

R4 explains the chip tags. ⚠️ Tags `57` and `5A` hold a card number or a token. The text therefore belongs in the PCI zone and never in a log (G10.7).

## 4. Colombia and Bre-B

### 4.1 Rules

| Rule | Source |
|---|---|
| Codes for monetary operations of supervised entities follow the latest version of the EMVCo specification, merchant- or consumer-presented. Older codes had to be migrated within two years of the circular, so by 22 March 2025; the migration plan was due on 1 January 2024 | *Circular Básica Jurídica* of the *Superintendencia Financiera* (SFC), changed by *Circular Externa* 005 of 22 March 2023 |
| Bre-B codes follow the technical standards of that circular | DSP-465 of 20 November 2026, 3.4.6 a |
| Participants must generate, read and use static and dynamic codes | DSP-465, 3.4.6 and 3.4.7 |
| The customer chooses which key goes into the code | DSP-465, 3.4.6 b |
| The payment reference must fit in, where it applies | DSP-465, 3.4.7 c |
| Codes of individuals who aren't merchants: the customer may add only the amount and the reference | DSP-465, 3.4.7 |

The part of DSP-465 that was read, up to annex 3, has no field table. Its annex 5 defines times and error handling, not the fields either. The fields come from an **industry document** of the operators of low-value payment systems (*EASPBV*), *Campos QR Code EMVCo*, published by ACH Colombia, Redeban and Mastercard's Colombian operator.

| Version | Published |
|---|---|
| 1, 2020 | 1 January 2021 |
| 1.1 | 1 September 2021 |
| 1.2 | 1 October 2023 |
| 1.3 | 10 January 2025 |
| 1.4 | 4 September 2025 |
| **1.5** | 15 January 2026, changed again on 6 February 2026. **Valid from 6 February 2026** |

### 4.2 Industry fields, version 1.5

**M** = the document marks the field as mandatory. Template fields have `00` with the owner's identifier and `01` with the value, unless the table says more. The identifier has the form `CO.COM.<network>.<field>`, for example `CO.COM.RBM.LLA` at Redeban and `CO.COM.CRB.LLA` at Credibanco. The document gives no lengths for the content of its templates; the EMVCo limit of 99 characters per field applies.

| Tag | Content | Last part of `00` | Details | |
|---|---|---|---|---|
| 26 | Key for immediate payments (*llave*) | `LLA` | One sub-field per type of key: `01` identity document, `02` mobile number, `03` e-mail, `04` alphanumeric key, `05` merchant code. Must be filled for payments between persons in Bre-B | |
| 49 | Network of the acquirer | `RED` | `01` = code of the network, next table | M |
| 50 | Merchant code at the acquirer | `CU` | | |
| 51 | Merchant code at the aggregator | `CA` | Derived from the company name of the merchant | |
| 80 | Channel that asked for the code | `CANAL` | `IM` manual, `POS`, `APP`, `ECOMM`, `MPOS`, `ATM`, `CB` correspondent, `OFC` branch | M |
| 81 | How VAT (*IVA*) is given | `CIVA` | `01` by the wallet, `02` calculated by the merchant, `03` percentage that the wallet applies. `03` with a zero in tag 82: no VAT | M |
| 82, 83 | VAT as amount or percentage; its base | `IVA`, `BASE` | | M |
| 84, 85 | The same for the consumption tax (*INC*) | `CINC`, `INC` | Values as in 81 | M |
| 86–89 | Reserved for other taxes | | | |
| 90 | Transaction id | `TRXID` | Created by the network in a dynamic code. For Bre-B the central bank's rules for the MOL decide: 1 to 35 characters in all | M |
| 91 | Security hash | `SEC` | `01` = SHA-256. The document doesn't say what goes into the hash | M |
| 92–94 | Bill collection and top-ups | | Service code; reference or phone number; kind of product | |
| 95, 96 | Source and target account of a transfer | | 3 characters institution, 19 account | |
| 97 | Holder of the target account | | Type and number of the document | |
| 98 | Kind of account | | `01` savings, `02` current, `03` wallet | |
| 99 | Discount | `DESC` | `01` indicator, `02` amount, `03` VAT on it, `04` percentage, `05` value, `06` source: `01` read the sub-fields, `02` ask the merchant | |

| Network | `01` in tag 49 | Network | `01` in tag 49 |
|---|---|---|---|
| ACH Colombia | `ACH` | Servibanca | `SVB` |
| Banco de la República | `BRC` | Visa | `VCSS` |
| Credibanco | `CRB` | Visionamos | `VISI` |
| Mastercard | `MCCA` | GOU Payments | `GOU` |
| Redeban | `RBM` | | |

EMVCo fields for which the document is stricter or more precise:

| Tag | Rule in Colombia |
|---|---|
| 01, 61 | Mandatory. EMVCo leaves both optional |
| 01 with 54 | `11` without 54: static, the payer types the amount. `11` with 54: static **with a fixed amount**, which the payer can't change. `12`: dynamic |
| 54 | Total with taxes and tip, a point and two decimals: `1245.00`. The reading app doesn't recalculate it, unless tag 55 is `01` |
| 57 | Tip as a fraction: `0.10` for 10% |
| 62, sub-field 07 | Terminal, mandatory |
| 62, sub-field 08 | Purpose, mandatory: `00` purchase, `02` cancellation, `03` transfer, `04` withdrawal, `05` bill collection, `06` top-up, `07` deposit |
| 62, sub-fields 10, 11 | Tax number of the merchant, and channel in three digits (medium, place, kind of till). Required for codes that lead to card payments |

Reading order:

```text
 field 26 present and filled ──▶ use it as the key
 field 26 missing or empty   ──▶ use the merchant code in field 50
```

⚠️ Reading a code of another network needs an agreement between the two operators on authorisation, clearing and settlement. A common format alone doesn't move money.

### 4.3 Model of a static Bre-B sticker

Shape only: Café Luna in Bogotá with the invented merchant code of C3.8. The mandatory fields for postcode, network, taxes, terminal, purpose and hash are missing, so a real app may refuse it.

```text
00020101021126320014CO.COM.RBM.LLA051000456789015204581453031705802CO5909CAFE LUNA6006BO
GOTA80270016CO.COM.RBM.CANAL0103POS90300016CO.COM.RBM.TRXID01060000006304A38B
```

| Position | Field | Length | Value | Meaning |
|---|---|---|---|---|
| 0 | 00 | 02 | `01` | Format |
| 6 | 01 | 02 | `11` | Static |
| 12 | 26 | 32 | `0014CO.COM.RBM.LLA` `05100045678901` | Key: merchant code `0045678901` |
| 48 | 52 | 04 | `5814` | Category |
| 56 | 53 | 03 | `170` | Colombian peso |
| 63 | 58 | 02 | `CO` | Country |
| 69 | 59 | 09 | `CAFE LUNA` | Name |
| 82 | 60 | 06 | `BOGOTA` | City |
| 92 | 80 | 27 | `0016CO.COM.RBM.CANAL` `0103POS` | Channel |
| 123 | 90 | 30 | `0016CO.COM.RBM.TRXID` `0106000000` | Six zeros instead of an id: static (custom seen with version 1.4) |
| 157 | 63 | 04 | `A38B` | Checksum |

For a dynamic code: field 01 = `12`, field 54 with the amount, field 90 with a real id, new checksum. Amounts in COP: read `23500` and `23500.00` as the same amount, 23,500 pesos.

## 5. Swiss QR Code: encoding

Source for sections 5 to 8: SIX, Implementation Guidelines for the QR-bill 2.4, 24 February 2026.

| Item | Rule |
|---|---|
| Lines | One element per line, fixed order. An empty element is an empty line |
| Line break | LF or CR+LF, one kind in the whole text, none after the last element |
| Number of lines | 31, up to 34 with the additional lines 32 to 34 |
| Characters | Basic Latin, Latin-1 supplement, Latin extended A, and `Ș ș Ț ț €`; UTF-8 |
| Filling | Never fill up with spaces |
| Size | At most 997 characters, line breaks included |
| QR code | Error correction level M; at most version 25, 117 × 117 modules |

### 5.1 The lines

M = filled, D = filled if its group is used, O = may be empty, X = must be empty, A = line may be missing.

| Line | Element | | Max. | Content |
|---|---|---|---|---|
| 1 | QR type | M | 3 | `SPC` |
| 2 | Version | M | 4 | `0200`, also for all guidelines 2.x |
| 3 | Coding | M | 1 | `1` = UTF-8, restricted set |
| 4 | Account | M | 21 | IBAN or QR-IBAN, only CH or LI, no spaces |
| 5 | Creditor: address type | M | 1 | `S`, structured |
| 6 | Name | M | 70 | As the account is held |
| 7 | Street or P.O. box | O | 70 | |
| 8 | Building number | O | 16 | |
| 9 | Postcode | M | 16 | Without country prefix |
| 10 | Town | M | 35 | |
| 11 | Country | M | 2 | ISO 3166 |
| 12–18 | Ultimate creditor, same seven elements | X | | For future use |
| 19 | Amount | O | 12 | `1250.00`: point, two decimals, no leading zeros, 0.01 to 999999999.99 |
| 20 | Currency | M | 3 | `CHF` or `EUR` |
| 21 | Ultimate debtor: address type | D | 1 | `S` |
| 22 | Name | D | 70 | |
| 23 | Street | O | 70 | |
| 24 | Building number | O | 16 | |
| 25 | Postcode | D | 16 | |
| 26 | Town | D | 35 | |
| 27 | Country | D | 2 | |
| 28 | Reference type | M | 4 | `QRR`, `SCOR` or `NON` |
| 29 | Reference | D | 27 | QRR 27 digits, SCOR 5 to 25 characters, NON empty |
| 30 | Unstructured message | O | 140 | Together with line 32 at most 140 |
| 31 | Trailer | M | 3 | `EPD` |
| 32 | Billing information | A | 140 | Section 7. Not sent with the payment |
| 33, 34 | Alternative procedures | A | 100 each | Short name first, then its separator, for example `eBill/` |

Errors in lines with status A are no reason to refuse a bill.

### 5.2 Account, reference and currency

| Account | Line 28 | Line 29 | CHF | EUR |
|---|---|---|---|---|
| QR-IBAN (institution 30000 to 31999) | `QRR` | 27 digits, not only zeros | ✅ | ❌ |
| IBAN | `SCOR` | ISO 11649 | ✅ | ✅ |
| IBAN | `NON` | Empty | ✅ | ✅ |

Everything else is refused. Check digits and their code: R6 §4.

### 5.3 Special cases

| Case | Line 19 | Line 30 | Note |
|---|---|---|---|
| Payer chooses the amount (donation) | Empty | Free | |
| Notice only, nothing to pay | `0.00` | `DO NOT USE FOR PAYMENT`, or `NICHT ZUR ZAHLUNG VERWENDEN`, `NE PAS UTILISER POUR LE PAIEMENT`, `NON UTILIZZARE PER IL PAGAMENTO`, `BETG DUVRAR PER IL PAJAMENT` | Capitals, exact text. Refuse the payment |
| Debtor unknown | Free | Free | Lines 21 to 27 empty |
| Building number written in the street line | Free | Free | Tolerated for the time being |

### 5.4 Versions

| Guideline | Valid | Change for the payload |
|---|---|---|
| 2.2 (February 2021) | Replaced | Address types `S` and `K` (combined) |
| 2.3 (21 November 2025) | Until November 2027 | Type `K` removed, only `S`; character set stated more precisely |
| **2.4 (24 February 2026)** | **From 14 November 2026** | `QRR` only in CHF. Nothing changes for bills in CHF |

Bills in EUR will be paid as SEPA transfers after November 2027 at the latest. The debtor's address and a message beside a structured reference may then get lost on the way.

## 6. Swiss sample

Beat bills Café Luna for the coffee of November: CHF 1,250.00, invoice 2026118. The sample uses the normal VAT rate of 8.1%; coffee beans alone would have the reduced rate for food, 2.6% (S8.2). The byte position starts at 0, line break LF.

| Line | Byte | Bytes | Text | Line | Byte | Bytes | Text |
|---|---|---|---|---|---|---|---|
| 1 | 0 | 3 | `SPC` | 20 | 87 | 3 | `CHF` |
| 2 | 4 | 4 | `0200` | 21 | 91 | 1 | `S` |
| 3 | 9 | 1 | `1` | 22 | 93 | 10 | `Café Luna` |
| 4 | 11 | 21 | `CH4431999123000889012` | 23 | 104 | 11 | `Mustergasse` |
| 5 | 33 | 1 | `S` | 24 | 116 | 2 | `12` |
| 6 | 35 | 11 | `Beat Keller` | 25 | 119 | 4 | `3011` |
| 7 | 47 | 9 | `Musterweg` | 26 | 124 | 4 | `Bern` |
| 8 | 57 | 1 | `4` | 27 | 129 | 2 | `CH` |
| 9 | 59 | 4 | `3011` | 28 | 132 | 3 | `QRR` |
| 10 | 64 | 4 | `Bern` | 29 | 136 | 27 | `000000000000000000020261183` |
| 11 | 69 | 2 | `CH` | 30 | 164 | 15 | `Kaffee November` |
| 12–18 | 72–78 | 0 | empty | 31 | 180 | 3 | `EPD` |
| 19 | 79 | 7 | `1250.00` | 32 | 184 | 53 | `//S1/10/2026118/11/261201/30/109322551/32/8.1/40/0:30` |

237 bytes, 236 characters: `é` needs two bytes (`C3 A9`) and counts as one character.

| Variant | Lines that differ |
|---|---|
| In euros | 4 `CH5604835012345678009`; 20 `EUR`; 28 `SCOR`; 29 `RF052026118`; no line 32 |
| Donation in francs | 4 `CH5604835012345678009`; 19 empty; 21–27 empty; 28 `NON`; 29 empty |

## 7. Billing information, line 32

`//`, two characters for the syntax, then the content. The only published syntax is `S1`, maintained by SIX (formerly Swico), version 1.2. Data for the payer's bookkeeping, no personal data.

| Tag | Content | Example | Meaning |
|---|---|---|---|
| `/10/` | Invoice number | `/10/2026118` | |
| `/11/` | Invoice date, YYMMDD | `/11/261201` | 1 December 2026 |
| `/20/` | Customer's reference | `/20/PO-77` | |
| `/30/` | UID of the biller without CHE and suffix | `/30/109322551` | CHE-109.322.551 |
| `/31/` | Date or period of the service | `/31/261101261130` | 1 to 30 November 2026 |
| `/32/` | VAT rate, or rate and net amount per rate | `/32/8.1` · `/32/8.1:500;2.6:120` | |
| `/33/` | VAT amounts on imports | `/33/8.1:40.50` | |
| `/40/` | Discount in percent and days | `/40/2:10;0:30` | 2% within 10 days, net within 30 |

## 8. From the QR code to the payment order

| Line | pain.001 | pacs.008 |
|---|---|---|
| 4 Account | `CdtrAcct/Id/IBAN` | Same |
| 6–11 Creditor | `Cdtr/Nm`, `Cdtr/PstlAdr` with `StrtNm`, `BldgNb`, `PstCd`, `TwnNm`, `Ctry` | Same |
| 19, 20 Amount, currency | `Amt/InstdAmt` with `Ccy` | `IntrBkSttlmAmt` |
| 21–27 Debtor on the bill | `UltmtDbtr`. The payer may change or delete it | `UltmtDbtr` |
| – | `Dbtr` = holder of the debited account, **not** line 22 | `Dbtr`, from the bank's own data |
| 28 `QRR` | `RmtInf/Strd/CdtrRefInf/Tp/CdOrPrtry/Prtry` = `QRR` | Same |
| 28 `SCOR` | `RmtInf/Strd/CdtrRefInf/Tp/CdOrPrtry/Cd` = `SCOR` | Same |
| 29 Reference | `RmtInf/Strd/CdtrRefInf/Ref` | Same |
| 30 Message | With reference: `RmtInf/Strd/AddtlRmtInf`. With `NON`: `RmtInf/Ustrd` | Same |
| 1–3, 31–34 | Never sent | Never sent |

R3 §5 has the complete `pain.001` for the sample above.

## 9. Printing the Swiss payment part

| Item | Value |
|---|---|
| Payment part | 148 × 105 mm; receipt 62 × 105 mm on its left |
| QR code | 46 × 46 mm for every size of text, 5 mm of free space around it |
| Swiss cross | 7 × 7 mm, black and white, in the centre |
| Smallest module | 0.4 mm |
| Paper | White, 80 to 100 g/m², perforated |
| Fonts | Arial, Frutiger, Helvetica or Liberation Sans, black |
| Amount in print | `CHF 1 250.00`: space for thousands, point for decimals. In the code without the space |
| No amount | Box of 40 × 15 mm on the payment part, 30 × 10 mm on the receipt |
| No debtor | Box of 65 × 25 mm on the payment part, 52 × 20 mm on the receipt |
| Languages | German, French, Italian, Romansh, English |

## 10. European credit transfer code

For recognition only; it isn't accepted as a Swiss QR-bill.

| Line | Content | Line | Content |
|---|---|---|---|
| 1 | `BCD` | 7 | IBAN |
| 2 | Version `001` or `002` | 8 | Amount, `EUR1250.00`, optional |
| 3 | Character set, `1` = UTF-8 | 9 | Purpose, optional |
| 4 | `SCT` | 10 | Structured reference, or |
| 5 | BIC; optional in version 002 | 11 | Free text, never both |
| 6 | Name of the payee | 12 | Note to the payer |

## 11. Code

Python 3.10 or newer. Save as `qr_payloads.py` beside `identifiers.py` from R6 §9.

```python
"""Read and write the texts of payment QR codes: EMVCo merchant-presented and Swiss QR Code."""
import re
from dataclasses import astuple, dataclass
from decimal import Decimal

from identifiers import Invalid, qr_bill_pair

# --- EMVCo, merchant-presented ---------------------------------------------------------------------

REQUIRED = ("00", "52", "53", "58", "59", "60", "63")
FORMAT = {                                                 # root fields with a closed format
    "00": "01", "01": "1[12]", "52": "[0-9]{4}", "53": "[0-9]{3}",
    "54": r"(?=.{1,13}$)[0-9]+(\.[0-9]*)?", "55": "0[123]", "56": r"[0-9.]{1,13}",
    "57": r"[0-9.]{1,5}", "58": "[A-Z]{2}", "59": ".{1,25}", "60": ".{1,15}", "61": ".{1,10}",
}


def crc16(text: str) -> str:
    """CRC-16, polynomial 1021, start FFFF, over the UTF-8 bytes. Four hexadecimal capitals."""
    crc = 0xFFFF
    for byte in text.encode("utf-8"):
        crc ^= byte << 8
        for _ in range(8):
            crc = (crc << 1 ^ (0x1021 if crc & 0x8000 else 0)) & 0xFFFF
    return f"{crc:04X}"


def tlv(tag: str, value: str) -> str:
    if not 1 <= len(value) <= 99:
        raise Invalid(f"field {tag}: {len(value)} characters")
    return f"{tag}{len(value):02}{value}"                  # characters, not bytes


def group(**fields: str) -> str:
    """group(_00="a", _01="b"): the content of a template."""
    return "".join(tlv(tag[1:], value) for tag, value in fields.items())


def seal(fields: dict[str, str]) -> str:
    """Field 00 first, checksum last."""
    text = "".join(tlv(tag, fields[tag]) for tag in sorted(fields)) + "6304"
    return text + crc16(text)


def split(text: str) -> list[tuple[int, str, str]]:
    """(position, tag, value) for each field of a level."""
    out, i = [], 0
    while i < len(text):
        head = text[i:i + 4]
        if not re.fullmatch("[0-9]{4}", head):
            raise Invalid(f"no field at position {i}")
        value = text[i + 4:i + 4 + int(head[2:])]
        if not value or len(value) != int(head[2:]):
            raise Invalid(f"field {head[:2]}: wrong length")
        if head[:2] in [tag for _, tag, _ in out]:
            raise Invalid(f"field {head[:2]}: twice")
        out.append((i, head[:2], value))
        i += 4 + len(value)
    return out


def is_template(tag: str) -> bool:
    return "26" <= tag <= "51" or tag in ("62", "64") or "80" <= tag <= "99"


def read_emv(text: str) -> dict[str, str | dict[str, str]]:
    if text[-8:-4] != "6304" or crc16(text[:-4]) != text[-4:].upper():
        raise Invalid("checksum")
    fields = {tag: value for _, tag, value in split(text)}
    if not text.startswith("000201"):
        raise Invalid("field 00 must come first with the value 01")
    if missing := [tag for tag in REQUIRED if tag not in fields]:
        raise Invalid(f"missing: {missing}")
    if not any("02" <= tag <= "51" for tag in fields):
        raise Invalid("no merchant account")
    for tag, pattern in FORMAT.items():
        if tag in fields and not re.fullmatch(pattern, fields[tag]):
            raise Invalid(f"field {tag}: format")
    if ("56" in fields, "57" in fields) != (fields.get("55") == "02", fields.get("55") == "03"):
        raise Invalid("fields 55, 56 and 57 don't fit together")
    return {tag: {t: v for _, t, v in split(value)} if is_template(tag) else value
            for tag, value in fields.items()}


# --- Swiss QR Code ---------------------------------------------------------------------------------

LATIN = re.compile("[\u0020-\u007e\u00a0-\u017f\u0218-\u021b\u20ac]*")


@dataclass(frozen=True)
class Address:
    name: str
    street: str
    number: str
    postcode: str
    town: str
    country: str


@dataclass(frozen=True)
class Bill:
    account: str
    creditor: Address
    amount: Decimal | None                                 # None: the payer fills it in
    currency: str
    debtor: Address | None
    kind: str                                              # QRR, SCOR or NON
    reference: str = ""
    message: str = ""
    billing: str = ""
    procedures: tuple[str, ...] = ()


def check(bill: Bill) -> None:
    qr_bill_pair(bill.account, bill.kind, bill.reference, bill.currency)       # R6
    if not re.fullmatch("[A-Z0-9]{21}", bill.account) or " " in bill.reference:
        raise Invalid("account and reference: without spaces")
    if bill.kind == "QRR" and not bill.reference.strip("0"):
        raise Invalid("QR reference: only zeros")
    for who in filter(None, (bill.creditor, bill.debtor)):
        for value, limit in zip(astuple(who), (70, 70, 16, 16, 35, 2)):
            if len(value) > limit:
                raise Invalid(f"address: {value[:12]!r}... is longer than {limit}")
        if not (who.name and who.postcode and who.town and re.fullmatch("[A-Z]{2}", who.country)):
            raise Invalid("address: name, postcode, town and country are required")
    if len(bill.message) + len(bill.billing) > 140:
        raise Invalid("message and billing information: more than 140 characters together")
    if len(bill.procedures) > 2 or any(len(p) > 100 for p in bill.procedures):
        raise Invalid("alternative procedures: at most two lines of 100 characters")
    if bill.amount is not None and not 0 <= bill.amount <= Decimal("999999999.99"):
        raise Invalid("amount: out of range")              # 0.00 only for a notification


def address_lines(who: Address | None) -> tuple[str, ...]:
    return ("S", *astuple(who)) if who else ("",) * 7


def write_swiss(bill: Bill) -> str:
    check(bill)
    lines = ["SPC", "0200", "1", bill.account, *address_lines(bill.creditor), *address_lines(None),
             "" if bill.amount is None else f"{bill.amount:.2f}", bill.currency,
             *address_lines(bill.debtor), bill.kind, bill.reference, bill.message, "EPD"]
    lines += [bill.billing, *bill.procedures] if bill.billing or bill.procedures else []
    text = "\n".join(lines)
    if len(text) > 997 or not all(LATIN.fullmatch(line) for line in lines):
        raise Invalid("text too long, or a character outside the permitted set")
    return text


def read_swiss(text: str) -> Bill:
    lines = text.replace("\r\n", "\n").split("\n")
    if lines[:3] != ["SPC", "0200", "1"]:
        raise Invalid("not a Swiss QR Code of version 2")
    if not 31 <= len(lines) <= 35 or lines[30] != "EPD" or any(lines[34:]):
        raise Invalid("wrong number of lines, or EPD isn't in line 31")
    if any(lines[11:18]):
        raise Invalid("ultimate creditor must be empty")
    if not all(LATIN.fullmatch(line) for line in lines):
        raise Invalid("character outside the permitted set")
    if lines[4] != "S" or lines[20] not in ("", "S"):
        raise Invalid("only structured addresses (type S)")
    if not lines[20] and any(lines[21:27]):
        raise Invalid("debtor without address type")
    if not re.fullmatch(r"((0|[1-9][0-9]{0,8})\.[0-9]{2})?", lines[18]):
        raise Invalid("amount: format")
    lines += [""] * (34 - len(lines))
    bill = Bill(lines[3], Address(*lines[5:11]), Decimal(lines[18]) if lines[18] else None, lines[19],
                Address(*lines[21:27]) if lines[20] else None, *lines[27:30], lines[31],
                tuple(p for p in lines[32:34] if p))
    check(bill)
    return bill


def kind_of(text: str) -> str:
    for start, name in (("000201", "EMVCo merchant-presented"), ("SPC\r\n", "Swiss QR Code"),
                        ("SPC\n", "Swiss QR Code"), ("hQVDUFYwMW", "EMVCo consumer-presented"),
                        ("BCD\r\n", "European credit transfer"), ("BCD\n", "European credit transfer")):
        if text.startswith(start):
            return name
    return "unknown"
```

The reader is stricter than some codes in circulation. It covers the common structure; the rules of each scheme (length of a key, mandatory national fields) come on top.

## 12. Test

```python
from dataclasses import replace
from decimal import Decimal

from identifiers import Invalid, make_creditor_reference, make_qr_reference
from qr_payloads import (Address, Bill, crc16, group, kind_of, read_emv, read_swiss, seal, split,
                         write_swiss)

EMVCO = ("00020101021229300012D156000000000510A93FO3230Q31280012D15600000001030812345678520441115802CN"
         "5914BEST TRANSPORT6007BEIJING64200002ZH0104最佳运输0202北京540523.7253031565502016233030412340603***"
         "0708A60086670902ME91320016A0112233449988770708123456786304A13A")
print("check value of the method:", crc16("123456789"))
print("published sample: checksum", crc16(EMVCO[:-4]), "| characters", len(EMVCO),
      "| bytes", len(EMVCO.encode()), "|", read_emv(EMVCO)["64"])

BOGOTA = seal({
    "00": "01", "01": "11", "26": group(_00="CO.COM.RBM.LLA", _05="0045678901"), "52": "5814",
    "53": "170", "58": "CO", "59": "CAFE LUNA", "60": "BOGOTA",
    "80": group(_00="CO.COM.RBM.CANAL", _01="POS"), "90": group(_00="CO.COM.RBM.TRXID", _01="000000")})
print(BOGOTA[:88], BOGOTA[88:], sep="\n")
for at, tag, value in split(BOGOTA):
    print(f"{at:4}  {tag} {len(value):02} {value}")

beat = Address("Beat Keller", "Musterweg", "4", "3011", "Bern", "CH")
luna = Address("Café Luna", "Mustergasse", "12", "3011", "Bern", "CH")
bill = Bill("CH4431999123000889012", beat, Decimal("1250.00"), "CHF", luna, "QRR",
            make_qr_reference("2026118"), "Kaffee November",
            "//S1/10/2026118/11/261201/30/109322551/32/8.1/40/0:30")
text = write_swiss(bill)
assert read_swiss(text) == bill and read_swiss(text.replace("\n", "\r\n")) == bill
at = 0
for number, line in enumerate(text.split("\n"), 1):
    print(f"{number:3} {at:4} {len(line.encode()):3}  {line}".rstrip())
    at += len(line.encode()) + 1
print("bytes", len(text.encode()), "| characters", len(text), "|", kind_of(text), "|", kind_of(BOGOTA))

euro = replace(bill, account="CH5604835012345678009", currency="EUR", kind="SCOR", billing="",
               reference=make_creditor_reference("2026118"))
gift = replace(euro, amount=None, debtor=None, currency="CHF", kind="NON", reference="", message="")
print("euro, lines 28 to 31:", write_swiss(euro).split("\n")[27:])
print("gift, lines 19 to 31:", write_swiss(gift).split("\n")[18:])
for label, bad in {
        "QR reference in EUR": lambda: write_swiss(replace(bill, currency="EUR")),
        "QR-IBAN without reference": lambda: write_swiss(replace(bill, kind="NON", reference="")),
        "address type K": lambda: read_swiss(text.replace("\nS\nBeat", "\nK\nBeat")),
        "amount 1250": lambda: read_swiss(text.replace("1250.00", "1250")),
        "amount 1'250.00": lambda: read_swiss(text.replace("1250.00", "1'250.00")),
        "one line lost": lambda: read_swiss(text.replace("3011\n", "", 1)),
        "long message": lambda: write_swiss(replace(bill, message="x" * 90)),
        "Greek name": lambda: write_swiss(replace(bill, message="Καφές")),
        "changed amount": lambda: read_emv(EMVCO.replace("23.72", "28.72")),
        "wrong length": lambda: read_emv((t := BOGOTA[:-4].replace("5909", "5908")) + crc16(t)),
        "field twice": lambda: read_emv((t := BOGOTA[:-8] + "5802CO6304") + crc16(t)),
        "no currency": lambda: read_emv(seal({"00": "01", "26": group(_00="A"), "52": "5814", "58": "CO",
                                              "59": "X", "60": "Y"})),
}.items():
    try:
        raise SystemExit(f"accepted: {label} {bad()}")
    except Invalid as error:
        print(f"refused  {label}: {error}")
```

Output:

```text
check value of the method: 29B1
published sample: checksum A13A | characters 248 | bytes 260 | {'00': 'ZH', '01': '最佳运输', '02': '北京'}
00020101021126320014CO.COM.RBM.LLA051000456789015204581453031705802CO5909CAFE LUNA6006BO
GOTA80270016CO.COM.RBM.CANAL0103POS90300016CO.COM.RBM.TRXID01060000006304A38B
   0  00 02 01
   6  01 02 11
  12  26 32 0014CO.COM.RBM.LLA05100045678901
  48  52 04 5814
  56  53 03 170
  63  58 02 CO
  69  59 09 CAFE LUNA
  82  60 06 BOGOTA
  92  80 27 0016CO.COM.RBM.CANAL0103POS
 123  90 30 0016CO.COM.RBM.TRXID0106000000
 157  63 04 A38B
  1    0   3  SPC
  2    4   4  0200
  3    9   1  1
  4   11  21  CH4431999123000889012
  5   33   1  S
  6   35  11  Beat Keller
  7   47   9  Musterweg
  8   57   1  4
  9   59   4  3011
 10   64   4  Bern
 11   69   2  CH
 12   72   0
 13   73   0
 14   74   0
 15   75   0
 16   76   0
 17   77   0
 18   78   0
 19   79   7  1250.00
 20   87   3  CHF
 21   91   1  S
 22   93  10  Café Luna
 23  104  11  Mustergasse
 24  116   2  12
 25  119   4  3011
 26  124   4  Bern
 27  129   2  CH
 28  132   3  QRR
 29  136  27  000000000000000000020261183
 30  164  15  Kaffee November
 31  180   3  EPD
 32  184  53  //S1/10/2026118/11/261201/30/109322551/32/8.1/40/0:30
bytes 237 | characters 236 | Swiss QR Code | EMVCo merchant-presented
euro, lines 28 to 31: ['SCOR', 'RF052026118', 'Kaffee November', 'EPD']
gift, lines 19 to 31: ['', 'CHF', '', '', '', '', '', '', '', 'NON', '', '', 'EPD']
refused  QR reference in EUR: QR-bill: QR reference only in CHF
refused  QR-IBAN without reference: QR-bill: QR-IBAN and QR reference only together
refused  address type K: only structured addresses (type S)
refused  amount 1250: amount: format
refused  amount 1'250.00: amount: format
refused  one line lost: wrong number of lines, or EPD isn't in line 31
refused  long message: message and billing information: more than 140 characters together
refused  Greek name: text too long, or a character outside the permitted set
refused  changed amount: checksum
refused  wrong length: no field at position 81
refused  field twice: field 58: twice
refused  no currency: missing: ['53']
```

## 13. Test cases for a reader

| Case | EMVCo | Swiss |
|---|---|---|
| Name with an accent | Length in characters, checksum in bytes | Limit in characters |
| Scheme under another tag from 26 to 51 | Must be found by its GUI | – |
| Fields in another order | Accept, except 00 and 63 | Refuse |
| Two schemes in one code | Choose one that you support | – |
| CR+LF instead of LF | – | Accept |
| Lines 32 to 34 missing or empty | – | Accept |
| Amount missing | Ask the payer | Ask the payer |
| Amount `0.00` | Readable, but don't send an order | Notice, no payment |
| Amount with comma or apostrophe | Refuse | Refuse |
| Small letters in the checksum | Accept, write capitals | – |
| Address type `K` | – | Old bill: refuse with a clear message |
| Same code scanned twice | Dynamic: one payment per reference | Warn: same creditor, reference and amount |

## Sources

- **EMVCo**: [QR codes](https://www.emvco.com/emv-technologies/qr-codes/) for the versions and the bulletin; [merchant-presented specification 1.1, public copy](https://mvallim.github.io/emv-qrcode/docs/EMVCo-Merchant-Presented-QR-Specification-v1.1.pdf) for the order of the fields, the tip indicator, tag 62. Search summaries. The complete tables in sections 2 and 3 and the sample are general knowledge of the specification. The sample's checksum was recalculated and is right.
- **Colombia, rules**: [Banco de la República, circular DSP-465 of 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf), 3.4.6 and 3.4.7. Read directly. [Circular Externa 005 of 2023](https://normograma.com/keralty/compilacion/docs/circular_superfinanciera_0005_2023.htm): search summary. The industry document quotes the two years and the date for the plan; the use of the EMVCo format is confirmed by the [central bank's technical paper on Bre-B](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/publicaciones/archivos/documento-tecnico-bre-b-febrero-2026.pdf), read directly.
- **Colombia, fields**: [ACH Colombia, version 1.5](https://www.achcolombia.com.co/documents/d/guest/easpbv-campos-qrcode-emvco-industria-v1-5-2026), read directly, complete, with its log of changes. The same file is at [Redeban](https://www.redeban.com/sites/default/files/2026-02/EASPBV-Campos-QRCode-EMVCo-Industria-v1.5-2026.pdf). The six zeros in a static code come from a search extract of [Credibanco's consolidated specification 6.2](https://www.credibanco.com/wp-content/uploads/2025/02/Especificaciones-consolidadas-QR-EMVco-V6.2.pdf) and version 1.4.
- **Switzerland**: [SIX, Implementation Guidelines for the QR-bill 2.4](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/ig-qr-bill-v2.4-en.pdf). Read directly. The mapping of `QRR` and `SCOR` in section 8: [SIX, credit transfers 2026](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-credit-transfer-sps-2026-en.pdf), search summary; the place of the message is general knowledge. Combined addresses before version 2.3: revision history of 2.4, and general knowledge for the letter `K`.
- **European code**: general knowledge of the guideline EPC069-12.
- Persons, addresses, the merchant code and the invoice are invented. The Swiss account numbers are public example numbers.

Checked on 22 and 23 December 2026.
