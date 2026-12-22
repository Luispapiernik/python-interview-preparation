# Swiss Payments, ISO 20022 and the Regulatory Frame

> **Why this chapter exists:** if you interview at TWINT, SIX, PostFinance, a Swiss bank, an insurer or a Swiss PSP, the engineers you meet live inside a specific landscape: SIC and instant payments, ISO 20022 messages, the QR-bill, FINMA supervision, Swiss data protection and banking secrecy. Knowing the vocabulary is a quiet but strong signal that you've prepared for *their* world. Nothing here was in the hub before.
>
> Checked November 2026. Regulatory details change — treat this as orientation, not legal advice.

---

## 1. The map

| Piece | What it is |
|---|---|
| **SNB** (Swiss National Bank) | Central bank; owns the interbank payment system's rules and liquidity |
| **SIX** (SIX Interbank Clearing) | Operates the payment infrastructure on the SNB's behalf; also publishes the **Swiss Payment Standards** |
| **SIC** (Swiss Interbank Clearing) | The real-time gross settlement (RTGS) system for **CHF** between banks |
| **euroSIC** | The equivalent for EUR payments between Swiss banks |
| **SIC5 / instant payments** | Instant CHF payments via SIC, 24/7, settled in seconds; launched **20 August 2024** for the largest banks, with other banks phased in by a deadline around the end of 2026 |
| **TWINT** | Swiss mobile payment app owned by a consortium of Swiss banks — P2P, in-store (QR), online |
| **QR-bill** | The Swiss invoice/payment slip with a QR code — replaced the old orange and red payment slips in 2022 |
| **eBill** | Electronic invoices delivered straight into customers' e-banking |
| **Debit / credit cards** | International schemes (Visa, Mastercard and their debit products), acquired by Worldline and others |

> 🎯 **Out loud:** "Domestic CHF interbank payments settle through SIC, the RTGS system SIX runs for the SNB, and since August 2024 SIC also carries instant payments. Retail payments are cards, TWINT for mobile, and the QR-bill for invoices — all of it speaking ISO 20022 between customers and banks."

---

## 2. ISO 20022 — the messages you'll see

**ISO 20022** is the global XML (and increasingly JSON) message standard for financial messaging. Switzerland implements it through the **Swiss Payment Standards** (SPS) published by SIX.

Message names follow `area.number.variant.version` — e.g. `pain.001.001.09`. The areas:

| Area | Meaning | Who talks |
|---|---|---|
| **pain** | Payments initiation | Customer ↔ bank |
| **pacs** | Payments clearing and settlement | Bank ↔ bank |
| **camt** | Cash management | Bank → customer (reports, statements) |

The ones a backend engineer meets:

| Message | Purpose | Your use |
|---|---|---|
| **pain.001** | Customer credit transfer initiation — "please pay these" | Paying suppliers, payouts to merchants |
| **pain.002** | Status report on a pain.001 | Was each payment accepted or rejected? |
| **pain.008** | Direct debit initiation | Collecting from customers |
| **pacs.008** | FI-to-FI customer credit transfer | Interbank (inside SIC, SIC5) |
| **camt.052** | Intraday account report | |
| **camt.053** | **End-of-day bank statement** | **The input to reconciliation** |
| **camt.054** | Debit/credit notification — details of batch bookings | Matching individual payments inside a batch |

> ⚠️ **Versioning is real work.** Swiss banks accepted the 2009 and 2019 pain.001 versions side by side during a coexistence period that ended in November 2026 (Swiss Payment Standards 2026). Since then the 2019 version (`pain.001.001.09`) is the standard, and **unstructured postal addresses are gone**: whenever an address is given, town and country must be structured fields (`TwnNm`, `Ctry`). Banks may still offer older formats outside the standard, so an integration must know which version and which Swiss-specific rules a given bank expects — "we support ISO 20022" never means one format.

### A camt.053 entry, trimmed

```xml
<Ntry>
  <Amt Ccy="CHF">1250.00</Amt>
  <CdtDbtInd>CRDT</CdtDbtInd>                    <!-- credit to our account -->
  <Sts><Cd>BOOK</Cd></Sts>                        <!-- booked, not pending -->
  <BookgDt><Dt>2026-11-13</Dt></BookgDt>
  <ValDt><Dt>2026-11-13</Dt></ValDt>
  <NtryDtls><TxDtls>
    <Refs><EndToEndId>PAYOUT-2026-11-13-0042</EndToEndId></Refs>
    <RmtInf><Strd><CdtrRefInf>
      <Ref>210000000003139471430009017</Ref>     <!-- QR reference -->
    </CdtrRefInf></Strd></RmtInf>
  </TxDtls></NtryDtls>
</Ntry>
```

