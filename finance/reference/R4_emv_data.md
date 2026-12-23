# R4 — EMV data

> Tags, bits and codes of chip payments, with decoded sample data and a parser. For reading logs, certification traces and field 55.

**Level:** reference · **Version:** 2, 23 December 2026 · **Used by:** G10.2, G10.3, G10.8, G11.3, B4

---

## 1. Status of the data

| Item | Value |
|---|---|
| Contact chip | EMV Integrated Circuit Card Specifications, version 4.4, October 2022, Books 1 to 4 |
| Contactless | EMV Contactless Specifications, Books A to D; kernels C-2 to C-8 (G10.3) |
| Publisher | EMVCo; the specifications can be downloaded from its site |
| This document | Names and explanations in our own words. Tags, TVR and verification rules agree with public lists; the other bits are general knowledge. Nothing was compared with version 4.4 itself (see Sources) |
| Before certification | Take every bit from the current book, and proprietary data from the scheme's document |

Bits are counted as in the specification: byte 1 is the first byte, bit 8 is the highest bit (`80`), bit 1 the lowest (`01`).

## 2. The format: tag, length, value

| Part | Rule |
|---|---|
| Tag, first byte, bits 8 and 7 | Class: `00` universal, `01` application, `10` context, `11` private |
| Tag, first byte, bit 6 | 1 = **template**: the value contains more objects |
| Tag, first byte, bits 5 to 1 | All 1 (`1F`, `5F`, `9F`, `BF`, `DF`, `FF` …): the tag has another byte |
| Tag, following bytes | Bit 8 = 1: one more byte follows (`DF 81 29`) |
| Length up to 127 | One byte: `06` |
| Length from 128 | `81` + one byte, `82` + two bytes: `81 C8` = 200 |
| Filler | `00` between objects may appear and is skipped. `FF` is no filler: it starts a private template, for example `FF8105` in kernel 2 |
| Data object list (DOL) | Tags and lengths without values. The values follow elsewhere, joined in this order |

| Value format | Meaning | Example |
|---|---|---|
| `n` | Decimal digits, filled with zeros on the left | `00 00 00 00 42 50` = 4250 |
| `cn` | Decimal digits, filled with `F` on the right | Card number with an odd length |
| `b` | Bits or a binary number | ATC `00 A3` = 163 |
| `an`, `ans` | Characters | `56 49 53 41` = VISA |

⚠️ Amounts are decimal digits, counters are binary. `9F02` = `000000000100` is 1.00, and `9F36` = `0100` is 256.

## 3. Tags

Column **55**: ● normally part of field 55, ○ on demand of the network, – not sent.

### 3.1 The payment and the terminal

| Tag | Content | Format | 55 |
|---|---|---|---|
| `9F02` | Amount, with cash back included | n 12 | ● |
| `9F03` | Other amount: the cash back part | n 12 | ● |
| `5F2A` | Currency of the payment, ISO 4217 number | n 3 in 2 bytes | ● |
| `5F36` | Number of decimals of the currency | n 1 | ○ |
| `9A` | Date `YYMMDD`, local | n 6 | ● |
| `9F21` | Time `hhmmss`, local | n 6 | ○ |
| `9C` | Kind of transaction: first two digits of field 3 (R2) | n 2 | ● |
| `9F37` | Unpredictable number of the terminal (UN) | b, 4 bytes | ● |
| `95` | TVR, results of the terminal's checks. Section 4 | b, 5 bytes | ● |
| `9B` | TSI, which checks were carried out. Section 5 | b, 2 bytes | ○ |
| `9F34` | CVM results. Section 7 | b, 3 bytes | ● |
| `9F1A` | Country of the terminal, ISO 3166 number | n 3 in 2 bytes | ● |
| `9F33` | Terminal capabilities. Section 8 | b, 3 bytes | ● |
| `9F40` | More terminal capabilities | b, 5 bytes | – |
| `9F35` | Terminal type. Section 8 | n 2 | ● |
| `9F1E` | Serial number of the device | an 8 | ○ |
| `9F41` | Transaction counter of the terminal | n 4 to 8 | ○ |
| `9F09` | Version of the application in the terminal | b, 2 bytes | ○ |
| `9F06` | AID in the terminal | b, 5 to 16 bytes | ○ |
| `9F01` | Acquirer id | n 6 to 11 | – |
| `9F15` | Kind of merchant (MCC) | n 4 | ○ |
| `9F16`, `9F1C`, `9F4E` | Merchant id, terminal id, merchant name and place | ans 15, an 8, ans | – |
| `9F1B` | Floor limit | b, 4 bytes | – |
| `9F39` | Entry mode, first two digits of field 22 | n 2 | ○ |
| `98`, `97` | Hash of transaction data, and the list for it (TDOL) | b | – |
| `81`, `9F04` | Amounts of `9F02` and `9F03` as binary numbers | b, 4 bytes | – |
| `9F22` | Index of the scheme's public key in the terminal | b, 1 byte | – |

