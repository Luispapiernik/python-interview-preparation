# Finance Stage 6 Exam — Switzerland: Answer Key

**How to use this key.** Finish the whole exam first. Then compare each answer with the model and give yourself the points of the "Marking" line, one part at a time, only for what you wrote or said. Half points are allowed. Account names may differ from the model. The class of the account, the side and the amount may not. A table that doesn't balance gets no points. If the right answer is "no entry" or "not public", it needs the reason.

---

## Section A — Institutions, rails and liquidity (20 pts)

### A1 — Eight names, eight classes

**1.**

| Name | Class |
|---|---|
| SIC | Rail: moves francs between banks, on accounts at the Swiss National Bank (SNB) |
| SIC5 | Version of the platform on which SIC's services run. Not a second rail |
| SEPA | Area with common rules for euros. The schemes, such as SEPA Credit Transfer, live inside it |
| SWIFT | Operator of a message network. Moves no money |
| eBill | Interface and product: an invoice in the e-banking that starts a transfer |
| QR-bill | Interface, defined by a standard: an invoice format that fills in a transfer |
| TWINT | Product and scheme with its own app |
| Cards | Schemes with their own clearing and net settlement |

So Acme can't "integrate SIC" at all. It needs a contract for TWINT and cards, a bank for transfers in both directions, and a generator for QR-bills.

**2.** "SEPA schemes carry euros only. Francs between Swiss banks go through SIC." "A QR-bill says what to pay and to whom. Then an ordinary transfer runs on the day that the payer chooses. Speed comes from the rail, and only if the payer's bank offers an instant payment." "The accounts belong to the National Bank. Bank A has a claim on the SNB, which is central-bank money. SIX only operates the system."

**Marking:** classes 2.5 (minus 0.5 for each mistake); three corrections 1.5.

**Read again:** S2.1, S1.6, S3.1.

### A2 — Who gets what when Bank A fails

**1.**

| Position | Result |
|---|---|
| Private and savings account, 85,000 + 40,000 = 125,000 | Added together, because the limit counts per customer and bank. **100,000 are insured**. 25,000 are an ordinary claim: perhaps a part of it comes back at the end |
| Joint account, 60,000 | Counts as one more depositor. **Fully insured** |
| Pillar 3a, 30,000 | **Not insured, but preferential** up to 100,000: a better place in the queue, paid during or at the end of the liquidation, to the pension institution |
| Loan, 20,000 | Isn't set off. Ana gets her 100,000 and still owes the 20,000 |
| Shares, 50,000 | Her property. They are separated and handed over. They were never on the bank's balance sheet |
| Acme's 500,000 | **Not insured.** Holders of a fintech licence are excluded from the insurance, although the money comes from small customers |

**2.** First the failed bank's own liquid assets pay. If they aren't enough, the other banks contribute through esisuisse, together at most 1.6% of all secured deposits. There is no large fund that was filled before. esisuisse gets its money back from the liquidation with priority.

A payment that was debited but hadn't left the bank at the moment of the failure is still a privileged claim of the customer. A ledger with only one state can't produce the right list of depositors, and this list is due within 72 hours.

**Marking:** six positions 3; order of payment 0.5; the two states 0.5.

**Read again:** S1.5, S6.1, S6.6.

### A3 — One waiting payment blocks the next

**1.** All amounts in CHF million:

| After | Settled now | Waiting | A | B | C |
|---|---|---|---|---|---|
| Start | | | 50 | 30 | 40 |
| p1 | p1 | – | 15 | 30 | 75 |
| p2 | – | p2 | 15 | 30 | 75 |
| p3 | – | p2, p3 | 15 | 30 | 75 |
| p4 | p4 | p2, p3 | 15 | 90 | 15 |
| p5 | p5 and p2 together, then p3 | – | 98 | 2 | 20 |
| p6 | – | p6 | 98 | 2 | 20 |

The step at p5: B has 90 and can't pay 108. A has 15 and can't pay 20. But p5 is the first waiting payment of B and goes to A, and p2 is the first of A and goes to B. The system settles both in the same instant, because the difference of 88 is covered. A has 15 − 20 + 108 = 103, and p3 now has cover.

**2.** p3 stands behind p2 in Bank A's queue: same priority, order of arrival. The treasurer could give the salaries a higher priority, so that they overtake p2. Or bring liquidity: an intraday repo with the SNB, free of interest, or a loan from another bank.

**3.** It is deleted. Bank C must send p6 again on the next clearing day, and Bank A, the payee's bank, may claim a penalty fee. So "waiting" isn't "paid", and there is no entry in the books of the SNB for p6.

**4.** The sum of all balances never changes, here 120. No balance is ever negative.

**Marking:** table 2.5, of which 1 for the joint settlement at p5; reason and remedy for p3 1.5; deletion 0.5; invariants 0.5.

**Read again:** S2.2, S2.4.

### A4 — Saturday, noon

**1.** Look for the deepest point and not for the last one.

```text
 Saturday  12 h × 70,000   =  −840,000      deepest point, at midnight
 Sunday    18 h × 20,000   =  +360,000      comes too late to help
 needed    840,000 + 300,000 buffer         =  1,140,000
```

