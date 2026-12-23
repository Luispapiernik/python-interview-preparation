# Finance Stage 4 Exam — Platform Builder

**Time: 3 hours. No notes. A calculator is allowed.**
**Total: 100 points.** Target ≥ 80.

**Covers:** G12 (gateway and platform), G14.4 to G14.7 and G14.9 to G14.13 (ledgers in depth), G15 (transaction and payment systems), G17 (integration and data) and G22.1 to G22.5 (production-grade platforms).

**Rules for all questions**

- Rates, fees, limits and volumes are invented unless a question says otherwise. Round each amount to the cent.
- Write postings as a table with the columns Account, Debit and Credit. Say above each table whose books it shows, and mark each account as asset, liability, income or expense. A position account needs no class. Your own account names are fine if they are clear.
- If no entry is necessary, say so and give the reason. That is an answer, too.
- Customers are Ana and Beat, the merchant is Café Luna, the banks are Bank A and Bank B, and Acme Pay is an invented payment company.

---

## Section A — The payment as a product (20 pts)

**A1. (3 pts)** A shop considers three checkouts: a redirect to the provider's page, the provider's fields in an iframe on the shop's page, and an own form that posts the card number directly from the browser to the provider. For each one, say which computers can see the card number and which self-assessment questionnaire usually fits. Then a developer writes in the return page: `order.status = "paid"`. Give two reasons why this is wrong, and the correct source of the fact.

**A2. (5 pts)** Beat orders for CHF 240.00. His first card is declined. The second one is approved after his bank has asked him to confirm. One article is out of stock, so the shop captures only CHF 200.00 and says that nothing more will follow. Later it refunds CHF 50.00. The fee is 1.50% of the captured amount and isn't returned.

1. Describe the payment as resources and public states, from creation to refund. How many intents, attempts, captures and refunds exist?
2. Write Acme Pay's entries. At which steps is there no entry?
3. The shop's call for the capture ends with HTTP 500. What may the shop assume, and what does it do?

**A3. (4 pts)** You build the receiving end of Acme Pay's webhooks at a merchant. Design it so that four things do no harm: a forged message, a genuine message that somebody recorded and sends again tomorrow, the event "captured" that arrives before "authorised", and an event that never arrives. Say in which order the receiver works, and what prevents the same sale from being booked twice.

**A4. (4 pts)** A shop sells a machine for CHF 300 that costs it CHF 240. Customers can pay by direct debit or with a cash voucher at a kiosk.

1. What does silence mean for each of the two methods?
2. Up to which share of failed direct debits does shipping at once not lose money? Calculate the result of 100 orders with 15% and with 25% failures. With which alternative do you compare the case of 15% before you decide?
3. Which entry does Acme Pay make when a voucher is issued?
4. A direct debit of CHF 300 is refunded by the customer's bank in week six. Acme Pay has already paid out the merchant, whose balance is zero. The fee was 2.00% and is given back. Write the entry and the merchant's new balance.

**A5. (4 pts)** Café Luna sells coffee passes by the month. Beat has paid CHF 36.00 for April. On the morning of 13 April he changes to the plan for CHF 60.00. April has 30 days.

1. How much does he pay today, calculated by days?
2. Write the café's entry, and prove with the liability "Prepaid subscriptions" that the amount is right.
3. The nightly billing job crashes and runs again. What prevents a second invoice, and what a second charge?
4. In May Beat's renewal is refused with "card reported stolen". What do you do, and what don't you do?

---

## Section B — Routing, risk, marketplace, operation (20 pts)

**B1. (4 pts)** A merchant has two acquirers. A approves 91% and costs CHF 1.40 per sale of CHF 100. B approves 89% and costs CHF 0.60.

1. Which one do you choose if the merchant's margin on the goods is CHF 8, and which one at CHF 40? Calculate.
2. Acquirer A doesn't answer a payment within 20 seconds. A colleague wants to send it to B with the same idempotency key. What do you say?
3. How does failover still save most of the sales during an outage?

**B2. (4 pts)** An online shop has 20,000 orders in a month, 0.5% of them fraud. A rule stops 70% of the frauds and also blocks 2% of the honest customers. A missed fraud costs CHF 140, a refused honest customer costs CHF 60.