### 3.2 From the chip: identity and rules

| Tag | Content | Format | 55 |
|---|---|---|---|
| `4F` | AID in the list of applications | b, 5 to 16 bytes | – |
| `84` | Name of the selected application, in practice the AID | b, 5 to 16 bytes | ● |
| `50`, `9F12` | Label and preferred name, for screen and receipt | ans, up to 16 | ○ |
| `87` | Priority of the application | b, 1 byte | – |
| `5A` | Card number (PAN) | cn, up to 19 | – ⚠️ |
| `5F34` | Card sequence number | n 2 | ● or field 23 |
| `57` | Copy of track 2 | b, up to 19 bytes | – ⚠️ field 35 |
| `5F20`, `9F0B` | Name of the cardholder | ans, 2 to 45 | – ⚠️ |
| `5F24`, `5F25` | Expiry date, first valid date | n 6, `YYMMDD` | – |
| `5F28` | Country of the issuer | n 3 | – |
| `5F2D` | Preferred languages | an 2 to 8 | – |
| `5F30` | Service code | n 3 | – |
| `9F07` | Usage control: where and for what the card may be used | b, 2 bytes | – |
| `9F08` | Version of the application in the chip | b, 2 bytes | – |
| `9F42`, `9F44` | Currency of the application, its decimals | n 3, n 1 | – |
| `8E` | List of verification methods. Section 7 | b | – |
| `9F0D`, `9F0E`, `9F0F` | Issuer action codes: default, denial, online | b, 5 bytes each | – |
| `9F14`, `9F23` | Lower and upper limit of offline payments in a row | b, 1 byte | – |
| `9F13`, `9F17` | ATC of the last online payment, PIN tries left | b | – |
| `9F24` | Payment account reference (PAR), G10.6 | an 29 | ○ |
| `9F19` | Token requestor id | n 11 | ○ |

### 3.3 From the chip: files, lists and the cryptogram

| Tag | Content | Format | 55 |
|---|---|---|---|
| `6F`, `A5`, `BF0C` | Answer to the selection: templates | Template | – |
| `61`, `70` | Entry in the application list, record | Template | – |
| `77`, `80` | Answer with tags, answer without tags | Template, raw | – |
| `82` | AIP, what the card supports. Section 6 | b, 2 bytes | ● |
| `94` | AFL, where the records are | b, groups of 4 bytes | – |
| `9F38` | PDOL: what the chip wants to know at the start | DOL | – |
| `8C`, `8D` | CDOL1, CDOL2: data for the first and second cryptogram | DOL | – |
| `9F49` | DDOL: data for the dynamic signature | DOL | – |
| `9F26` | **Application cryptogram** | b, 8 bytes | ● |
| `9F27` | CID, kind of cryptogram. Section 5 | b, 1 byte | ● |
| `9F36` | **ATC**, transaction counter of the card | b, 2 bytes | ● |
| `9F10` | **IAD**, issuer application data. Section 10 | b, up to 32 bytes | ● |
| `9F4D`, `9F4F` | Log in the chip and its format | b | – |

### 3.4 Offline data authentication

| Tag | Content |
|---|---|
| `8F` | Index of the scheme's public key |
| `90`, `92`, `9F32` | Issuer: certificate, rest of the key, exponent |
| `9F46`, `9F48`, `9F47` | Chip: certificate, rest of the key, exponent |
| `93`, `9F4A` | Signed static data (SDA) and the list of tags included |
| `9F4B`, `9F4C` | Signed dynamic data (DDA, CDA), random number of the chip |
| `9F45` | Code for data authentication, from static data |

