# Finance Stage 4 Exam — Platform Builder: Answer Key

**How to use this key.** Finish the whole exam first. Then compare each answer with the model and give yourself the points of the "Marking" line, one part at a time, only for what you wrote or said. Half points are allowed. Account names may differ from the model. The class of the account, the side and the amount may not. A table that doesn't balance gets no points. If the right answer is "no entry", it needs the reason.

---

## Section A — The payment as a product (20 pts)

### A1 — Three checkouts and a false proof

| Design | Who can see the card number | Usual questionnaire |
|---|---|---|
| Redirect | Browser and provider. Nothing of the shop | SAQ A |
| Provider's fields in an iframe | Browser and provider. The browser keeps the shop's scripts out of a frame from another address | SAQ A, with the condition that the site isn't susceptible to script attacks |
| Own form, posted directly | The shop's **page**, with every script on it, and the provider. Not the shop's server | SAQ A-EP |

With the iframe, a foreign script can't read the frame, but it can replace it with its own form. That is the reason for the extra condition.

The return page is a statement of the *browser*. Anybody can open the address by hand and get goods for nothing. Some customers pay and never come back. And for some methods the result isn't known yet. The fact must come from the provider, server to server: a verified event, or a query for the state of the session. The shop also compares amount and currency with its own order.

**Marking:** exposure and questionnaire for each design 1.5; two reasons 1; event or query as the source 0.5.

**Read again:** G12.1, G10.7.

### A2 — One intention, two attempts

**1. The timeline.**

| Step | Public state | What exists |
|---|---|---|
| Create, 240.00, own order number, idempotency key | `open` | 1 intent |
| Confirm with card 1: declined | `open`, with `last_error` | Attempt 1, failed |
| Confirm with card 2, **new key** | `processing`, then `requires_action` | Attempt 2, alive |
| Beat confirms at his bank, the bank approves | `authorized`, 240.00 | The approval |
| Capture 200.00, final | `captured`, and the rest of 40.00 is released | 1 capture |
| Refund 50.00 | `captured`, refunded amount 50.00 | 1 refund |

One intent, two attempts, one capture, one refund. A decline returns the intent to `open`, because the intention still exists. Captures and refunds are resources with their own ids, because each one creates an entry. A unique rule allows only one live attempt per intent.

**2. Entries.** No entry for creation, decline, authentication and approval: no debt has changed. The approval is a hold at the issuer.

Books of Acme Pay, capture. The fee is 200 × 1.50% = 3.00:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` (asset) | 200.00 | |
| `merchant:shop` (liability) | | 197.00 |
| `income:merchant-fees` (income) | | 3.00 |

Books of Acme Pay, refund:

| Account | Debit | Credit |
|---|---|---|
| `merchant:shop` (liability) | 50.00 | |
| `receivable:acquirer` (asset) | | 50.00 |

**3. HTTP 500** isn't a "no". The capture may have happened. The shop repeats the call with the **same** idempotency key, or reads the intent and looks at the captured amount. Some providers store the first answer even if it was a 500, and then the repetition returns the same 500. There, only reading the intent helps. The shop never sends a capture with a new key.

**Marking:** states and counts 2; two entries and the steps without an entry 2; same key or read the state 1.

**Read again:** G12.2.

### A3 — A receiver that survives its sender

The order of work: check the signature over the **raw bytes**, check the age, store the event in an inbox under its unique id, answer 200, and only then work. A receiver that works before it answers exceeds the sender's time limit on the busiest day and gets everything twice.

| Danger | Defence |
|---|---|
| Forged message | HMAC over id, timestamp and body with a secret per endpoint, compared in constant time |
| Recorded and sent again tomorrow | The timestamp is signed, and messages that are too old, for example more than five minutes, are refused. The inbox knows the id as well |
| "Captured" before "authorised" | A sequence number per payment. A lower number never changes the status. Or fetch the present state. Don't sort by time |
| An event that never arrives | Read the list of events once an hour, ask for the state of orders that have been open too long, and reconcile with the payout report |

The inbox stops the same *event*. The sale itself is protected by a second unique key, a posting reference such as `sale:pay_7Qd2`. So it is booked once even if the inbox is lost or a second event tells the same fact.

**Marking:** order of work with "store, answer, then work" 1; four defences 2; unique booking reference 1.

**Read again:** G12.3.

### A4 — When silence means different things

**1.** For the voucher, silence means that nobody has paid. For the direct debit, silence after the return time is the good news: nothing came back.

**2.** Shipping at once doesn't lose money as long as the share of failures is below margin ÷ price = 60 ÷ 300 = **20%**.

```text
 15 % failures:   85 × 60 − 15 × 240  =  5,100 − 3,600  =  +1,500
 25 % failures:   75 × 60 − 25 × 240  =  4,500 − 6,000  =  −1,500
