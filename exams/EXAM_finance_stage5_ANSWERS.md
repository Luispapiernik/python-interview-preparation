# Finance Stage 5 Exam — Institution Thinker: Answer Key

**How to use this key.** Finish the whole exam first. Then compare each answer with the model and give yourself the points of the "Marking" line, one part at a time, only for what you wrote or said. Half points are allowed. Account names may differ from the model. The class of the account, the side and the amount may not. A table that doesn't balance gets no points. If the right answer is "no entry", it needs the reason.

---

## Section A — Companies and their economics (21 pts)

### A1 — One sale, three designs

**1. The entries.** (a) Books of the provider that owes the shop:

| Account | Debit | Credit |
|---|---|---|
| Due from acquirer or network (asset) | 245.20 | |
| Interchange and network fees (expense) | 4.80 | |
| Payable to merchants: Café Luna (liability) | | 242.45 |
| Processing fees (income) | | 7.55 |

(b) Books of the partner bank, after the settlement:

| Account | Debit | Credit |
|---|---|---|
| Account at the settlement bank (asset) | 245.20 | |
| FBO account for merchants (liability) | | 242.45 |
| Payable to the provider (liability) | | 2.75 |

Books of the provider in (b). The 242.45 don't appear, because the provider doesn't owe them:

| Account | Debit | Credit |
|---|---|---|
| Due from the partner bank (asset) | 2.75 | |
| Net fees (income) | | 2.75 |

(c) Books of the provider, payment from the balance:

| Account | Debit | Credit |
|---|---|---|
| Customer balance: Beat (liability) | 250.00 | |
| Customer balance: Café Luna (liability) | | 242.45 |
| Transaction revenue (income) | | 7.55 |

No asset changes in (c). Money leaves the provider's bank only when the shop withdraws.

**2. Friday evening.** In (a) the shop is a creditor of the provider. Whether the money is kept apart from the provider's own depends on licence and contract. In (b) it has a share of an account at a bank that still exists. But the bank knows only the total. The list of owners is the provider's, and it must be secured and compared before anybody is paid. That can take months.

The shop may not ask Beat again. The provider received the money as agent of the shop, so Beat's debt was paid at that moment.

**3. The dispute.** The reserve covers 60.00. The provider pays the other 190.00. If the provider has failed too, the acquirer above it pays, for example the sponsor bank. If the provider is itself the bank and scheme member, there is nobody above it in the chain.

**Marking:** entries (a) 1, (b) 1, (c) 0.5; claims and the missing list 1; no second payment, with the word agent 0.5; 190.00 and the acquirer 1.

**Read again:** G13.11, G13.2.

### A2 — Three sentences with a label

**1.**

- *Stripe:* its role depends on the country. In the EEA, the United Kingdom and Switzerland a Stripe entity is the acquirer. In the United States Stripe is a payment facilitator under several acquirers, and one of them is its own limited-purpose bank.
- *Wise:* it is a payment or e-money institution, not a bank. It owes the balances and must protect the money, but it may not lend it. In July 2026 the American supervisor refused its application for a trust bank.
- *Adyen:* the two rates are documented. The reason isn't. Discounts for large merchants are an inference. A second inferred reason is the part of the volume that Adyen doesn't acquire itself.

**2.** 1.20 ÷ 1.50 = 0.80. Net revenue per unit of volume fell by **20%**. That is arithmetic from reported numbers. The reason, such as larger customers or lower prices, is *inferred* until a source supports it.

**3.** Website for the claims and the names of products. **Terms of service** for the legal entity in *my* country. With this exact name to the **register**, because a register knows legal entities and not brands. Then the **annual report** for risks, customers' money and the revenue note. A website proves neither a licence nor who holds the money.

**Marking:** one correction each 0.5; −20% and the label 0.75; order with the reason 0.75.

**Read again:** G13.1, G13.2, G13.4, G13.9.

### A3 — The café under the microscope

**1.** One payment of CHF 12.00:

```text
 fee            12.00 × 1.40 %            0.1680
 interchange    12.00 × 0.30 %           −0.0360
 scheme         12.00 × 0.10 % + 0.02    −0.0320
 processing                              −0.0300
 losses         12.00 × 0.06 %           −0.0072
 left                                     0.0628   =  52 basis points
```

The part that grows with the amount leaves 1.40 − 0.46 = 0.94%. The fixed costs are 0.05. So a payment earns money from 0.05 ÷ 0.0094 = **CHF 5.32**. Below that each coffee loses money. A fixed fee of 0.05 per payment would repair it, and the café would notice it.

**2.** 900 × 0.0628 = 56.52, minus 14.00 = **CHF 42.52** a month. Payback 510 ÷ 42.52 = **12.0 months**. With a churn of 4% the average life is 1 ÷ 0.04 = 25 months, so the lifetime value is 25 × 42.52 = **CHF 1,063**.

