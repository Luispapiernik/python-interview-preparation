# B4 — Card authorisation simulator

> You build a terminal, an acquirer, a card scheme and an issuer that exchange real ISO 8583 bytes, and you prove that no approved answer is ever lost, whatever the network and the processes do.

**Level:** project, stage 3 · **Needs:** B1, G9.7, G10.2 · **Look up:** R2, R4, R7, R13

---

## The task in one page

Ana pays CHF 42.50 at Café Luna. Four programs, each with its own database, must agree on one fact: does her bank hold the money for this sale, or not? Between them, messages get lost, come late, come twice and overtake each other. Programs are killed.

**The invariant that decides "done":** when the network has been quiet for a while, Bank A holds an amount *if and only if* the terminal says `approved`, and every payment is `approved`, `declined` or `reversed`.

Work in the order of `practice/00_PRACTICE_SYSTEM.md` §2. Write your prediction first, with a number: *if every timeout is treated as a decline, how many of 1,000 payments leave a hold that nobody claims, when 8% of the messages are lost and 8% come late?*

| Step | You build | Done when |
|---|---|---|
| 1 | The dialect: `iso.py` of G9.2 with the fields of R2 section 7 | T1, T2 |
| 2 | Issuer alone: decision, hold, cryptogram | T3, T4 |
| 3 | The chain, on a simulated clock and network | T5 |
| 4 | **The wrong way:** a timeout counts as a decline, nobody reverses. Measure, keep the number | T9 is red |
| 5 | Reversals, then stand-in with advices | T6 to T9 |
| 6 | Four real processes over TCP, killed at bad moments | T10 |
| 7 | End of day: clearing, books | T11, T12 |

You already have the ledger of B1, the hold table of G14.3, and the reversal worker of proof P5 in `lab/01_PROOFS.md`. P5 has one sender and one receiver. Here every hop is both.

## 1. The real system

In the four-party model, the merchant's bank (**acquirer**) and the cardholder's bank (**issuer**) meet through a **scheme**. G9.1 follows a request through all hops, G9.7 treats the missing answer.

```text
 WHO DOES WHAT

 Terminal           Acquirer             Scheme                 Issuer
 Café Luna          Bank B               network                Bank A
 ─────────          ────────             ───────                ──────
 reads the card     knows the merchant   routes by the first    checks chip, limits, money
 builds 0100        forwards             digits (BIN)           places the HOLD
 shows the result   sends the claims     stands in if the       books the sale when
 keeps a journal    keeps attempts       issuer is silent       the claim arrives
```

Two public facts behind the design: the rules of Interlink, a debit network of Visa, give the issuer 10 seconds, then the network answers for it, and the issuer is responsible for these approvals. Mastercard describes the same service, called **stand-in**, with parameters that the issuer sets. The messages follow ISO 8583, in the invented dialect of R2 section 7.

## 2. Simplifications

| Here | In reality |
|---|---|
| Trace number (field 11) and time (field 7) are set by the terminal and travel unchanged | Each hop has its own numbers and a table that connects them |
| One acquirer, one scheme, one issuer; prefixes `411111` and `400012` belong to Bank A | Thousands of issuers and large routing tables |
| The cryptogram is the HMAC model of G10.2 | EMV algorithms, keys inside an HSM |
| Purchases in CHF, no PIN, no partial approval | R2 has messages D, G and H for them: a good extension |
| The scheme doesn't check the chip when it stands in | Issuers can let the scheme check it |
| Interchange 0.70% and merchant fee 1.20% | Invented rates, as in R1 |

## 3. The two flows

**Information.** The good case is in G9.1. This is the case that the project is about:

```text
 Terminal             Acquirer               Scheme                 Issuer
    │──0100 (A)─────────▶│──0100──────────────▶│──0100───────────────▶│ hold 42.50
    │                    │                     │   ✗ ◀──0110──────────│ answer lost
    │                    │                     │ 10 s: stands in      │
    │      ✗ ◀──0110─────│◀──0110 (B)──────────│──0120 (K) approved──▶│ same key: still one hold
    │ 30 s: reverse      │                     │◀──0130 (L)───────────│
    │──0420 (E)─────────▶│ stores it           │                      │
    │◀──0430 (F)─────────│──0420──────────────▶│ stores it            │
    │ reversed           │◀──0430──────────────│──0420───────────────▶│ hold released
```

