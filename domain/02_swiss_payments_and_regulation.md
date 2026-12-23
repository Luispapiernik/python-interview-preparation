# Swiss Payments, ISO 20022 and the Regulatory Frame

> **Why this chapter exists:** if you interview at TWINT, SIX, PostFinance, a Swiss bank, an insurer or a Swiss PSP, the engineers you meet live inside a specific landscape: SIC and instant payments, ISO 20022 messages, the QR-bill, FINMA supervision, Swiss data protection and banking secrecy. Knowing the vocabulary is a quiet but strong signal that you've prepared for *their* world.
>
> Checked December 2026. Regulatory details change — treat this as orientation, not legal advice.

**This is the short version for interviews.** The long one is `finance/03_SWITZERLAND_SYLLABUS.md`: 69 lessons on institutions, rails, QR-bill, TWINT, cards, products and rules.

**How to read it.** Card payments are in `domain/01_card_payments.md`. This chapter is about the other rail: money that moves from bank account to bank account. Sections 1 to 4 follow one invoice from the paper to the bank statement. Sections 5 and 6 explain the rules that shape software in Swiss finance. Text marked "Simplification" leaves details out on purpose. The XML and code examples use invented names and account data.

---

## 1. The map

### 1.1 The problem: moving francs between two banks

Alice has an account at bank A. She pays an invoice of CHF 1,250.00 to a craftsman who has an account at bank B. Bank A can subtract 1,250.00 from Alice's account. But how does bank B get the money? Bank B will not credit its customer because of a friendly message from bank A. It wants the money itself, or it takes a risk.

The solution is an account that both banks trust. Every bank has an account at the central bank, the **Swiss National Bank (SNB)**. If the central bank moves 1,250.00 from A's account to B's account, B has the money and the payment is final. This is **settlement in central bank money**.

There are two ways to organise it:

| Method | How it works | Trade-off |
|---|---|---|
| **Net settlement** | Collect payments for some hours, calculate the differences, move only those | Needs little money in the accounts; until the settlement each bank carries the risk that another one fails |
| **Real-time gross settlement (RTGS)** | Move the full amount of each payment, one by one, immediately | No risk between banks; each bank needs enough balance (**liquidity**) at every moment |

Card schemes use netting. The Swiss interbank system for francs is an RTGS system, and its name is **SIC (Swiss Interbank Clearing)**.

### 1.2 The pieces

| Piece | What it is |
|---|---|
| **SNB** (Swiss National Bank) | Central bank. It commissions the SIC system, sets its rules, and holds the banks' accounts |
| **SIX** (SIX Interbank Clearing) | Operates SIC on behalf of the SNB. It also publishes the **Swiss Payment Standards**, the rules for the messages between customers and banks |
| **SIC** | The RTGS system for **CHF** between banks, in operation since 1987 |
| **SIC instant payments** | A second service in SIC for instant payments, 24 hours a day, 7 days a week. In operation since November 2023 and open to customers since **20 August 2024**, then with about 60 institutions, which covered more than 95 % of retail payments. All institutions active in retail payments have to be able to *receive* instant payments by the end of 2026 |
| **SIC5** | The newer technical platform. Instant payments started on it in November 2023. The move of the RTGS service was planned for 13 November 2026. SIX's status page has since shown that service on the new version, but no official report of the completed move was found |
| **euroSIC** | The corresponding system for EUR. It connects Swiss banks to each other and to the euro payment area. SIX closes it on **31 December 2027**; after that, euros travel as SEPA transfers |
| **TWINT** | The Swiss mobile payment app, owned by large Swiss banks, SIX and Worldline. Used between persons, in shops and online |
| **QR-bill** | The Swiss payment slip with a QR code. It fully replaced the old orange and red slips on 1 October 2022 |
| **eBill** | Invoices delivered directly into the customer's e-banking, where one click pays them |
| **Debit and credit cards** | International schemes (Visa, Mastercard), acquired by Worldline and others |

Two other words you will hear: **SEPA** (Single Euro Payments Area) is the common scheme for euro transfers in Europe, and Switzerland takes part in it. **Swift** is the network that banks use for messages about other international payments. Neither is needed for a payment in francs between two Swiss banks.

### 1.3 One transfer from end to end

```text
Alice          Bank A                SIC (SNB accounts)            Bank B        Craftsman
  |-- pays ----->|                          |                         |               |
  |              | checks balance           |                         |               |
  |              |-- 1,250.00 ------------->|                         |               |
  |              |                          | A: -1,250   B: +1,250   |               |
  |              |                          |-- payment is final ---->|               |
  |              |                          |                         |-- credit ---->|
  | statement    |                          |                         |   statement   |
```

Your backend is usually at one of the two ends. As a payer you send a payment file to your bank. As a receiver you read the bank's statement. You never talk to SIC yourself; only banks and a few other admitted institutions do.

### 1.4 TWINT, from the backend's view

TWINT is an app that is connected to a bank account, a card, or a prepaid balance. In a shop, the customer scans a QR code shown by the terminal or printed on a sticker; online, the shop shows a code or opens the app on the phone. The customer confirms in the app, and the merchant's system gets the result. In 2025 TWINT counted 901 million transactions and more than 6 million active users.

Two consequences for software. First, the customer confirms on *another device*, so the payment is asynchronous: your order waits in `pending`, the result arrives by callback or status query, and the customer can walk away without a decision. You need an expiry and the "unknown outcome" logic of `domain/01_card_payments.md` §4. Second, most merchants don't integrate TWINT directly. They get it as one payment method of their PSP, next to cards. For a Swiss shop, a checkout without TWINT is incomplete.

### 1.5 The section in one minute

> 🎯 **Out loud:** "Domestic CHF interbank payments settle through SIC, the RTGS system SIX runs for the SNB, and since August 2024 SIC also carries instant payments. Retail payments are cards, TWINT for mobile, and the QR-bill for invoices. Between companies and banks the language is ISO 20022."

