# Finance Stage 1 Exam — Literate: Answer Key

> For every answer, ask: could a colleague act on what I wrote? "Who owes whom, in whose books, and when?" is the question behind most of this exam.

**How to use this key.** Finish the whole exam first. Then compare your answer with the model and give yourself the points in "Marking" one by one, only for what you wrote or said. Half points are allowed. Your account names may differ from the ones here. The type of the account, the side and the amount may not. Where you lost points, read the lessons under "Read again" and repeat the answer aloud the next day.

---

## Section A (20 pts)

### A1 — What money is

**Model answer.** "They aren't anywhere as an object. The app shows a record: Bank A owes Ana 100. For Ana this claim is an asset, for the bank it is a liability. It works as money because other people accept a claim on the bank in payment.

Money has three functions. It is a *medium of exchange*: people accept it because others will accept it from them. This breaks when others stop accepting it. It is a *unit of account*: prices and debts are measured in it. This breaks when its value changes so fast that prices must be rewritten all the time. It is a *store of value*: it keeps purchasing power for later. Inflation breaks this, and so does the failure of the issuer."

**Marking:**

- 1.5 pts: a debt of the bank, with both parties named, and no stored object.
- 1.5 pts: half a point for each function with a situation that breaks it.

**Read again:** G1.1 (sections 1, 2 and 4), G2.1.

### A2 — Four forms, one failing bank

**Model answer.**

| Form | Who owes Ana | If Bank A fails tonight |
|---|---|---|
| Banknote | The central bank | Nothing changes. She still has 100. |
| Deposit at Bank A | Bank A | She has a claim that deposit insurance protects up to the legal limit. Above the limit she is an ordinary creditor in the bankruptcy. 100 is far below any usual limit. |
| Wallet balance | Acme Pay, not Bank A | Her debtor is alive, but its money is in the failed bank. The result depends on the size of the pool, on the insurance rules for client funds in that country and on the number of banks used. Here it is only one bank, so she may wait and may lose. |
| Stablecoin | The issuer of the token, if its terms give her a claim | Nothing directly. If the issuer keeps a part of its reserve assets at Bank A, the price can fall below one franc, because everybody sees the doubt at once. |

"The wallet is the case that people forget. Two institutions can fail and hurt her: the issuer, and the bank that holds the issuer's customer money."

**Marking:** 1 pt per form: half for the debtor, half for the consequence. For the wallet, "she is insured like a bank customer" gives no point for the consequence.

**Read again:** G1.3 (sections 2, 5 and 8), G3.4 (section 8).

### A3 — A loan and what happens when it is spent

**Model answer.**

**1. The loan.** Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Loan to Ana | 5,000 | |
| Deposit owed to Ana | | 5,000 |

**2. The payment.** Information, who tells whom what:

```text
 Ana              Bank A            Central bank         Bank B           Beat
  | "pay Beat      |                     |                  |               |
  |  5,000"        |                     |                  |               |
  |--------------->|  payment order      |                  |               |
  |                |-------------------->| "5,000 for Beat, |               |
  |                |                     |  from Bank A"    |               |
  |                |                     |----------------->| "5,000        |
  |                |                     |                  |  arrived"     |
  |                |                     |                  |-------------->|
```

Money, which debts change:

```text
 Bank A owes Ana               5,000 -> 0
 Central bank owes Bank A      falls by 5,000
 Central bank owes Bank B      rises by 5,000
 Bank B owes Beat              rises by 5,000
```

**3. The postings of the payment.** (Simplified: all three ledgers post at once. In practice a bank first reserves the amount without an entry, and hours can pass between the steps.) Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Deposit owed to Ana | 5,000 | |
| Reserves at the central bank | | 5,000 |

Books of the central bank:

| Account | Debit | Credit |
|---|---|---|
| Owed to Bank A | 5,000 | |
| Owed to Bank B | | 5,000 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| Reserves at the central bank | 5,000 | |
| Deposit owed to Beat | | 5,000 |

**4. The totals.**

