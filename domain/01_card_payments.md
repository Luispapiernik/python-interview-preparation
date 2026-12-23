# Card Payments, End to End

> **Why this chapter exists:** you build card-payment flows for POS (point of sale) terminals at Bold, so a payments interviewer will assume that you know what a card payment actually *is* — who the parties are, what an authorization message contains, why a reversal exists, where money moves and when. After this chapter you can explain one tap of a card from chip to bank account, name the message types, and say *why* each engineering rule (idempotency, timeout reversals, never logging a PAN) exists.

**This is the short version for interviews.** The long one starts with G8 in `finance/01_GLOBAL_SYLLABUS.md`: 32 lessons on cards, with issuing, disputes and security in full.

**How to read it.** Sections 1 to 4 are the core: the parties, the three phases, the messages, the operations. Sections 5 to 7 explain security. Sections 8 and 9 follow the money: fees, ledger, reconciliation, disputes. Section 10b puts everything into one design with running code.

Two examples return through the whole chapter. **Alice** pays **CHF 42.50** by card in a shop in Bern; we follow her messages. A **CHF 100.00** payment is used where fees and bookings need easy arithmetic. Real card networks have hundreds of pages of rules and many regional variants. Where this chapter leaves something out on purpose, the text says "Simplification".

---

## 1. The four-party model

### 1.1 The problem: two strangers and two banks

Alice wants to leave the shop with goods worth CHF 42.50. The shop does not know Alice, and it cannot see whether she has money. Alice's bank knows her balance, but it has never heard of the shop. The shop's own bank knows the shop, but not Alice.

Somebody must answer one question in about a second: *will Alice's bank pay for this?* And somebody must make sure that the money really arrives later.

One solution is a direct contract between every pair of banks. With 1,000 banks that is 1,000 × 999 / 2 = 499,500 contracts and network connections. A **card scheme** solves it differently: every bank signs one contract with the scheme and connects once, to the scheme's network. Any member can then deal with any other member. Visa and Mastercard are card schemes.

### 1.2 The parties

```text
                      ┌──────────────────────────────┐
                      │   CARD SCHEME (Visa, MC)     │
                      │ rules · routing · clearing   │
                      └──▲────────────────────────▲──┘
                         │                        │
                 ┌───────┴────────┐       ┌───────┴────────┐
                 │    ACQUIRER    │       │     ISSUER     │
                 │ merchant's side│       │ cardholder's   │
                 │                │       │ bank           │
                 └───────▲────────┘       └───────▲────────┘
                         │ contract               │ contract, account
                 ┌───────┴────────┐       ┌───────┴────────┐
                 │    MERCHANT    │◀──────│   CARDHOLDER   │
                 │ terminal, shop │  tap  │  card, phone   │
                 └────────────────┘       └────────────────┘
```

The four parties are the four lower boxes. The scheme connects them and is not counted, which is why it is called the *four*-party model.

| Party | Role | Which risk it carries |
|---|---|---|
| **Cardholder** | Owns the card or the wallet on the phone | Little: cardholders are protected by law and scheme rules |
| **Issuer** | The bank that issued the card. It holds the account, and it **approves or declines** | The cardholder doesn't pay the bill; fraud with its cards |
| **Merchant** | Sells; runs the terminal or the online checkout | Chargebacks (a disputed payment is taken back, §9); fraud in online payments |
| **Acquirer** | Has the contract with the merchant, sends the merchant's transactions into the network, pays the merchant | The merchant goes bankrupt: customers still get their money back, and the acquirer pays it |
| **Scheme** | Rules, routing, clearing and settlement between acquirers and issuers | Small compared with the banks |

Why does the issuer decide, and not the scheme or the acquirer? Because the issuer is the only party that knows the account, and it is the party that loses money if the cardholder cannot pay.

### 1.3 The companies in between

In practice the merchant rarely talks to the acquirer's own computers.

- A **processor** runs the technical systems on behalf of an acquirer or issuer. Many banks have a card licence but no card software.
- A **payment gateway** or **payment service provider (PSP)** gives the merchant one API and connects it to several acquirers and payment methods. Datatrans, wallee and Payrexx are Swiss examples.
- A **payment facilitator** has one contract with an acquirer and signs up many small merchants under it. A café gets a terminal in a day, without its own acquiring contract. The facilitator is then responsible for checking those merchants.

In a **three-party scheme** one company is scheme, issuer and acquirer together. American Express is the usual example, although it also lets partner banks issue cards or acquire merchants.

### 1.4 How the network finds the issuer: PAN and BIN

The long number on the card is the **PAN (primary account number)**. It has a structure:

```text
4111 1111   1111 111   1
└────┬───┘  └───┬───┘  └── check digit (Luhn formula, catches typing errors)
    BIN      account identifier, chosen by the issuer
```

The **BIN (bank identification number)**, also called IIN, is the first eight digits (six on older ranges). Schemes give each issuer its own ranges. When a message arrives, the scheme looks the BIN up in a table and knows which issuer to ask. So the PAN is both a *secret worth stealing* and a *routing address*. That double role is why so much of §6 is about keeping it out of your systems.

> 🎯 **Out loud:** "A card payment has four parties: the cardholder, the merchant, the acquirer on the merchant's side and the issuer on the cardholder's side, connected by a card scheme. The issuer decides — approve or decline — because it holds the account and the credit risk. The acquirer is what my terminals talk to, usually through a processor or gateway. The scheme carries the authorization in real time and then the clearing and settlement in batches."

---

## 2. Three phases: authorization, clearing, settlement

**These happen at different times, and confusing them causes most payment bugs.**

### 2.1 Why one payment is split into three

At the till, only one thing is urgent: permission. Alice is standing there, and the shop needs a yes or no in a second or two. Moving the money is not urgent. It would also be wasteful to move it immediately: a bank that sends and receives millions of small payments per day would make millions of transfers. So card networks ask for permission in real time, and move the money later, in bulk.

| Phase | When | What happens | Does money move? |
|---|---|---|---|
| **Authorization** | Real time, about 1–2 seconds | The issuer checks card, balance or limit, and fraud signals. It places a **hold** on the amount and returns approve or decline with an authorization code | **No**, only a hold |
| **Clearing** | Batch, usually the end of the day | The merchant's side submits the final amounts. The scheme passes each record to the issuer | **No**, this is the *instruction* |
| **Settlement** | Batch, usually 1–3 business days later | The scheme calculates what each bank owes. Banks pay each other, and the acquirer pays the merchant minus fees | **Yes** |

Three words are often mixed up in the middle phase. **Capture** is the merchant's decision "I now want this money", sent to the PSP or acquirer. **Presentment** is the acquirer presenting that transaction to the issuer through the scheme. **Clearing** is the whole exchange of these records. In a shop, capture normally happens automatically for every approved sale. In e-commerce it is often a separate API call, made when the goods are shipped.

### 2.2 Authorization: what a hold is

A bank account has two balances. The **booked balance** contains the finished bookings. The **available balance** is what you can still spend. A hold reduces only the second one.

| Moment | Booked balance | Hold | Available balance |
|---|---|---|---|
| Before | 200.00 | 0.00 | 200.00 |
| After the authorization of 42.50 | 200.00 | 42.50 | 157.50 |
| After clearing, when the issuer books it | 157.50 | 0.00 | 157.50 |
| *Alternative:* the hold is released | 200.00 | 0.00 | 200.00 |

A hold does not live for ever. It ends when the clearing record arrives, when the merchant's side releases it, or when it expires. Each scheme defines how long an authorization stays valid. For Visa, 5 days for card-present payments are usual. For online payments started by the cardholder, public sources disagree: some say 7 days, others 10. Hotels, car rental and cruise lines can get up to 30 days. A clearing record after that date can be disputed. Your code should store the expiry it gets from the provider, not a constant.

### 2.3 Settlement: netting, with numbers

Issuers and acquirers do not pay transaction by transaction. The scheme adds up everything and calculates one **net position** per bank. This is called **netting**.

Suppose two banks both issue cards and serve merchants. On one day:

- Cardholders of bank A spend CHF 900,000 at merchants of bank B. A owes B 900,000.
- Cardholders of bank B spend CHF 750,000 at merchants of bank A. B owes A 750,000.

Without netting, CHF 1,650,000 moves. With netting, bank A pays bank B 900,000 − 750,000 = **CHF 150,000**, once. Both banks still book every single transaction for their customers.

### 2.4 One payment on a calendar