### 3.5 From the issuer

| Tag | Content | Format |
|---|---|---|
| `91` | Issuer authentication data: the ARPC and additions | b, 8 to 16 bytes |
| `8A` | Response code for the chip. Section 9 | an 2 |
| `89` | Approval code | an 6 |
| `71`, `72` | Scripts to run before and after the final cryptogram | Template |
| `9F18` | Number of the script | b, 4 bytes |
| `86` | One command for the chip | b |

### 3.6 Contactless

| Tag | Content | Kernel |
|---|---|---|
| `9F66` | TTQ, qualifiers of the terminal. Section 8 | 3, Visa. ⚠️ Kernel 2 uses this tag for stripe-mode data |
| `9F6C` | CTQ, qualifiers of the card. Section 8 | 3. ⚠️ Another meaning in kernel 2 |
| `9F6E` | Kind of device, card or phone | 3; as "third-party data" in kernel 2 |
| `9F5D` | Offline money left | 3. ⚠️ In kernel 2: abilities of the card's application |
| `9F7C` | Data for the merchant or the customer | 2 and 3, different content |
| `9F1D` | Terminal's risk management data | 2 |
| `9F2A` | Kernel the card asks for | Entry point |
| `DF81xx` | Configuration and results of kernel 2 | 2 |

The same tag can mean different things in two kernels. The key of a decoder is **kernel and tag**.

## 4. TVR, tag `95`

| Bit | Byte 1: is the card genuine? | Byte 2: may it be used? | Byte 3: is it the holder? | Byte 4: risk | Byte 5: end |
|---|---|---|---|---|---|
| 8 `80` | Offline authentication not performed | Different application versions | Verification failed | Over the floor limit | Default TDOL used |
| 7 `40` | SDA failed | Expired | Unknown method | Lower offline limit passed | Issuer authentication failed |
| 6 `20` | Chip data missing | Not yet effective | PIN tries used up | Upper offline limit passed | Script failed before the final cryptogram |
| 5 `10` | Card on the exception list | Service not allowed for the card | PIN needed, PIN pad missing or broken | Chosen at random for online | Script failed after it |
| 4 `08` | DDA failed | New card | PIN needed, PIN pad there, not entered | Merchant forced online | Relay check: threshold passed (contactless) |
| 3 `04` | CDA failed | – | **Online PIN entered** | – | Relay check: time limit passed (contactless) |
| 2 `02`, 1 `01` | Bit 2: SDA selected | – | – | – | Relay check, both bits together: `00` not supported, `01` not performed, `10` performed (contactless) |

`–` = reserved in the older editions. Version 4.4 adds the method XDA; look in its Book 3 for the bits it uses. A decoder must show an unknown bit and never drop it.

| Value | Reading |
|---|---|
| `00 00 00 00 00` | Nothing special |
| `00 00 00 80 00` | Over the floor limit: normal in a market with limit zero |
| `00 00 04 80 00` | As above, online PIN entered |
| `80 00 00 80 00` | No offline authentication: normal for a device that is always online |
| `00 40 00 80 00` | Expired application |
| `00 00 08 80 00` | Customer pressed "no PIN" |
| `00 00 20 00 00` | PIN tries used up |
| `08 00 00 80 00` | DDA failed: possible copy, or a missing key in the terminal |
| `00 00 00 80 40` | The issuer's ARPC was wrong |

Decision with the action codes: G10.2, section 4. The masks have the same five bytes.

## 5. Results and cryptogram types

### 5.1 CID, tag `9F27`

| Bits 8 and 7 | Byte | Type | First answer of the chip | Second answer |
|---|---|---|---|---|
| `00` | `00` | **AAC** | Refused offline | Refused |
| `01` | `40` | **TC** | Approved offline | Completed |
| `10` | `80` | **ARQC** | Ask the issuer | Not possible |
| `11` | `0xC0` | Reserved | – | – |

| Bits 4 to 1 | Meaning |
|---|---|
| Bit 4 | An advice should be sent |
| `000` | No reason given |
| `001` | Service not allowed |
| `010` | PIN tries used up |
| `011` | Issuer authentication failed |