```

At 25% the shop doesn't ship at once. At 15% the profit of 1,500 isn't enough for a yes. The alternative is **waiting** until the return time is over. Waiting saves the 15 lost machines, 15 × 240 = 3,600, and loses the customers who don't want to wait. Shipping at once is better only if more than 3,600 ÷ (85 × 60) = 71% of the customers would cancel. So the shop waits.

**3.** None. A voucher is a wish. No debt exists before the customer has paid at the kiosk.

**4.** Books of Acme Pay, refund in week six:

| Account | Debit | Credit |
|---|---|---|
| `merchant:shop` (liability) | 294.00 | |
| `income:merchant-fees` (income) | 6.00 | |
| `bank:customer-funds` (asset) | | 300.00 |

The merchant's balance is now **−294.00**: it owes Acme money. The 300.00 left the account with the money of *all* customers, so Acme fills this gap with 300.00 of its own money on the same day. Acme has given credit without wanting to, so direct debits belong in the exposure of a merchant. The return is a record of its own with its own date. The payment *was* captured.

**Marking:** both meanings of silence 1; 20% and both results 1; the comparison with waiting 0.5; no entry for the voucher, with the reason 0.5; entry and −294.00 1.

**Read again:** G12.5.

### A5 — Changing the plan on 13 April

**1.** From 13 to 30 April are 18 days.

```text
 unused time, old plan     36.00 × 18 / 30  =  21.60   credit
 remaining time, new plan  60.00 × 18 / 30  =  36.00   charge
 to pay today                                  14.40
```

**2.** Books of Café Luna, invoice for the change:

| Account | Debit | Credit |
|---|---|---|
| Due from customers (asset) | 14.40 | |
| Prepaid subscriptions (liability) | | 14.40 |

The proof: 36.00 paid, minus 12 days × 1.20 = 14.40 already delivered, plus 14.40 = **36.00**. That is exactly 18 days of the new plan at 2.00. In general, calculate one part and get the other by subtraction, so that no cent is lost.

**3.** A unique key on (subscription, period) prevents a second invoice. The charge belongs to the invoice's payment intent, which allows one live or successful attempt, and its idempotency key is derived from the invoice.

**4.** "Stolen" is a refusal of the class *never*. No further charge with this number. The account updater or a network token may deliver new card data. Otherwise send Beat a message with a link to enter another card. The invoice stays open, the subscription is `past_due`, and the plan has an end date.

**Marking:** 14.40 with 18 days 1; entry and proof 1.5; both protections 1; no retry, updater or new card 0.5.

**Read again:** G12.6, G9.9.

---

## Section B — Routing, risk, marketplace, operation (20 pts)

### B1 — Expected gain, and a silent acquirer

**1.** Expected gain = approval rate × (margin − cost):

| | Margin 8 | Margin 40 |
|---|---|---|
| A | 0.91 × 6.60 = 6.006 | 0.91 × 38.60 = **35.126** |
| B | 0.89 × 7.40 = **6.586** | 0.89 × 39.40 = 35.066 |

At a margin of 8, choose B, because cost counts. At 40, choose A, because approvals count. The rates must come from comparable payments: same card type, country and channel.

**2.** "No. A timeout is an unknown outcome. A may have approved. The key protects against repetition *at A*. B has never seen it, so both may approve. The payment stays `unknown` at A until a fact arrives: status query, event, confirmed void or report. Our own database allows one live attempt per payment." One exception can be decided in advance: authorise only, capture separately, and get the void at A confirmed first.

**3.** Failover protects the **next** payment. A circuit breaker counts timeouts, opens after a few, and sends new payments to B from the start. Single probes test A until it answers again. Only the few payments that opened the breaker, and the probes, are unknown. B must get some real traffic every day, otherwise it doesn't work when you need it.

**Marking:** four values and two choices 1.5; no shared idempotency, stay with A 1.5; breaker for the following payments 1.

**Read again:** G12.8, G15.3.

### B2 — The rule that costs more than the fraud

**1.** There are 100 frauds and 19,900 honest orders.

```text
 frauds stopped     70          honest blocked   19,900 × 2 %  =  398
 precision          70 / 468    =  15 %
 cost of the rule   30 × 140 + 398 × 60  =  4,200 + 23,880  =  28,080
 doing nothing      100 × 140                               =  14,000
```

The rule costs twice as much as the fraud. No ledger shows the 23,880, because a refused sale leaves no entry.

**2.** Block above p = H ÷ (F + H) = 60 ÷ (140 + 60) = **30%**. Below this limit, a challenge with 3-D Secure is usually cheaper than blocking. The schemes' limits for fraud are a second condition.

**3.** About 6 + 12 × 2 = **30** attempts pass. The number of free attempts is the delay times the speed of the attack. So count the few critical features inside the decision, atomically, and leave the rest to the stream. An old value is "unknown" and never zero.

**4.** The rate is 33,000 ÷ 60,000,000 = 0.055%, so up to **EUR 250**. (The limit falls when the rate is too high in two quarters in a row, not after a single bad one.) If the acquirer's side asked for the exemption, the merchant normally bears the fraud. The issuer can still refuse with a soft decline, and then the payment is repeated once with authentication.

**Marking:** precision and both costs 1.5; 30% 0.5; about 30 attempts and the counter in the decision 1; EUR 250 and the merchant 1.

**Read again:** G12.11, G17.9, G12.12.

### B3 — One payment, five parties

**1.** The shares:

```text
 commission           120.00 × 10 %            =   12.00
 VAT on it             12.00 × 8.1 %           =    0.97     platform gets     12.97
 Café Luna            120.00 − 12.97                                          107.03
 Beat                                                                          15.00
                                                                    total     135.00
 Acme's fee           135.00 × 1.40 % + 0.10   =    1.99
 VAT on it              1.99 × 8.1 %           =    0.16     platform pays      2.15