```text
Mon 14 Dec 12:01:07  Alice taps. Authorization approved, hold of 42.50.
                     Terminal prints "APPROVED". Shop has a promise, not money.
Mon 14 Dec 23:00     Cut-off. The shop's sales of the day are submitted (capture).
Tue 15 Dec           Clearing. The issuer receives the record, removes the hold,
                     books 42.50 on Alice's account.
Wed 16 Dec           Settlement. Issuers pay their net positions, acquirers receive theirs.
Thu 17 Dec           The acquirer pays the shop: all sales of 14 Dec minus fees, one amount.
```

The **cut-off** is the time at which a business day closes for the batch. A sale at 23:05 belongs to the next day's batch. Remember this: it is the most common harmless reason why two reports disagree (§8). The exact days depend on the contract.

### 2.5 Dual-message and single-message

The flow above uses two messages for one payment: an authorization now and a clearing record later. This is a **dual-message** system. Most credit card traffic works this way, and so does most card traffic in Europe. In a **single-message** system, one message authorizes *and* posts the transaction. Cash machines and some debit networks work like this.

The consequence for your code: in a dual-message system, **an approved authorization is not money**. It is a promise that can expire, be cancelled, be captured for less, or be reversed.

> ⚠️ **The most common modelling mistake:** treating "authorized" as "paid". A hotel authorizes CHF 500 at check-in and captures CHF 420 at check-out. A table with one `amount` and one boolean `paid` cannot describe that. You need the authorized amount, the captured amount, the refunded amount and the settled amount as separate facts. This is why the `Payment` object in the refactoring project (`week5_architecture/07_refactoring_project.md`) tracks captures against the authorization.

### 2.6 The section in one minute

Authorization is a real-time question to the issuer; it creates a hold and moves no money. Capture is the merchant's request for the money; clearing exchanges those records in a batch; settlement moves netted amounts between banks, and the merchant is paid one to three business days later minus fees. In a dual-message system the first and second step are separate messages, so authorized, captured and settled must be separate facts in your data model.

---

## 3. The ISO 8583 message — what your terminal is really sending

### 3.1 The problem: one language for thousands of banks

An acquirer in Bern must ask an issuer in Bogotá for permission. Both need the same format for "amount", "currency" and "approved". That format is **ISO 8583**, a standard for card transaction messages first published in 1987. It is compact, because it was designed for slow telephone lines, and it is still what most card networks and acquirer hosts use.

Your terminal may send JSON to your backend over MQTT, a light messaging protocol for devices. Somewhere downstream, usually at the processor, it becomes ISO 8583. In this world the system that answers terminals and acquirers is called the **host**.

### 3.2 Anatomy of a message

```text
[ MTI     ][ bitmap              ][ DE 2 ][ DE 3 ][ DE 4 ] ... [ DE 128 ]
  4 digits   64 or 128 bits:        only the data elements whose bit is 1,
             which DEs are present  in ascending order
```

There are three parts:

1. The **MTI (message type indicator)** says what kind of message this is.
2. The **bitmap** says which fields follow.
3. The **data elements (DE)** are the fields. Field 4 is always the amount, field 49 always the currency.

There are no field names in the message, and no separators. The receiver knows the position and format of every field from the specification. That saves bytes, and it means that one wrong bit in the bitmap makes the rest unreadable.

**Reading an MTI.** Each of the four digits has a meaning:

```text
0 1 1 0
│ │ │ └── origin:   0 = acquirer, 1 = acquirer repeat, 2 = issuer
│ │ └──── function: 0 = request, 1 = response, 2 = advice, 3 = advice response
│ └────── class:    1 = authorization, 2 = financial, 4 = reversal, 8 = network management
└──────── version:  0 = ISO 8583:1987, 1 = 1993, 2 = 2003
```

So `0110` is "1987 version, authorization, response, acquirer transaction".

An **advice** is different from a request. A request asks "may I?" and can be refused. An advice says "this has happened, take note". The receiver only confirms that it got it. A system that cannot deliver an advice stores it and sends it again until it is confirmed. This is called **store-and-forward**.

| MTI | Meaning |
|---|---|
| `0100` / `0110` | **Authorization** request / response |
| `0200` / `0210` | **Financial** request / response (single-message: authorization and posting) |
| `0220` / `0230` | Financial advice / response, for example a transaction approved offline and reported afterwards |
| `0400` / `0410` | **Reversal** request / response |
| `0420` / `0430` | **Reversal advice** / response: the store-and-forward version |
| `0800` / `0810` | **Network management**: sign-on, echo test ("are you alive?"), key exchange |

### 3.3 The bitmap, by hand

Each bit of the bitmap stands for one field number. Bit 1 is the *leftmost* bit of the first byte. If a bit is 1, the field is present. Take the first byte `0x32` of a message:

```text
hex            3         2
bits        0 0 1 1   0 0 1 0
field       1 2 3 4   5 6 7 8     ->  fields 3, 4 and 7 are present
```

Bit 1 is special: if it is set, a second bitmap for fields 65 to 128 follows.

The next example goes in the other direction. It builds the response to Alice's payment from a dictionary of fields.

```python
def bitmap_for(fields: list[int]) -> str:
    """Primary bitmap (fields 2-64) as 16 hex digits."""
    bits = 0
    for number in fields:
        bits |= 1 << (64 - number)      # field 1 is the leftmost of 64 bits
    return f"{bits:016X}"


response: dict[int, str] = {
    3: "000000",            # processing code: purchase
    4: "000000004250",      # amount in minor units, 12 digits
    7: "1214110107",        # transmission date and time, UTC: MMDDhhmmss
    11: "000123",           # STAN
    37: "634811000123",     # RRN
    38: "A1B2C3",           # authorization code
    39: "00",               # response code: approved
    41: "POS98765",         # terminal ID
    49: "756",              # currency: CHF
}

bitmap = bitmap_for(sorted(response))
message = "0110" + bitmap + "".join(response[n] for n in sorted(response))
print("bitmap ", bitmap)
print("message", message)
```

Output:

```text
bitmap  322000000E808000
message 0110322000000E8080000000000000000042501214110107000123634811000123A1B2C300POS98765756
```

Read the message from the left: `0110` (authorization response), 16 characters of bitmap, then field 3 with six digits, field 4 with twelve digits, and so on. All fields here have a fixed length. Fields with a variable length, such as the PAN, carry a two- or three-digit length in front of the value. Drill D10.1 in `practice/U10_payments_domain.md` asks you to write the decoder.

Simplification: the example uses readable text. Many real dialects pack two digits into one byte, a format called **BCD (binary-coded decimal)**, and send the bitmap as 8 raw bytes.

### 3.4 The fields you should recognise

| DE | Name | Why it matters |
|---|---|---|
| 2 | PAN | **Sensitive**: never log it in full |
| 3 | Processing code | Purchase, refund, cash withdrawal… |
| 4 | Transaction amount | In **minor units**, the smallest unit of the currency: 4250 = CHF 42.50 |
| 7 | Transmission date and time | Part of the key that identifies a message |
| **11** | **STAN — System Trace Audit Number** | A six-digit counter set by the sender. It restarts, so it is unique only together with terminal and date |
| 12 / 13 | Local time / local date | What the receipt shows |
| 22 | POS entry mode | How the card was read: chip, contactless, magnetic stripe, typed by hand |
| **37** | **RRN — Retrieval Reference Number** | Twelve characters that identify the transaction in later steps: reports, disputes, reversals |
| **38** | **Authorization code** | Six characters from the issuer: the proof of approval |
| **39** | **Response code** | `00` approved · `05` do not honour · `51` insufficient funds · `54` expired card · `91` issuer unavailable |
| 41 / 42 | Terminal ID / merchant ID | |
| 49 | Currency code | ISO 4217 numeric: **756 = CHF**, 978 = EUR, 840 = USD, 170 = COP |
| 55 | Chip data | The EMV data block, explained in §5 |

Two response codes deserve a comment. `05` ("do not honour") is a general refusal without a reason; show "declined" and do not retry automatically. `91` means that the scheme could not reach the issuer. That is a technical problem, so trying again later can make sense.

The *request* that Alice's terminal sent (`0100`) has no fields 38 and 39, because those come from the issuer. In return it carries what only the merchant's side knows: the card data (2 and 55), the entry mode (22, for example `071` for a contactless chip), the terminal and merchant IDs (41 and 42). The response repeats the STAN (11).

### 3.5 Matching a response to its request

One network connection carries many transactions at the same time, and responses can come back in a different order. The sender therefore keeps a table of open requests. The key is usually STAN + terminal ID + transmission date. When a `0110` arrives, the sender looks up the key. If it finds the open request, it completes it. If the request has already timed out, the response is **late**, and the sender must not treat it as a normal approval (§4).

