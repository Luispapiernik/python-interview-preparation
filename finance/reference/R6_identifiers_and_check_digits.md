# R6 — Identifiers and check digits

> Formats, check-digit methods and tested code for the identifiers of accounts, institutions, cards, references, taxpayers and Bre-B keys.

**Level:** reference · **Version:** 2, 23 December 2026 · **Used by:** G5.7, S3.3, C3.4, B8, B12

---

## 1. Overview

| Identifier | Names | Length | Check digits | Method | Defined by |
|---|---|---|---|---|---|
| IBAN | An account | 15 to 33, fixed per country; at most 34 | 2, positions 3 and 4 | Modulus 97 | ISO 13616; registry kept by Swift |
| BIC | An institution | 8 or 11 | None | – | ISO 9362; issued by Swift |
| Card number (PAN) | A card account at an issuer | Up to 19, often 16 | 1, last | Luhn | ISO/IEC 7812-1 |
| LEI | A legal entity | 20 | 2, last | Modulus 97 | ISO 17442 |
| Routing number | A bank in the United States | 9 | 1, last | Weights 3, 7, 1, modulus 10 | American Bankers Association |
| CLABE | An account in Mexico | 18 | 1, last | Weights 3, 7, 1, modulus 10 | Mexican banking system |
| QR reference (QRR) | An invoice, Switzerland | 27 | 1, last | Modulus 10, recursive | SIX guideline for the QR-bill |
| Creditor reference (SCOR) | An invoice, international | 5 to 25 | 2, positions 3 and 4 | Modulus 97 | ISO 11649 |
| NIT | A taxpayer in Colombia | Number + 1 | 1, separate | Weighted primes, modulus 11 | DIAN |
| UID | A company in Switzerland | CHE + 9 | 1, last | Weights, modulus 11 | eCH-0097; Federal Statistical Office |
| AHV number | A person in Switzerland | 13 | 1, last | EAN-13 | Central Compensation Office |
| Bre-B key | An account in Colombia | Depends on the type | None | – | Circular DSP-465 |

⚠️ A correct check digit proves that the characters fit together. It doesn't prove that the account, card, company or person exists, or who owns it (G5.7).

| To know more than "well formed" | Ask |
|---|---|
| Does the account exist, whose is it? | The bank, through a name check or a verification of payee |
| Which bank is behind this IBAN? | The bank directory of the country, current version |
| Is this BIC reachable? | Swift's directory; the rail's participant list |
| Is this card number real and open? | The issuer, through an authorisation or account verification |
| Is this company registered? | The UID register; the RUT of the DIAN; the LEI database of GLEIF |
| Where does this key point? | The Bre-B directory (C3.4) |

## 2. IBAN

### 2.1 Structure

| Position | Content | Example CH93 0076 2011 6238 5295 7 |
|---|---|---|
| 1–2 | Country, two letters | `CH` |
| 3–4 | Check digits, 02 to 98 | `93` |
| 5– | National part (BBAN), format set by the country | `00762` institution, `011623852957` account |

Stored and sent without spaces and in capitals. Printed in groups of four.

### 2.2 Method

| Step | Check | Create |
|---|---|---|
| 1 | Move the first four characters to the end | Append country and `00` to the BBAN |
| 2 | Replace letters: A = 10 … Z = 35 | Same |
| 3 | Remainder of the division by 97 must be 1 | 98 minus the remainder, two digits |

Example: `00762011623852957` + `CH00` becomes `00762011623852957121700`. Remainder 5, and 98 − 5 = 93.

### 2.3 Formats of all 89 countries

`n` digits, `a` capital letters, `c` letters or digits. `5n12c` means five digits, then twelve characters. The groups follow the national fields: bank, branch, account, national check digits.