### 5.2 Who may ask for what

| Terminal asks for | The chip may answer |
|---|---|
| TC | TC, ARQC or AAC |
| ARQC | ARQC or AAC |
| AAC | AAC |

### 5.3 TSI, tag `9B`, byte 1

| Bit | Carried out |
|---|---|
| 8 `80` | Offline data authentication |
| 7 `40` | Cardholder verification |
| 6 `20` | Card risk management |
| 5 `10` | Issuer authentication |
| 4 `08` | Terminal risk management |
| 3 `04` | Script processing |

`E8 00` before the online request, `F8 00` after an answer with an ARPC. The TSI says *what was done*, the TVR *what went wrong*. A zero in the TVR means "good" only if the TSI shows that the check took place.

## 6. AIP, tag `82`, byte 1

| Bit | The card supports |
|---|---|
| 7 `40` | SDA |
| 6 `20` | DDA |
| 5 `10` | Cardholder verification |
| 4 `08` | Terminal risk management must be performed |
| 3 `04` | Issuer authentication with a separate command |
| 2 `02` | Verification on the device (contactless, kernel 2) |
| 1 `01` | CDA |

`39 00` = DDA, verification, risk management, CDA. Byte 2 is used by contactless kernels.

## 7. Cardholder verification

### 7.1 CVM code

First byte of a rule in `8E`, and first byte of `9F34`.

| Part | Values |
|---|---|
| Bit 7 `40` | If this method fails: 1 = try the next rule, 0 = verification has failed |
| Bits 6 to 1 | `00` always fail · `01` PIN in clear, checked by the chip · `02` online PIN · `03` as 01 and signature · `04` encrypted PIN, checked by the chip · `05` as 04 and signature · `1E` signature · `1F` no verification needed |
| `3F` | Only in `9F34`: no method was applied |

Later editions add biometric methods.

### 7.2 Condition, second byte

| Value | Apply the rule |
|---|---|
| `00` | Always |
| `01` | At unattended cash machines |
| `02` | If it is neither cash nor cash back |
| `03` | If the terminal supports the method |
| `04` | At cash paid out by staff |
| `05` | For a purchase with cash back |
| `06`, `07` | In the card's currency, below or above amount X |
| `08`, `09` | In the card's currency, below or above amount Y |

### 7.3 Result, third byte of `9F34`

| Value | Meaning |
|---|---|
| `00` | Unknown. Normal for signature and online PIN |
| `01` | Failed |
| `02` | Successful |

### 7.4 Reading the list `8E`

`00000000 00000000 4203 1E03 1F03`

| Bytes | Meaning |
|---|---|
| `00000000`, `00000000` | Amounts X and Y, binary, not used |
| `42 03` | Online PIN if the terminal supports it; if it fails, the next rule |
| `1E 03` | Signature if the terminal supports it; if it fails, stop |
| `1F 03` | No verification, if the terminal supports that |

| `9F34` | Reading |
|---|---|
| `42 03 00` | Online PIN; only the issuer knows the result |
| `41 03 02` | PIN in clear to the chip, successful |
| `44 03 02` | Encrypted PIN to the chip, successful |
| `1E 03 00` | Signature |
| `1F 03 02` | No verification needed |
| `3F 00 00` | No method applied, for example because the card has no list. If no rule of the list fits, the third byte should be `01`; confirm this in Book 4 |

## 8. Terminal and contactless qualifiers

**`9F35`, terminal type.** First digit: `1` bank, `2` merchant, `3` cardholder. Second digit:

| | Only online | Offline and online | Only offline |
|---|---|---|---|
| With staff | 1 | 2 | 3 |
| Without staff | 4 | 5 | 6 |

`22` = shop terminal with staff. `14` = cash machine of a bank, always online.

**`9F33`, terminal capabilities**

| Bit | Byte 1: reading | Byte 2: verification | Byte 3: security |
|---|---|---|---|
| 8 `80` | Typing the number | PIN in clear to the chip | SDA |
| 7 `40` | Stripe | Online PIN | DDA |
| 6 `20` | Contact chip | Signature | Can keep the card |
| 5 `10` | – | Encrypted PIN to the chip | – |
| 4 `08` | – | No verification | CDA |