> 💡 Every network has its own dialect of ISO 8583: field lengths, sub-fields, private-use elements (DE 48, 60–63, 120–127). "We speak ISO 8583" really means "we implemented the specification of acquirer X". That's why acquirer integrations are a specialist skill, and why wallee advertises a role for exactly that.

### 3.6 The section in one minute

An ISO 8583 message is an MTI, a bitmap and up to 128 numbered fields. The MTI says class and function: `0100`/`0110` authorization, `0400`/`0410` reversal, `0420`/`0430` reversal advice. The bitmap says which fields are present. The fields to remember are 4 (amount in minor units), 11 (STAN), 37 (RRN), 38 (authorization code), 39 (response code), 49 (currency, 756 for CHF) and 55 (chip data). Each acquirer has its own dialect.

---

## 4. Every operation, and why it exists

This is the vocabulary you claimed on your CV. Each operation exists to solve a specific problem.

### 4.1 The overview

| Operation | When | Direction of money | Initiated by | Why it exists |
|---|---|---|---|---|
| **Authorization** | At purchase | None (hold) | Merchant/terminal | Ask the issuer for permission and reserve funds |
| **Pre-auth / incremental auth** | Hotels, car rental, fuel | None (hold, adjustable) | Merchant | The final amount is unknown at the start |
| **Capture** | After goods or services are delivered | Instruction to move money | Merchant | Turn a hold into a payment, possibly for less than authorized |
| **Void** (cancel) | **Before clearing** | None, releases the hold | Merchant | The customer cancels at the till; cheaper and cleaner than a refund |
| **Reversal** | Technical failure or partial release | None, undoes the authorization | Terminal/acquirer system | **Outcome unknown, or hold no longer needed** |
| **Refund** (credit) | **After settlement** | Back to the cardholder (new transaction) | Merchant | Goods returned; the money has already moved |
| **Chargeback** | Often up to 120 days later, depending on the reason | Forced back to the cardholder | **Issuer**, usually after the cardholder's dispute | Consumer protection: fraud, non-delivery, duplicate charge |
| **Representment** | After a chargeback | Back to the merchant if won | Merchant/acquirer | The merchant contests the chargeback with evidence |

### 4.2 When the final amount is unknown

A fuel pump must know that the customer can pay *before* the fuel flows. A hotel does not know the minibar bill at check-in. They use a **pre-authorization**: an authorization for an estimated amount, which will be captured later for the real amount.

If the estimate becomes too low, an **incremental authorization** raises the hold. If the final amount is lower, the merchant captures less. That is a **partial capture**. The rest of the hold must be released, otherwise the customer cannot use that money until it expires.

```text
Check-in    authorize            500.00     hold 500.00
Day 2       incremental auth    +100.00     hold 600.00
Check-out   capture              420.00     420.00 will be paid
            release remainder    180.00     hold 0.00 after clearing
```

Two rules follow, and your code must enforce them: the captured total never exceeds the authorized total, and the refunded total never exceeds the captured total.

### 4.3 Void or refund?

Alice changes her mind two minutes after paying. No clearing record has been sent. The merchant **voids** the payment: the transaction is taken out of the batch and the hold is released (technically often with a reversal message to the issuer). Alice never sees a booking.

If she returns the goods a week later, the money has already moved from her bank to the shop. Nothing is left to cancel. The merchant makes a **refund**: a new transaction in the opposite direction, with its own reference, its own clearing and its own settlement. Alice sees two bookings, and the credit can take several days.

What about the hours in between, when the payment is captured but not yet settled? That depends on the provider. Some still allow a void until the cut-off, others accept a refund as soon as the payment is captured. Ask this question early in every integration, and let the provider's answer decide, not a time calculation in your code.

### The reversal is the one to understand deeply

**Scenario:** the terminal sends `0100`. The issuer approves and places a hold. The `0110` response is lost: a network failure, a timeout, a terminal that restarts.

Now **nobody on the merchant's side knows the outcome.** Compare three cases:

```text
(a) request lost          (b) response lost          (c) response late

term     host/issuer      term     host/issuer       term     host/issuer
 |--0100--X  |             |--0100---->| hold          |--0100---->| hold
 |           |             |  X--0110--|               |           |
 | timeout   |             | timeout   |               | timeout   |
 |           |             |           |               |<---0110---| too late
 no hold exists            a hold exists               a hold exists
```

At the moment of the timeout, all three look identical to the terminal: silence. So a timeout proves nothing. It is not a decline.

**Why not send the authorization again?** In cases (b) and (c) the issuer may treat the second request as a new payment and place a *second* hold. Alice has CHF 85.00 blocked for a purchase of 42.50. Some specifications do define a repeat message (`0101`) with the same STAN that the host recognises as a duplicate. You may use it only if your acquirer's specification says so. There is also a practical reason: Alice may have left, or paid in cash.

**Why not wait until the hold expires?** Because Alice's money is blocked for days for a purchase that never happened.

The protocol answer is the **timeout reversal**. If no response arrives within the timeout, the terminal or the acquirer host sends a reversal that says "undo this transaction". It repeats the identification of the original: STAN, terminal ID, date and time, and the RRN if it is known.

- If the original was approved, the hold is released.
- If the original never arrived, there is nothing to undo. The host confirms anyway.
- If the reversal is delivered twice, the second one finds a transaction that is already reversed, and changes nothing.

Because of the last two points, the reversal is **idempotent**: sending it once or five times has the same effect. That makes it safe to repeat, which the authorization is not. Reversals are therefore usually sent as store-and-forward advices (`0420`) and repeated until the `0430` arrives.

**What if the reversal overtakes the original?** The request could be delayed in a queue and reach the host after the reversal. A correct host remembers the reversal of an unknown transaction and refuses the original when it finally arrives. If you build the receiving side, you must store that "reversed" marker even when you find no original.

**What if the approval arrives late, in case (c)?** The terminal has already told the cashier "failed". The late approval must not turn the payment into a success. It is recorded, and the reversal continues.

```text
12:01:07  0100  STAN 000123, 42.50        ->  issuer approves, hold 42.50
12:01:37  timeout. State: unknown. Reversal stored on disk, then sent
12:01:37  0420  original STAN 000123      ->  lost
12:01:47  0420  repeated                  ->  hold released
12:01:48  0430  <- confirmed. State: reversed
```

> 🎯 **This is the answer that proves you've done payments, not just read about them:**
>
> "The hardest state in a card payment is *unknown*. You sent the authorization and never got the response, so you don't know whether there's a hold on the customer's card. You can't just retry, because that risks a second hold. The protocol answer is a timeout reversal: after the timeout, send a reversal that references the original by its trace number, and send it store-and-forward so it's retried until acknowledged. If the original was approved, the hold is released; if it never arrived, the reversal is a no-op. That makes the recovery idempotent.
>
> In the design that means an explicit `pending_reversal` state in the payment state machine and a reversal worker with retries — and it's exactly why idempotency keys and the outbox pattern matter: the reversal must be persisted in the same transaction as the decision to send it, or a crash between them leaves a hold nobody will ever release."

### 4.4 The payment as a state machine

The operations are only legal in certain situations. You cannot refund a declined payment or void a settled one. If these rules are spread over many `if` statements, one endpoint will forget one of them. A **state machine** puts them in one table: for each state, which events are allowed and which state comes next. Everything that is not in the table is refused.

```python
from enum import StrEnum


class State(StrEnum):
    PENDING = "pending"                     # authorization sent, no answer yet
    AUTHORIZED = "authorized"
    DECLINED = "declined"
    PENDING_REVERSAL = "pending_reversal"   # outcome unknown, must be undone
    REVERSED = "reversed"
    VOIDED = "voided"
    CAPTURED = "captured"
    SETTLED = "settled"
    REFUNDED = "refunded"


TRANSITIONS: dict[tuple[State, str], State] = {
    (State.PENDING, "approved"): State.AUTHORIZED,
    (State.PENDING, "declined"): State.DECLINED,
    (State.PENDING, "timeout"): State.PENDING_REVERSAL,
    (State.PENDING_REVERSAL, "approved"): State.PENDING_REVERSAL,    # late approval: keep reversing
    (State.PENDING_REVERSAL, "reversal_ack"): State.REVERSED,
    (State.REVERSED, "reversal_ack"): State.REVERSED,                # duplicate confirmation
    (State.AUTHORIZED, "void"): State.VOIDED,
    (State.AUTHORIZED, "capture"): State.CAPTURED,
    (State.CAPTURED, "settle"): State.SETTLED,
    (State.SETTLED, "refund"): State.REFUNDED,
}


class IllegalTransition(Exception):
    pass


def advance(state: State, event: str) -> State:
    try:
        return TRANSITIONS[(state, event)]
    except KeyError:
        raise IllegalTransition(f"{event!r} is not allowed in state {state.value!r}") from None


state = State.PENDING
for event in ["timeout", "approved", "reversal_ack", "reversal_ack", "capture"]:
    try:
        state = advance(state, event)
        print(f"{event:13} -> {state.value}")
    except IllegalTransition as error:
        print("refused:", error)
```