```

Books of Acme Pay, sale captured:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` (asset) | 135.00 | |
| `merchant:cafe-luna` (liability) | | 107.03 |
| `merchant:courier-beat` (liability) | | 15.00 |
| `merchant:platform` (liability) | | 12.97 |

Books of Acme Pay, its fee:

| Account | Debit | Credit |
|---|---|---|
| `merchant:platform` (liability) | 2.15 | |
| `income:merchant-fees` (income) | | 1.99 |
| `tax:vat-payable` (liability) | | 0.16 |

Only **Acme's own** tax debt of 0.16 appears. The 0.97 is the platform's tax on the platform's service. Acme passes it on inside the 12.97.

**2.** Books of Acme Pay, refund of the cake:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` (liability) | 107.03 | |
| `merchant:platform` (liability) | 12.97 | |
| `receivable:acquirer` (asset) | | 120.00 |

The café is at −107.03 and the platform at −12.97. A negative liability is a claim: both owe Acme. Beat keeps his 15.00. The order of recovery is written in the contract: set off against the next sales, then debit the seller's bank account if there is a mandate, then the platform pays, and in the end the provider loses.

**3.** The platform would hold other people's money. In many countries that needs a licence, and if the platform failed, the sellers would lose their money. With split payments a licensed provider owes each seller directly. A lawyer in the country must confirm the setup.

**Marking:** shares 1.5; the two entries at capture 1.5; whose tax 0.5; refund with the negative balances and the order of recovery 1; licence and insolvency 0.5.

**Read again:** G14.10, G12.9.

### B4 — A payday at 14:40

**1.** Divide the traffic into slices: scheme, issuer, acquirer, method, country. Compare each slice with its own normal value for this weekday and hour. A total can hide that nearly every payment of one bank with one brand fails. "Usual range" isn't an answer, because it depends on the number of attempts. With thousands of attempts, a fall of three points is many standard deviations and no chance.

**2.** Freeze: no automatic retry, and the payouts stay `unknown`. Ask Bank A by telephone with the file number, the count of 900 and the total of 2,700,000.00. Decide by the clock: what happens if there is no answer at 15:40? Send again only the **identical** file, with the same number and references, and only after the bank has said that it has nothing or that it recognises duplicates.

Forbidden reflexes: "send it again" at once, and "cancel and create a new file", because with new numbers nobody can recognise the duplicate.

The books show `payout:in-transit` with a credit of 2,700,000.00. It was posted when the payouts were created. During the uncertainty there is **no entry**, because nothing is known.

**3.** 4,500,000 × 0.05% = **2,250 payments**. At 25 per second that is **90 seconds**. So count the budget in payments and not in minutes.

**4.** For example: "Since 14:20, most payments with cards of Bank X fail. All other cards work normally. Please ask customers to use another card, and don't repeat a failed payment with the same card: a temporary reservation may be visible and will disappear. Payouts aren't affected by this. Next update at 15:15." Start, exact scope, instruction, what isn't affected, next time. No guess about the cause.

**Marking:** slices and statistics 1; freeze, ask, identical file, no entry 1.5; 2,250 and 90 seconds 0.5; message with scope, instruction and next update 1.

**Read again:** G12.13.

### B5 — Three proposals from sales

1. **No.** The merchant location is a fact that the acquirer must check: a company that really sells there. A false location breaks the scheme's rules, and fines or the end of the contract follow. The selling entity decides the merchant account, never the country of the card. A real French company can pay off, and that is calculated by earnings per attempt against the fixed cost.
2. **No.** The exposure is 15,000 × 12 = **CHF 180,000** of undelivered sales. A perfect passport answers "who is it?" and not "how much could we lose?". Accepting and paying out are two capabilities: payments on with a daily limit, payouts later, with delay, reserve or capture on shipment.
3. **Not yet.** Managed: 20,000,000 × 0.40% − 30,000 = **50,000** a month. Own facilitator: 20,000,000 × 0.65% − 120,000 = **10,000**. The change pays from 90,000 ÷ 0.25% = CHF 36 million a month. It also brings onboarding, losses and support.

**Marking:** 1 point each: half for the verdict with the rule or number, half for the correct alternative or limit.

**Read again:** G12.10, G12.4, G12.14.

---

## Section C — The ledger under load, over time, across borders (22 pts)

### C1 — Too little and too much coordination

**1. The race.**

```text
 withdrawal A (70)                   withdrawal B (70)
 reads balance: 100.00
                                     reads balance: 100.00
 70 <= 100, ok
                                     70 <= 100, ok
 inserts entries, COMMIT
                                     inserts entries, COMMIT          wallet: −40.00