**3.** "No. Losses arrive months after the sale. This month's losses belong to the old, small volume, and we divide them by the new, large one. Half of 0.06% is exactly what we'd see if nothing had improved. Measure by the month of *sale*." In addition, a loss costs the whole amount, and income is only a margin: one lost sale of CHF 100 needs 100 ÷ 0.0052, about CHF 19,000 of good sales.

**Marking:** 0.0628, 52 basis points and 5.32 1.5; contribution, payback and lifetime value 1.5; cohort by month of sale 1.

**Read again:** G20.1.

### A4 — The advance that is never late

**1.** 12% of 950 is 114.00 a day. 17,100 ÷ 114 = **150 days**. The factor rate is 17,100 ÷ 15,000 = **1.14**. If sales double, the café is finished after 75 days and pays the same 2,100. The same price for half the time means that the yearly rate about doubles.

**2.** Books of Acme Pay, first day:

| Account | Debit | Credit |
|---|---|---|
| `advance:cafe-luna` (asset) | 17,100.00 | |
| `bank:operating` (asset) | | 15,000.00 |
| `unearned:advance-fees` (liability) | | 2,100.00 |

Books of Acme Pay, one day of repayment:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` (liability) | 114.00 | |
| `advance:cafe-luna` (asset) | | 114.00 |

And the earned part, 114 × 2,100 ÷ 17,100:

| Account | Debit | Credit |
|---|---|---|
| `unearned:advance-fees` (liability) | 14.00 | |
| `income:advance-fees` (income) | | 14.00 |

The 114.00 were customers' money and now belong to Acme. They must move from the customer account to Acme's own account.

**3.** A buyer of future sales carries the risk that the sales don't come. A fixed debit that ignores the sales looks like a loan, with other licences, limits on interest and duties to inform. The percentage must follow the real sales of each day. A lawyer in the country must confirm the classification.

**4.** An advance has no due dates, so Acme watches the pace. A slow fall points to weak business, and the repayments simply take longer. A sudden stop means that the café is closed or sells through **another acquirer** and keeps the whole amount. It needs a call on the same day. If the café is closed, chargebacks may hit Acme as well, so both exposures belong in one limit.

**Marking:** 150 days, 1.14, rate rises 1; entries and the transfer between accounts 1.5; purchase or loan 0.75; sudden stop 0.75.

**Read again:** G20.8.

### A5 — Five francs of margin, and nine million users

**1.** 500 × 148.50 = KES 74,250. The refill costs 74,250 ÷ 149.70 = CHF 495.99.

Books of Acme Pay, CHF ledger, pay-in:

| Account | Debit | Credit |
|---|---|---|
| Due from card acquirer (asset) | 497.50 | |
| Pay-in costs (expense) | 5.00 | |
| Fee income (income) | | 2.50 |
| FX position, CHF | | 500.00 |

KES ledger, the promise:

| Account | Debit | Credit |
|---|---|---|
| FX position, KES | 74,250 | |
| Transfers to be paid out (liability) | | 74,250 |

KES ledger, the payout:

| Account | Debit | Credit |
|---|---|---|
| Transfers to be paid out (liability) | 74,250 | |
| Payout costs (expense) | 120 | |
| Prefunded balance at the partner (asset) | | 74,370 |

CHF ledger, the refill:

| Account | Debit | Credit |
|---|---|---|
| FX position, CHF | 495.99 | |
| Bank account CHF (asset) | | 495.99 |

KES ledger, the refill:

| Account | Debit | Credit |
|---|---|---|
| Prefunded balance at the partner (asset) | 74,250 | |
| FX position, KES | | 74,250 |

The KES position is zero. The CHF position keeps 500.00 − 495.99 = 4.01, the income from the exchange.

**2.** By card: 2.50 + 4.01 − 5.00 − 0.80 = **CHF 0.71**. By bank transfer: 2.50 + 4.01 − 0.10 − 0.80 = **CHF 5.61**, nearly eight times as much. Fraud and support must still be paid from it. So the way in decides. Give a better price for bank transfers, and calculate for each corridor whether a customer who pays by card ever pays back the advertising.

**3.** Each user of the small network reaches 10 instead of 1 million: a factor of **10**. Each user of the large one gets 10 ÷ 9 = **1.11**. The small one will ask. The large one loses an advantage, so it often connects only when a law demands it.

**Marking:** five entries in two ledgers 2.5; both margins and the conclusion 1.5; two factors and the reason for a law 1.

**Read again:** G20.5, G13.9, G20.10.

---

## Section B — Inside the bank (21 pts)

### B1 — Three nights that nobody reopens

**1.** By value date:

| Balance | Nights | Balance × nights |
|---|---|---|
| 20,000 | 1 to 10 June: 10 | 200,000 |
| 15,000 | 11 to 15 June: 5 | 75,000 |
| 23,000 | 16 to 30 June: 15 | 345,000 |
| | **30** | **620,000** |

620,000 × 1.50% ÷ 365 = 25.479, so **CHF 25.48**.

**2.** The rule: tonight's accrual = correct total up to today − what has been posted. Until the 18th the bank knew 200,000 + 8 × 15,000 = 320,000, which gives 13.15. On the 19th the total by value date is 200,000 + 75,000 + 4 × 23,000 = 367,000, which gives 15.08. The bank accrues **CHF 1.93**. A normal night on 23,000 brings 0.95. The rest is the interest on 8,000 for the nights of the 16th, 17th and 18th.

**3.** Books of Bank A, an ordinary night, for example the first one:

| Account | Debit | Credit |
|---|---|---|
| `expense:interest` (expense) | 0.82 | |
| `interest-payable:beat` (liability) | | 0.82 |

Books of Bank A, 30 June:

| Account | Debit | Credit |
|---|---|---|
| `interest-payable:beat` (liability) | 25.48 | |
| `deposit:beat:savings` (liability) | | 25.48 |

The payment has the value date **1 July**. Otherwise it would earn interest for the night that it pays for.

**4.** A key per account and business date. The second run finds the posting and skips the account. The date is a parameter and never the server's clock.

**Marking:** 25.48 with the nights 1; 1.93 and the rule 1.25; both entries and 1 July 1.25; key per account and day 0.5.

**Read again:** G16.2.

### B2 — A counter that must be able to jump

**1.** The monthly rate is 1%.

| Instalment | Interest | Principal | Still owed |
|---|---|---|---|
| 1,020.07 on 1 February | 30.00 | 990.07 | 2,009.93 |
| 1,020.07 on 1 March | 20.10 | 999.97 | 1,009.96 |

Of the 600.00, 20.10 cover the interest and 579.90 the principal. The debt is now 2,009.93 − 579.90 = 1,430.03. From the second instalment, 420.07 stay open. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:beat` (liability) | 600.00 | |
| `interest-receivable:beat` (asset) | | 20.10 |
| `loan:beat` (asset) | | 579.90 |

