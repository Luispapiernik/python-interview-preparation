# Finance Stage 2 Exam — Payment thinker

**Time: 2 hours 45 minutes. No notes. A calculator is allowed.**
**Total: 100 points.** Target ≥ 80.
**Covers:** G5 (the general model), G6 (account-based rails), G7 (payments across borders), G19.1 (how to tell names apart), and G14.2, G14.3, G14.8 and G14.11 (chart of accounts, balances, wallets, one transfer of 100).

How to work:

- Write every posting as a table with the columns Account, Debit and Credit, and write above it whose books it is in.
- When a question asks for two pictures, draw the messages and the changes of debts separately.
- All companies, systems and prices are invented, unless a real name is given. Fees that a question doesn't mention are zero.
- Plan about 25 minutes for A, 40 for B, 35 for C, 35 for D and 30 for E.

---

## Section A — The words and the parties (18 pts)

**A1. (4 pts)** Ana has CHF 600 at Bank A. On Monday she approves a card payment of CHF 120 for a catering order. On Tuesday the final amount of CHF 112 is sent to Bank A. On Wednesday the banks settle.

1. Name the four events between Ana's wish and the money of the banks. Say for each what kind of thing it is, and how it can be undone.
2. Give Ana's booked and available balance after each of the four events.

**A2. (4 pts)** Classify these eight names with one line each: ISO 20022, Swift, SEPA Credit Transfer, TIPS, EBA CLEARING, Apple Pay, UPI, Reserve Bank of India. If a name plays more than one role, say so.

**A3. (3 pts)** A colleague says: "The payment was final, so the customer can't get the money back." Separate the three terms irrevocability, finality and recourse, and correct the sentence. Then explain why it is dangerous to let a new customer load a wallet by direct debit and send the money away by instant transfer.

**A4. (4 pts)** Beat pays CHF 60 by card at Café Luna. Bank A issued the card, and Bank B is the acquirer. The café pays a fee of 1.20. Of this, 0.36 goes to the issuer and 0.12 to the scheme.

1. Post the sale in the books of Bank A and of Bank B on the day of the clearing. The scheme collects its fee later.
2. On whose promise does the café rely? Who carries the loss if Beat never pays Bank A?
3. What would be different in the books if one company served both Beat and the café?

**A5. (3 pts)** Correct each sentence, and give the reason:

- (a) "SWIFT moved the dollars to the other bank."
- (b) "UPI is instant, so the banks have settled after three seconds."
- (c) "The check digits of the IBAN are right, so the account belongs to Beat."

---

## Section B — One transfer of 100 (23 pts)

Ana has CHF 500 at Bank A. Beat has CHF 50. Ana sends him CHF 100. The interviewer asks six things: what happens to the sender's balance, what happens to the recipient's balance, what if the two use different banks, what if it fails halfway, what if it is reversed, and what if settlement hasn't happened yet?

**B1. (4 pts)** First, both people are customers of Bank A. What happens to Ana's balance and to Beat's balance, and when? Post it. Which of Ana's balances must the bank check, and why must the check and the posting be in one database transaction?

**B2. (6 pts)** Now Beat is a customer of Bank B. The banks exchange payments at 14:00 and settle at 18:00 at the central bank. Draw both flows. Then post every step in all the books that change.

**B3. (4 pts)** It is 15:00. What do Ana and Beat see? What do the two banks owe each other, and on which account does it stand? Bank A fails at 15:30: who loses, and why? What should an app store instead of `status = 'done'`?

**B4. (5 pts)** The transfer fails halfway. Take three cases: (a) Bank A's server stops between the two lines of a posting, (b) Bank B answers that Beat's account is closed, (c) Bank B doesn't answer at all. Say for each what is posted. For (c), show why both quick reactions, "give Ana the money back" and "send it again", can be wrong.

**B5. (4 pts)** The next morning somebody says: "Please reverse the transfer." Name the four different things that this can mean. Then Beat agrees to send the money back: post it in the books of both banks, before the next settlement. What changes if Beat has only CHF 30 left?

---

## Section C — Settlement, balances and the wallet's proof (20 pts)

**C1. (6 pts)** The customers of three banks send these amounts in one cycle, in CHF million:

| From ↓ to → | Bank A | Bank B | Bank C |
|---|---|---|---|
| **Bank A** | · | 80 | 30 |
| **Bank B** | 50 | · | 60 |
| **Bank C** | 40 | 20 | · |

1. How much moves between the banks with gross settlement, with bilateral netting and with multilateral netting?
2. Post the multilateral settlement in the books of the central bank.
3. Bank A fails before the settlement. The system takes out all payments from and to Bank A and calculates again. What happens to Bank B? Why do modern systems avoid this, and what do they use instead? Name two protections.
4. Say in one sentence each what gross settlement and net settlement cost.

**C2. (4 pts)** On Monday evening, three people at an acquirer report three numbers. Sales: 24,000 authorised. Accounting: 22,600 cleared. Treasury: 17,580 received. You have these facts for the sales side: authorisations of 700 were cancelled, final amounts were 250 lower than authorised, sales of 1,900 after the cut-off are cleared on Tuesday, and Sunday's sales of 1,450 were cleared on Monday. For the bank side: Monday's money belongs to Friday's clearing of 18,300, minus refunds of 420 and scheme fees of 260.

Build the two bridges. Which report is wrong? What do you do next?

**C3. (4 pts)** Beat has CHF 300 on his account. A hotel reserves 200. A shop asks for 120. A café reserves 40. Two days later the hotel sends its final bill of 185.

1. Write a table with the actual, held and available balance after each step.
2. Why is a reservation not a ledger entry? A merchant's *pending* sales are a ledger entry: which question separates the two cases?
3. The café never sends a bill and never cancels. What happens to its reservation, and what does Beat notice?

**C4. (6 pts)** It is the evening check at Acme Pay, a wallet company with customer money at two banks:

| Item | CHF |
|---|---|
| Sum of all wallets with a positive balance | 84,260 |
| One wallet with a negative balance | −60 |
| Withdrawals sent to the bank, not confirmed | 1,500 |
| Money received without a known owner | 300 |
| Customer-funds account at Bank A, in Acme's ledger | 52,040 |
| Customer-funds account at Bank A, on the bank's statement | 52,000 |
| Customer-funds account at Bank B, ledger and statement | 33,500 |
| Card top-ups that are shown to customers and not yet paid by the acquirer | 520 |

The statement of Bank A has a line "account fee 40".

1. How much is owed, how much is held, and what is the cover?
2. Explain the gap, and post what repairs it today.
3. A colleague uses 84,200 for the wallets, and the ledger balance for the bank. Name both mistakes and say why each is dangerous.
4. Why does the difference between ledger and statement not find the whole gap?

---

## Section D — Rails and the layers on top (20 pts)

**D1. (10 pts)** You have never heard of *Volta*. This is all you have:

> "Volta is the new way to pay: real-time, secure and risk-free. Volta Clearing Ltd wrote the rulebook and runs the central system. 42 banks have signed the rulebook. Together they keep 70% of the country's current accounts, and 12 of them can only receive. The customer types a phone number in the app of their own bank, sees the registered name and confirms. The payee's bank must credit the money within 15 seconds, at any hour of any day. By the rulebook, the credit is final when the payee's bank has confirmed it. The banks settle their net amounts on accounts at Bank S, a commercial bank, at 10:00 and at 16:00 on business days. A bank's net debt may not be larger than CHF 5 million; each bank has deposited CHF 2 million as security. A payment may be up to CHF 2,000. The payer's bank pays Volta CHF 0.04 per payment. A deceived payer can ask for the money back, and the payee's bank passes the question on. The message has a text field of 35 characters."

1. Classify Volta: product, interface, scheme, rail, operator. More than one can fit.
2. Fill in the nine questions of the comparison grid. Where the text gives no answer, write the question that you would ask.
3. What is wrong with "risk-free"? From Friday 16:00, the customers of Bank K send CHF 90,000 per hour more than they receive. When does Bank K reach the limit, and what do its customers notice? How much of the largest debt is not covered by the deposit?
4. Is Volta suitable for (a) a used machine for CHF 1,800, which the buyer takes away on Saturday, and (b) collecting CHF 30 per month from 300 subscribers? Give the reasons, seen from the payee.

**D2. (4 pts)** On the first day of each month, Café Luna collects EUR 30 from each of 200 subscribers with SEPA Core direct debits. On 1 March all are settled. On 3 March five come back because of missing money, and Bank B charges the café EUR 4 for each.

