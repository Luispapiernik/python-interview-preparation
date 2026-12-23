# Finance Stage 3 Exam — Card Specialist: Answer Key

**How to use this key.** Finish the whole exam first. Then compare each answer with the model and give yourself the points of the "Marking" line, one part at a time, only for what you wrote or said. Half points are allowed. Account names may differ from the model. The class of the account, the side and the amount may not. A table that doesn't balance gets no points.

---

## Section A — Parties, promises and price (24 pts)

### A1 — What a card is, and two classifications

"A card is an identifier, issued under the rules of a scheme. It points to an account at an issuer and lets a merchant obtain that issuer's promise to pay. The money, or the debt, is in the issuer's books. The plastic, the phone and the typed number only carry the identifier."

Three independent questions describe any card:

| Question | Mia's card | Beat's card |
|---|---|---|
| When does the holder pay? | Before: prepaid | Later, and he may pay in parts: credit |
| Who is the customer? | A company: commercial | A person: consumer |
| What carries the number? | A number in a phone, no plastic | Plastic: physical |
| Account debited for a purchase | The prepaid balance of the travel company, a **liability** of the issuer | Owed by cardholders: Beat, an **asset** of the issuer |

With Mia's card, a debt of the issuer becomes smaller. With Beat's card, a new debt to the issuer appears. The balance belongs to the travel company and not to Mia: she holds a key. Beat's 700 revolves, so he uses the card as a loan.

**Marking:** definition with identifier, account and promise 1; Mia's card on three axes 1; Beat's card on three axes 1; the two accounts with their class 1.

**Read again:** G8.1, G11.5.

### A2 — Four broken promises

The amounts first. The café pays 200 × 1.20% = 2.40. Interchange is 0.88 and the scheme fee of the acquirer 0.20. So the issuer pays 199.12, the café gets 197.60, and the acquirer keeps 2.40 − 0.88 − 0.20 = 1.32.

| Failure | Loser | Amount | Broken promise |
|---|---|---|---|
| 1. Ana doesn't pay | Issuer | 200.00, its claim on Ana | Cardholder → issuer: "I repay" |
| 2. Issuer collapses before settlement | Scheme, after it has used the bank's collateral | 199.12 | Issuer → acquirer: "I pay valid sales". The scheme's guarantee covers it |
| 3. Acquirer collapses before the payout | The café, unless its money was safeguarded | 197.60 | Acquirer → merchant: "I pay you out" |
| 4. Café closes before the delivery | Acquirer | 200.00, by chargeback | Merchant → cardholder: "I deliver" |

For failure 4 the acquirer needs 200 ÷ 1.32 = 151.5, so **152 good sales** of the same size.

The rule behind the table: each party answers for the customer it brought in. In failure 3 the scheme's guarantee doesn't help, because it covers the members of the scheme and the café isn't one. In failures 1 and 2 the café loses nothing.

**Marking:** 1 point per failure with the right loser, amount and promise (4 in total); 1 for the 152 sales with the margin of 1.32.

**Read again:** G8.2, G8.6.

### A3 — Three companies called PSP

| Company | Role | Evidence | Who owes the money tonight |
|---|---|---|---|
| Nordpay | Payment facilitator | It signs the shop in its own name, works under Bank B's membership and pays out itself. The shop remains the seller | Nordpay owes the shop. Bank B owes Nordpay, not the shop |
| Linka | Gateway | Messages only. Its ledger contains service fees and no merchant money | The acquirer with which the shop has its own contract |
| Vendio | Merchant of record | It sells in its own name and owes the tax | The acquirer owes Vendio, and Vendio owes the producer its share |

"PSP" is a sales word. The four questions that find the role are: who is the scheme's member, whom has the merchant signed with, who touches the money, and in whose name are the goods sold?

**Marking:** 1 point per company: half for the role with its evidence, half for the debtor.

**Read again:** G8.5.

### A4 — A fee split to the last cent

```text
 interchange           250 × 0.44 %  =  1.10
 scheme fee, acquirer  250 × 0.12 %  =  0.30
 scheme fee, issuer    250 × 0.06 %  =  0.15
 merchant fee          250 × 1.40 %  =  3.50
```

| Party | Calculation | Keeps |
|---|---|---|
| Merchant | 250.00 − 3.50 | 246.50 |
| Issuer | 1.10 − 0.15 | 0.95 |
| Acquirer | 3.50 − 1.10 − 0.30 | 2.10 |
| Scheme | 0.30 + 0.15 | 0.45 |
| **Total** | | **250.00** |

The total equals the sale, so no party is missing.

Books of the issuer, when the sale is cleared:

| Account | Debit | Credit |
|---|---|---|
| Owed by cardholders: Ana (asset) | 250.00 | |
| Scheme fees (expense) | 0.15 | |
| Due to scheme settlement (liability) | | 248.90 |
| Interchange income (income) | | 1.10 |
| Due to scheme for fees (liability) | | 0.15 |

Books of the acquirer, when the sale is cleared:

| Account | Debit | Credit |
|---|---|---|
| Due from scheme settlement (asset) | 248.90 | |
| Interchange (expense) | 1.10 | |
| Scheme fees (expense) | 0.30 | |
| Payable to merchants: Café Luna (liability) | | 246.50 |
| Merchant fee income (income) | | 3.50 |
| Due to scheme for fees (liability) | | 0.30 |

Interchange never travels as a payment of its own. It is the difference between 250.00 and the 248.90 that settle. The scheme fees are paid separately, usually by a monthly invoice.

**Marking:** the four results and the check 2; issuer's entry 1.5; acquirer's entry 1.5.

**Read again:** G8.7, G8.2.

### A5 — The bakery and the small ticket

```text
 interchange    18,000 × 0.15 % + 4,800 × 0.44 % + 1,200 × 1.50 %
                   27.00        +    21.12       +    18.00        =  66.12
 scheme fees    24,000 × 0.10 % + 3,000 × 0.02  =  24.00 + 60.00   =  84.00
 margin         24,000 × 0.25 % + 3,000 × 0.04  =  60.00 + 120.00  = 180.00

 offer 1, blended          24,000 × 1.30 %                         = 312.00
 offer 2, interchange++    66.12 + 84.00 + 180.00                  = 330.12  (1.38 %)
```

**Offer 1 is cheaper by 18.12.** The reason is the average ticket: 24,000 ÷ 3,000 = CHF 8. The fixed amounts per sale cost 180.00 of the 330.12. For a shop with the same volume and a tenth of the sales, offer 2 would win.

The cap saves 4,800 × (0.44% − 0.30%) = **6.72** a month. With interchange++ the bakery gets it at once: 330.12 − 6.72 = 323.40. With the blended price the bakery still pays 312.00, and the 6.72 go to the acquirer's margin (161.88 → 168.60). A cap reaches the merchant only if the contract or competition passes it on.

**Marking:** both offers calculated 1.5; the small average ticket as the reason 0.5; the 6.72 and who gets it under each offer 1.

**Read again:** G8.7.

### A6 — A merchant account is a loan

**1. Exposure and reserve.**

| | Undelivered sales | Reserve | Not covered |
|---|---|---|---|
| Day 20 | 20 × 3,000 = 60,000 (nothing has been delivered yet) | 20 × 300 = 6,000 | 54,000 |
| Steady state | 3,000 × 40 = 120,000 | 3,000 × 10% × 90 = 27,000 | 93,000 |

A rolling reserve is weakest when a new merchant is most dangerous: at the start. The dispute tail for delivered sales comes on top.

**2. One day.** Books of the acquirer, sales captured:

| Account | Debit | Credit |
|---|---|---|
| Due from scheme settlement (asset) | 3,000.00 | |
| Payable to merchants: furniture shop (liability) | | 2,955.00 |
| Merchant fee income (income) | | 45.00 |

Books of the acquirer, reserve withheld. No money moves:

| Account | Debit | Credit |
|---|---|---|
| Payable to merchants: furniture shop (liability) | 300.00 | |
| Merchant reserve: furniture shop (liability) | | 300.00 |

Books of the acquirer, payout:

| Account | Debit | Credit |
|---|---|---|
| Payable to merchants: furniture shop (liability) | 2,655.00 | |
| Settlement bank account (asset) | | 2,655.00 |

The reserve stays a debt to the shop. It isn't income.

**3. Capture on shipment.** The card is authorised at the order and captured when the goods leave. Then no undelivered sale is ever paid out. The price for the shop: its money comes later, and an authorisation can expire before the goods are ready.

**Marking:** exposure and reserve on both dates 1.5; three entries 1.5; capture on shipment with its price 1.

**Read again:** G8.6, G9.5.

---

## Section B — From "may I?" to the payout (22 pts)

### B1 — One hotel stay, two pictures

**1. Information flow.**

```text
     Hotel Aare             Bank B (acquirer)  scheme        Bank A (issuer)
 Mon |-- pre-authorisation 300 -->|-------------->|-------------->| hold 300
     |<- approved, code ----------|<--------------|<--------------|
 Tue |-- increment +80 to Monday >|-------------->|-------------->| hold 380
     |<- approved ----------------|<--------------|<--------------|
 Thu |-- complete 350, free 30 -->|-------------->|-------------->| hold 350
 Fri |                            |-- 350 ------->|-------------->| book 350, end hold
     |                            |<- position ---|-- position -->| "pay 349.30"
 then|<- payout statement --------|               |               |
```

