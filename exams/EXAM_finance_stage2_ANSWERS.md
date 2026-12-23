# Finance Stage 2 Exam — Payment Thinker: Answer Key

> For every answer, ask two questions. Did I keep the message apart from the money? Did I say in whose books the money moved?

**How to use this key.** Finish the whole exam first. Then compare your answer with the model and give yourself the points in "Marking" one by one, only for what you wrote or said. Half points are allowed. Your account names may differ from the ones here. The type of the account, the side and the amount may not. Where you lost points, read the lessons under "Read again" and repeat the answer aloud the next day.

---

## Section A (18 pts)

### A1 — Four events and two balances

**Model answer.**

| Event | Kind of thing | Booked | Available | How to undo it |
|---|---|---|---|---|
| Start | | 600 | 600 | |
| **Instruction**: Ana approves | A wish | 600 | 600 | Withdraw it |
| **Authorisation**: Bank A says yes to 120 | A promise, with a hold | 600 | 480 | Release the hold, or let it expire |
| **Clearing message**: the final 112 | A claim with an exact amount | 488 | 488 | A correcting clearing message |
| **Settlement** between the banks | A movement of money | 488 | 488 | Only a new payment |

"The first three are information. Only the settlement moves money between the banks, and Ana doesn't notice it. At the clearing message, the whole hold of 120 ends, and 112 is booked, so her available balance rises by 8. The hold itself is never a posting."

**Marking:** 2 pts: half a point per event, with its kind and the way to undo it. 2 pts: booked and available after authorisation (1) and after clearing (1). A booked balance of 480 after the authorisation gives 0 for that part.

**Read again:** G5.10 (sections 2 and 3), G5.11 (sections 2 and 3), G14.3.

### A2 — Eight names

**Model answer.**

| Name | Kind |
|---|---|
| ISO 20022 | A standard: a document with a version. It says how a message is written, and it can't be down |
| Swift | Several roles: an organisation (a cooperative), its message network, a publisher of message standards, and since 2026 also the manager of a payments scheme. Not a rail, because no debt between banks ends there |
| SEPA Credit Transfer | A scheme: a rulebook of the European Payments Council that runs on several rails |
| TIPS | A rail: it settles instant payments in central-bank money. The Eurosystem runs it |
| EBA CLEARING | An operator, so an organisation. Its rails are called STEP2 and RT1 |
| Apple Pay | An interface: it presents the card of another institution |
| UPI | A scheme and a rail in one. Its operator is NPCI, and the apps in front are products and interfaces |
| Reserve Bank of India | A regulator. The banks of UPI also settle on their accounts there, so it is the settlement institution too |

**Marking:** half a point per name. For Swift, UPI and the Reserve Bank you need at least two roles for the full half point. "Swift is a payment system" gives 0.

**Read again:** G5.8 (sections 2, 5 and 6), G19.1 (sections 2, 4 and 6).

### A3 — Final, and still paid back

**Model answer.** "*Irrevocability* asks: from when can the sender no longer withdraw the order? *Finality* asks: from when can the completed transfer no longer be undone, not even in a bankruptcy? It is a legal moment, defined by law and by the rules of the system. *Recourse* asks: by which separate right or procedure can the payer get the money back?

The correct sentence is: the payment was final, so the money can come back only through a *new* payment, for example a refund, a chargeback or a direct-debit refund.

The wallet chains a method with recourse to one without. The customer can take the direct debit back for weeks, eight weeks without a reason in SEPA Core. The instant transfer is gone in seconds, and a recall is only a request. The wallet has given an unsecured loan to a stranger. It should hold money that came in with recourse, or limit what may leave, or accept only push payments for loading."

**Marking:** 1.5 pts: three terms, half a point each. 0.5 pts: the corrected sentence. 1 pt: the chain, with the loan to the new customer.

**Read again:** G5.3 (sections 3, 5 and 7).

### A4 — Four corners in the books

**Model answer.**

**1.** Books of Bank A, the issuer:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Beat (liability) | 60.00 | |
| Due to scheme settlement (liability) | | 59.64 |
| Interchange income | | 0.36 |