Output:

```text
timeout       -> pending_reversal
approved      -> pending_reversal
reversal_ack  -> reversed
reversal_ack  -> reversed
refused: 'capture' is not allowed in state 'reversed'
```

The second line is case (c): the late approval does not bring the payment back to life. The fourth line shows that a repeated message is harmless. The last line shows the protection: nobody can capture a reversed payment.

Simplification: one state per payment is not enough for several partial captures or refunds. Then you keep amounts (authorized, captured, refunded) next to the state and check them in each operation. Two requests can also arrive at the same moment, so the change must be protected in the database, with a row lock or a version column. `week1_databases/01_acid_and_isolation.md` shows both.

### 4.5 The section in one minute

A void cancels before clearing, a refund returns money after settlement as a new transaction, a chargeback is forced by the issuer. A reversal undoes an authorization, above all when its outcome is unknown. A timeout proves nothing, so you neither retry nor assume a decline. You store the intent to reverse, send the reversal with the original's identifiers, and repeat it until it is confirmed. A state machine makes the legal steps explicit and refuses the rest.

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

### 5.1 The problem: static data can be copied

The magnetic stripe on a card contains the PAN, the expiry date and a few codes. It is the same data on every payment. A thief who copies it once can write it on an empty card and pay with it. The issuer sees correct data and has no way to notice.

**EMV** is the standard for chip cards, named after Europay, Mastercard and Visa. A chip is a small computer that holds a **secret key** and never shows it to anyone. For each payment it calculates a new code from that key and the details of this payment. A copied code is worthless for the next payment, because the next payment needs a different one.

The code is a **MAC (message authentication code)**: a short value calculated from a message and a secret key. Whoever knows the key can check that the message is genuine and unchanged. Without the key you cannot produce it. In EMV it is called a **cryptogram**.

How can the issuer check it? It knows the same key. The issuer owns a master key in secure hardware and derives each card's key from the master key and the PAN. The card gets its derived key when it is produced.

### 5.2 One chip payment, step by step

1. **Select the application.** The terminal and card agree on an application, for example "Visa credit". Each has an identifier, the **AID**. The terminal then reads the card data.
2. **Verify the cardholder.** The rules for this are the **CVM (cardholder verification method)**: PIN checked by the issuer (online PIN), PIN checked by the chip (offline PIN), signature, or nothing for small contactless amounts (up to CHF 80 in Switzerland). With Apple Pay or Google Pay the phone checks the face, fingerprint or passcode. That is a **CDCVM**, a consumer-device CVM.
3. **Decide online or offline.** The terminal and card check their risk rules. The card can approve offline (rare now), decline, or ask to go online.
4. **Compute the ARQC.** To go online, the card calculates the **ARQC (authorization request cryptogram)** over the amount, the currency, the date, a random number from the terminal, and its own transaction counter.
5. **Ask the issuer.** The cryptogram and its input travel in **DE 55** of the authorization message. The issuer derives the card key, repeats the calculation, and compares. If the results are equal, the genuine chip was present and the data is unchanged. The issuer decides, and may return an **ARPC (authorization response cryptogram)**, which proves to the card that the answer came from the real issuer.

Each input of the ARQC stops one attack:

| Input | What it prevents |
|---|---|
| Amount and currency | Changing CHF 4.25 into CHF 425.00 on the way |
| Unpredictable number (random, from the terminal) | Recording a cryptogram today and using it in another terminal tomorrow |
| ATC (application transaction counter) | Sending the same cryptogram twice: the counter only goes up |

What EMV does **not** protect: online shopping, where the cardholder types the PAN and no chip is involved. When chip cards arrived, fraud moved there. That is the reason for §7.

> 💡 **Why the application transaction counter matters to a backend engineer:** it only goes up. An issuer that sees a value it has already accepted knows that something was replayed. It is the same idea as a monotonic sequence number that protects your own consumers against duplicate messages.

### 5.3 Reading the chip data: TLV

DE 55 contains many optional items of different length, so it needs a self-describing format: **TLV (tag, length, value)**. The tag says what it is, the length says how many bytes follow, then comes the value.

```text
9F02        06          00 00 00 00 42 50
tag         length      value
amount      6 bytes     BCD digits 000000004250 -> 42.50
```

The parser must know where the tag ends. A tag is one byte, but if its lowest five bits are all 1, another byte follows. `9F` is binary `1001 1111`, so `9F02` is a two-byte tag. `95` is `1001 0101`, so it is complete. The length is one byte up to 127. If the highest bit is set, the lower seven bits say how many length bytes follow: `81 C8` means "one length byte, value 200".

| Tag | Meaning |
|---|---|
| `9F26` | Application cryptogram (the ARQC itself) |
| `9F27` | Cryptogram information data: which type of cryptogram |
| `9F36` | Application transaction counter |
| `9F37` | Unpredictable number from the terminal |
| `9F02` | Amount, authorised |
| `5F2A` | Transaction currency code |
| `95` | Terminal verification results: a set of bits that says which checks failed |

```python
def parse_tlv(data: bytes) -> dict[str, bytes]:
    """Minimal EMV TLV parser: one level, tags of 1-2 bytes."""
    out: dict[str, bytes] = {}
    i = 0
    while i < len(data):
        tag = data[i:i + 1]
        i += 1
        if tag[0] & 0x1F == 0x1F:              # low five bits all set: second tag byte follows
            tag += data[i:i + 1]
            i += 1
        length = data[i]
        i += 1
        if length & 0x80:                      # long form: next n bytes hold the length
            n = length & 0x7F
            length = int.from_bytes(data[i:i + n], "big")
            i += n
        value = data[i:i + length]
        if len(value) != length:
            raise ValueError(f"tag {tag.hex()} is truncated")
        out[tag.hex().upper()] = value
        i += length
    return out


blob = bytes.fromhex("9F0206000000004250" "5F2A020756" "9F360200A3")
for tag, value in parse_tlv(blob).items():
    print(tag, value.hex())
print("ATC as a number:", int.from_bytes(parse_tlv(blob)["9F36"], "big"))
```

Output:

```text
9F02 000000004250
5F2A 0756
9F36 00a3
ATC as a number: 163
```

The amount and the currency are BCD digits: CHF 42.50 and code 756. The counter is a normal binary number: `00A3` is 163. Mixing up these two encodings is a classic terminal bug.

### 5.4 The section in one minute

Magnetic stripe data is static, so it can be cloned. A chip holds a key that only the issuer also knows, and protects each payment with a fresh cryptogram, the ARQC, over amount, currency, a terminal random number and a counter. Stolen transaction data cannot be reused. The data travels as TLV in DE 55. EMV protects payments with a present card; online payments need 3-D Secure.

---

## 6. Tokenization, PCI DSS and keeping card data out of your systems

### 6.1 What counts as card data

Whoever has a PAN and an expiry date can try to pay with them in some online shops. So card data in a database, a log file or a support ticket is money lying around. The card industry divides it into two groups with different rules:

| Group | Contents | After authorization |
|---|---|---|
| **Cardholder data** | PAN, name, expiry date, service code (three digits that say where and how the card may be used) | May be stored if there is a business need. The PAN must be made unreadable |
| **Sensitive authentication data** | Full track data (the content of the magnetic stripe or its copy on the chip), CVV/CVC (the 3 or 4 printed digits), PIN and PIN block (the encrypted PIN) | **Must not be stored**, not even encrypted |

Why the stricter rule for the second group? These values exist only to prove "the real card or cardholder is here, now". After the authorization they have no legitimate use for a merchant. For a thief they are exactly the missing piece.

### 6.2 PCI DSS in one paragraph

The **Payment Card Industry Data Security Standard (PCI DSS)** applies to everyone who stores, processes or transmits card data. It is a contract rule of the card schemes, not a law: the acquirer requires it from the merchant. The current version is **4.0.1**. Version 3.2.1 was retired in March 2024, and the requirements that version 4 had marked as "future-dated" became mandatory on 31 March 2025. There are twelve requirement areas: network security, secure configuration, protecting stored data, encryption in transit, malware protection, secure development, access control, authentication, physical security, logging and monitoring, testing, and policy. Large companies are audited by an external assessor. Small ones fill in a **self-assessment questionnaire (SAQ)**; the less card data they touch, the shorter it is.

