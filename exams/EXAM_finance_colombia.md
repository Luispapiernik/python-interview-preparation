# Finance Colombia Checkpoint Exam — Payments and Banking in Colombia

**Time: 3 hours. No notes. A calculator is allowed.**
**Total: 100 points.** Target ≥ 80.

**Covers:** C1 (institutions), C2 (payment systems), C3 (Bre-B), C4 (cards and acquiring), C5 (wallets and QR), C6 (banking products), C7 (rules and licences) and C8 (engineering in Colombia).

**Rules for all questions**

- The state is that of 22 December 2026. The date matters where a question names one: Friday 25 December 2026, Friday 1 January 2027 and Monday 11 January 2027 are holidays.
- Prices, balances and rates of invented companies are invented. Values that a rule fixes are given in the question. Amounts are in Colombian pesos (COP) and rounded to the peso. "Million" is 1,000,000.
- Write postings as a table with the columns Account, Debit and Credit. Say above each table whose books it shows, and mark each account as asset, liability, income or expense. A position account needs no class.
- If no entry is necessary, say so and give the reason. That is an answer, too.
- Customers are Ana and Beat, the merchant is Café Luna, the banks are Bank A and Bank B, and Acme Pay is an invented payment company. For the real company Bold, use only what its public documents say.
- Licence questions test your reasoning. In real life a lawyer in Colombia must confirm the answer.

---

## Section A — The map and the rules (16 pts)

**A1. (4 pts)**

1. Name the four jobs in the Colombian system, with one body for each.
2. Bank A is liquidated. Ana has COP 45 million in a savings account and COP 23 million in a term deposit (*CDT*) there. Who pays what, and what happens to the rest?
3. On the same day Beat sends COP 900,000 to a thief from his healthy bank. Does the deposit insurance help him?
4. A new acquirer writes on its website: "Registered with and supervised by the *Superfinanciera*." It is in the register RANV. Correct the sentence.

**A2. (4 pts)** Classify six names as access channel, large-value system, interface, instant system, set of common rules, or operator and processor: CUD, SEBRA, PSE, Transfiya, Bre-B, Redeban. Then correct two sentences: "Bre-B will replace Transfiya", and "The PSE payment was approved at 19:00, so the shop has the money". Follow a PSE payment down to the last entry: in whose books is it, and between which accounts?

**A3. (4 pts)** Bank B owes COP 4,000,000 million in current and savings accounts and COP 1,200,000 million in term deposits of twelve months, both as averages. The reserve requirement (*encaje*) is 7% for demand deposits and 2.5% for term deposits under 18 months.

1. Calculate the requirement. Its branches and machines hold 60,000 million of cash. Which average does it need at the central bank?
2. Correct the sentence: "7% of my deposit is sent to the central bank." Why does a low balance on a Friday evening weigh more than one on a Tuesday?
3. One morning Bank B needs 80,000 million for an hour and has government bonds. Which help does the central bank offer? Write the entry in the central bank's books. Which help is the last step for a solvent bank that the market has abandoned, and what doesn't it do?

**A4. (4 pts)** Acme Pay is an aggregator without a financial licence. Four texts lie on the table: an article of Decree 2555, a chapter of the *Circular Básica Jurídica*, circular DSP-465, and a *concepto* of the financial supervisor.

1. Who wrote each text, and whom does it bind?
2. Bank B, Acme's acquirer, sends the chapter and writes "you must". Where does Acme's duty come from?
3. A new decree adds a duty to Decree 2555, and you find no starting date in the article. Where do you look? Which fields does your register of requirements have?
4. Why is `MAX_AMOUNT = 12_110_000` for Bre-B orders a bug?

---

## Section B — Rails, and one Bre-B payment (28 pts)

**B1. (5 pts)** One cycle of ACH Colombia, in millions of pesos:

| From ↓ to → | Bank A | Bank B | Bank C |
|---|---|---|---|
| **Bank A** | – | 700 | 400 |
| **Bank B** | 300 | – | 200 |
| **Bank C** | 100 | 250 | – |

1. Calculate the net position of each bank. How much central-bank money moves, and how much was sent? What share of the liquidity is saved?
2. Write the two entries in the central bank's books, and name the control on ACH Colombia's own account.
3. Bank A reports that it can't pay. The files that it *sent* are removed, and the cycle is calculated again. What are the new positions? Who has a problem without having done anything wrong?
4. How does CENIT treat a bank that is short?
5. A payout to Café Luna has had no return for one day. Which state do you show, and why?