Books of Bank B, the acquirer:

| Account | Debit | Credit |
|---|---|---|
| Due from scheme settlement (asset) | 59.64 | |
| Interchange (expense) | 0.36 | |
| Scheme fee (expense) | 0.12 | |
| Deposits: Café Luna (liability) | | 58.80 |
| Merchant fee income | | 1.20 |
| Due to scheme for fees (liability) | | 0.12 |

The fee of 1.20 splits into 0.36 for the issuer, 0.12 for the scheme and 0.72 for the acquirer.

**2.** "The café relies on the promise of its own acquirer, Bank B. Bank B relies on Bank A, and the scheme makes the two trust each other. If Beat never pays, Bank A carries the loss, because it approved the payment and must pay under the scheme rules."

**3.** "With one company for both sides, the payment is one entry in one ledger: debit Beat 60.00, credit the café 58.80, credit fee income 1.20. There is no debt between institutions and nothing to settle, and the whole fee stays in one company."

**Marking:** 2.5 pts: issuer (1) and acquirer (1.5). If you used a card receivable from Beat in place of the deposit, that is right for a credit card. 1 pt: part 2, half for each sentence. 0.5 pts: part 3.

**Read again:** G5.2 (sections 4 and 5).

### A5 — Three sentences, corrected

**Model answer.**

- (a) "Swift carried an *instruction about* the dollars. The dollars moved when balances changed in the books of the bank or central bank where the accounts are kept. Swift holds no accounts for customers' money and settles nothing."
- (b) "UPI is instant for the *customer*. The banks settle net, in cycles, on their accounts at the Reserve Bank of India. Until the cycle, the payee's bank has given credit."
- (c) "The check digits show only that the number was typed consistently. They don't show that the account exists, that it is open or who owns it. For the owner you need a name check at the payee's bank."

**Marking:** 1 pt each: half for the correction, half for the reason.

**Read again:** G5.6 (section 4), G7.2 (section 3), G6.8 (sections 3 and 6), G5.7 (sections 3 and 6).

---

## Section B (23 pts)

### B1 — Sender and recipient in one bank

**Model answer.** "Ana's balance falls once, from 500 to 400, at the moment when the bank accepts the order for execution. If the bank examines the order first, a hold already lowers the available balance, without an entry. Beat's balance rises from 50 to 150 in the same instant, because it is the second line of the same event." Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Ana (liability) | 100.00 | |
| Deposits: Beat (liability) | | 100.00 |

"The bank owes the same total as before. It only owes a part of it to somebody else. No other bank and no payment system takes part, and nothing is left to settle.

The bank must check the *available* balance: the booked balance minus holds. The check and the posting belong in one database transaction. Otherwise two orders at the same moment both see 500, and Ana can spend more than she has."

**Marking:** 1 pt: both balances and the moment. 1.5 pts: the posting. 1.5 pts: available balance (0.75), and the race between two orders (0.75).

**Read again:** G14.11 (sections 2 and 3), G14.3.

### B2 — Two banks

**Model answer.** Information, who tells whom what:

```text
 Ana           Bank A          Payment system /       Bank B          Beat
  |              |               central bank           |               |
  |--1 order --->|                    |                 |               |
  |<-2 accepted--|                    |                 |               |
  |              |--3 "100 for Beat"->|---------------->|  14:00        |
  |              |<------- 4 "accepted" ----------------|               |
  |              |                    |                 |--5 "+100" --->|
  |              |<-6 "cycle settled"-|---------------->|  18:00        |
```

Money, which debts change:

```text
 moment             Bank A owes   in transit   Bank A owes   Bank B owes   reserves
                    Ana           (Bank A)     Bank B        Beat          A / B
 before             500           -            -             50            unchanged
 1 order accepted   400           100          -             50            unchanged
 2 exchange, 14:00  400           -            100           150           unchanged
 3 settled, 18:00   400           -            -             150           -100 / +100
```

**Moment 1.** Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Ana (liability) | 100.00 | |
| Transfers in transit (liability) | | 100.00 |

