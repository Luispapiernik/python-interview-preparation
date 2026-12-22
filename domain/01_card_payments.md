# Card Payments, End to End

> **Why this chapter exists:** you build POS card-payment flows at Bold, and the hub never explained what a card payment actually *is* — who the parties are, what an authorization message contains, why a reversal exists, where money moves and when. A payments interviewer will assume you know all of it. After this chapter you can explain one tap of a card from chip to bank account, name the message types, and say *why* each engineering rule (idempotency, timeout reversals, never logging a PAN) exists.

---

## 1. The four-party model

```
           ┌────────────────── CARD SCHEME (Visa, Mastercard) ───────────────────┐
           │      rules · network · routing · clearing & settlement files        │
           └──────────────▲────────────────────────────────────▲───────────────┘
                          │                                    │
   ┌──────────────┐   ┌───┴──────────┐                   ┌─────┴────────┐   ┌──────────────┐
   │  CARDHOLDER  │──▶│   MERCHANT   │──▶  ACQUIRER  ───▶│    ISSUER    │◀──│  CARDHOLDER  │
   │  (card/phone)│   │ (terminal)   │   (merchant's     │ (cardholder's│   │   account    │
   └──────────────┘   └──────────────┘    bank / PSP)    │    bank)     │   └──────────────┘
```

| Party | Role | Who carries the risk |
|---|---|---|
| **Cardholder** | Owns the card / wallet | — |
| **Issuer** | Bank that issued the card; **approves or declines**; holds the funds | Cardholder credit and fraud on its cards |
| **Merchant** | Sells; runs the terminal or checkout | Chargebacks, fraud on card-not-present |
| **Acquirer** | Merchant's bank or acquiring processor; sends transactions into the network; pays the merchant | Merchant risk (if the merchant disappears, the acquirer eats the refunds) |
| **Scheme / network** | Visa, Mastercard: rules, routing, clearing and settlement between acquirers and issuers | — |

In practice there are more boxes in between: **processors** (run the acquirer's or issuer's systems), **payment gateways / PSPs** (Datatrans, wallee, Payrexx — give merchants one API and route to acquirers), **payment facilitators** (onboard small merchants under their own acquiring contract). **Three-party schemes** like American Express are both issuer and acquirer.

> 🎯 **Out loud:** "A card payment has four parties: the cardholder, the merchant, the acquirer on the merchant's side and the issuer on the cardholder's side, connected by a card scheme. The issuer decides — approve or decline — because it holds the money and the credit risk. The acquirer is what my terminals talk to, usually through a processor or gateway. The scheme carries the authorization in real time and then the clearing and settlement in batches."

---

## 2. Three phases: authorization, clearing, settlement

**These happen at different times, and confusing them causes most payment bugs.**

| Phase | When | What happens | Money moves? |
|---|---|---|---|
| **Authorization** | Real time, ~1–2 seconds | Issuer checks card validity, funds/limit, fraud; places a **hold** on the amount; returns approve/decline + auth code | **No** — only a hold |
| **Clearing** (presentment, capture) | Batch, usually end of day | Merchant/acquirer submits the final amount for authorized transactions; scheme exchanges the records | Not yet — it's the *instruction* |
| **Settlement** | Batch, T+1 to T+3 | Scheme nets positions; issuers pay acquirers; acquirers pay merchants minus fees | **Yes** |

**Dual-message vs single-message.** Most credit (and in Europe most card) transactions are **dual-message**: an authorization message in real time, then a separate clearing record later. Some debit networks are **single-message**: authorization and financial posting in one message. The engineering consequence: in dual-message systems, **an approved authorization is not money** — it's a promise that can expire, be voided, be captured for less, or be reversed.

> ⚠️ **The single most common modelling mistake:** treating "authorized" as "paid." A hotel authorizes CHF 500 on check-in and captures CHF 420 on check-out; an unused hold expires after a scheme-defined period. Your data model must represent authorized amount, captured amount and settled amount separately — which is exactly why the refactoring project's `Payment` aggregate tracks captures against the authorization.

