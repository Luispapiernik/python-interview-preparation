# Finance Stage 5 Exam — Institution Thinker

**Time: 3 hours. No notes. A calculator is allowed.**
**Total: 100 points.** Target ≥ 80.

**Covers:** G13 (payment companies), G16 (core banking and treasury), G18 (compliance, licences, capital), G20 (business models), G21 (digital assets) and G22.6 to G22.12 (operating a money platform).

**Rules for all questions**

- Prices, costs, probabilities and balances are invented unless a question says otherwise. Round each amount to the cent, and each percentage to one decimal.
- Write postings as a table with the columns Account, Debit and Credit. Say above each table whose books it shows, and mark each account as asset, liability, income or expense. A position account needs no class. Your own account names are fine if they are clear.
- If no entry is necessary, say so and give the reason. That is an answer, too.
- Customers are Ana and Beat, the merchant is Café Luna, the banks are Bank A and Bank B, and Acme Pay is an invented payment company.
- For questions about real companies and laws, the state is that of December 2026.

---

## Section A — Companies and their economics (21 pts)

**A1. (5 pts)** Beat buys a coffee machine for USD 250.00 in Café Luna's American online shop. The provider keeps a fee of 7.55. Interchange and network fees are 4.80.

1. Write the entries for three designs, before the payout: (a) the provider receives the settlement and owes the shop; (b) a partner bank holds the money in an account for the benefit of all merchants, and the provider keeps the list of owners; (c) Beat pays from his balance at the same provider, for the same fee.
2. The provider fails on Friday evening. Against whom does the shop have a claim in (a) and in (b), and what could still delay the money in (b)? May the shop ask Beat to pay again in (a), if the provider received the money as agent of the shop?
3. The shop has closed. Beat never got the machine, disputes the payment and wins. The provider holds a reserve of USD 60.00. Who pays the rest in (a)? And who pays it if the provider has failed as well?

**A2. (3 pts)**

1. Correct three sentences: "Stripe is an acquirer." "Wise is a bank, because people keep balances there." "Adyen's list price is above 0.60%, it earns 0.17% of the volume, so it is documented that it gives large discounts."
2. A private company reports 50% more volume and 20% more net revenue. What can you calculate, and which label does the reason get?
3. In which order do you read these sources, and why: register of the authority, website, terms of service, annual report?

**A3. (4 pts)** Acme Pay charges cafés 1.40% of each sale, without a fixed part. Its costs are interchange 0.30%, scheme 0.10% + 0.02, processing 0.03 per payment, and expected losses of 0.06%. An average café has 900 payments a month of CHF 12.00. Service and terminal cost CHF 14.00 a month. Winning a café costs CHF 510.

1. What does one payment of CHF 12.00 leave, in francs and in basis points? From which amount does a payment earn money?
2. Calculate the contribution per café and month, and the payback. Then calculate the lifetime value if 4% of the cafés leave each month.
3. Volume doubled in two months, and the loss rate of the month fell from 0.06% to 0.03%. The sales manager wants to relax the checks. What do you answer?

**A4. (4 pts)** Acme Pay gives Café Luna a merchant cash advance: CHF 15,000 today, against CHF 17,100 of future card sales. It keeps 12% of the daily card sales. The café sells CHF 950 a day by card. The price is earned in proportion to the repayments.

1. How many days does the repayment take, and what is the factor rate? What happens to the yearly rate if sales double?
2. Write the entries of the first day and of one day of repayment. Which money must move between Acme's bank accounts?
3. The sales team wants a fixed daily debit of CHF 114, "it is simpler". Why isn't this a detail?
4. After 40 normal days there are no card sales for a week. Why is this worse than sales that fall slowly by 35%?

**A5. (5 pts)** Ana sends CHF 500.00 to Kenya with Acme Pay. She pays a fee of CHF 2.50 and gets a rate of 148.50 shillings. The mid rate is 150. She pays by card, which costs Acme CHF 5.00, deducted by the acquirer. The partner in Kenya takes KES 120 from Acme's prefunded balance for the payout, about CHF 0.80. Acme refills the balance at 149.70.