**Moment 2.** Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Transfers in transit (liability) | 100.00 | |
| Interbank clearing | | 100.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| Interbank clearing | 100.00 | |
| Deposits: Beat (liability) | | 100.00 |

**Moment 3.** Books of the central bank:

| Account | Debit | Credit |
|---|---|---|
| Reserves of Bank A (liability) | 100.00 | |
| Reserves of Bank B (liability) | | 100.00 |

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Interbank clearing | 100.00 | |
| Reserves at the central bank (asset) | | 100.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| Reserves at the central bank (asset) | 100.00 | |
| Interbank clearing | | 100.00 |

"The central bank does for the banks what Bank A did for Ana and Beat in B1. An interbank payment is an on-us payment one floor higher."

**Marking:**

- 1.5 pts: two separate pictures, with messages in one and balances in the other.
- 1 pt: moment 1. If your bank places a hold and debits Ana when it sends the payment, that is right too, if you say so.
- 1.5 pts: moment 2, half for Bank A and 1 for Bank B.
- 2 pts: moment 3, 1 for the central bank and half for each bank.

**Read again:** G14.11 (section 4), G2.8 (section 4), G5.6 (section 3).

### B3 — Settlement is still open

**Model answer.** "Ana sees 400 and Beat sees 150. For both, the payment is over. Beat can spend the money.

The reserves are the same as in the morning. Bank A owes Bank B 100. The amount stands on the interbank clearing account in both books: as a credit balance at Bank A and as a debit balance at Bank B. The two always cancel out.

If Bank A fails at 15:30, Bank B loses. It has credited Beat, so it owes him 150 for certain, and it has a claim of 100 on a failed bank. Beat keeps his money, because his claim is on Bank B. This is settlement risk. Bank B carries it, unless the system protects its members, for example with money that was paid in before.

The app should store facts with their times, such as `credited_at` and `settled_at`. 'Done' is true for Ana and Beat and false for the banks."

**Marking:** 1 pt: both balances, and unchanged reserves. 1 pt: the debt and its account. 1 pt: Bank B, with the reason. 1 pt: two separate facts.

**Read again:** G14.11 (section 7), G5.11 (sections 4 and 5), G5.4 (section 4).

### B4 — Halfway

**Model answer.**

**(a) The server stops between two lines.** "Nothing has happened. Both lines belong to one database transaction, and without a `COMMIT` neither exists. Ana has 500."

**(b) Bank B says no.** The money goes back from transit. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Transfers in transit (liability) | 100.00 | |
| Deposits: Ana (liability) | | 100.00 |

"Ana has 500 again. The first posting stays, and nothing is deleted."

**(c) No answer.** "The posting for an unknown result is no posting. The 100 stays in transit. That is an exact statement: it has left Ana, and we don't know the result."

| Reaction | If Bank B did not receive the message | If Bank B did receive it |
|---|---|---|
| Give Ana the 100 back | Right | Beat has 100 and Ana too: Bank A has lost 100 |
| Send a *new* payment | Right | Beat gets 200 |
| Leave it in transit and ask | Right, a bit later | Right |

"Bank A asks for the status, or it repeats the *same* message with the *same* identifier, so that Bank B can recognise it. A missing answer isn't a no."

**Marking:** 1 pt: case (a). 1.5 pts: case (b) with the posting. 2.5 pts: case (c): no posting (0.75), one loss for each wrong reaction (0.5 each), the status question or the same identifier (0.75).

**Read again:** G14.11 (section 5), G6.7 (section 4).

### B5 — "Please reverse it"

**Model answer.** "First I ask what is meant:

1. *Cancel* an order that hasn't been sent: the money goes from transit back to Ana.
2. Correct a *wrong posting* in our own books: the mirror image of the wrong entry.
3. A *return*: Bank B can't credit Beat and sends the money back.
4. A *recall*: Ana made a mistake or was tricked, and asks for the money. Beat or his bank must normally agree.

After the settlement, nothing can be undone. A reversal is a second payment in the opposite direction."

