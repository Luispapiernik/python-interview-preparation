# R7 — Reason codes

> Codes for declined card payments, disputes, and returned or rejected transfers and debits, each with the next step for a program.

**Level:** reference · **Version:** 1, 23 December 2026 · **Used by:** G5.3, G6.2 to G6.14, G9.1, G9.7 to G9.9, G12.7, G12.8, G16.4, G17.2, C3.7, B5, B6, B7, B10

---

## 1. Which table?

| Event | Who says no | Did money move? | Codes | Section |
|---|---|---|---|---|
| **Decline** of a card payment | Issuer, or the network for it | No | Field 39 of ISO 8583 | 2, 3 |
| **Dispute** | Cardholder, through the issuer | Yes, it moves back | Reason codes of the scheme | 4 |
| **Rejection** of a transfer or debit | A bank or the system, before settlement | No | ISO 20022 codes | 5, 7 |
| **Return** | Receiving bank, after settlement | Yes, a second movement | ISO 20022 codes; ACH return codes | 5, 6 |
| **Refund** of a direct debit | Payer, by right | Yes | ISO 20022 codes; ACH return codes | 5, 6 |
| **Recall** | Sender's bank asks | Only if the answer is yes | ISO 20022 codes | 5 |

Rules for every table:

| # | Rule |
|---|---|
| 1 | The key is **system and code**, never the code alone. Section 8 shows collisions |
| 2 | Store three things: the raw code, the raw text if any, and your own class |
| 3 | An unknown code is a valid input. Treat it as "unclear", raise an alert, never crash (G17.1) |
| 4 | The table is versioned data with a valid-from date |
| 5 | A timeout has no reason code. It belongs to the unknown outcome (G9.7), not in these tables |
| 6 | The customer sees less than you know: never "stolen card", never facts about the payee |
| 7 | Decide by the class, report by the raw code |

Classes for the next step, the same as in G12.7:

| Class | Meaning | Program |
|---|---|---|
| `never` | Will not work with this card, account or agreement | Stop; ask for another payment method |
| `retry_later` | Same data, another time | Plan, within the limits of section 3 |
| `fix_data` | Works only with corrected data | Ask the customer, or the updater; then once more |
| `other_method` | Unclear, or authentication is needed | Authenticate, or offer another method |

Postings (R1): a decline and a rejection before settlement create none, apart from giving back what was already booked (R1 P3, A6). Return: R1 P4 for a payout, A7 for a transfer. Direct debit given back: R1 A10. Dispute: R1 D1 to D9.

## 2. Declines: response codes, field 39

**Visa cat.** is Visa's category for further attempts, section 3.1. "–" = no category found, or the code isn't in Visa's list. The class is our proposal; the acquirer's list decides.

### 2.1 Approvals

| Code | Meaning |
|---|---|
| `00` | Approved |
| `08` | Approved, check identity |
| `10` | Approved for a part of the amount; read the amount in the answer |
| `11` | Approved, VIP |
| `85` | No reason to decline: answer to a card check without an amount |

### 2.2 The card or the account

| Code | Meaning | Visa cat. | Class |
|---|---|---|---|
| `04` | Keep the card, no fraud stated | 1 | `never` |
| `07` | Keep the card, special conditions | 1 | `never` |
| `14` | Card number doesn't exist | 1 | `never` with this number; when typed, let the customer check it |
| `15` | No such issuer | 1 | `never`; check your BIN table |
| `39` | No credit account | 2 | `other_method` |
| `41` | Lost card | 1 | `never` |
| `43` | Stolen card | 1 | `never` |
| `46` | Account closed | 1 | `never`; updater once |
| `52`, `53` | No current account, no savings account | 2 | `fix_data`: other account type |
| `54` | Expired, or expiry date missing | 3 | `fix_data` |
| `62` | Restricted card, for example not valid in this country | 2 | `other_method` |
| `78` | Blocked, or not activated yet (Visa). Account not found (Mastercard) | 2 | `other_method` |

### 2.3 Money and limits

| Code | Meaning | Visa cat. | Class |
|---|---|---|---|
| `51` | Not enough money or credit | 2 | `retry_later` |
| `61` | Amount limit exceeded | 2 | `retry_later` |
| `65` | Limit on the number of payments. At Mastercard also: authentication needed | 2 | `retry_later`; Mastercard online: `other_method` |
| `13` | Invalid amount | 4 | `fix_data`: look for a bug |
| `N4` | Cash above the limit | 2 | `retry_later` |
| `Z5` | Amount not supported for this account | 2 | `other_method` |

### 2.4 Proof: PIN, security code, authentication

| Code | Meaning | Visa cat. | Class |
|---|---|---|---|
| `55` | PIN wrong or missing | 3 | `fix_data`: enter again |
| `75` | PIN tries used up | 2 | `other_method` |
| `86` | PIN can't be checked | 2 | `retry_later` |
| `70` | PIN needed (Visa). Contact the issuer (Mastercard) | 4; 3 in Europe | `other_method` |
| `1A` | Customer authentication needed (Visa) | 4; 3 in Europe | `other_method`: 3-D Secure (G12.12) |
| `82` | Card verification or chip check failed (Visa). Policy (Mastercard) | 3 | `fix_data`; Mastercard: `other_method` |
| `N7` | Security code (CVV2) wrong | 3 | `fix_data` |
| `6P` | Identity data don't match | 3 | `fix_data` |
| `88` | Cryptographic failure | – | Look for a technical fault, field 55 first |

### 2.5 Trust, rules, general refusal