| | Total deposits | Total reserves |
|---|---|---|
| After the loan | +5,000 | 0 |
| After the payment | still +5,000, now at Bank B | 0; 5,000 moved from Bank A to Bank B |

**5. The colleague.** "No saver has less than before, so nobody's savings were lent out. The loan itself created the deposit. A deposit is also a debt of the bank, and you can't hand over your own debt like an object. What is right: when Ana spends the money, Bank A loses reserves. It must have them or find them, so a single bank does need funding for its loans. The loan creates the deposit, and the funding replaces the deposit when it leaves."

**Marking:**

- 1 pt: the loan posting.
- 1.5 pts: two separate pictures, with messages in one and debts in the other.
- 2 pts: the postings of the payment: half a point each for Bank A and Bank B, 1 pt for the central bank.
- 1 pt: both totals after both steps.
- 1.5 pts: what is wrong (1) and what is right (0.5).

**Read again:** G1.5 (sections 2 and 4), G1.6, G2.8 (section 4).

### A4 — Reserves, liquidity, capital

**Model answer.**

| Event | Reserves | Liquidity | Capital |
|---|---|---|---|
| (a) Borrows 80 from the central bank | +80 | Better | No change, because the bank owes 80 more |
| (b) A loan of 30 is lost | No change | No immediate change | −30 |
| (c) Customers move 25 to other banks | −25 | Worse | No change |
| (d) Shareholders pay in 40 from accounts at this bank | No change | Slightly better, because deposits that could leave are gone | +40 |

"Borrowing brings liquidity and never capital. A loss destroys capital and doesn't touch reserves. In (d), a debt of the bank turns into equity, and not one franc of new money comes in."

**Marking:** 0.75 pts per row: 0.25 for each correct cell.

**Read again:** G1.6 (section 3).

### A5 — From the policy rate to the price of lunch

**Model answer.** "First, financial conditions change, within days to months. Market rates between banks follow the policy rate, then loans and mortgages become more expensive and savings pay more. Bonds, shares and houses come under pressure, and the currency tends to strengthen, which makes imports cheaper. Next comes the real economy, over many months: less borrowing and investment, more saving, lower sales, less hiring and slower wage growth. Prices react last. The peak effect on inflation is estimated at about one to two years. Café Luna then has slower growth of wages and purchase prices and customers who spend less, so its prices rise more slowly.

3% isn't tight if people expect 4.5% inflation. The real rate is about 3 − 4.5 = −1.5%. A borrower pays back less in real terms than they received. A central bank that raises its rate by less than the rise in expected inflation is in fact loosening."

**Marking:**

- 2 pts: financial conditions, then the real economy, then prices (1), and the times (1).
- 1 pt: the real rate of about −1.5% and the conclusion.

**Read again:** G1.7 (section 5).

---

## Section B (31 pts)

### B1 — Debit and credit

**Model answer.** "For every event I ask two questions. Where did the value go? That is the debit, the left column. Where did it come from? That is the credit, the right column. Both describe the same value from two ends, so the totals are equal. The rules follow from this. Assets and expenses are places where value goes, so they grow with debit. Liabilities, equity and income are sources, so they grow with credit.

Both records in the ticket are right. They come from two different books. In our books the bank account is an asset, and value went into it: debit. In the bank's books the same account is a debt to us, and that debt grew: credit. A bank statement is a copy of a page from the *bank's* ledger. When we import it, we turn the sign once, at the border of our system, and we write that down."

**Marking:**

- 1.5 pts: destination and source (1), and the rules derived from them (0.5).
- 1.5 pts: two books (0.5), asset for us and liability for the bank (0.5), the statement is written from the bank's side (0.5).

**Read again:** G2.2 (sections 2, 3, 4 and 7), G2.5 (section 2).

### B2 — Ten events at a wallet company

**Model answer.** All entries are in the books of Acme Pay, in CHF.

**1. Ana's top-up.** Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Safeguarding account | 1,000 | |
| Owed to Ana | | 1,000 |