An **advice** (`0120`, `0420`) states a fact. The receiver can't refuse it and must confirm it. **A `0430` means "I have stored your reversal, and now it is my job"**, not "the issuer has released the hold". So each hop frees the one before it, and the terminal can take the next customer although Bank A is down.

**Money.** Authorisation moves nothing. Clearing creates debts, and settlement pays them:

```text
 12:01  authorisation   no balance changes            Ana's available amount  −42.50
 evening  clearing      Bank A owes the scheme's settlement 42.20, Ana's deposit −42.50
                        settlement owes Bank B 42.20, Bank B owes Café Luna 41.99
 next day settlement    central bank: Bank A −42.20, Bank B +42.20
```

## 4. Data model and postings

Each party has its own database. **No program reads another party's tables**; only the tests do.

### 4.1 The key of a message

`field 32 | field 41 | field 11 | field 7`, for example `123456|POS98765|000123|1214110107`. Every answer, advice and reversal must lead to this key. In a `0420` the values of 32, 11 and 7 come from field 90, *not* from the fields 7 and 11 of the reversal itself. Field 90 doesn't contain the terminal, so take it from field 41. It pads the acquirer with zeros (`00000123456`); the key uses the number without them, as in field 32. The year is missing in field 7: store the date of receipt beside the key.

### 4.2 Tables

| Party | Table | Columns beside the key | Constraint that matters |
|---|---|---|---|
| Terminal | `terminal_journal` | `bill_id`, `amount_minor`, `status`, `sent_at` | One live attempt per bill, below |
| Acquirer | `card_attempts` (G9.7, changed) | `status`, `response_code`, `answer`, `sent_at`, `amount_minor` | States of R13 `card_attempt` only. The primary key is the message key, and `payment_id` and `attempt_no` disappear: the acquirer doesn't know the café's bill |
| Scheme | `stand_in` | `card_token`, `amount_minor`, `response_code` | Sum per card ≤ limit, checked in the same transaction |
| Terminal, acquirer, scheme | `outgoing` | `mti`, `body`, `tries`, `next_try_at`, `confirmed_at` | Primary key (`message_key`, `mti`) |
| Issuer | `authorisations`, `holds` (G14.3), ledger | below | A hold for each approved key |

```sql
CREATE UNIQUE INDEX one_live_attempt ON terminal_journal (bill_id)
  WHERE status IN ('sent', 'approved', 'reversal_pending', 'cleared');

CREATE TABLE authorisations (                       -- issuer: one row per message key
  message_key   text PRIMARY KEY,
  received_at   timestamptz NOT NULL DEFAULT now(),
  card_token    text,                               -- never the card number
  amount_minor  bigint,
  state         text NOT NULL CHECK (state IN ('approved', 'declined', 'reversed')),
  decided_by    text NOT NULL CHECK (decided_by IN ('issuer', 'stand_in', 'reversal')),
  response_code char(2),
  answer        bytea,                              -- the exact 0110, for a repeated request
  hold_id       uuid REFERENCES holds (id),
  CHECK (state <> 'approved' OR (response_code = '00' AND hold_id IS NOT NULL))
);
```

A row with `state = 'reversed'` and `decided_by = 'reversal'` is the **marker**: a reversal came, and its original was never seen.

### 4.3 Postings

An approval, a decline, a stand-in and a reversal create **no** ledger entry. A test must check exactly that. The entries come with the claim. For the sale of 42.50, interchange is 42.50 × 0.70% = 0.2975, rounded to 0.30. The merchant fee is 42.50 × 1.20% = 0.51.

Books of Bank A (issuer), key `clearing:<record id>`, in the same transaction in which the hold becomes `captured`:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 42.50 | |
| `payable:scheme-settlement` | | 42.20 |
| `income:interchange` | | 0.30 |

Books of Bank B (acquirer), key `clearing:<record id>`:

| Account | Debit | Credit |
|---|---|---|
| `receivable:scheme-settlement` | 42.20 | |
| `expense:interchange` | 0.30 | |
| `merchant:cafe-luna` | | 41.99 |
| `income:merchant-fees` | | 0.51 |

Settlement, key `scheme-day:<date>`. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `payable:scheme-settlement` | 42.20 | |
| `bank:central-bank` | | 42.20 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 42.20 | |
| `receivable:scheme-settlement` | | 42.20 |

These are I1, Q1, I3 and Q3 of R1 with other amounts. Scheme fees are left out. Paying out the café belongs to B6.

## 5. Interfaces

### 5.1 Messages

Use A, B, C, E, F, I and J of R2 section 7 byte for byte. This project adds the stand-in advice:

| Message | Fields | Bitmap and size for sale A |
|---|---|---|
| K · `0120`, approved | 2, 3, 4, 7, 11, 12, 13, 14, 18, 22, 25, 32, 37, 38, 39, 41, 42, 49 | `723C44810EC08000`, 97 bytes |
| K · `0120`, refused, `39` = `91` | The same without 38 | `723C44810AC08000`, 91 bytes |
| L · `0130` | 3, 4, 7, 11, 12, 13, 32, 39, 41, 42, 49 | `3238000102C08000`, 63 bytes |

⚠️ In K and L the fields 7 and 11 are those of the **original** request, so that the issuer finds the same key. A reversal has its own 7 and 11 and names the original in field 90. Field 55 isn't repeated in K.

**Frame on TCP:** two bytes with the length of the message, high byte first, not counting themselves. Message A goes out as `00 C2` and 194 bytes. On a new connection the caller sends `0800` with field 70 = `001` and sends nothing else before the `0810`. Answers come in any order, so match by key.

**A message that can't be unpacked** gets no answer. Count it, log its length and the error, never its content. The sender's timer does the rest.

### 5.2 Time and codes

| Setting | Value | Reason |
|---|---|---|
| Terminal, acquirer, scheme wait | 30 s, 20 s, 10 s | Shorter towards the issuer (G9.7) |
| Pause before repeating an advice | 10 s, then doubled, at most 60 s, plus jitter; no end | An advice is never given up |
| Stand-in, per payment and per card | CHF 50.00 and CHF 80.00 until the issuer answers again | As in G9.1. A sale leaves the sum when the issuer has confirmed its advice: from then on, the issuer counts it |

| `39` | Given by | When |
|---|---|---|
| `00` | Issuer, scheme | Approved |
| `51`, `54`, `14` | Issuer | No money, expired, unknown card |
| `82` | Issuer | Wrong cryptogram, field 4 different from tag `9F02`, or a chip counter that was used under another key |
| `30` | Acquirer | Entry mode `05` or `07` without field 55 |
| `15` | Scheme | No issuer for this number |
| `91` | Scheme, acquirer | Outside the stand-in limits; no answer from the next hop |
| `12` | Issuer | Currency isn't that of the account |
| `05` | Any | The key is already reversed |

### 5.3 Python

The logic has no sockets, no `datetime.now()` and no `random()`. Everything comes from `Env`. Then one simulator can run thousands of histories in seconds, and the TCP version runs the same classes.

```python
from typing import Literal, Protocol

Hop = Literal["terminal", "acquirer", "scheme", "issuer"]


class Env(Protocol):
    def now(self) -> float: ...                                    # seconds, moved by the test
    def send(self, to: Hop, mti: str, values: dict[int, str]) -> None: ...
    def timer(self, seconds: float, name: str, key: str) -> None: ...


class Party(Protocol):
    def on_message(self, sender: Hop, mti: str, values: dict[int, str]) -> None: ...
    def on_timer(self, name: str, key: str) -> None: ...
    def on_start(self) -> None: ...                                # also after a crash


class Terminal(Party, Protocol):
    def pay(self, bill_id: str, amount_minor: int, card: str) -> str: ...    # returns the key
    def void(self, key: str) -> None: ...
    def close_day(self) -> dict[str, object]: ...                  # the batch of 5.4
```

**Rule for every handler:** change the database, commit, *then* send. A crash between the two is a lost message, and you already survive lost messages.

### 5.4 The daily file

The terminal decides which sales are claimed. Its batch contains `approved` sales only:

```json
{"batch": "POS98765-20261214-1", "merchant": "CAFELUNA0000001", "currency": "756",
 "sales": [{"key": "123456|POS98765|000123|1214110107", "amount_minor": 4250, "approval": "A1B2C3"}],
 "count": 1, "total_minor": 4250}
```

The acquirer refuses the whole file if `count`, `total_minor` or the batch name (seen before) is wrong. It claims a sale only if its own attempt is `approved` and the amount isn't higher than the approved one. A lower amount is allowed and ends the whole hold (G9.4). Everything else goes to a list of differences, never into a claim. Then it sends its own file, in the same form and with a `record` id per sale, through the scheme to the issuer.

## 6. State machines

**Terminal and acquirer** use `card_attempt` of R13 without changes: `sent`, `approved`, `declined`, `reversal_pending`, `reversed`, `cleared`. In this project the step `approved → reversal_pending` has two triggers: a void, and at the acquirer any `0420` for an approved sale.