1. Calculate the precision of the rule, and its total cost compared with doing nothing.
2. From which probability of fraud should an order be blocked?
3. The rule counts attempts per device and is fed by a stream that is 12 seconds behind. A thief makes two attempts per second, and the limit is 6. About how many attempts pass, and what do you change?
4. An acquirer in the EU had remote card payments of EUR 60,000,000 in the quarter and EUR 33,000 of fraud. The limits for the low-risk exemption are 0.13% up to EUR 100, 0.06% up to EUR 250 and 0.01% up to EUR 500. Up to which amount may it use the exemption, and who normally bears a fraud after it?

**B3. (5 pts)** Ana orders on a delivery platform: a cake for CHF 120.00 from Café Luna and the delivery for CHF 15.00 by the courier Beat. She pays CHF 135.00 once. The platform takes 10% of the cake price plus 8.1% value-added tax on its commission. Acme Pay charges the platform 1.40% of the total + CHF 0.10, plus 8.1% value-added tax on this fee.

1. Calculate every share, and write Acme Pay's entries when the sale is captured. Whose tax appears in Acme's books?
2. Everybody has been paid out. Then Ana gets the CHF 120.00 for the cake back. Write the entry. Who owes whom now, and in which order is the money recovered?
3. Why shouldn't the platform collect the CHF 135.00 on its own account and pass it on?

**B4. (4 pts)** It is a payday, 14:40. The total approval rate has fallen from 90% to 87%. At the same moment the upload of a payout file to Bank A breaks: 900 payouts, CHF 2,700,000.00 in total. The cut-off is 16:00.

1. What do you look at to find the cause of the 87%, and why isn't "within the usual range" an answer?
2. What do you do with the file, step by step? Name two reflexes that are forbidden. What do the books show in this hour?
3. The service level is 99.95% of 4,500,000 payments a month. How many failures may you have, and how long does this last in a full outage at 25 payments per second?
4. Write the message to the merchants in three or four sentences, for a failure that concerns only the cards of one bank.

**B5. (3 pts)** Judge three proposals of the sales team, with a number or a rule for each.

1. "French cards are approved better in France. Let's register Café Luna with an address in Lyon and send all French cards there."
2. "The new telephone shop sells CHF 15,000 a day and delivers after 12 days. Let's give it payouts from the first day. Its passport check was perfect."
3. "Our restaurant software has CHF 20 million of card volume a month. With the managed solution we earn 0.40% and have CHF 30,000 of fixed cost. As our own payment facilitator we earn 0.65% after losses and have CHF 120,000. Let's become a facilitator."

---

## Section C — The ledger under load, over time, across borders (22 pts)

**C1. (5 pts)**

1. A wallet holds CHF 100.00. Two withdrawals of CHF 70.00 arrive in the same millisecond. Show how both can pass although each program checks the balance. Then give the mechanism that stops it, in words or SQL.
2. Every sale updates the stored balance of `income:merchant-fees`. A commit takes 4 ms. How many sales per second are possible? At 300 sales per second, how many wait after two minutes, and how long does the last one wait? Do more application servers help?
3. What do you do with this account, and why is it allowed? Why isn't "the highest entry id" a safe limit for a balance snapshot?

**C2. (3 pts)** On 20 November Acme Pay charged Café Luna a monthly fee of CHF 180.00 instead of CHF 18.00. The error is found on 10 December. November is closed. Write the entries with their dates, and show the fee income of both months. Name two constraints that protect such corrections. What changes if the same error hit 50,000 merchants?

**C3. (5 pts)** Ana converts CHF 485.00 into EUR 500.00 in her Acme Pay wallet. The market rate is 0.96 CHF per euro.

1. Write the entries. Why can't you simply debit CHF 485.00 and credit EUR 500.00?
2. What is Acme's position now, and where do you read it?
3. Acme buys the euros from Bank A at 0.962. The deal is confirmed on the same day and settles two business days later. Write the entries for both moments, and calculate the profit.
4. Suppose Acme had not bought them, and the closing rate in the evening is 0.98. What is the FX result of the day, and is it realised?