**2. The wallet payment with a fee.** No bank account appears. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Owed to Ana | 200 | |
| Owed to Café Luna | | 197 |
| Fee income | | 3 |

**3. Money without a name.** It belongs to somebody, so it is a liability. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Safeguarding account | 150 | |
| Suspense: unidentified incoming payments | | 150 |

**4. The owner is found.** Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Suspense: unidentified incoming payments | 150 | |
| Owed to Beat | | 150 |

**5. The withdrawal.** Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Owed to Café Luna | 120 | |
| Safeguarding account | | 120 |

**6. The rent.** It leaves the own account, never the safeguarding account. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Rent | 900 | |
| Own account | | 900 |

**7. Servers used, invoice not here yet.** An accrual with an estimate. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Server costs | 250 | |
| Owed for server costs (accrued) | | 250 |

**8a. The subscription, on the first day.** Nothing is earned yet: Acme Pay owes a service. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Own account | 120 | |
| Deferred income | | 120 |

**8b. The subscription, at the end of the month.** One twelfth is earned. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Deferred income | 10 | |
| Software revenue | | 10 |

**9a. The thief sends the money out.** Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Owed to Beat | 40 | |
| Safeguarding account | | 40 |

**9b. Beat's balance is restored.** The loss has a destination. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Fraud losses | 40 | |
| Owed to Beat | | 40 |

**10. The top-up by card.** Acme Pay already owes Ana the money, and it has only a claim on the acquirer. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Due from card acquirer | 100 | |
| Owed to Ana | | 100 |

**Marking:** 1 pt for each of the twelve entries. An entry that doesn't balance, or that has the sides exchanged, gives 0. Typical losses: 200 credited to the café and the fee forgotten (event 2), the 150 booked as income (event 3), 120 booked as revenue on the first day (event 8), and no loss booked in event 9. If you wrote event 9 as one entry, debit fraud losses 40 and credit safeguarding 40, take 1.5 of 2: the balances are right, but Beat's account doesn't show what happened to him.

**Read again:** G2.2 (section 11), G2.3 (section 8), G2.5 (sections 4 to 7), G2.6 (section 5), G14.1 (section 3).

### B3 — Trial balance, result, customer money

**Model answer.**

**1. Trial balance of Acme Pay at the end of the month.**

| Account name | Type | Debit balance | Credit balance |
|---|---|---|---|
| Own account | asset | 4,220 | |
| Safeguarding account | asset | 990 | |
| Due from card acquirer | asset | 100 | |
| Owed to Ana | liability | | 900 |
| Owed to Café Luna | liability | | 77 |
| Owed to Beat | liability | | 150 |
| Suspense | liability | | 0 |
| Owed for server costs | liability | | 250 |
| Deferred income | liability | | 110 |
| Share capital | equity | | 5,000 |
| Fee income | income | | 3 |
| Software revenue | income | | 10 |
| Rent | expense | 900 | |
| Server costs | expense | 250 | |
| Fraud losses | expense | 40 | |
| **Total** | | **6,500** | **6,500** |

**2. Result.** Income 3 + 10 = 13. Expenses 900 + 250 + 40 = 1,190. The result is 13 − 1,190 = a **loss of 1,177**.

**3. Customer money.**

```text
 Owed to customers   900 (Ana) + 77 (Café Luna) + 150 (Beat)  = 1,127
 Held for them       safeguarding account                      =   990
 Shortfall                                                     =   137
```

| Reason | Effect on held minus owed |
|---|---|
| The fee of event 2 is company money, but it is still in the safeguarding account | +3 |
| The thief took 40 out, and Acme Pay still owes Beat 40 | −40 |
| Ana's card top-up is shown, but the acquirer hasn't paid | −100 |
| **Total** | **−137** |

Acme Pay covers the gap from its own money on the same day. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Safeguarding account | 137 | |
| Own account | | 137 |

"The trial balance was correct all the time, and customers were still short. That is why the comparison of held and owed is a separate daily control. When the acquirer pays the 100, that money replaces the money that Acme Pay has advanced, so 100 may go back to the own account."