RTGS means that every payment is settled individually and finally in central bank money. SIC is for francs, euroSIC for euros (until the end of 2027). SIC5 is the platform, instant payments are a service on it.

---

## 2. ISO 20022 — the messages you'll see

### 2.1 The problem: a payment is more than an amount

A company pays 300 suppliers at the end of the month. Somebody could type 300 transfers into e-banking. Instead, the accounting software produces one file, and the bank processes it. For this, both sides need the same definition of "amount", "account of the receiver", "reference" and "execution date".

**ISO 20022** is that definition: an international standard for financial messages, usually written in XML. Each country may restrict it. In Switzerland the **Swiss Payment Standards (SPS)**, published by SIX, say which fields are mandatory, which are forbidden, and which rules apply between them.

Compared with ISO 8583 for cards: ISO 8583 is short, numeric and built for an answer within a second. ISO 20022 is long, readable and structured. A name, an address and a 27-digit reference have their own places.

### 2.2 Names and families

Message names have four parts, for example `pain.001.001.09`:

```text
pain  .  001  .  001  .  09
area     message variant version
```

| Area | Meaning | Who talks |
|---|---|---|
| **pain** | Payments initiation | Customer ↔ bank |
| **pacs** | Payments clearing and settlement | Bank ↔ bank |
| **camt** | Cash management | Bank → customer (reports, statements) |

| Message | Purpose | Your use |
|---|---|---|
| **pain.001** | Customer credit transfer initiation: "please pay these" | Paying suppliers, payouts to merchants |
| **pain.002** | Status report on a pain.001 | Was each payment accepted or rejected? |
| **pain.008** | Direct debit initiation: "please collect these" | Collecting from customers who have agreed to it |
| **pacs.008** | Credit transfer between financial institutions | Interbank, inside SIC |
| **camt.052** | Account report during the day | An early view of incoming money |
| **camt.053** | **End-of-day bank statement** | **The input to reconciliation** |
| **camt.054** | Debit/credit notification: details of batch bookings | Finding the single payments inside one booked sum |

```text
your system        your bank                         other bank      receiver
    |--- pain.001 ---->|                                  |              |
    |<-- pain.002 -----|  accepted / rejected             |              |
    |                  |--- pacs.008 ---> SIC ----------->|              |
    |                  |                                  |-- camt.054 ->|  "money arrived"
    |<-- camt.053 -----|  evening: what was booked        |-- camt.053 ->|  evening statement
```

An accepted pain.002 means that the bank accepted the *order*. It is not proof that the money was booked. That proof is the statement. It is the same distinction as "authorized" and "settled" for cards.

The files travel over e-banking upload, a bank API, or **EBICS**, a secure file transfer protocol that banks in Switzerland, Germany, France and Austria offer to companies.

### 2.3 A pain.001, annotated

```xml
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">
  <CstmrCdtTrfInitn>
    <GrpHdr>                                      <!-- A: the file -->
      <MsgId>PAYOUTS-2026-12-14</MsgId>           <!-- unique ID of this file -->
      <CreDtTm>2026-12-14T18:00:00+01:00</CreDtTm>
      <NbOfTxs>1</NbOfTxs>                        <!-- control values: count and sum -->
      <CtrlSum>98.50</CtrlSum>
      <InitgPty><Nm>Example Pay AG</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>                                      <!-- B: one debit account, one date -->
      <PmtInfId>PAYOUTS-2026-12-14-CHF</PmtInfId>
      <PmtMtd>TRF</PmtMtd>                        <!-- credit transfer -->
      <ReqdExctnDt><Dt>2026-12-15</Dt></ReqdExctnDt>
      <Dbtr><Nm>Example Pay AG</Nm></Dbtr>        <!-- debtor: who pays -->
      <DbtrAcct><Id><IBAN>CH9300762011623852957</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><ClrSysMmbId><ClrSysId><Cd>CHBCC</Cd></ClrSysId>
        <MmbId>762</MmbId></ClrSysMmbId></FinInstnId></DbtrAgt>
      <CdtTrfTxInf>                               <!-- C: one payment, repeated -->
        <PmtId>
          <InstrId>1</InstrId>
          <EndToEndId>PAYOUT-0042</EndToEndId>    <!-- our payout ID -->
        </PmtId>
        <Amt><InstdAmt Ccy="CHF">98.50</InstdAmt></Amt>
        <Cdtr>                                    <!-- creditor: who receives -->
          <Nm>Beispiel Shop GmbH</Nm>
          <PstlAdr><StrtNm>Marktgasse</StrtNm><BldgNb>28</BldgNb>
            <PstCd>3011</PstCd><TwnNm>Bern</TwnNm><Ctry>CH</Ctry></PstlAdr>
        </Cdtr>
        <CdtrAcct><Id><IBAN>CH5604835012345678009</IBAN></Id></CdtrAcct>
      </CdtTrfTxInf>
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
```

The tag names are abbreviations: `Dbtr` = debtor, `Cdtr` = creditor, `Agt` = agent (the bank), `Acct` = account, `Amt` = amount, `Ccy` = currency, `Nm` = name. Once you know ten of them, you can read most messages.

There are three levels, A, B and C, and each has its own identifier. They answer different questions:

| Identifier | Level | Use |
|---|---|---|
| `MsgId` | The whole file | Protection against uploading the same file twice. Swiss banks typically refuse a `MsgId` that they have already seen in the last months |
| `PmtInfId` | One group with the same debit account and date | Finding the group in the pain.002 |
| `EndToEndId` | One payment | Travels to the receiver and appears in the statements |

The rule for a retry follows from this table. If the upload times out, send the **same file with the same `MsgId`** again. If you generate a new file with a new `MsgId`, the bank sees new orders and may pay everybody twice. If the first upload did arrive, the bank rejects the repetition as a duplicate. That is good news: now you know the outcome. So store the generated file before you send it, exactly like an idempotency key.

The reply, pain.002, contains a status per file, group or payment: for example `ACCP` (accepted), `RJCT` (rejected) with a reason code, or `PART` (partially accepted: some payments failed). Your code must handle `PART`: book the good ones, and put the rejected ones in a queue for a person.