An instalment is never income. The interest became income day by day.

**2.** The oldest instalment that isn't fully paid is that of 1 March: **35 days**. Allowance: 1,430.03 × 20% × 60% = **171.60**. Before: 1,430.03 × 2% × 60% = 17.16. Only the change is booked. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `expense:credit-losses` (expense) | 154.44 | |
| `allowance:credit-losses` (asset with a credit balance) | | 154.44 |

No money moves.

**3.** With the found payment, the March instalment has been complete since 1 April. The oldest open one is that of 1 April: **4 days**. The debt is 1,009.96 and the allowance 1,009.96 × 2% × 60% = **12.12**.

A counter that grows by one each night can't jump from 35 to 4. The state must be calculated from schedule, payments and a date. Each payment also needs the date on which it was **recorded**. Then the bank can still show what it knew on 5 April, when it perhaps sent a reminder.

**Marking:** split and entry 1.5; 35 days, 171.60 and the entry 1.75; 4 days, 12.12, calculation instead of a counter, second date 1.75.

**Read again:** G16.5.

### B3 — Silence on the instant rail

**1.** The hub knows that the order was sent, and nothing about the result: the state is *unknown*. The core shows a hold of 8,000.00 on the café's account and **no entry**. Answer: "No. The first order may have been executed. A second one over another rail can pay twice. We ask the rail for the state, under the same reference." Changing the rail is allowed only when it is certain that nothing was sent.

**2.** Books of Bank A, at 15:31. The hold ends in the same step:

| Account | Debit | Credit |
|---|---|---|
| `deposit:cafe-luna` (liability) | 8,000.00 | |
| `bank:central-bank` (asset) | | 8,000.00 |

By batch, the first entry would have been a debit of `deposit:cafe-luna` and a credit of `transfer:in-transit` (liability), at acceptance. The banks settle hours later, and the customer must not spend the money in the meantime. So the rail determines the entries.

**3.** Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` (asset) | 950.00 | |
| `suspense:receipts` (liability) | | 950.00 |

Then the bank returns the payment with a reason code, or credits another account of the customer if rules and evidence allow it. The item has an owner and an age.

**4.** "File received" speaks about the transport. Signatures, funds, format or closed accounts can still stop payments. The status report says which orders were accepted. The debit is certain when the statement shows it, and even then a payment can come back.

**Marking:** unknown, hold, no second rail 1.25; entry and the batch entry with reason 1.25; suspense and return 1; transport against execution 0.5.

**Read again:** G16.4, G16.9.

### B4 — Two cores and one bank

**1.** Books of Bank A, old core:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` (liability) | 4,200.00 | |
| `interest-payable:ana` (liability) | 3.15 | |
| `migration:new-core` (liability) | | 4,203.15 |

Books of Bank A, new core, same business date:

| Account | Debit | Credit |
|---|---|---|
| `migration:old-core` (asset) | 4,203.15 | |
| `deposit:ana` (liability) | | 4,200.00 |
| `interest-payable:ana` (liability) | | 3.15 |

The hold has no entry, because it isn't a movement. It must be carried over as data. Otherwise Ana could spend CHF 150.00 twice.