| Code | Country | Length | BBAN | Code | Country | Length | BBAN |
|---|---|---|---|---|---|---|---|
| AD | Andorra | 24 | `4n4n12c` | LC | Saint Lucia | 32 | `4a24c` |
| AE | United Arab Emirates | 23 | `3n16n` | LI | Liechtenstein | 21 | `5n12c` |
| AL | Albania | 28 | `8n16c` | LT | Lithuania | 20 | `5n11n` |
| AT | Austria | 20 | `5n11n` | LU | Luxembourg | 20 | `3n13c` |
| AZ | Azerbaijan | 28 | `4a20c` | LV | Latvia | 21 | `4a13c` |
| BA | Bosnia and Herzegovina | 20 | `3n3n8n2n` | LY | Libya | 25 | `3n3n15n` |
| BE | Belgium | 16 | `3n7n2n` | MC | Monaco | 27 | `5n5n11c2n` |
| BG | Bulgaria | 22 | `4a4n2n8c` | MD | Moldova | 24 | `2c18c` |
| BH | Bahrain | 22 | `4a14c` | ME | Montenegro | 22 | `3n13n2n` |
| BI | Burundi | 27 | `5n5n11n2n` | MK | North Macedonia | 19 | `3n10c2n` |
| BR | Brazil | 29 | `8c5n10n1c1c` | MN | Mongolia | 20 | `4n12n` |
| BY | Belarus | 28 | `4c4n16c` | MR | Mauritania | 27 | `5n5n11n2n` |
| CH | Switzerland | 21 | `5n12c` | MT | Malta | 31 | `4a5n18c` |
| CR | Costa Rica | 22 | `4n14n` | MU | Mauritius | 30 | `4a2n2n12n3n3a` |
| CY | Cyprus | 28 | `3n5n16c` | NI | Nicaragua | 28 | `4a20n` |
| CZ | Czechia | 24 | `4n6n10n` | NL | Netherlands | 18 | `4a10n` |
| DE | Germany | 22 | `8n10n` | NO | Norway | 15 | `4n6n1n` |
| DJ | Djibouti | 27 | `5n5n11n2n` | OM | Oman | 23 | `3n16c` |
| DK | Denmark | 18 | `4n9n1n` | PK | Pakistan | 24 | `4a16c` |
| DO | Dominican Republic | 28 | `4c20n` | PL | Poland | 28 | `8n16n` |
| EE | Estonia | 20 | `2n14n` | PS | Palestine | 29 | `4a21c` |
| EG | Egypt | 29 | `4n4n17n` | PT | Portugal | 25 | `4n4n11n2n` |
| ES | Spain | 24 | `4n4n1n1n10n` | QA | Qatar | 29 | `4a21c` |
| FI | Finland | 18 | `3n11n` | RO | Romania | 24 | `4a16c` |
| FK | Falkland Islands | 18 | `2a12n` | RS | Serbia | 22 | `3n13n2n` |
| FO | Faroe Islands | 18 | `4n9n1n` | RU | Russia | 33 | `9n5n15c` |
| FR | France | 27 | `5n5n11c2n` | SA | Saudi Arabia | 24 | `2n18c` |
| GB | United Kingdom | 22 | `4a6n8n` | SC | Seychelles | 31 | `4a2n2n16n3a` |
| GE | Georgia | 22 | `2a16n` | SD | Sudan | 18 | `2n12n` |
| GI | Gibraltar | 23 | `4a15c` | SE | Sweden | 24 | `3n16n1n` |
| GL | Greenland | 18 | `4n9n1n` | SI | Slovenia | 19 | `5n8n2n` |
| GR | Greece | 27 | `3n4n16c` | SK | Slovakia | 24 | `4n6n10n` |
| GT | Guatemala | 28 | `4c20c` | SM | San Marino | 27 | `1a5n5n12c` |
| HN | Honduras | 28 | `4a20n` | SO | Somalia | 23 | `4n3n12n` |
| HR | Croatia | 21 | `7n10n` | ST | São Tomé and Príncipe | 25 | `4n4n11n2n` |
| HU | Hungary | 28 | `3n4n1n15n1n` | SV | El Salvador | 28 | `4a20n` |
| IE | Ireland | 22 | `4a6n8n` | TL | Timor-Leste | 23 | `3n14n2n` |
| IL | Israel | 23 | `3n3n13n` | TN | Tunisia | 24 | `2n3n13n2n` |
| IQ | Iraq | 23 | `4a3n12n` | TR | Türkiye | 26 | `5n1n16c` |
| IS | Iceland | 26 | `4n2n6n10n` | UA | Ukraine | 29 | `6n19c` |
| IT | Italy | 27 | `1a5n5n12c` | VA | Vatican City | 22 | `3n15n` |
| JO | Jordan | 30 | `4a4n18c` | VG | British Virgin Islands | 24 | `4a16n` |
| KW | Kuwait | 30 | `4a22c` | XK | Kosovo | 20 | `4n10n2n` |
| KZ | Kazakhstan | 20 | `3n13c` | YE | Yemen | 30 | `4a4n18c` |
| LB | Lebanon | 28 | `4n20c` | | | | |

Compared field by field with release 103 of the registry (September 2026): 89 countries, all structures and lengths agree. Colombia and the United States have no IBAN.

⚠️ **The registry changes.** Since August 2026 the bank identifier in a Brazilian IBAN may contain letters (`BR66 9999 9A03 …`). Before, it was eight digits. A program with the old structure refuses valid new accounts. So load the structures from the registry's text file and subscribe to its changes. Don't copy them into code by hand.

## 3. BIC

| Position | Content | Characters |
|---|---|---|
| 1–4 | Prefix of the institution | Letters; the standard and ISO 20022 messages also allow digits |
| 5–6 | Country, ISO 3166 | Letters |
| 7–8 | Suffix | Letters or digits |
| 9–11 | Branch, optional | Letters or digits; `XXX` = main office |

| Rule | Detail |
|---|---|
| Length | 8 or 11, never 9 or 10 |
| Comparison | Bring both sides to 11 characters first |
| Meaning | A BIC can belong to a non-bank, and it can be only an identifier without a connection to the network |
| Edition | ISO 9362:2022 |

## 4. Swiss QR-bill: QR-IBAN and references

### 4.1 Formats

| Item | Format | Notes |
|---|---|---|
| QR-IBAN | Swiss or Liechtenstein IBAN with an institution number (QR-IID) from 30000 to 31999 in positions 5 to 9 | Second number of an ordinary account, only for payments with a QR reference |
| QR reference (QRR) | 26 digits + check digit | Fill with zeros on the left. Printed as 2 + 5 × 5 digits |
| Creditor reference (SCOR) | `RF` + 2 check digits + 1 to 21 letters or digits | Method as IBAN |
| No reference (NON) | Empty | A free message is possible |

### 4.2 Which combination is allowed

| Account | Reference | CHF | EUR |
|---|---|---|---|
| QR-IBAN | QRR | ✅ | ❌ in guideline 2.4, still allowed in 2.3 |
| QR-IBAN | SCOR or none | ❌ | ❌ |
| IBAN | SCOR | ✅ | ✅ |
| IBAN | none | ✅ | ✅ |
| IBAN | QRR | ❌ | ❌ |

| Guideline | Valid | Difference for references |
|---|---|---|
| 2.3, dated 21 November 2025 | Until November 2027 | QR-IBAN with QRR also in EUR |
| 2.4, dated 24 February 2026 | Since 14 November 2026 | QR-IBAN with QRR only in CHF; nothing changes for CHF |

### 4.3 Check digit of the QR reference