### 2.4 Versions and addresses

> ⚠️ **Versioning is real work.** Swiss banks accepted the 2009 and 2019 versions of the messages side by side until November 2026. Since then only the 2019 version (`pain.001.001.09`, `camt.053.001.08`) is part of the Swiss Payment Standards.

**Unstructured postal addresses** are ending too. Before, an address could be two free text lines. The Swiss guideline for payment orders now offers only forms in which at least the town (`TwnNm`) and the country (`Ctry`) have their own fields. The reason is automatic checking: a computer that screens payments against sanctions lists cannot reliably find the country in free text. A **hybrid address** has town and country as fields and up to two free lines; banks may offer it. The old Swiss direct debit procedures (LSV+/BDD) keep the old address format until they end in September 2028. The dates depend on the rail. Swift and the European Payments Council postponed the end of free text in the summer of 2026, and SIX then took the change between the Swiss banks out of its November release; no new dates were found. For orders from customers, each bank decides when it refuses the old form. So write the new form, and expect to meet the old one.

For an engineer this is a data migration, not an XML change. If the customer table has one column `address`, somebody must split 200,000 rows into street, number, postcode, town and country, and handle those that don't split. Banks may also offer formats outside the standard. So an integration must know which version and rules a given bank expects: "we support ISO 20022" never means one format.

### A camt.053 entry, trimmed

The statement contains one `Ntry` (entry) per booking on the account. The example has two: an incoming payment with a QR reference, and one debit for two payouts. The second is a **batch booking**: one entry on the account, several transactions inside (`TxDtls`).

```python
STATEMENT = """<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
  <Ntry>
    <Amt Ccy="CHF">1250.00</Amt>
    <CdtDbtInd>CRDT</CdtDbtInd>                 <!-- credit: money came in -->
    <Sts><Cd>BOOK</Cd></Sts>                     <!-- booked, not pending -->
    <BookgDt><Dt>2026-12-15</Dt></BookgDt>
    <ValDt><Dt>2026-12-15</Dt></ValDt>           <!-- value date: counts for interest -->
    <NtryDtls><TxDtls>
      <Refs><EndToEndId>NOTPROVIDED</EndToEndId></Refs>
      <Amt Ccy="CHF">1250.00</Amt>
      <RmtInf><Strd><CdtrRefInf>                 <!-- remittance info: why it was paid -->
        <Ref>210000000003139471430009017</Ref>
      </CdtrRefInf></Strd></RmtInf>
    </TxDtls></NtryDtls>
  </Ntry>
  <Ntry>
    <Amt Ccy="CHF">148.50</Amt>
    <CdtDbtInd>DBIT</CdtDbtInd>                 <!-- debit: money went out -->
    <Sts><Cd>BOOK</Cd></Sts>
    <BookgDt><Dt>2026-12-15</Dt></BookgDt>
    <NtryDtls>
      <TxDtls><Refs><EndToEndId>PAYOUT-0042</EndToEndId></Refs><Amt Ccy="CHF">98.50</Amt></TxDtls>
      <TxDtls><Refs><EndToEndId>PAYOUT-0043</EndToEndId></Refs><Amt Ccy="CHF">50.00</Amt></TxDtls>
    </NtryDtls>
  </Ntry>
</Stmt></BkToCstmrStmt></Document>"""
```

The parser returns one row per *transaction*, not per entry. If it returned only the entry, both payouts would disappear behind the sum of 148.50.

```python
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from decimal import Decimal


def local(el: ET.Element) -> str:
    """Tag name without the namespace, which changes with every version."""
    return el.tag.rsplit("}", 1)[-1]


def find(el: ET.Element, *path: str) -> ET.Element | None:
    current: ET.Element | None = el
    for name in path:
        if current is None:
            return None
        current = next((child for child in current if local(child) == name), None)
    return current


def text(el: ET.Element, *path: str) -> str | None:
    found = find(el, *path)
    return found.text if found is not None else None


def camt053_entries(xml_text: str) -> Iterator[dict[str, str | Decimal | None]]:
    """Yield one row per booked transaction of a camt.053 statement."""
    root = ET.fromstring(xml_text)
    for entry in (e for e in root.iter() if local(e) == "Ntry"):
        if text(entry, "Sts", "Cd") in ("PDNG", "INFO"):
            continue                                          # pending or information only: not booked
        details = [e for e in entry.iter() if local(e) == "TxDtls"] or [entry]
        for tx in details:
            amount = find(tx, "Amt")
            if amount is None:
                if len(details) > 1:
                    raise ValueError("batch without single amounts: use camt.054")
                amount = find(entry, "Amt")
            assert amount is not None and amount.text is not None
            yield {
                "amount": Decimal(amount.text),               # Decimal, never float
                "currency": amount.get("Ccy"),
                "direction": text(entry, "CdtDbtInd"),        # CRDT / DBIT
                "booked": text(entry, "BookgDt", "Dt"),
                "end_to_end_id": text(tx, "Refs", "EndToEndId"),
                "reference": text(tx, "RmtInf", "Strd", "CdtrRefInf", "Ref"),
            }


for row in camt053_entries(STATEMENT):
    print(row["direction"], row["amount"], row["currency"], row["end_to_end_id"], row["reference"])
```

Output:

```text
CRDT 1250.00 CHF NOTPROVIDED 210000000003139471430009017
DBIT 98.50 CHF PAYOUT-0042 None
DBIT 50.00 CHF PAYOUT-0043 None
```

Now matching is a lookup. The first row belongs to the invoice with that QR reference. The other two rows belong to our payouts 42 and 43.

`NOTPROVIDED` is what the standard puts in when the payer gave no `EndToEndId`. It isn't an identifier: never use it as a key. The invoice reference does the job for incoming money, and the `EndToEndId` does it for money that *you* send.