**2.** Books of Bank A, new core:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` (liability) | 75.00 | |
| `migration:old-core` (asset) | | 75.00 |

Books of Bank A, old core:

| Account | Debit | Credit |
|---|---|---|
| `migration:new-core` (liability) | 75.00 | |
| `deposit:beat` (liability) | | 75.00 |

In the evening the two migration accounts must be equal and opposite: both show 4,203.15 − 75.00 = **4,128.15**. A difference is a payment that only one core has booked, or an account that was loaded twice.

**3.** 540,000 ÷ 60 = 9,000 seconds = **2.5 hours**. Going back is cheap until the first real transaction in the new core. After it, going back is a second migration in the other direction.

**4.** Accrued interest, holds, blocks, limits, standing orders, terms, payments in progress. Any three. A good criterion is a number that was written down before, for example "0 accounts with a difference in balance, accrued interest, status or hold". "We feel confident" isn't one.

**Marking:** two entries for the move 1.25; hold as data 0.5; two entries and 4,128.15 1.75; 2.5 hours and the point of return 0.75; three things and a criterion 0.75.

**Read again:** G16.8.

### B5 — A weekend is part of the formula

**1.** Everything that flows out until the next refill, plus the buffer, minus the balance:

40,000 + 90,000 + 70,000 + 25,000 + 60,000 − 110,000 = **CHF 175,000**.

**2.** The next refill arrives on Tuesday at 11:00:

40,000 + 90,000 + 70,000 + 80,000 + 25,000 + 60,000 − 110,000 = **CHF 255,000**.

**3.** The money in the customer account belongs to other customers. Prefunding pays in advance, and the balance at the partner usually isn't protected. So the risk must stay with Acme's own money or a credit line. The order must leave before the bank's cut-off today. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:prefunding` (asset) | 255,000.00 | |
| `bank:operating` (asset) | | 255,000.00 |

**Marking:** 175,000 1; 255,000 0.75; own money with reason 0.75; entry 0.5.

**Read again:** G16.6, G22.10.

---

## Section C — Customers' money, licence and capital (22 pts)

### C1 — The check on Wednesday morning

**1.**

| | CHF |
|---|---|
| Wallets | 2,310,000 |
| Merchants, only positive balances | 652,000 |
| Payouts in transit | 85,000 |
| Unidentified receipts | 3,000 |
| **Requirement** | **3,050,000** |
| Bank A + Bank B, by statement | 2,990,000 |
| **Difference** | **60,000** |
| Named: batch in the own account | 46,000 |
| **Unexplained** | **14,000** |

The negative balance counts as zero. One merchant's debt never pays another customer's claim. Whoever nets it gets 48,000 and hides 12,000 of the gap.

**2.** Two different movements. Books of Acme Pay, customers' money goes to its place:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` (asset) | 46,000.00 | |
| `bank:operating` (asset) | | 46,000.00 |

Books of Acme Pay, own money fills the unexplained gap, today and before the search for the cause:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` (asset) | 14,000.00 | |
| `bank:operating` (asset) | | 14,000.00 |

The batch arrived on Tuesday. The limit is the end of the next business day, so **the end of Wednesday, today**.

**3.** The acquirer pays into the *customer* account. Acme takes its 920 out afterwards. If somebody forgets this transfer, only Acme's own fee is in the wrong place.

**4.** Thursday proves nothing: without the statement the check has **failed**. Yesterday's balance isn't a substitute, because it hides today's changes. Compliance is informed. Friday's green result proves that the banks held at least what our ledger says we owe, at that moment. It doesn't prove that the claims are right. If a bug credited a wallet too little, requirement and reality are wrong together. Bank reconciliation, ledger invariants and complaints find that.

**Marking:** requirement with the negative balance, 60,000 and 14,000 1.75; two entries and the deadline 1.75; receive into the customer account 0.5; both days 1.

**Read again:** G16.7.

### C2 — The same accounts, three results

**1.** In thousands of francs.

(a) One estate: (4,400 + 500 + 300 − 150) ÷ (5,000 + 1,500) = 5,050 ÷ 6,500 = **77.7%** for everybody.

(b) Ring only:

```text
 pool            (4,400 − 50) ÷ 5,000                    =  87.0 %   paid from the pool
 still missing   5,000 − 4,350                           =  650      ordinary claim
 free estate     (500 + 300 − 100) ÷ (1,500 + 650)       =  700 ÷ 2,150  =  32.6 %
 customers       (4,350 + 650 × 700 ÷ 2,150) ÷ 5,000     =  4,561.6 ÷ 5,000  =  91.2 %
 others                                                     32.6 %