| Code | Meaning | Visa cat. | Class |
|---|---|---|---|
| `01`, `02` | Ask the issuer | 4 | `other_method` |
| `05` | Do not honour: a no without a reason | 4 | `other_method` |
| `57` | Not permitted for this card | 1 | `never` for this kind of payment |
| `58` | Not permitted for this terminal or acquirer | 4 | `other_method`; check the merchant's settings |
| `59` | Suspected fraud | 2 | `other_method`; don't repeat automatically |
| `63` | Security violation | 4 | `other_method` |
| `79` | Life cycle: card data are out of date (Mastercard) | – | `fix_data`; follow the advice code |
| `83` | Fraud or security (Mastercard; Visa from 25 July 2026) | 2 | `other_method`; follow the advice code |
| `93` | Forbidden by law | 2 | `never` |
| `5C` | Not supported or blocked by the issuer | 2 | `other_method` |
| `9G` | Blocked by the cardholder | 2 | `other_method`; tell the customer to look in the bank's app |

Customer has stopped payments (Visa), all category 1 and `never`:

```text
 R0   this payment was stopped
 R1   the authorisation for this agreement was revoked
 R3   all authorisations for this merchant were revoked
```

### 2.6 Technical

| Code | Meaning | Visa cat. | Class |
|---|---|---|---|
| `03` | Invalid merchant | 2 | `other_method`; check the merchant's settings |
| `06` | Error | – | `retry_later` |
| `12` | Invalid transaction | 1 | `never` in this form; look for a bug |
| `19` | Enter again | 2 | `retry_later`, once |
| `30` | Format error | – | Bug. No repetition |
| `68` | Answer came too late | – | ⚠️ Outcome may be unknown: reverse (G9.7) |
| `91` | Issuer or its system not available | 2 | `retry_later` |
| `92` | No route to the issuer | – | `other_method`; check the BIN table |
| `94` | Duplicate | – | Don't repeat; find the first one |
| `96` | System error | 2 | `retry_later` |
| `N3` | Cash service not available | 2 | `other_method` |

### 2.7 Same meaning, other names

| Meaning | ISO 8583:1987 | ISO 8583:1993 | ISO 20022 | ACH |
|---|---|---|---|---|
| No funds | `51` | `116` | `AM04` | R + 01 |
| Account closed | `46`, often `05` | `100` | `AC04` | R + 02 |
| Account not found | `14` | `111` | `AC01` | R + 03, R + 04 |
| Account blocked | `62`, `78`, often `05` | `104` | `AC06` | R + 16 |
| Not permitted | `57` | `119` | `AG01` | R + 20 |
| Duplicate | `94` | `913` | `AM05` | R + 24 |
| Other side not available | `91` | `907` | `AB08` | – |

A translation loses detail (G17.2). Keep the first code.

## 3. Further attempts after a decline

### 3.1 Visa

| Category | Name in our words | Further attempts with this card |
|---|---|---|
| 1 | Issuer will never approve | **None** |
| 2 | Issuer can't approve now | At most 20 in 30 days |
| 3 | Data need checking | At most 20 in 30 days |
| 4 | All other codes | At most 20 in 30 days |

| Edition | State |
|---|---|
| 17 April 2021 | Categories 2 to 4: 15 in 30 days. `03`, `62`, `78`, `93` moved from 1 to 2 |
| 25 May 2025 | Limit 20, according to processors (G12.7) |
| 18 April 2026 | Visa Core Rules, table 7-2: 20 in 30 days, as quoted by the source below |

Some pages still name 15. A fee applies to each attempt above the limit or after category 1; the amounts are in the acquirer's price list.

### 3.2 Mastercard: merchant advice code (MAC)

It comes beside the response code, in field 48, subelement 84. If the advice names a stop or a waiting time, it decides.

| MAC | Meaning in our words | Class |
|---|---|---|
| 01 | New card data exist: ask the updater | `fix_data` |
| 02 | Not now | `retry_later` |
| 03 | Don't try again | `never` |
| 04 | Token requirements not fulfilled | `fix_data`: technical |
| 05 | Negotiated value not approved | `other_method` |
| 21 | Agreement cancelled | `never` |
| 22 | Merchant doesn't qualify for the product code | Check the settings |
| 24 · 25 · 26 | Try after 1 hour · 24 hours · 2 days | `retry_later` |
| 27 · 28 · 29 · 30 | Try after 4 · 6 · 8 · 10 days | `retry_later` |
| 40 | Prepaid card that can't be topped up | Ask for another card for renewals |
| 41 | Virtual number for one use | Ask for another card for renewals |
| 42 | Limit of a sanctions score exceeded | Manual work |
| 43 | Virtual number for several uses | Information |
| 44 | Still in process | Ask for the result; don't repeat |
| 45 | Repeat with PIN | `other_method` |

Another attempt after 03 within 30 days costs a fee, and G12.7 names the same for 21. Processors also report two limits per merchant and card: stop after 10 refusals in a row within 24 hours, and after 35 refusals of the same amount within 30 days (secondary sources).

## 4. Disputes

### 4.1 Visa

| Code | Claim | Issuer's period | Evidence that answers it |
|---|---|---|---|
| **10** | **Fraud** | | |
| 10.1 | Counterfeit chip card at a terminal without chip | 120 days | Chip was read; terminal certification |
| 10.2 | Lost or stolen card, liability shift | 120 days | Chip read, PIN |
| 10.3 | Other fraud, card present | 120 days | Chip or contactless data, receipt |
| 10.4 | Other fraud, card not present | 120 days | 3-D Secure result; two earlier undisputed payments (Compelling Evidence 3.0) |
| 10.5 | Transaction named by a monitoring programme | 120 days from the report | Little; handle the programme |
| **11** | **Authorisation** | | |
| 11.1 | Card was on the list of blocked cards | 75 days | ⚠️ Only disputes processed until 23 October 2026 |
| 11.2 | Declined, and presented anyway | 75 days | Approval record |
| 11.3 | No approval, or presented too late | 75 days | Approval with amount and date, capture date |
| **12** | **Processing error** | | |
| 12.1 | Presented too late | – | ⚠️ Old: for transactions since 13 April 2024 use 11.3 |
| 12.2 | Wrong kind of transaction, for example a sale instead of a refund | 120 days | Receipt, clearing record |
| 12.3 | Wrong currency | 120 days | Consent to the currency conversion |
| 12.4 | Wrong card number | 120 days | Authorisation and clearing record |
| 12.5 | Wrong amount | 120 days | Signed or confirmed amount |
| 12.6.1 | Processed twice | 120 days | Two orders for two payments |
| 12.6.2 | Paid in another way | 120 days | No other payment received |
| 12.7 | Invalid data in the authorisation | 75 days | Correct date, category, country |
| **13** | **Consumer dispute** | | |
| 13.1 | Not received | 120 days | Proof of delivery, access log |
| 13.2 | Recurring payment after cancellation | 120 days | Terms, log of the cancellation |
| 13.3 | Not as described, or defective | 120 days | Product page on that day, messages |
| 13.4 | Counterfeit goods | 120 days | Proof of origin |
| 13.5 | Misrepresentation | 120 days | Archived offer and advertising |
| 13.6 | Refund not received | 120 days | Refund with date and reference |
| 13.7 | Goods or service cancelled | 120 days | Terms shown before payment, refund |
| 13.8 | Money sent to a card wasn't accepted | 120 days | Records of the receiving side |
| 13.9 | Cash not received | 120 days | Journal of the cash machine |