**Marking:**

- 2 pts: a trial balance with equal totals of 6,500. Take 0.5 off for each wrong balance. If B2 contained a mistake, mark this part with your own numbers.
- 1 pt: the loss of 1,177. Deferred income isn't income, and share capital isn't either.
- 2 pts: 1,127 against 990 (0.5), and each of the three reasons (0.5).
- 1 pt: the repair of 137. Moving 140 in and 3 out in two entries is right too.

**Read again:** G2.3 (section 5), G2.4 (sections 2 to 4), G2.5 (sections 6 to 8).

### B4 — Correcting without erasing

**Model answer.** "I don't touch the old entry. It is evidence of what we believed, and reports may already contain it. I post a reversal, which is the same entry with the sides exchanged, and then the right entry. Both have their own date and the reason."

The reversal. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Own account | 900 | |
| Rent | | 900 |

The correct entry. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Rent | 850 | |
| Own account | | 850 |

| Mistake that still balances | What finds it |
|---|---|
| Right amount on the wrong account | Review, comparison with the month before, the statement of the other party |
| An event that was never posted | Comparison with the bank statement or another independent record |
| An event posted twice | A unique reference refuses it; otherwise reconciliation |
| The same wrong amount on both sides, as here | Comparison with the document |

**Marking:**

- 1.5 pts: no update (0.5), reversal (0.5), correct entry (0.5). One single entry of 50 repairs the balance and gives half of the last point, because the link to the wrong entry is harder to see.
- 1.5 pts: three mistakes, each with what finds it.

**Read again:** G2.2 (sections 8 and 9), G2.3 (section 5), G14.1 (section 7).

### B5 — Profit isn't cash

**Model answer.**

| Step | CHF |
|---|---|
| Profit | 12,000 |
| + Depreciation: it reduced profit, and no money left | +1,500 |
| − Increase in claims on customers: sold, not yet received | −4,000 |
| + Increase in debts to suppliers: received, not yet paid | +2,500 |
| **Operating cash flow** | **12,000** |
| Investing: the machine | −8,000 |
| Financing: loan repaid | −3,000 |
| **Change in cash** | **1,000** |
| Cash at the start | 20,000 |
| **Cash at the end** | **21,000** |

"The three links: the profit goes into equity in the balance sheet. The profit, corrected for everything that isn't cash, gives the operating cash flow. The cash at the end of the cash flow statement equals the cash in the balance sheet. If one link breaks, the reports weren't made from the same entries."

**Marking:**

- 2.5 pts: operating cash flow 12,000 (1.5), change of 1,000 (0.5), end 21,000 (0.5).
- 1.5 pts: half a point per link.

**Read again:** G2.4 (sections 5 and 6).

### B6 — Three questions about cents

**Model answer.**

**1.** In cents: 20,000 ÷ 3 = 6,666.67. Rounded down, three times 6,666 gives 19,998, so two cents are missing. They go to the first two friends in a fixed, documented order: **66.67, 66.67, 66.66**. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Owed to friend 1 | 66.67 | |
| Owed to friend 2 | 66.67 | |
| Owed to friend 3 | 66.66 | |
| Owed to the restaurant | | 200.00 |

**2.** "Perhaps both. The exact fee per sale is 3.50 × 1.5% = 0.0525. Rounded per sale it is 0.05, and 400 × 0.05 = 20.00. On the total it is 1,400 × 1.5% = 21.00. The contract must say whether the fee is charged per sale or per statement. Both systems must follow the same rule, otherwise the reconciliation shows a difference every day."

**3.** CHF has two decimals: 50.00 francs. JPY has none: 5,000 yen. KWD has three: 5.000 dinars. The number of decimals is data and not a constant.

**Marking:**

- 1 pt: three amounts that add up to 200.00 (0.5) and the posting (0.5). A tolerance of one cent in the ledger gives 0.
- 1 pt: both calculations, and the contract decides.
- 1 pt: all three currencies; half a point for two.