The instant service has no queue and no lender. If the account is empty, every outgoing instant payment is **refused**, and all customers see it. On Tuesday in the RTGS service a payment without cover **waits** and is settled later.

**2.** The missing sum is 1,140,000 − 200,000 = 940,000. Books of the SNB:

| Account | Debit | Credit |
|---|---|---|
| RTGS settlement account: Bank A (liability) | 940,000 | |
| IP settlement account: Bank A (liability) | | 940,000 |

Neither richer nor poorer. The SNB owes Bank A the same total, in another drawer. Only what can be *paid* on Sunday has changed.

**3.**

```text
 factor 13.5:  threshold 60 × 13.5 = 810 million   above it  90 million × 0.25 %  =  225,000 a year
 factor 12:    threshold 60 × 12   = 720 million   above it 180 million × 0.25 %  =  450,000 a year
```

**Marking:** 1,140,000 with the deepest point 1.5; refusal against queue 0.5; entry and "same total" 1; both costs 1.

**Read again:** S2.4, S1.2.

### A5 — Two clocks and a click

**1.** Ana counts 30 days from *her* notice: until **3 March 2027**. The café doesn't know the day of her notice. It counts 68 days from the value date: the debit can come back until 7 April, and the money is safe from **8 April 2027**.

**2.** Books of Bank B, the café's bank:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Café Luna (liability) | 80.00 | |
| Settlement account at the SNB (asset) | | 80.00 |

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| Due from customers: Ana (asset) | 80.00 | |
| Bank account (asset) | | 80.00 |

The objection ends the payment and not the debt. That is why the claim against Ana comes back.

**3.** "Approved isn't paid. The approval is the customer's order to her own bank for the due date. She can withdraw it, or the money can be missing. We book when our bank reports the credit." On the other side, an eBill payment that has arrived is a normal transfer, without a right of objection.

**Marking:** both dates with the reason 1; two entries 1.5; eBill 0.5.

**Read again:** S2.8.

---

## Section B — One debt, several roads: both flows (23 pts)

### B1 — A QR-bill from Friday to Monday

**1. Information flow.**

```text
 Beat's app        Bank A                SIC              Bank B             Café Luna
    │ scan, check     │                   │                  │                   │
    │ confirm ───────▶│ store the order   │                  │                   │   Fri 20:00
    │◀── tick ────────│ "accepted for Monday"                │                   │
    ┆                 ┆                   ┆                  ┆                   ┆
    │                 │ checks, balance   │                  │                   │   Mon
    │                 │── pacs.008 ──────▶│ cover? settle    │                   │
    │                 │◀─ settled ────────│── pacs.008 ─────▶│ QR-IBAN → account │
    │                 │                   │                  │── camt.054 ──────▶│
    │                 │                   │                  │── camt.053 ──────▶│   Mon evening
```

The app checks the structure, the pair of QR-IBAN and QR reference, and the check digits before Beat sees the form. `camt.054` is the notice of the credit, `camt.053` the statement of the day.

**2. Money flow, on Monday only.**

```text
 Bank A's books          SNB's books                     Bank B's books
 Beat −360     ──▶       Bank A −360 ──▶ Bank B +360 ──▶ Café Luna +360
```

Books of Bank A, Monday:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Beat Keller (liability) | 360.00 | |
| Settlement account at the SNB (asset) | | 360.00 |

Books of the SNB, Monday:

| Account | Debit | Credit |
|---|---|---|
| Settlement account: Bank A (liability) | 360.00 | |
| Settlement account: Bank B (liability) | | 360.00 |

Books of Bank B, Monday:

| Account | Debit | Credit |
|---|---|---|
| Settlement account at the SNB (asset) | 360.00 | |
| Deposits: Café Luna (liability) | | 360.00 |

Books of Café Luna, Monday:

| Account | Debit | Credit |
|---|---|---|
| Bank account (asset) | 360.00 | |
| Due from customers: Atelier Keller (asset) | | 360.00 |

The café posted the claim and the sale when it sent the invoice. The payment only closes the claim. The café posts from the `camt.053` in the evening. The `camt.054` informs it earlier and shows the reference. If Bank A debits Beat into an account "in transit" first and clears it at the settlement, that is right too.

**3.** On Saturday **nothing** has changed in any ledger. The tick means "accepted for Monday". The café's claim is still open. Beat can cancel in his app, because the order still lies at Bank A. After the settlement in SIC on Monday nobody can stop the payment. Beat can only ask for the money back. That moment, the debit of Bank A's settlement account, is the finality.

**4.** The debtor is **Beat Keller**, the holder of the account that pays. Bank A takes the name from its own customer data and not from the bill. **Atelier Keller** is the ultimate debtor: the name on the bill. The café closes the invoice by the **QR reference**. It chose this number itself, printed it, and gets it back unchanged. Names are written differently, and somebody else may pay.

**Marking:** information flow with the three messages 2; money flow 0.5; four entries on Monday 2.5; Friday and Saturday without an entry, who can stop it, finality 1.5; both roles 0.75; reference 0.75.

**Read again:** S3.5, S2.10, S3.2, S2.2.

### B2 — An instant payment on Saturday night

**1. Information flow.**