1. Write the entries for the pay-in, the promise, the payout and the refill, in two currencies.
2. What does the transfer leave if she pays by card, and what if she pays by bank transfer for CHF 0.10? What do you conclude for the product?
3. Acme's wallet has 1 million users and a competitor has 9 million. By which factor does the reach of each user grow if the two are connected? Who will ask for it, and why does it often need a law?

---

## Section B — Inside the bank (21 pts)

**B1. (4 pts)** Beat opens a savings account at Bank A on 1 June with CHF 20,000. He withdraws 5,000 on 11 June. A receipt of 8,000 has the value date 16 June, but it is booked on 19 June. The rate is 1.50%, ACT/365. The balance at the end of a day earns interest for the coming night.

1. Calculate the interest for June.
2. How much does the bank accrue on the night of 19 June, and why isn't it the normal amount? Nobody may change the closed nights.
3. Write the entry of an ordinary night and the entry for the payment of interest on 30 June. Which value date does the payment get?
4. The run crashes after 60% of the accounts. What makes a second start safe?

**B2. (5 pts)** Beat borrows CHF 3,000.00 at 12% a year for three months. The instalments are 1,020.07, 1,020.07 and 1,020.06, due on 1 February, 1 March and 1 April. A month counts as one twelfth of a year. He pays the first one on time. On 1 March he pays only CHF 600.00. Payments cover the oldest instalment first, and in it interest before principal. The allowance is debt × probability × 60%, with a probability of 2% up to 30 days past due and 20% above.

1. Split the first two instalments into interest and principal. Write the entry for the 600.00.
2. How many days past due is the loan on 5 April, and what is the allowance? Write the entry, if the allowance before was calculated with 2% on the same debt.
3. On 10 April, a payment of 420.07 that arrived on 1 April is found in a suspense account. What are the days past due and the allowance for 5 April now? Why shouldn't the system store the days as a counter, and which second date does each payment need?

**B3. (4 pts)** Café Luna's order of CHF 8,000.00 goes from Bank A's payment hub to an instant rail at 15:20. After 20 seconds there is no answer. A colleague suggests: "Send it with the evening batch, then it is safe."

1. What does the hub know, what does the core show, and what do you answer?
2. At 15:31 the rail reports "settled". Write the entry. Which two accounts would the first entry have used if the payment had gone by batch from the beginning, and why is that entry made earlier?
3. A payment of CHF 950.00 has been settled for a customer whose account was closed last week. Write the entry, and say what follows.
4. The café's accounting program receives "file received" for a file with 40 invoices, and marks all of them as paid. What is wrong?

**B4. (5 pts)** Bank A replaces its core in waves. During the weeks of the move, both cores are alive.

1. Ana's account has a balance of CHF 4,200.00, unpaid accrued interest of CHF 3.15 and a card hold of CHF 150.00. Write the entries that move it from the old to the new core. What happens to the hold?
2. On Monday Ana, now in the new core, pays CHF 75.00 to Beat, who is still in the old one. Write both entries. Which two balances do you compare in the evening, and what must they be now?
3. 540,000 accounts are loaded at 60 per second. How long does this take? Until which moment is going back cheap?
4. At 04:00 all balances agree to the cent. Name three things that can still be wrong, and one good criterion for the decision.

**B5. (3 pts)** Acme Pay pays merchants at any hour from a prefunded account. It is Friday, 14:00, and the balance is CHF 110,000. Expected outflows: rest of Friday 40,000, Saturday 90,000, Sunday 70,000, Monday until 11:00 another 25,000. A refill that is ordered on Monday morning arrives at 11:00. The buffer is 60,000.

1. How much must Acme send today?
2. A colleague notices that Monday is a public holiday. Payouts of the whole Monday are 80,000, and those of Tuesday until 11:00 are 25,000. What is the new amount?
3. The customer account at Bank A has more than enough. Why isn't that the source? Write the entry for the amount of part 2.