1. Post the five returns, in one entry each, in the books of Bank B and of Café Luna.
2. What is the difference between a return, a refund and a reversal? Who acts in each case?
3. It is 10 March. How much of the money collected can still be taken back by customers without a reason? Leave the five returns out of the calculation. Who stands behind this amount if the café goes bankrupt?

**D3. (3 pts)** Three customers pay CHF 20 with "a wallet": the first with a bank card in a phone, the second with a wallet that charges a card for each purchase and pays the shop itself, the third from a balance that was loaded last week. Name the three types. For each one, say when the wallet company owes money to somebody, and who has to answer when the cardholder disputes a card payment.

**D4. (3 pts)** A web shop offers "pay by bank". The customer's browser returns to the shop with "payment successful", and the shop ships. The money never arrives.

1. Which messages may the shop trust, and what is the strongest proof?
2. The shop also wants a request to pay and a name check. What does each one do, and which of these services moves money?
3. A customer approves a payment to a criminal with a fingerprint and a correct IBAN. Why does strong authentication not help here, and where can the payment still be stopped?

---

## Section E — Across borders, and a launch (19 pts)

**E1. (6 pts)** Ana pays Beat EUR 2,000 with the option SHA. Bank A keeps its euros at Bank C. Beat's Bank B keeps its euros at Bank D. C and D settle at the central bank. Bank A charges 20, Bank C 12, Bank D 12 and Bank B 6.

1. What do "nostro" and "vostro" mean here?
2. Post the payment in the books of Bank A, Bank C, the central bank, Bank D and Bank B.
3. What is debited from Ana and what does Beat receive with SHA, with OUR and with BEN?

**E2. (4 pts)** Bank A buys EUR 5 million from Bank H at 0.9400 and must pay CHF 4.7 million. The francs are due at 09:00, the euros at 15:00 on the same day.

1. Bank H fails. How much can Bank A lose if this happens the day before, when the euro costs 0.9650? How much if it happens at 11:00 on the day itself?
2. Bank A's payment was final and in central-bank money. Why didn't this help?
3. What does payment versus payment do, and which two risks does it leave?

**E3. (3 pts)** Ana pays CHF 310 in cash at a kiosk in Zurich: 300 for her mother in Kenya and a fee of 10. Ten minutes later her mother collects the shillings in a shop. The operator pays 147 shillings per franc; the market mid rate is 150.

1. What has crossed the border in these ten minutes, and what hasn't? Whose money did the mother receive, and when does money cross the border?
2. Calculate the total cost for Ana in francs and in per cent of the 300.
3. Post the payout in the operator's books. Commissions are left out.

**E4. (6 pts)** A team wants to launch a wallet with payouts to suppliers in three countries. Six sentences from its design:

- (a) "The webhook *payment received* increases the customer's balance."
- (b) "If a payout rail doesn't answer within 20 seconds, we show *failed* and send the payout through our second provider."
- (c) "The account `misc` takes everything that has no place, and `merchant` holds what we owe merchants and what they owe us."
- (d) "The settlement date of all rails is today plus one day."
- (e) "A sanctions hit is returned to the sender automatically, and the app tells the customer the reason."
- (f) "The customer sees one price: *no fee*. Our margin is in the exchange rate, and we don't mention it."

For each sentence, say what will go wrong and what you demand before the launch.

---

## Scoring

| Range | Verdict |
|---|---|
| 90–100 | You can take apart a payment system that you have never seen. Go to stage 3 (G8 to G11). |
| 80–89 | On target. Repeat the questions that you missed, aloud, tomorrow. |
| 65–79 | Read the lessons named under the missed answers again, then repeat sections B and D. |
| < 65 | Go back to G5 and draw both flows for every payment method you use yourself. |

**Hard rules:**

- Section **B** is the interview question behind this stage. Less than 17 of 23 points means: read G14.11 again and repeat it at a whiteboard, whatever the total says.
- In **D1**, a grid without a single open question gives at most 7 points.
- A posting whose debits and credits differ gives 0 points.

**Answers:** `exams/EXAM_finance_stage2_ANSWERS.md` has the complete answer, the marking and the lessons to read again for every question. Open it only after you have finished.
