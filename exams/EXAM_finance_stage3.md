# Finance Stage 3 Checkpoint Exam — Card Specialist

**Time: 2 hours 45 minutes. No notes. A calculator is allowed.**
**Total: 100 points.** Target ≥ 80.

**Covers:** G8 (card foundations), G9 (life of a card payment), G10 (chip, contactless, online and security), G11 (issuing).

**Rules for all questions**

- Rates, fees and time limits are invented unless a question says otherwise. Round each amount to the cent.
- If a question doesn't mention scheme fees, leave them out.
- Write postings as a table with the columns Account, Debit and Credit. Say above each table whose books it shows, and mark each account as asset, liability, income or expense.
- "Trace" always means two separate pictures: who tells whom what, and which balances or debts change, when, in whose books.
- Customers are Ana and Beat, the merchant is Café Luna, the banks are Bank A and Bank B, and Acme Pay is an invented payment company.

---

## Section A — Parties, promises and price (24 pts)

**A1. (4 pts)** Say in your own words what a payment card is, and why it "contains" no money. Then classify the two cards below with three independent questions. For each card, name the account that the issuer debits when a purchase is cleared.

1. A travel company gives Mia a card number in her phone. There is no plastic. The company loaded CHF 500 in advance, for business expenses only.
2. Beat has a private plastic card. His monthly bill is CHF 900. He pays CHF 200 and carries the rest into the next month.

**A2. (5 pts)** Ana buys a wedding cake from Café Luna for CHF 200, paid today with a credit card and delivered in two weeks. The café pays 1.20% in total. Interchange is 0.44%, and the acquirer pays the scheme 0.10%. For each of these four failures, say who loses, how much, and which promise was broken:

1. Ana never pays her card bill.
2. Her bank collapses after clearing and before settlement.
3. The acquirer collapses after it was settled and before it paid the café.
4. The café closes before the delivery, after it was paid out. Also calculate how many good sales of the same size the losing party needs to recover.

**A3. (3 pts)** Three companies all call themselves "PSP". For each one, name its real role, the evidence that shows it, and the party that owes the shop or producer its money tonight.

1. *Nordpay*: the shop has signed with Nordpay only. An annex names Bank B as the member of the card schemes. The payout arrives from Nordpay. The shop's name is on the sales receipt.
2. *Linka*: offers one interface to five acquirers. It sends a monthly invoice of CHF 0.08 per transaction. No sales money ever appears in its ledger.
3. *Vendio*: sells software for small producers. Its own name is on the customer's card statement, and its ledger has an account "Tax payable".

**A4. (5 pts)** A sale of CHF 250 is paid with a consumer credit card. Interchange is 0.44%. The scheme charges the acquirer 0.12% and the issuer 0.06%. The merchant pays 1.40% in total. Calculate what the merchant, the issuer, the acquirer and the scheme keep, and prove that nothing is missing. Then write the entries of the issuer and of the acquirer when the sale is cleared.

**A5. (3 pts)** A bakery has 3,000 card sales a month and CHF 24,000 of volume: 18,000 consumer debit (interchange 0.15%), 4,800 consumer credit (0.44%) and 1,200 commercial (1.50%). Scheme fees are 0.10% plus CHF 0.02 per sale. Offer 1 is blended: 1.30%, nothing else. Offer 2 is interchange++ with a margin of 0.25% plus CHF 0.04 per sale. Which offer is cheaper, and what property of the bakery explains it? Then a law lowers consumer credit interchange to 0.30%. Who gains, and how much, under each offer?

**A6. (4 pts)** An online furniture shop sells CHF 3,000 a day by card and delivers on average 40 days after the payment. The acquirer offers payout on the next day and a rolling reserve of 10% for 90 days.

1. Compare the undelivered sales with the reserve on day 20 after the start and in the steady state.
2. Write the acquirer's entries for one day of sales with a merchant fee of 1.50%: capture, reserve, payout. The fee is one amount; leave interchange out.
3. Name a tool that removes the exposure instead of securing it, and its price for the shop.

---

## Section B — From "may I?" to the payout (22 pts)

**B1. (7 pts)** Ana stays at Hotel Aare and pays with a debit card of Bank A. Her booked balance is CHF 1,000. On Monday the hotel asks for an estimated CHF 300. On Tuesday it raises this by CHF 80. On Thursday she checks out, and the final amount is CHF 350. On Friday the sale is cleared, and settlement and payout follow. Interchange is 0.20%, and the hotel pays Bank B, the acquirer, 1.50%. Trace the whole stay:

1. The information flow, with the name of each message.
2. Ana's booked, held and available balance after each day.
3. All entries of Bank A and Bank B, up to the payout.

**B2. (3 pts)** You receive an ISO 8583 message with type `0110` and bitmap `3220 0000 0AC0 0000`. What kind of message is it? Which fields are present? Your colleague concludes that the payment is approved, because an answer arrived. What do you say, and which fields do you use to find the request that belongs to this answer?