Carry starts at 0. For each of the 26 digits: add the digit to the carry, keep the last digit of the sum, look up the new carry.

| Last digit of the sum | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|---|
| New carry | 0 | 9 | 4 | 6 | 8 | 2 | 7 | 1 | 3 | 5 |

Check digit = 10 minus the last carry, and 10 becomes 0. Short example with the digits 2, 1, 0: carries 4, 2, 4, so the check digit is 6.

## 5. Card number

| Position | Content |
|---|---|
| 1–8 (older ranges: 1–6) | Issuer identification number, IIN or BIN |
| next | Account number at the issuer |
| last | Check digit, Luhn |

**Luhn.** From right to left, starting beside the check digit: double every second digit, add the digits of each result, add everything. The check digit fills up to the next multiple of 10.

Example 4242 4242 4242 424**2**: eight doubled 4s give 8 × 8 = 64, seven 2s give 14. Sum 78, check digit 2.

| Test number | Brand | Documented by |
|---|---|---|
| 4242 4242 4242 4242 | Visa | Stripe |
| 5555 5555 5555 4444 | Mastercard | Stripe |
| 3782 822463 10005 | American Express, 15 digits | Stripe |
| 4242 4242 4242 4241 | Fails Luhn on purpose | Stripe |

Visa set April 2022 as the date by which acquirers and processors had to handle eight-digit BINs. Cards with six-digit BINs still exist. The length of the card number didn't change.

⚠️ Card numbers fall under PCI DSS (G10.7). Validate them only in the component that may see them, and never put them into error messages. The code in section 9 follows this.

## 6. LEI, routing number, CLABE

| Identifier | Structure | Check | Example |
|---|---|---|---|
| LEI | 4 characters issuing organisation, 14 for the entity, 2 check digits | Whole text modulus 97 = 1, **without** moving characters | `5493000IBP32UQZ0KL24` |
| Routing number | 9 digits | Digits × 3, 7, 1, 3, 7, 1, 3, 7, 1; the sum is a multiple of 10 | `021000021`: 14 + 1 + 14 + 1 = 30 |
| CLABE | 3 bank, 3 place, 11 account, 1 check | First 17 digits × 3, 7, 1 …; the check digit fills up to a multiple of 10 | `012180001234567899` |

## 7. Tax and company numbers

### 7.1 Colombia: NIT

| Item | Rule |
|---|---|
| Written | `800.197.268-4`: number, hyphen, check digit (*dígito de verificación*, DV) |
| Status of the DV | The tax authority says that it isn't part of the NIT. Store it in a second column |
| Individuals | Their NIT is the number of the identity card, plus a DV |
| Weights from right to left | 3, 7, 13, 17, 19, 23, 29, 37, 41, then 43, 47, 53, 59, 67, 71 for longer numbers |
| Result | Sum modulus 11. Remainder 0 or 1: that is the DV. Otherwise 11 minus the remainder |

Example 800197268, from right to left:

| Digit | 8 | 6 | 2 | 7 | 9 | 1 | 0 | 0 | 8 | Sum |
|---|---|---|---|---|---|---|---|---|---|---|
| Weight | 3 | 7 | 13 | 17 | 19 | 23 | 29 | 37 | 41 | |
| Product | 24 | 42 | 26 | 119 | 171 | 23 | 0 | 0 | 328 | 733 |

733 modulus 11 = 7, and 11 − 7 = **4**.

### 7.2 Switzerland: UID

| Item | Rule |
|---|---|
| Written | `CHE-109.322.551`; for VAT with the suffix `MWST`, `TVA` or `IVA` |
| Structure | CHE, eight random digits, check digit |
| Weights from left to right | 5, 4, 3, 2, 7, 6, 5, 4 |
| Result | 11 minus (sum modulus 11). 11 becomes 0. A number with result 10 is never assigned |
| Use | Tax identification number of legal entities |

Example 10932255: 5 + 0 + 27 + 6 + 14 + 12 + 25 + 20 = 109. 109 modulus 11 = 10, and 11 − 10 = **1**.

### 7.3 Switzerland: AHV number

| Item | Rule |
|---|---|
| Written | `756.3047.5009.62` |
| Structure | 756 (country), nine random digits, check digit |
| Weights from left to right | 1, 3, 1, 3 … over twelve digits; the check digit fills up to a multiple of 10 |
| Use | Social insurance, and tax identification number of individuals. Banks may collect it for the automatic exchange of tax information |

Example 756304750096: 7 + 15 + 6 + 9 + 0 + 12 + 7 + 15 + 0 + 0 + 9 + 18 = 98, so the check digit is **2**.

⚠️ This number identifies one person for life. Collect it only if a law asks for it, never use it as a customer id, and keep it out of logs.

## 8. Bre-B keys

Source for the whole section: circular DSP-465 of 20 November 2026, section 3.4.2 with table 1, unless a row names another section.

| Type | Format | Who assigns it | Who may use it |
|---|---|---|---|
| Identity document (*documento de identidad*) | Up to 18 letters or digits; no hyphens, spaces or dots | The state: *cédula*, foreigner's *cédula*, NUIP, identity card of minors, NIT, passport | Everybody |
| Mobile number (*número de celular*) | 10 digits, starts with 3; no country code, no spaces | Phone company | Everybody |
| E-mail (*correo electrónico*) | Up to 30 characters before `@`, up to 61 after | The customer | Everybody |
| Alphanumeric (*alfanumérica*) | `@` + 5 to 20 letters or digits; no spaces, accents or ñ; `@` only at the start | The participant (the bank or wallet). The customer can't edit it | Everybody |
| Merchant code (*código de establecimiento de comercio*) | 10 digits, starts with 00 | The acquirer | Merchants only |