Beat agrees. Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Beat (liability) | 100.00 | |
| Interbank clearing | | 100.00 |

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Interbank clearing | 100.00 | |
| Deposits: Ana (liability) | | 100.00 |

"Now Bank B owes Bank A 100, and the next cycle settles it. Ana's statement shows −100 and +100 on two dates.

With only 30 left, the return of 100 is refused, or it would create a debt of 70. Whether the bank may take money from Beat is a question of law and contract. The ledger can show the claim. It can't make him pay."

**Marking:** 2 pts: half a point per meaning. 1.5 pts: both postings. 0.5 pts: the case with 30.

**Read again:** G14.11 (section 6), G5.3 (sections 3 and 5).

---

## Section C (20 pts)

### C1 — Three banks

**Model answer.**

**1.** Gross: 80 + 30 + 50 + 60 + 40 + 20 = **280**.

Bilateral: A pays B 30, C pays A 10, B pays C 40. Together **80**.

Multilateral:

| Bank | Receives | Sends | Net position |
|---|---|---|---|
| A | 90 | 110 | −20 |
| B | 100 | 110 | −10 |
| C | 90 | 60 | +30 |
| Sum | 280 | 280 | 0 |

Only **30** moves.

**2.** Books of the central bank, in CHF million:

| Account | Debit | Credit |
|---|---|---|
| Reserve account: Bank A (liability) | 20 | |
| Reserve account: Bank B (liability) | 10 | |
| Reserve account: Bank C (liability) | | 30 |

**3.** "Without Bank A, Bank B sends 60 to C and receives 20 from C. Its position falls from −10 to **−40**. It did nothing wrong, and it must find four times as much money within hours. If it can't, the next recalculation starts. An unwind passes the failure on, and that is systemic risk. Modern systems use prefunding or collateral, caps on the net debt, a guarantee fund with loss sharing, more cycles per day, or credit to customers only after settlement."

**4.** "Gross settlement costs liquidity: the money must be there before each payment. Net settlement costs credit risk: the banks owe each other money until the cycle is settled."

**Marking:** 2.5 pts: gross (0.5), bilateral (0.75), multilateral (1.25). 1 pt: the posting. 1.5 pts: −40 (0.5), the spreading (0.5), two protections (0.5). 1 pt: part 4.

**Read again:** G5.4 (sections 2 to 6).

### C2 — Three honest numbers

**Model answer.**

| Sales to accounting | CHF |
|---|---|
| Authorised on Monday | 24,000 |
| Cancelled authorisations | −700 |
| Final amounts lower than authorised | −250 |
| Sales after the cut-off, cleared on Tuesday | −1,900 |
| Sunday's sales, cleared on Monday | +1,450 |
| **Cleared on Monday** | **22,600** |

| Friday's clearing to the bank account | CHF |
|---|---|
| Cleared on Friday | 18,300 |
| Refunds | −420 |
| Scheme fees | −260 |
| **Expected on Monday** | **17,620** |
| Received on Monday | 17,580 |
| **Without a reason** | **40** |

"No report is wrong. Each one counts another event: authorisation, clearing and settlement. The first bridge closes with zero. In the second one, 40 have no reason yet. Somebody must search for them, for example a fee, a correction or a record that is missing in Friday's file. Until then the 40 stay visible as an open item with an owner and an age. I also change the titles of the reports. 'Volume' says nothing. 'Cleared volume by clearing date' does."

**Marking:** 1.5 pts: the first bridge. 1.25 pts: the second bridge, with the 40. 0.75 pts: three events, no wrong report. 0.5 pts: the 40 gets an owner. Posting the 40 away without a reason costs this half point.

**Read again:** G5.10 (section 6), G5.6 (section 5).

### C3 — Holds

**Model answer.**

| Step | Actual | Held | Available |
|---|---|---|---|
| Start | 300 | 0 | 300 |
| Hotel reserves 200 | 300 | 200 | 100 |
| Shop asks for 120: declined | 300 | 200 | 100 |
| Café reserves 40 | 300 | 240 | 60 |
| Hotel presents 185 | 115 | 40 | 75 |