**B2. (8 pts)** *The central task.* Ana has COP 300,000 at Bank A. Bank A has COP 2,000,000 available for instant payments at the central bank. Ana pays COP 120,000 to Beat's key. Beat's account is at Bank B. Bank A works with payment system 1, Bank B with payment system 2.

1. What happens before the order starts? Who finds Beat's account, and what does Ana see?
2. Draw the **information flow** from Ana's confirmation to the last message, with one column per party. Mark the two reservations, the acceptance and the settlement.
3. Draw the **money flow** separately. In whose books does which balance change, and at which step?
4. Write all entries of the central bank, Bank A and Bank B. Give Ana's booked and available balance after the first step, and Bank A's at the central bank after the second reservation.
5. Why are two reservations necessary? What does the mere arrival of the order tell Bank B?
6. What is the difference between acceptance and settlement?

**B3. (4 pts)** Four variations of the payment in B2. For each one: is there an entry, what does the customer read, and what does the institution do?

1. Bank A has only COP 50,000 available at the central bank.
2. After 45 seconds, Bank A has no answer.
3. The order is settled, and Bank B's core system is down for 20 minutes. (Write the entries.)
4. Everything worked, but Ana typed 210,000 instead of 120,000.

**B4. (4 pts)** Acme Coop, a cooperative without an account at the central bank, takes part in Bre-B through its sponsor, Bank D. Expected net flows of a long weekend, in millions of pesos: −80, +30, −140, −60, +120, −90, +150.

1. How much liquidity does the weekend need, and what is the sum of the flows? Why is the sum the wrong number?
2. The amount assigned to the settlement mechanism (PAL) is 90, with two refills (PNR 2). Is it enough, and under which condition? What happens with a PAL of 70 and no refill?
3. A member of the cooperative pays COP 45,000 to a customer of Bank B. Write the entries of Acme Coop and of Bank D.
4. When must the decision for the weekend be made, and why not on Saturday?

**B5. (4 pts)** On Thursday 24 December 2026 at 19:00 Ana pays COP 200,000 to Café Luna. The last cycles of the day are over.

1. Compare four routes: same bank, ACH, PSE, Bre-B. Who has the money on Saturday 26 December in each case, and when does the café have it at the earliest?
2. The café has a direct connection to PSE and its own account for Bre-B. Write the café's entries for the sale by PSE and by Bre-B on Thursday evening. Prices are left out.
3. The café must pay COP 60 million to a supplier on Monday before 15:00. Which route is impossible, and which one is safe?

**B6. (3 pts)** Café Luna has a Bre-B merchant code on its counter. It changes its acquirer at 14:00.

1. In which order do the two acquirers act, and why? What does a customer experience in the gap?
2. Who owes the café the sales of the morning?
3. If the café works with an aggregator, who is the payee of a Bre-B payment, and which entry does the aggregator make for a sale of COP 50,000 before its fee?

---

## Section C — Cards, shops and their money (24 pts)

**C1. (5 pts)** Café Luna in Bogotá sells coffee machines. Ana pays COP 595,000 with a domestic credit card, of which 95,000 is VAT. Bank B is the acquirer and pays the café directly. The commission is 2.00% of the sale plus 19% VAT on the commission. The interchange is 1.60%. The withholdings are 1.5% income tax, 15% of the VAT in the sale, and 4.14 per thousand ICA.

1. Calculate every line and the payout.
2. Write Bank B's entries for the cleared sale, the commission and the withholdings.
3. Write the café's entry when the payout arrives. Which lines are a cost for the café, and what are the others?
4. Is there a legal cap on interchange in Colombia? Who sets it?
5. On a coffee for COP 9,000, a competitor charges 2.99% + COP 900. What is that in per cent?

**C2. (5 pts)** Now Café Luna sells through the aggregator Acme Pay, behind the acquirer Bank B. A domestic sale of COP 2,000,000: interchange 1.5%, Bank B charges Acme 2.0%, Acme charges the café 3.1% and holds back a reserve of 4%. Taxes are left out.