| Rule | Consequence for software |
|---|---|
| No difference between capitals and small letters | Normalise before storing and comparing |
| A key points to one account; an account can have several keys | Unique index on the normalised key |
| No check digit in any type | Only the directory's answer and the name on the screen protect against typing errors |
| Types overlap: `3191234567` can be a document or a mobile number, `0012345678` a document or a merchant code | Ask for the type or let the directory decide. Don't guess from the text |
| The directory stores the NIT of the account holder **without** DV (section 4.1.2 b). For a NIT used as a *key*, table 1 says nothing about the DV | Assume the form without DV, ask the system operator, and tell the customer which form you expect |
| The same document number can't be registered twice, even with another document type (4.1.2 a) | Unique index on the number, not on type and number |
| A key blocked by the customer stays blocked for up to 30 business days. The customer can extend this by 30 more; otherwise the participant cancels the key (annex 1) | Store the end date, run a job |

## 9. Code

Python 3.10 or newer, standard library only. Save as `identifiers.py`.

```python
"""Check digits and formats of payment identifiers. Every function returns the clean form or raises."""
import re
from itertools import cycle


class Invalid(ValueError):
    """The text can't be a valid identifier of this kind."""


# --- check digit methods -------------------------------------------------------------------------

def mod97(text: str) -> int:
    """ISO 7064 MOD 97-10 over letters and digits, A = 10 ... Z = 35."""
    return int("".join(str(int(ch, 36)) for ch in text)) % 97


def luhn(body: str) -> int:
    """Check digit for card numbers: double every second digit, starting next to the check digit."""
    doubled = (int(d) * (2 - i % 2) for i, d in enumerate(reversed(body)))
    return -sum(n // 10 + n % 10 for n in doubled) % 10


CARRY = (0, 9, 4, 6, 8, 2, 7, 1, 3, 5)


def mod10_recursive(body: str) -> int:
    """Check digit of the Swiss QR reference."""
    carry = 0
    for d in body:
        carry = CARRY[(carry + int(d)) % 10]
    return -carry % 10


def weighted(body: str, weights: tuple[int, ...]) -> int:
    """Sum of digit x weight, left to right; the weights repeat."""
    return sum(int(d) * w for d, w in zip(body, cycle(weights)))


def nit_digit(number: str) -> int:
    """Colombia: weights from right to left, modulo 11."""
    weights = (3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71)
    rest = sum(int(d) * w for d, w in zip(reversed(number), weights)) % 11
    return rest if rest < 2 else 11 - rest


def mod97_ok(rotated: str, check: str) -> bool:
    """Remainder 1, and check digits from 02 to 98: 00, 01 and 99 are never issued."""
    return mod97(rotated) == 1 and "02" <= check <= "98"


# --- helpers -------------------------------------------------------------------------------------

def clean(text: str, separators: str = r"[\s.\-]") -> str:
    return re.sub(separators, "", text).upper()


def need(pattern: str, value: str, what: str) -> None:
    if not re.fullmatch(pattern, value):                   # [0-9], not \d: \d accepts other scripts
        raise Invalid(f"{what}: wrong length or characters")


def same(expected: int, given: str, what: str) -> None:
    if expected != int(given):
        raise Invalid(f"{what}: check digit should be {expected}, not {given}")


# --- accounts and institutions -------------------------------------------------------------------

BBAN = {}                                                  # country -> structure, see section 2.3
for line in """
AD:4n4n12c AE:3n16n AL:8n16c AT:5n11n AZ:4a20c BA:3n3n8n2n BE:3n7n2n BG:4a4n2n8c BH:4a14c
BI:5n5n11n2n BR:8c5n10n1c1c BY:4c4n16c CH:5n12c CR:4n14n CY:3n5n16c CZ:4n6n10n DE:8n10n
DJ:5n5n11n2n DK:4n9n1n DO:4c20n EE:2n14n EG:4n4n17n ES:4n4n1n1n10n FI:3n11n FK:2a12n FO:4n9n1n
FR:5n5n11c2n GB:4a6n8n GE:2a16n GI:4a15c GL:4n9n1n GR:3n4n16c GT:4c20c HN:4a20n HR:7n10n
HU:3n4n1n15n1n IE:4a6n8n IL:3n3n13n IQ:4a3n12n IS:4n2n6n10n IT:1a5n5n12c JO:4a4n18c KW:4a22c
KZ:3n13c LB:4n20c LC:4a24c LI:5n12c LT:5n11n LU:3n13c LV:4a13c LY:3n3n15n MC:5n5n11c2n MD:2c18c
ME:3n13n2n MK:3n10c2n MN:4n12n MR:5n5n11n2n MT:4a5n18c MU:4a2n2n12n3n3a NI:4a20n NL:4a10n
NO:4n6n1n OM:3n16c PK:4a16c PL:8n16n PS:4a21c PT:4n4n11n2n QA:4a21c RO:4a16c RS:3n13n2n RU:9n5n15c
SA:2n18c SC:4a2n2n16n3a SD:2n12n SE:3n16n1n SI:5n8n2n SK:4n6n10n SM:1a5n5n12c SO:4n3n12n
ST:4n4n11n2n SV:4a20n TL:3n14n2n TN:2n3n13n2n TR:5n1n16c UA:6n19c VA:3n15n VG:4a16n XK:4n10n2n
YE:4a4n18c
""".split():
    country, structure = line.split(":")
    BBAN[country] = structure
SETS = {"n": "[0-9]", "a": "[A-Z]", "c": "[A-Z0-9]"}


def bban_pattern(country: str) -> str:
    parts = re.findall(r"(\d+)([nac])", BBAN[country])
    return "".join(f"{SETS[kind]}{{{count}}}" for count, kind in parts)


def iban_length(country: str) -> int:
    return 4 + sum(int(n) for n in re.findall(r"\d+", BBAN[country]))


def iban(text: str) -> str:
    value = clean(text, r"\s")
    if value[:2] not in BBAN:
        raise Invalid(f"IBAN: country {value[:2]!r} isn't in the registry")
    if len(value) != iban_length(value[:2]):
        raise Invalid(f"IBAN: {len(value)} characters instead of {iban_length(value[:2])}")
    need("[A-Z]{2}[0-9]{2}" + bban_pattern(value[:2]), value, "IBAN")
    if not mod97_ok(value[4:] + value[:4], value[2:4]):
        raise Invalid("IBAN: check digits don't match")
    return value


def make_iban(country: str, bban: str) -> str:
    return iban(f"{country}{98 - mod97(bban + country + '00'):02}{bban}")


def bic(text: str) -> str:
    """Always 11 characters: XXX stands for the main office."""
    value = clean(text, r"\s")
    need("[A-Z0-9]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?", value, "BIC")
    return value if len(value) == 11 else value + "XXX"


def lei(text: str) -> str:
    value = clean(text)
    need("[A-Z0-9]{18}[0-9]{2}", value, "LEI")
    if not mod97_ok(value, value[18:]):                    # no rotation, unlike the IBAN
        raise Invalid("LEI: check digits don't match")
    return value


def routing_number(text: str) -> str:
    value = clean(text)
    need("[0-9]{9}", value, "routing number")
    if weighted(value, (3, 7, 1)) % 10:
        raise Invalid("routing number: check digit doesn't match")
    return value


def clabe(text: str) -> str:
    value = clean(text)
    need("[0-9]{18}", value, "CLABE")
    same(-weighted(value[:17], (3, 7, 1)) % 10, value[17], "CLABE")
    return value


def card_number(text: str) -> str:
    value = clean(text)
    need("[0-9]{12,19}", value, "card number")
    if luhn(value[:-1]) != int(value[-1]):                 # no digits of the number in the message
        raise Invalid("card number: check digit doesn't match")
    return value


# --- references ----------------------------------------------------------------------------------

def qr_reference(text: str) -> str:
    value = clean(text)
    need("[0-9]{27}", value, "QR reference")
    same(mod10_recursive(value[:26]), value[26], "QR reference")
    return value


def make_qr_reference(number: str) -> str:
    body = number.zfill(26)
    return qr_reference(body + str(mod10_recursive(body)))


def creditor_reference(text: str) -> str:
    value = clean(text, r"\s")
    need("RF[0-9]{2}[A-Z0-9]{1,21}", value, "creditor reference")
    if not mod97_ok(value[4:] + value[:4], value[2:4]):
        raise Invalid("creditor reference: check digits don't match")
    return value


def make_creditor_reference(number: str) -> str:
    return creditor_reference(f"RF{98 - mod97(number.upper() + 'RF00'):02}{number}")


def is_qr_iban(value: str) -> bool:
    return value[:2] in ("CH", "LI") and 30000 <= int(value[4:9]) <= 31999


def qr_bill_pair(account: str, kind: str, reference: str, currency: str) -> None:
    """The rules for account, reference type and currency on a Swiss QR-bill (guideline 2.4)."""
    value = iban(account)
    if value[:2] not in ("CH", "LI"):
        raise Invalid("QR-bill: only accounts in Switzerland and Liechtenstein")
    if currency not in ("CHF", "EUR"):
        raise Invalid("QR-bill: only CHF and EUR")
    if is_qr_iban(value) != (kind == "QRR"):
        raise Invalid("QR-bill: QR-IBAN and QR reference only together")
    if kind == "QRR":
        if currency != "CHF":
            raise Invalid("QR-bill: QR reference only in CHF")
        qr_reference(reference)
    elif kind == "SCOR":
        creditor_reference(reference)
    elif kind != "NON" or reference:
        raise Invalid("QR-bill: unknown type, or type NON with a reference")


# --- persons and companies -----------------------------------------------------------------------

def nit(text: str) -> str:
    """Number and check digit, written 800.197.268-4 or 8001972684."""
    value = clean(text)
    need("[0-9]{6,16}", value, "NIT")
    same(nit_digit(value[:-1]), value[-1], "NIT")
    return f"{value[:-1]}-{value[-1]}"


def uid(text: str) -> str:
    value = re.sub(r"(MWST|TVA|IVA|HR|RC)$", "", clean(text))
    need("CHE[0-9]{9}", value, "UID")
    digit = -weighted(value[3:11], (5, 4, 3, 2, 7, 6, 5, 4)) % 11
    if digit == 10:
        raise Invalid("UID: this number is never assigned")
    same(digit, value[11], "UID")
    return value


def ahv_number(text: str) -> str:
    value = clean(text)
    need("756[0-9]{10}", value, "AHV number")
    same(-weighted(value[:12], (1, 3)) % 10, value[12], "AHV number")
    return value


# --- Bre-B keys ----------------------------------------------------------------------------------

BREB = {
    "document": r"[A-Z0-9]{1,18}",
    "mobile": r"3[0-9]{9}",
    "email": r"[^@\s]{1,30}@[^@\s]{1,61}",
    "alphanumeric": r"@[A-Z0-9]{5,20}",
    "merchant": r"00[0-9]{8}",
}


def breb_key(text: str) -> tuple[str, list[str]]:
    """The normalised key and every type it could be. The text alone doesn't always decide."""
    value = text.strip().upper()                           # keys don't distinguish upper and lower case
    kinds = [kind for kind, pattern in BREB.items() if re.fullmatch(pattern, value)]
    if not kinds:
        raise Invalid("Bre-B key: fits none of the five types")
    return value, kinds
```