The period runs in calendar days, normally from the processing date. For goods and services it may run from the expected or actual delivery, with an end after 540 days. In 13.3 and 13.5 it can be 60 days after a failed negotiation. The acquirer usually has 30 days per stage; the merchant gets less (G9.8). One processor also lists 12.8 and 13.10 for other cases; the source of the periods doesn't.

| Workflow | Codes | First answer of the merchant's side |
|---|---|---|
| Allocation | 10 and 11 | Pre-arbitration |
| Collaboration | 12 and 13 | Response with evidence |

### 4.2 Mastercard

| Code | Claim | Family of G9.8 | Status |
|---|---|---|---|
| 4837 | Cardholder didn't authorise | Fraud | Main code |
| 4849 | Questionable merchant activity | Fraud | Merchants under observation |
| 4870 | Chip liability shift | Fraud | |
| 4871 | Chip and PIN liability shift: lost, stolen, never received | Fraud | |
| 4840 | Fraudulent processing of several transactions | Fraud | Found at one processor only |
| 4863 | Cardholder doesn't recognise the payment | Fraud | Found at one processor only |
| 4808 | Authorisation missing or not valid | Authorisation | Main code |
| 4807, 4812 | Card on a warning list; account number not on file | Authorisation | Moved into 4808 |
| 4834 | Error at the point of interaction: twice, wrong amount, too late, other payment | Processing | Main code |
| 4831, 4846 | Amount differs; currency code wrong | Processing | 4831 moved into 4834 |
| 4853 | Cardholder dispute: not received, not as described, cancelled, refund missing | Consumer | Main code |
| 4841 | Cancelled recurring payment or digital goods | Consumer | Often under 4853 |
| 4855, 4860 | Not provided; refund not processed | Consumer | Often under 4853 |
| 4854 | Cardholder dispute, only United States | Consumer | |
| 4859 | Addendum, no-show, cash machine | Consumer | |
| 4850 | Dispute about instalments, some countries | Consumer | |

Pre-arbitration exists for all codes except 4808, 4870 and 4871; there the next step is arbitration (Adyen). Reports of debit cards can show two digits: `37` for 4837.

### 4.3 American Express

The code is a letter and two digits. Letter and number stand in separate columns here.

| Letter | No. | Claim |
|---|---|---|
| **A** | 01 | Amount above the approval |
| | 02 | No valid approval |
| | 08 | Approval had expired |
| **C** | 02 | Refund not processed |
| | 04 | Goods returned or refused |
| | 05 | Goods or services cancelled |
| | 08 | Not received, or only partly |
| | 14 | Paid in another way |
| | 18 | No-show, or deposit cancelled |
| | 28 | Recurring payment cancelled |
| | 31 | Not as described |
| | 32 | Damaged or defective |
| **F** | 10 | Imprint missing |
| | 14 | Several charges for one sale |
| | 24 | Card member didn't authorise |
| | 29 | Card not present |
| | 30 | Counterfeit chip card |
| | 31 | Lost, stolen or not received chip card |
| **M** | 01 | Merchant has authorised the chargeback |
| | 10 | Car rental: damage, theft, loss of use |
| **P** | 01 | Card number not assigned |
| | 03 | Refund processed as a charge |
| | 04 | Charge processed as a refund |
| | 05 | Wrong amount |
| | 07 | Submitted too late |
| | 08 | Charged twice |
| | 22 | Card number doesn't match |
| | 23 | Currency differs |
| **R** | 03 | Answer to a request not sufficient |
| | 13 | No answer to a request |

### 4.4 One model for all schemes

| Own reason | Visa | Mastercard | American Express | Prevent with |
|---|---|---|---|---|
| `fraud_card_present` | 10.1 to 10.3 | 4870, 4871, 4837 | F 10, 24, 30, 31 | Chip, no fallback |
| `fraud_online` | 10.4 | 4837 | F 29 | 3-D Secure, risk engine |
| `no_approval` | 11.2, 11.3 | 4808 | A 01, 02, 08 | Guard in the state machine |
| `duplicate` | 12.6.1 | 4834 | P 08, F 14 | Idempotency |
| `paid_otherwise` | 12.6.2 | 4834 | C 14 | Close the order at the till |
| `wrong_amount` | 12.5 | 4834 | P 05 | Amount from the order |
| `wrong_currency` | 12.3 | 4834, 4846 | P 23 | Show the choice, store consent |
| `not_received` | 13.1 | 4853, 4855 | C 08 | Tracking, honest delivery dates |
| `not_as_described` | 13.3 to 13.5 | 4853 | C 31, 32 | Versioned product page |
| `cancelled_subscription` | 13.2 | 4853, 4841 | C 28 | One source for cancellations |
| `cancelled_order` | 13.7 | 4853 | C 04, 05, 18 | Clear terms |
| `refund_missing` | 13.6 | 4853, 4860 | C 02 | Refund with tracking |