**C4. (4 pts)** These are all bookings of Café Luna's account at Acme Pay:

| Booking | Counts on | Booked on | Amount |
|---|---|---|---|
| Sale 11 | 10 January | 10 January | +800.00 |
| Fee | 15 January | 15 January | −20.00 |
| Sale 19 | 31 January | 2 February | +150.00 |
| Payout | 5 February | 5 February | −600.00 |

1. What was the balance at the end of 31 January, as known on the morning of 1 February and as known on 10 February? What was the balance at the end of 5 February?
2. The January statement was sent on 1 February. On which statement does sale 19 appear, and with which dates?
3. The nightly export to the general ledger selects "all transactions of yesterday". Which transactions does it lose, and what is the safe way?

**C5. (5 pts)** Ana has an account at Bank A, Beat at Bank B. Ana sends CHF 320.00. The banks exchange payments during the day and settle the net amount at the central bank in the evening.

1. Write the entries of Bank A at three moments: order accepted, payment cleared, cycle settled. Write Bank B's entries at the last two.
2. Bank B doesn't answer after the message was sent. What does Bank A post?
3. Bank A fails after clearing and before settlement. Who loses the CHF 320.00?
4. A week later the balance of Bank A's clearing account is 0.00, but the clearing house reports differences for two cycles. How can both be true, and which control finds it?

---

## Section D — Payments across systems (23 pts)

**D1. (5 pts)** Ana sends CHF 450.00 from her wallet to Beat's bank account. Acme Pay sends the order to Bank A. This happens:

| Time | Event |
|---|---|
| 10:00:00 | Acme accepts the order and calls Bank A |
| 10:00:30 | No answer. Acme stops waiting |
| 10:00:31 | Status query. Bank A answers "not found" |
| 10:05 | Bank A finds the order in its queue and executes it. The message gets lost |
| 10:10 | Status query. Bank A answers "executed at 10:05" |
| Two days later | Beat's account is closed. The money comes back |

1. Give the state of the payout and Acme's entry after each line. Say where there is none.
2. What may Acme conclude at 10:00:31? What would have happened if it had given Ana her money back?
3. At 10:20 a late message "rejected" arrives. What does the system do?

**D2. (4 pts)** Ana pays a hotel in Vienna EUR 400.00 from her franc wallet, at 0.97 CHF per euro. Acme reserves CHF 388.00 and buys the euros from Bank A for CHF 384.40. They are delivered at once to Acme's euro account at a partner bank. Acme orders this partner to pay the hotel. The partner rejects: account closed. Bank A takes the euros back for CHF 383.60, again with delivery at once.

1. Which step is the pivot, and why are the steps in this order? What could Acme have done before the first step?
2. Write the entries for the sale of the euros, for the loss, and for Ana. Which accounts must be zero at the end?
3. The worker died after Bank A had sold the euros and before our commit. What happens after the restart, and what makes it safe?
4. Months later somebody replays all stored events to repair a report, and payments are sent again. What was the design error?

**D3. (4 pts)**

1. A batch job must send 600,000 salary payments between 14:00 and 16:00, at an even speed. At 15:10 it dies, after 350,000. It is restarted at 15:20. When does it finish? Which properties let the operator restart it without fear?
2. The same hub executes 150 payments per second. At 09:00:00 a file with 36,000 salaries from one employer arrives. At 09:00:01 Ana sends an instant payment and expects an answer in ten seconds. How long does she wait in a single line? Which two changes do you make? How do you keep the employer's account from becoming a bottleneck?
3. An order arrives on Thursday at 18:30. The cut-off is 17:00, and the settlement system is closed on Friday and on Monday. What is the earliest execution day? Why is it wrong to store the cut-off as "16:00 UTC"?

**D4. (6 pts)** Reconcile Acme Pay's account for customer money at Bank A for 9 March. Transfers may lose up to CHF 5.00 to foreign bank charges, if the reference matches.