**The rules a backend engineer must never break:**

1. **Never store sensitive authentication data after authorization.** Not encrypted, not "temporarily".
2. **Mask the PAN wherever it is displayed**: at most the BIN and the last four digits, unless a documented business reason exists.
3. **Never log a PAN.** Logs are a common accidental store of card data: a debug line with a request body is enough. Remove it in the logger, not at each call site, because one call site will be forgotten. A filter is shown in `week7_security_design/01_owasp_web_security.md` §5.
4. **Encrypt stored PANs, and keep the keys elsewhere.** Keys belong in an **HSM (hardware security module)**, a tamper-resistant device that uses keys but never reveals them, or in a cloud **KMS (key management service)**, which is an API in front of such devices.

### 6.3 The engineering answer to PCI: shrink the scope

**Scope** is the set of systems to which the requirements apply: all systems that touch card data, plus the systems connected to them that could affect their security. In a flat network with one service that handles PANs, almost everything is in scope. So the best strategy is architectural: **make sure card data never reaches most of your systems.**

| Technique | How it shrinks scope |
|---|---|
| **P2PE** (point-to-point encryption) | The terminal encrypts the card data at the moment of reading. Only the processor's HSM can decrypt it. Your backend passes on bytes that it cannot read |
| **PSP tokenization** | The provider stores the PAN in its vault and gives you a **token**, a random stand-in. You store the token and use it for later charges and refunds |
| **Network tokens** | The scheme issues a replacement number for one merchant or one device. The number in Apple Pay is one. It keeps working when the plastic card is replaced |
| **Hosted payment page or fields** | The browser sends the card data directly to the PSP. It never touches your servers |

```text
Without P2PE and tokens                With P2PE and tokens

terminal --PAN--> your backend         terminal --ciphertext--> your backend --> processor
                    |     |                                        |               HSM decrypts
                 database logs                                     |<-- token, last 4 --|
all in scope                                                    stores token + last 4
```

A token differs from an encrypted PAN. An encrypted PAN can be turned back into the PAN by anybody who gets the key. A PSP token has no mathematical relation to the PAN; it is a key into the provider's vault, and it works only for your merchant account. If your database is stolen, the thief cannot pay with it elsewhere.

"Out of scope" doesn't mean "no duties". A shop with hosted fields must still protect the page that loads them, because a malicious script there could read the card data before the PSP does.

> 🎯 "On PCI, the most effective control is architectural, not procedural: keep card data out of your systems entirely. Terminals encrypt at the read head, the gateway tokenizes, and the backend services only ever handle tokens and masked PANs. That takes most of the codebase out of PCI scope, which is far cheaper and safer than securing every service to the card-data standard."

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

### 7.1 The problem: online there is no chip

In an online shop the customer types the PAN, the expiry date and the CVV. A thief who has stolen these three values can do the same. This is a **card-not-present (CNP)** payment. The issuer sees correct data but doesn't know who typed it.

**3-D Secure (3DS)** adds a direct conversation between the issuer and the cardholder *before* the authorization. The current generation is EMV 3DS, often called 3DS2. "3-D" stands for three domains: the issuer's side, the acquirer's side, and the scheme's infrastructure between them.

### 7.2 The flow

```text
Alice's browser     Shop / PSP          Scheme            Issuer's ACS
      |-- pay ---------->|                  |                    |
      |                  |-- device, amount, address, history -->|
      |                  |                  |       risk decision|
      |                  |<------------- frictionless: OK -------|   most payments
      |                  |                                       |
      |                  |<------------- challenge needed -------|   risky payments
      |<====== confirm in the banking app =====================>|
      |                  |<------------- result + proof ---------|
      |                  |-- normal authorization + proof ------>|   as in §2
```

The **ACS (access control server)** is the issuer's authentication system. The shop's provider sends it data about the device, the amount and the customer. The issuer compares this with what it knows. If the risk looks low, it confirms without asking Alice; this is the **frictionless** flow. Otherwise it starts a **challenge**: Alice confirms in her banking app, with a fingerprint or a code.

The result includes a cryptographic proof, which the shop's provider adds to the authorization request. Note the order: 3DS answers "is this the cardholder?", the authorization answers "will the issuer pay?". A payment can pass 3DS and still be declined for insufficient funds.

For the backend this means one more asynchronous state. The customer leaves your page and may never come back, so a payment can stay in `awaiting_authentication`. It needs a timeout, and the result must come from the provider's webhook or API, never only from the browser redirect, which the customer can close or forge.

### 7.3 Strong customer authentication: the legal side

In the **EU**, the payment services directive **PSD2** requires **strong customer authentication (SCA)** for most electronic payments that the payer starts. SCA means two independent factors out of three: something you *know* (password), *have* (phone) or *are* (fingerprint). 3DS is the usual way to do SCA for online card payments.

There are exemptions, for example online payments up to EUR 30 (with limits on how many in a row), low-risk payments according to a transaction-risk analysis, and merchants the payer has put on a trusted list. Recurring payments started by the merchant are outside the rule after a first authenticated payment. The issuer can always refuse an exemption and ask for authentication. The response is then a **soft decline**: "repeat with 3DS".

The successors of PSD2 are a new directive (PSD3) and a regulation (PSR). The European Parliament gave its final approval on 15 December 2026; their publication in the Official Journal wasn't confirmed at the time of checking. The PSR starts to apply 21 months after it enters into force, so PSD2 still applies today.

**Switzerland is not in the EU, and PSD2 is not Swiss law.** Swiss issuers and merchants use 3DS widely because of the scheme rules and the liability shift. If the merchant's provider is in Switzerland and only the issuer is in the EU, SCA is not strictly mandatory ("one-leg-out"), but the issuer may still demand it. A shop that sells to EU customers therefore needs 3DS in practice.

### 7.4 The liability shift

Without 3DS, the merchant usually pays for fraud in online payments, through a chargeback. If the payment was authenticated with 3DS, liability for fraud generally moves to the issuer: the issuer said "this was my customer". This is why merchants use it even where no law requires it. It covers fraud only. A customer who never received the goods can still dispute the payment.

The cost is **conversion**: some customers give up at the challenge. So merchants tune when to ask for exemptions, and measure both fraud and abandoned payments.

---

## 8. Money flow: interchange, fees and settlement

### 8.1 Who takes what from CHF 100.00

The merchant pays for card acceptance. The total price is the **MDR (merchant discount rate)**. It has three parts. The interchange rate below is a real Swiss average for domestic consumer credit cards; the other two rates are invented for the example.

```text
Alice pays                                          CHF 100.00
  interchange fee   0.44 %   -> issuer                    0.44
  scheme fees       0.10 %   -> Visa / Mastercard         0.10
  acquirer markup   0.66 %   -> acquirer                  0.66
                    ------                               -----
  MDR               1.20 %                                1.20
Merchant receives                                   CHF  98.80
```

**Interchange** goes from the acquirer to the issuer. It looks strange at first: the bank that approves the payment gets paid by the other side. The reason is that the issuer carries the credit and fraud risk and runs the card programme, while the merchant's side profits from the sale.

Interchange is regulated in many places. In the EU the cap for consumer cards is **0.2 %** for debit and **0.3 %** for credit. In Switzerland there is no such law. The competition authority (COMCO) has settlements with the schemes instead: 0.44 % on average for domestic credit cards, and for domestic debit payments in shops 0.12 % (Mastercard, 2024, physical card only, without phones) and 0.15 % on average (Visa, 2025).

There are two ways to price this. With **blended** pricing the merchant pays one rate for everything. With **interchange++** the merchant sees the three parts separately for each transaction. Many contracts also add a fixed fee, for example CHF 0.10 per transaction. On a coffee for CHF 4.00 this alone is 2.5 %.

The acquirer pays out either **net** (98.80, fees already subtracted) or **gross** (100.00, with a separate fee invoice). Net is common, and it means that the amount on the bank statement never equals the amount of the sales. The acquirer's **settlement report** explains the difference line by line.

### 8.2 The ledger: double entry from zero

Where should your system store "how much do we owe this merchant"? The tempting design is a `balance` column: `UPDATE merchants SET balance = balance + 98.50`. When the number is wrong, you cannot find out why, because the history is gone.

A **ledger** stores movements instead of balances. In **double-entry bookkeeping**, each event is one **journal entry** made of two or more **postings**, and the postings of an entry must sum to zero. Money never appears or disappears; it moves from one account to another. The balance is the sum of the postings.

Bookkeepers call the two directions **debit** and **credit**. Forget the everyday meaning. In code you can write a debit as a positive and a credit as a negative number:

| Kind of account | Example | Normal sign |
|---|---|---|
| **Asset**: what we have or others owe us | `bank`, `acquirer_receivable` | + (debit) |
| **Expense**: what it cost us | `acquirer_fees` | + (debit) |
| **Liability**: what we owe others | `merchant_payable` | − (credit) |
| **Income**: what we earned | `fee_income` | − (credit) |

Now the CHF 100.00 payment in the books of a PSP. The PSP pays its acquirer 1.20 % and charges the merchant 1.50 %. All amounts are in CHF.

| # | Event | `bank` | `acquirer_receivable` | `merchant_payable` | `fee_income` | `acquirer_fees` | Sum |
|---|---|---|---|---|---|---|---|
| 0 | Authorization | | | | | | no entry |
| 1 | Capture | | +100.00 | −98.50 | −1.50 | | 0 |
| 2 | Acquirer settles net | +98.80 | −100.00 | | | +1.20 | 0 |
| 3 | Payout to the merchant | −98.50 | | +98.50 | | | 0 |
| | **Balance** | **+0.30** | **0.00** | **0.00** | **−1.50** | **+1.20** | **0** |

Read it row by row:

- **Row 0.** An authorization moves no money, so it creates no posting. It lives in the payment's state.
- **Row 1.** After the capture, the acquirer owes us 100.00. We owe the merchant 98.50, and 1.50 is our income.
- **Row 2.** The acquirer has paid. Its debt is zero. We received 98.80, and 1.20 was our cost.
- **Row 3.** We have paid the merchant. That debt is zero as well.
- **Result.** 0.30 stays in the bank, which is the income of 1.50 minus the cost of 1.20.

A refund of CHF 30.00 a week later is a *new* entry, not a change of row 1: `merchant_payable` +30.00 and `acquirer_receivable` −30.00. The acquirer will subtract the 30.00 from what it pays us next. The merchant's balance is now +30.00: the merchant owes *us* money, and we subtract it from the next payout. If the merchant has gone out of business, we lose it. That is the merchant risk from §1, visible in the books.

```python
from collections import defaultdict

Posting = tuple[str, int]              # (account, amount in Rappen; + debit, - credit)
journal: list[tuple[str, list[Posting]]] = []


def post(description: str, postings: list[Posting]) -> None:
    total = sum(amount for _, amount in postings)
    if len(postings) < 2 or total != 0:
        raise ValueError(f"unbalanced entry {description!r}: off by {total}")
    journal.append((description, postings))


def balances() -> dict[str, int]:
    result: dict[str, int] = defaultdict(int)
    for _, postings in journal:
        for account, amount in postings:
            result[account] += amount
    return dict(result)


post("capture", [("acquirer_receivable", 10000), ("merchant_payable", -9850), ("fee_income", -150)])
post("settlement", [("bank", 9880), ("acquirer_fees", 120), ("acquirer_receivable", -10000)])
post("payout", [("merchant_payable", 9850), ("bank", -9850)])
post("refund", [("merchant_payable", 3000), ("acquirer_receivable", -3000)])

for account, amount in balances().items():
    print(f"{account:20} {amount / 100:8.2f}")
print("sum of all balances ", sum(balances().values()))

try:
    post("typo", [("bank", 9880), ("acquirer_receivable", -10000)])
except ValueError as error:
    print(error)
```

Output:

```text
acquirer_receivable    -30.00
merchant_payable        30.00
fee_income              -1.50
bank                     0.30
acquirer_fees            1.20
sum of all balances  0
unbalanced entry 'typo': off by -120
```

The refused entry shows the value of the method. Somebody forgot the fee, and the ledger refused it before it was stored. (The division by 100 is only for printing.)

Three rules make a ledger trustworthy. Entries are **append-only**: a mistake is corrected with a new, opposite entry. Each entry has a **unique reference** to its cause, such as `capture:pay_123`, so a repeated message cannot book twice. The entry is written in the **same database transaction** as the state change of the payment.

What double entry cannot find: an entry that is balanced but wrong, or an entry that is missing. For that you must compare with the outside world.

### Reconciliation — three-way

**Reconciliation** compares independent records of the same money. There are three:

| Source | What it says |
|---|---|
| **Your ledger** | What you believe happened |
| **Acquirer settlement report** | What the acquirer believes it paid out, transaction by transaction, with fees |
| **Bank statement** (in Switzerland: an ISO 20022 **camt.053** file) | What money actually arrived |

A difference is called a **break**. Here is one day, 14 December:

| Payment | Our ledger | Acquirer report | Fee | Difference |
|---|---|---|---|---|
| P1 | 42.50 | 42.50 | 0.51 | 0.00 |
| P2 | 80.00 | — | | 80.00 |
| P3 | 120.00 | 100.00 | 1.20 | 20.00 |
| P4 (captured 23:58) | 60.00 | — | | 60.00 |
| P5 | — | 25.00 | 0.30 | −25.00 |
| **Total** | **302.50** | **167.50** | **2.01** | **135.00** |

The bank statement shows one credit of CHF 165.49.

- **Report against bank:** 167.50 − 2.01 = 165.49. They agree.
- **Ledger against report:** they differ by 135.00, and the four lines explain it completely: 80 + 20 + 60 − 25 = 135.

Now each break needs a cause, not only a number:

```python
from datetime import datetime

ledger: dict[str, tuple[int, datetime]] = {
    "P1": (4250, datetime(2026, 12, 14, 12, 1)),
    "P2": (8000, datetime(2026, 12, 14, 13, 20)),
    "P3": (12000, datetime(2026, 12, 14, 15, 5)),
    "P4": (6000, datetime(2026, 12, 14, 23, 58)),
}
report: dict[str, tuple[int, int]] = {"P1": (4250, 51), "P3": (10000, 120), "P5": (2500, 30)}
bank_credit = 16549
cut_off = datetime(2026, 12, 14, 23, 0)

assert sum(gross - fee for gross, fee in report.values()) == bank_credit

for payment_id in sorted(ledger.keys() | report.keys()):
    if payment_id not in ledger:
        kind = "missing in our ledger"
    elif payment_id not in report:
        late = ledger[payment_id][1] >= cut_off
        kind = "timing: expect it in the next report" if late else "missing at the acquirer"
    elif ledger[payment_id][0] != report[payment_id][0]:
        kind = f"amount differs by {ledger[payment_id][0] - report[payment_id][0]}"
    else:
        kind = "matched"
    print(payment_id, kind)
```

Output:

```text
P1 matched
P2 missing at the acquirer
P3 amount differs by 2000
P4 timing: expect it in the next report
P5 missing in our ledger
```

| Break | Likely cause | What to do |
|---|---|---|
| **P2** missing at the acquirer | We reversed it after a timeout but our state still says captured, or the capture never arrived | Read the message log of P2. Correct our state, or send the capture again with the same key |
| **P3** amount | A partial capture of 100.00 that we recorded as 120.00, or a currency conversion | Compare with the capture request. Book a correcting entry |
| **P4** timing | Captured after the cut-off | Nothing today. If it is missing tomorrow too, it becomes a P2 |
| **P5** missing in our ledger | A timeout that was really approved, our reversal never got through, and the acquirer captured the sale automatically | A customer has paid for nothing: refund or void it, then find out why the reversal failed |

**Every break must be explained, not only counted.** Two breaks of +80 and −80 give a total difference of zero and are still two mistakes. Keep the open breaks in a table with an age, and alert on breaks older than two days. The lab builds exactly this job (`practice/U10_payments_domain.md`, P10.2).

### 8.3 The section in one minute

The merchant pays the MDR: interchange for the issuer, scheme fees, and the acquirer's markup. The payout usually arrives net and as one sum per day. A double-entry ledger records each event as postings that sum to zero, append-only, in the same transaction as the state change; an authorization creates no posting. Reconciliation compares the ledger, the acquirer's report and the bank statement. Typical breaks are missing transactions, different amounts, timing around the cut-off, and fees.

---

## 9. Chargebacks — and how engineering prevents them

### 9.1 The life of a dispute

Alice sees CHF 80.00 on her statement and doesn't recognise it. She tells her bank. The issuer opens a dispute, and the money is taken back through the scheme:

```text
Day 0     Payment of 80.00
Day 45    Alice disputes it with her issuer
Day 47    Chargeback: issuer <- scheme <- acquirer <- merchant   80.00
          The acquirer also charges the merchant a dispute fee
Day 60    Representment: the merchant sends evidence (receipt, delivery proof, 3DS result)
Day 75    The issuer accepts the evidence -> the money returns to the merchant
          or rejects it -> further stages, at the end the scheme decides (arbitration)
```