**Read again:** G2.7 (sections 1, 3 and 4).

---

## Section C (25 pts)

### C1 — What a rate means

**Model answer.**

**1.** ACT/360: 250,000 × 0.036 × 73 ÷ 360 = **CHF 1,825.00**. ACT/365: 250,000 × 0.036 × 73 ÷ 365 = **CHF 1,800.00**. Same rate and same days, and 25 francs of difference. The convention belongs in the contract.

**2.** Offer A: 1.01^12 − 1 = **12.68%** effective. Offer B: Beat receives 9,800 and repays 11,100. 11,100 ÷ 9,800 − 1 = **13.27%**. Offer A is cheaper, although its number looks higher.

**3.** "The customer loses. 2% a month grows to 1.02^12 − 1 = 26.82% a year, and the contract says 24%. The right monthly rate is 1.24^(1/12) − 1 = 1.81%."

**Marking:** 1 pt for part 1. 2 pts for part 2, one for each effective rate; without the 9,800 you lose the point for offer B. 1 pt for part 3.

**Read again:** G3.2 (sections 1, 3 and 4).

### C2 — Reading a bank

**Model answer.**

```text
 Net interest income   90 - 40                    = 50
 Operating income      50 + 20 + 5                = 75
 Profit before losses  75 - 45                    = 30
 Profit before tax     30 - 6                     = 24
 Net profit            24 - 4                     = 20

 Cost-income ratio     45 / 75                    = 60%
 Cost of risk          6 / 3,000                  = 0.20% = 20 basis points
 Return on equity      20 / 250                   = 8%
 Leverage              4,000 / 250                = 16 times
 Loss that consumes the equity  250 / 4,000       = 6.25% of assets
```

"The return on assets is 0.5%, and 0.5% × 16 = 8%. Leverage multiplies profit and loss alike.

The growth doesn't calm me. The loans of this year haven't had time to default. The denominator grows today, and the losses come later. Risky borrowers even bring more interest at first. I would ask for defaults by the month in which the loans were granted."

**Marking:**

- 1 pt: the three income figures.
- 1 pt: the four ratios, a quarter each.
- 1 pt: 6.25%.
- 1 pt: new loans hide the losses.

**Read again:** G3.1 (sections 2, 4 and 7), G3.3 (section 3).

### C3 — A loan, an instalment and a provision

**Model answer.**

**1.** The interest of the first month is 20,000 × 6% ÷ 12 = CHF 100.00. The bank has earned it, so it books it before the café pays. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Accrued interest receivable | 100.00 | |
| Interest income | | 100.00 |

The first instalment. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Customer deposits: Café Luna | 1,721.33 | |
| Accrued interest receivable | | 100.00 |
| Loans to customers: Café Luna | | 1,621.33 |

"Only 100 is income. The other 1,621.33 is the debt becoming smaller."

**2.** Expected loss = 3% × 50% × 20,000 = **CHF 300**. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Credit loss expense | 300.00 | |
| Loan loss allowance (reduces the loans) | | 300.00 |

**3.** "Among a thousand similar loans, some will fail. The bank knows that today, and it doesn't know which ones. If it waited, good years would show profits that were never earned, and shareholders would receive them. The expected loss belongs to the period in which the risk exists. No money moves. The expression 'the bank sets money aside' is a figure of speech: the bank admits that an asset is worth less."

**Marking:**

- 2.5 pts: accrual (1) and instalment with the split (1.5). The whole instalment as income gives 0 of the 1.5.
- 1.5 pts: 300 (0.5) and the posting (1).
- 1 pt: known today without knowing which loan (0.5), and no money moves (0.5).

**Read again:** G3.3 (sections 3, 5 and 7), G3.1 (section 6).

### C4 — A run on a healthy bank

**Model answer.**

**1.** "It is solvent: assets of 20 + 180 = 200 against debts of 180. It isn't liquid enough for a run: only 20 can be paid today."