`reversal_pending` is the unknown state of this machine. It has a way out for every case, and none leads to `approved`.

**Acquirer**, what it does with each arrival:

| Its state | `0100` | `0110` | `0420` | 20 s over, or restart |
|---|---|---|---|---|
| none | Store `sent`, forward | Log only | Store `reversal_pending`, `0430`, forward | – |
| `sent` | Ignore the copy | Store, answer the terminal | `reversal_pending`, `0430`, forward | `reversal_pending`, send `0420`; after a timeout also `91` to the terminal |
| `approved` | Stored answer | Log only | `reversal_pending`, `0430`, forward | – |
| `declined` | Stored answer | Log only | `0430`, nothing else | – |
| `reversal_pending`, `reversed` | `05` | Log only | `0430` | – |

**Issuer**, the heart of the project:

| Its state | `0100` | `0120` approved | `0120` refused | `0420` |
|---|---|---|---|---|
| none | Decide; hold and row in one transaction | Hold, **even without enough money** → `approved` | → `declined` | → `reversed` (marker) |
| `approved` | Stored answer | Nothing, one hold is enough | Release the hold → `declined` | Release → `reversed` |
| `declined` | Stored answer | Hold → `approved` | Nothing | → `reversed` |
| `reversed` | `05`, no hold | **No hold**, stays `reversed` | Nothing | Nothing |

A sale in `cleared` can't be voided: the terminal refuses, and money back is a refund. If a `0420` for a `cleared` sale still reaches the acquirer, it confirms, changes nothing and puts the sale on the list of differences.

Every `0120` gets a `0130` and every `0420` a `0430`, in all states.

**Scheme:** it remembers open requests, its own answers and reversed keys. After 10 seconds it decides by the limits. It stores the answer and the advice in one transaction, and only then answers. It sends an advice for a refusal too, because the issuer may have approved without anybody hearing it. A late `0110` is logged and dropped. A `0420` for an open request closes it, so that the timer doesn't stand in for a dead payment. A reversal gives its amount back to the stand-in budget.

## 7. Failure list

| # | Injected | What must stay true |
|---|---|---|
| F1 | Any message lost, on any hop | The invariant, after the queues are empty |
| F2 | Any message 1 to 120 seconds late, so also after its own reversal | No hold without `approved` |
| F3 | Any message twice | One hold, one release |
| F4 | Issuer down for five minutes | Small sales go on, within the limits; all advices arrive |
| F5 | `0420` reaches the issuer before the `0120` of the same sale | No hold |
| F6 | Any program killed between commit and send, or before the commit | It continues from its database |
| F7 | A changed amount in field 4 or 55, or a copied field 55 | `82`, no hold |
| F8 | Broken bytes | No crash, no answer, no wrong payment |

## 8. Acceptance tests

Ana has CHF 500.00 unless the test says otherwise, no holds. "Quiet" means: no timer due, every `outgoing` row confirmed.

- **T1, bytes.** The terminal's request for sale A equals message A of R2, 194 bytes. The issuer's approval has the bitmap `323800010EC08000`. K and L have the sizes of 5.1. Each message survives `unpack` and `pack` without a difference.
- **T2, broken messages.** The twelve cases of R2 section 7.4 with the results stated there. Case 11, yen, is refused with `12`. After all twelve, a normal sale works on a new connection.
- **T3, cryptogram.** With the master key `issuer master key`, sale A is genuine, counter 163. Changing tag `9F02` by one unit gives `82`, and so does changing field 4 alone. Sale A under a new trace number, with the same field 55, gives `82`. The *same key* again gives the stored `00`, so look for the key before you look at the counter.
- **T4, the good case.** After sale A: available 457.50, one active hold, no new ledger entry at any bank, `approved` at terminal and acquirer. After a void: `reversed` at both, available 500.00, still no entry.
- **T5, one lost message.** Run the sale once for each of the six messages of the good case and lose exactly that one. When quiet, compare with this table:

| Lost | Terminal | Who ended the uncertainty |
|---|---|---|
| `0100` terminal → acquirer | `reversed` | Terminal, 30 s |
| `0100` acquirer → scheme | `declined`, `91` | Acquirer, 20 s |
| `0100` scheme → issuer | `approved`, by stand-in | Scheme, 10 s |
| `0110` issuer → scheme | `approved`, by stand-in, one hold | Scheme, 10 s |
| `0110` scheme → acquirer | `declined`, `91` | Acquirer, 20 s |
| `0110` acquirer → terminal | `reversed` | Terminal, 30 s |