Two production notes. Bank files come from outside, so parse them with a library such as `defusedxml`. It refuses XML entities, a kind of macro with which a tiny file can expand to gigabytes in memory. And check completeness: a statement carries an opening and a closing balance, and opening + credits − debits must equal closing. If not, an entry is missing or was read twice.

> 💡 **The key reconciliation field:** the **EndToEndId** you set in your pain.001 travels all the way through and comes back in the camt.053. If you generate it deterministically from your own payout ID, matching becomes a join instead of a fuzzy search. **That's an idempotency key that crosses organisations.** One limit: it makes a duplicate *visible*. Whether the bank *refuses* a second payment with the same EndToEndId depends on the bank, so the protection stays in your own system and in the `MsgId`.

### 2.5 The section in one minute

pain is customer to bank, pacs is bank to bank, camt is bank to customer. You send a pain.001, get a pain.002 with accepted or rejected, and read the camt.053 in the evening; camt.054 gives the details of batch bookings. `MsgId` identifies the file, `EndToEndId` the payment. After a timeout, repeat the same file with the same `MsgId`. Since November 2026 only the 2019 versions are standard in Switzerland. For addresses the guideline wants town and country in their own fields, and each bank decides when it refuses free text.

---

## 3. The QR-bill

### 3.1 The problem: which invoice was this?

A health insurer sends 500,000 invoices a month. 500,000 payments arrive. If customers type "Dec premium, thanks" into a text field, somebody has to read it. The insurer needs a **structured reference**: a number printed on the invoice that comes back unchanged with the payment.

Since October 2022 the **QR-bill** is the only Swiss payment slip. It has a receipt and a payment part with a **Swiss QR Code**, a QR code with the Swiss cross in the middle. The customer scans it with the banking app, and all fields are filled in.

### 3.2 What is inside the code

The QR code contains plain text, one field per line in a fixed order. There are no field names, so an empty field must still be an empty line.

```text
SPC                          type: Swiss Payments Code
0200                         version 2
1                            character set: UTF-8
CH4431999123000889012        account of the creditor (a QR-IBAN)
S                            address type S = structured
Beispiel Handwerk GmbH       creditor name
Marktgasse                   street
28                           building number
3011                         postcode
Bern                         town
CH                           country
(7 empty lines)              ultimate creditor: reserved
1250.00                      amount (may be empty, for example for donations)
CHF                          currency: CHF or EUR
S                            debtor, same 7 fields as the creditor
...
QRR                          reference type
210000000003139471430009017  reference
                             free message (empty here)
EPD                          end of payment data
```

The reference type is `QRR` (QR reference), `SCOR` (creditor reference) or `NON` (no reference). Until November 2025 there was a second address type `K` with free lines. New bills must use `S`. Old ones were tolerated for a transition period without a common end date: UBS named 30 September 2026, PostFinance 21 November 2026. If your software still prints `K`, expect your customers' banks to reject the payments.

### 3.3 The pairing rule

There are two kinds of account number, and each allows only certain references:

| Account type | Allowed reference | Use |
|---|---|---|
| **QR-IBAN**: an IBAN whose institution ID (QR-IID) is in the range **30000–31999**. **Only for CHF** | **QR reference (QRR)**: 27 digits, not only zeros, the last one a check digit | Automatic matching for billers; the successor of the old orange slip's reference |
| **Normal IBAN**, for CHF and EUR | **Creditor Reference (SCOR, ISO 11649)**, which starts with `RF`, or **no reference** | A reference that also works internationally |

**A QR-IBAN must be used with a QR reference, and a QR reference only with a QR-IBAN.** A QR-IBAN is a second number for the same bank account. Its special institution ID tells the bank: "payments to this number must carry a QR reference". So a Swiss payment order without one is refused at the entry, not found weeks later in the accounting department. (A payment from abroad can still arrive without it. The Swiss business rules recommend that the bank credits it as an ordinary entry.)

**The currency is part of the rule.** Until guideline 2.3, a QR-IBAN was also allowed for bills in euros. Guideline 2.4, valid since 14 November 2026, allows QR-IBAN and QR reference only in francs, because euroSIC ends. A new euro bill uses a normal IBAN with an `RF` reference or none. Version 2.3 stays valid until November 2027, so your reader may still meet the old pair, but your software shouldn't issue it.

Checking this pair is a classic interview-style exercise for Swiss fintechs.

### Validating references — runnable

A **check digit** is calculated from the other digits. If somebody mistypes one digit, the calculation gives a different result, and the error is found before any money moves.

**The QR reference** uses a *recursive modulo 10* method. You go through the digits with a carry that starts at 0. For each digit, add it to the carry, take the last digit of the sum, and look up the new carry in a fixed table. At the end, the check digit is 10 minus the carry (10 becomes 0). For the digits `210`:

```text
position in table   0 1 2 3 4 5 6 7 8 9
table               0 9 4 6 8 2 7 1 3 5

digit 2:  carry 0 + 2 = 2  -> table[2] = 4
digit 1:  carry 4 + 1 = 5  -> table[5] = 2
digit 0:  carry 2 + 0 = 2  -> table[2] = 4
check digit = 10 - 4 = 6                       so the full number is 2106
```

**The creditor reference** uses *modulo 97*, like the IBAN. Move the first four characters to the end, replace letters by numbers (A = 10, B = 11, … Z = 35), and read the result as one big integer. It is valid if the remainder of the division by 97 is 1.