The day numbers are an example. The issuer usually has up to 120 days to start a dispute. For services delivered later, such as a flight or a concert, the clock can start at the delivery date, with an outer limit of about 18 months. The merchant has much less time to answer, often two to four weeks. So a payment is never completely final when it settles, and your data must stay available for well over a year.

A chargeback costs more than the amount: the goods are gone, the fee stays, and staff time is needed. Schemes also watch each merchant's chargeback rate. Above a limit, the merchant pays penalties and can lose the right to accept cards.

### 9.2 The reasons, and the engineering levers

Each chargeback carries a **reason code**. The codes belong to four families: **fraud**, **authorization** problems (for example, captured after the authorization expired), **processing errors** (including **duplicate processing**), and **consumer disputes** (not received, not as described, credit not processed).

| Chargeback reason | Prevention |
|---|---|
| Duplicate processing | **Idempotency keys** from the client to the acquirer; duplicates recognised on retries |
| Processing error, wrong amount | State machine guards: captured ≤ authorized; the currency cannot change |
| Credit not processed (a promised refund never arrived) | A refund pipeline with outbox, retries and reconciliation |
| Fraud (card-not-present) | 3DS, fraud scoring |
| Not recognised by the customer | A clear merchant name on the statement, a receipt by email |

For representment you need evidence: who did what, when, with which result. An append-only audit trail delivers it. A row that was updated ten times doesn't.

> 🎯 "A meaningful share of chargebacks come from engineering failures, not fraud — duplicate charges from retries without idempotency, refunds that silently failed, amounts that drifted. So I treat idempotency, an append-only audit trail and reconciliation as revenue protection, not just correctness."

---

## 10. The engineering rules, collected

1. **Money is integer minor units + an ISO 4217 currency.** Never a float: `0.1 + 0.2` is `0.30000000000000004`. Respect the currency's **exponent**, the number of decimal digits: 2 for CHF and EUR, 0 for JPY, 3 for a few currencies such as KWD and BHD. The integer 4250 means CHF 42.50 but JPY 4250.
2. **Authorized ≠ captured ≠ settled.** Model each separately (§2).
3. **"Unknown" is a real state.** Timeouts produce it; reversals or status queries resolve it (§4).
4. **Every external call is retried, so every handler is idempotent.** Keys at every hop (§10b).
5. **Persist the intent before you act** (outbox): the decision to reverse, refund or notify must be in the same transaction as the state change.
6. **Card data stays out**: P2PE, tokens, masked PANs, scrubbed logs (§6).
7. **Keys live in HSMs or a KMS**, never in code or config. Terminals often use **DUKPT (derived unique key per transaction)**: each transaction is encrypted with its own key, derived from a base key that never leaves the HSM. One compromised transaction key exposes one transaction.
8. **Everything is reconciled.** If you can't explain the difference between your ledger and the bank statement, you have a bug you haven't found yet.

One more trap belongs to rule 1: **percentages and splits**. A fee of 1.2 % on CHF 42.55 is 0.5106, so somebody must round, and the rule must be written down. When you split CHF 100.00 between three parties, three times 33.33 is 99.99. Give the last Rappen to one party explicitly:

```python
def allocate(amount: int, parts: int) -> list[int]:
    """Split minor units so that the parts always sum to the amount."""
    base, rest = divmod(amount, parts)
    return [base + 1 if i < rest else base for i in range(parts)]


print(allocate(10000, 3), sum(allocate(10000, 3)))
```

Output:

```text
[3334, 3333, 3333] 10000
```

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

The rules above, assembled into one design. The reasons behind each step — why a timeout proves nothing, why delivery is at least once — are derived in `foundations/06_distributed_systems.md` §5.

Consider an API that allows a customer to pay an invoice. The architecture includes a Django API, a relational database, a payment provider, a background worker with a message broker, and an event consumer that updates invoice projections (read-only copies made for display) and sends notifications.

The desired business outcome: one logical payment request must not charge the customer twice, and the invoice must eventually reflect the confirmed payment.

### Identify the uncertainty

The API calls the provider. The provider may charge the customer, but the response may be lost. Therefore the API cannot conclude from a timeout that no charge occurred. This is the same problem as the lost `0110` in §4, one level higher.

### Define the logical operation

A customer double-clicks "Pay". A mobile app repeats a request after a network error. The server sees two requests and must know whether they mean one payment or two. Only the client knows, so the client says it: it creates an **idempotency key**, a random identifier such as a UUID, once per *intended payment*, and sends the same key with every attempt.

The server stores the key together with a **request hash**, a fingerprint of the normalised request body. If the same key comes with the same hash, it is a repetition: return the stored result. If the same key comes with a different hash, for example another amount, it is a client bug: refuse it.

The key identifies the logical payment, not an individual network attempt. A new key per attempt would protect nothing.

### Use a state machine

```text
created
   |
   v
pending_provider_confirmation ----timeout----> unknown
   |                 \                          |   |
   v                  v                         |   |
succeeded           failed  <----- resolved ----+   |
   |   ^                                            |
   |   +------------------ resolved ----------------+
   v
invoice_settlement_pending
   |
   v
completed
```

Real workflows need more states: authorization, capture, refund, cancellation, and provider-specific statuses. The important point is that an ambiguous timeout must not automatically become `failed`, because the provider may have completed the charge.

### Make provider calls idempotent

Send the same stable operation key to the provider if it supports idempotency keys. It then returns the original result for repeated requests. Check how long it remembers a key: some providers forget it after a day or so, and a retry after that is a new charge.

If the provider doesn't support keys, send your payment ID as the merchant reference. Before any retry, ask the provider whether a payment with that reference exists.

### Persist intent before asynchronous work

The API creates the payment operation in the local database and commits it *before* the provider is called. If the call is made by a worker, the API writes an **outbox** row in the same transaction: a row in a normal table that says "this message must be sent". A separate process, the **relay**, reads the outbox and publishes the messages to the broker. State and message are then saved together or not at all.

Why not publish to the broker directly? Because a crash between the commit and the publish loses the message, and publishing before the commit announces a payment that may be rolled back.

### Handle unknown outcomes explicitly

If the provider call times out:

- Do not assume the charge failed.
- Mark the operation as `unknown`.
- Retry with the same provider idempotency key, or query by merchant reference.
- If that also fails, try again later with growing pauses. A scheduled job looks for operations in state `unknown` and starts the worker again. Alert when one stays `unknown` for too long.

### Publish the result through an outbox

When the payment is confirmed, one local database transaction marks the operation as succeeded, writes the ledger entry, and inserts `PaymentSucceeded` into the outbox. The relay sends the event at least once, so it can arrive twice. Each consumer stores the event ID in the same transaction as its own effect and ignores an ID that it has already seen.

### The design as running code

The following program shows the core with SQLite and a fake provider whose first response is lost. It leaves out the web framework, the broker and the ledger.

```python
import hashlib
import json
import sqlite3


class FakeProvider:
    """Charges correctly, but the first response is lost on the way back."""

    def __init__(self) -> None:
        self.charges: dict[str, int] = {}
        self.calls = 0

    def charge(self, key: str, amount: int) -> str:
        self.calls += 1
        self.charges.setdefault(key, amount)        # same key: no second charge
        if self.calls == 1:
            raise TimeoutError
        return "succeeded"


db = sqlite3.connect(":memory:")
db.executescript("""
    CREATE TABLE payment (key TEXT PRIMARY KEY, request_hash TEXT NOT NULL,
                          amount INTEGER NOT NULL, status TEXT NOT NULL);
    CREATE TABLE outbox (id INTEGER PRIMARY KEY, type TEXT NOT NULL, payment_key TEXT NOT NULL);
""")


def accept(key: str, body: dict[str, str | int]) -> str:
    """API handler: store the intent once, return the current status."""
    request_hash = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
    with db:                                        # one transaction
        created = db.execute(
            "INSERT INTO payment VALUES (?, ?, ?, 'pending') ON CONFLICT (key) DO NOTHING",
            (key, request_hash, body["amount"]),
        ).rowcount
        if created:
            db.execute("INSERT INTO outbox (type, payment_key) VALUES ('ChargeRequested', ?)", (key,))
    stored_hash, status = db.execute(
        "SELECT request_hash, status FROM payment WHERE key = ?", (key,)
    ).fetchone()
    if stored_hash != request_hash:
        return "422 key reused with a different request"
    return f"202 {status}" if status in ("pending", "unknown") else f"200 {status}"


def process(key: str, provider: FakeProvider) -> None:
    """Worker: safe to run again for the same payment."""
    amount, status = db.execute("SELECT amount, status FROM payment WHERE key = ?", (key,)).fetchone()
    if status not in ("pending", "unknown"):
        return
    try:
        result = provider.charge(key, amount)       # outside any database transaction
    except TimeoutError:
        with db:
            db.execute("UPDATE payment SET status = 'unknown' WHERE key = ? AND status = 'pending'", (key,))
        return
    with db:
        changed = db.execute(
            "UPDATE payment SET status = ? WHERE key = ? AND status IN ('pending', 'unknown')", (result, key)
        ).rowcount
        if changed:
            db.execute("INSERT INTO outbox (type, payment_key) VALUES ('PaymentSucceeded', ?)", (key,))


provider = FakeProvider()
body: dict[str, str | int] = {"invoice": "INV-7", "amount": 4250}
print("first request ", accept("k-1", body))
print("double click  ", accept("k-1", body))
print("other amount  ", accept("k-1", {"invoice": "INV-7", "amount": 9900}))
process("k-1", provider)
print("after timeout ", accept("k-1", body))
process("k-1", provider)
process("k-1", provider)
print("after retry   ", accept("k-1", body))
print("provider calls", provider.calls, "| charges", provider.charges)
print("outbox        ", [row[0] for row in db.execute("SELECT type FROM outbox ORDER BY id")])
```