---

## Section C — Customers' money, licence and capital (22 pts)

**C1. (5 pts)** It is Wednesday morning. Acme Pay checks the protection of customers' money, as of midnight:

| Item | CHF |
|---|---|
| Wallet balances | 2,310,000 |
| Merchants with a positive balance | 652,000 |
| One merchant with a negative balance | −12,000 |
| Payouts sent, not yet confirmed | 85,000 |
| Receipts with an unknown owner | 3,000 |
| Bank A, customer account, bank's statement | 1,900,000 |
| Bank B, customer account, bank's statement | 1,090,000 |

On Tuesday, a payment of CHF 46,920 from the acquirer arrived in Acme's *own* account. CHF 46,000 of it belong to merchants, 920 is Acme's fee.

1. Calculate requirement, resource and difference. Which part has a name, and which hasn't?
2. Write the entries of this morning. By when must the 46,000 be moved under the rule of PSD2, if all days are business days?
3. Which design would have avoided the error with the 46,000?
4. On Thursday the statement of Bank B is missing. On Friday the check is green. Say what each of the two days does and doesn't prove.

**C2. (5 pts)** Acme Pay is insolvent. The protected account holds CHF 4,400,000, the own account 500,000, and everything else is worth 300,000. Customers are owed 5,000,000, other creditors 1,500,000. The proceedings cost 100,000 in general and 50,000 for finding and paying the customers.

1. What share do customers and the other creditors get in three legal worlds: (a) everything is one estate; (b) only the protected account is reserved for customers, and it pays the cost of its own distribution; (c) as (b), but the pool is filled up first from the free assets, including that cost?
2. Which world is closest to the decision of the English Court of Appeal in the ipagoo case?
3. Suppose the protected account holds only CHF 400,000, and everything else is unchanged. What do customers get in world (c)? What does this say about the daily check?
4. Suppose Acme is healthy, and Bank A fails with the pool. Against whom does Ana have a claim? Name one protection.

**C3. (4 pts)** An app company shows customers a total of CHF 1,550,000. Its ledger says where the money lies:

| Place | Ledger | Evidence of the holder |
|---|---|---|
| Bank A | 900,000 | 840,000, statement fetched by the company from the bank |
| Bank B | 400,000 | 425,000, statement fetched by the company from the bank |
| Trustee abroad | 250,000 | 250,000, letter from the trustee |

1. What do you report, line by line? Why is "35,000 are missing" the wrong summary?
2. Which line resembles Wirecard, and which resemble Synapse? Name the broken question in each case.
3. Name two controls for each of the two questions. Why would a perfect trial balance have helped in neither?
4. A colleague writes about the trial in Munich: "The former chief executive is guilty of fraud." How do you correct the sentence?

**C4. (4 pts)** Bank S has this balance sheet, in CHF million:

| Assets | | Liabilities and equity | |
|---|---|---|---|
| Central bank | 60 | Stable household deposits | 380 |
| Government bonds | 40 | Other household deposits | 60 |
| Mortgages (weight 30%) | 300 | Deposit of a payment company | 50 |
| Loans to companies (weight 100%) | 150 | Own bonds, 5 years | 35 |
| Buildings (weight 100%) | 10 | Equity, all CET1 | 35 |

Operational risk adds 30 of risk-weighted assets. Outflows in 30 days: 5% of stable and 10% of other household deposits, 100% of the payment company's deposit. Inflows count with 10.

1. Calculate the CET1 ratio, the leverage ratio and the LCR.
2. The payment company withdraws its 50. What happens to the LCR? Why does Bank S pay nothing for such a deposit?
3. Companies fail, and the bank expects a loss of 10. Write the entry, and calculate the new CET1 ratio. Which money moves?
4. Explain in two sentences why a loss and a run need different rules.