- **T6, overtaking.** Deliver the `0100` to the issuer after the `0420` of the same key. The answer is `05` and there is no hold. Do the same at the acquirer.
- **T7, stand-in.** Ana has 100.00, and 42.50 are held. The issuer goes down. Sales of 40.00, 30.00 and 45.00 give `00`, `00`, `91`, because 40 + 30 + 45 = 115 is over 80. Back up: holds of 42.50, 40.00 and 30.00, available **−12.50**. That isn't a bug: Bank A has agreed to the limits.
- **T8, advice after reversal.** The issuer is down. A sale of 40.00 is sent, and the terminal is killed after 9 seconds and restarted after 5 more. When the issuer returns, deliver the `0420` first and the `0120` second, then in the other order. Both times: terminal `reversed`, no hold, both queues empty.
- **T9, random histories.** 3,000 seeds. In each, six sales of 20.00, 42.50, 60.00 or 300.00 at random times within 400 seconds, up to two crashes of 2, 25 or 120 seconds, and until second 600 per message 8% lost, 8% late by 1 to 120 seconds, 5% doubled. Afterwards the network is perfect. When quiet, check for every key: the invariant; the terminal and the acquirer agree on `approved`; no state `sent` or `reversal_pending`; no open row in any `outgoing`. **0 of 3,000 may be broken.** A failure prints its seed, and the seed repeats it.
- **T10, killed processes.** The TCP version, with `kill -9` at these points: acquirer after storing `sent`; acquirer after the `0110` came and before its commit; scheme after storing the stand-in and before answering; issuer after the commit and before the `0110`; terminal while `reversal_pending`. Restart after two seconds. Same checks as T9.
- **T11, end of day.** After T9, stop the faults, close the day, clear and settle. In Bank A, `deposit:ana` falls by exactly the sum of the terminal's approved sales. Interchange is rounded per sale. `payable:scheme-settlement` in Bank A and `receivable:scheme-settlement` in Bank B are zero after settlement. No hold of a claimed sale is active. The same file a second time changes nothing. A batch with a wrong total is refused as a whole.
- **T12, secrets.** Search all database files, logs and test output for `4111111111111111` as text and for the bytes `41 11 11 11 11 11 11 11`. Zero hits.

**Sabotage.** Remove one protection at a time and run T9 again. It must turn red, with one exception that you should find and explain.

<details markdown="1">
<summary><strong>Expected results of the sabotage</strong> (open after your own run)</summary>

A small model of this specification, without bytes, gave these numbers for 20,000 seeds. Yours will differ, the order of magnitude shouldn't.

| Removed | Broken histories |
|---|---|
| Nothing | 0 |
| No advice for refused stand-ins | 5,453 |
| No clean-up of open `sent` after a restart | 609 |
| An advice may revive a `reversed` key | 515 |
| Marker at the acquirer | 411 |
| A late approval wins at the terminal | 338 |
| Marker at the issuer | 191 |
| Marker at the **scheme** | **0** |

The scheme's marker isn't needed for the invariant. Without it, the scheme may approve a dead payment in stand-in, but the acquirer ignores the answer and the issuer ignores the advice. Keep it anyway: it protects the card's stand-in budget.

The wrong way of step 4, in 3,000 histories with 17,601 payments: **5,717 holds without a sale**, about 325 per 1,000. A sale needs six messages, and one lost or late answer is enough. Stand-in with advices, but still without reversals, brings the number down to 4,005.

A missing marker at the issuer breaks only one history in a hundred. A few examples written by hand would never have shown it.

</details>

## 9. Operations

| Metric | Alert |
|---|---|
| Approval rate per BIN and per answer code | More than five standard deviations below normal (G12.13) |
| Time to answer per hop, p50 and p99 | p99 over half of the timer of the hop before |
| Share of answers by stand-in | Over 1% for five minutes: the issuer is ill |
| Age of the oldest open row in `outgoing` | 5 minutes: ticket. 1 hour: wake somebody |
| Unmatched and late `0110` | A sudden rise: a timer is too short, or a hop is slow |
| Messages that can't be unpacked | More than zero after a release: roll back |
| Attempts in the acquirer's `approved` that are missing in the terminal's batch | Daily list with an owner |

**Runbook "issuer doesn't answer".** 1. One BIN or all? 2. Check connection and sign-on. 3. Watch how much of the stand-in budget is used. 4. Never delete rows from `outgoing`: each one may be a customer's blocked money. 5. After the return, wait for the empty queue and count accounts with a negative available balance.