```

Each transaction balances and is correct alone. Both decided on an old value. The cure puts the condition into the write: "reduce the stored balance by 70 *where* it is at least 70", in the same transaction as the entries. The second statement waits for the row lock, sees 30.00 and changes no row. Alternatives are `SELECT … FOR UPDATE`, serializable isolation with retries, or one writer per account. If several accounts are locked, always in the same order, to avoid deadlocks.

**2. The hot row.** 1 second ÷ 4 ms = **250 sales per second**. At 300, the queue grows by 50 per second: after two minutes **6,000** wait, and the last one waits 6,000 ÷ 250 = **24 seconds**. More servers don't help. All of them wait for the same row.

**3.** Fee income never refuses a payment, so nobody needs its balance in the same millisecond. Insert the entries, which don't collide, and drop the stored balance row for this account. Read the balance from a snapshot plus the later entries. If a balance must be live *and* is hot, use shards, batches or a single writer.

The highest entry id isn't safe, because ids are given at insert and rows become visible at commit. Entry 1,000 can still be uncommitted when 1,001 is visible. The snapshot would miss it for ever. Use a limit below which all transactions have ended.

**Marking:** race and guarded update 2; 250, 6,000, 24 seconds, no help from servers 1.5; entries only with the reason 1; the id trap 0.5.

**Read again:** G14.4.

### C2 — An error in a closed month

Both entries are dated 10 December, refer to the original, and share one database transaction. Books of Acme Pay, reversal:

| Account | Debit | Credit |
|---|---|---|
| `income:merchant-fees` (income) | 180.00 | |
| `merchant:cafe-luna` (liability) | | 180.00 |

Books of Acme Pay, replacement:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` (liability) | 18.00 | |
| `income:merchant-fees` (income) | | 18.00 |

Fee income: November **180.00**, December −180.00 + 18.00 = **−162.00**, total 18.00. The total is right. The months aren't, and for this amount nobody minds.

Constraints: a transaction can be reversed only once (`UNIQUE` on original and role), requester and approver are different people, and nothing may be dated into a closed period. Two of these are enough.

With 50,000 merchants the error is 162 × 50,000 = CHF 8,100,000. That is **material**: it could change the decisions of the report's readers. Then finance and the auditor decide about correcting the November report, and the repair runs like a release: stop the cause, list the cases, compare totals, approve, book in batches with keys, verify.

**Marking:** two entries with the December date 1.5; both months and two constraints 1; materiality and finance 0.5.

**Read again:** G14.5.

### C3 — Five hundred euros

**1.** Francs and euros can't be added, so each currency must balance on its own. The missing party is Acme. The franc half in the books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana:chf` (liability) | CHF 485.00 | |
| `fx:position:chf` | | CHF 485.00 |

The euro half, in the same transaction:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:eur` | EUR 500.00 | |
| `wallet:ana:eur` (liability) | | EUR 500.00 |

**2.** Acme is **short EUR 500** and long CHF 485: it owes euros that it doesn't have. You read it as the balance of `fx:position:eur`. A debit means short. If the euro rises, Acme loses.

**3.** Acme will pay 500 × 0.962 = CHF 481.00. The deal fixes the price, so it ends the exposure on the day of the deal. Books of Acme Pay, **deal confirmed**, the euro half:

| Account | Debit | Credit |
|---|---|---|
| `fx:receivable:eur` (asset) | EUR 500.00 | |
| `fx:position:eur` | | EUR 500.00 |

The franc half:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:chf` | CHF 481.00 | |
| `fx:payable:chf` (liability) | | CHF 481.00 |

Books of Acme Pay, **two business days later, the bank settles**. The two obligations end, and money moves:

| Account | Debit | Credit |
|---|---|---|
| `bank:eur` (asset) | EUR 500.00 | |
| `fx:receivable:eur` (asset) | | EUR 500.00 |

| Account | Debit | Credit |
|---|---|---|
| `fx:payable:chf` (liability) | CHF 481.00 | |
| `bank:chf` (asset) | | CHF 481.00 |

If you booked the deal only at settlement, the books would show for two days a risk that no longer exists.