**2. Balances at Bank A.** Nothing is posted before Friday. The first three steps are facts about a promise.

| After | Booked | Held | Available |
|---|---|---|---|
| Start | 1,000.00 | 0.00 | 1,000.00 |
| Monday | 1,000.00 | 300.00 | 700.00 |
| Tuesday | 1,000.00 | 380.00 | 620.00 |
| Thursday | 1,000.00 | 350.00 | 650.00 |
| Friday | 650.00 | 0.00 | 650.00 |

**3. Money flow and entries.** Interchange is 350 × 0.20% = 0.70, and the hotel's fee is 350 × 1.50% = 5.25.

```text
 Fri            debts appear: Ana → Bank A → scheme → Bank B → hotel
 settlement     Bank A ── 349.30 ──▶ settlement account of the scheme ── 349.30 ──▶ Bank B
 payout         Bank B ── 344.75 ──▶ Hotel Aare's bank account
```

Books of Bank A, clearing on Friday:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Ana (liability) | 350.00 | |
| Due to scheme settlement (liability) | | 349.30 |
| Interchange income (income) | | 0.70 |

Books of Bank B, clearing on Friday:

| Account | Debit | Credit |
|---|---|---|
| Due from scheme settlement (asset) | 349.30 | |
| Interchange (expense) | 0.70 | |
| Payable to merchants: Hotel Aare (liability) | | 344.75 |
| Merchant fee income (income) | | 5.25 |

Books of Bank A, settlement:

| Account | Debit | Credit |
|---|---|---|
| Due to scheme settlement (liability) | 349.30 | |
| Settlement account (asset) | | 349.30 |

Books of Bank B, settlement:

| Account | Debit | Credit |
|---|---|---|
| Settlement account (asset) | 349.30 | |
| Due from scheme settlement (asset) | | 349.30 |

Books of Bank B, payout:

| Account | Debit | Credit |
|---|---|---|
| Payable to merchants: Hotel Aare (liability) | 344.75 | |
| Settlement account (asset) | | 344.75 |

Bank B is left with 4.55 on its settlement account: 5.25 − 0.70.

**Marking:** information flow with pre-authorisation, increment, completion, release and presentment 2; the balance table 2; clearing entries of both banks 2; settlement and payout 1. If you posted anything on Monday, Tuesday or Thursday, take off 1.

**Read again:** G9.3, G9.4, G9.5.

### B2 — An answer isn't an approval

The type `0110` reads digit by digit: version 1987, authorisation, response, started by the acquirer. It is the answer to an authorisation request.

```text
 32 = 0011 0010   bits  1–8     fields 3, 4, 7
 20 = 0010 0000   bits  9–16    field 11
 00, 00           bits 17–32    none
 0A = 0000 1010   bits 33–40    fields 37, 39
 C0 = 1100 0000   bits 41–48    fields 41, 42
 00, 00           bits 49–64    none
```

Present are 3 (processing code), 4 (amount), 7 (transmission time), 11 (trace number, STAN), 37 (retrieval reference), 39 (response code), 41 (terminal) and 42 (merchant). Bit 1 is 0, so there is no second bitmap.

"An answer isn't an approval. Field 39 decides: only `00` means approved, and `10` means approved for a part. Field 38, the approval code, is missing here, so this is probably a refusal. We must read field 39 and store it."

To match: the trace number **together with** the transmission time and the terminal or acquirer id. The trace number alone has six digits and starts again, so it isn't a key. An answer without an open request is recorded and handed to the logic for unknown outcomes.

**Marking:** the message type 0.5; the eight fields 1; field 39 decides, and 38 is missing 1; the combined key 0.5.

**Read again:** G9.2.

### B3 — Stand-in and the price of being available

| Payment | Total so far | Answer of the scheme |
|---|---|---|
| 35.00 | 35.00 | Approved |
| 30.00 | 65.00 | Approved. Bank A would have refused: only 25.00 were left |
| 25.00 | Would be 90.00 | Refused, above 80 per card |

When Bank A is back, the scheme delivers two **advices**: "I approved 35.00" and "I approved 30.00". An advice states a fact. Bank A can't refuse it, must confirm it, and places the holds. The scheme repeats each advice until it is confirmed. The key of the original request ensures that one payment has one hold. Ana's available balance is then 60 − 65 = **−5.00**.

Books of Bank A, when both sales are cleared:

| Account | Debit | Credit |
|---|---|---|
| Deposits: Ana (liability) | 60.00 | |
| Overdrawn customer accounts (asset) | 5.00 | |
| Due to scheme settlement (liability) | | 65.00 |

**Bank A carries the risk.** The scheme spoke in its name, with limits that Bank A had chosen. The merchant and the acquirer hold a valid approval. If Ana never pays the 5.00, it is Bank A's loss. The alternative would have been to refuse every customer during the outage.

**Marking:** the three answers 1; advices, holds and −5.00 1; the entry 1; who carries the risk and why 1.

**Read again:** G9.1, G11.2.

### B4 — Net positions and the edge of the guarantee

| Bank | Owes as issuer | Receives as acquirer | Interchange earned | Interchange paid | Net |
|---|---|---|---|---|---|
| A | −800 | +600 | +4.0 | −3.0 | **−199** |
| B | −800 | +1,000 | +4.0 | −5.0 | **+199** |
| C | −500 | +500 | +2.5 | −2.5 | **0** |
| Sum | −2,100 | +2,100 | +10.5 | −10.5 | **0** |

Books of the settlement bank, in thousand francs:

| Account | Debit | Credit |
|---|---|---|
| Account of Bank A (liability) | 199 | |
| Account of Bank B (liability) | | 199 |

Sales of 2,100 are settled with a movement of 199.

**Bank C's zero** doesn't mean that it had no business. As issuer it owes 500 to the other acquirers, and as acquirer it is owed 500 by the other issuers. It moves no money in settlement, but it still debits its cardholders and pays its merchants. Its reconciliation must check the gross amounts, because a zero hides errors on both sides.

**If Bank A can't pay**, Bank B lacks 199. The scheme steps in under its settlement guarantee, pays, uses Bank A's collateral, and becomes Bank A's creditor for the rest. **Not covered** is the claim of a merchant on its acquirer or payment company. The guarantee works between members.

**Marking:** three positions with interchange and the sum of zero 2.5; the entry 0.5; the meaning of zero 0.5; the guarantee 1; the merchant's claim isn't covered 0.5.

**Read again:** G9.5, G8.3.

### B5 — Five differences in a clearing file

1. **Lower amount.** Book 108.00 and end the *whole* hold of 120.00. An item was missing or the estimate was too high. The rest must not stay blocked.
2. **Exchange rate.** Book 189.60. The euro amount is equal, and the rate of another day was used. Nobody made an error, and the app should explain it.
3. **No authorisation found.** Book it, put it on a work list and search: an offline sale, a changed reference, an expired hold, an error or fraud. Dispute it if that is justified. The issuer doesn't quietly refuse to pay.
4. **The same record twice in a valid file.** It is part of the scheme's total, so Bank A owes 150.00 for now. Ana pays once. The second 75.00 goes to a suspense account and into a dispute.
5. **Known file number.** Ignore the complete file and book nothing. A repeated *file* is a processing problem. A repeated *record* inside a valid file is a claim and needs an answer.

The principle: book the presentment and not the authorisation, and disagree afterwards by dispute.

**Marking:** 0.5 for each of cases 1, 2 and 3; 1 for case 4 with suspense; 0.5 for case 5.

**Read again:** G9.4, G9.11.

---

## Section C — Undo, unknown, disputed, reconciled (24 pts)

### C1 — Four words, three ways back

1. **Void.** The outcome is known, and the claim hasn't left for clearing. The sale leaves the batch, *and* a reversal message releases the hold. Without the message the customer's money stays blocked.
2. **Reversal**, repeated until it is confirmed. The outcome is unknown, and a reversal says "whatever happened, undo it". A refund could give away money that was never taken.
3. **Refund.** Debts already exist in several books. They can only be balanced by a new payment in the other direction.

Books of Bank B, the refund. Interchange is 200 × 0.80% = 1.60:

| Account | Debit | Credit |
|---|---|---|
| Payable to merchants: Café Luna (liability) | 200.00 | |
| Due from scheme settlement (asset) | | 198.40 |
| Interchange (expense) | | 1.60 |

The café received 200 − 3.00 = 197.00 for the sale and gives back 200.00. The affair costs it **3.00**, the merchant fee that isn't returned.

An **advice** says *how* something is communicated and not *what* happens. It reports a fact that can only be confirmed. A reversal can travel as a request or as an advice, and an advice can also report an additional sale.

**Marking:** three choices with reasons 1.5; the entry 1; the cost of 3.00 0.5; the meaning of advice 1.

**Read again:** G9.6.

### C2 — The late original at the whiteboard

**1. Messages in the order of arrival.**