A new code gets the own reason `other` until a person has decided. Keep family, deadline and required evidence in the same versioned table (G9.8, section 9).

## 5. SEPA and other rails with ISO 20022

### 5.1 Where the code stands

| Message | Event | Element with the reason |
|---|---|---|
| `pacs.002`, `pain.002` | Rejection, status `RJCT` | `StsRsnInf/Rsn/Cd` |
| `pacs.004` | Return, refund | `RtrRsnInf/Rsn/Cd` |
| `pacs.007` | Reversal by the creditor's side | `RvslRsnInf/Rsn/Cd` |
| `camt.056` | Request to cancel: recall | `CxlRsnInf/Rsn/Cd` |
| `camt.029` | Answer to it | `CxlStsRsnInf/Rsn/Cd` |

`Cd` holds a code of the external list, `Prtry` a private one. A parser must accept both. ISO 20022 publishes the external lists again after the end of February, May, August and November. Each rail allows only a part of them.

### 5.2 Codes in SEPA

SCT = credit transfer, Inst = instant credit transfer, SDD = direct debit.
**J** rejection · **R** return · **F** refund by the payer · **V** reversal by the creditor · **Q** request to give back · **N** negative answer · **Y** positive answer.

| Code | Meaning | SCT | Inst | SDD | Next step of the sender or creditor |
|---|---|---|---|---|---|
| `AB05` | Payee's bank didn't answer in time | – | J | – | Not executed. A new order is allowed |
| `AB06` | System or intermediary ran out of time | – | J | – | As above |
| `AB07` | An institution is offline | – | J | – | Later, or ordinary transfer |
| `AB08` | Payee's bank is offline | – | J | – | Later, or ordinary transfer |
| `AB09`, `AB10` | Error at the payee's bank, at the system | – | J | – | Later |
| `AC01` | Account number wrong or unknown | J R | J R | J R | `fix_data` |
| `AC03` | Money went to the wrong account | Q | Q | – | Payer's request, answer open |
| `AC04` | Account closed | R N | J N | J R | `never`; ask for a new account |
| `AC06` | Account blocked | R | J | J R | `other_method` |
| `AC13` | Consumer account in a scheme for companies | – | – | J R | Use the Core scheme |
| `AG01` | Not allowed on this account, for example savings | R | J | R | `never` with this account |
| `AG02` | Wrong operation code, sequence or format | J R | J | J R | Technical fault |
| `AG09` | Original payment not received | – | J | – | Investigate |
| `AG10`, `AG11` | Institution, payee's bank suspended | – | J | – | Other rail |
| `AM02` | Above the maximum amount | – | J | – | Smaller amount or other rail |
| `AM04` | No funds. In an answer to a recall: at the payee | N | N | J R | SDD: `retry_later` |
| `AM05` | Duplicate | J R | J | J R V | Find the first one |
| `AM09` | Wrong amount | Q | Q | – | Payer's request |
| `AM23` | Above the settlement limit | – | J | – | Later: liquidity of an institution |
| `ARDT` | Already returned | N | N | – | Look for the return |
| `ARJT` | Already rejected | N | – | – | Look for the rejection |
| `BE04` | Payee's address missing or wrong | R | J | – | `fix_data` |
| `BE05` | Creditor identifier wrong | – | – | J R | `fix_data` |
| `CNOR`, `DNOR` | Creditor's, debtor's bank isn't registered in the system | J, `CNOR` also R | J | J | Check reachability before sending |
| `CUST` | Wish of the payer; or refusal of the payee | Q N | Q N | – | Answer open |
| `DUPL` | Sent twice | Q | Q | – | Recall at once |
| `ED05` | Settlement failed | J | – | J | Later |
| `FF01` | File format wrong | J | J | J | Technical fault |
| `FOCR` | Positive answer to a recall | Y | Y | – | Match with the recall |
| `FRAD` | Fraud | Q | Q | – | Recall at once, open a case |
| `LEGL` | Legal reasons | N | N | – | Don't reveal more |
| `MD01` | No mandate; as a refund: not authorised | – | – | J R F | `never` until the mandate is found |
| `MD02` | Mandate data missing or wrong | – | – | J | `fix_data` |
| `MD06` | Payer wants an authorised debit back | – | – | F | Stop, contact the customer |
| `MD07` | Account holder has died | R | J | J R | `never`; a person handles it |
| `MS02` | Refused by the customer, no reason | R | J | J R F V | Stop, contact the customer |
| `MS03` | No reason given by the bank | J R | J | J R V | `other_method` |
| `NOAS` | Payee doesn't answer | N | N | – | Legal way |
| `NOOR` | Original never received | N | N | – | Investigate |
| `RC01` | BIC wrong | J R | J | J R | `fix_data` |
| `RR01` | Payer's account or id missing | J R | J | J R | `fix_data` |
| `RR02`, `RR03` | Payer's, payee's name or address missing | J R | J | J R | `fix_data` |
| `RR04` | Regulatory reason | J R | J | J R | Manual work |
| `SL01` | Special service of the payer's bank, for example a block of creditors | – | – | J R | Stop, contact the customer |
| `TECH` | Technical fault created wrong payments | Q | Q | – | Recall at once |
| `TM01` | After the cut-off time | J | J | – | Next business day |

Notes:

- `MS03` often hides `AM04` or `MD07`, because in some countries data protection forbids the real reason.
- `TM01` isn't the code for a time-out. In TIPS a timeout is `AB05` or `AB06` for the payer's side; `TM01` appears only towards the payee's bank.
- Less common in SCT: `CERI`, `ERIN`, `NERI` (extended remittance information); `ACNR`, `ACVA`, `CVAA`, `MODI`, `RJNR`, `RJVA`, `RNPR` (inquiries about missing payments and value dates).