## 10. Test

```python
from identifiers import (BBAN, Invalid, ahv_number, bic, breb_key, card_number, clabe,
                         creditor_reference, iban, is_qr_iban, lei, make_creditor_reference,
                         make_iban, make_qr_reference, nit, qr_bill_pair, qr_reference,
                         routing_number, uid)

GOOD = [
    (iban, "CH93 0076 2011 6238 5295 7"), (iban, "DE89 3704 0044 0532 0130 00"),
    (bic, "ACMBCHZZ"), (lei, "5493 00 0IBP32UQZ0KL 24"), (routing_number, "021000021"),
    (clabe, "012180001234567899"), (card_number, "4242 4242 4242 4242"),
    (card_number, "378282246310005"), (qr_reference, "21 00000 00003 13947 14300 09017"),
    (creditor_reference, "RF18 5390 0754 7034"), (nit, "860.324.218-1"), (nit, "800.197.268-4"),
    (uid, "CHE-109.322.551"), (uid, "CHE-109.322.551 MWST"), (ahv_number, "756.3047.5009.62"),
]
BAD = [
    (iban, "CH93 0076 2011 6238 5259 7"), (iban, "CH93 0076 2011 6238 5295"),
    (iban, "US12 3456 7890"), (bic, "ACMBCHZZX"), (card_number, "4242 4242 4242 4241"),
    (qr_reference, "21 00000 00003 13947 14300 09018"), (nit, "800.197.268-5"),
    (uid, "CHE-109.322.552"), (ahv_number, "756.3047.5009.26"),
]
for check, text in GOOD:
    print(f"ok      {check.__name__:19}{check(text)}")
for check, text in BAD:
    try:
        raise SystemExit(f"accepted {check(text)}")
    except Invalid as error:
        print("refused", error)

print("made   ", make_iban("CH", "00762011623852957"), make_qr_reference("4711"),
      make_creditor_reference("4711"))
print("QR-IBAN", is_qr_iban(iban("CH44 3199 9123 0008 8901 2")))
for pair in [("CH4431999123000889012", "QRR", "210000000003139471430009017", "CHF"),
             ("CH4431999123000889012", "QRR", "210000000003139471430009017", "EUR"),
             ("CH4431999123000889012", "SCOR", "RF18539007547034", "CHF"),
             ("CH9300762011623852957", "SCOR", "RF18539007547034", "EUR")]:
    try:
        print("pair   ", *pair[1:], "->", qr_bill_pair(*pair) or "ok")
    except Invalid as error:
        print("pair   ", *pair[1:], "->", error)
for text in ["@MargaritaP", "3191234567", "0012345678", "ana@example.com", "AP1234567", "@abc"]:
    try:
        print("key    ", *breb_key(text))
    except Invalid as error:
        print("key    ", text, "->", error)

EXAMPLES = """
AD1200012030200359100100 AE070331234567890123456 AL47212110090000000235698741 AT611904300234573201
AZ21NABZ00000000137010001944 BA391290079401028494 BE68539007547034 BG80BNBG96611020345678
BH67BMAG00001299123456 BI4210000100010000332045181 BR1800360305000010009795493C1 BR6699999A03000010009795493C1
BY13NBRB3600900000002Z00AB00 CH9300762011623852957 CR05015202001026284066
CY17002001280000001200527600 CZ6508000000192000145399 DE89370400440532013000
DJ2100010000000154000100186 DK5000400440116243 DO28BAGR00000001212453611324 EE382200221020145685
EG380019000500000000263180002 ES9121000418450200051332 FI2112345600000785 FK88SC123456789012
FO6264600001631634 FR1420041010050500013M02606 GB29NWBK60161331926819 GE29NB0000000101904917
GI75NWBK000000007099453 GL8964710001000206 GR1601101250000000012300695
GT82TRAJ01020000001210029690 HN88CABF00000000000250005469 HR1210010051863000160
HU42117730161111101800000000 IE29AIBK93115212345678 IL620108000000099999999
IQ98NBIQ850123456789012 IS140159260076545510730339 IT60X0542811101000000123456
JO94CBJO0010000000000131000302 KW81CBKU0000000000001234560101 KZ86125KZT5004100100
LB62099900000001001901229114 LC55HEMM000100010012001200023015 LI21088100002324013AA
LT121000011101001000 LU280019400644750000 LV80BANK0000435195001 LY83002048000020100120361
MC5811222000010123456789030 MD24AG000225100013104168 ME25505000012345678951 MK07250120000058984
MN121234123456789123 MR1300020001010000123456753 MT84MALT011000012345MTLCAST001S
MU17BOMM0101101030300200000MUR NI45BAPR00000013000003558124 NL91ABNA0417164300 NO9386011117947
OM810180000001299123456 PK36SCBL0000001123456702 PL61109010140000071219812874
PS92PALS000000000400123456702 PT50000201231234567890154 QA58DOHB00001234567890ABCDEFG
RO49AAAA1B31007593840000 RS35260005601001611379 RU0304452522540817810538091310419
SA0380000000608010167519 SC18SSCB11010000000000001497USD SD2129010501234001
SE4550000000058398257466 SI56263300012039086 SK3112000000198742637541 SM86U0322509800000000270100
SO211000001001000100141 ST23000100010051845310146 SV62CENR00000000000000700025
TL380080012345678910157 TN5910006035183598478831 TR330006100519786457841326
UA213223130000026007233566001 VA59001123000012345678 VG96VPVG0000012345678901 XK051212012345678906
YE15CBYE0001018861234567891234
""".split()
assert {iban(example)[:2] for example in EXAMPLES} == set(BBAN)
print(len(EXAMPLES), "example IBANs from", len(BBAN), "countries, all valid")
```