`E0 F8 C8` = all three readings, all five methods, SDA, DDA and CDA. `60 40 20` = stripe and chip, online PIN only, can keep the card.

**Kernel 3: TTQ and CTQ**

| Tag, byte | Bit | Meaning |
|---|---|---|
| `9F66`, 1 | 6 `20` | Reader supports chip mode |
| `9F66`, 1 | 4 `08` | Reader works only offline |
| `9F66`, 1 | 3 `04` | Online PIN supported |
| `9F66`, 1 | 2 `02` | Signature supported |
| `9F66`, 2 | 8 `80` | Cryptogram for an online request is required |
| `9F66`, 2 | 7 `40` | Verification is required (amount over the CVM limit) |
| `9F66`, 3 | 7 `40` | Verification on the phone supported |
| `9F6C`, 1 | 8 `80` | Card asks for online PIN |
| `9F6C`, 1 | 7 `40` | Card asks for signature |
| `9F6C`, 2 | 8 `80` | Verification on the device was performed |

## 9. Response codes for the chip, tag `8A`

The two characters are ASCII: `30 30` = `00`.

| Value | Set by | Meaning |
|---|---|---|
| `00` and other codes of field 39 | Issuer | Answer to the online request |
| `Y1` | Terminal | Approved offline |
| `Z1` | Terminal | Refused offline |
| `Y3` | Terminal | No connection, approved offline |
| `Z3` | Terminal | No connection, refused |

## 10. Cryptogram data

### 10.1 Usual input

| Order | From | Data |
|---|---|---|
| 1 | Terminal | `9F02`, `9F03`, `9F1A`, `95`, `5F2A`, `9A`, `9C`, `9F37` |
| 2 | Chip | `82`, `9F36`, and part or all of `9F10` |

A matching CDOL1 is `9F0206 9F0306 9F1A02 9505 5F2A02 9A03 9C01 9F3704`: 6 + 6 + 2 + 5 + 2 + 3 + 1 + 4 = 29 bytes without tags. CDOL2 usually begins with `8A02`. The issuer decides about the list and the algorithm.

### 10.2 Issuer application data, tag `9F10`

The format belongs to the scheme. The older Visa layout as an example:

| Bytes | Meaning | `06 01 0A 03 A0 00 00` |
|---|---|---|
| 1 | Length of what follows | 6 |
| 2 | Index of the key | 1 |
| 3 | Version of the cryptogram (CVN) | `0A` = 10 |
| 4 | Length of the card's results | 3 |
| 5– | Card verification results (CVR) | `A0`: ARQC in the first answer, no second answer requested yet |

Pass `9F10` on unread. Only the issuer needs its content, among other things to compare the chip's view of the PIN with `9F34` (G10.2, section 7).

### 10.3 Which cryptogram belongs in which message

| Message (R2) | Cryptogram | Used for |
|---|---|---|
| `0100`, `0200` request | ARQC | Check of the card |
| `0110`, `0210` response | ARPC in `91` | Check of the issuer |
| `0220` advice for an offline payment | TC | Proof of the offline approval |
| `0420` reversal after a refusal by the chip | AAC, if the network asks for it | Explanation |
| Clearing record | TC, or the ARQC of the request | Evidence |

## 11. Commands and status words

| Command | Bytes | Purpose |
|---|---|---|
| SELECT | `00 A4 04 00` | Choose an application by name |
| GET PROCESSING OPTIONS | `80 A8 00 00` | Start; returns AIP and AFL |
| READ RECORD | `00 B2` record, file | Read data |
| GET DATA | `80 CA` tag | For example `9F17`, PIN tries left |
| GET CHALLENGE | `00 84 00 00` | Random number for an encrypted PIN |
| VERIFY | `00 20 00 80` · `88` | PIN to the chip, in clear · encrypted |
| INTERNAL AUTHENTICATE | `00 88 00 00` | Dynamic signature |
| GENERATE AC | `80 AE` + `00` AAC, `40` TC, `80` ARQC | Request a cryptogram. Bit 5 of this byte asks for CDA |
| EXTERNAL AUTHENTICATE | `00 82 00 00` | Pass the ARPC to the chip |