Since the deal, the euro position is zero. The franc position has a credit of **4.00**, the profit: 5.00 of spread to the customer minus 1.00 of spread at the bank. It is moved to income:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:chf` | CHF 4.00 | |
| `income:fx-result` (income) | | CHF 4.00 |

**4.** The open 500 euros cost 500 × 0.98 = 490.00 at the closing rate. Acme received 485.00. The result is a **loss of CHF 5.00**. It is unrealised, because the position is still open and the rate can change. The revaluation books it anyway, every day.

**Marking:** two halves with the reason 1.5; short 500 and where to read it 1; cover entries at the deal and at settlement 1; the profit of 4.00 0.5; loss of 5.00, unrealised 1.

**Read again:** G14.6.

### C4 — For which date, and known when?

**1.**

| Balance at the end of | Known on 1 February | Known on 10 February |
|---|---|---|
| 31 January | 800 − 20 = **780.00** | 780 + 150 = **930.00** |
| 5 February | – | 930 − 600 = **330.00** |

Both numbers for 31 January are right. A balance needs two parameters: the date *for* which it is, and the date on which we *knew* it. This works only because entries are never changed.

**2.** The January statement stays as it was sent, with 780.00. Sale 19 appears on the **next** statement, with both dates: 31 January as the day on which it counts, 2 February as the day of booking. So a statement contains everything that counts before its end and hasn't been on a statement yet. "Entries from 1 to 28 February" would lose the sale for ever.

**3.** "Yesterday's transactions" loses late arrivals. Sale 19 counts on 31 January and was booked on 2 February, when the export for 31 January had already run. It also loses transactions that hadn't committed when the job ran. The safe way is a table with the exported transactions and the transaction id as **primary key**: export everything that isn't in it yet. Then each transaction is exported exactly once, a second run does nothing, and the table leads from a total back to single payments.

**Marking:** three balances 1.5; next statement with both dates 1; lost transactions 0.5; table with the primary key 1.

**Read again:** G14.9, G14.7.

### C5 — A transfer between two banks

**1. Order accepted for execution.** (Until then the bank may only reserve the amount. A hold lowers the available balance and has no entry.) Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` (liability) | 320.00 | |
| `transfer:in-transit` (liability) | | 320.00 |

**Cleared.** Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `transfer:in-transit` (liability) | 320.00 | |
| `clearing:interbank` (liability here: we owe) | | 320.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` (asset here: we are owed) | 320.00 | |
| `deposit:beat` (liability) | | 320.00 |

**Settled in the evening.** Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` (liability) | 320.00 | |
| `bank:central-bank` (asset) | | 320.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` (asset) | 320.00 | |
| `clearing:interbank` (asset) | | 320.00 |

Ana's balance falls once, at the first moment. Beat's rises when *his* bank posts. (In reality the 320.00 settle inside the net amount of the cycle.)

**2. No entry.** The 320.00 stay in transit. That is an exact statement: it has left Ana, and we don't know the result. Bank A asks, or sends the same message with the same identifier.

**3. Bank B**, unless the system protects its members, for example with money paid in beforehand. It has credited Beat and has only a claim on a failed bank. Beat isn't affected.

**4.** Two errors cancel each other. A payment was booked to cycle 41 and settled in cycle 42, so one item is open with minus and the other with plus the same amount. The control works per **item**: each cycle must return to zero, and each open item has an age and an owner. Even better, compare our open position per cycle with the position that the clearing house reports, *before* the settlement.

**Marking:** five entries 2.5; no entry while unknown 0.5; Bank B with the reason 0.5; items per cycle and their age 1.5.

**Read again:** G14.11, G14.13.

---

## Section D — Payments across systems (23 pts)

### D1 — The order that was "not found"

**1. States and entries.**

| Time | State | Entry in the books of Acme Pay |
|---|---|---|
| 10:00:00 | `created`, then `sending`, stored *before* the call | Entry 1, below |
| 10:00:30 | `unknown` | None. No debt has changed that we know of |
| 10:00:31 | `unknown` | None |
| 10:05 | `unknown`. The bank has paid, and Acme doesn't know it | None in Acme's books |
| 10:10 | `executed` | Entry 2 |
| Two days later | `returned` | Entry 3 |

Entry 1, books of Acme Pay, order accepted:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana` (liability) | 450.00 | |
| `payout:in-transit` (liability) | | 450.00 |

Entry 2, books of Acme Pay, executed:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit` (liability) | 450.00 | |
| `bank:customer-funds` (asset) | | 450.00 |

Entry 3, books of Acme Pay, returned. The bank account appears here, because the money really left and came back:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` (asset) | 450.00 | |
| `wallet:ana` (liability) | | 450.00 |

State, entry and history change in one database transaction.

**2.** At 10:00:31 Acme may conclude only that Bank A didn't know the order *at that moment*. "Not found" becomes a real no only if the order carried an expiry time that has passed and that the bank checks before it executes, if the bank has confirmed a cancellation, or if the bank documents a time after which a late order isn't executed. If Acme had refunded Ana at 10:00:32, the bank would still have paid at 10:05. Ana would have the 450.00 twice, and Acme would have lost it. The right step is to send the same order with the same reference, or to ask again later.

**3.** "Rejected" contradicts `executed`. The state doesn't change, and nothing is posted. The message is stored and opens a **case** for a person. It is neither ignored nor thrown away with an exception in a log. A repeated "executed" would be different: it brings no news and is ignored.