1. Write the entry of Bank B and the entry of Acme when the sale is cleared. Why doesn't Café Luna appear in Bank B's ledger?
2. The funding has arrived and the café has been paid. How much of this sale remains in Acme's separate account, and to whom does it belong?
3. The sale was made on Friday 8 January 2027. On which day does "payout on the next business day" arrive?
4. On Monday 11 January the sales team wants to pay the shops from the pool, "there is enough money of other shops in it". What do you answer, and what is the legal and safe way?
5. Name two reasons for a separate account that is used for nothing else.

**C3. (4 pts)**

1. A bank says: "We work with Redeban." Name three questions that you ask. What did Decree 1692 of 2020 forbid to system operators, and what may they still sell?
2. A domestic Mastercard sale goes through a terminal of Credibanco. Who clears it, normally?
3. Bold's public acquiring policy names Bold CF as acquirer and Bold.Co S.A.S. as aggregator. Whom does a shop call if its sales weren't paid out? Why isn't Bold CF in the register RANV? Give the right label (documented, inferred, not public) to the sentence "Bold books both companies in one ledger".
4. Your backup processor belongs to the same owners as your main one. Against what does it protect you, and against what not?

**C4. (4 pts)** Ana bought a grinder for COP 620,000 in Café Luna's web shop. It never arrived. The café's balance at Acme Pay is COP 250,000.

1. Explain the two rights that Ana may have: where each comes from, how long she has, and who examines whether she is right.
2. She paid by card and chose the chargeback. Write Acme's entry and the café's new balance. Who carries the risk?
3. Suppose she paid by PSE and used the legal *reversión del pago*. Write Acme's entry. How much does she get, and from whom does she claim the rest?
4. Both claims arrive for the same card sale. Which rule and which technical protection prevent a double return?

**C5. (3 pts)** Beat pays COP 600,000 at Café Luna with a Swiss card. The brand settles with Bank B in dollars: USD 150.00 minus USD 1.50 interchange. The books use 4,000 pesos per dollar. The commission is 2.5%.

1. Write Bank B's entries for the cleared sale, one half per currency.
2. The dollars are sold at 3,940. What does Bank B keep in total?
3. Does the café carry a currency risk?

**C6. (3 pts)** A web shop offers card, PSE, Bre-B and cash vouchers.

1. For each method: when do you know the result, and when do you have the money?
2. An order costs COP 14,000,000. The largest Bre-B order is 1,000 UVB at COP 12,110. Which button disappears?
3. A voucher is still open, and the customer wants to pay by card. What do you do? The voucher is paid at the counter all the same, COP 180,000. Write the provider's entry.

---

## Section D — Deposits, wallets, credit, abroad (16 pts)

**D1. (4 pts)** Ana's wallet is a *depósito de bajo monto*. The limit for the balance and for the debits of a calendar month is 210.5 UVT. The UVT of 2026 is COP 52,374.

1. Calculate the limit. Her balance is COP 9,600,000. What happens to a sale of COP 1,900,000 that arrives by Bre-B, and to one that arrives in a batch file? Give the entries, if any.
2. What happens to a state subsidy of COP 1,900,000?
3. Beat has used up his tax exemption. He sends COP 3,000,000 from his savings account at Bank A to Bank B. Write Bank A's entry with the tax on movements (GMF, 4 per thousand). Is the tax income of the bank?

**D2. (4 pts)** Ana pays Café Luna COP 90,000 on Tuesday at 19:30 with a QR code.

1. Who owes the café the money at 19:31 if the code belongs (a) to a closed wallet of Bank A, where both have their accounts, (b) to Bre-B, with the café at Bank B, (c) to a card rail?
2. Bank A is closed by the supervisor at 19:32. What happens to the café's money in (a) and in (b)?
3. A Nequi user sent COP 50,000 to a customer of Bancolombia in August 2026, and again in October 2026. Which entry was enough in August? What changed on 1 September, and what is needed since then?
4. Why couldn't Nequi's growth plan with loans be built on a SEDPE licence?

**D3. (4 pts)**

1. The certified rate for a kind of credit is 19.50%. Calculate the ceiling.
2. A lender advertises 25% a year. Beat borrows COP 1,000,000 for exactly one year, but receives only 940,000, because the lender keeps a "platform fee" of 60,000. He repays 1,250,000. Is the loan legal? Calculate.
3. It is 1 January, 00:05, and the certified rate of January isn't loaded. What does the loan engine do?
4. Ana's net salary is COP 2,600,000, and she has a payroll loan (*libranza*) with an instalment of 800,000. At most half of the net salary may be deducted. How large may a second instalment be? The employer deducts it and doesn't pay the bank. What shouldn't the bank's system do?