```text
 Ana        Bank A                  SIC, IP service              Bank B            Beat
  │ order     │                            │                        │                │
  │──────────▶│ Bank B reachable? balance, │                        │                │
  │           │ limit, fraud, sanctions    │                        │                │
  │           │── payment ────────────────▶│ cover? reserve 2,400   │                │
  │           │                            │── payment ────────────▶│ account ok?    │
  │           │                            │◀──────── "yes" ────────│                │
  │           │                            │ settle = FINAL         │                │
  │◀─ "done" ─│◀── settled ────────────────│── settled ────────────▶│── credit ─────▶│
```

It is final when SIC settles, after Bank B's "yes": at the debit of Bank A's settlement account. All this happens within ten seconds.

**2. Money flow.**

| IP settlement accounts at the SNB | Bank A | Reserved | Bank B |
|---|---|---|---|
| Before | 750,000 | 0 | 310,000 |
| After the reservation | 747,600 | 2,400 | 310,000 |
| After the settlement | 747,600 | 0 | 312,400 |

Books of Bank A, order accepted:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Ana (liability) | 2,400.00 | |
| Instant payments in progress (liability) | | 2,400.00 |

Books of the SNB, settlement:

| Account | Debit | Credit |
|---|---|---|
| IP settlement account: Bank A (liability) | 2,400.00 | |
| IP settlement account: Bank B (liability) | | 2,400.00 |

Books of Bank A, confirmation:

| Account | Debit | Credit |
|---|---|---|
| Instant payments in progress (liability) | 2,400.00 | |
| IP settlement account at the SNB (asset) | | 2,400.00 |

Books of Bank B, confirmation:

| Account | Debit | Credit |
|---|---|---|
| IP settlement account at the SNB (asset) | 2,400.00 | |
| Deposits: Beat (liability) | | 2,400.00 |

A hold on Ana's account in place of the first entry is right too. The reservation in SIC is a hold and no entry.

**3.** For example: Bank B is **asked before** the money moves, so a closed account leads to a refusal and not to a return. Without cover the payment is **refused** and doesn't wait in a queue. It runs on a **separate settlement account**, at every hour of the year. The normal limit is CHF 20,000. Bank B must be able to receive, but no bank must offer sending.

What isn't different: gross settlement, central-bank money, and finality.

**4.** The payment may have been settled. "In progress" **stays** at 2,400.00, and Ana sees "being checked". Bank A asks the system for the status and closes the case only with the system's answer. Forbidden: give Ana the money back, and send it again, also not as a normal transfer. In both cases Bank A may pay twice.

**Marking:** information flow with the question to Bank B and finality 1.5; balances 1; four entries 2; three differences 1; unknown outcome with both forbidden reactions 1.5.

**Read again:** S2.3, S2.4.

### B3 — TWINT: seen now, settled later

**1.** According to UBS, the receiving bank **credits the amount in advance** and gets the money from the payer's bank one or two days later. So on Saturday only information and two customer accounts moved. Between the banks nothing did.

Books of Bank B, Saturday:

| Account | Debit | Credit |
|---|---|---|
| Due from TWINT settlement (asset) | 75.00 | |
| Deposits: Beat (liability) | | 75.00 |

Books of Bank B, settlement:

| Account | Debit | Credit |
|---|---|---|
| Settlement account at the SNB (asset) | 75.00 | |
| Due from TWINT settlement (asset) | | 75.00 |

**2.** Bank A is the debtor, or whoever guarantees the settlement under the scheme's contracts. Ana and Beat owe Bank B nothing. Bank B has given credit to another bank.

```text
 gross claims   3 × 240,000                       =  720,000
 net position   3 × (240,000 − 210,000)           =   90,000
```

If a member fails, the difference between the two numbers is decided by the scheme's rules on netting.

**3.** Not public, for example: over which rail the banks settle (SIC in some form is a reasonable inference), gross or net, how often and at what hour, and who bears the loss if the payer's bank fails before the settlement.

**Marking:** advance and later settlement 0.5; two entries 1.5; debtor and both numbers 1.5; two gaps named as gaps 0.5.

**Read again:** S4.3, S2.3.

### B4 — Dollars, and euros after euroSIC

**1.** Beat pays 1,000 × 0.92 + 5 = **CHF 925.00**. What arrives is worth 980 × 0.90 = CHF 882.00. The real cost is **CHF 43.00**:

```text
 margin in the exchange rate   1,000 × (0.92 − 0.90)   =  20.00
 deductions on the way            20 × 0.90            =  18.00
 fee for the order                                     =   5.00
                                                          ─────
                                                          43.00
```

Books of Bank A, franc half:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Beat (liability) | CHF 925.00 | |
| Currency position, francs | | CHF 920.00 |
| Fee income (income) | | CHF 5.00 |

Books of Bank A, dollar half:

| Account | Debit | Credit |
|---|---|---|
| Currency position, dollars | USD 1,000.00 | |
| Nostro account in the United States (asset) | | USD 1,000.00 |

Each half balances in its own currency. The CHF 20 of margin don't appear on Beat's receipt unless he compares the rate.