**Marking:** states with `sending` and `unknown` 1.5; three entries and "none" in between 1.5; meaning of "not found" and the double payment 1; contradiction becomes a case 1.

**Read again:** G15.2, G22.3.

### D2 — A saga with a rejected ending

**1.** The pivot is the payment to the hotel: after a yes there is no way back. The steps before it can be compensated, and they are ordered by how cheap that is: first reserve Ana's money, then buy the euros. After the pivot come only steps that can be repeated until they work, such as booking the profit and telling Ana. Before the first step Acme could have asked the partner to check the account. That changes nothing and prevents most failures.

**2.** Selling the euros back. Books of Acme Pay, euro half:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:eur` | EUR 400.00 | |
| `bank:eur` (asset) | | EUR 400.00 |

Franc half:

| Account | Debit | Credit |
|---|---|---|
| `bank:chf` (asset) | CHF 383.60 | |
| `fx:position:chf` | | CHF 383.60 |

The franc position has a debit of 384.40 − 383.60 = 0.80 left. That is the loss:

| Account | Debit | Credit |
|---|---|---|
| `expense:fx-result` (expense) | CHF 0.80 | |
| `fx:position:chf` | | CHF 0.80 |

Ana gets her full amount back:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit:chf` (liability) | CHF 388.00 | |
| `wallet:ana:chf` (liability) | | CHF 388.00 |

(R1 books gains and losses on one account, `income:fx-result`. A debit of 0.80 there is right as well.) At the end the transit account and both position accounts must be **zero**. That is the test for a finished saga. Acme could also keep the euros if it needs them anyway.

**3.** The saga is still at the step "buy". The next worker repeats the call with the **same key**, made from the saga and the step. Bank A recognises it and returns the first answer. Then posting, progress and outgoing message are written in one commit. The euros are bought once.

**4.** The replay ran a component with an effect outside. A **projection** only calculates and may be repeated at any time. A **reactor** that pays or sends must have an idempotency key per effect and must not take part in a replay without a check. A projection shouldn't even have access to the bank.

**Marking:** pivot, order and advance check 1; entries and zero accounts 1.5; same key after the restart 0.75; projection and reactor 0.75.

**Read again:** G15.4, G15.7.

### D3 — Time as a design input

**1.** 600,000 in 7,200 seconds are 83.3 per second. The remaining 250,000 need 3,000 seconds, or 50 minutes. Restarted at 15:20, the job ends at **16:10**, ten minutes too late. Measure this before the day, and keep a reserve.

A restart is safe if each payment has its own state in the database and belongs to a closed batch, if the batch is unique per date and cycle, if every payment keeps its reference, and if the business date is a parameter and never "today". The totals of count and sum prove completeness at the end.

**2.** 36,000 ÷ 150 = 240 seconds, so Ana waits about **239 seconds**. Her payment is dead long before. Two changes: a **separate lane** for instant payments, with priority or a reserved worker, and a **deadline** in the message that is checked before each step. After the deadline nothing is sent. The deadline alone protects correctness and doesn't help Ana. The employer's account: post the total **once** and let the 36,000 payments leave from "payments in process". That is also what the employer wants to see on the statement.

**3.** The order misses the cut-off and counts for the next business day. Friday, the weekend and Monday are closed, so the earliest execution is **Tuesday**. "16:00 UTC" is 17:00 in Zurich in winter and 18:00 in summer. A cut-off is stored with its time zone, "17:00 Europe/Zurich". Moments are stored in UTC, business dates as dates.

**Marking:** 16:10 and the safe restart 1.5; 239 seconds, lane, deadline, one posting 1.5; Tuesday and the time zone 1.

**Read again:** G15.5, G17.4.

### D4 — One day at Bank A, explained to the cent

**1.** Ledger: −400 − 150 − 620 + 980.50 + 300 − 90 = **+20.50**. Statement: −550 − 620 + 980.50 + 296 + 55 − 14 = **+147.50**. Difference, ledger minus statement: **−127.00**.

| Match | Rule | Difference |
|---|---|---|
| PAY-33 | Same reference, same amount | 0.00 |
| ACQ-12 | Same reference, same amount | 0.00 |
| PAY-31 + PAY-32 = BATCH-4 | One line = the sum of a batch that the bank has named | 0.00 |
| TOP-8 | Same reference, amount within a tolerance that belongs to a cause | 4.00 |

The rules run from certain to doubtful.

**2.** Open items:

| Item | Amount | Class |
|---|---|---|
| PAY-34, ours | −90.00 | Timing: executed at 23:55, expected on the next statement |
| M. Rossi, theirs | +55.00 | Unknown receipt |
| Account fee, theirs | −14.00 | Bank fee |

```text
 only in our ledger          PAY-34                          −90.00
 only on the statement       −(+55.00)                       −55.00
                             −(−14.00)                       +14.00
 accepted difference         TOP-8: 300.00 − 296.00           +4.00
                                                            --------
 explained                                                  −127.00     =  the difference
```