**C5. (4 pts)** Acme Pay processes payments of EUR 480 million a year with the licence of a sponsor. The sponsor costs EUR 100,000 a year plus 0.15% of the volume. An own licence as a payment institution would cost EUR 900,000 a year plus 0.02% of the volume. In addition, investors want 10% a year on the own funds. The own funds are 4% of the first 5 million of the average monthly volume, 2.5% of the next 5 million, and 1% of the part between 10 and 100 million.

1. Calculate the own funds and the yearly cost of both ways. What do you recommend by cost alone?
2. Name two reasons to apply for a licence anyway.
3. In whose balance sheet does the debt to Café Luna stand today? What is wrong if Acme's own balance sheet shows it?
4. Name four questions that the contract with the sponsor must answer, and one field in the database that prepares the change.

---

## Section D — Rules as systems (18 pts)

**D1. (4 pts)** At 09:20 a new sanctions list produces a hit on Beat, who has CHF 1,300.00 in his Acme wallet. At 09:50 an analyst confirms it. At the same time the transaction monitoring raises an alert about Ana, who has CHF 2,000.00.

1. What happens at 09:20 and at 09:50 for Beat? Write the entries, if any. Whose money is it afterwards?
2. Which entries does the alert about Ana create? What may the support team see and say in each of the two cases?
3. Acme has 2 million customers, the list has 50,000 names, and 40 entries have changed. Compare a full run with a delta run. Why must the full base be compared again at all?
4. An analyst cleared a false hit in January. Which event must bring it back?

**D2. (4 pts)** Thursday, 22:14: a new phone is registered for Beat's account. 22:20: his credit line of CHF 2,000 is drawn into the wallet, which held CHF 900. 22:26: CHF 2,900 go to a new payee. The first two entries are booked: the loan, and the payment.

1. Write the third entry (a) if a thief did it, and (b) if Beat did it himself and never intended to repay. What do you book (c) if Beat was deceived and ordered the payment himself, and nobody is obliged to reimburse him?
2. Why does the account matter, if the money is gone in each case?
3. Beat's account is at a payment provider in the EU. He reports the theft on Friday at 17:00. When must he have his money back at the latest? May the provider wait, because it believes that he was careless?
4. During the next such payment, the fraud team and the AML team both demand a hold. What does the customer read, and how can you warn a possible victim without a leak?

**D3. (4 pts)** A risk engine was tested with 50 frauds and three limits. A good payment that is blocked by mistake costs CHF 5.00.

| Block from score | Frauds caught | Good payments blocked | Loss from missed frauds |
|---|---|---|---|
| 0.4 | 48 | 600 | 300 |
| 0.6 | 45 | 180 | 1,100 |
| 0.8 | 36 | 40 | 4,200 |

1. Which limit do you choose, and what would you do with the scores between 0.4 and 0.6?
2. Six people review 35 cases a day each. The policy sends 290 cases a day. What happens, and what is the clean solution?
3. The engine doesn't answer. What happens to a small payment to a known payee, and to the first payment to a new payee?
4. The next model will be trained on last month's payments. Name two reasons why these data mislead it, and one remedy for each.

**D4. (6 pts)** Three short tasks for the same compliance meeting.

1. *Evidence.* The rule says: "An unauthorised payment is refunded by the end of the next business day after the report." Write one row of a control matrix: objective, control, population, evidence, reaction to a failure. Where does the auditor's list of cases come from, and why not from the table of refunds?
2. *Exit.* The card processor may end the contract with 120 days' notice. A new contract takes 30 days, the integration 100, the certification 40, and moving the merchants 50, each after the other. Calculate the gap. Name two cures, and say which one also helps on the evening of a sudden outage. Why doesn't the service credit in the contract solve the problem?
3. *Erasure.* On 14 March 2027 Ana writes: "Close my account and delete everything about me." CHF 8.20 are left in her wallet. Assume that the bank confirms any payment you order for her on 18 March. Identification files are kept for 5 years after closure, vouchers for 10 years after the end of the year. What do you do with the balance, the marketing profile, the passport copy and the ledger entries, and until when? A colleague offers to keep "only a hash of the phone number, that is anonymous". Your answer?