Output:

```text
ok      iban               CH9300762011623852957
ok      iban               DE89370400440532013000
ok      bic                ACMBCHZZXXX
ok      lei                5493000IBP32UQZ0KL24
ok      routing_number     021000021
ok      clabe              012180001234567899
ok      card_number        4242424242424242
ok      card_number        378282246310005
ok      qr_reference       210000000003139471430009017
ok      creditor_reference RF18539007547034
ok      nit                860324218-1
ok      nit                800197268-4
ok      uid                CHE109322551
ok      uid                CHE109322551
ok      ahv_number         7563047500962
refused IBAN: check digits don't match
refused IBAN: 20 characters instead of 21
refused IBAN: country 'US' isn't in the registry
refused BIC: wrong length or characters
refused card number: check digit doesn't match
refused QR reference: check digit should be 7, not 8
refused NIT: check digit should be 4, not 5
refused UID: check digit should be 1, not 2
refused AHV number: check digit should be 4, not 6
made    CH9300762011623852957 000000000000000000000047119 RF714711
QR-IBAN True
pair    QRR 210000000003139471430009017 CHF -> ok
pair    QRR 210000000003139471430009017 EUR -> QR-bill: QR reference only in CHF
pair    SCOR RF18539007547034 CHF -> QR-bill: QR-IBAN and QR reference only together
pair    SCOR RF18539007547034 EUR -> ok
key     @MARGARITAP ['alphanumeric']
key     3191234567 ['document', 'mobile']
key     0012345678 ['document', 'merchant']
key     ANA@EXAMPLE.COM ['email']
key     AP1234567 ['document']
key     @abc -> Bre-B key: fits none of the five types
90 example IBANs from 89 countries, all valid
```