"The whole hold of the hotel ends, not only 185 of it. The booking and the end of the hold happen in one database transaction.

A ledger entry records a change in who owns or owes what. A reservation changes nothing of that: the bank still owes Beat 300. It changes only what he is allowed to spend. A merchant's pending sale is different, because the provider already owes the money and only the date of payment is in the future. The question is: if the company failed tonight, would this person have a claim for the amount? Yes: ledger. No: hold.

The café's reservation stays until its expiry. Beat has 115 on his account and can spend only 75, for a payment that will never come. The café should have sent a reversal. The expiry date is the safety net, and the app should show the reservation as a line with the merchant's name."

**Marking:** 2 pts: the table; half a point for each of the steps after the start. 1 pt: part 2, half for the reason and half for the question. 1 pt: part 3.

**Read again:** G14.3 (sections 2 to 6), G5.10 (section 5).

### C4 — The evening check

**Model answer.**

**1.**

```text
 Owed   84,260 (positive wallets) + 1,500 (in transit) + 300 (unknown)  = 86,060
 Held   52,000 (statement Bank A) + 33,500 (statement Bank B)           = 85,500
 Cover  85,500 - 86,060                                                 =   -560
```

**2.** "40 are missing because Bank A took its fee from the customers' money. 520 are missing because customers already see card top-ups that the acquirer hasn't paid. Together 560." Books of Acme Pay, the fee:

| Account | Debit | Credit |
|---|---|---|
| Bank fees (expense) | 40 | |
| Customer funds at Bank A (asset) | | 40 |

Books of Acme Pay, the repair with the company's own money, on the same day:

| Account | Debit | Credit |
|---|---|---|
| Customer funds at Bank A (asset) | 560 | |
| Own operating account (asset) | | 560 |

"Then I ask Bank A to charge its fees to our own account. When the acquirer pays the 520, that money goes to our own account, because we have advanced it."

**3.** "84,200 is a net number. It uses the debt of one customer to reduce what we owe to others. The other customers can still demand 84,260 in full, and the 60 are our own claim, which we may never collect. The ledger balance of 52,040 is our belief and not the bank's number. If a program books money that never arrived, the wallets and the ledger rise together, and an internal comparison finds nothing."

**4.** "The comparison of ledger and statement finds only what one side has booked and the other hasn't, here the 40. The 520 are booked correctly everywhere: as a claim on the acquirer and as a debt to customers. All records agree, and the money still isn't there. So the cover needs its own check."

**Marking:** 1.5 pts: owed, held and cover. 2 pts: both causes (1) and both postings (1). 1.5 pts: each mistake with its danger. 1 pt: part 4. Without the withdrawals in transit or the unknown money, take 0.5 off part 1. If you say that a law allows a delay for card top-ups and show the 520 separately, that is right too.

**Read again:** G14.8 (sections 3, 4, 6 and 7), G14.2 (sections 5 and 6).

---

## Section D (20 pts)

### D1 — The grid on a rail nobody knows

**Model answer.**

**1. Classification.** "Volta is a *scheme*, because there is a rulebook that banks sign. It is also a *rail*, because debts between the banks arise in its central system, and its net amounts are settled. The *operator* is Volta Clearing Ltd. The *interface* is the phone number in the bank's app, with a directory behind it. The *product* is the account that customers have at their own bank. Volta has no contract with customers in this text."

**2. The grid.**