```

(c) Filled up: of the free 700, the shortfall of 600 and the cost of 50 go to the pool. Customers get **100%**. The others share 50 of 1,500, which is **3.3%**.

**2.** World (c). The court saw no trust, but customers have priority for the pool, and a sum equal to what should have been protected is added from the company's other assets.

**3.** The free assets are again 700, much less than the hole. All of them go to the pool:

(400 − 50 + 700) ÷ 5,000 = 1,050 ÷ 5,000 = **21.0%**. The other creditors get nothing.

Even the best law only distributes what exists. The daily check decides *how much* is there, and the law decides *who carries the rest*.

**4.** Against Acme, not against Bank A. Acme still owes the full balance and has only a claim in the bankruptcy of the bank. Protection: several banks with a limit for each, or deposit insurance that looks through to identified clients where the law provides it.

**Marking:** (a) 0.75, (b) 1.5, (c) 1; ipagoo 0.5; 21.0% and the check 0.75; claim on Acme and one protection 0.5.

**Read again:** G18.9.

### C3 — Existence and ownership

**1.**

| Line | Report |
|---|---|
| Bank A | 60,000 are missing for the customers whose money should be there |
| Bank B | 25,000 more than our ledger knows. Money of somebody, still to be explained |
| Trustee | The amount agrees, and the **existence is unproven**: 250,000 rest on a letter |

"35,000 missing" nets the surplus at Bank B against the gap at Bank A. The surplus can't simply be used for the customers of the other pool. And the summary says nothing about the 250,000, the largest open question.

**2.** The trustee line resembles Wirecard. The broken question is **existence**: is the asset there? Bank A and Bank B resemble Synapse. The questions are **ownership and completeness**: whose is it, and is it enough?

**3.** Existence: a statement fetched by ourselves directly from the holder, a cash test that moves a part of the money to our own bank, profit compared with cash received. Ownership: reconciliation per bank and never only in total, a location for each customer balance, a daily export of the owner list to an independent party. Two of each are enough.

A trial balance compares debits with credits. Both sides of an entry come from the same information. If the information is false, the books are false and balance perfectly.

**4.** "He is accused of fraud. The prosecution has asked for a prison sentence, he denies the accusations, and the judgment is announced for January 2027." Until a final judgment, "accused" is the correct word. What courts have decided is something else: the accounts of 2017 and 2018 were declared void in Munich in 2022 (not final at that time), and the author of false confirmation letters was convicted in Singapore.

**Marking:** three lines and the wrong total 1.25; assignment with the questions 1; four controls and the trial balance 1.25; accused 0.5.

**Read again:** G20.11.

### C4 — The ratios of Bank S

**1.** RWA = 300 × 30% + 150 + 10 + 30 = 90 + 190 = **280**. The total of the balance sheet is 560.

- CET1 ratio: 35 ÷ 280 = **12.5%**. Leverage ratio: 35 ÷ 560 = **6.3%** (6.25%).
- Outflows: 380 × 5% + 60 × 10% + 50 × 100% = 19 + 6 + 50 = 75. Minus inflows of 10 = 65. LCR = (60 + 40) ÷ 65 = **153.8%**.

**2.** Liquid assets fall by 50, and the expected outflow falls by 50 as well: 50 ÷ (25 − 10) = **333.3%**. The LCR rises. The rule assumes that this deposit leaves completely, so the bank must keep all of it liquid and can't lend any of it. A deposit that brings nothing gets no interest.

**3.** Books of Bank S:

| Account | Debit | Credit |
|---|---|---|
| Credit losses (expense) | 10 | |
| Allowance for loans to companies (reduces the asset) | | 10 |

Equity is 25. The loans now count with 140, so RWA are 270. CET1 ratio = 25 ÷ 270 = **9.3%**. (25 ÷ 280 = 8.9% is accepted if you say that you left the RWA unchanged.) **No money moves.**

**4.** A loss is new information about old money, and it needs capital that absorbs it. A run is a movement of money, and it needs assets that can be paid out at once.

**Marking:** three ratios 1.5; LCR and the price of the deposit 1; entry, 9.3%, no movement 1; last answer 0.5.

**Read again:** G18.11.

### C5 — Rent the licence, or own it

**1.** 480 ÷ 12 = EUR 40 million a month.

```text
 own funds     4 % × 5 m + 2.5 % × 5 m + 1 % × 30 m
               200,000 + 125,000 + 300,000              =    625,000
 own licence   900,000 + 0.02 % × 480 m + 10 % × 625,000
               900,000 + 96,000 + 62,500                =  1,058,500
 sponsor       100,000 + 0.15 % × 480 m
               100,000 + 720,000                        =    820,000