```python
import xml.etree.ElementTree as ET
from decimal import Decimal

def camt053_entries(xml_text: str):
    """Yield (amount, currency, direction, booking_date, reference) from a camt.053 statement.
    Namespaces vary by version, so match on local names."""
    root = ET.fromstring(xml_text)
    local = lambda el: el.tag.rsplit("}", 1)[-1]
    def find(el, *path):
        for name in path:
            el = next((c for c in el if local(c) == name), None)
            if el is None:
                return None
        return el
    for ntry in (e for e in root.iter() if local(e) == "Ntry"):
        amt = find(ntry, "Amt")
        ref = next((e.text for e in ntry.iter() if local(e) == "Ref"), None)
        e2e = next((e.text for e in ntry.iter() if local(e) == "EndToEndId"), None)
        yield {
            "amount": Decimal(amt.text),                 # Decimal, never float
            "currency": amt.get("Ccy"),
            "direction": find(ntry, "CdtDbtInd").text,   # CRDT / DBIT
            "booked": find(ntry, "BookgDt", "Dt").text,
            "reference": ref or e2e,
        }
```

> 💡 **The key reconciliation fields:** the **EndToEndId** you set in your pain.001 travels all the way through and comes back in the camt.053. If you generate it deterministically from your own payout ID, matching becomes a join instead of a fuzzy search. **That's an idempotency key that crosses organisations.**

---

## 3. The QR-bill

Since **2022** the QR-bill is the only Swiss payment slip: a payment part and receipt with a **Swiss QR Code** (a QR code with the Swiss cross in the middle) carrying the creditor account, amount, currency (CHF or EUR), debtor and a reference.

There are **two account/reference combinations**, and the rule between them is strict:

| Account type | Allowed reference | Use |
|---|---|---|
| **QR-IBAN** — an IBAN whose institution ID (QR-IID) is in the range **30000–31999** | **QR reference (QRR)** — 27 digits, last one a check digit | Automated matching for billers (successor of the old ESR/ISR reference) |
| **Normal IBAN** | **Creditor Reference (SCOR, ISO 11649)** — starts with `RF`, or **no reference** | International-compatible reference |

**A QR-IBAN must be used with a QR reference, and a QR reference only with a QR-IBAN.** Validating that pairing is a classic interview-style exercise for Swiss fintechs.

### Validating references — runnable

```python
TABLE = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5]          # recursive modulo-10 table (SIX spec)

def mod10_recursive(digits: str) -> int:
    carry = 0
    for d in digits:
        carry = TABLE[(carry + int(d)) % 10]
    return (10 - carry) % 10

def is_valid_qr_reference(ref: str) -> bool:
    ref = ref.replace(" ", "")
    return len(ref) == 27 and ref.isdigit() and mod10_recursive(ref[:26]) == int(ref[26])

def is_valid_creditor_reference(ref: str) -> bool:
    """ISO 11649 'RF' reference: move the first 4 chars to the end, letters → numbers, mod 97 == 1."""
    r = ref.replace(" ", "").upper()
    if not (r.startswith("RF") and 5 <= len(r) <= 25 and r.isalnum()):
        return False
    rearranged = r[4:] + r[:4]
    return int("".join(str(int(c, 36)) for c in rearranged)) % 97 == 1

def is_qr_iban(iban: str) -> bool:
    iban = iban.replace(" ", "").upper()
    return iban[:2] in ("CH", "LI") and 30000 <= int(iban[4:9]) <= 31999

print(is_valid_qr_reference("21 00000 00003 13947 14300 09017"))   # True  (SIX example)
print(is_valid_qr_reference("21 00000 00003 13947 14300 09018"))   # False (bad check digit)
print(is_valid_creditor_reference("RF18 5390 0754 7034"))           # True  (ISO 11649 example)
print(is_qr_iban("CH44 3199 9123 0008 8901 2"))                     # True  (IID 31999)
```

> 🎯 "The QR reference uses a recursive modulo-10 check digit and the creditor reference uses ISO 7064 mod 97, the same family as IBAN checks. The reason they exist is the same as an idempotency key: a structured reference that survives the whole journey lets the biller match a payment to an invoice automatically instead of by a human reading a free-text field."

```quiz
Q: A supplier sends you a QR-bill with a QR-IBAN and an "RF…" creditor reference. What's wrong?
- [x] A QR-IBAN may only be used with a 27-digit QR reference, not an RF creditor reference
- [ ] Nothing — any IBAN can carry any reference
- [ ] RF references are only valid for EUR payments
- [ ] QR-IBANs cannot carry a reference at all
> The rule is strict both ways: QR-IBAN ↔ QR reference (QRR); normal IBAN ↔ SCOR (RF) or no reference. A mismatched pair should be rejected at validation, before the payment is created.

Q: Why should your pain.001 EndToEndId be derived deterministically from your internal payout ID?
- [ ] ISO 20022 requires it to be numeric
- [x] It comes back unchanged in the camt.053/054, so reconciliation becomes an exact join instead of fuzzy matching — and retries can't create a second identity
- [ ] Banks reject random identifiers
- [ ] It is used to compute the QR reference check digit
> The EndToEndId travels end to end and is returned in statements. Deterministic IDs make matching exact and make a retried submission recognisable as the same payment — an idempotency key that crosses organisations.
```

---