**B3. (4 pts)** Bank A's authorisation system is down. The scheme answers in its place. Bank A has allowed at most CHF 50 per payment and CHF 80 per card. Ana has CHF 60 available and makes three payments: 35, 30 and 25. Which ones are approved? What does Bank A receive when it is back, and what is Ana's available balance then? Write Bank A's entry when the approved sales are cleared. Interchange is left out. Who carries the risk, and why?

**B4. (5 pts)** Three banks are issuers and acquirers in one scheme. The table shows one day of sales in thousand francs. Interchange is 0.50%.

| Cards of ↓, at merchants of → | Bank A | Bank B | Bank C |
|---|---|---|---|
| Bank A | · | 600 | 200 |
| Bank B | 500 | · | 300 |
| Bank C | 100 | 400 | · |

Calculate the net position of each bank and check the sum. Write the entry in the books of the settlement bank. Explain what the result of Bank C means. Then say what happens if Bank A can't pay, and which claim the scheme's guarantee does not cover.

**B5. (3 pts)** Bank A reads the nightly clearing. What does it do in each case, and why?

1. Authorised CHF 120.00, presented CHF 108.00.
2. A purchase of EUR 200.00: the hold is CHF 188.00, and CHF 189.60 is presented.
3. A sale of CHF 64.00 for which no authorisation is found.
4. A record of CHF 75.00 that appears twice inside one valid file.
5. A complete file whose file number is already known.

---

## Section C — Undo, unknown, disputed, reconciled (24 pts)

**C1. (4 pts)** Which way back is right in each case: void, reversal or refund? Give the reason in one sentence each.

1. The waiter cancels an approved sale one minute later. It hasn't left for clearing.
2. The terminal got no answer.
3. A customer returns goods that were paid and settled last week.

Then write Bank B's (the acquirer's) entry for case 3: a sale of CHF 200 with 0.80% interchange, which is returned, and a merchant fee of 1.50%, which is not returned. What does the whole affair cost the merchant? Finally, explain why an *advice* isn't a fourth way back.

**C2. (6 pts)** At the whiteboard: the late original. A terminal at Café Luna sends an authorisation request for CHF 64.00. The request gets stuck in a queue. After 30 seconds the terminal gives up and sends a reversal. The reversal reaches Bank A *before* the request does.

1. Draw the messages between the terminal, the acquirer and Bank A in the order in which they arrive.
2. What must Bank A do at each arrival, and what goes wrong if it has no rule for this order?
3. Draw the states of the attempt in the terminal. Which arrow must not exist?
4. Now assume that the clean-up failed: the acquirer clears the sale of CHF 64.00, although Acme Pay has the attempt as `reversed` and the customer paid in cash. Write Acme Pay's entries when the report arrives and when the refund is accepted.

**C3. (4 pts)** A customer disputes a payment of CHF 150. The acquirer charges Acme Pay a fee of CHF 15 for each dispute, and Acme Pay charges the merchant CHF 20. The merchant's balance at Acme Pay is CHF 60.

1. Write Acme Pay's entry when the dispute opens, and give the merchant's new balance.
2. Write the entry if the merchant wins.
3. Defending costs CHF 25 of work and a fee of CHF 15 that comes back after a win. The chance of winning is 35%. Should the merchant defend? From which amount does it pay?

**C4. (7 pts)** Acme Pay's account `receivable:acquirer` shows these items for 3 June: P1 90.00, P2 150.00, P3 75.00 (captured at 23:52), P4 300.00 and the refund R1 −40.00. The acquirer's report for BATCH-311 says:

| Reference | Type | Gross | Fee | Net |
|---|---|---|---|---|
| P1 | Sale | 90.00 | 1.08 | 88.92 |
| P2 | Sale | 130.00 | 1.56 | 128.44 |
| P4 | Sale | 300.00 | 3.60 | 296.40 |
| P5 | Sale | 45.00 | 0.54 | 44.46 |
| R1 | Refund | −40.00 | 0.00 | −40.00 |
| CB7 | Chargeback of an old sale | −60.00 | 15.00 | −75.00 |

The bank statement shows one credit of CHF 443.22 with the text BATCH-311.

1. Make both matches: report against bank, ledger against report. List every difference with a likely cause.
2. Build the bridge from the ledger total to the bank credit, with a remainder of zero.
3. Write the entry with which Acme Pay books the settlement. The merchant bears the chargeback, and Acme Pay bears all fees.
4. What balance remains on `receivable:acquirer`, and how do you prove that it is right?

**C5. (3 pts)** Café Luna sells a monthly coffee subscription.

1. Customer-initiated or merchant-initiated: Ana clicks "buy" with her saved card; the café charges the monthly CHF 24; a wallet tops itself up when it falls below CHF 10?
2. What must the message of the monthly charge contain, and why does the issuer need it?
3. The nightly job runs on two servers at once, and a retry wakes up four days later with the same idempotency key. What protects Ana in each case?