| | From the text | What I would ask |
|---|---|---|
| **1 Reach** | 42 banks, 70% of current accounts, one country. 12 banks can only receive | How many accounts can *send*? Must banks join? Which share of customers has registered a phone number? |
| **2 Speed** | The payee's bank must credit within 15 seconds | What happens after 15 seconds without an answer, and whom do I ask? |
| **3 Finality** | For the payee: when the payee's bank has confirmed the credit, by the rulebook. Between the banks: only at settlement | Is the rulebook protected by law if a bank goes bankrupt? |
| **4 Settlement** | Net, in *commercial-bank* money at Bank S, at 10:00 and 16:00 on business days. Cap of 5 million, deposit of 2 million | Who pays if a bank fails with a debt above its deposit? What happens if Bank S fails? |
| **5 Cost** | The payer's bank pays 0.04 per payment | What do the payer and the payee pay to their banks? |
| **6 Limits** | At most 2,000 per payment, by the scheme | Is there a limit per day? May banks set lower ones? |
| **7 Recourse** | A request that is passed on. No right | Is there a deadline for the answer? Is money blocked in the meantime? Who carries the loss after a deception? |
| **8 Data** | 35 characters of free text | Is there a structured reference that reaches the payee unchanged? |
| **9 Availability** | Customers: every hour of every day. Settlement: only on business days | What about maintenance and failures? What do customers see then? |

**3. Risk-free?** "No. The payee's bank credits its customer before it has received money, so it lends to the other banks until the next cycle. And after the cycle it holds a claim on Bank S, which can fail.

Friday 16:00 to Monday 10:00 is 66 hours without settlement. Bank K's debt grows by 90,000 per hour. 5,000,000 ÷ 90,000 = 55.6 hours, so it reaches the limit on **Sunday at about 23:30**. From then on, payments of its customers are refused, although every customer has money on the account. Up to 5 − 2 = **CHF 3 million** of a bank's debt isn't covered by its deposit. Remedies: a higher deposit, more cycles also at weekends, or gross settlement of each payment."

**4. Two occasions, seen from the payee.**

- (a) "Yes. 1,800 is under the limit, the credit is final within seconds also on a Saturday, and the buyer can't take it back by right. One condition: the buyer's bank takes part and can send. With this reach, some buyers can't pay in this way, so I need a second method."
- (b) "Not by itself. Volta is a push payment: each subscriber would have to act every month. There is no mandate and no collection. The 35 characters of text also make it hard to match 300 payments. A direct debit fits, or a standing order that the customer sets up."

**Marking:**

- 1.5 pts: the classification with at least scheme, rail and operator.
- 4.5 pts: half a point per row. A row gets the full half point only with the right content from the text. A sensible open question replaces what is missing.
- 2.5 pts: credit between the banks (0.5), Bank S (0.5), Sunday about 23:30 (0.75), what the customers notice (0.25), 3 million (0.5).
- 1.5 pts: both occasions with reasons, 0.75 each.
- A grid without any open question: at most 7 of 10.

**Read again:** G5.9 (sections 3, 4 and 7), G5.8 (sections 2 and 4), G5.4 (sections 4 and 6), G5.5 (sections 2 and 7), G6.7 (section 5).

### D2 — Five direct debits come back

**Model answer.**

**1.** Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Café Luna (liability) | 170 | |
| Clearing (asset or liability) | | 150 |
| Fee income | | 20 |

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| Due from customers (asset) | 150 | |
| Bank charges (expense) | 20 | |
| Bank account (asset) | | 170 |

"The five invoices are open again. A return ends the payment and not the debt."

**2.** "A *return* comes from the debtor's bank after settlement, for example because money is missing, up to five business days after the due date. A *refund* is the right of the debtor: eight weeks without a reason, up to 13 months if there was no mandate. A *reversal* comes from the creditor, for example after collecting twice."

**3.** "The last eight weeks contain two dates, 1 February and 1 March. 2 × 200 × 30 = **EUR 12,000**. If the café is bankrupt, its bank, Bank B, stands behind this amount. Every collection is a small loan by the creditor's bank."

**Marking:** 2 pts: 1 per posting. 1 pt: three words with three actors. 1 pt: 12,000 (0.5) and Bank B (0.5).

**Read again:** G6.5 (sections 3 and 5 to 7).

### D3 — Three wallets

**Model answer.**

| | Type | When the wallet company owes money | Who answers in a dispute of the card payment |
|---|---|---|---|
| First | **Pass-through** | Never. It presents the card of another institution | The café, through its acquirer. The wallet isn't a party |
| Second | **Staged** | Between the two stages: it has charged the card and still owes the shop | The wallet company. For the card scheme, it is the merchant. It then decides by its own contracts who bears the loss |
| Third | **Stored value** | As long as there is a balance: it owes the customer | There is no card in this purchase. If the balance was loaded by card, the wallet company answers for the loading |