## 4. Instant payments — what changes for software

SIC5 settles CHF credit transfers between participating banks **24/7 in seconds**. For a backend system that's a different world from batch payments:

- **No more "it'll show up tomorrow."** Liquidity checks, fraud checks and confirmation must run in real time, around the clock.
- **Irrevocable and immediate.** A mistaken instant payment can't be stopped by a cut-off; prevention (validation, confirmation of payee, fraud scoring) moves before the send.
- **Operations 24/7.** Batch windows and "maintenance at night" assumptions break — the same lesson as moving from nightly jobs to streaming.

---

## 5. Regulation — what an engineer needs to know

### FINMA

The **Swiss Financial Market Supervisory Authority** supervises banks, insurers, securities firms and asset managers. Points that reach engineering teams:

| Topic | What it means in practice |
|---|---|
| **Fintech licence** (since 2019, sometimes called a "banking licence light") | Allows accepting public deposits up to CHF 100 million without lending them out — the path several Swiss neobanks and payment firms took |
| **Operational risk and resilience** (FINMA Circular 2023/1, in force since 2024) | ICT risk management, cyber risk, critical data, business continuity, **operational resilience**: identify critical functions and prove you can keep delivering them through severe disruption |
| **Outsourcing** (FINMA Circular 2018/3) | Using cloud or external providers for significant functions needs governance, audit and access rights, and data-protection controls |

> 🎯 "For a regulated firm, operational resilience isn't a nice-to-have — FINMA expects you to know your critical functions, their tolerance for disruption, and to test that you stay within it. That's SLOs, error budgets, disaster-recovery drills and chaos testing, written down and evidenced. It's the same engineering discipline, with an auditor reading the results."

### Data protection — the revised FADP (nFADP)

The **revised Federal Act on Data Protection** has applied since **1 September 2023**. It's close to the GDPR in spirit, with Swiss specifics:

- **Privacy by design and by default.**
- **Records of processing activities** and **data protection impact assessments** for high-risk processing.
- **Breach notification** to the Federal Data Protection and Information Commissioner (FDPIC) as soon as possible when a breach is likely to pose a high risk.
- **Cross-border transfers** only to countries with adequate protection (or with safeguards such as standard contractual clauses).
- ⚠️ **Fines of up to CHF 250,000 are aimed at responsible individuals**, not primarily the company — a notable difference from the GDPR, and a reason Swiss managers take it personally.

### Banking secrecy

Disclosing client information is a **criminal offence** under the Banking Act (Art. 47). Engineering consequences: client-identifying data (CID) is tightly controlled — who can see it, where it's stored, which offshore teams may access it, what goes into logs and tickets, and whether production data may ever appear in test environments (in practice: it may not; use synthetic or anonymised data).

### Anti-money laundering

The **Anti-Money Laundering Act** requires KYC/customer due diligence, transaction monitoring and reporting of suspicions. This is where **regtech** lives — the legal-adjacent work mentioned in the career chapter: monitoring pipelines, rule engines, case management, audit trails.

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

All three major clouds have **Swiss regions**: AWS **eu-central-2** (Zurich), Azure **Switzerland North**, Google Cloud **europe-west6** (Zurich). Swiss banks and insurers increasingly run on them, typically with:

- **Data residency** in a Swiss region for client data.
- **Customer-managed keys** (BYOK/HYOK) — the bank holds the encryption keys, often in its own HSMs, so the cloud provider can't read client data.
- **Strict separation of CID** from analytics and support tooling.
- **Audit and access rights** in the outsourcing contract (FINMA 2018/3).

> 💡 Your AWS experience transfers directly. The Swiss twist is mostly *where* (Zurich region), *who holds the keys* (the customer) and *what may leave* (not client-identifying data).

---

## 7. Small Swiss details that show you've done your homework

- **ISO 4217:** CHF is numeric code **756**.
- **Cash rounding:** cash totals round to **0.05 CHF** (5 Rappen) because the smallest coin is 5 centimes; card and bank payments are exact to the centime. A `Money` type for Swiss retail needs an explicit cash-rounding operation, not a hidden one.
- **Bilingual and trilingual data:** addresses, names and invoices in German, French and Italian — Unicode handling and collation matter (`ä`, `é`, `ß` doesn't occur in Swiss German orthography, which uses `ss`).
- **IBANs:** Swiss IBANs are 21 characters (`CH` + 2 check digits + 5-digit institution ID + 12-character account number).

---

## 8. How to use this in an interview

You won't be asked to recite pain.001 versions. You'll be asked a system-design or experience question, and these details let you **anchor the answer in their world**:

> "For reconciliation I'd ingest the bank's camt.053 end-of-day statements — and camt.054 for the detail of batch bookings — and match on the EndToEndId we set in our pain.001 payouts, because it comes back unchanged. That makes matching an exact join; only the residue goes to fuzzy matching and a human queue."

> "With SIC instant payments the 'we'll fix it in the nightly batch' safety net disappears, so validation and fraud checks have to move in front of the send, and the system has to be operable 24/7."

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