```

By cost alone, stay with the sponsor: it is EUR 238,500 a year cheaper. The difference shrinks with the volume, so calculate again each year.

**2.** Dependence: a letter from the sponsor, or from its supervisor, can end the product. Features and speed that the sponsor doesn't allow. Also accepted: access to payment systems, trust of large customers.

**3.** In the balance sheet of the **sponsor**. Acme shows only its fees, its costs and its claims or debts towards the sponsor. If Acme's own balance sheet shows a debt to customers, Acme is doing something that needs its own licence.

**4.** Four of these: Who owes the customer, by legal name? Whose ledger decides, and how often are the ledgers compared? Who checks customers and reports suspicions? How long is the notice, and may we take customers with us? Who owns card numbers, account numbers and tokens? What happens to payouts if a platform in between is insolvent? The field: the **legal issuer** (debtor) of each account, with the date from which it is valid.

**Marking:** own funds 0.75, costs and recommendation 1; two reasons 0.5; debt at the sponsor 0.75; four questions and the field 1.

**Read again:** G18.10, G20.6.

---

## Section D — Rules as systems (18 pts)

### D1 — A public list and a secret alert

**1.** 09:20: a precaution. The outgoing payments of Beat are stopped. No entry, because no debt has changed. 09:50, after the confirmation, books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Owed to wallet customers: Beat (liability) | 1,300.00 | |
| Blocked assets, by order of law (liability) | | 1,300.00 |

It is still Beat's money. Acme only may not pay it out, and it reports the case to the authority. The separate account stops a normal payout.

**2.** None. An alert is information. Only a decision such as a hold or a freeze changes something. For *Beat*, the listing is public, so he may normally be told that a sanction applies, with a text that legal has approved. For *Ana*, nobody may reveal that a case exists. Support sees a neutral status and gives a neutral text. The reason stays in the case system.

**3.** Full: 2,000,000 × 50,000 = **100 billion** comparisons. Delta: 2,000,000 × 40 = **80 million**, which is 1,250 times less. A customer who was clean yesterday can be listed today, so every change of the list must meet all existing customers.

**4.** A change on either side of the cleared pair: the entry gets a new alias or birth date, or the customer's name, country or document changes. The clearance is bound to the content of both sides and never to the name alone.

**Marking:** both times, entry, owner 1.5; no entry and two texts 1; both numbers and the reason 1; clearance of a pair 0.5.

**Read again:** G18.3, G18.4.

### D2 — One amount, three truths

**1.** Books of Acme Pay, (a) a thief. Beat owes nothing for the loan and gets his 900 back:

| Account | Debit | Credit |
|---|---|---|
| Fraud losses (expense) | 2,900 | |
| Loans to customers: Beat (asset) | | 2,000 |
| Owed to wallet customers: Beat (liability) | | 900 |

Books of Acme Pay, (b) Beat never intended to repay. The 900 were his own money, so only the loan is lost:

| Account | Debit | Credit |
|---|---|---|
| Credit losses (expense) | 2,000 | |
| Loans to customers: Beat (asset) | | 2,000 |

In (a), the 900 came out of customers' money, and Acme owes them to Beat again. So on the same day it moves 900 of its own money to the customer account. In (b), the internal classification should mark it as **first-party fraud**, reviewed by a person.

(c) **No entry.** Beat ordered the payment. The loan still exists, and he still owes 2,000.

**2.** The account decides which team explains the loss, which control is improved, and which model learns from the case. First-party fraud in "credit losses" teaches the credit model something wrong, and the fraud model never sees it.

**3.** By the end of the next business day: **Monday**, if it isn't a holiday. Carelessness is no reason to wait. The provider refunds first, and claims the money afterwards with evidence. The only reason to wait is a reasonable suspicion that *Beat himself* commits fraud, reported to the authority in writing. This is PSD2, the law that applies in December 2026. The PSR, approved by the European Parliament on 15 December 2026 and not yet in application, changes this point: with a suspicion of fraud *or gross negligence*, the provider will have 15 business days to refund or to explain its refusal.

**4.** A neutral text, for example "Your payment is under review." As soon as one secret reason is among the deciding ones, the whole answer is neutral. The warning comes *before*, and always: everybody with a new phone and a new payee sees the question "Did somebody call you and ask you to send this money?" It depends only on facts that the customer knows.

**Marking:** two entries and "no entry" 1.75; who learns 0.5; Monday and refund first 1; neutral text and the open question 0.75.

**Read again:** G18.5, G18.6, G18.13.

### D3 — The limit that costs least

**1.** Total cost = missed frauds + 5.00 × blocked good payments:

| Limit | Missed | Errors | Total |
|---|---|---|---|
| 0.4 | 300 | 3,000 | 3,300 |
| **0.6** | 1,100 | 900 | **2,000** |
| 0.8 | 4,200 | 200 | 4,400 |

Block from **0.6**. Between 0.4 and 0.6 use a *challenge*, not a block. A good customer passes it in seconds, and it still stops some of the additional frauds.

**2.** 6 × 35 = 210 cases a day. The queue grows by **80 a day**, and customers wait longer and longer. The review capacity is a parameter of the policy: send fewer cases by ranking and by challenges, or hire people. The limit must not silently follow the queue without a decision about the risk.

**3.** The small payment to a known payee is allowed and marked for later scoring. The first payment to a new payee is held or refused, because that is the usual pattern of fraud. Both answers are decided in advance. Otherwise an attacker will make the engine slow on purpose. The payment service writes the decision row itself, marked as `degraded`.

**4.**

- Fraud is reported weeks later. Many frauds of last month still look like good payments. Remedy: train on months whose labels are complete.
- Blocked payments have no outcome. The data show only what the old model let pass. Remedy: a small random control group that is allowed within limits.

**Marking:** three totals, 0.6 and the challenge 1.5; 80 a day and the solution 0.75; two answers 0.75; two reasons with remedies 1.

**Read again:** G22.8.

### D4 — Evidence, exit, erasure

**1.** One row of the matrix, for example:

| Field | Content |
|---|---|
| Objective | No reported unauthorised payment is without a refund at 16:00 on the next business day |
| Control | At 09:00 and 14:00 a job lists all reported cases without a refund and opens a task for each |
| Population | All reports of unauthorised payments, from every channel, on all business days of the calendar |
| Evidence | Case with the time of the first contact, refund entry, result of each run, version of the rule |
| Reaction | Alarm if a run is missing; escalation at 14:00; a late refund is an incident with cause and effect |

The internal limit lies before the legal one, so there is time to repair. The auditor's list comes from the *reports*, for example from the contact system. A case that nobody refunded isn't in the table of refunds, so the list would look complete.

**2.** 30 + 100 + 40 + 50 = 220 days. The gap is 220 − 120 = **100 days**. Cures: a longer notice period, a second processor that is already connected, or steps prepared in advance. Only the **second processor with a share of the traffic** also helps on the evening of an outage. A service credit is a discount on the fee. The damage and the duty towards customers and the supervisor stay with Acme.

**3.**

- *Balance:* first pay the CHF 8.20. Acme owes it, so it must know to whom. The account is closed on the day on which the balance is zero and no payment is open: **18 March 2027**, and not the date of her message. If Ana doesn't answer, minimal data stay under the rules for dormant balances.
- *Marketing profile:* delete now.
- *Passport copy:* keep with restricted access until **18 March 2032**, five years after closure. The job deletes it on the day after.
- *Vouchers and entries of 2027:* until **31 December 2037**. Vouchers of earlier years go earlier. The ledger holds only a random id. When the link to the person is erased, the entries stay and the books still balance.
- *Hash:* "No. There are so few possible phone numbers that all of them can be tried in seconds. A hash is a pseudonym at best."

Tell Ana which data are kept, why, and until when.

**Marking:** row 1.5, source of the population 0.5; 100 days 0.5, cures 0.75, service credit 0.5; balance and the date of closure 0.5, three clocks 1.25, hash 0.5.

**Read again:** G18.12, G18.8, G18.7.

---

## Section E — When it breaks (18 pts)

### E1 — The file that went out twice

**1.** First stop our own outgoing payments with the prepared switch. Second, call Bank A to stop the file that is already there. Search for the cause later. The alarms were silent because every component did what it was told. The scope comes from the **bank's statement**: our own table contains only what we *believe* we sent. The sum of the duplicates must equal the difference between ledger and bank.

**2.** Books of Acme Pay, own money covers the customers:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` (asset) | 48,000.00 | |
| `bank:operating` (asset) | | 48,000.00 |