```text
 Terminal                        Acquirer / scheme                     Bank A
   │ stores "sent"                     │                                  │
   │── 0100, ref 000451, 64.00 ───────▶│ stuck in a queue                 │
   │ 30 s: stores "reversal_pending"   │                                  │
   │── 0420, original 000451 ─────────▶│─────────────────────────────────▶│ never seen:
   │                                   │                                  │ store the marker
   │◀──────────── 0430 ────────────────│◀─────────────────────────────────│ confirm
   │ stores "reversed"                 │                                  │
   │                                   │── 0100, ref 000451 (late) ──────▶│ marker found:
   │                                   │◀──────── refused ────────────────│ no hold
```

**2. Bank A.** At the reversal it doesn't know the original. It must still confirm, because otherwise the terminal repeats the message for ever. And it must **remember** that 000451 is reversed. When the original arrives later, it finds the marker and refuses. Without the marker it would approve a payment that everybody else has buried. CHF 64.00 of the customer would be blocked, and nobody would release them. Both messages must be idempotent: a second `0420` has no further effect.

**3. States in the terminal.**

```text
 sent ── approved in time ──▶ approved
   │ └── declined ──────────▶ declined
   │ timeout, or restart with an open "sent"
   ▼
 reversal_pending ── 0430 ──▶ reversed
   ▲        │
   └────────┘ no answer: send again; late approval: log only
```

The arrow that must not exist goes from `reversal_pending` to `approved`. The waiter has already said "failed", and the customer may have paid in cash. Each state is stored *before* the message is sent, so that a power failure doesn't lose the open item.

Until here there is no ledger entry anywhere. An authorisation and its reversal change only the available balance.

**4. The sale is cleared anyway.** Acme Pay has a claim on the acquirer and no valid sale behind it, so it can't credit the café. Books of Acme Pay, when the report arrives:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` (asset) | 64.00 | |
| `suspense:receipts` (liability) | | 64.00 |

Books of Acme Pay, when the refund to the customer's card is accepted by the acquirer:

| Account | Debit | Credit |
|---|---|---|
| `suspense:receipts` (liability) | 64.00 | |
| `receivable:acquirer` (asset) | | 64.00 |

Both accounts are back at zero. The measure "reversed payments that appear in a clearing report" must be zero, so somebody now looks for the reason.

**Marking:** the messages in the right order 1.5; confirmation, marker and the damage without it 1.5; the states and the forbidden arrow 1; the two entries 2.

**Read again:** G9.7, G9.10.

### C3 — A dispute: book it, then decide

**1. Opening.** The money moves at the start, before anybody has examined the claim. Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` (liability) | 170.00 | |
| `expense:acquirer-fees` (expense) | 15.00 | |
| `receivable:acquirer` (asset) | | 165.00 |
| `income:merchant-fees` (income) | | 20.00 |

(R1 books the dispute fees on accounts of their own. The totals are the same, so accept both.) The merchant's balance goes from 60.00 to **−110.00**. It now owes Acme Pay money. If it disappears, the loss is Acme Pay's.

**2. The merchant wins.** Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` (asset) | 150.00 | |
| `merchant:cafe-luna` (liability) | | 150.00 |

The dispute fees stay lost. If the merchant loses, there is no further entry, because the money left at the opening.

**3. The decision.**

```text
 0.35 × 150  −  25  −  0.65 × 15   =   52.50 − 25.00 − 9.75   =   +17.75      defend
 break-even: (25 + 9.75) ÷ 0.35    =   99.29
```

Defending pays from about CHF 99.29. The fee of CHF 20 isn't in the formula, because it is lost in both cases. Automation lowers the 25.00 and moves the limit down.

**Marking:** opening entry and −110.00 2; the entry after a win 0.5; +17.75 and the decision 1; break-even 0.5.

**Read again:** G9.8.

### C4 — Three-way reconciliation

**1. The two matches.** Batch level: the net amounts of the report are 88.92 + 128.44 + 296.40 + 44.46 − 40.00 − 75.00 = 443.22. The bank shows 443.22. This match is complete.

Payment level, gross against gross:

| Item | Ledger | Report | Difference | Likely cause |
|---|---|---|---|---|
| P1 | 90.00 | 90.00 | 0.00 | Matched |
| P2 | 150.00 | 130.00 | 20.00 | Break: partial capture recorded wrongly, or an amount error |
| P3 | 75.00 | – | 75.00 | Timing: captured after the cut-off. It must be in the next report, otherwise it becomes a break |
| P4 | 300.00 | 300.00 | 0.00 | Matched |
| P5 | – | 45.00 | −45.00 | Break: unknown to us. Perhaps a timeout whose reversal never arrived |
| R1 | −40.00 | −40.00 | 0.00 | Matched |
| CB7 | – | −60.00 | 60.00 | A dispute that we haven't booked. Its deadline is running |
| **Total** | **575.00** | **465.00** | **110.00** | |

