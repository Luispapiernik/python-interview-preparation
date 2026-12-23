# Finance Stage 6 Exam — Switzerland

**Time: 3 hours. No notes. A calculator is allowed.**
**Total: 100 points.** Target ≥ 80.

**Covers:** the eight Swiss modules. S1 (institutions), S2 (rails), S3 (QR-bill), S4 (TWINT), S5 (card payments), S6 (banking products), S7 (regulation and licences) and S8 (building for Switzerland).

**Rules for all questions**

- The state of the rules is December 2026. Amounts, customers, prices and volumes are invented. If you need a rate that changes often, the question gives it. Round each amount to the centime.
- Write postings as a table with the columns Account, Debit and Credit. Say above each table whose books it shows, and mark each account as asset, liability, income or expense. A position account needs no class. Your own account names are fine if they are clear.
- If no entry is necessary, say so and give the reason. That is an answer, too.
- If something isn't public or not yet decided, say so. A guess that is presented as a fact gets no points.
- Customers are Ana, Beat and Clara, the merchant is Café Luna in Bern, the banks are Bank A, Bank B and Bank C, and Acme Pay is an invented payment company.

---

## Section A — Institutions, rails and liquidity (20 pts)

**A1. (4 pts)** Acme Pay's plan for Switzerland says: "Integrate SIC, SIC5, SEPA, SWIFT, eBill, QR-bill, TWINT and cards."

1. Give each of the eight names its class, for example rail, version of a platform, scheme, interface, product, area with rules, or message network.
2. Correct these three sentences: "We send our francs by SEPA, it is cheaper." "Our customers pay by QR-bill, so the money is there in seconds." "Bank A has CHF 500 million in SIC, so it has a claim on SIX."

**A2. (4 pts)** Bank A fails. Ana has a private account with CHF 85,000, a savings account with CHF 40,000, a pillar 3a account with CHF 30,000, and shares worth CHF 50,000 in custody. She also owes the bank a personal loan of CHF 20,000. Together with Beat she has a joint account with CHF 60,000. Acme Pay, which holds a fintech licence, keeps CHF 500,000 of its customers' money at Bank A.

1. Say for each position what is insured, what isn't, and what happens to the rest.
2. Who pays the insured amounts, in which order? Why must Bank A's ledger distinguish between "debited" and "left the bank"?

**A3. (5 pts)** The RTGS service of SIC starts with these balances, in CHF million: Bank A 50, Bank B 30, Bank C 40. Payments arrive in this order. All have the same priority. No other money arrives.

| Payment | From → to | Amount |
|---|---|---|
| p1 | A → C | 35 |
| p2 | A → B | 20 |
| p3 (salaries) | A → C | 5 |
| p4 | C → B | 60 |
| p5 | B → A | 108 |
| p6 | C → A | 70 |

1. Show after each payment which ones are settled, which ones wait, and the three balances.
2. Why does p3 wait although Bank A has enough money for it? What could Bank A's treasurer have done?
3. What happens to a payment that still waits at the end of the day?
4. Name two invariants that must hold after every step.

**A4. (4 pts)** It is Saturday morning. Until 12:00 Bank A can still move money to the account from which its instant payments are settled. The next chance is on Sunday at 18:00. It expects to lose CHF 70,000 net per hour from Saturday 12:00 to midnight, and to win CHF 20,000 net per hour on Sunday until 18:00. The buffer is CHF 300,000.

1. How much must lie on this account at 12:00? What happens to customers if it runs dry, compared with a shortage in the RTGS service on a Tuesday?
2. The account has CHF 200,000 now. Write the entry of the Swiss National Bank for the transfer. Has Bank A become richer or poorer?
3. All sight deposits of Bank A together are CHF 900 million. Its average minimum reserve is CHF 60 million, the threshold factor is 13.5, the rate is 0.00% up to the threshold and −0.25% above it. What does Bank A pay per year? And if the factor falls to 12?

**A5. (3 pts)** Café Luna collects CHF 80.00 from Ana by LSV+. The value date is 29 January 2027, and Ana gets the notice on 1 February. The customer has 30 days to object. The debit can come back to the biller up to 68 days after the value date.

1. Until when can Ana object? From which day is the money safe for the café? Why are there two clocks?
2. Ana objects. Write the entries of the café's bank and of the café.
3. For another customer the café's system shows "approved" for an eBill invoice. A colleague books the money as received. What do you say?

---

## Section B — One debt, several roads: both flows (23 pts)

**B1. (8 pts)** Café Luna delivered a buffet and sent a QR-bill for CHF 360.00, with a QR-IBAN at Bank B and a QR reference. The bill names "Atelier Keller" as the payer. On Friday, 8 January 2027, at 20:00 Beat Keller scans it in the app of Bank A, where he has the account, and chooses execution on Monday. The app shows a green tick.