Books of Acme Pay, the duplicates become claims against the recipients:

| Account | Debit | Credit |
|---|---|---|
| `receivable:recall` (asset) | 48,000.00 | |
| `bank:customer-funds` (asset) | | 48,000.00 |

The first can't wait, because the second execution took money of *other* customers, and their claims must be covered at all times. The second can't wait, because the money has really left. That is a fact, even if nobody knows who pays in the end.

**3.** Books of Acme Pay, after six weeks:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` (asset) | 36,500.00 | |
| `merchant:<id>`, several merchants (liability) | 8,300.00 | |
| `expense:operating-losses` (expense) | 3,200.00 | |
| `receivable:recall` (asset) | | 48,000.00 |

Own money that goes back is 36,500.00 + 8,300.00 = **44,800.00**:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` (asset) | 44,800.00 | |
| `bank:customer-funds` (asset) | | 44,800.00 |

Check: 48,000.00 − 44,800.00 = 3,200.00, the loss. The incident is closed when `receivable:recall` is zero, not when the program is repaired.

**4.** For example: "This morning we paid you your payout twice, because of an error on our side. The second payment of CHF 310.00 doesn't belong to you, so please don't spend it. You can do nothing, and we'll deduct it from your payouts from Thursday on, or you can send it back with the reference R-55. Your sales and all other payouts are correct." It says what happened, how much, what to do, and what isn't affected.

**5.** The derived **file number** is strongest. The bank recognises the second file, so this error becomes impossible. It has one hole: a rebuilt file with a slightly different content gets a different number. So add a unique key that binds each payout to one file for ever. The check every five minutes doesn't prevent it, but it makes the damage smaller. "More care" changes nothing and is deleted from the list.

**Marking:** two actions, silence, scope 1.25; two entries with reasons 1.5; result, 44,800.00 and the end of the incident 1.75; message 0.75; order with reasons 0.75.

**Read again:** G22.11.

### E2 — The bank confirms the total, not the owners

**1.** A replica copies every change, also a wrong command, within milliseconds. It protects against a dead machine. Against a deletion you need a backup with a log, kept where production can't delete it.