---

## Section E — When it breaks (18 pts)

**E1. (6 pts)** Monday, 07:10. The balance at Bank A is lower than Acme Pay expects. During the night a payout file was sent a second time, with a new file number. The bank is still executing it. No server reports an error, the trial balance is perfect, and all payouts have the state "executed".

1. What are the first two actions? Why were all technical alarms silent, and where does the scope of the damage come from?
2. The scope is 120 duplicates, CHF 48,000.00 in total. Write the entries of the first day, and say why neither of them can wait.
3. After six weeks CHF 36,500.00 have been returned, and 8,300.00 have been set off against later sales, as the contract allows. The rest is given up. Write the entries. How much of the own money goes back? When is the incident closed?
4. Write the message to a merchant who has received CHF 310.00 twice. Three or four sentences.
5. The review proposes "more care", a balance check every five minutes, and a file number that is derived from day and content. Order the three by their effect, and explain.

**E2. (4 pts)** A wrong command deletes Acme Pay's ledger at 11:00. Two replicas are running. The latest state that can be restored is that of 09:20: CHF 900.00 at Bank A, 400.00 owed to Ana, 200.00 to Beat, 300.00 to Café Luna. In the gap, this happened:

- Ana topped up 150.00 by bank transfer.
- Ana sent Beat 80.00 inside the app.
- Beat paid the café 30.00 inside the app.
- Payout 55 brought the café 250.00.
- Bank A debited 9.00 without a reference.

1. Why didn't the replicas help?
2. Calculate the four balances after the bank's statement has been replayed, and the correct ones. Who has a wrong balance after the first step, and why does no total show it?
3. Which second source do you need, and why must all replayed events carry their original keys? Write the entry for the 9.00.
4. In which order do you open the system again, and what comes last?

**E3. (4 pts)** A customer from abroad pays Café Luna with 5,000 tokens. Each token promises one franc and is issued by an invented company. Acme Pay converts at once: its partner pays CHF 0.997 per token, and Acme charges the café 0.60%.

1. The payment has been visible in a block for 12 seconds. What does Acme book now, and when does this change?
2. Write Acme's entry after finality. What does the issuer book when the tokens go from the customer to Acme?
3. On Saturday the market price is 0.96, although the reserve is complete. Name the conditions for the price to return to 1.00, and the one that fails at the weekend.
4. The café owner asks: "Can't you keep the tokens for me?" What would Acme become, and which second control must stand between the approval screen and the signature? How does her claim differ from a tokenised deposit at her own bank?

**E4. (4 pts)** Acme Pay wants to go live with its new platform before the Christmas business. The plan contains four sentences:

- "The ledger has three copies: two in zone A and one in zone B. Two of three must confirm, so we survive the loss of any zone."
- "We expect 73 million payments a year, which is 2.3 per second. The load test with 10,000 equal merchants passed at 20 per second."
- "The new ledger separates pending from available money. For a month the sum of both was equal to the old balance for every merchant, so we switch off the old books on the same evening."
- "If reconciliation, statements or webhooks fail, no customer function stops. So these parts need no alarm."

What would stop you from launching? For each sentence, describe the failure, and the change or the test that you demand. For the second one, calculate the worst minute with these factors: the peak day has three times the average, the peak hour contains 15% of the day, the worst minute has 2.5 times the rate of that hour, and the reserve is two.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | You think like the person who answers for the institution. Continue with the country exams. |
| 80–89 | On target. Repeat the lessons behind your misses this week. |
| 65–79 | Read the modules of your two weakest sections again, then repeat only these sections. |
| < 65 | Go back to G16.7, G18.9, G22.7 and G22.11. The rest of this stage builds on these four. |

**Hard rule:** C1 and E1 are the core of this stage: is the customers' money there, and what do you do in the hour in which it isn't? If you lose more than two points on either of them, repeat it until it is fluent, whatever your total is.

**Answers:** `exams/EXAM_finance_stage5_ANSWERS.md`. Open it only after you have finished.