---

## 3. The ISO 8583 message — what your terminal is really sending

Most card networks and acquirer host interfaces still speak dialects of **ISO 8583**, a binary/ASCII message format from 1987. Even when your terminal talks JSON over MQTT to your backend, somewhere downstream it becomes ISO 8583.

### Anatomy

```
[ MTI ][ bitmap(s) ][ data element 2 ][ data element 3 ] ... [ data element 128 ]
  4 digits   64 or 128 bits: which DEs are present
```

**MTI — Message Type Indicator** (four digits: version, class, function, origin):

| MTI | Meaning |
|---|---|
| `0100` / `0110` | **Authorization** request / response |
| `0200` / `0210` | **Financial** request / response (single-message: auth + posting) |
| `0220` | Financial advice (e.g. offline-approved transaction reported afterwards) |
| `0400` / `0410` | **Reversal** request / response |
| `0420` / `0430` | **Reversal advice** / response — the store-and-forward version |
| `0800` / `0810` | **Network management** (sign-on, echo/heartbeat, key exchange) |

**Data elements you should recognise:**

| DE | Name | Why it matters |
|---|---|---|
| 2 | PAN (card number) | **Sensitive** — never log it in full |
| 3 | Processing code | Purchase, refund, cash-back… |
| 4 | Transaction amount | In **minor units** of the currency |
| 7 | Transmission date & time | |
| **11** | **STAN — System Trace Audit Number** | Per-terminal sequence number — part of how a reversal finds its original |
| 12 / 13 | Local time / date | |
| 22 | POS entry mode | Chip, contactless, magstripe, manual |
| **37** | **RRN — Retrieval Reference Number** | Identifies the transaction downstream — disputes and reversals reference it |
| **38** | **Authorization code** | Issuer's approval code |
| **39** | **Response code** | `00` approved · `05` do not honour · `51` insufficient funds · `54` expired card · `91` issuer unavailable |
| 41 / 42 | Terminal ID / Merchant ID | |
| 49 | Currency code | ISO 4217 numeric: **756 = CHF**, 978 = EUR, 840 = USD, 170 = COP |
| 55 | ICC (chip) data | The EMV data block, in TLV — see §5 |

```python
# The shape, not a full codec — a real system uses a library and the network's spec.
auth_request = {
    "mti": "0100",
    "2": "4111********1111",        # masked here; the real field carries the PAN, encrypted in transit
    "3": "000000",                  # purchase
    "4": "000000004250",            # CHF 42.50 in minor units, zero-padded
    "11": "000123",                 # STAN
    "22": "071",                    # entry mode: contactless chip (dialect-specific)
    "41": "POS98765",
    "42": "MERCH0000012345",
    "49": "756",                    # CHF
}
```

> 💡 Every network has its own dialect of ISO 8583 — field lengths, sub-fields, private-use elements (DE 48, 60–63, 120–127). "We speak ISO 8583" really means "we implemented the spec of acquirer X." That's why acquirer integrations are a specialist skill, and why wallee advertises a role for exactly that.

---

## 4. Every operation, and why it exists

This is the vocabulary you claimed on your CV. Each one exists to solve a specific problem.