Output:

```text
first request  202 pending
double click   202 pending
other amount   422 key reused with a different request
after timeout  202 unknown
after retry    200 succeeded
provider calls 2 | charges {'k-1': 4250}
outbox         ['ChargeRequested', 'PaymentSucceeded']
```

What to see in it:

1. The primary key on `key` decides which request is first, also when two arrive at the same moment. A `SELECT` followed by an `INSERT` would leave a gap between the two.
2. The provider is called *outside* a database transaction. A slow provider must not hold a connection and locks.
3. After the timeout the customer is already charged, and our status is `unknown`, which is honest. HTTP status 202 means "accepted, not finished"; 422 means "understood, but refused".
4. The second call uses the same key. The provider was called twice and charged once.
5. The `WHERE … status IN` condition makes the final update safe if two workers run at the same time: only one of them changes the row and writes the event. (Simplification: a provider result of "declined" would need its own event.)

Now walk through the crash points, as an interviewer will:

| The process dies… | What is stored | How it recovers |
|---|---|---|
| before the first commit | nothing | the client retries with the same key |
| after the commit, before the call | `pending` and an outbox row | the relay delivers `ChargeRequested`, the worker charges |
| after the charge, before the update | `pending`, and the customer is charged | the message is delivered again; same provider key, no second charge |
| after the last commit | `succeeded` and an outbox row | the relay publishes; consumers ignore duplicates |

### Choose ordering scope

Events for one payment must be processed in the order its state machine needs. Events of different payments need no order between them. So partition the event stream by `payment_id`: the broker keeps the order inside a partition and works on many partitions in parallel. If several payments can affect one invoice, the rule "never collect more than the invoice total" belongs to the invoice, and those changes need a lock or version check on the invoice.

### Define degradation

Decide before the outage what each part does when a dependency fails:

- **Payment:** when the outcome is unknown, show "pending". Never claim success or failure too early.
- **Invoice display:** show the last confirmed state and say that a confirmation is pending.
- **Notifications:** retry in the background; an email must not block a payment.
- **Analytics:** buffer or drop under overload, according to business importance.

### What guarantees does this design actually provide?

- The API accepts one logical payment per idempotency key and rejects reuse with a different request.
- The provider request uses a stable key or reference.
- Local payment state and outbox intent commit atomically.
- Event publication is at least once, and consumers deduplicate in the same transaction as their effects.
- Ambiguous outcomes are resolved against the provider, and reconciliation (§8) finds what this misses.
- The design does **not** claim exactly-once delivery across every service.

This is a much stronger answer than "we use exactly-once processing", because you can defend each line.

---

## 11. Connect it to your Bold work — rehearse this

> "At Bold I built the flows for new POS terminal models on AWS. The terminals connect through IoT Core, routing rules pass the messages to Lambda, and our backend handles authorizations, voids and reversals. The parts I'd point at are the ones that exist because payments fail in specific ways. If an authorization comes back after the terminal has given up, we ____. We choose between a void and a refund by ____. A repeated message is recognised by ____. Card data is kept out of our services by ____."

The first two sentences are on your CV. Fill each blank with what your system really does, and drop a sentence if you don't know. The usual answers, for comparison: a timeout reversal (§4), whether the transaction has cleared (§4.3), an idempotency key at every hop (§10b), and encryption in the terminal plus tokens (§6.3). If your system does something else, say that, and say what you'd improve. **Never claim the ISO 8583 integration if a processor did it for you** — say "the processor handled the ISO 8583 host interface; we owned everything up to it." That's still a strong answer.

One precision for follow-up questions: MQTT has three delivery levels, and at-least-once is QoS 1, which is the usual choice here. `tooling/05_mqtt.md` explains the levels.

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
13. A CHF 100.00 sale, MDR 1.50 %, acquirer cost 1.20 %: write the ledger postings from capture to payout.
14. Why does an authorization create no ledger posting?
15. The process crashes after the provider charged the card but before your update. What happens next?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Cardholder, merchant, acquirer, issuer; the scheme connects them. The issuer approves, because it holds the account and loses the money if the cardholder can't pay.

**2.** Authorization: in real time, creates a hold, no money moves. Clearing: a batch at the end of the day that exchanges the final records, no money moves yet. Settlement: usually one to three business days later, banks pay their net positions and the acquirer pays the merchant minus fees.

**3.** The message type indicator: four digits for version, class, function and origin. Authorization `0100`/`0110`, reversal `0400`/`0410`, reversal advice `0420`/`0430`.

**4.** The STAN (DE 11) is the sender's six-digit trace counter. The RRN (DE 37) identifies the transaction in later processes. DE 39 is the issuer's answer, `00` for approved. The reversal repeats the original's STAN, terminal ID, date and time, and the RRN if known. After a timeout the RRN may be missing, so the STAN with terminal and date must be enough.

**5.** Void: merchant, before clearing, releases the hold. Reversal: terminal or acquirer system, when the outcome is unknown or a hold is no longer needed. Refund: merchant, after settlement, a new transaction. Chargeback: issuer, usually after the cardholder's dispute, often up to 120 days later.

**6.** After a timeout, the request, the response or nothing may be lost, and the sender cannot tell which. Repeating the authorization risks a second hold. The reversal says "undo the original": it releases the hold if there is one, does nothing if there isn't, and does nothing the second time. So it can be repeated until it is confirmed.

**7.** The chip calculates a new MAC for every payment with a key that never leaves it. A copied code fits only one payment. The ARQC is that cryptogram, sent to the issuer when going online. The ATC is the card's transaction counter; it is an input of the ARQC, and a repeated value reveals a replay.

**8.** For example: never store CVV, track data or PIN blocks after authorization; show at most the BIN and last four digits; never write a PAN to a log; encrypt stored PANs with keys kept in an HSM or KMS. Also: restrict and record access to card data.

**9.** With P2PE the terminal encrypts at reading and only the processor's HSM can decrypt, so your systems carry unreadable bytes. With tokenization the provider keeps the PAN and you store a stand-in that is useless elsewhere. Both keep card data out of most of your systems, and those need far fewer controls.

**10.** The issuer authenticates the cardholder before an online payment, silently from risk data or with a challenge in the banking app. If an authenticated payment is fraudulent, the loss generally moves from the merchant to the issuer. Disputes about undelivered goods are not covered.

**11.** Your ledger, the acquirer's settlement report, the bank statement (camt.053). Breaks: missing at the acquirer, missing in the ledger, different amount, timing around the cut-off; fees explain gross against net.

**12.** Duplicate charge: idempotency keys. Wrong amount: state machine with captured ≤ authorized. Promised refund never arrived: outbox, retries and reconciliation for refunds.

**13.** Capture: `acquirer_receivable` +100.00, `merchant_payable` −98.50, `fee_income` −1.50. Settlement: `bank` +98.80, `acquirer_fees` +1.20, `acquirer_receivable` −100.00. Payout: `merchant_payable` +98.50, `bank` −98.50. Each sums to zero, and 0.30 stays in the bank.

**14.** Because no money moves and nobody owes anything yet. The issuer only reserves an amount. The authorization is state of the payment and may expire, be voided or be captured for less.

**15.** The payment is still `pending`. The message is delivered again, because the worker never confirmed it. The worker calls the provider with the same key, the provider returns the original result without a second charge, and the worker stores it. If the provider has no idempotency keys, the worker must first query by merchant reference.

</details>