---

## Section D — Proof and security (14 pts)

**D1. (3 pts)** Counterfeit fraud in an issuer's portfolio has fallen by 80% since all cards have chips. Total card fraud is unchanged. Explain this with the four things that a card payment should prove. Then use the numbers: of 60 cards misused this month, 48 had been used in a supermarket chain that 80% of all cards visit, and 12 in a hotel that 2% of all cards visit. Where do you look for the leak, and why?

**D2. (4 pts)** Two questions from an auditor:

1. "A chip payment of CHF 25 in a shop without a network connection has the value `9F27 = 40`. Who approved it, who carries the credit risk, and what would `80` have meant?"
2. "Prove that nobody in your company can read a PIN that is checked online, and tell me what a stolen terminal reveals about yesterday's PINs."

**D3. (4 pts)** An online shop earns CHF 45 on an item that costs it CHF 105. A lost dispute costs a fee of CHF 25. 3-D Secure would lose 5% of the honest customers.

1. From which probability of fraud is it worth asking for 3-D Secure? What do you decide for an order with 1% and for one with 3%?
2. Who normally bears the loss: (a) fraud after status `Y`; (b) fraud after an exemption that the acquirer asked for; (c) fraud after status `U`, authorised anyway; (d) "the parcel never came" after status `Y`?
3. The customer's browser returns to your page with `?status=success`. What do you do?

**D4. (3 pts)** Beat loses his bag with his plastic card and his watch, which can pay. His phone is in his hand. For each of these, say what must happen and why: the card number, the token in the watch, the token in the phone, a subscription that is stored as the PSP's own token, and a hotel bill that is cleared on Monday with the old number.

---

## Section E — Issuing and the launch decision (16 pts)

**E1. (3 pts)** Acme Pay runs a card programme with Bank A as sponsor and a processor. The customers' balances are Ana +320.00, Mia +180.00 and Beat −45.00. The pooled account at Bank A holds CHF 455.00. Acme's ledger and the processor agree on every customer. A colleague says: "320 + 180 − 45 = 455, all fine." Is it? Who has to do what? Then say who must pay the scheme if Acme Pay goes bankrupt tonight, and why.

**E2. (4 pts)** You build the issuer's authorisation service. Your own limit is 150 ms.

1. In which order do you run the checks, and which single step may be replaced by a substitute rule?
2. What does your service do if the fraud model is silent, and what if the balance isn't reachable?
3. The threshold of the score has three candidates. A month has 200 frauds. A missed fraud costs CHF 120, an honest customer refused costs CHF 4. Which threshold do you recommend?

| Refuse from score | Frauds stopped | Honest customers refused |
|---|---|---|
| 95 | 110 | 150 |
| 90 | 150 | 600 |
| 70 | 185 | 4,000 |

**E3. (4 pts)** Ana buys something for CHF 800 with her credit card. It is booked on 6 March. The statement of 31 March shows CHF 800.00, due on 25 April. She pays CHF 780.00 on 25 April. She buys nothing else. The contract says: if the statement isn't paid in full, interest is charged on all purchases from the booking date, at 12% a year, ACT/365. The booking day counts, and the day of payment doesn't.

1. Calculate the interest that is booked on 30 April, with 30 April included.
2. Write Bank A's entries for Ana's payment and for the interest.
3. Ana got one point per franc. A point is worth CHF 0.005, and 80% of all points are used in the end. What does the bank book for the points, and when? Interchange is 0.44%. What does the purchase bring the bank before and after the points, without the interest?

**E4. (5 pts)** A product manager wants to launch Acme Pay's new terminal and online product in two weeks. The plan says:

- "If the network is down, the terminal approves everything for up to 24 hours and sends it later."
- "After a timeout, the terminal sends a new request with a new number, up to three times."
- "If a foreign customer doesn't answer the currency question, we take the converted amount."
- "The raw messages go into the data warehouse every night, so that analysts can study refusals."
- "All new merchants get next-day payout. The new limits go to all 12,000 terminals on Sunday night."

What would stop you from launching? For each point, name the risk, who carries the loss, and the change that you demand.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | You can lead a card project. Start stage 4. |
| 80–89 | On target. Repeat the lessons behind your misses this week, then start stage 4. |
| 65–79 | Read the modules of your two weakest sections again, then repeat only these sections. |
| < 65 | Work through G9 completely before you try again. The other modules depend on it. |

**Hard rule:** C2 and C4 are the proof of this stage: a late original and a reconciliation difference at the whiteboard. If you lose more than two points on either of them, repeat it until you can draw it without notes, whatever your total is.

**Answers:** `exams/EXAM_finance_stage3_ANSWERS.md`. Open it only after you have finished.