| Status | Meaning |
|---|---|
| `90 00` | Success |
| `63 Cx` | PIN wrong, *x* tries left |
| `62 83` | Selected application is blocked |
| `69 83` | PIN is blocked |
| `69 85` | Conditions not fulfilled: choose another application |
| `6A 81` | Function not supported, or card blocked |
| `6A 82` | Application or file not found |
| `6A 83` | Record not found: end of the list |

## 12. Application identifiers (AID)

| AID | Application |
|---|---|
| `A0000000031010` | Visa credit and debit |
| `A0000000032010` | Visa Electron |
| `A0000000032020` | V PAY |
| `A0000000041010` | Mastercard credit and debit |
| `A0000000043060` | Maestro |
| `A00000002501` | American Express, prefix |
| `A0000000651010` | JCB |
| `A0000001523010` | Discover, Diners Club |
| `A000000333010101`, `A000000333010102` | UnionPay debit, credit |
| `A0000000980840` | Visa, common application for debit in the United States |
| `A0000000042203` | Mastercard, common application for debit in the United States |

The first 5 bytes name the scheme (RID), the rest the product. Card lists: `1PAY.SYS.DDF01` for contact, `2PAY.SYS.DDF01` for contactless.

## 13. Sample data with a decoder

Samples 1 and 2 are the field 55 of the messages A and G in R2. Their cryptograms were calculated with the model of G10.2 (HMAC, master key `issuer master key`, card numbers 4111111111111111 and 4000120000009009, counters 163 and 164). B4 can use them as test values. Real cryptograms use other algorithms. Sample 3 shows the format of an answer; its bytes are invented.

Python 3.10 or later:

```python
from collections.abc import Iterator

NAMES = {
    "9F02": "amount", "9F03": "other amount", "9F1A": "terminal country", "95": "TVR",
    "5F2A": "currency", "9A": "date", "9C": "transaction type", "9F37": "unpredictable number",
    "82": "AIP", "9F36": "ATC", "9F10": "issuer application data", "9F26": "cryptogram",
    "9F27": "CID", "9F34": "CVM results", "9F33": "terminal capabilities", "9F35": "terminal type",
    "84": "application (AID)", "5F34": "card sequence number", "91": "issuer authentication data",
    "72": "script, after the final cryptogram", "86": "script command", "9F18": "script id",
}
TVR = {                                  # (byte, bit): meaning
    (1, 8): "offline data authentication not performed", (1, 7): "SDA failed",
    (1, 6): "chip data missing", (1, 5): "card on the exception list", (1, 4): "DDA failed",
    (1, 3): "CDA failed", (1, 2): "SDA selected",
    (2, 8): "different application versions", (2, 7): "expired application",
    (2, 6): "application not yet effective", (2, 5): "service not allowed", (2, 4): "new card",
    (3, 8): "cardholder verification failed", (3, 7): "unknown CVM", (3, 6): "PIN tries used up",
    (3, 5): "PIN needed, no working PIN pad", (3, 4): "PIN needed, not entered",
    (3, 3): "online PIN entered",
    (4, 8): "over the floor limit", (4, 7): "lower offline limit passed",
    (4, 6): "upper offline limit passed", (4, 5): "chosen at random for online",
    (4, 4): "merchant forced online",
    (5, 8): "default TDOL used", (5, 7): "issuer authentication failed",
    (5, 6): "script failed before the final cryptogram",
    (5, 5): "script failed after the final cryptogram",
}
CID = {0x00: "AAC, refused", 0x40: "TC, approved offline or completed", 0x80: "ARQC, ask the issuer"}
CVM = {0x00: "fail", 0x01: "PIN in clear, checked by the chip", 0x02: "online PIN",
       0x03: "PIN in clear, checked by the chip, and signature", 0x04: "encrypted PIN, checked by the chip",
       0x05: "encrypted PIN, checked by the chip, and signature", 0x1E: "signature",
       0x1F: "no verification needed", 0x3F: "no method applied"}
RESULT = {0: "unknown", 1: "failed", 2: "successful"}


def tlv(data: bytes) -> Iterator[tuple[str, bytes]]:
    """All primitive objects, in order. Templates are opened. Bad lengths raise ValueError."""
    i = 0
    while i < len(data):
        if data[i] == 0x00:                               # filler between objects
            i += 1
            continue
        start, first = i, data[i]
        i += 1
        if first & 0x1F == 0x1F:                          # the tag has more bytes
            while i < len(data) and data[i] & 0x80:
                i += 1
            i += 1
        tag = data[start:i].hex().upper()
        if i >= len(data):
            raise ValueError(f"{tag}: no length")
        size = data[i]
        i += 1
        if size & 0x80:                                   # long form
            count = size & 0x7F
            if not count or i + count > len(data):
                raise ValueError(f"{tag}: bad length")
            size = int.from_bytes(data[i:i + count], "big")
            i += count
        value = data[i:i + size]
        if len(value) != size:
            raise ValueError(f"{tag}: {size} bytes announced, {len(value)} left")
        i += size
        if first & 0x20:                                  # constructed: objects inside
            yield from tlv(value)
        else:
            yield tag, value


def tvr(value: bytes) -> list[str]:
    found = []
    for byte, content in enumerate(value, 1):
        for bit in range(8, 0, -1):
            if content >> (bit - 1) & 1:
                found.append(TVR.get((byte, bit), f"byte {byte} bit {bit}, look it up"))
    return found or ["no bit set"]


def reading(tag: str, v: bytes) -> str:
    match tag:
        case "9F02" | "9F03":
            return f"{int(v.hex())} minor units"
        case "95":
            return ", ".join(tvr(v))
        case "9F27":
            return CID.get(v[0] & 0xC0, "reserved")
        case "9F34":
            again = ", next method if it fails" if v[0] & 0x40 else ""
            return f"{CVM.get(v[0] & 0x3F, 'other method')}{again}; result {RESULT.get(v[2], '?')}"
        case "9F36":
            return str(int.from_bytes(v, "big"))
        case "9A":
            return f"20{v.hex()[:2]}-{v.hex()[2:4]}-{v.hex()[4:]}"
    return ""


def show(title: str, text: str) -> None:
    print(title)
    for tag, value in tlv(bytes.fromhex(text)):
        name = NAMES.get(tag, "unknown tag, keep it")
        print(f"  {tag:5}{name:28}{value.hex().upper():17} {reading(tag, value)}".rstrip())


if __name__ == "__main__":
    show("1 Ana, contactless, 42.50",
         "9F02060000000042509F03060000000000009F1A020756950500000080005F2A0207569A03261214"
         "9C01009F37043A91C5E0820239009F360200A39F100706010A03A000009F2608E52DD66A66FB0EE0"
         "9F2701809F34031F03029F3303E0F8C89F3501228407A00000000310105F340101")
    show("2 Beat, cash machine, 200.00",
         "9F02060000000200009F03060000000000009F1A020756950500000480005F2A0207569A03261214"
         "9C01019F3704B04C19E7820239009F360200A49F100706010A03A000009F2608649784997C2B5D6F"
         "9F2701809F34034203009F33036040209F3501148407A00000000310105F340101")
    show("3 issuer's answer", "910A1122334455667788303072169F180400000001860D842400000899AABBCCDDEEFF00")
    try:
        show("4 cut", "9F0206000000")
    except ValueError as error:
        print("  refused:", error)
```

```text
1 Ana, contactless, 42.50
  9F02 amount                      000000004250      4250 minor units
  9F03 other amount                000000000000      0 minor units
  9F1A terminal country            0756
  95   TVR                         0000008000        over the floor limit
  5F2A currency                    0756
  9A   date                        261214            2026-12-14
  9C   transaction type            00
  9F37 unpredictable number        3A91C5E0
  82   AIP                         3900
  9F36 ATC                         00A3              163
  9F10 issuer application data     06010A03A00000
  9F26 cryptogram                  E52DD66A66FB0EE0
  9F27 CID                         80                ARQC, ask the issuer
  9F34 CVM results                 1F0302            no verification needed; result successful
  9F33 terminal capabilities       E0F8C8
  9F35 terminal type               22
  84   application (AID)           A0000000031010
  5F34 card sequence number        01
2 Beat, cash machine, 200.00
  9F02 amount                      000000020000      20000 minor units
  9F03 other amount                000000000000      0 minor units
  9F1A terminal country            0756
  95   TVR                         0000048000        online PIN entered, over the floor limit
  5F2A currency                    0756
  9A   date                        261214            2026-12-14
  9C   transaction type            01
  9F37 unpredictable number        B04C19E7
  82   AIP                         3900
  9F36 ATC                         00A4              164
  9F10 issuer application data     06010A03A00000
  9F26 cryptogram                  649784997C2B5D6F
  9F27 CID                         80                ARQC, ask the issuer
  9F34 CVM results                 420300            online PIN, next method if it fails; result unknown
  9F33 terminal capabilities       604020
  9F35 terminal type               14
  84   application (AID)           A0000000031010
  5F34 card sequence number        01
3 issuer's answer
  91   issuer authentication data  11223344556677883030
  9F18 script id                   00000001
  86   script command              842400000899AABBCCDDEEFF00
4 cut
  refused: 9F02: 6 bytes announced, 3 left
```