**Deployment.** Four containers, four databases, one `docker compose up`. Put the harness proxy `fault_proxy.py` between two hops. Its setting `lose_response_rate` cuts the whole *connection*, and with it every payment in flight, which your simulator doesn't do. Deploy one hop at a time under load. A restart must be as harmless as a crash.

## 10. Security and compliance notes

- **Card number (field 2):** `outgoing` needs it, because a reversal must carry it. Encrypt the stored body with a key from the environment, and use a token everywhere else. PCI DSS allows a stored number only if it is unreadable (G10.7).
- **Field 35 and 52** don't occur here. If you add messages G and H, neither may be stored after the authorisation, not even encrypted.
- **Field 55:** store the raw bytes with the decision. They are the evidence in a dispute (G10.2 section 1).
- **One function writes to the log**, `shown` of R2, with its list `HIDE`.
- **Customer texts:** "No answer from the bank. This payment is being cancelled." Never "declined" for an unknown outcome, and never "stolen card" on the terminal.
- **Test card numbers only.** One real number brings the whole system into the scope of PCI DSS.

## 11. The gap to production

| Missing | What it takes |
|---|---|
| Role | An acquirer needs a scheme membership or a licensed member as sponsor, and in most countries a financial licence (G8.5, G18.10). A lawyer in the country must confirm which one |
| Connection | The network's own specification, line, keys, and certification tests of each message (G8.3) |
| Terminal | Approved hardware, a certified kernel, and an integration test per acquirer and scheme (G10.8) |
| Keys | HSMs, key ceremonies, dual control (G10.4) |
| Issuer | Fraud models, limits, customer messages, disputes (G11.2, G9.8) |
| Scale | Several active sites that share the keys already seen (G15.8) |
| People | Someone on duty day and night, and a daily owner for differences |

## Hints

<details markdown="1">
<summary><strong>1 · Where to begin</strong></summary>

Write the issuer's table of section 6 as a dictionary from (state, message) to a function, and test all 16 cells before you connect anything. Then write the network as a `heapq` of (time, counter, action). The counter prevents Python from comparing two functions when the times are equal.

</details>

<details markdown="1">
<summary><strong>2 · Crashes in the simulator</strong></summary>

Give each party a number that increases with each crash. A timer remembers the number of its birth and does nothing if it has changed. Messages that arrive during the crash are lost. Keep in memory only what the real process keeps in memory: after the restart, open requests at the scheme are gone, `outgoing` isn't.

</details>

<details markdown="1">
<summary><strong>3 · T9 is red and you don't see why</strong></summary>

Print the history of the one broken key, one line per event with time, hop, message and new state. Then reduce: fewer sales, no crash, no doubles, until the smallest history that still fails. Usual causes: the reversal's own trace number used as the key; an acquirer that sends a `0430` before it stored the reversal; an advice handled like a request, so that the issuer checks the balance.

</details>

## Decisions to write down

1. The `0430` is sent by the next hop and not by the issuer. What does the café gain, and which new way to lose a reversal appears?
2. Who carries the −12.50 of T7, and which number would you show the issuer before it raises its limits?
3. The terminal reverses and never asks for the status. In B5 an online shop does the opposite. Why?

🎯 **Interview sentence:** "I built all four parties and ran 3,000 random histories with lost, late and doubled messages and killed processes. Zero orphaned holds. Then I removed each protection once, and the tests showed which failure it had been preventing."

## Sources

- [Visa, Interlink Core Rules](https://usa.visa.com/content/dam/VCOM/regional/na/us/support-legal/documents/interlink-operating-regulations.pdf): 10 seconds, stand-in, responsibility of the issuer. Read as a search summary for G9.1.
- [Mastercard, Stand-In Authorization](https://www.mastercard.com/global/en/business/cybersecurity-fraud-prevention/payment-resiliency/mastercard-stand-in-authorization.html): configurable parameters. Read as a search summary for G9.1.
- [ISO 8583:2023](https://www.iso.org/standard/79451.html): the standard behind the dialect. Not read; see R2.
- [PCI SSC, PCI DSS 4.0.1](https://blog.pcisecuritystandards.org/just-published-pci-dss-v4-0-1): current version. The rules on stored data are those of G10.7.
- The dialect, the messages K and L, timers, limits, rates and people are invented for the course. The byte counts, the cryptogram check and the numbers of the sabotage table come from programs that were run.

Checked on 22 December 2026.