**2.** The hurried sale brings 180 × 80% = 144. Together with the 20 there are 164. Deposits are 180, so **16 million are missing**. The sale costs 36, and the equity was only 20.

**3.** "The first depositors in line get everything, and the last ones carry the loss from the fire sale. If I expect others to run, waiting is the worst choice, whatever I think about the loans. So the fear can create the problem that it describes."

**4.** "Deposit insurance removes the reason to run: a person who gets the money back in any case can stay at home. Its value lies in the promise. A lender of last resort, the central bank, can always lend its own money and gives the bank the bridge from good loans to cash. One condition: only to a bank that is solvent. Others: only against good collateral, and at a rate that isn't a gift. The bank must have prepared the collateral before the day it needs it."

**Marking:** 1 pt for each part. In part 4, half a point for each instrument; the condition is needed for the second half.

**Read again:** G3.4 (sections 3, 5 and 6), G1.6 (section 5).

### C5 — A currency conversion

**Model answer.**

**1.** Beat receives 5,000 × 0.9405 = **CHF 4,702.50**. At the mid rate it would be 4,750.00. The conversion costs him **CHF 47.50**, or 1% of the amount.

**2.** The conversion is one transaction with two halves, and each currency balances alone. Books of Acme Pay, in EUR:

| Account | Debit | Credit |
|---|---|---|
| Customer balance: Beat, EUR | 5,000.00 | |
| FX position, EUR | | 5,000.00 |

Books of Acme Pay, in CHF:

| Account | Debit | Credit |
|---|---|---|
| FX position, CHF | 4,702.50 | |
| Customer balance: Beat, CHF | | 4,702.50 |

**3.** Bank A pays 5,000 × 0.9498 = CHF 4,749.00. Books of Acme Pay, in EUR:

| Account | Debit | Credit |
|---|---|---|
| FX position, EUR | 5,000.00 | |
| Account at Bank A, EUR | | 5,000.00 |

Books of Acme Pay, in CHF:

| Account | Debit | Credit |
|---|---|---|
| Account at Bank A, CHF | 4,749.00 | |
| FX position, CHF | | 4,749.00 |

The position in euros is zero. The position in francs shows a credit of 4,749.00 − 4,702.50 = 46.50. Books of Acme Pay, in CHF:

| Account | Debit | Credit |
|---|---|---|
| FX position, CHF | 46.50 | |
| FX income | | 46.50 |

Bank A earned the remaining franc from its own spread: 47.50 = 46.50 + 1.00.

**4.** "At 0.9390, Acme Pay would receive 4,695.00 for something that cost 4,702.50, a loss of CHF 7.50. This is market risk, here exchange-rate risk, on an open position. The margin was income for a service. The open position was a bet that nobody had decided to make."

**Marking:**

- 1 pt: 4,702.50 and 47.50.
- 1.5 pts: the conversion in two halves. One entry that puts euros against francs gives 0.
- 1.5 pts: the sale (1) and the result of 46.50 (0.5).
- 1 pt: the loss of 7.50 (0.5) and the name (0.5).

**Read again:** G3.8 (sections 2 and 5), G2.7 (section 7), G4.3 (section 5).

### C6 — "Order executed"

**Model answer.** "Ana has a contract: the right to receive ten shares and the duty to pay. She doesn't own the shares yet, and the seller doesn't have her money. Both usually move one or two business days later, depending on the market. It is the same difference as between 'approved' at a card terminal and settlement.

The *exchange* matches the buyer with the seller and fixes the price. The *central counterparty* steps between the two and becomes the buyer for the seller and the seller for the buyer. If one side fails, the other doesn't notice, and purchases and sales of the same member are netted. The *central securities depository* keeps the ledger that says how many shares each bank or broker holds, and changes it at settlement.

*Delivery versus payment* means that the shares move only if the money moves. It prevents one side from delivering, receiving nothing and losing the whole amount."

**Marking:** 1 pt: a contract and not ownership. 1 pt: the three institutions; half a point for two. 1 pt: both legs or none, and the loss of the full amount.