| Test data | Origin |
|---|---|
| CH93…, DE89… and the other IBANs | Example IBANs of the registry, release 103; `BR18…` is its older example for Brazil |
| `ACMBCHZZ` | Constructed (G5.7) |
| `5493000IBP32UQZ0KL24` | Example in a public software library |
| 860.324.218-1 | Example in the tax authority's order of 1989. It tests the rule for remainder 1 |
| 800.197.268-4 | The tax authority's own NIT |
| CHE-109.322.551 | Example in eCH-0097 |
| 756.3047.5009.62 | Example in the Swiss guideline on the insurance card |
| 21 00000 00003 13947 14300 09017 | Example of SIX (`domain/02_swiss_payments_and_regulation.md` §3) |
| RF18 5390 0754 7034 | Example of ISO 11649 (same file) |
| 021000021, 012180001234567899 | Public descriptions of the method |
| Wrong numbers and `4711` | Constructed |

## 11. What each method catches

300 random numbers per kind. In each one every digit is replaced by every other digit, and every pair of different neighbours is exchanged. The last column is the share of completely random digits that pass. Letters at the start stay as they are.

```python
import random
from collections.abc import Callable

from identifiers import (Invalid, ahv_number, card_number, clabe, creditor_reference, iban,
                         luhn, make_creditor_reference, make_iban, make_qr_reference, mod10_recursive,
                         nit, nit_digit, qr_reference, routing_number, uid, weighted)

random.seed(7)


def digits(n: int) -> str:
    return "".join(random.choice("0123456789") for _ in range(n))


def card() -> str:
    body = "4" + digits(14)
    return body + str(luhn(body))


def company() -> str:
    while (check := -weighted(body := digits(8), (5, 4, 3, 2, 7, 6, 5, 4)) % 11) == 10:
        pass
    return f"CHE{body}{check}"


def tax_number() -> str:
    body = "9" + digits(8)
    return body + str(nit_digit(body))


def ahv() -> str:
    body = "756" + digits(9)
    return body + str(-weighted(body, (1, 3)) % 10)


def routing() -> str:
    body = digits(8)
    return body + str(-weighted(body, (3, 7, 1)) % 10)


def mexican() -> str:
    body = digits(17)
    return body + str(-weighted(body, (3, 7, 1)) % 10)


def passes(check: Callable[[str], str], text: str) -> bool:
    try:
        check(text)
        return True
    except Invalid:
        return False


KINDS: list[tuple[str, Callable[[str], str], Callable[[], str], int]] = [
    ("IBAN, CH", iban, lambda: make_iban("CH", digits(17)), 4),
    ("creditor reference", creditor_reference, lambda: make_creditor_reference(digits(12)), 4),
    ("QR reference", qr_reference, lambda: make_qr_reference(digits(26)), 0),
    ("card number", card_number, card, 0), ("NIT", nit, tax_number, 0), ("UID", uid, company, 3),
    ("AHV number", ahv_number, ahv, 3), ("routing number", routing_number, routing, 0),
    ("CLABE", clabe, mexican, 0),
]
print(f"{'':20}{'one digit wrong':>17}{'neighbours swapped':>20}{'random digits':>15}")
for name, check, make, start in KINDS:
    single = swap = singles = swaps = lucky = 0
    for _ in range(300):
        good = make()
        for i in range(start, len(good)):
            for d in set("0123456789") - {good[i]}:
                singles += 1
                single += not passes(check, good[:i] + d + good[i + 1:])
            if i + 1 < len(good) and good[i] != good[i + 1]:
                swaps += 1
                swap += not passes(check, good[:i] + good[i + 1] + good[i] + good[i + 2:])
    for _ in range(20_000):
        lucky += passes(check, good[:start] + digits(len(good) - start))
    print(f"{name:20}{single / singles:17.1%}{swap / swaps:20.1%}{lucky / 20_000:15.1%}")
```