**2.** No. Euros between Swiss banks run over **euroSIC**, which closes on 31 December 2027. After that they travel as SEPA transfers, and SEPA doesn't know the Swiss QR reference. For this reason version 2.4 of the QR-bill guideline, valid since 14 November 2026, already reserves the QR-IBAN and the QR reference for francs. The old version 2.3 may be used until November 2027. So the shop should change its template now. The bill needs the **normal IBAN** with a **Creditor Reference** (`RF…`) or without a reference. Bills in francs don't change.

**Marking:** cost of 43.00 with three parts 1.5; both halves of the entry 1.5; reason and new form of the bill 1.

**Read again:** S2.6, S2.5, S3.4.

---

## Section C — Collecting money: QR-bill, TWINT, cards (23 pts)

### C1 — Five bills and a check digit

**1.** The bank number stands in positions 5 to 9. 31999 lies between 30000 and 31999, so the first account is a QR-IBAN. 04835 is a normal IBAN.

| Bill | Judgement |
|---|---|
| a | **Refuse.** Both numbers are valid alone, but a QR-IBAN needs a QR reference |
| b | **Don't issue.** Since guideline 2.4 the QR-IBAN and the QR reference are for francs only. (A reader may still meet such bills: version 2.3 can be used until November 2027) |
| c | **Valid.** The empty amount means that the payer decides. The app must ask for it, and must not show 0.00 |
| d | **Valid.** This is the right form for euros |
| e | **Valid as a notification**: nothing to pay. The app must refuse to pay it |

"Empty" and "zero" are two states. In a database the first is `NULL` and the second is 0.

**2.** Leading zeros don't change the carry. Start with the first 4:

| Digit | 4 | 0 | 5 | 2 |
|---|---|---|---|---|
| Carry + digit | 0 + 4 = 4 | 8 + 0 = 8 | 3 + 5 = 8 | 3 + 2 = 5 |
| New carry | 8 | 3 | 3 | 2 |

Check digit: 10 − 2 = **8**. The reference ends in …40528.

**3.** It proves that the number was typed or read consistently. It doesn't prove that the account exists, that it belongs to the supplier, or that the reference belongs to an open invoice. A fraudster's account has perfect check digits.

The account number travels through every channel. So each station can see without an extra field that a reference is mandatory, and the error is found while the payer looks at the screen, and not days later at the biller.

**Marking:** five bills 2; check digit with the steps 1; what it proves 0.5; advantage 0.5.

**Read again:** S3.3, S3.2, S3.4.

### C2 — Two files, one evening

**1.** The `camt.053` **posts**, because its balances prove that it is complete. The `camt.054` **explains** what is inside the batch. The careless program shows 2,150.00 twice: 2,150.00 + 180.00 + 2,150.00 = **4,480.00**. Right are **2,330.00** of credits.

**2.** The checks:

- The statement hasn't been processed before.
- It is the next one, and its opening balance is yesterday's closing balance.
- Opening + entries = closing: 8,400.00 + 2,150.00 + 180.00 − 15.00 = 10,715.00. ✅
- The details add up to the entry: 1,274.00 + 640.00 + 236.00 = 2,150.00. ✅
- K-1 points to exactly one notice, with the same bank reference and amount.

If one check fails, the program posts nothing from this file.

**3.** The discount of 26.00 on invoice 3101 is allowed: 2% of 1,300.00, on day 8. It contains 26.00 − 26.00 / 1.081 = 1.95 of tax.

Books of Beat's company, entry K-1:

| Account | Debit | Credit |
|---|---|---|
| Bank account (asset) | 2,150.00 | |
| Discounts given (reduces income) | 24.05 | |
| VAT payable (liability) | 1.95 | |
| Receivable, invoice 3101 (asset) | | 1,300.00 |
| Receivable, invoice 3107 (asset) | | 640.00 |
| Customer credit balance, invoice 3090 (liability) | | 236.00 |

Books of Beat's company, entry K-2:

| Account | Debit | Credit |
|---|---|---|
| Bank account (asset) | 180.00 | |
| Unassigned receipts (liability) | | 180.00 |

Books of Beat's company, entry K-3:

| Account | Debit | Credit |
|---|---|---|
| Bank charges (expense) | 15.00 | |
| Bank account (asset) | | 15.00 |

The bank line always has the full amount of the statement. Money without a known owner is a debt and no income.

**4.** Invoice 3107 is part paid, and 60.00 stay open. A reminder asks for 60.00 with the **same reference**. The 236.00 were probably paid twice, so the company owes them to the customer. Pay back only to the account from which the money came, or to one that the customer confirms through a channel that you already know. "To our new account" is a known pattern of fraud and laundering.

**5.** One invoice can be paid twice or in parts, so one reference can appear in several credits. The key is the bank's own number for the **single payment**, together with the account. If the bank gives none, take its reference of the entry plus the position inside it, for example K-1/2. This fallback is weaker: an instant payment can be reported twice, alone and in the batch.

**Marking:** roles of the files and 4,480 against 2,330 1; at least four checks 1; three entries with the discount and its tax 3; 60.00 and the way back of 236.00 1.5; key 0.5.

**Read again:** S3.6, S3.7.

### C3 — Two price models

**1.** Per payment, rounded:

| | 12.00 | 90.00 | 300 × 12.00 | 50 × 90.00 | Month |
|---|---|---|---|---|---|
| Basic | 0.156 → 0.16 | 1.17 | 48.00 | 58.50 | **106.50** |
| Hybrid | 0.1188 + 0.09 → 0.21 | 0.891 + 0.09 → 0.98 | 63.00 | 49.00 | **112.00** |

Basic is cheaper by CHF 5.50. (If you calculate 1.30% of the total of 8,100.00, you get 105.30. The difference of 1.20 is the rounding per payment, and it is really charged.)

**2.** 1.30% × x = 0.99% × x + 0.09, so x = 0.09 / 0.31% = **CHF 29.03**. The average here is 23.14, but nobody pays the average. The fixed part and the step at CHF 10 act on each payment, so two shops with the same average can need different models. Calculate with the list of payments.

**3.** True against a classic card contract, for example 0.49% + 0.08 for Debit Mastercard: CHF 50 cost 0.33 there and 0.65 with TWINT at 1.30%. False against all-in offers for small shops with 1.70%: there the card costs 0.85. So ask first which contract is compared.

**Marking:** both totals with rounding and the choice 1.5; 29.03 and the average 1; condition 0.5.

**Read again:** S4.5.

### C4 — A phone, a timeout and a returned debit

**1.** The end of the shop's time is a **question and not a result**. At second 60 the shop stops offering the code, puts the order into `processing` and cancels the payment at its payment service provider, or asks for the status.

| Answer | Treatment |
|---|---|
| Cancelled, not paid | Free the order. A later "try again" is safe |
| Already paid | The order is paid. Deliver |
| No answer | Stay in `processing` and ask until there is an answer. Offer no second payment as if nothing had happened |

If Ana's confirmation arrives after the cancel was accepted, the provider doesn't take it. If a "paid" for a released order comes all the same, the system refunds it or gives it to a person. The return of the browser to the shop is never a proof, and neither is a green screen on the phone. The proof is the provider's message to the server or the answer to a status query.

**2.** Books of TWINT AG, loading:

| Account | Debit | Credit |
|---|---|---|
| Due from direct debit: Clara's bank (asset) | 150.00 | |
| Prepaid credit: Clara (liability) | | 150.00 |

Books of TWINT AG, the debit is returned after she has spent everything:

| Account | Debit | Credit |
|---|---|---|
| Receivable from customers: Clara (asset) | 150.00 | |
| Due from direct debit: Clara's bank (asset) | | 150.00 |

Until the collection has arrived, the prepaid app gives a small loan. That is why the instant credit has a limit.

**3.** Ana: the **deposit at Bank A** falls. TWINT AG never owed her anything. If Bank A fails, the deposit insurance covers up to CHF 100,000. Clara: her **prepaid credit at TWINT AG** falls. It isn't a bank deposit and isn't insured. Default guarantees of four banks protect it.

**Marking:** second 60 with three answers and the false proof 1.5; two entries 1.5; debtor and protection for both 1.

**Read again:** S4.6, S4.4, S4.2.

### C5 — Ninety francs by card

**1.** After the approval the café has a **promise**: Bank A holds the amount, and there is no entry. After the submission of the day's sales and the clearing it has a **claim** against the acquirer. It has **money** when Bank C credits its account, usually about two business days after the transmission.

The first settlement is the one of the card scheme: issuers and acquirers pay net sums for all cards of the day. The second is the payout: an ordinary transfer from the acquirer's account at Bank B to the café's account at Bank C. **This one runs through SIC**, because the acquirer has no customer accounts of its own.

**2.** The café's fee is 90 × 0.49% + 0.10 = 0.54. The interchange is 0.18.

Books of Bank A, clearing:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Ana (liability) | 90.00 | |
| Due to scheme settlement (liability) | | 89.82 |
| Interchange (income) | | 0.18 |

Books of the acquirer, clearing:

| Account | Debit | Credit |
|---|---|---|
| Due from scheme settlement (asset) | 89.82 | |
| Interchange (expense) | 0.18 | |
| Scheme fees (expense) | 0.05 | |
| Payable to merchants: Café Luna (liability) | | 89.46 |
| Merchant fees (income) | | 0.54 |
| Due to scheme for fees (liability) | | 0.05 |

Café 89.46 + Bank A 0.18 + scheme 0.05 + acquirer 0.31 = 90.00. The bank's processor isn't in the list. It sends Bank A its own bill.

**3.** Plastic: 500 × 0.12% = 0.60, limited to **0.30**. Phone: 500 × 0.28% = **1.40**. The same card costs almost five times as much. The record must contain the scheme, debit or credit, the country of issue, **how the card was read** (chip, phone, online), the merchant's category, the amount and the date. The program needs exactly one valid rule, or it refuses to answer.

**4.** From amicable settlements between the schemes and the **competition commission** (COMCO), under the Cartel Act. Each covers one scheme, one kind of card and one situation. The 0.28% for phones stands outside the settlement: it is an average that Mastercard agreed with COMCO's secretariat. The acquirer's price is watched by the **price supervisor**, who also looked whether a lower interchange reaches the shops.

**Marking:** promise, claim, money and two settlements 1.25; two entries with the split 2; both interchange amounts and the fields 1.25; both authorities 0.5.

**Read again:** S5.9, S5.5, S5.6.

---

## Section D — Products, licences and incidents (23 pts)