1. Draw the **information flow** from the scan to the café's accounting. Name the message between the banks and the two reports to the café.
2. Draw the **money flow**, and write the entries of every ledger that changes. Include the café's own books. Give the day for each entry.
3. On Saturday the café calls: "Nothing has arrived." What has changed in which books by then? Who can still stop the payment on Saturday, and who on Monday after the settlement?
4. Which name is the debtor in the interbank message, and which one the ultimate debtor? Which piece of data lets the café close the invoice without a person, and why not the name?

**B2. (7 pts)** On Saturday, 9 January 2027, at 22:15 Ana (Bank A) sends CHF 2,400.00 as an instant payment to Beat (Bank B). Before it, Bank A has CHF 750,000 on its settlement account for instant payments, and Bank B has CHF 310,000.

1. Draw the **information flow** and say at which point the payment becomes final.
2. Show the **money flow**: the two balances at the Swiss National Bank before, during and after. Write the entries of Bank A, the SNB and Bank B.
3. Name three differences from the payment in B1 that aren't about speed.
4. Bank A's message to SIC was sent, and no answer comes. What do Bank A's books show, what does Ana see, and which two reactions are forbidden?

**B3. (4 pts)** On the same Saturday Ana (Bank A) sends Beat (Bank B) a second amount, CHF 75.00, with TWINT. Both use the apps of their banks. Beat sees the credit at once and spends it.

1. According to what a large Swiss bank has published, what happened between the banks on Saturday, and what happens later? Write the entries of Bank B at both moments.
2. Who is Bank B's debtor on Sunday? Its customers receive CHF 240,000 per day from other banks in this way and send CHF 210,000. The settlement of three days takes place on Monday. Calculate the gross claims and the net position.
3. Name two facts about this settlement that aren't public.

**B4. (4 pts)** Two payments leave Switzerland's franc system.

1. Beat pays USD 1,000 to a supplier in Chicago. Bank A sells him the dollars at CHF 0.92 and charges CHF 5. The market rate is CHF 0.90. The supplier receives USD 980. Calculate the real cost in francs and split it into its three parts. Write Bank A's entries.
2. A ticket shop in Zurich prints QR-bills in euros with a QR-IBAN and a QR reference. Can they still be paid in January 2028? Explain the reason, and say what must be on the bill.

---

## Section C — Collecting money: QR-bill, TWINT, cards (23 pts)

**C1. (4 pts)** Your company writes the reader and the writer for QR-bills.

1. Judge these five new bills in January 2027. The QR reference in the table has 27 digits and a correct check digit.

| Bill | Account | Reference | Currency | Amount in the code |
|---|---|---|---|---|
| a | CH44 3199 9123 0008 8901 2 | RF18 5390 0754 7034 | CHF | 75.00 |
| b | CH44 3199 9123 0008 8901 2 | QR reference | EUR | 75.00 |
| c | CH56 0483 5012 3456 7800 9 | none | CHF | (empty) |
| d | CH56 0483 5012 3456 7800 9 | RF18 5390 0754 7034 | EUR | 75.00 |
| e | CH44 3199 9123 0008 8901 2 | QR reference | CHF | 0.00 |

2. Calculate the check digit of the QR reference for invoice 4052, filled up with zeros on the left. The carry table for the last digits 0 to 9 is: 0, 9, 4, 6, 8, 2, 7, 1, 3, 5.
3. What does a correct check digit prove, and what doesn't it prove? Give the advantage of putting the rule "reference is mandatory" into the account number.

**C2. (7 pts)** Beat's company sells coffee machines. It reads two files from its bank on the evening of 12 January 2027. Value-added tax is 8.1% and included in the prices.

| `camt.053`, opening balance 8,400.00 | CHF |
|---|---|
| Entry K-1, credit to the QR-IBAN, points to notice N-9 | +2,150.00 |
| Entry K-2, credit, text "thanks", no reference | +180.00 |
| Entry K-3, bank fee | −15.00 |
| Closing balance | 10,715.00 |

| `camt.054`, notice N-9, details of entry K-1 | CHF |
|---|---|
| Reference of invoice 3101 | 1,274.00 |
| Reference of invoice 3107 | 640.00 |
| Reference of invoice 3090 | 236.00 |

Invoice 3101 is for 1,300.00, dated 4 January, with a discount of 2% within 10 days. Invoice 3107 is for 700.00 without discount. Invoice 3090 was for 236.00 and was paid on 6 January.

1. Which file posts and which one explains? A program posts every credit of both files. How much incoming money does it show, and how much is right?
2. Which checks does the program make before it posts anything?
3. Write the entries for the whole statement.
4. What do you do about invoice 3107, and what about the 236.00? The customer writes: "Please send it back to our new account."
5. Why isn't the QR reference a good primary key for incoming credits, and what is?