**Read again:** G3.7 (sections 1, 4, 5 and 6).

---

## Section D (14 pts)

### D1 — Five times "must"

**Model answer.**

| Sentence | Source | Who can punish |
|---|---|---|
| (a) Identify the merchant | Law, against money laundering | The authority or a prosecutor; a person may face a criminal court |
| (b) No card code in the log | Industry standard (PCI DSS), made binding by the scheme rules and the merchant contract | The scheme, by way of the acquirer |
| (c) Pay on the next working day | Contract | Café Luna, in court if needed |
| (d) New data field | Scheme rule, which binds because the participants signed | The scheme: assessments, in the end exclusion |
| (e) Jitter | Best practice | Nobody. Only your servers suffer |

"A standard binds nobody by itself. The rules of the card scheme require it. The acquirer accepted these rules when it joined the scheme. The acquirer's contract with the café passes the duty on. If one link is missing, the duty stops there, and the acquirer carries the cost itself."

**Marking:** 2.5 pts: half a point per sentence, source and enforcer together. 1.5 pts: the three links of the chain, half a point each.

**Read again:** G4.1 (sections 2, 4 and 9).

### D2 — Three events, three authorities

**Model answer.** "The outage is a matter for the authority that supervises the company or oversees the payment system, in many countries the central bank. The suspicious pattern goes to the financial intelligence unit. The missing 90,000 is for the prudential supervisor, and it is the most urgent one, because customers' money isn't fully there.

The support tool must not show that a suspicious activity report exists, neither to an ordinary agent nor through a special error text to Ana. Telling the customer is called tipping off, and in many countries it is an offence.

The FATF addresses states. States put its recommendations into national law with a date, the supervisor explains the details, and the payment system makes a field mandatory. Then it is in my backlog. States follow although nobody can force them, because reviews are public and a bad mark costs their banks and importers money."

**Marking:** 1.5 pts: half a point per event. 0.75 pts: hidden report and the reason. 0.75 pts: the chain from the FATF to the backlog.

**Read again:** G4.2 (sections 2, 4, 5 and 6).

### D3 — The travel agency

**Model answer.**

**1.** 6,000 × 45 = **CHF 270,000**. It is credit risk on the merchant. If the agency fails, the travellers dispute their payments, and the acquirer must pay when the merchant can't.

**2.**

```text
 Chargebacks             270,000 x 80%            = 216,000
 Reserve                 270,000 x 10%            =  27,000
 Loss if it fails        216,000 - 27,000         = 189,000
 Expected loss per year  189,000 x 2%             =   3,780
 Margin per year         6,000 x 365 x 0.3%       =   6,570
```

**3.** "The expected loss is an average over many merchants. This one agency costs either nothing or 189,000, and that is almost 29 years of its margin (189,000 ÷ 6,570 = 28.8). The expected loss belongs in the price. The rare large loss needs capital, a higher reserve or a later payout."

**4.** "It is liquidity risk. The question is: would the problem disappear if everybody waited a week? If yes, it is liquidity. If the money is still gone after a week, it is credit."

**Marking:** 1 pt: 270,000 and credit risk. 1.5 pts: loss, expected loss and margin, half a point each. If you took the 80% of the amount *after* the reserve (194,400), you lose the half point for the loss: the chargebacks come from all undelivered sales, and the reserve then pays the first 27,000 in full. 0.75 pts: average against single case. 0.75 pts: liquidity and the question.

**Read again:** G4.3 (sections 3 and 4).

### D4 — Behind the holding

**Model answer.**

**1.** Method one, multiply along the chain. Ana has 65%. Beat has 60% × 35% = 21%. Carla has 40% × 35% = 14%. By this method, only Ana is above 25%.

Method two, ask who decides. Beat has 60% of the holding, so he decides how the holding votes, and with it he directs all 35% of the votes in Café Luna AG. "So **Ana and Beat** are beneficial owners, and Carla isn't. Ownership is one half of the definition, and control is the other half. The national rule decides on the exact method."