### D1 — A mortgage above the bank's own value

**1.** The loan is 1,200,000 − 200,000 − 80,000 = **920,000**. The bank counts with the lower value, 1,150,000.

```text
 own funds not from pillar 2     10 % × 1,150,000 + 50,000 above the value  =  165,000   200,000 ✓
 loan-to-value                   920,000 / 1,150,000                        =  80.0 %    ✓
 to be repaid in 15 years        920,000 − 2/3 × 1,150,000                  =  153,333
 repayment per year              153,333 / 15                               =   10,222
 interest at the test rate       5 % × 920,000                              =   46,000
 maintenance                     1 % × 1,150,000                            =   11,500
 cost per year                                                              =   67,722
 share of the income             67,722 / 210,000                           =   32.2 %   ✓
```

The bank says yes, with little room. The CHF 50,000 between price and value must come completely from money that isn't from the pension fund.

**2.** From the self-regulation of the Swiss Bankers Association. FINMA has recognised it as a **minimum standard**. From then on it applies to the whole sector, whether a bank is a member or not.

**3.** The trigger is the entry in the **land register**: new owners, and the pledge for Bank A. Before, Bank A has only given an irrevocable promise to pay, and there is no entry. Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| Mortgage loan: Ana and Beat (asset) | 920,000 | |
| Deposits: Ana and Beat (liability) | 280,000 | |
| Settlement account at the SNB (asset) | | 1,200,000 |

**4.** Interest saved: 60,000 × 1.5% = 900 a year. Today the deduction is lost, 20% × 900 = 180, so repaying brings **720**, or 1.2%. From 2029 the tax on the imputed rent and the deduction of interest for the own home end: **900**, or 1.5%. (First-time buyers and owners of rented property have other rules.)

**Marking:** calculation and "yes" 1.75; minimum standard 0.5; entry and trigger 1; both results of the repayment 0.75.

**Read again:** S6.2, S1.1.

### D2 — The licence decision

Switzerland has no payment licence. The question for each function is: do we owe customers money that stays, and what do we do with it?

**1. The functions.**

| Function | Route | Reason, and when it stops working |
|---|---|---|
| 1 Collect and pay out | **Self-regulation, exception "settlement account"** | The debt disappears after two days. Conditions: only for the shop's sales, no interest, as a rule at most 60 days. Collecting for the shop and paying only the shop is outside the anti-money-laundering act. That the exception covers a payout service for shops is a plausible reading and not written there. The lawyer looks at this first |
| 2 Balance for suppliers | **Partner bank** or **fintech licence** | The money stays, so it is a deposit. The limit of CHF 3,000 for prepaid means of payment is too low, and here nothing is prepaid for purchases only. Paying third persons on the shop's order is a payment service, so the duties against money laundering apply on every route. The first route ends when the bank gives notice, the second at CHF 100 million |
| 3 Interest of 0.5% | **Partner bank** pays it, or banking licence | The fintech licence forbids interest. A benefit that grows with the balance, such as points, is interest under another name |
| 4 Advance | **Self-regulation** | A loan to companies from own money needs no licence for deposits, but membership in a self-regulatory organisation (SRO). If the money comes from customers' balances, it is a bank. If the borrower is a consumer, the Consumer Credit Act applies |
| 5 Card for 200 cafés | **Self-regulation, exception "means of payment"** | Only for purchases, at most CHF 3,000 per customer and issuer, no interest. The exception for own goods doesn't fit, because Acme sells no coffee. It ends if customers can send money to friends |
| 6 All accounts | **Technology only** | Acme reads data by contract, for example over bLink, and controls no money. No act gives Acme a right to this access. If Acme also orders payments in the shop's name, it needs an SRO |

**2. Function 2 with a fintech licence.** At the start 1,500 × 6,000 = CHF 9,000,000. 3% are 270,000, so the minimum of **CHF 300,000** counts. The limit is CHF 100 million:

```text
 9,000,000 × 1.1^25  =   97.5 million
 9,000,000 × 1.1^26  =  107.3 million      → passed in month 26
 26 − 30 months      =  −4                 → the application should have begun 4 months BEFORE the start
```

**3. The decision.** "We start functions 2 and 3 with a partner bank, functions 1, 4 and 5 under the exceptions as an SRO member, and function 6 as technology." The reasons:

- Shops want interest, and only a bank may pay it.
- With the bank as debtor, each shop is insured up to CHF 100,000, counted together with its other deposits at this bank. With an average balance of 6,000 that is nearly always everything. With the fintech licence there is **no** insurance.
- The growth would run into the limit of the licence before a banking licence is ready.

*What shops must know:* for function 2, that **the bank** owes the money, by name. For functions 1 and 5, that Acme owes it, that no deposit insurance exists, and that they would be creditors if Acme failed.

*Who can stop us tomorrow:* the partner bank, by giving notice. So the contract settles before the start: the notice period, the right to move the customers, what happens to the IBANs, whose ledger decides, and a daily comparison. The SRO and our account bank can stop functions 1, 4 and 5.

*What would change the decision:* no bank accepts us, or shops don't need interest and growth is much slower. Then the fintech licence becomes possible. Each account stores its legal holder, the legal basis and the date, so that a change of route is possible later.