### 5.3 Periods

| Event | Period | Lesson |
|---|---|---|
| Return of an SCT | 3 banking business days after settlement | G6.4 |
| Return of an SDD | 5 business days Core, 3 days B2B | G6.5 |
| Refund without a reason, SDD Core | 8 weeks | G6.5 |
| Refund, not authorised, SDD | 13 months | G6.5 |
| Recall for `DUPL`, `TECH` | 10 banking business days | G5.3 |
| Recall for `FRAD` | 13 months | G5.3 |

### 5.4 Pix

Codes for a return (*devolução*) in `pacs.004`:

| Code | Meaning |
|---|---|
| `MD06` | Asked for by the payee: an ordinary refund |
| `BE08` | Operating fault, special return mechanism |
| `FR01` | Well-founded suspicion of fraud, special return mechanism |
| `SL02` | Pix cash services; the sources differ on the exact use, and the central bank's guide doesn't mention it |

`MD06` is a warning about rule 1 of section 1: in SEPA it is a refund that the *payer* takes back from a direct debit.

### 5.5 Bre-B

| Question | State |
|---|---|
| Who may reject, and when? | The systems and their participants, only before the acceptance (DSP-465, 5.2.1) |
| Time limits | 45 seconds until the first confirmation of the settlement mechanism; 10 seconds for looking up a key. A time-out is reported to the payer at once (annex 5) |
| Reasons at the settlement mechanism | Not enough money in the settlement account, and those defined in the circular (DSP-471) |
| Official code list | One standard list for systems and participants. Annex 5, 2.1 refers to DSP-471 for it, and DSP-471 to a technical specification that the central bank gives only to the operators. **Not public** |
| Other codes | A system may add its own codes for events outside the list and must report them to the central bank (annex 5, 2.1.2) |
| Text for the customer | At least: the operation couldn't be processed. A code may be shown only with a short description. If the payer's or payee's side is out of service, the message says so (annex 5, 2.2) |
| Fault after the acceptance | Not a rejection: tell the customer that the payment is processed and how long completion will take (annex 5, 2.2.6) |

Use own names and map the official codes to them when you have access to the specification. The names are ours; the cases are those of C3.7.

| Own reason | Who has the problem | Class | Text for the payer |
|---|---|---|---|
| `key_unknown`, `key_blocked` | Payee | `fix_data` | "This key can't be used" |
| `amount_over_limit` | Payer | `fix_data` | The limit |
| `payer_no_funds` | Payer | `retry_later` | "Not enough balance" |
| `payer_risk` | Payer's side | `other_method` | "Payment stopped for your security" |
| `institution_no_liquidity` | Payer's institution | `retry_later` | "Service interrupted". Never "no funds" |
| `payee_risk` | Payee's side | `other_method` | "The payment couldn't be delivered" |
| `payee_account_unusable` | Payee | `never` with this key | "The payment couldn't be delivered" |
| `party_unavailable` | Institution or system | `retry_later` | "Service interrupted" |
| `time_out` | Unknown | None: ask for the status first | "In progress" |

### 5.6 Colombia: CENIT and ACH Colombia

These batch systems use the form of the American codes, a letter R and two digits, but not all of the meanings. The table shows the central bank's list for CENIT of 28 November 2023. **D** = debit entry, **C** = credit entry, **P** = also for the *prenota*, the test entry without money. ⚠️ marks a meaning that differs from section 6.1.

| No. | Meaning in CENIT | For | Class |
|---|---|---|---|
| 01 | No funds. Also usable by the operator | D | `retry_later` |
| 02 | Account closed, by the customer or by the bank | D C P | `never`; new account |
| 03 | ⚠️ Number reserved for a branch, but not yet given to a customer | D C P | `fix_data` |
| 04 | Account number invalid, or the account doesn't exist | D C P | `fix_data` |
| 06 | Returned at the request of the sender. Full amount only; after the credit only if the money is still there | D C | Match with the request |
| 07 | Customer has revoked the authorisation for good | D | `never` |
| 08 | Customer has stopped this one debit | D | Contact the customer |
| 09 | Balance exists, but isn't available | D | `retry_later` |
| 10 | ⚠️ No *prenota*, or no agreement with the customer found | D | `fix_data`: authorisation first |
| 12 | ⚠️ Customer says that this originator isn't authorised | D | `never` |
| 13 | ⚠️ Customer rejects this debit: amount, date, duplicate, cancelled authorisation | D | Contact the customer |
| 14 | Representative of the customer has died or lost the power | D P | Manual work |
| 15 | Account holder has died | D P | Manual work |
| 16 | Account inactive, or blocked; also when a limit is exceeded, or by a court order | D C P | `other_method` |
| 17 | ⚠️ Identity number doesn't match the account | D C P | `fix_data` |
| 20 | Special account that can't receive this entry; also an account on a sanctions list | D C P | `never` with this account; compliance |
| 23 | Payee refuses the credit: wrong amount, unknown sender. Claim up to 15 days after the payment | C | Contact the payee |
| 29 | A company says that the originator isn't authorised | D P | `never`; contact the company |
| 31 | ⚠️ Test entry of a debit without the mandatory additional information | P | `fix_data` |
| 32 | ⚠️ Credit without the mandatory additional information | C | `fix_data` |
| 33 | ⚠️ Limit of an electronic deposit exceeded | D C | `fix_data`: smaller amount |
| 34 | ⚠️ Cancelled by the sending institution before settlement | D C P | Look for the reason at home |
| 35 | ⚠️ Kind of account wrong, for example savings instead of current | D C P | `fix_data` |

| Return of a return | Meaning |
|---|---|
| 60 | Asked for by the receiving institution |
| 61, 67, 68, 69 | Sent to the wrong institution; duplicate; too late; several errors |
| 62 to 66 | Changed or wrong: sequence number, amount, identity number, transaction code, originator |
| 70 to 74 | Changed or wrong: account number, optional data, kind of service, batch description; 74: returned with 32 although the information was there |