**2.** The statement knows the top-up, the payout and the 9.00. It doesn't know the two transfers inside the app.

| | Bank A | Ana | Beat | Café Luna |
|---|---|---|---|---|
| Restored, 09:20 | 900.00 | 400.00 | 200.00 | 300.00 |
| After the statement | 791.00 | 550.00 | 200.00 | 50.00 |
| Correct | 791.00 | 470.00 | 250.00 | 80.00 |
| Error after step 1 | 0.00 | +80.00 | −50.00 | −30.00 |

All three customers are wrong. The errors add up to zero, so the trial balance is perfect and the bank account agrees with the statement.

**3.** Acme's own **journal** of accepted events, kept in another system and account. Nobody outside has seen the internal transfers. The original keys matter because the sources overlap: bank and journal both know payout 55. With the same key it is booked once, whichever source comes first. The key also stops a client that repeats its old request.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `suspense:payments` (asset) | 9.00 | |
| `bank:customer-funds` (asset) | | 9.00 |

If it turns out to be a bank fee, it is Acme's cost, and own money refills the customer account.

**4.** Set payouts that the restored database shows as `created` or `sending` to `unknown`, because they may have been executed in the gap. Reconcile, jump the number ranges, then open in stages: reading of balances, incoming money, transfers inside, **payouts last**. Money that has left can't be called back reliably. Reconcile again after one and after three days.

**Marking:** replicas 0.5; both rows of balances and the reason 1.75; journal, keys, entry 1.25; order 0.5.

**Read again:** G22.7.

### E3 — Five thousand promises

**1.** Nothing in the ledger, only a pending event with block and position. The end of the chain can still be replaced, and then the payment is gone. Acme books when the payment is **final** under its rule for this network, and it needs a way back from "included" to "dropped".

**2.** 5,000 × 0.997 = 4,985. Fee: 5,000 × 0.60% = 30. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Receivable from conversion partner (asset) | 4,985 | |
| Conversion cost (expense) | 15 | |
| Payable to merchants: Café Luna (liability) | | 4,970 |
| Fee income (income) | | 30 |

The **issuer books nothing**. It owes the same total, now to another holder.

**3.** Arbitrage needs three things: redemption at the issuer is open *now*, a trader has the money ready, and the trader believes that the issuer can pay in full. At the weekend the first one fails, because the banks are closed. So 0.96 doesn't prove a hole in the reserve. But Acme's automatic conversion should stop when the price leaves its band.

**4.** Acme would become a **custodian**, with an authorisation where the law demands one, keys to protect, and a register that is reconciled with the chain. A second, independent system must decode the raw transaction and compare it with the original order. Several signers don't help if all of them see the same false screen, as the theft at Bybit showed.

The token is a claim on a private issuer. A tokenised deposit is an ordinary claim on her commercial bank, recorded on a shared ledger. The technology may be the same. The debtor isn't.

**Marking:** pending and final 0.75; entry and "nothing" at the issuer 1.25; conditions and the weekend 0.75; custody, independent decoding, debtor 1.25.

**Read again:** G21.1, G21.2, G21.3, G21.4.

### E4 — Four sentences before Christmas

| Sentence | Failure | Demand |
|---|---|---|
| Two copies in zone A, one in B | The majority fits into zone A. A payment can be confirmed by these two only. If zone A is lost, so is a confirmed payment, and the single copy in B can't go on | One copy in each of three zones, with the majority confirming. Test: remove a zone at noon, and every confirmation that a client received must be in the ledger exactly once |
| 20 per second, equal merchants | The average says nothing (see below), and equal merchants hide the **hot row**: half of all sales may belong to one merchant | Test at the worst minute with one merchant at 50%, a slow partner and one zone switched off. A limit for every queue and a deadline for every request. Afterwards check the books |
| Sums equal for a month, old books off | The old books never knew the split. If the *sum* is right, *pending* can still be too small, and merchants withdraw money that isn't payable yet. Without the old books there is no way back | An independent check of *pending* from the unreleased sales. Switch in small groups, with exactly one leader per merchant, and only after the new books have booked the last event of this merchant. Keep feeding the old books for a full month |
| No alarm for reconciliation | Nobody notices when it stops. Money can disappear for weeks behind a green dashboard | A heartbeat: "I ran, I read 48,211 lines, the total wasn't zero", and an alarm when it is missing |

The worst minute:

```text
 average day     73,000,000 / 365           =  200,000 payments
 peak day        × 3                        =  600,000
 peak hour       15 %                       =   90,000   =  25 per second
 worst minute    × 2.5                      =  62.5 per second
 reserve         × 2                        =  125 per second
```

The test at 20 per second doesn't even reach the average rate of the peak hour. Ask the partners for their limits in writing as well, because the weakest part is often a contract.

**Marking:** 1 point per sentence: half for the failure, half for the demand. For the second sentence, the half for the failure needs the 125 (or 62.5 before the reserve).

**Read again:** G22.6, G22.10, G22.9, G22.12.