**4. The objections.** "The SRO checks our duties against money laundering. It gives no permission for deposits. If the exception ends, the membership doesn't help." And: "That is a **proposal**. The consultation on the new licence for payment instrument institutions ended in February 2026, and no bill in parliament is known in December 2026. Today's limit is CHF 100 million." A lawyer in Switzerland must confirm the whole page before anything is built.

**Marking:** six functions with route and reason 3, half a point each; conditions under which the routes stop 1; capital, month 26 and "4 months before the start" 1.25; a clear decision with its reasons 1; protection and who can stop us 1; two objections 0.75. Another decision gets full points if it respects the bans on interest and lending and names its price.

**Read again:** S7.2, S7.12, S7.6, S7.4, S1.8.

### D3 — The clock of a report

**1.** The report itself doesn't freeze the account. During the analysis Acme executes orders, and large sums leave only in a form that prosecutors can follow.

| Order | Decision |
|---|---|
| CHF 450, electricity | Execute. Small, and the trail is visible |
| CHF 30,000 in cash | **No.** Cash breaks the trail |
| CHF 30,000 to its own account at another Swiss bank | Possible: same name, visible trail. Compliance decides and writes down the reason |

A transfer abroad would be more dangerous. Since a decision of the Federal Supreme Court of October 2026, any transfer abroad of money from a serious crime counts as laundering.

**2.** Now Acme **freezes everything**, for at most five working days: 23, 24, 25, 30 and 31 March. So until **Wednesday, 31 March 2027**. If no order of a prosecutor arrives by then, the freeze ends, and Acme decides itself, also about ending the relationship.

**3.** A freeze is no entry. Acme still owes the customer CHF 52,000, and only the available balance is zero. If a court confiscates the money, books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Deposits: trading company (liability) | 52,000 | |
| Customer money at Bank B (asset) | | 52,000 |

**4.** "Your order is being checked." Acme may never say that a report exists, in no phase and through no channel, also not in a data export or a status of the API. If the register names another owner: tell the customer and give time for a correction. If the difference remains and raises doubts, report it to the register within 30 days. The register never replaces Acme's own check.

**Marking:** three orders 1.25; freeze until 31 March and what follows 1; no entry, then the confiscation 0.75; neutral answer 0.5; register 0.5.

**Read again:** S7.5, S7.7.

### D4 — An attack before Easter

**1.** The clock starts with the discovery by the **supplier**: Thursday, 25 March, 15:00.

| Notice | Counting | Due |
|---|---|---|
| National Cyber Security Centre | 24 hours, holidays count | **Friday, 26 March, 15:00** |
| FINMA, first notice | 24 hours on bank working days only: 9 hours on Thursday, 15 on Tuesday | **Tuesday, 30 March, 15:00** |
| FINMA, full report | 72 hours on bank working days: 9 + 24 + 24 + 15 | **Thursday, 1 April, 15:00** |