**3.** Books of Acme Pay, the charge on the top-up and the account fee:

| Account | Debit | Credit |
|---|---|---|
| `expense:bank-fees` (expense) | 18.00 | |
| `bank:customer-funds` (asset) | | 18.00 |

(4.00 + 14.00. In the system these are two transactions with two references.) The unknown receipt:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` (asset) | 55.00 | |
| `suspense:receipts` (liability) | | 55.00 |

The ledger is now at 20.50 − 18.00 + 55.00 = 57.50. The difference is 57.50 − 147.50 = **−90.00**, which is PAY-34 alone: one item, one reason, one expected end date. The day is reconciled, although the difference isn't zero. It isn't *finished*: PAY-34 must appear tomorrow, and M. Rossi's money needs an owner. Acme also refills the 18.00 from its own account on the same day, because its costs may not be paid with customers' money.

**4.** With many open items nearly every sum can be reached by accident. 25 items have about 33 million combinations. A match found this way means nothing, and a wrong match hides two problems. Sums are allowed only inside a group that the partner has named.

**5.** A reconciliation of its own must exist before the first payment: statement, owner, rhythm. A job compares the list of accounts with the list of reconciliations and reports every account without a witness. Without it, an error stays invisible until the account is empty. By then the money may be spent, and the periods for a recall are over.

**Marking:** totals and four matches 1.5; open items and the proof of −127.00 1.5; entries, −90.00 and the state of the day 1.5; combinations 0.5; coverage with a witness 1.

**Read again:** G15.6, G22.4.

### D5 — Six receipts, one of them is money

**1.**

| Receipt | Proves | Doesn't prove |
|---|---|---|
| Bytes received | The file arrived | That anybody can read it |
| Signatures valid | An authorised key signed it | That there is enough money |
| `pain.002`, file accepted | Form and control sum are right | That each payment is possible |
| `pain.002`, one rejected | The decision about single payments. `AC04`: account closed | That the payees have the money |
| `camt.054` | **Our account was debited** | That nothing will be returned |
| `camt.053` | The end-of-day statement confirms it | – |

Money moved with the debit that the `camt.054` reports. No message before it is money.

**2.** Books of Acme Pay, when the file is sent:

| Account | Debit | Credit |
|---|---|---|
| `merchant:<id>`, four merchants (liability) | 60,000.00 | |
| `payout:in-transit` (liability) | | 60,000.00 |

At the rejection of one payout:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit` (liability) | 5,000.00 | |
| `merchant:<id>`, the rejected one (liability) | | 5,000.00 |

At the debit notice:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit` (liability) | 55,000.00 | |
| `bank:customer-funds` (asset) | | 55,000.00 |

The transit account is at zero. `camt.054` and `camt.053` report the **same** debit. If both post, the books show 110,000.00, and the transit account ends at a debit of 55,000.00. One of them posts, and the other one confirms.

**3.** The transfer is final. The card world's `0420`, "treat it as if it hadn't happened", has no counterpart here. The gateway answers: not reversed, the payment is completed. It must not confirm "reversed", because then the machine's side would give the customer the money back while the payee keeps it. If the customer wants the money back, a request to the payee's side can follow (`camt.056`), and it may be refused.

**Marking:** receipts and the moment of money 1.5; three entries 1; one of the two `camt` messages posts 0.5; final transfer, no false confirmation 1.

**Read again:** G17.1, G17.2, G17.3.

---

## Section E — Evidence, data and the launch decision (15 pts)

### E1 — The report that changed

**1.** The query reads "all entries of last year". On 22 January an entry was added that counts for December. A report needs a second date, the **cut-off of knowledge**: effective until 31 December, *booked until 15 January*. With it, and with the version of the mapping, the filing can be repeated exactly. Both numbers were right, each with the knowledge of its day. Whether a correction must be filed depends on the rules of the report and on materiality. It would be a new filing with a reason, and the first one stays.

**2.** An accrual. Books of Acme Pay, 31 December:

| Account | Debit | Credit |
|---|---|---|
| `expense:acquirer-fees` (expense) | 4,800.00 | |
| `payable:acquirer-fees` (liability) | | 4,800.00 |

The filing would have said 57,200, and only the missing 200 would have been a new cost in January.

**3.** Errors cancel out: one sale lost and another one with the same amount loaded twice leaves count and sum equal. Compare the number of *distinct* ids and a fingerprint of the full content per bucket, and go down to single rows only where a bucket differs. The tolerance between a ledger and its copy is zero. And the check is a gate: data that fails isn't published.

**Marking:** cut-off of knowledge, both right 1; accrual with 200 left 1; cancelling errors and fingerprints 1.

**Read again:** G17.7, G17.6.

### E2 — Two stories that look the same

```text
 Story A: the order was lost            Story B: the answer was lost
 Worker              Bank               Worker              Bank
   |---- pay 80 --X    |                  |---- pay 80 ------>| pays
   |   (silence)       |                  |    X--- "done" ---|
                                          |   (silence)       |