**2. The bridge.**

```text
 ledger total                                 575.00
 − P2, amount differs                          20.00
 − P3, next batch                              75.00
 + P5, unknown to us                           45.00
 − CB7, chargeback                             60.00
 = gross of the report                        465.00
 − fees 1.08 + 1.56 + 3.60 + 0.54 + 15.00      21.78
 = bank credit                                443.22        remainder 0.00
```

**3. The entry.** Books of Acme Pay. The matched part, at the report's amounts, is 90 + 130 + 300 − 40 = 480.00:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` (asset) | 443.22 | |
| `expense:acquirer-fees` (expense) | 21.78 | |
| `merchant:cafe-luna` (liability) | 60.00 | |
| `receivable:acquirer` (asset) | | 480.00 |
| `suspense:receipts` (liability) | | 45.00 |

Both sides are 525.00. The P5 money is here and we don't know why, so it waits in suspense and isn't income.

**4. The remaining balance** is 575.00 − 480.00 = **95.00**. The proof is the list of open items on this account: P2 with 20.00 and P3 with 75.00. After a correct reconciliation the balance of the receivable *is* that list. If the two differ, the reconciliation itself has an error. P5 is a break too, and it is open on the suspense account.

"Fees, probably" would have explained nothing: only 21.78 of the 131.78 are fees. And differences are never netted against each other, because +20 and −45 are two problems.

**Marking:** batch match 0.5; five findings with causes 2; bridge with remainder zero 1.5; balanced entry 2; 95.00 with the proof 1.

**Read again:** G9.10, G9.7.

### C5 — Charging someone who isn't there

1. Ana's click with a saved card is **customer-initiated**: she acts now. The monthly charge and the automatic top-up are **merchant-initiated**. The first is recurring, the second unscheduled. The test: does the customer do something at this moment that causes this payment?
2. The message says that the merchant starts the payment, that the card is stored and the reason is recurring, and it carries the network's reference of the first payment, in which Ana took part and was authenticated where that is required. Nobody is there to authenticate, so the message carries evidence instead. The issuer uses it to tell the charge from a thief with a stolen card number.
3. Two servers: a unique constraint on (agreement, period) allows one charge per month. The late retry: the provider may have forgotten the key by then, and the request would count as a new payment. So after the time window you ask for the status of the payment and don't send it again.

**Marking:** three classifications 1; the content of the message with the reason 1; unique constraint 0.5; status query after the key's lifetime 0.5.

**Read again:** G9.9, G9.7.

---

## Section D — Proof and security (14 pts)

### D1 — Fraud moves

A card payment should prove four things: the card is real, the person is the right one, the message is fresh and unchanged, and the person agreed. The chip proves the first and the third, because it calculates a new cryptogram for each payment. So copied stripe data are useless in a chip terminal, and counterfeit fraud falls.

The total stays equal because fraud moves to a place that doesn't ask for these proofs. Online, a stolen number and date may be enough. There neither the card nor the person is proven, and the control must be another one: 3-D Secure, risk checks, tokens. A chip card without a PIN also doesn't prove the person, so lost and stolen cards still work up to a limit.

**The leak.** Compare each number with what you would expect without any connection:

| Place | Misused cards seen there | Expected | Ratio |
|---|---|---|---|
| Supermarket | 48 | 60 × 80% = 48 | 1.0 |
| Hotel | 12 | 60 × 2% = 1.2 | **10** |

Investigate the hotel. The supermarket is only popular. Then find all cards that visited the hotel in the suspicious weeks, and watch or replace them before they are misused.

**Marking:** the four proofs and what the chip gives 1; the move to channels without the proof 1; the two ratios and the hotel 1.

**Read again:** G10.1.

### D2 — Two answers for the auditor

**1. The offline payment.** `40` is a transaction certificate (TC): approved. Without a connection, the **chip** approved on behalf of the issuer, within rules that the issuer wrote into it. So the **issuer** carries the credit risk, and learns of the purchase from the clearing file. The terminal must have followed the rules. `80` would be an ARQC: "ask my issuer". Then nothing is approved until the issuer has checked the cryptogram and answered. (`00` would mean refused.)

**2. The PIN.** "The readable PIN exists in two kinds of places: inside the sealed keypad, and for a moment inside hardware security modules (HSMs). The keypad puts it into a PIN block, mixed with the card number, and encrypts it. At each company on the way an HSM translates the block from one key to the next with a single command. Our software sees only two ciphertexts. There is no command that returns a PIN or a key. Only the issuer's HSM compares it.