That ACH Colombia uses the same meanings is *inferred* (C2.4). Ask the operator or your bank for its list.

### 5.7 Switzerland

SIC and the instant service use ISO 20022 messages. The guidelines for the traffic between banks weren't read for this table. For **orders of customers**, the Swiss Payment Standards 2026 name in `pain.001` the code that comes back in `pain.002`. The check behind each code is in our words; `CH` codes belong to the external list, too.

| Code | Reported for |
|---|---|
| `FF01` | File doesn't pass the schema: the whole message is refused |
| `DU01`, `DU02`, `DU05` | Duplicate: message id within at least 90 days, payment block, instruction |
| `AM18`, `AM10` | Number of payments wrong or above 99,999; control sum wrong. The whole message is refused |
| `DT01`, `DT06`, `CH03`, `CH04` | Date invalid; date changed to the next business day; date too far ahead; too far back |
| `AM01`, `AM02`, `AM03`, `CURR`, `CH20` | Amount zero, too large, currency not allowed or wrong, number of decimals |
| `AC01`, `BE09`, `RC01` | Account number, its country code, bank identifier |
| `CH07` | Element present at block level **and** at payment level |
| `CH16`, `CH17`, `CH21` | Content of an element wrong; element not allowed here; mandatory element missing |

The meanings of the `DT`, `AM` and `CH` codes are partly general knowledge; the guideline shows the code beside the element.

## 6. United States and United Kingdom

### 6.1 ACH return codes

A code is the letter **R** and the two digits of the first column. The originating bank is the ODFI, the receiving bank the RDFI.

| No. | Meaning | Period | Class |
|---|---|---|---|
| **01** | No funds | 2 banking days | `retry_later`, at most twice |
| **02** | Account closed | 2 banking days | `never`; new account |
| **03** | No account, or not found | 2 banking days | `fix_data` |
| **04** | Account number has a wrong structure | 2 banking days | `fix_data` |
| 05 | Consumer debited with a code for companies, not authorised | 60 days | `never` |
| 06 | Returned at the request of the ODFI | None | Match with the request |
| **07** | Customer has revoked the authorisation | 60 days | `never` |
| 08 | Payment stopped | 2 banking days | Contact the customer |
| 09 | Money not collected yet | 2 banking days | `retry_later`, at most twice |
| **10** | Originator unknown, or not authorised | 60 days | `never` |
| 11 | Authorised, but other terms (amount, date) | 60 days | `fix_data`: corrected entry within 60 days |
| 12 | Account sold to another bank | 2 banking days | `fix_data` |
| 13 | Routing number invalid | Next file | `fix_data` |
| 14 | Representative of the payee has died | 2 banking days | Manual work |
| 15 | Account holder or beneficiary has died | 2 banking days | Manual work |
| 16 | Account frozen, or sanctions instruction | 2 banking days | `never`; compliance |
| 17 | Record can't be processed; also questionable entry | 2 banking days | Check for fraud |
| 18 | Effective date wrong | Next file | Technical fault |
| 19 | Amount field wrong | Next file | Technical fault |
| 20 | Account doesn't allow transactions | 2 banking days | `never` with this account |
| 21 | Company id invalid | 2 banking days | `fix_data` |
| 22 | Individual id invalid | 2 banking days | `fix_data` |
| 23 | Receiver refuses the credit | On refusal | Contact the receiver |
| 24 | Duplicate | 2 banking days | Find the first one |
| 25 to 28 | Addenda, mandatory field, trace number, check digit wrong | Next file | Technical fault |
| **29** | Company didn't authorise | 2 banking days | `never`; contact the company |
| 31 | Return allowed by agreement (codes CCD, CTX) | By agreement | Match with the agreement |
| 32 | RDFI can't settle | Next file | Later |
| 33 | Return of a special cheque entry (XCK) | 60 days | Manual work |
| 34 | Bank participates only in a limited way | Next file | Other rail |
| 35, 36 | Debit, credit not allowed in this case | Next file | Technical fault |
| 37, 38, 39 | Paper cheque was also presented; stopped; not suitable | 60 days; 39: 2 banking days | Find the paper |
| 50 to 53 | Cheque presented again as an entry (RCK) | 51 and 53: 60 days | Manual work |
| 80 to 85 | International entries: coding, no participation, foreign bank id, settlement, gateway | Differs | Manual work |

| Group | Codes | Who | Period |
|---|---|---|---|
| Enrolment entries refused | 40 to 47 | Government agency | – |
| Dishonoured return: "your return is wrong" | 61, 62, 67 to 70 | ODFI | 5 banking days |
| Contested: "my return was right" | 71 to 77 | RDFI | 2 banking days |

`60 days` = calendar days, and the RDFI needs the customer's written statement.

| Rate measured by Nacha | Codes | Limit |
|---|---|---|
| Unauthorised | 05, 07, 10, 11, 29, 51 | 0.5% |
| Administrative | 02, 03, 04 | 3.0% |
| All debit returns, RCK entries excluded | All | 15.0% |

**Notification of change.** Not a return: the entry was settled, and the RDFI reports better data. The code is the letter **C** and a number: 01 account number, 02 routing number, 03 both, 05 kind of account, 06 account number and kind, 07 all three. Store the new data before the next entry.

### 6.2 Cheque return codes

| Code | Meaning | Code | Meaning |
|---|---|---|---|
| A | No funds | N | Altered or fictitious |
| B | Money not collected yet | O | Can't be processed |
| C | Stopped | P | Above the stated maximum |
| D | Account closed | Q | Not authorised |
| E | Account not found | R | Branch or account sold |
| F | Frozen | S | Ask the drawer |
| G | Date too old | T | Presented too often |
| H | Date in the future | U | Image not usable |
| I | Endorsement missing | W | Amount can't be read |
| J | Endorsement irregular | X | Reason stands in the image |
| K | Signature missing | Y | Presented twice |
| L | Signature irregular, perhaps forged | Z | Forgery, with a sworn statement |
| M | Not a cash item | 3 to 6 | Breach of warranty; old routing number |