| Acme's ledger | CHF | Bank A's statement | CHF |
|---|---|---|---|
| PAY-31, payout | −400.00 | BATCH-4, 2 payments (PAY-31, PAY-32) | −550.00 |
| PAY-32, payout | −150.00 | PAY-33 | −620.00 |
| PAY-33, payout | −620.00 | ACQ-12 | +980.50 |
| ACQ-12, card settlement | +980.50 | TOP-8, from abroad | +296.00 |
| TOP-8, top-up | +300.00 | M. Rossi, no reference | +55.00 |
| PAY-34, payout, executed at 23:55 | −90.00 | Account fee | −14.00 |

1. Calculate both totals and their difference. Match the lines, and name the rule for each match.
2. List what remains open, and prove that the difference is explained completely.
3. Write the entries that follow. What is the difference afterwards, and is the day "finished"?
4. A colleague proposes a rule: "Find any combination of open items whose sum fits the line." Why do you refuse?
5. Acme opened a second account for customer money at Bank B last month. What must exist before its first payment, and what does it cost if it doesn't?

**D5. (4 pts)** Acme Pay sends Bank A a `pain.001` with four merchant payouts, CHF 60,000.00 together. It receives, one after the other: "bytes received"; "signatures valid"; a `pain.002`, file accepted; a `pain.002`, one payout of CHF 5,000.00 rejected with `AC04`; a `camt.054`, account debited with CHF 55,000.00. In the evening a `camt.053` arrives.

1. What does each receipt prove? At which moment did money move?
2. Write Acme's entries at the right receipts. What happens if the program posts from both `camt` messages?
3. A self-service machine speaks ISO 8583 and gives up after 15 seconds. It sends a reversal, `0420`, for a transfer that was already settled over an instant rail. What does the gateway answer, and what must it not do?

---

## Section E — Evidence, data and the launch decision (15 pts)

**E1. (3 pts)** On 15 January Acme Pay files its profit for the last year: CHF 62,000. On 22 January the acquirer's invoice for December arrives, CHF 5,000, and is booked with a date in December. When the supervisor asks, the same query says 57,000.

1. Why does the report change, and which second date makes it repeatable? Which number was right?
2. Which entry on 31 December would have prevented most of this, if the expected amount was CHF 4,800?
3. The copy of the ledger in the warehouse has the same number of rows and the same sum as the original. Why isn't this a proof, and what do you compare?

**E2. (3 pts)** A supplier sells you a message queue with "exactly-once processing". Prove at the whiteboard, with two stories, that a worker that calls a bank can't be exactly-once. Then name the ingredients that give an effectively-once outcome, and the last control that proves it every day.

**E3. (5 pts)** Five incidents. For each one, name the control that would have prevented or found it, and say why the control in brackets isn't enough.

1. The database owner changes an entry from March and recomputes all nightly hash seals. (A hash chain in the same database)
2. A support employee books CHF 4,000.00 of goodwill for a friend through the normal screen. (Immutable entries)
3. A payout file goes to a new bank account twice, and nobody notices for 22 days. (A better matching engine)
4. Marketing writes to customers who were selected by a column that marks open money-laundering cases. (Encryption of the database)
5. A supplier reads Acme's open-banking access tokens in a log file, while a customer has withdrawn the consent. (An expiry date in the token)

**E4. (4 pts)** Acme Pay wants to launch its wallet on Monday. The plan contains four sentences:

- "The balance check before a payment reads the database copy, because it is usually only 100 ms behind."
- "If the primary database dies, the asynchronous copy takes over within a minute, and payouts continue immediately."
- "The trial balance is checked every night. The comparison with the bank follows in phase 2."
- "Test coverage is 95%. The new fee calculation goes live for all 40,000 merchants on the first of the month."

What would stop you from launching? For each sentence, describe the failure, and the change or the test that you demand.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | You can design and defend a payment platform. Start stage 5. |
| 80–89 | On target. Repeat the lessons behind your misses this week, then start stage 5. |
| 65–79 | Read the modules of your two weakest sections again, then repeat only these sections. |
| < 65 | Go back to G15.2, G15.3, G14.12 and G15.6. The other lessons build on these four. |

**Hard rule:** D1 and D4 are the core of this stage: an unknown outcome and an explained difference. If you lose more than two points on either of them, repeat it until it is fluent, whatever your total is.

**Answers:** `exams/EXAM_finance_stage4_ANSWERS.md`. Open it only after you have finished.