**2.** While the check is open. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Bank account | 800 | |
| Payable to merchants, held for verification | | 800 |

On approval. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Payable to merchants, held for verification | 800 | |
| Payable to merchants, available for payout | | 800 |

**Marking:** 2 pts: multiplication (0.75), control (0.75), Ana and Beat (0.5). 1 pt: both postings. The 800 as income of Acme Pay gives 0.

**Read again:** G4.5 (sections 4 and 7).

---

## Section E (10 pts)

### E1 — Which rule stops it

**Model answer.**

| Mistake | What stops or finds it |
|---|---|
| (a) The same message twice | The unique idempotency key: one cause, one transaction. The second message returns the first result |
| (b) The forgotten fee line | The balance check at `COMMIT`: the entries of a transaction sum to zero per currency |
| (c) EUR on a CHF account | The composite foreign key over account and currency |
| (d) +5 and −5 added later | The seal: entries are accepted only in the database transaction that wrote the header |
| (e) `UPDATE entries` | No right to update, and a trigger that refuses it |
| (f) The wrong café | Nothing in the ledger. Comparison with the orders, or the café's complaint |
| (g) A sale that nobody posted | Nothing in the ledger. Reconciliation with the orders or the acquirer's report |
| (h) 200.00 on both lines | Nothing in the ledger. Comparison with the order or the bank statement |

"A `CHECK` sees only one row, so rule (b) needs a trigger that runs at commit and reads all lines. The last three mistakes show the limit: a ledger that balances can still be wrong."

**Marking:** half a point per line. For (f), (g) and (h) you need "nothing" and the comparison with an independent record.

**Read again:** G14.1 (sections 4, 6 and 7), G2.2 (section 9).

### E2 — What would stop you from launching

**Model answer.** Six reasons, with the smallest change for each:

| What stops me | Why | Smallest change |
|---|---|---|
| **No licence.** The company keeps balances for customers, with which they pay others | The balance sheet shows a debt to customers for money that they gave us to keep. Carrying out such an activity without permission can be an offence | Work under the licence of a partner that holds the money, or get our own licence first. A lawyer in the country confirms it |
| **One bank account for everything** | If the company fails, nobody can say which money belongs to customers, and salaries can be paid from it by mistake | A separate safeguarding account, and separate ledger accounts for customer and company money |
| **One reconciliation per month** | A shortfall could grow for thirty days before anybody sees it | Compare the money held with the money owed every day, and name a person who acts on a difference |
| **Payout before the documents are checked** | Criminal money would leave before we know who the shop is. The gate must stand where the money leaves | Credit sales to a held account, and let the payout service refuse every merchant whose state isn't `approved` |
| **A balance column that is updated** | It stores a conclusion without evidence. A crash, a repeated message or two servers can change it, and nobody can explain it | An append-only ledger with balanced transactions and an idempotency key |
| **"As safe as in a bank"** | The customer has a claim on us and not on a bank, and deposit insurance normally doesn't cover it. The sentence misleads | Say who owes the money and how it is protected, after a legal check |

"I would solve the licence first, because it decides who holds the money, and the other answers depend on that."

Also right: all customer money lies at one bank, so its failure stops everything; no list of suspicious patterns and no comparison with sanctions lists; no plan for returning the money if the company closes.

**Marking:** 1 pt per reason with a change that fits, up to 6. Half a point for a reason without a change. Without the licence, the maximum is 4.

**Read again:** G4.4 (sections 4, 7, 8 and 9), G4.5 (sections 7 and 10), G2.5 (sections 5, 7 and 8), G3.4 (section 8), G14.1 (section 1).

---

## Grading reminders

- Less than 9 points in B2: post all examples of G2.2, G2.3 and G2.5 again without looking, then repeat section B.
- If most lost points are in A3, A4 and C4, the missing piece is the difference between a debt of a bank, its reserves and its capital. Read G1.5 and G1.6 again, one after the other.
- Say A3 and C5 aloud as well. In an interview, you will explain them at a whiteboard.