Another attempt makes sense for A and B only. The standard behind the list is ANSI X9.100-188.

### 6.3 United Kingdom: Bacs, unpaid direct debits

| Code | Meaning | Class |
|---|---|---|
| 0 | Refer to payer: in practice no funds | `retry_later` |
| 1 | Instruction cancelled by the payer | `never` |
| 2 | Payer has died | `never` |
| 3 | Account transferred | `fix_data` |
| 4 | Advance notice disputed | Contact the customer |
| 5 | No account | `fix_data` |
| 6 | No instruction | `never` until a new one exists |
| 7 | Amount differs | Contact the customer |
| 8 | Amount not yet due | Later |
| 9 | Presented too late | New instruction or contact |
| A | Service user differs | Check the setup |
| B | Account closed | `never` |

## 7. Status before the reason

A reason explains a status. It never replaces it.

| Status in ISO 20022 | Meaning | Reason expected? |
|---|---|---|
| `RJCT` | Rejected, final | Yes |
| `PDNG` | Waiting | Sometimes |
| `ACSP` | In settlement | No |
| `ACSC`, `ACCC` | Settled; credited to the payee | No |

An unknown reason with `RJCT` is a rejection. A known reason without a final status is **not**. R13, section 5.1 maps the statuses to the states of the projects.

## 8. A classifier

Collisions that make "system and code" necessary:

| Code | In one system | In another |
|---|---|---|
| `65` | Visa: too many payments | Mastercard: also "authenticate the customer" |
| `82` | Visa: verification data wrong | Mastercard: policy of the issuer |
| `R3` | Visa: customer has stopped all payments | Pulse, a debit network in the United States: approved with overdraft protection |
| `MD06` | SEPA: payer takes a debit back | Pix: payee gives money back |
| R + 17 | ACH: record can't be processed | CENIT: identity number doesn't match |
| `C` | Cheque: stopped | ACH: letter for a change of data, not a return |

Python 3.11 or later. The table holds examples; load the real one from versioned data.

```python
from dataclasses import dataclass
from enum import StrEnum


class Next(StrEnum):
    NEVER = "never"                    # not with this card or account again
    LATER = "retry_later"              # the same data can work at another time
    FIX = "fix_data"                   # only with corrected data
    OTHER = "other_method"             # unclear: authenticate, or offer something else


@dataclass(frozen=True)
class Reason:
    name: str                          # our own word, the same for all systems
    next: Next
    known: bool = True


CODES: dict[tuple[str, str], Reason] = {
    ("visa", "05"): Reason("refused", Next.OTHER),
    ("visa", "1A"): Reason("authentication_needed", Next.OTHER),
    ("visa", "51"): Reason("no_funds", Next.LATER),
    ("visa", "65"): Reason("limit_reached", Next.LATER),
    ("visa", "82"): Reason("security_data_wrong", Next.FIX),
    ("visa", "R3"): Reason("customer_stopped", Next.NEVER),
    ("mastercard", "51"): Reason("no_funds", Next.LATER),
    ("mastercard", "65"): Reason("authentication_needed", Next.OTHER),     # online payments
    ("mastercard", "82"): Reason("policy", Next.OTHER),
    ("sepa-dd", "AM04"): Reason("no_funds", Next.LATER),
    ("sepa-dd", "MD01"): Reason("no_mandate", Next.NEVER),
    ("ach", "R01"): Reason("no_funds", Next.LATER),
    ("ach", "R03"): Reason("account_not_found", Next.FIX),
    ("ach", "R10"): Reason("not_authorised", Next.NEVER),
}
STOP_MAC = {"03", "21"}                # Mastercard merchant advice codes that end everything
WAIT_MAC = {"02", "24", "25", "26", "27", "28", "29", "30"}


def classify(system: str, code: str, advice: str | None = None) -> Reason:
    reason = CODES.get((system, code), Reason("unknown", Next.OTHER, known=False))
    if system == "mastercard" and advice in STOP_MAC:
        return Reason(reason.name, Next.NEVER, reason.known)
    if system == "mastercard" and advice in WAIT_MAC:
        return Reason(reason.name, Next.LATER, reason.known)
    return reason


for args in (("visa", "82"), ("mastercard", "82"), ("visa", "65"), ("mastercard", "65"),
             ("mastercard", "51", "03"), ("mastercard", "82", "25"), ("visa", "R3"),
             ("pulse", "R3"), ("sepa-dd", "AM04"), ("ach", "R10"), ("visa", "QQ")):
    r = classify(*args)
    alert = "" if r.known else "ALERT: unknown code"
    print(f"{' '.join(args):18} -> {r.name:22}{r.next.value:14}{alert}".rstrip())
```

```text
visa 82            -> security_data_wrong   fix_data
mastercard 82      -> policy                other_method
visa 65            -> limit_reached         retry_later
mastercard 65      -> authentication_needed other_method
mastercard 51 03   -> no_funds              never
mastercard 82 25   -> policy                retry_later
visa R3            -> customer_stopped      never
pulse R3           -> unknown               other_method  ALERT: unknown code
sepa-dd AM04       -> no_funds              retry_later
ach R10            -> not_authorised        never
visa QQ            -> unknown               other_method  ALERT: unknown code
```

`R3` at Pulse shows why the code alone is no key: read with Visa's table, an approval would have become "never again". Here the pair is unknown and is reported.

As a table in PostgreSQL:

```sql
CREATE TABLE reason_codes (
  system      text NOT NULL,              -- 'visa', 'mastercard', 'sepa-dd', 'ach'
  code        text NOT NULL,              -- raw, exactly as received
  valid_from  date NOT NULL,
  own_reason  text NOT NULL,
  next_step   text NOT NULL CHECK (next_step IN ('never', 'retry_later', 'fix_data', 'other_method')),
  source      text NOT NULL,              -- document and version
  PRIMARY KEY (system, code, valid_from)
);
```

