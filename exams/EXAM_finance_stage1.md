# Finance Stage 1 Exam — Literate

**Time: 2 hours 30 minutes. No notes. A calculator is allowed.**
**Total: 100 points.** Target ≥ 80.
**Covers:** G1 (money), G2 (accounting), G3 (banks and markets), G4 (rules and risk) and G14.1 (from bookkeeping to a schema).

How to work:

- Write every posting as a table with the columns Account, Debit and Credit, and write above it whose books it is in. A posting without an owner loses half of its points.
- When a question asks for two pictures, draw the messages and the changes of debts separately.
- All companies, rates and amounts are invented. Fees and taxes that a question doesn't mention are zero.
- Plan about 30 minutes for A, 50 for B, 35 for C, 20 for D and 15 for E.

---

## Section A — Money and who owes it (20 pts)

**A1. (3 pts)** Ana's banking app shows CHF 100. A friend asks: "Where are these 100 francs?" Answer precisely. Then name the three functions of money, with one situation that breaks each.

**A2. (4 pts)** Ana has CHF 100 in each of four forms: a banknote, a deposit at Bank A, a wallet balance at Acme Pay (an e-money issuer that keeps all its customers' money at Bank A), and 100 tokens of a franc stablecoin whose issuer is another company. For each form, say who owes her. Then say what happens to her in each case if **Bank A** fails tonight.

**A3. (7 pts)** Bank A grants Ana a loan of CHF 5,000. The next day she pays the whole amount to Beat, who has his account at Bank B. The two banks settle in central-bank money.

1. Post the loan in the books of Bank A.
2. Draw the payment to Beat twice: who tells whom what, and which debts change.
3. Post the payment in the books of Bank A, the central bank and Bank B.
4. By how much have total deposits and total reserves changed after the loan, and after the payment?
5. A colleague says: "Bank A had to collect 5,000 from savers first." What is wrong in this sentence, and what is right?

**A4. (3 pts)** Say what each event does to a bank's reserves, liquidity and capital:

- (a) The bank borrows 80 million from the central bank against mortgages.
- (b) A loan of 30 million is lost.
- (c) Customers move 25 million to other banks.
- (d) Shareholders pay in 40 million from their accounts at this same bank.

**A5. (3 pts)** The central bank raises its policy rate from 2% to 3%. Describe the way from this decision to the price of lunch at Café Luna, with a rough time for each stage. Then: people expect inflation of 4.5%. Is a policy rate of 3% tight?

---

## Section B — Postings and statements (31 pts)

**B1. (3 pts)** Explain debit and credit to a colleague without giving them a table of rules to memorise. Then resolve this ticket: "The bank writes that my account was *credited* with 4,000. Our bookkeeping shows a *debit* of 4,000. One of them must be wrong."

**B2. (12 pts)** Acme Pay is a wallet company. It has two accounts at Bank A: its *own account* and a *safeguarding account* for customer money. The month starts with 5,000 in the own account, paid in by the owners as share capital. All other accounts are zero. Post these events in the books of Acme Pay, in CHF. Two of the ten events need two entries each.

1. Ana loads 1,000 into her wallet by bank transfer. The money arrives in the safeguarding account.
2. Ana pays 200 at Café Luna from her wallet. Acme Pay keeps a fee of 3 from the café's money.
3. A transfer of 150 arrives in the safeguarding account with no usable reference.
4. The sender of the 150 calls. It is Beat, and the money was meant for his wallet.
5. Café Luna withdraws 120 to its bank account.
6. Acme Pay pays the office rent of 900.
7. The month's server costs are about 250. The invoice will come next month.
8. On the first day of the month, a merchant paid 120 for twelve months of reporting software. The money arrived in the own account. Post the receipt, and then what is due at the end of the month.
9. A thief gets into Beat's wallet and sends 40 to a bank account abroad. Acme Pay restores Beat's balance on the same day at its own cost.
10. On the last evening, Ana loads 100 by card. Acme Pay shows the money in her wallet at once. The card acquirer will pay in two days.

**B3. (6 pts)** Continue from B2, at the end of the month.

1. Write the trial balance.
2. Calculate the profit or loss of the month.
3. Compare the money held for customers with the money owed to customers. Explain the difference franc by franc, and post the transfer that repairs it.

**B4. (3 pts)** After you have finished B3, the bank statement shows that the rent in event 6 was 850 and not 900. Somebody typed the wrong amount. A developer wants to change 900 to 850 in the database. What do you do instead? Write the entries. Then name three kinds of mistake that a correct trial balance doesn't show, and what finds each one.

**B5. (4 pts)** A company reports a profit of 12,000 for the year. Depreciation was 1,500. Claims on customers rose by 4,000 and debts to suppliers rose by 2,500. The company bought a machine for 8,000 and repaid 3,000 of a loan. Cash at the start was 20,000.

1. Calculate the operating cash flow, the change in cash and the cash at the end.
2. Name the three links between the income statement, the balance sheet and the cash flow statement.

**B6. (3 pts)**

1. Three friends split a bill of CHF 200.00 equally in Acme Pay. Give the three amounts and the posting in Acme Pay's books.
2. A merchant had 400 sales of CHF 3.50 with a fee of 1.5%. Your system says that the fees are CHF 20.00. The merchant's system says 21.00. Who is right?
3. An API sends `amount: 5000`. How much is that in CHF, in JPY and in KWD, if the API uses minor units under ISO 4217?

---

## Section C — Banks, interest, credit and markets (25 pts)

**C1. (4 pts)**

1. Calculate the interest on CHF 250,000 at 3.6% for a period of 73 calendar days, once with ACT/360 and once with ACT/365.
2. Beat wants CHF 10,000 for one year and will repay everything at the end. Offer A: 12% nominal, compounded monthly. Offer B: 11%, added once at the end, with a fee of CHF 200 kept back from the loan at the start. Which one is cheaper? Show the effective rates.
3. A developer calculates the monthly rate of a loan at "24% effective per year" as 24% ÷ 12. Who loses, and why?

**C2. (4 pts)** Read this bank. Figures of one year, in CHF million: interest received 90, interest paid 40, fees 20, trading 5, operating expenses 45, losses on loans 6, tax 4. At the end of the year: assets 4,000, loans 3,000, equity 250. Use the year-end figures for all ratios.

1. Calculate net interest income, operating income and net profit.
2. Calculate the cost-income ratio, the cost of risk in basis points, the return on equity and the leverage.
3. Which loss on the assets would consume the equity?
4. The bank grew its loans by 40% this year, and its cost of risk went down. Why doesn't that calm you?

**C3. (5 pts)** Bank A lends Café Luna CHF 20,000 at 6% nominal per year. The café repays in twelve equal monthly instalments of CHF 1,721.33 from its account at Bank A.

1. Post the interest that is earned in the first month, before the café pays anything, and then the first instalment.
2. For such loans, the bank estimates a probability of default of 3% in the next twelve months and a loss given default of 50%. Calculate the expected loss, and post the provision on the first day.
3. Why does the bank book a loss before anybody has stopped paying? Which money moves when it does?

**C4. (4 pts)** A bank has CHF 20 million at the central bank, good loans of 180 million, deposits of 180 million and equity of 20 million. In a hurried sale, the loans would bring only 80% of their value.

1. Is the bank solvent today? Is it liquid?
2. All depositors want their money this week. Calculate what is missing.
3. Why is it rational for a depositor to run, even if this depositor believes that the bank is healthy?
4. What do deposit insurance and a lender of last resort each do against this? Name one condition for the second.

**C5. (5 pts)** Beat sells EUR 5,000 in the Acme Pay app at the customer rate of 0.9405 francs per euro. The mid rate is 0.9500. Bank A buys euros from Acme Pay at 0.9498.

1. What does Beat receive, and what does the conversion cost him compared with the mid rate?
2. Post the conversion in the books of Acme Pay.
3. Acme Pay sells the euros to Bank A at once. Post this too, and book the result.
4. What would the result have been if Acme Pay had waited and Bank A's rate had fallen to 0.9390? What is the name of this risk?

**C6. (3 pts)** Ana buys ten shares, and one second later her app shows "Order executed". What does she have at this moment, and what doesn't she have? What do the exchange, the central counterparty and the central securities depository each do for her trade? What does "delivery versus payment" prevent?

---

## Section D — Rules, authorities, risks and customers (14 pts)

**D1. (4 pts)** Five sentences from one week at Acme Pay all contain "must". For each, name the source of the duty and who can punish you if you ignore it.

- (a) "We must identify a new merchant before we pay out."
- (b) "We must not write the three-digit card code to a log."
- (c) "We must pay Café Luna on the next working day, because we promised it."
- (d) "Refunds must carry the new data field from next quarter, says the card scheme."
- (e) "Retries must use jitter."

Then explain how (b) reaches a café that has never spoken to the body that wrote the standard.

**D2. (3 pts)** On one day, Acme Pay's app is down for six hours, Ana's wallet shows a pattern that looks like money laundering, and the safeguarding account holds 90,000 less than customers are owed. Which kind of authority cares about each event? What must the support tool **not** show about the second one? And why can the FATF shape your backlog although it has no power over your company?

**D3. (4 pts)** Acme Pay pays a travel agency on the day after each sale. The agency sells CHF 6,000 every day, and its customers travel 45 days after they pay.

1. How large is Acme Pay's exposure? Which risk is it?
2. Acme Pay holds back a reserve of 10% of the exposure. If the agency fails, 80% of the undelivered sales come back as chargebacks, and the reserve pays the first part. The chance of failure is 2% a year, and Acme Pay's margin is 0.3% of sales. Calculate the loss in case of failure, the expected loss per year and the margin per year.
3. The margin is higher than the expected loss. Why does the risk team still hesitate?
4. On a long weekend, Acme Pay can't pay its merchants, although the card scheme will send enough money on Tuesday. Which risk is this, and which question separates it from the first one?

**D4. (3 pts)** Café Luna AG belongs to Ana (65%) and to a holding company (35%). The holding belongs to Beat (60%) and to Carla (40%). The threshold for a beneficial owner is 25%.

1. Who is a beneficial owner? Show the two methods.
2. While the check is still open, a settlement of CHF 800 for the café arrives at Acme Pay. Post it, and post what happens on approval.

---

## Section E — From the books to a system (10 pts)

**E1. (4 pts)** A ledger has three tables: accounts, transactions and entries. Its rules live in the database, as in G14.1. For each mistake, say which rule stops it, or write "nothing in the ledger" and name what finds it.

- (a) The message "sale s-55" arrives twice.
- (b) The line for the fee is forgotten.
- (c) A writer books EUR on an account in CHF.
- (d) Somebody adds the lines +5 and −5 to yesterday's sale.
- (e) A repair script runs `UPDATE entries`.
- (f) A sale is credited to Café Sol instead of Café Luna.
- (g) A sale happened, and nobody posted it.
- (h) Both lines of a posting say 200.00 instead of 20.00.

**E2. (6 pts)** A start-up shows you its launch plan. It has no licence and no licensed partner:

> "Customers keep a balance in our app and pay shops with it. We hold everything in one bank account, together with our own money, so that we need only one reconciliation per month. A shop can withdraw as soon as it has signed up, and we check its documents later. Balances are a column in the table `wallet`, updated with every payment. The website says: *Your money is as safe as in a bank.*"

Name six things that would stop you from launching. For each, give the reason in one sentence and the smallest change that would let you continue.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | You are literate in finance. Go to stage 2 (G5 to G7). |
| 80–89 | On target. Repeat the questions that you missed, aloud, tomorrow. |
| 65–79 | Read the lessons named under the missed answers again, then repeat sections B and C. |
| < 65 | Go back to G2 and post every example yourself before you repeat the exam. |

**Hard rules:**

- Less than 9 of 12 points in **B2** means that stage 1 isn't finished, whatever the total says. Everything later stands on these postings.
- A posting whose debits and credits differ gives 0 points, even if the idea is right. Check the sums before you hand in.

**Answers:** `exams/EXAM_finance_stage1_ANSWERS.md` has the complete answer, the marking and the lessons to read again for every question. Open it only after you have finished.