"I classify the payment and not the brand, because one app can offer all three."

**Marking:** 1 pt per wallet: name (0.25), debt (0.5), dispute (0.25).

**Read again:** G6.11 (sections 2 to 6).

### D4 — Pay by bank

**Model answer.**

**1.** "The return in the browser proves nothing, because it passed through the customer's hands. The shop may trust messages from server to server: the status from the bank or the payment initiation service, or its signed message. The strongest proof is the entry on the shop's own account, matched by the reference."

**2.** "A request to pay asks the payer for money and brings amount, account and reference with it. The payer can refuse or ignore it, and 'accepted' is only the payer's promise. The name check asks the payee's bank before the payment whether the name fits the account. Neither of them moves money, and the payment initiation service doesn't either. The money moves in an ordinary transfer between the banks."

**3.** "Authentication answers the question whether it is really the customer. It is. The lie is about the purpose and the payee. The payment can be stopped *before* the order, with a name check, a warning that fits the case, a limit or a delay for a new payee. It can also be stopped at the *receiving* account, where a new account with many strange senders is noticeable. Afterwards there is only a recall, a request for what is left."

**Marking:** 1 pt for each part. In part 3, half for the reason and half for two places to act.

**Read again:** G6.14 (sections 1, 3 and 7), G6.9 (sections 2, 3 and 5), G6.13 (sections 1, 3 and 5).

---

## Section E (19 pts)

### E1 — Four banks and 50 euros of fees

**Model answer.**

**1.** "They are the two sides of one debt. For Bank A, its account at Bank C is a *nostro*, 'our account at your bank', an asset. For Bank C, the same account is a *vostro*, 'your account at our bank', a liability."

**2.** Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Ana (liability) | 2,020 | |
| Nostro EUR at Bank C (asset) | | 2,000 |
| Fee income | | 20 |

Books of Bank C:

| Account | Debit | Credit |
|---|---|---|
| Vostro: Bank A, EUR (liability) | 2,000 | |
| Reserves at the central bank (asset) | | 1,988 |
| Fee income | | 12 |

Books of the central bank:

| Account | Debit | Credit |
|---|---|---|
| Reserve account: Bank C (liability) | 1,988 | |
| Reserve account: Bank D (liability) | | 1,988 |

Books of Bank D:

| Account | Debit | Credit |
|---|---|---|
| Reserves at the central bank (asset) | 1,988 | |
| Vostro: Bank B, EUR (liability) | | 1,976 |
| Fee income | | 12 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| Nostro EUR at Bank D (asset) | 1,976 | |
| Deposits: Beat (liability) | | 1,970 |
| Fee income | | 6 |

"The credit in one table is the debit in the next one, seen from the other side. No euro has left the euro area."

**3.**

| | SHA | OUR | BEN |
|---|---|---|---|
| Debited from Ana | 2,020 | 2,050 | 2,000 |
| Credited to Beat | 1,970 | 2,000 | 1,950 |
| Kept by the four banks | 50 | 50 | 50 |

"The banks earn the same. The option decides only who pays, and who gets a surprise."

**Marking:** 0.5 pts: nostro and vostro. 4 pts: the postings: A 0.75, C 1, central bank 0.5, D 1, B 0.75. 1.5 pts: half a point per option.

**Read again:** G7.1 (sections 2, 4 and 5), G7.3 (section 3).

### E2 — Two halves of a currency trade

**Model answer.**

**1.** "If Bank H fails the day before, nothing has been paid. Bank A loses only the difference to a new deal: 5,000,000 × (0.9650 − 0.9400) = **CHF 125,000**, the replacement cost. At 11:00 the francs have gone and the euros haven't come. Bank A can lose the whole amount, up to **CHF 4,700,000**, minus what the bankruptcy pays later. That is principal risk, also called Herstatt risk."