Tests:

| Test | Expected |
|---|---|
| Every code of this document, with its system | One class |
| A code that isn't in the table | `other_method`, one alert, no exception |
| The same code in two systems | Two independent results |
| Mastercard `51` with advice code 03 | `never` |
| Visa category 1, then another attempt | Refused by your own system before sending |
| A payment of last year | Classified with the table that was valid then |
| Text for the customer, all codes | No "stolen", "fraud", "blocked", no fact about the payee |

## Sources

**Declines**

- [Mastercard, network response codes](https://developer.mastercard.com/mastercard-send/documentation/implementation/network-response-codes/): meanings per network, among them `65`, `70`, `78`, `79`, `82`, `83` and `R3` at Pulse. Read directly. Mastercard advises not to program against the texts.
- [Google, response codes](https://developers.google.com/standard-payments/v1/fops/card/response-codes): meanings of Visa's codes, `N3`, `N4`, `N7` and the three stop codes. Read directly.
- **Visa categories and the limit of 20:** the open data file [decline-codes](https://github.com/IanFoxDev/decline-codes), which quotes the Visa Core Rules of 18 April 2026, section 7.3.6.3, table 7-2. Read directly; Visa's own [rules](https://usa.visa.com/dam/VCOM/download/about-visa/visa-rules-public.pdf) didn't open. The state of 2021: [Visa's bulletin](https://usa.visa.com/content/dam/VCOM/global/support-legal/documents/updates-to-rules-for-declined-transaction-resubmission-and-use-of-authorization-response-codes.pdf), search summary. `65` as a request for authentication: G12.12.
- **Merchant advice codes:** [TabaPay](https://developers.tabapay.com/docs/merchant-advice-code-mac), read directly. The two limits of 10 and 35: the data file above, from processors.
- Codes of the 1993 edition in 2.7: general knowledge.

**Disputes**

- **Visa:** names from [Antom](https://docs.antom.com/ac/dispute/visa), periods and the end of 11.1 and 12.1 from [Chargeflow](https://www.chargeflow.io/blog/visa-chargeback-reason-codes), which quotes the Visa Core Rules of 24 October 2026. Both read directly, both are service providers. Visa's rulebook decides.
- **Mastercard:** [TabaPay](https://developers.tabapay.com/docs/mastercard-2), read directly. Moves of 4807, 4812 and 4831, the codes 4840 and 4863, and the rule on pre-arbitration ([Adyen](https://docs.adyen.com/risk-management/chargeback-guidelines/mastercard-chargebacks)): search summaries. Which codes are grouped under 4853 is general knowledge.
- **American Express:** [TabaPay](https://developers.tabapay.com/docs/american-express-chargeback-reason-codes), read directly.
- The model in 4.4 is ours.

**Transfers and debits**

- **SEPA codes:** [Mambu Payments, SEPA reason codes](https://docs.mambupayments.com/reference/sepa-reason-codes), page of October 2026, read directly; hints on `MS03`, `SL01` and `MD01` from the [Irish banking federation's guide of 2017](https://bpfi.ie/wp-content/uploads/2020/07/SDD-Reason-Codes-Nov-2017-Final-Clean.pdf), read directly. The official documents are the EPC's guides for [direct debits](https://www.europeanpaymentscouncil.eu/document-library/guidance-documents/guidance-reason-codes-sepa-direct-debit-r-transactions), [transfers](https://www.europeanpaymentscouncil.eu/document-library/guidance-documents/guidance-reason-codes-sepa-credit-transfer-r-transactions-0) and [instant transfers](https://www.europeanpaymentscouncil.eu/document-library/guidance-documents/guidance-reason-codes-sepa-instant-credit-transfer-r). They didn't open.
- **`TM01` and time-outs:** [ECB, TIPS consultative group, July 2023](https://ECB.eu/paym/target/target-professional-use-documents-links/tips/shared/pdf/tipsmeetdoc/ecb.tipsmeetdoc230705_Use-of-the-TM01-reason-code_TIPSConsultativeGroup.en.pdf), search summary.
- **External code lists:** [ISO 20022](https://www.iso20022.org/catalogue-messages/additional-content-messages/external-code-sets), search summary. Element names: general knowledge.
- **Pix:** [Banco Central do Brasil, guide to the special return mechanism](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Guia_MED.pdf), version 4.4, read directly for `MD06`, `BE08` and `FR01`; `SL02` from bank documents, search summary. A return of money that was itself a fraudulent return goes as a new `pacs.008`.
- **Bre-B:** Banco de la República, [DSP-465 of 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf) and [DSP-471](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/reglamentacion/archivos/compendio-dsp-471.pdf), relevant parts read directly. [Annex 5 of DSP-465, version of 5 March 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-8-2026.pdf), read directly; the November version of this annex wasn't available.
- **CENIT:** [return codes, annex A of the operating manual, 28 November 2023](https://banrep.gov.co/sites/default/files/reglamentacion/archivos/ceos-dsp-152-asunto-1-anexo-2-anexo-a-2023-11-28.pdf), read directly and complete. The list itself warns that its codes look like the American ones and differ in meaning.
- **Switzerland:** SIX, [credit transfer guideline, Swiss Payment Standards 2026, version 2.3](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-credit-transfer-sps-2026-en.pdf), read directly for the codes.
- **ACH:** [Modern Treasury](https://www.moderntreasury.com/learn/ach-return-code-reference), page of 15 December 2026, read directly; it cites the Nacha Operating Rules 2026, which aren't free. Codes for a notification of change: general knowledge.
- **Cheques:** [Q2 Helix](https://docs.helix.q2.com/docs/check-return-codes), read directly; name of the standard: search summary.
- **Bacs:** general knowledge.
- The class in every table is a proposal of this document.

Checked on 22 and 23 December 2026.