```python
TABLE = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5]          # recursive modulo-10 table (SIX spec)


def mod10_recursive(digits: str) -> int:
    carry = 0
    for d in digits:
        carry = TABLE[(carry + int(d)) % 10]
    return (10 - carry) % 10


def is_valid_qr_reference(ref: str) -> bool:
    ref = ref.replace(" ", "")
    return (len(ref) == 27 and ref.isascii() and ref.isdigit() and ref.strip("0") != ""
            and mod10_recursive(ref[:26]) == int(ref[26]))


def mod97_ok(value: str) -> bool:
    """Shared by IBAN and ISO 11649: first 4 chars to the end, letters to numbers, mod 97 == 1."""
    rearranged = value[4:] + value[:4]
    return int("".join(str(int(c, 36)) for c in rearranged)) % 97 == 1


def is_valid_creditor_reference(ref: str) -> bool:
    r = ref.replace(" ", "").upper()
    return r.startswith("RF") and 5 <= len(r) <= 25 and r.isascii() and r.isalnum() and mod97_ok(r)


def is_valid_swiss_iban(iban: str) -> bool:
    i = iban.replace(" ", "").upper()
    return (i[:2] in ("CH", "LI") and len(i) == 21 and i.isascii() and i.isalnum()
            and i[2:9].isdigit() and mod97_ok(i))


def is_qr_iban(iban: str) -> bool:
    i = iban.replace(" ", "").upper()
    return is_valid_swiss_iban(i) and 30000 <= int(i[4:9]) <= 31999


def pairing_error(iban: str, ref_type: str, ref: str, currency: str = "CHF") -> str | None:
    """Check for a bill that we issue, by guideline 2.4."""
    if not is_valid_swiss_iban(iban):
        return "invalid IBAN"
    if is_qr_iban(iban) != (ref_type == "QRR"):
        return "QR-IBAN and QR reference must be used together"
    if ref_type == "QRR" and currency != "CHF":
        return "QR-IBAN and QR reference only for CHF"
    if ref_type == "QRR" and not is_valid_qr_reference(ref):
        return "invalid QR reference"
    if ref_type == "SCOR" and not is_valid_creditor_reference(ref):
        return "invalid creditor reference"
    if ref_type == "NON" and ref:
        return "reference given, but type is NON"
    return None


print(is_valid_qr_reference("21 00000 00003 13947 14300 09017"))    # SIX example
print(is_valid_qr_reference("21 00000 00003 13947 14300 09018"))    # wrong check digit
print(is_valid_creditor_reference("RF18 5390 0754 7034"))            # ISO 11649 example
print(is_qr_iban("CH44 3199 9123 0008 8901 2"))                      # institution ID 31999
print(pairing_error("CH44 3199 9123 0008 8901 2", "SCOR", "RF18 5390 0754 7034"))
print(pairing_error("CH93 0076 2011 6238 5295 7", "SCOR", "RF18 5390 0754 7034"))
print(pairing_error("CH44 3199 9123 0008 8901 2", "QRR", "21 00000 00003 13947 14300 09017", "EUR"))
```

Output:

```text
True
False
True
True
QR-IBAN and QR reference must be used together
None
QR-IBAN and QR reference only for CHF
```

The fifth line is the mistake from the rule above: both values are valid alone, but not together. The sixth line is `None`, meaning "no error". The last line is the euro rule of guideline 2.4: the pair is right, the currency isn't.

`int(c, 36)` converts a character as a base-36 digit, which gives exactly A = 10 to Z = 35. In production you may prefer a maintained library such as `python-stdnum`; in an interview you should be able to write it.

> 🎯 "The QR reference uses a recursive modulo-10 check digit and the creditor reference uses ISO 7064 mod 97, the same family as IBAN checks. The reason they exist is the same as an idempotency key: a structured reference that survives the whole journey lets the biller match a payment to an invoice automatically instead of by a human reading a free-text field."

### 3.4 The section in one minute

A QR-bill carries the creditor's account, structured addresses, amount, currency and a reference as lines of text in a QR code. QR-IBAN (institution ID 30000–31999) goes with the 27-digit QR reference and only with francs, a normal IBAN with an `RF` reference or none. Validate the check digits and the pairing before you create a payment. The reference comes back in the camt.053 or camt.054 and makes matching automatic.

```quiz
Q: A supplier sends you a QR-bill with a QR-IBAN and an "RF…" creditor reference. What's wrong?
- [x] A QR-IBAN may only be used with a 27-digit QR reference, not an RF creditor reference
- [ ] Nothing — any IBAN can carry any reference
- [ ] RF references are only valid for EUR payments
- [ ] QR-IBANs cannot carry a reference at all
> The rule is strict both ways: QR-IBAN ↔ QR reference (QRR), in CHF only; normal IBAN ↔ SCOR (RF) or no reference, in CHF or EUR. A mismatched pair should be rejected at validation, before the payment is created.

Q: Why should your pain.001 EndToEndId be derived deterministically from your internal payout ID?
- [ ] ISO 20022 requires it to be numeric
- [x] It comes back unchanged in the camt.053/054, so reconciliation becomes an exact join instead of fuzzy matching — and retries can't create a second identity
- [ ] Banks reject random identifiers
- [ ] It is used to compute the QR reference check digit
> The EndToEndId travels end to end and is returned in statements. Deterministic IDs make matching exact and make a retried submission recognisable as the same payment — an idempotency key that crosses organisations.
```

---

## 4. Instant payments — what changes for software

### 4.1 From "tomorrow" to "ten seconds"

A classic transfer that you enter on Friday evening may arrive on Monday, because the banks process orders on business days. An instant payment through SIC arrives within about ten seconds, on Sunday at 3 a.m. as well.

```text
0.0 s   Alice confirms in the app
        bank A: balance? limits? fraud check? sanctions screening?   -> all in real time
        bank A -> SIC: reserves the amount and asks bank B
        bank B: does the account exist? accept or reject
        SIC settles, both banks are informed
< 10 s  the craftsman has the money, final. Or Alice sees a rejection
```

Simplification: the real protocol between the banks and SIC has more messages and timeouts.

### 4.2 What it means for a backend

| Topic | Batch payment | Instant payment |
|---|---|---|
| Correction | Often possible until the cut-off | None: **irrevocable** once settled |
| Fraud checks | Can run for hours, people can look at cases | Must decide in a fraction of a second, before sending |
| Maintenance | At night or on Sunday | No free window: rolling deployments, database changes without downtime |
| Money needed | Known in the evening, planned for the day | The account must have enough balance also at night and on weekends |
| Errors | A rejection file the next morning | An immediate answer, or a timeout with an unknown outcome |

Three consequences:

- **The checks move before the send.** Validation, limits and fraud scoring decide in real time. In the euro area, banks must also offer a **verification of payee**: before the payment they compare the entered name with the name of the IBAN's owner. Don't assume that a Swiss bank offers it; ask.
- **The unknown outcome is back.** If you call the bank's API and the connection breaks, the money may be gone, for ever. You query the status by your own ID, and never send again with a new one. It is the logic of `domain/01_card_payments.md` §10b, but without the safety net of a chargeback or a void.
- **Operations are 24/7.** "The nightly job will fix it" no longer works. Reconciliation runs continuously, and somebody must be on call.

A payer still has reasons to use the normal transfer: monthly salaries or 300 supplier payments don't need seconds, and an order that is still in the queue can be stopped. Also, *receiving* is mandatory for the banks, *offering the sending* is not, and prices differ.

### 4.3 The section in one minute

SIC settles instant CHF payments in seconds, all day, every day, and they can't be taken back. So validation and fraud checks move before the send, batch windows disappear, liquidity is needed at all hours, and a timeout must be resolved by a status query, not by a second payment.

---

## 5. Regulation — what an engineer needs to know

You don't need to be a lawyer. You need to know four sources of rules, what each one protects, and which engineering tasks it creates.

| Source | Protects | Typical engineering task |
|---|---|---|
| FINMA supervision | Customers' money and the stability of the financial system | Resilience tests, outsourcing control, incident reports |
| Data protection (nFADP) | The person behind the data | Deletion, information requests, records of processing |
| Banking secrecy | The bank–client relationship | Access control, masked logs, synthetic test data |
| Anti-money laundering | Society, against crime | Identity checks, transaction monitoring, audit trail |

### FINMA

The **Swiss Financial Market Supervisory Authority (FINMA)** supervises banks, insurers, securities firms and asset managers. It publishes its expectations in **circulars**, documents that explain how it applies the law.

| Topic | What it means in practice |
|---|---|
| **Fintech licence** (since 2019, sometimes called a "banking licence light") | A company may accept deposits from the public up to CHF 100 million. It may not lend or invest them, and may not pay interest on them. The Federal Council has proposed to replace it with a new licence for payment institutions without this limit; at the time of checking, this was not yet law |
| **Operational risk and resilience** (Circular 2023/1 for banks, in force since 2024, all transition periods over since 1 January 2026) | Management of IT risk, cyber risk, critical data and business continuity, and **operational resilience** |
| **Outsourcing** (Circular 2018/3) | Using a cloud or another provider for a significant function needs a risk analysis, a contract with audit rights, an inventory, and an exit plan. The bank stays responsible |

**Operational resilience** is the ability to keep the critical functions running during a severe disruption. In the terms of the circular, a bank identifies its **critical functions** (for example, "customers can make payments"), sets a **tolerance for disruption** for each (for example, "at most four hours, at most 0.1 % of data to repair"; the numbers are an example), and tests that it stays inside.

You know these ideas under other names:

| FINMA language | Engineering language |
|---|---|
| Critical function | A user journey with an SLO (service level objective, a measurable target) and an error budget (how much failure the target still allows) |
| Tolerance for disruption | Maximum downtime (RTO, recovery time objective) and maximum data loss (RPO, recovery point objective) |
| Inventory of critical processes and dependencies | Service catalogue, dependency map |
| Scenario tests | Restore tests, failover drills, chaos experiments |
| Evidence | Dated reports of those tests with results and follow-up tasks |

Incidents have deadlines too. FINMA expects a first report of a significant cyber attack within 24 hours of its discovery and a full report within 72 hours. These hours count on official bank working days only, except for attacks of the level *severe*. The National Cyber Security Centre has its own 24-hour duty for critical infrastructure (S7.8). For the on-call engineer this means: write down times and facts from the first minute, and know who to call.

> 🎯 "For a regulated firm, operational resilience isn't a nice-to-have — FINMA expects you to know your critical functions, their tolerance for disruption, and to test that you stay within it. That's SLOs, error budgets, disaster-recovery drills and chaos testing, written down and evidenced. It's the same engineering discipline, with an auditor reading the results."

### Data protection — the revised FADP (nFADP)

The **revised Federal Act on Data Protection** (FADP; in German *DSG*; the "n" stands for "new") has applied since **1 September 2023**. It protects **personal data**: all information about an identified or identifiable person. An IBAN, a customer number and an IP address usually count. The supervisor is the **FDPIC**, the Federal Data Protection and Information Commissioner.

What it asks from a system:

- **Privacy by design and by default.** Collect only what the purpose needs. The setting that shares least is the default.
- **Records of processing activities.** A list of which data you process, why, for how long, and who receives it. A maintained data catalogue is most of this work.
- **Data protection impact assessment.** A written risk analysis before a high-risk processing starts, for example large-scale profiling.
- **Information requests.** A person may ask what you store about them; the answer is normally due within 30 days. If the data is spread over twelve services without a common customer ID, you can't answer in time.
- **Deletion** when the purpose has ended. This meets other laws: business records must be kept for ten years. The usual design keeps the booking and removes or pseudonymises what the booking doesn't need.
- **Breach notification** to the FDPIC as soon as possible when a breach is likely to create a high risk for the persons.
- **Transfers abroad** only to countries with adequate protection according to the Federal Council's list, or with safeguards such as standard contractual clauses. Remote access from abroad counts as a transfer, so a support team in another country is a data transfer even if the database is in Zurich.

Compared with the GDPR of the EU:

| | nFADP | GDPR |
|---|---|---|
| Fines | Up to **CHF 250,000**, against the **responsible individual**, for intentional breaches of certain duties | Up to EUR 20 million or 4 % of worldwide turnover, against the company |
| Breach notification | "As soon as possible", if the risk is high | Within 72 hours, unless a risk is unlikely |
| Legal basis for processing | Private companies need a justification only when they violate the person's rights | Every processing needs a legal basis |

⚠️ The first row is why Swiss managers take the subject personally. A Swiss company that offers services to people in the EU must follow both laws.