**C3. (3 pts)** A shop with a TWINT sticker has 300 payments of CHF 12.00 and 50 payments of CHF 90.00 in a month. The basic model costs 1.30%. The hybrid model costs CHF 0.09 below CHF 10.00, and 0.99% + CHF 0.09 from CHF 10.00. Each fee is rounded to the centime.

1. Calculate the monthly cost of both models. Which one do you recommend?
2. At which amount above CHF 10 are both equal? Why is the shop's average amount no basis for the decision?
3. A colleague says: "TWINT costs twice as much as a debit card." Under which condition is this true, and under which is it false?

**C4. (4 pts)**

1. Ana pays an online order of CHF 48.00 with TWINT. After 60 seconds the shop's page gives up. 40 seconds later Ana confirms on her phone. Describe what the shop must do at second 60, and how it treats each of the three possible answers. Which event is never a proof of payment?
2. Clara uses the prepaid TWINT app. She loads CHF 150.00 by direct debit, gets the credit at once and spends all of it. Four days later her bank returns the debit. Write TWINT AG's entries for the loading and for the return.
3. Ana uses the app of Bank A. Each of the two women pays CHF 40.00. Whose debt becomes smaller in each case, and who protects the money if this debtor fails?

**C5. (5 pts)** Ana pays CHF 90.00 at Café Luna's terminal with a Visa Debit card of Bank A. The café pays its acquirer 0.49% + CHF 0.10. The interchange is 0.20%, the scheme fee for the acquirer is CHF 0.05. The acquirer is a payment company and not a bank. It has its account at Bank B, the café has its account at Bank C.

1. At which moments does the café have a promise, a claim and money? Name the two settlements between them, and say which one runs through SIC.
2. Write the entries of Bank A and of the acquirer at the clearing. Show who has the CHF 90.00 in the end.
3. A customer buys a sofa for CHF 500.00 with a Swiss Debit Mastercard. The interchange is 0.12% with the plastic card, at most CHF 0.30 from CHF 300. With a phone assume 0.28% and no maximum. Calculate both. What must the clearing record contain, so that your program finds the right rule?
4. No Swiss act limits interchange. Where do these rates come from? Which other authority looks at the price that the acquirer charges?

---

## Section D — Products, licences and incidents (23 pts)

**D1. (4 pts)** Ana and Beat buy a flat for CHF 1,200,000. Bank A values it at CHF 1,150,000. They bring CHF 200,000 of savings and CHF 80,000 from the pension fund. Their gross income is CHF 210,000. Bank A lends up to 80% of the lending value and accepts costs of up to 33% of the income, calculated with 5% interest, 1% maintenance and the yearly repayment.

1. Check the minimum own funds, the loan-to-value ratio, the repayment per year and the affordability. Does the bank say yes?
2. Where does the minimum standard on own funds and repayment come from? Why does it bind a bank that isn't a member of the association?
3. Write Bank A's entry on the day of the purchase. The own funds are already on the couple's account, and the seller's bank is Bank B. Which event triggers the payment?
4. The couple could repay CHF 60,000 of a loan at 1.5%. The marginal tax rate is 20%. What does this bring per year today, and what from 2029?

**D2. (8 pts)** **The licence decision.** Acme Pay is a small company in Zurich. It wants to offer shops one product with six functions:

1. It collects their card and TWINT sales and pays them out after two days.
2. Shops may leave money with Acme and pay their suppliers from it. The plan: 1,500 shops with CHF 6,000 each on average at the start, and 10% more in total every month.
3. Shops get 0.5% interest a year on this money.
4. Shops can get an advance of up to CHF 20,000 on future sales, from Acme's own capital.
5. Customers get a card with a balance of up to CHF 500, valid in 200 independent cafés.
6. The shop sees all its bank accounts on one screen.

Write the page for the board:

- For each function: the legal route (technology only, partner bank, self-regulation with an exception, fintech licence, banking licence), with the reason and the condition under which the route stops working.
- For function 2 with a fintech licence: the minimum capital at the start, and the month in which the limit is passed. An application for a banking licence takes 30 months in this plan. When would it have to begin?
- Your decision for the start. What do shops have to know about the protection of their money, and who can stop Acme tomorrow?
- Answers to two objections of the founder: "We're a member of a self-regulatory organisation, so we may hold balances." And: "The government has abolished the limit of the fintech licence."

**D3. (4 pts)** Acme Pay now has a fintech licence. One customer, a trading company, received CHF 52,000 from unknown persons. Acme can't remove the suspicion and reports to MROS on Monday, 1 March 2027. Good Friday is 26 March, Easter Monday is 29 March 2027.