When Bank A learns of it on Tuesday at 09:00, the first deadline passed almost four days ago, and **six hours** are left for the notice to FINMA. With "severe", the first notice to FINMA is due on Friday, 26 March, 15:00 as well. (The way of counting the hours, and the start of the cyber centre's clock at the supplier, are the careful reading of the lesson. Compliance must confirm them.)

**2.** Books of Bank A, false payouts:

| Account | Debit | Credit |
|---|---|---|
| Deposits: three customers (liability) | 36,000 | |
| Settlement account at the SNB (asset) | | 36,000 |

Books of Bank A, repair for the customers:

| Account | Debit | Credit |
|---|---|---|
| Operating losses (expense) | 36,000 | |
| Deposits: three customers (liability) | | 36,000 |

Books of Bank A, claim against the supplier:

| Account | Debit | Credit |
|---|---|---|
| Receivable from supplier Acme (asset) | 15,000 | |
| Operating losses (expense, reduced) | | 15,000 |

CHF 21,000 stay with the bank. The payments are final in SIC. The bank can ask the payees' banks for a return, and can't force one.

**3.** By **contract**. The bank stays responsible for an outsourced function as if it did the work itself, so it passes its duties on to Acme. Two useful clauses: "Acme informs Bank A within one hour, by telephone, at any time, also if the facts are incomplete." And: "After a suspicion of an attack all changes of payout accounts and all payouts stop until both sides release them." Audit rights, early notice of subcontractors and a tested exit belong in the same contract.

**Marking:** three deadlines, the six hours and "severe" 2; three entries with 21,000 1.25; contract and two clauses 0.75.

**Read again:** S7.8.

### D5 — "In Zurich" is one answer to five questions

**1.** The **Data Protection Act** protects natural persons, whoever processes their data. **Banking secrecy** (article 47 of the Banking Act) protects every client of a bank or fintech licence holder, also companies. It binds the persons who work there and their suppliers. Yes, Bogotá is a problem: reading from abroad counts like a transfer. Colombia isn't on the Swiss list of countries with adequate protection, so guarantees such as standard clauses are necessary. And the contract with Bank B may forbid it completely. No rule says that the server must stand in Switzerland, but contracts often do.

**2.** Four of: backups, replicas, search index, data warehouse, test systems, technical logs, error reports of the app, monitoring, e-mail, support tickets, AI assistants. The map also says who can read each place, from where, and who holds the keys.

**3.** The team in Bogotá sees internal numbers, states, amounts and error codes, and no names or IBANs. The mapping from number to name is a separate service for the team in Switzerland. For the rare case that needs a name, a person in Switzerland looks, or a time-limited access is opened with a reason and a record. The bank approves the set-up in writing.

**Marking:** both rules, and why access counts 1.5; four places 0.5; design 1.

**Read again:** S7.7, S8.4.

---

## Section E — Build it and launch it (11 pts)

### E1 — The payout planner on the eve of Ascension Day

**1.** The cut-off of 15:00 has passed, and Thursday is closed. A normal payout leaves on **Friday, 7 May**.

| Shop | Decision |
|---|---|
| 1 | Normal, Friday 7 May |
| 2 | **Instant, now.** The instant service knows no holiday, and the amount is below CHF 20,000 |
| 3 | Normal, Friday 7 May. The amount is above CHF 20,000, the limit for instant payments unless the two banks have agreed on more. Tell the shop which limit it was |
| 4 | The oldest franc is 46 days old. **Forced payout, instantly**, at Acme's cost |
| 5 | Impossible: no account. **Open a case and escalate.** The money is 64 days old |

**2.** Acme lives under the exception for settlement accounts: money that is passed on, as a rule within 60 days. Money that stays looks like a deposit, and for that Acme has no licence. So the age is a legal control. Shop 5 shows the design error: a sale was accepted before the shop had a verified IBAN. The remedy is at the entrance: no first sale without a verified account.

**3.**

```text
                       card      TWINT    QR-bill     total
 owed to the café    197.00      78.80     499.00    774.80
 at Bank B                                 500.00    500.00
 on the way          198.40      78.96               277.36
 proof               500.00 + 277.36 − 774.80      =   2.56
```

The 2.56 are Acme's own part, its fees minus the partners' prices: (3.00 − 1.60) + (1.20 − 1.04) + 1.00 = 2.56. ✅ This number may never be negative.

**4.** Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| Customer money at Bank B (asset) | 240.00 | |
| Unassigned receipts (liability) | | 240.00 |

The money is in the books tonight, a person looks for the owner tomorrow, and its age counts from today. A correct check digit isn't a right to the money.

**Marking:** five decisions 2; 60 days and the verified IBAN 0.75; proof with 2.56 and its explanation 1.5; entry 0.75.

**Read again:** S8.1, S7.2, S2.3.

### E2 — Rappen and calendars

**1.** Only the cash part is rounded: 27.38 − 10.00 = 17.38, so **17.40** are due. Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| Cash in the till (asset) | 17.40 | |
| Owed by acquirer (asset) | 10.00 | |
| Sales (income) | | 27.38 |
| Rounding differences (income) | | 0.02 |

**2.** Yes, money moves. All Saints isn't a closing day of SIC. The shop's office is closed, and its bank account is credited. The right sentence is: "on the next **bank working day**". Money follows SIC's calendar, people follow the calendar of their canton, and a legal period follows the place that the law or the contract names.

**Marking:** 17.40 with the entry 1.25; calendar and sentence 0.75.

**Read again:** S8.2.

### E3 — What would stop the launch

| Sentence | Failure | Demand |
|---|---|---|
| No answer after 20 seconds, so send it as a normal transfer | Silence isn't a no. The instant payment may be settled, and the payee gets the money twice | State `unknown`, status query, and a change to the normal way only after a definite refusal. Test with a fake bank that settles and loses the answer: exactly one payment leaves, and the account for payments in progress ends at zero |
| QR-IBAN and QR reference also in euros, fixed for two years | euroSIC ends on 31 December 2027, and guideline 2.4 allows this pair only in francs. The refused bill gives the biller no error. The customers just don't pay | Euro bills with the normal IBAN and a Creditor Reference from the start. Account, reference type and validity as dated settings per currency. Scan and pay each template once, and monitor the payment rate per template |
| No PSD2, so no 3-D Secure | The duty comes from the scheme rules and the acquirer's contract, and issuers may refuse. Above all, without authentication the **shop** normally bears the fraud | Keep 3-D Secure, let low-risk orders pass without a question, and send the proof with the authorisation. Offer TWINT or an invoice as the second method for customers who aren't registered. Measure abandoned orders and fraud together |
| Payout *paid* when the `pain.001` is accepted | The acceptance (`pain.002`) says that the order is valid. No money has moved. The payout can still fail or come back | Show "ordered". The debit in the `camt.053` proves that the money left. A return opens the payout again. Test: accepted in the evening, returned the next day |

"I would launch when each of these four faults has been injected in a test and the daily proof still explains every franc."

**Marking:** 1 point per sentence: half for the concrete failure, half for a demand that can be tested.

**Read again:** S2.3, S3.4, S5.7, S2.7, S8.3.

---

## After the exam

- B1, B2 and D2 are the core of this exam. If one of them cost you more than two points, repeat it tomorrow without notes, aloud.
- Lost points in section B: name the ledgers in order, payer's bank, central bank, payee's bank. Then ask which entry already exists.
- Lost points on licences: start with the credit side of the balance sheet. Who owes the customer, for how long, and what for?