### Banking secrecy

Disclosing client information is a **criminal offence** under Article 47 of the Banking Act. It applies to the bank's employees and also to its agents, so to contractors and software suppliers. The protected information is called **CID (client-identifying data)**: names, addresses, account numbers, and every combination that reveals who the client is. That somebody *is* a client is already secret.

Consequences in daily work:

| Situation | Usual rule |
|---|---|
| Log line | Internal technical ID, never the name or the IBAN |
| Support ticket, chat, screenshot | No CID; a link into the system that checks access rights |
| Test environment | Synthetic or anonymised data, no copy of production |
| Access for developers | None by default. In an emergency, temporary access with approval and a record ("break glass") |
| Teams or providers abroad | CID is masked, or access is only possible from Switzerland |
| External AI assistants | No CID in a prompt; only tools that the bank has approved |

### Anti-money laundering

The **Anti-Money Laundering Act (AMLA)** applies to banks and also to many payment companies (S7.5 says to which). **Money laundering** means moving money from crime through normal accounts until its origin is hidden. The law requires:

1. **Know your customer (KYC).** Identify the customer and the **beneficial owner**, the person who really controls the money.
2. **Transaction monitoring.** Find unusual behaviour, for example ten payments just below a limit within one day.
3. **Reporting.** Suspicions go to MROS, the Money Laundering Reporting Office Switzerland. The customer must not be told.
4. **Documentation.** Decisions must be explainable years later.

In software these become pipelines with rules and scores, a case management tool for analysts, and an audit trail that stores *which version of which rule* produced an alert. This is where **regtech** (technology for regulatory duties) lives, the legal-adjacent work mentioned in the career chapter. A practical point: "the customer must not be told" means that your API must not return "blocked: money laundering suspicion". It returns a neutral status.

### 5.1 The section in one minute

FINMA wants critical functions, tolerances and tested evidence. The nFADP wants minimal data, records, answers to information requests, and quick breach notification, and it fines individuals. Banking secrecy makes the disclosure of client data a crime, so CID stays out of logs, tickets and test systems. The AML rules require identity checks, monitoring and explainable decisions.

```quiz
Q: Under the Swiss nFADP, who is primarily exposed to fines of up to CHF 250,000?
- [ ] The company, as a percentage of global turnover
- [x] The responsible individuals who intentionally breach certain obligations
- [ ] Only the data protection officer
- [ ] Nobody — the nFADP has no fines
> Unlike the GDPR's turnover-based fines on companies, the nFADP's criminal fines target the responsible individuals. That's one reason Swiss managers treat data-protection decisions personally.

Q: Which FINMA expectation maps most directly onto SLOs, DR drills and chaos testing?
- [ ] The fintech licence deposit limit
- [x] Operational resilience: identifying critical functions and proving they stay within disruption tolerances
- [ ] Banking secrecy under Art. 47
- [ ] The QR-bill reference rules
> FINMA's operational risk and resilience circular expects firms to know their critical functions and to test that they remain deliverable through severe disruption — evidenced by exactly the practices you'd use as an SRE.
```

---

## 6. Cloud and data residency

### 6.1 The question behind the question

"May a Swiss bank use AWS?" Yes: no Swiss law forbids it, and many do. The real questions are the ones from §5: where is client data, who can read it, and can the bank prove it?

**Data residency** answers the first one: data is stored and processed in a defined country. All three major clouds have **Swiss regions** (a region is a group of data centres in one area):

| Provider | Region |
|---|---|
| AWS | **eu-central-2** (Zurich) |
| Azure | **Switzerland North** (Zurich) |
| Google Cloud | **europe-west6** (Zurich) |

Residency alone is not enough. An administrator abroad can read data in Zurich, and a foreign court can order a foreign provider to hand data over. So banks add technical controls.

### 6.2 Who holds the keys

Stored data ("data at rest") is encrypted. The question is who can use the key. Two terms first: an **HSM (hardware security module)** is a tamper-resistant device that uses keys but never reveals them, and a **KMS (key management service)** is the cloud's service in front of such devices.

| Model | Where the key lives | Can the provider technically decrypt? |
|---|---|---|
| Provider-managed key | In the provider's KMS, managed by the provider | Yes |
| Customer-managed key | In the provider's KMS; the customer sets the rules and can disable the key | Its service does it on the customer's instruction; every use is logged |
| **BYOK** (bring your own key) | The customer creates the key and imports it into the provider's KMS | Same as above: the key is then in the KMS |
| **HYOK** (hold your own key) / external key store | In the customer's own HSM; the cloud asks for each operation | Not without the customer's system |

The last row gives the most control and has a price: if the customer's HSM is unreachable, the data in the cloud is unreadable. That is a new critical dependency. And even then, data is in clear text in memory while an application processes it. Key models protect stored data, not a compromised application.

### 6.3 A typical set-up

- Client data only in a Swiss region, including **backups, logs and replicas**. These three are the usual leaks: a log service or a backup copy in another region. A policy at the organisation level blocks other regions.
- Customer-managed or external keys, with separate rights for "administers the key" and "uses the key".
- CID separated from analytics and support tools: these get pseudonyms, and the table that maps a pseudonym to a person stays in the protected zone.
- Audit and access rights in the contract, and a tested exit plan (FINMA Circular 2018/3).

One consequence for architecture: the obvious disaster-recovery plan, a copy in Frankfurt, may be forbidden. Then the second site must be in Switzerland too, for example in several availability zones (separate data centres in one region) plus an encrypted backup at a second Swiss location.

> 💡 Your AWS experience transfers directly. The Swiss twist is mostly *where* (Zurich region), *who holds the keys* (the customer) and *what may leave* (not client-identifying data). Check early that the services you want are available in the Zurich region; new ones often arrive later there.

---

## 7. Small Swiss details that show you've done your homework