Each key is bound to one purpose, so a PIN key can't be used as a data key. The first keys were created in a ceremony with dual control and split knowledge, so no person knows a complete key.

The stolen terminal reveals nothing about yesterday. With DUKPT each payment has its own key, and the terminal deletes what led to earlier keys. A thief learns at most the present state of this one device. The base key was never in it. With this state the thief could calculate the *future* keys of this terminal, so we block its id as soon as the theft is known. The other terminals aren't affected."

**Marking:** chip approved, issuer carries the risk, meaning of `80` 1.5; keypad, HSM translation and no command that returns the PIN 1.5; one key per payment and no way back to earlier keys 0.75; the stolen terminal's id is blocked, because of its future keys 0.25.

**Read again:** G10.2, G10.4.

### D3 — 3-D Secure as a calculation

**1. The limit.** With margin m = 45, cost k = 105, dispute fee f = 25 and x = 5% lost customers:

```text
 p  =  m · x ÷ (m · x + k + f)  =  2.25 ÷ (2.25 + 130)  =  1.7 %
```

For an order with 1% risk, don't ask, if the law leaves you the choice. For 3%, ask. ⚠️ The formula looks at one sale. The schemes also count fraud per merchant, so the real limit should be lower than the formula says.

**2. Who bears the loss.**

| Case | Loss normally with |
|---|---|
| (a) Fraud after `Y` | Issuer |
| (b) Exemption requested by the acquirer | Merchant's side |
| (c) `U`, authorised anyway | Merchant |
| (d) Parcel never came | Merchant. The shift covers fraud only |

**3. The browser's message proves nothing.** Anybody can type `?status=success`. The server fetches the result itself from the 3DS server, checks that it belongs to this payment with the same amount, currency and merchant, that it is fresh and that it hasn't been used before. Only then it authorises, with the proof in the message. And `Y` isn't a payment: the issuer can still refuse for lack of money.

**Marking:** 1.7% and both decisions 1.5; four cases 1.5; result fetched by the server and bound to the payment 1.

**Read again:** G10.5.

### D4 — One lost bag, five answers

| Thing | What happens | Why |
|---|---|---|
| Card number | Closed for ever, also on the scheme's list of blocked cards. New number for the new card | The number may be copied. Without the scheme's list, stand-in would still approve it |
| Token in the watch | Switched off | This device is lost |
| Token in the phone | Stays, and now points to the new number | A device token is bound to one device, and Beat has it. He can pay at once |
| Subscription with the PSP's own token | Fails, unless the PSP gets the new number from an updater or holds a network token behind its own | A PSP token points to the old number in the PSP's vault |
| Hotel bill on Monday | Booked to Beat's account | Closing stops new authorisations. Clearings and refunds belong to the account and still find it by the old number |

**Marking:** number and watch 1; phone and subscription 1; the late bill 1.

**Read again:** G11.3, G10.6.

---

## Section E — Issuing and the launch decision (16 pts)

### E1 — The pooled account that looks right

No. The customers with a positive balance are owed 320 + 180 = **500.00**, and only 455.00 are there. The colleague has netted Beat's debt against the others' money. Beat's 45.00 can't pay Ana. All three ledgers agree, and there is still a gap.

**Acme Pay** must add **45.00** from its own money today, and then collect it from Beat. If it can't, it is Acme's loss under the usual programme contract. The daily check must compare the sum of the *positive* balances with the pooled account, and list negative balances separately.

If Acme Pay fails tonight, **Bank A** must pay the scheme for all valid sales. It is the issuer and the member of the scheme. Work can be outsourced, but this promise can't. That is why it takes a reserve from Acme and wants to be able to read the names and balances behind the pooled account without Acme's help.

**Marking:** 500 against 455, gap 45, no netting 1.5; Acme adds the money 0.5; Bank A pays, with the reason 1.

**Read again:** G11.1.

### E2 — The authorisation service

**1. Order: cheap to expensive.** Read the message and verify the cryptogram. Then card state, the customer's controls and limits from memory. Then the fraud score, with a hard time limit, for example 50 ms. Last comes the balance check together with the hold, as one atomic step. Store the decision with its inputs and its reason, and answer. Only the **fraud score** may be replaced. Without the cryptogram we accept copies, and without the balance we lend blindly.

**2. Missing parts.** If the model is silent, the call ends after its limit, and a rule approved by the business decides: approve small or chip payments, refuse larger online ones. The stored reason says `fallback`. If the balance isn't reachable, we give no answer of our own. The scheme stands in with the limits that we set in advance, at our risk, and we process its advices later.

**3. The threshold.**