What the samples show:

| Sample | Reading |
|---|---|
| 1 | Contactless below the limit without PIN. The chip asks the issuer. Entry mode in field 22: `071` |
| 2 | Cash machine. TVR and `9F34` agree: a PIN was entered, and only the issuer knows if it was right |
| 3 | ARPC of 8 bytes followed by the response code `00` (`30 30`), then a script with one command for the chip |
| 4 | A cut value is refused, not shortened |

## 14. Combinations worth an alert

| Combination | Possible cause |
|---|---|
| Entry mode `05` or `07`, no field 55 | Error of the terminal or a gateway |
| `9F34` says online PIN, TVR byte 3 bit 3 is 0 | Terminal error or manipulation (G10.2, section 8) |
| `9F34` says PIN successful, the chip's results say no PIN | Manipulation between card and terminal |
| `9F02` differs from field 4 | Changed amount, wrong decimals, or a tip added afterwards |
| `5F2A` differs from field 49 | Terminal configuration |
| `9F36` seen before with another `9F26` | Copy, or a fault of the card |
| `9F36` and `9F26` both seen before | Message sent twice |
| `9F27` = `00`, but the sale was approved | The chip has refused: reverse the payment |
| `9F27` = `40` without a preceding request, device "only online" | Wrong configuration |
| `9A` more than one day off | Clock of the terminal |
| Many `80` in byte 1 of the TVR | Missing public keys, or a terminal without offline authentication |

## 15. Handling rules

| Data | In a log | In a database |
|---|---|---|
| `5A`, `57`, `5F20` | Never in clear | `57` never after the authorisation; `5A` only encrypted in the PCI zone |
| `9F26`, `9F27`, `9F36`, `9F37`, `95`, `9F34`, `9F10`, `9F02` | Allowed | Keep as evidence for disputes |
| PIN, encrypted PIN data of the VERIFY command | Never | Never |
| Unknown tags | Tag and length only | Raw bytes, protected |

Store field 55 as raw bytes and decode on reading. Then a better decoder can read old payments, and nothing is lost. First check that your terminals don't put `57`, `5A` or `5F20` into it. If they do, remove these tags before storing.

## Sources

- **Specification:** EMVCo, *EMV Integrated Circuit Card Specifications for Payment Systems*, version 4.4, Books 1 to 4, and *EMV Contactless Specifications*, from [EMVCo's page](https://www.emvco.com/specifications/). Version, date and the addition of XDA: search summary. The books weren't read, so bits, codes and commands in sections 5 to 11 are general knowledge of the earlier public editions, except where a line below names a check.
- **TVR:** all bits compared with [Wikipedia, terminal verification results](https://en.wikipedia.org/wiki/Terminal_verification_results), including the relay bits of kernel 2.
- **Tag names:** sections 3.1 to 3.5 compared with [EMVLab's list](https://emvlab.cs.ucl.ac.uk/emvtags/all). It lacks `9F19`, `9F24` and nearly all contactless tags.
- **Verification rules, 7.1 and 7.2:** compared with [CardContact's tutorial](https://www.openscdp.org/scripts/tutorial/emv/cardholderverification.html), which quotes Book 3.
- **Kernel tags, layout of `9F10`, application identifiers:** general knowledge. The scheme's documents decide.
- **Cards, amounts and samples** are invented. The card numbers are test numbers.

Checked on 23 December 2026.