| Operation | When | Direction of money | Initiated by | Why it exists |
|---|---|---|---|---|
| **Authorization** | At purchase | None (hold) | Merchant/terminal | Ask the issuer for permission and reserve funds |
| **Pre-auth / incremental auth** | Hotels, car rental, fuel | None (hold, adjustable) | Merchant | Final amount unknown at the start |
| **Capture** | After goods/services delivered | Instruction to move money | Merchant | Turn a hold into a payment — possibly for less than authorized |
| **Void** (cancel) | **Before clearing** | None — releases the hold | Merchant | Customer cancels at the till; cheaper and cleaner than a refund |
| **Reversal** | Technical failure or partial release | None — undoes the authorization | Terminal/acquirer system | **Outcome unknown or must be undone** — see below |
| **Refund** (credit) | **After settlement** | Back to cardholder (new transaction) | Merchant | Return goods; money has already moved |
| **Chargeback** | Up to ~120 days later (reason-dependent) | Forced back to cardholder | **Issuer**, on cardholder's dispute | Consumer protection: fraud, non-delivery, duplicate charge |
| **Representment** | After a chargeback | Back to merchant if won | Merchant/acquirer | Merchant disputes the chargeback with evidence |

### The reversal is the one to understand deeply

**Scenario:** the terminal sends `0100`. The issuer approves and places a hold. The `0110` response is lost — network blip, timeout, terminal reboots.

Now **nobody on the merchant's side knows the outcome.** The customer may have a CHF 42.50 hold, and the merchant has no receipt. If the terminal simply retries, the customer could end up with *two* holds.

The protocol answer is the **timeout reversal**: if no response arrives within the timeout, the terminal (or acquirer host) sends a `0400` reversal referencing the original (STAN, RRN, terminal ID, date). If the original was approved, the reversal releases the hold; if the original never arrived, the reversal is harmless. Because reversals must get through, they are typically sent as **store-and-forward advices (`0420`)** that are retried until acknowledged.

> 🎯 **This is the answer that proves you've done payments, not just read about them:**
>
> "The hardest state in a card payment is *unknown*. You sent the authorization and never got the response, so you don't know whether there's a hold on the customer's card. You can't just retry, because that risks a second hold. The protocol answer is a timeout reversal: after the timeout, send a reversal that references the original by its trace number, and send it store-and-forward so it's retried until acknowledged. If the original was approved, the hold is released; if it never arrived, the reversal is a no-op. That makes the recovery idempotent.
>
> In our system that shows up as an explicit `pending_reversal` state in the payment state machine and a reversal worker with retries — and it's exactly why idempotency keys and the outbox pattern matter: the reversal must be persisted in the same transaction as the decision to send it, or a crash between them leaves a hold nobody will ever release."

```quiz
Q: A terminal sent an authorization request and never received the response. What should it do?
- [ ] Retry the authorization with the same amount until it gets a response
- [x] Send a reversal referencing the original transaction, retried until acknowledged
- [ ] Issue a refund for the amount
- [ ] Nothing — the authorization will expire on its own, so no action is needed
> The outcome is unknown, so a retry risks a second hold. A timeout reversal (0400/0420) referencing the original by STAN/RRN releases the hold if the original was approved and is harmless if it never arrived — an idempotent recovery. Waiting for expiry leaves the customer's funds held for days.

Q: What is the difference between a void and a refund?
- [ ] A void is for card-present payments, a refund for online payments
- [x] A void cancels before clearing and releases the hold; a refund is a new transaction that returns money after settlement
- [ ] They are the same operation with different names in different networks
- [ ] A refund is initiated by the issuer, a void by the merchant
> Before clearing, no money has moved — a void just releases the hold. After settlement the money has moved, so returning it requires a new credit transaction: a refund. The issuer-initiated one is a chargeback, not a refund.
```

---

## 5. EMV: what the chip actually does

**Magstripe data is static** — copy it once and you can clone the card. **EMV chips generate a fresh cryptogram for every transaction**, so stolen transaction data can't be replayed.

**The flow, simplified:**