| Refuse from | Missed fraud | Refused honest customers | Total |
|---|---|---|---|
| 95 | 90 × 120 = 10,800 | 150 × 4 = 600 | 11,400 |
| **90** | 50 × 120 = 6,000 | 600 × 4 = 2,400 | **8,400** |
| 70 | 15 × 120 = 1,800 | 4,000 × 4 = 16,000 | 17,800 |

I recommend 90. The strictest setting stops the most fraud and is the most expensive. The best threshold depends on the two prices, so it is a business decision and not a property of the model.

**Marking:** order, and only the score replaceable 1; both missing parts 1.5; three totals and the choice 1.5.

**Read again:** G11.2.

### E3 — Twenty francs short

**1. Interest.** From 6 March to 25 April are 50 days for the whole 800. The unpaid 20 run for six more days, from 25 to 30 April.

```text
 800 × 50  =  40,000
  20 ×  6  =     120
              40,120  × 12 % ÷ 365  =  13.19
```

She paid 97.5% of the bill and lost the grace period for all of it. The grace period is a discount on interest, under the condition of payment in full.

**2. Entries.** Books of Bank A, 25 April:

| Account | Debit | Credit |
|---|---|---|
| Settlement account (asset) | 780.00 | |
| Owed by cardholders: Ana (asset) | | 780.00 |

Books of Bank A, 30 April:

| Account | Debit | Credit |
|---|---|---|
| Card interest receivable: Ana (asset) | 13.19 | |
| Interest income (income) | | 13.19 |

Only the interest is income. The 780.00 turn one asset into another.

**3. Points.** Expected cost: 800 × 0.005 × 80% = **3.20**. The bank books it when Ana buys, because the promise is made then: debit rewards (expense), credit liability for points (liability). In a system the points are earned at clearing, so that a cancelled authorisation leaves none. Interchange is 800 × 0.44% = 3.52. The purchase brings the bank 3.52 before the points and **0.32** after them. Scheme fees, fraud, funding and service must still be paid from this. So a customer who always pays in full can be unprofitable on the card alone.

**Marking:** 13.19 with the day count 1.5; the two entries 1; points of 3.20, booked at the purchase as a liability 1; 3.52 and 0.32 0.5.

**Read again:** G11.4, G11.6.

### E4 — What would stop the launch

"I wouldn't launch this plan. Each point is a decision about money or data, although it looks like a feature."

| Point | Risk | Who carries the loss | My condition |
|---|---|---|---|
| Offline for 24 hours, everything approved | An offline sale without the issuer's or the chip's approval is a loan to strangers. A lost device also loses its stored sales | The merchant, or Acme Pay if its contract says so | Off by default. Limits per payment, per device and in time. The merchant agrees in writing, and the terminal shows clearly that it is offline |
| New request after a timeout | A timeout is an unknown outcome. Up to three more holds, and later up to three more charges, for one purchase | The customer first. Then us, with refunds and disputes | One payment id per bill. After a timeout a reversal that names the original, stored first and repeated until it is confirmed. No new attempt while one is unknown |
| Converted amount as the default | Conversion without the customer's choice is prohibited by the scheme's rules, and the customer can dispute the payment | The merchant's side | The local currency is the default. Conversion only after a choice before the authorisation, with rate and mark-up shown. Store the choice as evidence |
| Raw messages in the warehouse | Card numbers leave the vault, and the warehouse, its backups, dashboards and users enter the PCI DSS scope. PIN blocks and security codes may never be kept after the authorisation, not even encrypted | Acme Pay | Export only selected fields with a token in place of the card number. Weekly search for card numbers in logs and tables |
| Next-day payout for all, new limits for all terminals on Sunday | Payout before delivery is unsecured lending. One wrong limit stops 12,000 shops on Monday morning | The acquiring side for the merchants, Acme Pay for the outage | Underwriting per merchant: days to delivery, then delay, reserve or capture on shipment. Parameters with a plausibility check and a second person, rolled out in waves (office, 1%, 10%, rest), with automatic return to the old version |

"Two weeks may be enough for a pilot with one terminal model, no offline mode, no currency choice, and merchants who deliver at once. The plan as written needs the state machine for unknown outcomes and the reconciliation first."

**Marking:** 1 point per line of the plan: half for the risk with its loser, half for a concrete change. "Be careful" or "test more" isn't a change.

**Read again:** G9.1, G9.7, G9.11, G10.7, G10.8, G8.6.

---

## After the exam

- C2 and C4 are the proof of stage 3. If one of them cost you more than two points, draw it again tomorrow without notes.
- Lost points on entries: write the class of each account next to it first. Most errors are a liability treated like an asset.
- Lost points on "who loses": go back to the rule of G8.2. Each party answers for the customer it brought in.