```

"In both stories the worker sees the same thing: silence. So any rule must do the same in both. If it repeats, the bank pays twice in story B. If it doesn't, the bank never pays in story A. A longer timeout changes nothing. A crash between the call and our own note creates the same choice. So exactly-once ends at the border of one commit. The queue can keep its promise inside the queue, and the bank isn't in it."

The ingredients of an effectively-once outcome:

1. A stored intent, committed before the first call.
2. A stable key, the same in every repetition.
3. A receiver that remembers the key, longer than we repeat.
4. Silence means `unknown`, never "failed". Repeat or ask until there is a definite answer.
5. An expiry time of the order, which the bank checks when it executes, so that a late copy can't be executed after we gave up.

"Then ask the bank" doesn't break the proof. A question is one more message and can meet silence too, and it needs a bank that remembers the order (ingredient 3).

The daily proof: compare our payouts with the bank's list of executions, by reference. Each payout that we call executed is there exactly once, with the same amount. Each one that we call failed isn't there. The design is an argument. Reconciliation is the evidence.

**Marking:** the proof with two identical views 1.5; at least four ingredients 1; reconciliation 0.5.

**Read again:** G22.3.

### E3 — Five incidents, five controls

| Incident | Control that works | Why the other one isn't enough |
|---|---|---|
| 1. Owner edits and recomputes the seals | An **anchor**: every night the newest hash goes to a place that the platform team can't change. Somebody else verifies | Whoever owns the database can recompute a chain that lies in the same database |
| 2. False goodwill through the normal screen | **Four eyes**: another person approves the exact content, with a limit and an expiry, in the same commit as the entry. Reports about pairs and frequency | Immutability and hashes prove that a record wasn't changed. They don't prove that it was true |
| 3. New bank account, double file, 22 days | **Coverage**: every account with other people's money has an independent witness and an owner, and a job reports missing ones. Alarm on a run that is missing | An engine finds nothing in an account that nobody has shown to it |
| 4. Money-laundering flag in a marketing list | **Classification that travels** with the data: a derived column inherits the strictest class, and the build stops an export without permission. An owner per column | Encryption protects against thieves. Here an authorised job used the data for the wrong purpose. The list reveals the secret even if the column isn't shown |
| 5. Tokens in a log, consent withdrawn | **Sender-constrained tokens**: without Acme's key the token is worthless. And the bank checks the **consent** at every call | The expiry date helps nobody until it is reached. Until then a bearer token works for everybody who has it |

What happens to the data that Acme has already stored is a second question. It depends on the purpose, and the answer must be fixed before the first connection.

**Marking:** 1 point per incident: half for the control, half for the reason.

**Read again:** G22.5, G22.4, G17.8, G17.10.

### E4 — What would stop the launch

| Sentence | Failure | Demand |
|---|---|---|
| The balance check reads the copy | This read **decides** about money. Two payments within the lag both see the old balance, and the loss grows with the lag, so it is largest on the busiest day | Check and write in one transaction on the primary, with a guarded update or a lock. The copy only informs, with an "as of" time and a version. Test: freeze the copy and fire 50 parallel payments at one balance |
| The asynchronous copy takes over, and payouts continue | The last seconds are lost, but the bank has executed those orders. Customers repeat their requests, and lost numbers are given out again | Synchronous replication for ledger, states and keys. Plan: fence the old primary, stop outgoing orders, compare the window with the bank by reference, rebuild the missing payouts, treat payouts that the copy shows as `created` in this window as unknown, jump the number range, open slowly. Practise it |
| Only the trial balance, the bank later | Debits equal credits even if a payout was posted twice, a posting is missing or the bank took a fee. Nobody notices a loss | The comparison with the bank comes **before** the first customer. Plus: `payout:in-transit` = open payouts, and money at the bank ≥ money owed to customers. Test each check by sabotage: a check that never fired is a hope |
| 95% coverage, new fees for everybody on the first | Coverage says which lines ran, and not that the result is right. The author of the code also chose the examples | Property tests of the invariants, with random sequences and a bank simulator that loses answers. Then a shadow run on real sales, over a month end, until no difference is unexplained. Then 1%, 10%, all, with a way back |

"I would launch when the invariants hold under injected faults, and when somebody can open yesterday's reconciliation and explain each open item."

**Marking:** 1 point per sentence: half for the concrete failure, half for a demand that can be tested.

**Read again:** G22.2, G15.8, G14.12, G15.9, G22.1.

---

## After the exam

- D1 and D4 are the core of stage 4. If one of them cost you more than two points, repeat it tomorrow without notes, aloud.
- Lost points on "no entry": the ledger changes when a debt changes. Requests, approvals, timeouts and exports change no debt.
- Lost points on timeouts: write "yes, no, silence" at the top of the page before you answer. Silence is never a no.