Output:

```text
                      one digit wrong  neighbours swapped  random digits
IBAN, CH                       100.0%              100.0%           1.0%
creditor reference             100.0%              100.0%           1.1%
QR reference                   100.0%               97.7%           9.9%
card number                    100.0%               98.5%          10.0%
NIT                             98.4%               98.0%           9.9%
UID                            100.0%              100.0%           9.2%
AHV number                     100.0%               87.9%           9.7%
routing number                 100.0%               89.7%          10.2%
CLABE                          100.0%               88.8%           9.8%
```

| Method | Blind spot |
|---|---|
| Modulus 97 | None for these two errors |
| Luhn | Exchange of 0 and 9 |
| Weights 1, 3 and weights 3, 7, 1 | Exchange of neighbours that differ by 5, such as 1 and 6 |
| Modulus 10, recursive | A few exchanges; every single wrong digit is found |
| NIT, modulus 11 | Remainders 1 and 10 give the same DV, 1, so some errors pass |
| UID, modulus 11 | None for these two errors, because numbers with result 10 are never assigned |

One digit lets about 1 in 10 random numbers pass, two digits with modulus 97 about 1 in 100.

## 12. Storing and showing

| Identifier | Column | Normal form | Show to people | Log |
|---|---|---|---|---|
| IBAN | `varchar(34)` | No spaces, capitals | Groups of four | Shortened: country and last four |
| BIC | `char(11)` | With `XXX` | As stored | Yes |
| Card number | Only in the PCI zone; elsewhere a token | Digits | At most BIN and last four | Never complete |
| QR and creditor reference | `varchar(27)` | No spaces, capitals | Grouped | Yes |
| NIT | `varchar(15)` + `char(1)` for the DV | Digits | `800.197.268-4` | Of individuals: shortened |
| UID | `char(12)` | `CHE109322551` | `CHE-109.322.551` | Yes |
| AHV number | Encrypted text | 13 digits | Only where needed | Never |
| Bre-B key | `varchar(92)` + type | Capitals, no spaces | As the customer knows it | Shortened: it can be a phone number or an identity document |

Never use a number type. Leading zeros disappear, and nobody adds two account numbers.

## Sources

- **IBAN**: Swift, IBAN registry, release 103 of September 2026, as [PDF](https://www.swift.com/swift-resource/9606/download) and as [text file](https://www.swift.com/swift-resource/11971/download). Structures, lengths, examples and dates read directly.
- **BIC**: [ISO 9362:2022](https://www.iso.org/standard/84108.html) and [Swift, BIC policy](https://www2.swift.com/knowledgecentre/rest/v1/publications/bic_policy/3.0/bic_policy.pdf). Search summary. That ISO 20022 messages accept digits in the prefix is general knowledge.
- **QR-bill**: [SIX, Implementation Guidelines 2.4](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/ig-qr-bill-v2.4-en.pdf): number range, formats, currency rule, dates. Read directly. Guideline 2.3 from a search summary.
- **Card numbers**: [Visa, eight-digit BIN](https://usa.visa.com/partner-with-us/info-for-partners/numerics-initiative.html) and [Stripe, test cards](https://docs.stripe.com/testing). Search summary. The structure and the Luhn method are general knowledge of ISO/IEC 7812-1.
- **LEI**: [GLEIF, structure of the code](https://gleif.org/en/about-lei/iso-17442-the-lei-code-structure); method from a sample of [ISO 17442:2012](https://cdn.standards.iteh.ai/samples/59771/b4526b6c9dc04897b014c659ed70ad27/ISO-17442-2012.pdf). Search summary.
- **Routing number**: [Apache Commons Validator](https://commons.apache.org/validator/apidocs/org/apache/commons/validator/routines/checkdigit/ABANumberCheckDigit.html). **CLABE**: [US Social Security Administration](https://secure.ssa.gov/poms.NSF/lnx/0202402338) for the parts. The CLABE method rests on third-party descriptions; no document of the Mexican central bank was found.
- **NIT**: [DIAN, Orden Administrativa 4 of 1989](https://normograma.dian.gov.co/dian/compilacion/docs/orden_administrativa_dian_0004_1989.htm): weights up to 41, rule for the remainder, example 860324218 with sum 782 and DV 1. Read directly; one line of the page prints the sum as 702, an error of the copy. [DIAN, Oficio 909585 of 2021](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_909585_2021.htm) for the status of the DV, and [a DIAN document with its own NIT](https://www.dian.gov.co/normatividad/doctrina/TecnicaAduanera/Concepto%20000001%20de%2017-01-2003.pdf): search summary. The weights from 43 to 71 are general knowledge.
- **UID**: [eCH-0097, version 5.2.0](https://www.ech.ch/sites/default/files/dosvers/hauptdokument/STAN_d_DEF_2021-07-02_eCH-0097_V5.2.0_Datenstandard%20Unternehmensidentifikation.pdf): weights, rule for 10, example; [Federal Statistical Office](https://www.bfs.admin.ch/en/enterprise-identification). Search summary.
- **AHV number**: [Swiss guideline on insurance card and individual account](https://sozialversicherungen.admin.ch/de/d/6938/download): structure and example; [OECD, Swiss tax identification numbers](https://www.oecd.org/content/dam/oecd/en/topics/policy-issue-focus/aeoi/switzerland-tin.pdf); [Federal Data Protection Commissioner](https://www.edoeb.admin.ch/en/faq-data-protection) on collection by banks. Search summary.
- **Bre-B**: [Banco de la República, circular DSP-465 of 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf), sections 3.4.1, 3.4.2, 4.1.2 and annex 1. Read directly.

Checked on 23 December 2026.