**2.** "Finality protects the *receiver* of the francs. The euro payment was a separate payment in another system, and nothing linked the two. Bank A had only a claim for the euros."

**3.** "Payment versus payment releases one half if and only if the other half is released. For this, both balances must be in one ledger. It protects the principal. It leaves the replacement cost, because a new deal may have a worse price, and the liquidity risk, because Bank A needs the currency at once from somebody else. The system itself can also stop."

**Marking:** 2 pts: 1 per amount with its reason. 0.75 pts: part 2. 1.25 pts: both or none (0.75), and two risks that remain (0.5).

**Read again:** G7.4 (sections 3, 4 and 6), G5.5 (section 6).

### E3 — Ten minutes to Kenya

**Model answer.**

**1.** "A message crossed the border: the order with the code, and the permission to pay. No money did. The mother received notes that were in the shop already, against a balance that the operator had placed there in advance. Ana's notes are still at the kiosk. The operator refills the balance later, with one large payment for many customers. So the speed is bought with the operator's own capital."

**2.** The mother receives 300 × 147 = 44,100 shillings. At the mid rate they are worth 44,100 ÷ 150 = CHF 294. The margin in the rate is 6, plus the fee of 10. The total cost is **CHF 16, or 5.3% of the 300**.

**3.** Books of the operator, in shillings:

| Account | Debit | Credit |
|---|---|---|
| Transfers to be paid out (liability) | 44,100 | |
| Prefunded balance at the shop (asset) | | 44,100 |

**Marking:** 1 pt per part. In part 2, a cost of only 10 gives 0.

**Read again:** G7.5 (sections 1, 3, 4 and 5).

### E4 — What must change before the launch

**Model answer.**

| | What will go wrong | What I demand |
|---|---|---|
| (a) | A message about money isn't money. It can be early, wrong or repeated, and the money may never come. Then we have paid out other people's money | Book on the statement of the account, or on a booking notice of the bank that keeps it. If the product must be faster, book a claim named "expected incoming payments", with a limit, because that is a loan. Each message id counts once |
| (b) | No answer isn't a no. The first payout may have been executed, and the supplier is paid twice. A payout can't be called back by right | A state "unknown". The amount stays in transit. Ask for the status, or repeat the same payment with the same identifier. The second provider only after a definite no |
| (c) | Nobody can say what a balance means, and what merchants owe us hides what we owe to other merchants | A closed chart of accounts: one meaning per account and posting rules per event. A suspense account with an owner and an age per item in place of `misc`. Report credit and debit balances of merchants separately |
| (d) | Each rail has its own cut-offs, holidays and cycles. On Friday evening or before Easter, the date is wrong, and the liquidity plan too | One calendar per rail as data, with cut-off times. The settlement date comes from the cycle of the rail, and the real date from the statement |
| (e) | Reject and freeze aren't the same. The law may demand that the money of a listed person is blocked. And telling a customer about a suspicion can be an offence | A hold for review with a person who decides. Two separate ways, "rejected" and "frozen", the second without an automatic exit. A neutral text such as "under review" |
| (f) | The customer pays through the rate and will find out by comparing. "No fee" then looks like a deception | Show the total: how much arrives for what the customer pays, with the rate and the difference from the mid rate. A lawyer checks the rules on price information in each country |

"If I could demand only two changes, I would take (a) and (b). They lose money on the first bad day."

**Marking:** 1 pt per sentence: half for what goes wrong, half for the change.

**Read again:** G5.6 (sections 1, 5 and 8), G14.11 (section 5), G7.9 (section 6), G14.2 (sections 1, 2 and 7), G6.4 (sections 4 and 8), G7.7 (section 5), G7.5 (section 5).

---

## Grading reminders

- Less than 17 points in section B: read G14.11 again and answer the six questions aloud, with postings, on two different days.
- If you lost points in D1, take a payment method that you use, and fill in the nine rows from official pages only. Mark what you couldn't find.
- If most lost points are in B3, C1 and E2, the missing piece is the time between two events. For each payment, write down who owes whom at each moment.