1. Terminal and card select the **application** (Visa/Mastercard AID) and read card data.
2. **Cardholder verification (CVM):** online PIN, offline PIN, signature, no CVM below a contactless limit, or **CDCVM** (consumer-device CVM — your phone's biometric for Apple Pay / Google Pay).
3. The card's risk management decides: approve offline (rare now), decline, or **go online**.
4. To go online, the card computes an **ARQC** (Authorization Request Cryptogram) — a MAC over transaction data (amount, currency, date, an unpredictable number from the terminal, the card's transaction counter) using a key only the card and the issuer know.
5. The ARQC travels to the issuer inside **DE 55**. The issuer verifies it, decides, and may return an **ARPC** (response cryptogram) the card can verify.

**EMV data is TLV-encoded** (Tag–Length–Value). Tags worth knowing:

| Tag | Meaning |
|---|---|
| `9F26` | Application Cryptogram (the ARQC itself) |
| `9F27` | Cryptogram Information Data (which type of cryptogram) |
| `9F36` | Application Transaction Counter — increments every transaction |
| `9F37` | Unpredictable Number — terminal-supplied randomness, prevents replay |
| `9F02` | Amount, authorised |
| `5F2A` | Transaction currency code |
| `95` | Terminal Verification Results — what checks failed |

```python
def parse_tlv(data: bytes) -> dict[str, bytes]:
    """Minimal EMV TLV parser (single-level). Tags are 1–2 bytes; lengths 1–3 bytes."""
    out, i = {}, 0
    while i < len(data):
        tag = data[i:i+1]; i += 1
        if tag[0] & 0x1F == 0x1F:              # multi-byte tag: low 5 bits all set
            tag += data[i:i+1]; i += 1
        length = data[i]; i += 1
        if length & 0x80:                      # long-form length
            n = length & 0x7F
            length = int.from_bytes(data[i:i+n], "big"); i += n
        out[tag.hex().upper()] = data[i:i+length]; i += length
    return out

# 9F02 (amount) = 000000004250 (BCD), 5F2A (currency) = 0756 → CHF 42.50
blob = bytes.fromhex("9F0206000000004250" "5F2A020756" "9F360200A3")
for tag, value in parse_tlv(blob).items():
    print(tag, value.hex())
```

> 💡 **Why the Application Transaction Counter matters to a backend engineer:** it only goes up. An issuer seeing a counter lower than the last one it saw knows something is being replayed or cloned. It's the same idea as a monotonic sequence number protecting against duplicate or reordered messages in your own systems.

---

## 6. Tokenization, PCI DSS and keeping card data out of your systems

### PCI DSS in one paragraph

The **Payment Card Industry Data Security Standard** applies to anyone who stores, processes or transmits card data. The current version is **4.0.1** (v3.2.1 was retired in 2024; v4's "future-dated" requirements became mandatory in 2025). It has twelve requirement areas: network security, secure configuration, protecting stored account data, encryption in transit, malware protection, secure development, access control, authentication, physical security, logging and monitoring, testing, and policy.

**The rules a backend engineer must never break:**

1. **Never store sensitive authentication data after authorization** — full track data, CVV/CVC, PIN blocks. Not encrypted, not "temporarily." Never.
2. **Mask the PAN wherever it's displayed** — at most the BIN and the last four digits.
3. **Never log a PAN.** Logs are the most common accidental card-data store. Scrub at the logger, not at the call site.
4. **Encrypt stored PANs**, with keys managed separately — in practice, in an HSM or a KMS.

### The engineering answer to PCI: shrink the scope

Every system that touches card data is **in scope** for audit. The best PCI strategy is architectural: **make sure card data never reaches most of your systems.**

| Technique | How it shrinks scope |
|---|---|
| **P2PE** (point-to-point encryption) | Terminal encrypts card data at the read head; only the decryption environment (processor/HSM) ever sees it. Your backend sees ciphertext. |
| **PSP tokenization** | Gateway stores the PAN in its vault and gives you a token; you store and reuse the token |
| **Network tokens** | The scheme issues a token per merchant/device (Apple Pay's device PAN is one) — lifecycle-managed, survive card reissue |
| **Hosted payment pages / fields** | Card data goes from the browser directly to the PSP; it never touches your servers |

> 🎯 "On PCI, the most effective control is architectural, not procedural: keep card data out of your systems entirely. Terminals encrypt at the read head, the gateway tokenizes, and our services only ever handle tokens and masked PANs. That takes most of the codebase out of PCI scope, which is far cheaper and safer than securing every service to the card-data standard."

```quiz
Q: Which of these may a merchant system store after an authorization completes?
- [ ] The CVV, encrypted with AES-256
- [ ] The full magnetic-stripe track data, for dispute evidence
- [x] A token from the payment gateway and the last four digits of the PAN
- [ ] The PIN block, if it is kept in an HSM
> Sensitive authentication data (CVV, track data, PIN blocks) must never be stored after authorization — encryption doesn't change that. Tokens and a masked PAN (at most the BIN and last four digits) are the normal things to keep.
```

---

## 7. Strong customer authentication and 3-D Secure

For **card-not-present** (online) payments there's no chip or PIN, so issuers authenticate the cardholder another way: **3-D Secure 2 (3DS2)**. The merchant's gateway sends rich device and transaction data to the issuer's access control server; the issuer either approves **frictionlessly** (risk-based, most cases) or **challenges** the cardholder (app push, biometric, OTP).

In the **EU**, PSD2 makes **strong customer authentication** (two of: something you know, have, are) mandatory for most electronic payments, with exemptions — low value, transaction-risk analysis, trusted beneficiaries, merchant-initiated recurring payments. **Switzerland is not in the EU and PSD2 is not Swiss law**, but 3DS2 is used widely by Swiss issuers and merchants, and payments involving EU-issued cards are subject to it.

**Liability shift:** if a payment was authenticated with 3DS and later turns out fraudulent, liability generally moves from the merchant to the issuer — which is why merchants use it even where it's not legally required.

---

## 8. Money flow: interchange, fees and settlement

```
Cardholder pays CHF 100.00
   Issuer keeps interchange fee            (e.g. a fraction of a percent)
   Scheme charges scheme fees              (to both issuer and acquirer)
   Acquirer keeps its markup
Merchant receives CHF 100.00 − MDR         (merchant discount rate = interchange + scheme fees + acquirer markup)
```

- **Interchange** is paid by the acquirer to the issuer on every transaction. In the EU it's capped (0.2% for consumer debit, 0.3% for consumer credit); other markets set it by regulation or agreement.
- **Settlement** reports from the acquirer list each transaction, fees, and the net payout — the input to reconciliation.

### Reconciliation — three-way

| Source | What it says |
|---|---|
| **Your ledger** | What you believe happened |
| **Acquirer settlement report** | What the acquirer believes it paid out, transaction by transaction, with fees |
| **Bank statement** (in Switzerland: an ISO 20022 **camt.053** file) | What money actually arrived |

**Typical breaks:** missing transactions (timeouts that actually succeeded — your reversal never got through), amount mismatches (partial captures, currency conversion), timing (a transaction after the cut-off lands in tomorrow's batch), and fees. **Every break must be explained, not just counted.** The lab builds exactly this job.

---

## 9. Chargebacks — and how engineering prevents them

A cardholder disputes a charge with the issuer; the issuer pulls the money back from the acquirer, which debits the merchant. The merchant can **represent** with evidence. Reason codes fall into families: **fraud**, **authorization** issues, **processing errors** (including **duplicate processing**), and **consumer disputes** (not received, not as described, credit not processed).

**Engineering levers:**

| Chargeback reason | Prevention |
|---|---|
| Duplicate processing | **Idempotency keys** end to end; dedupe on retries |
| Processing error / wrong amount | State machine guards: captured ≤ authorized; currency invariants |
| Credit not processed | Reliable refund pipeline with outbox + retries + reconciliation |
| Fraud (card-not-present) | 3DS2, fraud scoring |
| Evidence for representment | Immutable audit trail: who, what, when — append-only events |

> 🎯 "A meaningful share of chargebacks come from engineering failures, not fraud — duplicate charges from retries without idempotency, refunds that silently failed, amounts that drifted. So I treat idempotency, an append-only audit trail and reconciliation as revenue protection, not just correctness."

---

## 10. The engineering rules, collected

1. **Money is integer minor units + an ISO 4217 currency.** Never a float. Respect the currency's exponent — 2 for CHF and EUR, 0 for JPY, 3 for a few currencies such as KWD and BHD.
2. **Authorized ≠ captured ≠ settled.** Model each separately.
3. **"Unknown" is a real state.** Timeouts produce it; reversals resolve it.
4. **Every external call is retried, so every handler is idempotent.** Keys at every hop.
5. **Persist the intent before you act** (outbox): the decision to reverse, refund or notify must be in the same transaction as the state change.
6. **Card data stays out** — P2PE, tokens, masked PANs, scrubbed logs.
7. **Keys live in HSMs/KMS**, never in code or config. (Terminals typically use DUKPT — a unique key per transaction derived from a base key, so one compromised key exposes one transaction.)
8. **Everything is reconciled.** If you can't explain the difference between your ledger and the bank statement, you have a bug — you just haven't found it yet.

```quiz
Q: Your ledger shows an approved CHF 80.00 payment that is missing from the acquirer's settlement report. Which explanation is MOST likely to involve your own system?
- [ ] The acquirer charged a higher fee than expected
- [x] The authorization timed out on your side, your reversal reached the acquirer, but your ledger still records it as approved
- [ ] The cardholder's issuer is in a different country
- [ ] The currency code was CHF instead of EUR
> A ledger entry with no settlement usually means the transaction was reversed or never cleared. A timeout that triggered a reversal — while your own state still says "approved" — is a classic break between your ledger and reality. Reconciliation exists to catch exactly this.

Q: Why must amounts be stored as integer minor units with a currency?
- [ ] Integers are faster to index in PostgreSQL
- [x] Binary floating point cannot represent most decimal amounts exactly, and currencies differ in their number of minor-unit digits
- [ ] ISO 8583 forbids decimal points
- [ ] Card schemes only accept whole numbers
> 0.1 + 0.2 ≠ 0.3 in IEEE 754, and rounding errors accumulate across millions of transactions. Minor units plus the currency's exponent (2 for CHF, 0 for JPY, 3 for KWD) make arithmetic exact and unambiguous.
```

---

## 10b. A reliable payment workflow, step by step

The rules above, assembled into one design. The reasons behind each step — why a timeout proves nothing, why delivery is at least once — are derived in `foundations/06_distributed_systems.md`.

Consider an API that allows a customer to pay an invoice. The architecture includes:

- A Django API.
- A relational database.
- A payment provider.
- A background worker and message broker.
- An event consumer that updates invoice projections and sends notifications.

The desired business outcome is: one logical payment request must not charge the customer twice, and the invoice must eventually reflect the confirmed payment.

### Identify the uncertainty

The API calls the provider. The provider may charge the customer, but the response may be lost. Therefore the API cannot infer from a timeout that no charge occurred.

### Define the logical operation

The client creates one payment intent and supplies an idempotency key. The server binds that key to a canonical request hash and a durable payment-operation record.

The key identifies the logical payment, not an individual network attempt.

### Use a state machine

A simplified state machine might be:

```text
created
   |
   v
pending_provider_confirmation
   |                 \
   v                  v
succeeded           failed
   |
   v
invoice_settlement_pending
   |
   v
completed
```

Real payment workflows need more states, including unknown/needs-reconciliation, authorization, capture, refund, cancellation, and provider-specific statuses. The important point is that an ambiguous timeout should not automatically become `failed` if the provider may have completed the charge.

### Make provider calls idempotent

Send the same stable operation key to the payment provider if supported. If the provider supports idempotency, it can return the original result for repeated requests with that key.

If it does not, use a stable merchant reference and a reconciliation process to query whether the payment exists before retrying a potentially duplicate charge.

### Persist intent before asynchronous work

The API creates the payment operation in the local database and commits it. If the provider call is performed asynchronously, write an outbox event in the same transaction.

A worker consumes the event and attempts the provider operation. The worker uses a stable idempotency key and records the outcome.

### Handle unknown outcomes explicitly

If the provider call times out:

- Do not assume the charge failed.
- Mark the operation as `unknown` or `pending_reconciliation`.
- Retry safely with the same provider idempotency key, or query by merchant reference.
- Reconcile provider state with local state.

This is an example of designing for uncertainty rather than converting uncertainty into a false business fact.

### Publish the result through an outbox

When the payment is confirmed, one local database transaction:

1. Marks the payment operation as succeeded.
2. Updates the invoice/payment relationship as appropriate.
3. Inserts `PaymentSucceeded` into the outbox.

The outbox publisher sends the event. Consumers deduplicate by event ID and apply their own local effects transactionally.

### Choose ordering scope

Events for one payment or invoice should be processed in the order required by that entity's state machine. There is no need to globally serialize every payment in the platform.

Partition by `payment_id` or another key that matches the invariant. If multiple payment operations can affect one invoice, the invoice's own invariant may require serialization at the invoice boundary as well.

### Define degradation

- Payment authorization/capture: fail closed when the provider outcome is unknown; show a pending state rather than claiming success or failure prematurely.
- Invoice display: show the last confirmed state and communicate that confirmation is pending.
- Notifications: retry asynchronously; do not block the payment response on email delivery.
- Analytics: buffer or drop under overload according to business importance.

### What guarantees does this design actually provide?

A defensible guarantee statement might be:

- The API accepts one logical payment operation per idempotency key and rejects reuse with a different request.
- The provider request uses a stable idempotency/reference key where supported.
- Local payment state changes and outbox intent commit atomically.
- Event publication is at least once.
- Consumers deduplicate events transactionally with their local effects.
- Payment state is reconciled against the provider when outcomes are ambiguous.
- The design does not claim global exactly-once delivery across every service.

This is much stronger than saying "we use exactly-once processing."

---

## 11. Connect it to your Bold work — rehearse this

> "At Bold I built the flows for new POS terminal models on AWS. The terminal talks MQTT to IoT Core, the rules engine routes to Lambda, and our backend talks to the acquiring side. The parts I'd point at are the ones that exist because payments fail in specific ways: authorizations that come back after the terminal has given up, which we resolve with timeout reversals; voids versus refunds depending on whether the transaction has cleared; and idempotency at every hop, because MQTT is at-least-once and the acquirer retries too. Card data stays out of our services — we handle tokens and masked PANs — which keeps most of the system out of PCI scope."

Fill in the parts you actually did, and drop the parts you didn't. **Never claim the ISO 8583 integration if a processor did it for you** — say "the processor handled the ISO 8583 host interface; we owned everything up to it." That's still a strong answer.

---

## Self-check

1. Name the four parties and say which one approves the transaction and why.
2. Authorization vs clearing vs settlement — when, and does money move?
3. What is an MTI? Give the MTIs for authorization, reversal and reversal advice.
4. What are STAN, RRN and response code 39, and how does a reversal find its original?
5. Void vs reversal vs refund vs chargeback — who initiates each and when?
6. Explain the "unknown outcome" problem and how a timeout reversal makes recovery idempotent.
7. Why does an EMV cryptogram defeat card cloning? What are ARQC and the ATC?
8. Name four things PCI DSS forbids or requires that a backend engineer touches daily.
9. How do P2PE and tokenization shrink PCI scope?
10. What does 3-D Secure do, and what is the liability shift?
11. What are the three sources in a three-way reconciliation, and four typical breaks?
12. Name three chargeback causes that are really engineering failures, and their prevention.