1. During the analysis the customer orders three things: CHF 450 to the electricity company, CHF 30,000 in cash, and CHF 30,000 to its own account at another Swiss bank. What do you do with each order?
2. On Monday, 22 March, MROS tells Acme that it has passed the case to the prosecutors. What changes, until which day, and what happens if nobody contacts Acme?
3. What does the ledger show during the freeze? Write the entry if a court later confiscates the CHF 52,000.
4. The customer asks why an order is late. What may Acme say? And what does it do if the transparency register names another owner than Acme's own check?

**D4. (4 pts)** Acme Pay runs the payout system of Bank A as a supplier. On Thursday, 25 March 2027, at 14:30 attackers cause false payouts of CHF 36,000 from three customers' accounts. Acme's engineer sees the attack at 15:00 and tells Bank A only on Tuesday, 30 March, at 09:00. The bank's severity is "high", not "severe". The day after the attack is Good Friday, and Easter Monday is a holiday, too.

1. By when must the first notices to the National Cyber Security Centre and to FINMA be sent, and by when the full report to FINMA? How much time does Bank A have left when it learns of the attack? What would change with "severe"?
2. Write Bank A's entries: the false payouts, the repair for the customers, and the claim against Acme. The contract limits Acme's liability to CHF 15,000 per event.
3. Acme has no FINMA licence. How do FINMA's rules reach it? Write two clauses that would have helped on this day.

**D5. (3 pts)** Bank B's auditor asks where Acme Pay's client data are. The answer: "In Zurich." Acme's support team in Bogotá reads tickets with names on this server.

1. Which two Swiss laws or rules on secrecy and data are touched, and whom does each one protect? Is Bogotá a problem if the server stands in Zurich?
2. Which other places must Acme show on its data map? Name four.
3. How do you change the design so that the team in Bogotá can still work at night?

---

## Section E — Build it and launch it (11 pts)

**E1. (5 pts)** Acme Pay collects shops' sales under the exception for settlement accounts and pays them out through Bank B. Its rules: cut-off for normal payouts 15:00; a warning when the oldest franc of a shop is 30 days old; a forced payout from day 45, instantly if possible. It is Wednesday, 5 May 2027, 15:30. Thursday, 6 May, is Ascension Day, and SIC's normal service is closed. All banks can receive instant payments.

1. Decide what happens with each payout, and when the money leaves:

| Shop | Amount | Oldest franc | Remark |
|---|---|---|---|
| 1 | 1,250.00 | 3 May | Normal |
| 2 | 4,800.00 | 4 May | Wants it now, pays the price |
| 3 | 26,000.00 | 4 May | Wants it now, pays the price |
| 4 | 380.00 | 20 March | Never asked for a payout |
| 5 | 99.00 | 2 March | Never entered an IBAN |

2. Why does Acme measure the age of money at all, and what is wrong with the design that led to shop 5?
3. Today Café Luna made three sales. Card: 200.00, the acquirer takes 1.60, Acme takes 3.00. TWINT: 80.00, the partner takes 1.04, Acme takes 1.20. A paid QR-bill: 500.00, received in full at Bank B, Acme takes 1.00. The café hasn't been paid yet. Prove in the evening that its money is covered, and explain the difference.
4. A credit of CHF 240.00 arrives with a correct check digit, but no open bill has this reference. Write the entry.

**E2. (2 pts)**

1. A bill in the café is CHF 27.38. The guest pays 10.00 by card and the rest in cash. How much cash is due? Write the café's entry. Tax and card fee are left out.
2. Acme writes to a shop in Lucerne: "You get your money on the next working day." Monday, 1 November 2027, is a holiday in Lucerne and not in Zurich. Does money move on this day? Correct the sentence.

**E3. (4 pts)** Acme Pay wants to launch in Switzerland on 1 February 2027. The plan contains four sentences:

- "If the instant payment service hasn't answered after 20 seconds, the system sends the amount as a normal transfer."
- "All invoices, in francs and in euros, carry our QR-IBAN and a QR reference. The template is fixed for two years."
- "Switzerland has no PSD2, so we switch off 3-D Secure in the web shop. More customers will finish their orders."
- "A payout is shown to the shop as *paid* when the bank has accepted our `pain.001`."

What would stop you from launching? For each sentence, describe the failure, and the change or the test that you demand.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | You can discuss a Swiss payment product with a bank, an auditor and an engineer. |
| 80–89 | On target. Repeat the lessons behind your misses this week. |
| 65–79 | Read the modules of your two weakest sections again, then repeat only these sections. |
| < 65 | Go back to S2.2, S2.3, S2.10, S3.5, S7.2 and S7.12. The other lessons build on these six. |

**Hard rule:** B1, B2 and D2 are the core of this exam: two payments in both flows, and the licence decision. If you lose more than two points on any of them, repeat it until it is fluent, whatever your total is.

**Answers:** `exams/EXAM_finance_switzerland_ANSWERS.md`. Open it only after you have finished.