- **ISO 4217:** CHF is numeric code **756**. One franc has 100 centimes (*Rappen* in German).
- **Cash rounding:** the smallest coin is 5 centimes, so cash totals round to **0.05 CHF**. Card and bank payments are exact to the centime. A `Money` type for Swiss retail needs an explicit cash-rounding operation, not a hidden one.
- **Several languages:** addresses, names and invoices come in German, French and Italian. Store text as Unicode. Sorting needs the right **collation**, the language-dependent order: by plain code points, "Äschi" comes after "Zürich". Swiss German spelling uses `ss` and no `ß`, so "Strasse" is correct.
- **IBANs:** Swiss IBANs have 21 characters: `CH`, 2 check digits, a 5-digit institution ID, and a 12-character account number.
- **Number format:** amounts are often written `1'250.00`, with an apostrophe. A parser that expects a comma fails.

The rounding rule in code, with amounts in centimes:

```python
def round_cash(centimes: int) -> int:
    """Round a non-negative amount to the nearest 5 centimes."""
    return (centimes + 2) // 5 * 5


for amount in (4250, 4252, 4253, 4257, 4258):
    print(amount, "->", round_cash(amount))
```

Output:

```text
4250 -> 4250
4252 -> 4250
4253 -> 4255
4257 -> 4255
4258 -> 4260
```

Round the *total*, once, and only when the customer pays cash. The difference of up to 2 centimes needs its own ledger account, `cash_rounding`, or the books won't balance.

---

## 8. How to use this in an interview

You won't be asked to recite pain.001 versions. You'll be asked a system-design or experience question, and these details let you **anchor the answer in their world**:

> "For reconciliation I'd ingest the bank's camt.053 end-of-day statements — and camt.054 for the detail of batch bookings — and match on the EndToEndId we set in our pain.001 payouts, because it comes back unchanged. That makes matching an exact join; only the residue goes to fuzzy matching and a human queue."

> "With SIC instant payments the 'we'll fix it in the nightly batch' safety net disappears, so validation and fraud checks have to move in front of the send, and the system has to be operable 24/7."

A third one, for design questions at a bank:

> "Before I choose services, I'd ask which data is client-identifying, whether it may leave Switzerland, and who has to hold the keys. That decides the region, the logging and the disaster-recovery site, so I'd rather know it first."

Use one or two of these details per answer, where they change the design. A list of abbreviations sounds learned by heart. If the interviewer goes deeper than you know, say so: "I know the message flow from preparation, I haven't operated an interbank connection." In this field, precise limits are a good sign.

---

## Self-check

1. What are SIC, euroSIC and SIC5, and who operates them for whom?
2. pain vs pacs vs camt — who talks to whom in each?
3. Which message is the end-of-day statement, and which gives batch-booking details?
4. Why is a deterministic EndToEndId valuable?
5. QR-IBAN vs normal IBAN — which references go with which, and how do you recognise a QR-IBAN?
6. Implement the QR-reference check digit from memory.
7. Name two things instant payments change for backend design.
8. What does FINMA's operational-resilience expectation mean in engineering terms?
9. Three Swiss specifics of the nFADP.
10. What does banking secrecy imply for logs, tickets and test data?
11. Which cloud regions serve Switzerland, and what do banks typically demand on top?
12. The upload of a pain.001 file times out. What do you do, and what must you not do?
13. What is the difference between RTGS and net settlement?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** SIC is the real-time gross settlement system for francs between banks; euroSIC is the corresponding system for euros, which ends on 31 December 2027. SIC5 is the newer technical platform, on which the instant payment service started. SIX operates SIC on behalf of the Swiss National Bank.

**2.** pain: customer and bank (orders and their status). pacs: bank and bank. camt: bank to customer (reports, statements, notifications).

**3.** camt.053 is the end-of-day statement. camt.054 gives the details of batch bookings and single credits or debits. camt.052 is the report during the day.

**4.** It comes back unchanged in the statement, so matching a booking to your payout is an exact lookup. Because it is derived from the payout ID, a retry has the same ID and a duplicate becomes visible. Whether the bank refuses the duplicate depends on the bank.

**5.** QR-IBAN with the 27-digit QR reference, always together, and only for CHF since guideline 2.4. Normal IBAN with an `RF` creditor reference or no reference. A QR-IBAN has an institution ID (characters 5 to 9) between 30000 and 31999.

**6.** Start with carry 0. For each of the 26 digits: `carry = TABLE[(carry + digit) % 10]` with the table `0 9 4 6 8 2 7 1 3 5`. The check digit is `(10 - carry) % 10`. Test it with `210000000003139471430009017`, which ends in 7.

**7.** Payments are final in seconds, so validation and fraud checks must happen before the send. The system runs 24/7, so there is no maintenance window or nightly correction. Also: a timeout must be resolved by a status query, and liquidity is needed at all hours.

**8.** Identify the critical functions, define the maximum tolerable disruption for each, know their dependencies, test severe scenarios, and keep the evidence. In our words: SLOs, RTO and RPO, a dependency map, restore and failover drills, dated reports.

**9.** Fines up to CHF 250,000 are directed at responsible individuals. Breaches with a likely high risk go to the FDPIC as soon as possible, without a fixed 72 hours. Transfers abroad depend on the Federal Council's list of countries or on safeguards. It has applied since 1 September 2023.

**10.** No client-identifying data in logs or tickets, only internal IDs. Test systems use synthetic or anonymised data. Access is given by need, limited in time and recorded, and it covers contractors and teams abroad too.

**11.** AWS eu-central-2, Azure Switzerland North, Google Cloud europe-west6, all around Zurich. On top: backups and logs in Switzerland too, control over the encryption keys, separation of client-identifying data, audit rights, and an exit plan.

**12.** The outcome is unknown. Check whether the bank has a pain.002 or a status for the file, or send the *same stored file* with the same `MsgId` again. Never generate a new file with a new `MsgId`: the bank could execute all payments twice.

**13.** RTGS moves the full amount of each payment immediately and finally, which needs liquidity but leaves no risk between banks. Net settlement collects payments and moves only the difference, which needs little liquidity but leaves a risk until the settlement.

</details>