**D4. (4 pts)**

1. Café Luna pays USD 3,000 for an imported machine and USD 1,000 to a trainer in Zurich. Which payment must go through the exchange market, and what does that mean? What information goes with it?
2. Bank A sells the café the USD 3,000 at COP 4,050. Write Bank A's entries, one half per currency. Why does no peso leave Colombia?
3. Beat sends CHF 400 to Ana in Cali. The fee is CHF 6, deducted from the amount. The rate is 4,480 and the market rate 4,600. How many pesos arrive, and what is the total cost in per cent? Name two things that a Swiss app must handle differently because the payee is in Colombia.

---

## Section E — Licence, duties, operation (16 pts)

**E1. (6 pts)** *The licence decision.* Acme Pay S.A.S. has COP 1,500 million of capital and no licence. It plans "Club Luna" for small cafés and their guests:

1. payment links by card, PSE and Bre-B, with a payout to the café on the next business day;
2. guests load money, keep it, pay in all cafés and send it to friends;
3. 0.8% a month on the guests' balances, financed by lending them to cafés;
4. an advance to cafés of up to COP 5 million, from Acme's own capital;
5. one screen with the guest's accounts at all banks.

For each feature, decide: own licence or registration, regulated partner, technology only, or allowed without a financial licence. Name the kind of institution or role, and give the reason. Then answer:

- Would Acme meet the requirements of the register for unsupervised acquirers (RANV) today? The start capital is 1,700 minimum wages of COP 1,750,905. After the first year it is at least 2% of the yearly settlement flow. Acme expects COP 180,000 million.
- What do you launch first, what do you remove, and which request would lead out of the permission without anybody noticing?
- Which ledger movement do you block in code for this reason?

**E2. (3 pts)**

1. Which anti-money-laundering regime applies to a SEDPE, and which one to a large payment company without a financial licence? Why does a small aggregator still get such duties?
2. A customer deposits COP 9,900,000 in cash five times in one month. Cash reports start at 10 million for one operation and above 50 million in a month. Is there a cash report? Is the case closed?
3. An analyst calls an operation suspicious. Who is informed, who isn't, and what happens in the ledger?

**E3. (4 pts)**

1. On 1 December 2026 Ana tells Bank A: "This loan of COP 4,000,000 isn't mine." What must the system do on the same day, and which entry does the ledger get? The fraud team is sure that she is lying. May it go on collecting?
2. The product manager wants face recognition as the only way to open an account. What do you answer?
3. On Tuesday 22 December 2026 a customer of Bank A complains, and Acme discovers that a file with personal data was public. Until when must the bank answer, and until when must Acme report, if both deadlines are 15 business days? To whom does Acme report?
4. Who can order Bank A to pay Ana: the ombudsman, a complaint to the financial supervisor, or a lawsuit before its judicial department?

**E4. (3 pts)** Acme Pay wants to go live in Bogotá on 28 December. Six notes from the team:

1. "Holidays: we use a formula with 18 holidays."
2. "The provider sent `amount: 3500000` for a sale of COP 35,000. We divide by 100 in the ledger."
3. "The invoice of the cloud provider can be paid from the customers' account, there is enough in it."
4. "All tests in the provider's sandbox are green, so the reconciliation can wait."
5. "If PSE says *pending* for ten minutes, the customer may start a new payment."
6. "Our second transfer at 15:50 still catches the cycle of 16:00."

What would stop you from launching? Give the error and the correction for each note.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | You can design and defend a payment product in Colombia. |
| 80–89 | On target. Repeat the lessons behind your misses this week. |
| 65–79 | Read the modules of your two weakest sections again, then repeat only these sections. |
| < 65 | Go back to C1.1, C2.1, C3.5, C4.8 and C7.10. The other lessons build on these five. |

**Hard rule:** B2 (one Bre-B payment in both flows) and E1 (the licence decision) are the core of this exam. If you lose more than two points on either of them, repeat it until it is fluent, whatever your total is.

**Answers:** `exams/EXAM_finance_colombia_ANSWERS.md`. Open it only after you have finished.
