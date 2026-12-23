# R1 — Posting catalogue

> The ledger entries for every event, with one chart of accounts. Look up the event, copy the accounts, replace the amounts.

**Level:** reference · **Version:** 1, 22 December 2026 · **Used by:** G14, G15, all projects

---

## 1. How to read an entry

| Part | Meaning |
|---|---|
| Letter and number | Name of the event in this catalogue. **W** wallet, **M** card sales, **P** payouts, **D** disputes, **F** fees and taxes, **E** errors, **I** issuer, **Q** acquirer, **N** merchant, **A** transfers in banks' books, **X** currencies, **L** loans |
| Kind | Value of `transactions.kind` (G14.1) and name of the posting rule in section 17 |
| Key | Pattern of the idempotency key. The same event always produces the same key, so it is booked once |
| Information | The message or decision that causes the posting |
| Money | What moves at a bank or central bank at this moment, if anything |
| Books of … | Whose ledger. An event can need entries in several ledgers |

Conventions:

- Amounts are examples in CHF unless a currency is shown. All rates and fees are invented. In code, amounts are integers in minor units, a debit is positive and a credit negative.
- The merchant fee is 1.50% and the acquirer's fee 1.20%, as in G14.2.
- The three events **ordered**, **confirmed** and **returned** are always three transactions. A later event never changes an earlier entry (G14.5).
- `payout:in-transit`, `withdrawal:in-transit` and `suspense:receipts` are liabilities: the money is still at our bank, and we still owe it to somebody.

## 2. Chart of accounts

### 2.1 Acme Pay, the payment company

`<…>` stands for the owner of the balance. A `+` marks accounts that G14.2 doesn't have; the others are identical in code, number and type. Names that G14.3 to G14.13 introduce are used unchanged.

| GL code | Ledger code | Type | The balance means | Confirmed by |
|---|---|---|---|---|
| 1010 | `bank:operating` | asset | Our own money at the bank | Bank statement |
| 1020 | `bank:customer-funds` | asset | Customer money at the bank | Bank statement |
| 1020 | `bank:customer-funds:<bank>` + | asset | Customer money at one of several banks | Bank statement |
| 1030 | `bank:prefunding` + | asset | Money placed in advance at a rail or payout partner | Partner's statement |
| 1040 | `pool-transfer:in-transit` + | asset | Customer money on its way between two of our banks | Both bank statements |
| 1100 | `receivable:acquirer` | asset | Card sales the acquirer hasn't paid yet | Acquirer's report |
| 1110 | `receivable:rail:<rail>` + | asset | Incoming transfers credited to customers, not yet settled to us | Rail's settlement report |
| 1120 | `receivable:merchant-fees` + | asset | Fees invoiced to merchants, not paid yet | Invoice list |
| 1500 | `tax:vat-recoverable` + | asset | VAT we paid to suppliers and may recover | Supplier invoices, tax return |
| 1900 | `suspense:payments` + | asset | Money that left our bank account for a reason not known yet | Internal work list |
| 2010 | `wallet:<customer>` | liability | Owed to a wallet customer | The customer |
| 2020 | `merchant:<id>` | liability | Owed to a merchant, after our fee | The merchant's statement |
| 2021 | `merchant:<id>:pending` + | liability | Owed to a merchant, not payable yet | Contract, merchant's statement |
| 2022 | `merchant:<id>:available` + | liability | Owed to a merchant, payable now | The merchant's statement |
| 2030 | `merchant:<id>:reserve` | liability | Held back in case of later chargebacks | Contract, merchant's statement |
| 2100 | `payout:in-transit` | liability | Merchant payouts sent to the bank, not confirmed | Bank confirmation |
| 2110 | `withdrawal:in-transit` + | liability | Wallet withdrawals sent to the bank, not confirmed | Bank confirmation |
| 2200 | `payable:suppliers` + | liability | Invoices of suppliers, not paid yet | Supplier's invoice |
| 2300 | `tax:vat-payable` + | liability | VAT charged to customers, owed to the tax office | Tax return |
| 2310 | `tax:withheld` + | liability | Tax kept back from a payout, owed to the tax office | Tax return |
| 2400 | `deferred:fees` + | liability | Fees received for a period that isn't over | Contract, schedule |
| 2900 | `suspense:receipts` | liability | Money received, owner not known yet | Internal work list |
| 3010 | `equity:capital` | equity | Paid in by the owners | Contracts, bank |
| 4010 | `income:merchant-fees` | income | Fees we charged to merchants | Fee calculation |
| 4020 | `income:customer-fees` + | income | Fees we charged to wallet customers | Fee calculation |
| 4030 | `income:dispute-fees` + | income | Fees for handling disputes, charged to merchants | Dispute list |
| 4040 | `income:fx-result` + | income | Result of currency positions, realised and unrealised | Revaluation report |
| 4050 | `income:float-interest` + | income | Interest on customer money, where law and contract allow us to keep it | Bank statement |
| 5010 | `expense:acquirer-fees` | expense | What the acquirer charged us | Acquirer's report |
| 5020 | `expense:merchant-losses` | expense | Merchant debts we can't collect | Decision, documented |
| 5030 | `expense:bank-fees` + | expense | What banks charged us | Bank statement, invoice |
| 5040 | `expense:dispute-fees` + | expense | What the acquirer charged us per dispute | Acquirer's report |
| 5050 | `expense:operating-losses` + | expense | Losses from our own errors | Decision, documented |
| 5060 | `expense:fraud-losses` + | expense | Losses from fraud that nobody refunds | Case file |
| 5070 | `expense:promotions` + | expense | Bonuses and goodwill credits to customers | Campaign list, case file |
| 5080 | `expense:rounding` + | expense | Rounding differences below the agreed limit | Reconciliation report |
| 5090 | `expense:software` + | expense | Software and services, as an example of other costs | Supplier invoices |

Accounts for several currencies (G14.6). Each account has one currency, and its code ends with it.

| Ledger code | Type | The balance means |
|---|---|---|
| `wallet:<customer>:<ccy>` | liability | Owed to the customer in this currency |
| `bank:<ccy>` | asset | Customer money at the bank in this currency; short for `bank:customer-funds:<ccy>` |
| `fx:position:<ccy>` | asset | Debit: we are short of this currency. Credit: we are long |
| `fx:receivable:<ccy>` | asset | Bought from a bank, not delivered yet |
| `fx:payable:<ccy>` | liability | Sold to a bank, not delivered yet |
| `fx:revaluation:chf` | asset | Difference between booked and current value of open positions |

⚠️ The numbers 1010 to 5080 follow a common habit and are not an official scheme. Some countries prescribe one. Finance decides the GL column, and engineers keep the ledger codes.

### 2.2 Other books in this catalogue

| Books | Ledger code | Type | The balance means |
|---|---|---|---|
| Banks | `bank:central-bank` | asset | The bank's money at the central bank |
| Banks | `deposit:<customer>` | liability | Owed to a customer on an account |
| Banks | `transfer:in-transit` | liability | Transfers accepted, not cleared yet |
| Banks | `clearing:interbank` | asset or liability | Open with other banks in the current cycle. Debit: they owe us |
| Banks | `nostro:<bank>:<ccy>` | asset | Our money at another bank |
| Banks | `vostro:<bank>:<ccy>` | liability | Another bank's money with us |
| Banks | `cash:atm`, `cash:vault` | asset | Banknotes in the machine, in the vault |
| Issuer | `payable:scheme-settlement` | liability | Owed to the card scheme for cleared sales |
| Issuer | `card-loan:<customer>` | asset | Owed by a credit card customer |
| Issuer | `receivable:disputes` | asset | Provisional credits to cardholders, not yet recovered |
| Issuer | `income:interchange` | income | The issuer's part of the fee |
| Acquirer | `receivable:scheme-settlement` | asset | Cleared sales the scheme hasn't paid yet |
| Acquirer | `payable:scheme-fees` | liability | Fees owed to the scheme |
| Acquirer | `expense:interchange`, `expense:scheme-fees` | expense | What the acquirer pays to issuer and scheme |
| Lender | `loan:<customer>` | asset | Capital that the borrower owes |
| Lender | `interest-receivable:<customer>` | asset | Interest earned, not paid yet |
| Lender | `allowance:credit-losses` | asset with a credit balance | Expected losses, deducted from the loans |
| Lender | `income:interest`, `expense:credit-losses` | income, expense | Interest earned; losses on loans |
| Bank | `interest-payable:<customer>`, `expense:interest` | liability, expense | Interest owed on deposits; its cost |
| Merchant | `receivable:acme-pay`, `income:sales`, `expense:payment-fees`, `expense:chargebacks` | asset, income, expense, expense | The café's own books |
| Central bank | `reserve:<bank>` | liability | Owed to a bank |

### 2.3 The same account under other names

| Here | In G2 and G5 | In `lab/01_PROOFS.md` |
|---|---|---|
| `wallet:<customer>` | Owed to Ana; Wallet: Ana | |
| `merchant:<id>` | Owed to Café Luna; Payable to merchants | `merchant:<id>:pending` |
| `receivable:acquirer` | Due from acquirer | `acquirer:receivable` |
| `bank:customer-funds` | Safeguarding account | |
| `bank:operating` | Own account; Bank account | |
| `payout:in-transit` | Payments in transit | |
| `suspense:receipts` | Unidentified receipts; Incoming payments to credit | |
| `deposit:<customer>` | Deposits: Ana | |
| `bank:central-bank` | Reserves at the central bank; Settlement account | |
| `reserve:<bank>` | Reserve account: Bank A | |
| `payable:scheme-settlement`, `receivable:scheme-settlement` | Due to, Due from scheme settlement | |
| `clearing:interbank` | Clearing; Due to clearing; Due from settlement of instant transfers | |

G14.1 uses `income:fees` for `income:merchant-fees`.

## 3. Wallet events

### W1 · Owners pay in capital

Kind `capital` · key `capital:<id>`

**Information:** Bank statement line. **Money:** The owners' bank pays our own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 1,000.00 | |
| `equity:capital` | | 1,000.00 |

### W2 · Top-up by bank transfer

Kind `top_up` · key `bank-credit:<statement line id>`

**Information:** Bank's credit notification with Ana's reference. **Money:** Arrives in the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 200.00 | |
| `wallet:ana` | | 200.00 |

### W3 · Money arrives, owner unknown

Kind `receipt_unidentified` · key `bank-credit:<statement line id>`

**Information:** Credit notification without a usable reference. **Money:** Arrives in the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 75.00 | |
| `suspense:receipts` | | 75.00 |

Every item needs an owner and an age (G14.13).

### W4 · Unknown receipt assigned

Kind `receipt_assigned` · key `assign:<statement line id>`

**Information:** Decision with evidence. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `suspense:receipts` | 75.00 | |
| `wallet:beat` | | 75.00 |

### W5 · Unknown receipt sent back

Kind `receipt_sent_back` · key `return-order:<statement line id>`

**Information:** Payment order to the bank. **Money:** None yet; P2 follows.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `suspense:receipts` | 75.00 | |
| `payout:in-transit` | | 75.00 |

W4 and W5 exclude each other. One unique key per statement line for both outcomes stops a double use.

### W6 · Top-up by card

Kind `top_up_card` · key `sale:<payment id>`

**Information:** Capture sent to the acquirer. **Money:** None yet; M2 follows.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 50.00 | |
| `wallet:ana` | | 50.00 |

The acquirer's fee appears at settlement, as in M2. Until settlement Acme lends Ana the money, and the chargeback risk stays with Acme (D9). G14.8 closes the gap on the same day with own money (W13) and lets the acquirer pay to the own account; M2 then debits `bank:operating`.

### W7 · Instant transfer received, rail not settled to us yet

Kind `rail_credit` · key `rail-in:<rail's payment id>`

**Information:** The rail's credit message. **Money:** None yet. We credit the customer first.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:rail:instant` | 60.00 | |
| `wallet:ana` | | 60.00 |

With settlement in the same second, skip W7 and W8 and book W2.

### W8 · The rail settles

Kind `rail_settlement` · key `rail-cycle:<cycle id>`

**Information:** Settlement report of the cycle. **Money:** Arrives in the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 60.00 | |
| `receivable:rail:instant` | | 60.00 |

### W9 · Transfer between two wallets

Kind `wallet_transfer` · key `transfer:<id>`

**Information:** Ana's order in the app. **Money:** None at any bank.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana` | 30.00 | |
| `wallet:beat` | | 30.00 |

### W10 · Wallet payment to a merchant

Kind `wallet_payment` · key `wallet-payment:<id>`

**Information:** Ana's order in the app. **Money:** None at any bank.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana` | 20.00 | |
| `merchant:cafe-luna` | | 19.80 |
| `income:merchant-fees` | | 0.20 |

The 0.20 is now our money inside the customer account: sweep it (M10).

### W11 · Withdrawal ordered

Kind `withdrawal_sent` · key `withdrawal:<id>`

**Information:** Payment order to the bank. **Money:** None yet; P2 follows.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana` | 81.00 | |
| `withdrawal:in-transit` | | 80.00 |
| `income:customer-fees` | | 1.00 |

Here with a fee of 1.00. Confirmation, rejection and return follow P2, P3 and P4, with `withdrawal:in-transit` and `wallet:ana` in the place of the payout and the merchant. Decide whether the fee goes back.

### W12 · Bonus or goodwill credit

Kind `promotion` · key `promotion:<campaign>:<customer>`

**Information:** Campaign rule or case decision. **Money:** W13 must follow on the same day.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:promotions` | 5.00 | |
| `wallet:ana` | | 5.00 |

### W13 · Own money moved into the customer account

Kind `own_funds_in` · key `funding:<id>`

**Information:** Payment order between our two accounts. **Money:** From the own account to the customer account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 5.00 | |
| `bank:operating` | | 5.00 |

Needed after every event in which customers' claims grow at our cost, or in which the customer account pays a cost of ours: W12, D6, D9, F8, E3, E5, E7.

### W14 · Prefunding of an instant rail or partner

Kind `prefunding` · key `prefunding:<id>`

**Information:** Payment order to the partner. **Money:** From the own account to the partner.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:prefunding` | 500.00 | |
| `bank:operating` | | 500.00 |

G16.6 plans the amount.

### W15 · Withdrawal paid out of prefunding

Kind `withdrawal_prefunded` · key `withdrawal:<id>:confirmed`

**Information:** Rail's confirmation. **Money:** From the prefunded account to the customer's bank.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `withdrawal:in-transit` | 80.00 | |
| `bank:prefunding` | | 80.00 |

Replaces P2.

### W16 · Prefunding refilled from customer money

Kind `prefunding_refill` · key `prefunding-refill:<id>`

**Information:** Payment order. **Money:** From the customer account to the partner.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:prefunding` | 80.00 | |
| `bank:customer-funds` | | 80.00 |

Only up to the withdrawals already paid out of prefunding (W15).

### W17 · Customer money moved to a second bank: order

Kind `pool_transfer_sent` · key `pool-transfer:<id>`

**Information:** Payment order to Bank A. **Money:** Leaves the account at Bank A.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `pool-transfer:in-transit` | 1,000.00 | |
| `bank:customer-funds:bank-a` | | 1,000.00 |

With several banks, each one has its own account `bank:customer-funds:<bank>` (G14.8).

### W18 · Customer money moved to a second bank: arrival

Kind `pool_transfer_arrived` · key `pool-transfer:<id>:arrived`

**Information:** Credit on the statement of Bank B. **Money:** Arrives at Bank B.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds:bank-b` | 1,000.00 | |
| `pool-transfer:in-transit` | | 1,000.00 |

### W19 · Interest on customer money

Kind `float_interest` · key `bank-credit:<statement line id>`

**Information:** Statement line. **Money:** Arrives in the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 30.00 | |
| `income:float-interest` | | 30.00 |

Only where law and contract let the company keep it (G14.8). Then sweep it (M10).

## 4. Card sales, settlement and reserve

### M1 · Card sale captured

Kind `card_sale` · key `sale:<payment id>`

**Information:** Capture, sent to the acquirer. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 100.00 | |
| `merchant:cafe-luna` | | 98.50 |
| `income:merchant-fees` | | 1.50 |

A partial capture uses the captured amount, never the authorised one.

### M2 · Acquirer settles net

Kind `settlement` · key `batch:<batch id>`

**Information:** Settlement report, then the bank's credit notification. **Money:** Arrives in the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 98.80 | |
| `expense:acquirer-fees` | 1.20 | |
| `receivable:acquirer` | | 100.00 |

One posting per batch, built from its lines (G14.7).

### M3 · Acquirer settles gross

Kind `settlement` · key `batch:<batch id>`

**Information:** As M2. **Money:** Arrives in full.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 100.00 | |
| `receivable:acquirer` | | 100.00 |

The fee comes as an invoice: M4 and M5.

### M4 · Acquirer's fee invoiced

Kind `fee_invoice` · key `invoice:<supplier>:<number>`

**Information:** Invoice. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:acquirer-fees` | 1.20 | |
| `payable:suppliers` | | 1.20 |

### M5 · Fee invoice paid

Kind `fee_paid` · key `invoice:<supplier>:<number>:paid`

**Information:** Payment order, bank statement. **Money:** Leaves the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `payable:suppliers` | 1.20 | |
| `bank:operating` | | 1.20 |

### M6 · Merchant's money becomes payable

Kind `funds_available` · key `available:<payment id>`

**Information:** None outside; a date in the contract. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna:pending` | 98.50 | |
| `merchant:cafe-luna:available` | | 98.50 |

Only in a ledger with two accounts per merchant (G14.3). Then M1 credits `:pending`; payouts, refunds and chargebacks use `:available`.

### M7 · Refund, our fee is kept

Kind `refund` · key `refund:<refund id>`

**Information:** Refund message to the acquirer. **Money:** None yet; the acquirer deducts it from the next batch.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 40.00 | |
| `receivable:acquirer` | | 40.00 |

### M8 · Refund, our fee is returned

Kind `refund` · key `refund:<refund id>`

**Information:** As M7. **Money:** As M7.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 39.40 | |
| `income:merchant-fees` | 0.60 | |
| `receivable:acquirer` | | 40.00 |

1.50% of 40.00 is 0.60. The contract decides between M7 and M8.

### M9 · Reserve held back

Kind `reserve_held` · key `reserve:<payment id>`

**Information:** None outside; shown on the statement. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 10.00 | |
| `merchant:cafe-luna:reserve` | | 10.00 |

Release after the agreed period: the same entry with the sides exchanged, kind `reserve_released`.

### M10 · Margin moved out of the customer account

Kind `margin_sweep` · key `sweep:<day>`

**Information:** Payment order between our two accounts. **Money:** From the customer account to the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 0.30 | |
| `bank:customer-funds` | | 0.30 |

Amount: what is left after all customer claims are covered (section 16, rule 5).

### M11 · Marketplace sale with a split

Kind `card_sale` · key `sale:<payment id>`

**Information:** Capture with split instructions. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 100.00 | |
| `merchant:seller-1` | | 85.00 |
| `merchant:platform` | | 13.50 |
| `income:merchant-fees` | | 1.50 |

The platform is a merchant with its own balance (G12.9). G14.10 adds fees and taxes per party.

### M12 · Partial refund of a split sale

Kind `refund` · key `refund:<refund id>`

**Information:** As M7. **Money:** As M7.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:seller-1` | 34.52 | |
| `merchant:platform` | 5.48 | |
| `receivable:acquirer` | | 40.00 |

Divided over what each party still has from this sale, 85.00 and 13.50, and rounded so that the sum is exact (G14.10).

## 5. Payouts

### P1 · Payout ordered

Kind `payout_sent` · key `payout:<id>`

**Information:** Payment order to the bank. **Money:** None yet.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 98.50 | |
| `payout:in-transit` | | 98.50 |

### P2 · Payout executed

Kind `payout_confirmed` · key `payout:<id>:confirmed`

**Information:** Bank's confirmation or statement line. **Money:** Leaves the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit` | 98.50 | |
| `bank:customer-funds` | | 98.50 |

### P3 · Payout rejected before execution

Kind `payout_rejected` · key `payout:<id>:rejected`

**Information:** Bank's rejection with a reason. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit` | 98.50 | |
| `merchant:cafe-luna` | | 98.50 |

Only after a definite rejection. A timeout is no rejection: the amount stays in transit.

### P4 · Payout returned after execution

Kind `payout_returned` · key `payout:<id>:returned`

**Information:** Return with a reason code (R7). **Money:** Comes back to the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 98.50 | |
| `merchant:cafe-luna` | | 98.50 |

P2 stays in the books. The bank statement shows both movements.

### P5 · Bank charges us for payouts

Kind `bank_fee` · key `bank-fee:<statement line id>`

**Information:** Statement line. **Money:** Leaves the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:bank-fees` | 0.40 | |
| `bank:operating` | | 0.40 |

If the bank deducts it from the customer account, add W13.

### P6 · Instant payout for a fee

Kind `payout_sent` · key `payout:<id>`

**Information:** Payment order to the bank. **Money:** None yet; P2 follows.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 98.50 | |
| `payout:in-transit` | | 97.50 |
| `income:merchant-fees` | | 1.00 |

If the acquirer hasn't paid yet, P2 uses other money: fund it first with W13.

## 6. Disputes

### D1 · Chargeback received

Kind `chargeback` · key `chargeback:<case id>`

**Information:** Chargeback record from the acquirer. **Money:** None at our bank; the acquirer deducts it from the next batch.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 100.00 | |
| `receivable:acquirer` | | 100.00 |

The merchant's balance may become negative. Book it anyway.

### D2 · Acquirer's dispute fee

Kind `dispute_fee_cost` · key `chargeback:<case id>:fee-cost`

**Information:** Line in the settlement report. **Money:** As D1.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:dispute-fees` | 15.00 | |
| `receivable:acquirer` | | 15.00 |

G9.8 shows D1 to D3 as one entry and uses `expense:acquirer-fees` and `income:merchant-fees`. The totals are the same; separate accounts show the cost of disputes.

### D3 · Dispute fee charged to the merchant

Kind `dispute_fee` · key `chargeback:<case id>:fee`

**Information:** Merchant's statement. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 20.00 | |
| `income:dispute-fees` | | 20.00 |

### D4 · Evidence accepted, dispute won

Kind `chargeback_won` · key `chargeback:<case id>:won`

**Information:** Decision from the acquirer. **Money:** None at our bank; the acquirer adds it to the next batch.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 100.00 | |
| `merchant:cafe-luna` | | 100.00 |

A new claim in the next stage is a new chargeback posting with its own key.

### D5 · Reserve used for a negative balance

Kind `reserve_used` · key `reserve-used:<case id>`

**Information:** Merchant's statement. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna:reserve` | 10.00 | |
| `merchant:cafe-luna` | | 10.00 |

### D6 · Merchant can't pay: loss

Kind `merchant_write_off` · key `write-off:<merchant id>:<decision id>`

**Information:** Documented decision. **Money:** None, but D7 must follow.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:merchant-losses` | 90.00 | |
| `merchant:cafe-luna` | | 90.00 |

### D7 · Own money covers the loss

Kind `own_funds_in` · key `funding:<id>`

**Information:** Payment order between our two accounts. **Money:** From the own account to the customer account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 90.00 | |
| `bank:operating` | | 90.00 |

The acquirer has taken 100.00 out of money that belongs to other merchants. D5 covered 10.00.

### D8 · Recovery after the write-off

Kind `merchant_recovery` · key `recovery:<statement line id>`

**Information:** Bank's credit notification. **Money:** Arrives in the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 30.00 | |
| `expense:merchant-losses` | | 30.00 |

Finance may prefer a separate income account.

### D9 · Chargeback of a card top-up that is already spent

Kind `top_up_loss` · key `chargeback:<case id>:loss`

**Information:** Chargeback record; case file. **Money:** None at our bank; W13 must follow.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:fraud-losses` | 50.00 | |
| `receivable:acquirer` | | 50.00 |

If the wallet still has the money, debit `wallet:ana` instead, kind `top_up_chargeback`.

## 7. Fees, taxes, rounding

### F1 · Sale with VAT on our fee

Kind `card_sale` · key `sale:<payment id>`

**Information:** Capture; the invoice shows the tax. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 100.00 | |
| `merchant:cafe-luna` | | 98.35 |
| `income:merchant-fees` | | 1.50 |
| `tax:vat-payable` | | 0.15 |

The rate of 10% is invented. Whether payment fees carry VAT depends on country and service (G14.10).

### F2 · Monthly fee taken from the balance

Kind `merchant_fee` · key `monthly-fee:<merchant id>:<month>`

**Information:** Invoice or statement. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 25.00 | |
| `income:merchant-fees` | | 25.00 |

### F3 · Tax withheld from a payout

Kind `tax_withheld` · key `withholding:<payout id>`

**Information:** Certificate or statement for the merchant. **Money:** None yet.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 2.00 | |
| `tax:withheld` | | 2.00 |

C4.4 explains the Colombian withholdings on card sales.

### F4 · Taxes paid

Kind `tax_paid` · key `tax:<kind>:<period>`

**Information:** Tax return, payment order. **Money:** Leaves the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `tax:vat-payable` | 0.15 | |
| `tax:withheld` | 2.00 | |
| `tax:vat-recoverable` | | 1.00 |
| `bank:operating` | | 1.15 |

The withheld 2.00 was customer money until F3: include it in the sweep (M10).

### F5 · Supplier invoice with VAT

Kind `fee_invoice` · key `invoice:<supplier>:<number>`

**Information:** Invoice. **Money:** None; M5 follows.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:software` | 10.00 | |
| `tax:vat-recoverable` | 1.00 | |
| `payable:suppliers` | | 11.00 |

### F6 · Yearly fee received in advance

Kind `fee_deferred` · key `annual-fee:<customer>:<year>`

**Information:** Customer accepts the plan. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana` | 12.00 | |
| `deferred:fees` | | 12.00 |

### F7 · One month of it is earned

Kind `fee_earned` · key `annual-fee:<customer>:<year>:<month>`

**Information:** None. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `deferred:fees` | 1.00 | |
| `income:customer-fees` | | 1.00 |

The bank transfer (M10) can follow F6 or F7, as the contract and finance decide.

### F8 · Settlement one Rappen short

Kind `settlement` · key `batch:<batch id>`

**Information:** Settlement report. **Money:** Arrives in the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 98.79 | |
| `expense:acquirer-fees` | 1.20 | |
| `expense:rounding` | 0.01 | |
| `receivable:acquirer` | | 100.00 |

Only below a written limit per batch. A larger difference is E4.

### F9 · Fee invoiced instead of deducted

Kind `merchant_fee_invoiced` · key `merchant-invoice:<number>`

**Information:** Invoice to the merchant. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:merchant-fees` | 2.20 | |
| `income:merchant-fees` | | 2.00 |
| `tax:vat-payable` | | 0.20 |

For merchants with gross settlement. M1 then credits the merchant with the full 100.00.

### F10 · The merchant pays the invoice

Kind `merchant_invoice_paid` · key `merchant-invoice:<number>:paid`

**Information:** Bank's credit notification. **Money:** Arrives in the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 2.20 | |
| `receivable:merchant-fees` | | 2.20 |

## 8. Errors, corrections, unexplained amounts

### E1 · Reversal of a wrong posting

Kind `reversal` · key `reversal:<original transaction id>`

**Information:** Correction request, approved by a second person. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `income:merchant-fees` | 250.00 | |
| `merchant:cafe-luna` | | 250.00 |

The mirror of the original (here a fee of 250.00 instead of 25.00). Generated by code, never typed. The rule for this kind is "exact mirror", not a list of accounts.

### E2 · Replacement

Kind `merchant_fee` · key `replacement:<original transaction id>`

**Information:** As E1; the merchant is told. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 25.00 | |
| `income:merchant-fees` | | 25.00 |

Uses the kind of the event it repeats. G14.5 covers closed periods.

### E3 · Payout sent twice, not recoverable

Kind `operating_loss` · key `loss:<case id>`

**Information:** Case file with decision. **Money:** None; W13 must follow.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:operating-losses` | 98.50 | |
| `merchant:cafe-luna` | | 98.50 |

The second payout was booked by P1 and P2, so the merchant's balance is −98.50. First try to set it off against later sales. A wallet loss works the same way with `wallet:<customer>`.

### E4 · Acquirer pays less than reported

Kind `settlement` · key `batch:<batch id>`

**Information:** Report says 98.80, bank says 95.80. **Money:** 95.80 arrives.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 95.80 | |
| `expense:acquirer-fees` | 1.20 | |
| `receivable:acquirer` | | 97.00 |

3.00 stay open in the receivable, visible and with an age.

### E5 · Open difference given up

Kind `difference_write_off` · key `difference:<batch id>`

**Information:** Decision with a limit per person. **Money:** None; W13 must follow.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:operating-losses` | 3.00 | |
| `receivable:acquirer` | | 3.00 |

### E6 · Unexplained debit on the bank account

Kind `bank_debit_unidentified` · key `bank-debit:<statement line id>`

**Information:** Statement line without a match. **Money:** Has left the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `suspense:payments` | 12.00 | |
| `bank:customer-funds` | | 12.00 |

### E7 · Explained: it was a bank fee

Kind `bank_debit_explained` · key `explain:<statement line id>`

**Information:** Bank's answer. **Money:** None; W13 must follow.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:bank-fees` | 12.00 | |
| `suspense:payments` | | 12.00 |

## 9. Card payment: the issuer

The same sale of 100.00 in all books: issuer (this section), acquirer (section 10), Acme Pay (M1, M2), merchant (section 11). The parts add up:

| Who keeps it | CHF | Booked in |
|---|---|---|
| Issuer, interchange | 0.70 | I1 |
| Scheme, scheme fee | 0.20 | Q2 |
| Acquirer: 1.20 − 0.70 − 0.20 | 0.30 | Q1, Q2 |
| Acme Pay: 1.50 − 1.20 | 0.30 | M1, M2 |
| Café Luna | 98.50 | N1 |
| Sum | 100.00 | |

### I1 · Debit card sale is cleared

Key `clearing:<scheme's reference>`

**Information:** Clearing record from the scheme. **Money:** None yet.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 100.00 | |
| `payable:scheme-settlement` | | 99.30 |
| `income:interchange` | | 0.70 |

The hold ends in the same database transaction (G14.3).

### I2 · Credit card sale is cleared

Key `clearing:<scheme's reference>`

**Information:** As I1. **Money:** None yet.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `card-loan:ana` | 100.00 | |
| `payable:scheme-settlement` | | 99.30 |
| `income:interchange` | | 0.70 |

### I3 · Settlement with the scheme

Key `scheme-day:<date>`

**Information:** Net advice from the scheme. **Money:** Leaves Bank A's account at the central bank.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `payable:scheme-settlement` | 99.30 | |
| `bank:central-bank` | | 99.30 |

In practice one net amount for all payments of the day.

### I4 · Cardholder pays the credit card bill

Key `bill:<statement id>:paid`

**Information:** Ana's transfer or direct debit. **Money:** None between banks, if she pays from Bank A.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 100.00 | |
| `card-loan:ana` | | 100.00 |

### I5 · Refund of 40.00 is cleared

Key `clearing:<scheme's reference>`

**Information:** Refund record. **Money:** None yet.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `payable:scheme-settlement` | 39.72 | |
| `income:interchange` | 0.28 | |
| `deposit:ana` | | 40.00 |

Assumes that the scheme returns the interchange, 0.70% of 40.00.

### I6 · Cardholder disputes, provisional credit

Key `dispute:<case id>`

**Information:** Ana's complaint. **Money:** None.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `receivable:disputes` | 100.00 | |
| `deposit:ana` | | 100.00 |

Whether and when the credit is due depends on law and contract.

### I7 · Chargeback sent

Key `dispute:<case id>:chargeback`

**Information:** Chargeback record to the scheme. **Money:** In the next settlement.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `payable:scheme-settlement` | 100.00 | |
| `receivable:disputes` | | 100.00 |

Without interchange, to keep the example short.

### I8 · Merchant's evidence is accepted

Key `dispute:<case id>:lost`

**Information:** Representment record. **Money:** In the next settlement.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 100.00 | |
| `payable:scheme-settlement` | | 100.00 |

Only if the provisional credit may be taken back.

### I9 · Fraud without a chargeback right

Key `dispute:<case id>:loss`

**Information:** Decision. **Money:** None.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `expense:fraud-losses` | 100.00 | |
| `receivable:disputes` | | 100.00 |

Instead of I7.

## 10. Card payment: the acquirer

### Q1 · Clearing file sent

Key `clearing:<scheme's reference>`

**Information:** Clearing file to the scheme. **Money:** None yet.

Books of Bank B (acquirer):

| Account | Debit | Credit |
|---|---|---|
| `receivable:scheme-settlement` | 99.30 | |
| `expense:interchange` | 0.70 | |
| `merchant:acme-pay` | | 98.80 |
| `income:merchant-fees` | | 1.20 |

Acme Pay is Bank B's merchant here. If the acquirer serves the café directly, the account is `merchant:cafe-luna`.

### Q2 · Scheme fee

Key `scheme-invoice:<number>`

**Information:** Scheme's invoice or fee record. **Money:** None yet.

Books of Bank B (acquirer):

| Account | Debit | Credit |
|---|---|---|
| `expense:scheme-fees` | 0.20 | |
| `payable:scheme-fees` | | 0.20 |

### Q3 · Scheme settles

Key `scheme-day:<date>`

**Information:** Net advice from the scheme. **Money:** Arrives in Bank B's account at the central bank.

Books of Bank B (acquirer):

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 99.30 | |
| `receivable:scheme-settlement` | | 99.30 |

### Q4 · Acquirer pays Acme Pay at Bank A

Key `payout:<batch id>`

**Information:** Settlement report to Acme; payment order. **Money:** From Bank B's to Bank A's account at the central bank.

Books of Bank B (acquirer):

| Account | Debit | Credit |
|---|---|---|
| `merchant:acme-pay` | 98.80 | |
| `bank:central-bank` | | 98.80 |

Books of Bank A (Acme's bank):

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 98.80 | |
| `deposit:acme-pay` | | 98.80 |

At the same moment Acme books M2.

### Q5 · Refund of 40.00

Key `clearing:<scheme's reference>`

**Information:** Refund record to the scheme. **Money:** In the next settlement.

Books of Bank B (acquirer):

| Account | Debit | Credit |
|---|---|---|
| `merchant:acme-pay` | 40.00 | |
| `receivable:scheme-settlement` | | 39.72 |
| `expense:interchange` | | 0.28 |

### Q6 · Chargeback

Key `dispute:<case id>:chargeback`

**Information:** Chargeback record from the scheme. **Money:** In the next settlement.

Books of Bank B (acquirer):

| Account | Debit | Credit |
|---|---|---|
| `merchant:acme-pay` | 100.00 | |
| `receivable:scheme-settlement` | | 100.00 |

The acquirer owes the scheme, even if its merchant can't pay.

## 11. The same payment: the merchant

### N1 · Sale

Key `sale:<receipt number>`

**Information:** Terminal receipt. **Money:** None.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acme-pay` | 98.50 | |
| `expense:payment-fees` | 1.50 | |
| `income:sales` | | 100.00 |

VAT on the sale is left out.

### N2 · Payout arrives

Key `bank-credit:<statement line id>`

**Information:** Payout report, bank statement. **Money:** Arrives at the café's bank.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 98.50 | |
| `receivable:acme-pay` | | 98.50 |

### N3 · Refund, fee kept by Acme

Key `refund:<receipt number>`

**Information:** Refund receipt. **Money:** None; deducted from the next payout.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `income:sales` | 40.00 | |
| `receivable:acme-pay` | | 40.00 |

### N4 · Chargeback with fee

Key `dispute:<case id>`

**Information:** Notice from Acme. **Money:** None; deducted from the next payout.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `expense:chargebacks` | 120.00 | |
| `receivable:acme-pay` | | 120.00 |

100.00 and the dispute fee of 20.00.

## 12. Transfers between accounts and banks

### A1 · Transfer inside one bank

Key `order:<id>`

**Information:** Ana's order. **Money:** None between banks.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 60.00 | |
| `deposit:beat` | | 60.00 |

The posting is the settlement.

### A2 · Transfer accepted

Key `order:<id>`

**Information:** Ana's order. **Money:** None yet.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 100.00 | |
| `transfer:in-transit` | | 100.00 |

### A3 · Transfer cleared, Beat credited

Key `cleared:<id>` / `incoming:<id>`

**Information:** Payment message through the clearing system. **Money:** None yet; Bank A owes the clearing, the clearing owes Bank B.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `transfer:in-transit` | 100.00 | |
| `clearing:interbank` | | 100.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` | 100.00 | |
| `deposit:beat` | | 100.00 |

### A4 · Cycle settled

Key `settled:<cycle id>`

**Information:** Settlement advice. **Money:** From Bank A's to Bank B's account at the central bank.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` | 100.00 | |
| `bank:central-bank` | | 100.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 100.00 | |
| `clearing:interbank` | | 100.00 |

Books of the central bank:

| Account | Debit | Credit |
|---|---|---|
| `reserve:bank-a` | 100.00 | |
| `reserve:bank-b` | | 100.00 |

In practice net amounts of all payments in the cycle (G5.4).

### A5 · Transfer with gross settlement in real time

Key `settled:<id>`

**Information:** Payment message and settlement in one step. **Money:** As A4, per payment.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 100.00 | |
| `bank:central-bank` | | 100.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 100.00 | |
| `deposit:beat` | | 100.00 |

Books of the central bank:

| Account | Debit | Credit |
|---|---|---|
| `reserve:bank-a` | 100.00 | |
| `reserve:bank-b` | | 100.00 |

Reservations at the payer's bank and at the settlement system are holds, not postings. Bre-B inter-bank payments (C3.5) and other gross instant rails follow this row.

### A6 · Transfer rejected before clearing

Key `rejected:<id>`

**Information:** Rejection with a reason code. **Money:** None.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `transfer:in-transit` | 100.00 | |
| `deposit:ana` | | 100.00 |

### A7 · Transfer returned after the credit

Key `return:<id>` / `returned:<id>`

**Information:** Return message with a reason code. **Money:** In the next cycle, from Bank B to Bank A.

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `deposit:beat` | 100.00 | |
| `clearing:interbank` | | 100.00 |

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` | 100.00 | |
| `deposit:ana` | | 100.00 |

### A8 · Incoming transfer can't be credited yet

Key `incoming:<id>`

**Information:** Payment message, account unclear. **Money:** As A3 or A5.

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` | 100.00 | |
| `suspense:receipts` | | 100.00 |

Then credit the customer, or return it as in A7, with `suspense:receipts` on the debit side.

### A9 · Direct debit collected

Key `collection:<id>`

**Information:** Collection file from the creditor's bank. **Money:** In the cycle, from Bank A to Bank B.

Books of Bank A (debtor's bank):

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 45.00 | |
| `clearing:interbank` | | 45.00 |

Books of Bank B (creditor's bank):

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` | 45.00 | |
| `deposit:cafe-luna` | | 45.00 |

### A10 · Direct debit given back

Key `collection:<id>:returned`

**Information:** Return or refund message. **Money:** In a later cycle, from Bank B to Bank A.

Books of Bank B (creditor's bank):

| Account | Debit | Credit |
|---|---|---|
| `deposit:cafe-luna` | 45.00 | |
| `clearing:interbank` | | 45.00 |

Books of Bank A (debtor's bank):

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` | 45.00 | |
| `deposit:ana` | | 45.00 |

### A11 · Cash withdrawal at the own machine

Key `cash:<machine>:<sequence>`

**Information:** Machine's record. **Money:** Banknotes leave the machine.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 50.00 | |
| `cash:atm` | | 50.00 |

A deposit of notes is the mirror, with `cash:vault`.

### A12 · Payment through a correspondent

Key `order:<id>`

**Information:** Payment message to Bank D. **Money:** Inside Bank D's books.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana:eur` | EUR 100.00 | |
| `nostro:bank-d:eur` | | EUR 100.00 |

Books of Bank D (correspondent):

| Account | Debit | Credit |
|---|---|---|
| `vostro:bank-a:eur` | EUR 100.00 | |
| `vostro:bank-b:eur` | | EUR 100.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `nostro:bank-d:eur` | EUR 100.00 | |
| `deposit:beat:eur` | | EUR 100.00 |

No fees here. G7.1 has the longer chain.

## 13. Currency conversion

### X1 · Customer converts CHF 96.00 into EUR 100.00

Key `fx:<quote id>`

**Information:** Quote and acceptance. **Money:** None at any bank.

Books of Acme Pay, franc half:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana:chf` | CHF 96.00 | |
| `fx:position:chf` | | CHF 96.00 |

Books of Acme Pay, euro half:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:eur` | EUR 100.00 | |
| `wallet:ana:eur` | | EUR 100.00 |

Kind `fx_trade`. Both halves are one transaction. Each currency balances alone.

### X2 · Cover trade agreed, settles later

Key `fx-deal:<bank's reference>`

**Information:** Deal confirmation. **Money:** None yet.

Books of Acme Pay, euro half:

| Account | Debit | Credit |
|---|---|---|
| `fx:receivable:eur` | EUR 100.00 | |
| `fx:position:eur` | | EUR 100.00 |

Books of Acme Pay, franc half:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:chf` | CHF 95.10 | |
| `fx:payable:chf` | | CHF 95.10 |

Skip X2 if deal and settlement fall on one day, and book X3 against the position accounts.

### X3 · Cover trade settles

Key `fx-deal:<bank's reference>:settled`

**Information:** Bank statement, two lines. **Money:** Euros arrive, francs leave.

Books of Acme Pay, euro half:

| Account | Debit | Credit |
|---|---|---|
| `bank:eur` | EUR 100.00 | |
| `fx:receivable:eur` | | EUR 100.00 |

Books of Acme Pay, franc half:

| Account | Debit | Credit |
|---|---|---|
| `fx:payable:chf` | CHF 95.10 | |
| `bank:chf` | | CHF 95.10 |

### X4 · Result taken to income

Key `fx-result:<day>`

**Information:** None. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:chf` | CHF 0.90 | |
| `income:fx-result` | | CHF 0.90 |

Only when the position is closed.

### X5 · Open position revalued, loss of 200.00

Key `reval:<day>`

**Information:** Closing rate with source and time. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `income:fx-result` | CHF 200.00 | |
| `fx:revaluation:chf` | | CHF 200.00 |

A gain has the sides exchanged. G14.6 derives the amount.

## 14. Loans and interest

### L1 · Loan paid out

Key `loan:<id>:disbursed`

**Information:** Signed contract. **Money:** None between banks.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `loan:beat` | 1,000.00 | |
| `deposit:beat` | | 1,000.00 |

### L2 · Interest accrued

Key `accrual:<loan id>:<day or month>`

**Information:** None. **Money:** None.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `interest-receivable:beat` | 10.00 | |
| `income:interest` | | 10.00 |

### L3 · Instalment paid

Key `instalment:<loan id>:<number>`

**Information:** Direct debit or order. **Money:** None between banks.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:beat` | 110.00 | |
| `loan:beat` | | 100.00 |
| `interest-receivable:beat` | | 10.00 |

### L4 · Expected loss provided for

Key `provision:<portfolio>:<month>`

**Information:** None; model and approval. **Money:** None.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `expense:credit-losses` | 50.00 | |
| `allowance:credit-losses` | | 50.00 |

The allowance reduces the value of the loans in the balance sheet.

### L5 · Loan written off

Key `write-off:<loan id>`

**Information:** Decision. **Money:** None.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `allowance:credit-losses` | 50.00 | |
| `expense:credit-losses` | 850.00 | |
| `loan:beat` | | 900.00 |

The bank's claim on Beat may still exist in law.

### L6 · Recovery after the write-off

Key `recovery:<statement line id>`

**Information:** Payment from a collector. **Money:** Arrives at Bank A.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 200.00 | |
| `expense:credit-losses` | | 200.00 |

### L7 · Interest on a deposit accrued

Key `accrual:<account id>:<month>`

**Information:** None. **Money:** None.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `expense:interest` | 2.00 | |
| `interest-payable:ana` | | 2.00 |

### L8 · Interest on a deposit credited

Key `interest:<account id>:<year>`

**Information:** Statement. **Money:** None between banks.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `interest-payable:ana` | 2.00 | |
| `deposit:ana` | | 2.00 |

If the law asks the bank to keep back a tax, a part goes to `tax:withheld` (F3).

## 15. Events without a posting

| Event | What changes instead | Posting follows with |
|---|---|---|
| Quote, order received, customer authentication | A row in the payment system | W, P or A events |
| Card authorisation, approved | A hold at the issuer (G14.3); a promise at the acquirer | M1, I1, Q1 |
| Card authorisation, declined | Nothing | – |
| Incremental authorisation, partial reversal | The amount of the hold | M1 |
| Void or reversal of an authorisation | The hold ends | – |
| Expiry of a hold | The hold ends, the obligation may not (G14.3) | I1, if the presentment comes late |
| Reservation in an instant rail | A hold at the payer's bank and at the settlement system | A5 |
| Timeout, outcome unknown | The state becomes `unknown` (R13); amounts stay where they are | P2, P3 or A6 |
| Retrieval request or inquiry before a dispute | A case is opened | D1, if it becomes a chargeback |
| Evidence sent | The state of the case | D4, if won |
| Dispute finally lost | The case closes; D1 is already booked | D5, D6 if the merchant can't pay |
| Bank statement or report received | Lines wait to be matched | W2, W3, M2, F10, E6 |
| Change of a limit, a key, a mandate | Master data and its history | – |
| Export to the general ledger | A copy at another level of detail (G14.7) | – |

## 16. Rules the books must satisfy

| # | Rule | Check |
|---|---|---|
| 1 | Debits equal credits per transaction and currency | At commit |
| 2 | Every transaction kind has a posting rule, except `reversal`, which must be the exact mirror of its original | At posting |
| 3 | `payout:in-transit` and `withdrawal:in-transit` equal the sum of orders sent without confirmation, rejection or return | Every hour |
| 4 | `receivable:acquirer` equals captured sales minus refunds, disputes and settled batches, item by item | After each report |
| 5 | `bank:customer-funds` ≥ wallets + merchants with a credit balance + reserves + payouts and withdrawals in transit + unidentified receipts. Money still at the acquirer or the rail may be deducted only if licence and law allow it | Daily, before any sweep (M10) |
| 6 | `bank:*` equals the bank statement after the listed open items | Daily |
| 7 | `suspense:*`: every item has an owner and an age; the balance returns to zero | Daily |
| 8 | Merchants with a debit balance are reported separately, never netted against the others | Daily |
| 9 | `clearing:interbank` is zero after the last cycle has settled | Each cycle |
| 10 | `fx:receivable:*`, `fx:payable:*` are zero when no deal is open; closed positions are zero after X4 | Daily |
| 11 | `merchant:<id>` = sales − fees − refunds − disputes − reserve movements − payouts | Per merchant, daily |
| 12 | A GL control account equals the sum of its detail accounts | Daily and at closing |

## 17. The catalogue as code

`catalogue.py` extends `chart.py` from G14.2, which needs `ledger.py` from G14.1. The accounts for several currencies are missing here, because `fx.py` (G14.6) opens and checks them itself. In a ledger with two accounts per merchant (M6), replace `merchant:*` by `merchant:*:pending` in the rule for `card_sale` and by `merchant:*:available` in the others. With several banks, allow `bank:customer-funds:*` wherever `bank:customer-funds` stands.

```python
"""The chart of G14.2, extended, and one posting rule per kind of event."""
from chart import CHART, RULES, Family

CHART += [
    Family("bank:customer-funds:*", "1020", "asset", "Customer money at one of several banks"),
    Family("bank:prefunding", "1030", "asset",
           "Money placed in advance at a rail or payout partner"),
    Family("pool-transfer:in-transit", "1040", "asset",
           "Customer money on its way between two of our banks"),
    Family("receivable:rail:*", "1110", "asset",
           "Incoming transfers credited to customers, not yet settled to us"),
    Family("receivable:merchant-fees", "1120", "asset", "Fees invoiced to merchants, not paid yet"),
    Family("tax:vat-recoverable", "1500", "asset", "VAT we paid to suppliers and may recover"),
    Family("suspense:payments", "1900", "asset",
           "Money that left our bank account for a reason not known yet"),
    Family("merchant:*:pending", "2021", "liability", "Owed to a merchant, not payable yet"),
    Family("merchant:*:available", "2022", "liability", "Owed to a merchant, payable now"),
    Family("withdrawal:in-transit", "2110", "liability",
           "Wallet withdrawals sent to the bank, not confirmed"),
    Family("payable:suppliers", "2200", "liability", "Invoices of suppliers, not paid yet"),
    Family("tax:vat-payable", "2300", "liability",
           "VAT charged to customers, owed to the tax office"),
    Family("tax:withheld", "2310", "liability",
           "Tax kept back from a payout, owed to the tax office"),
    Family("deferred:fees", "2400", "liability", "Fees received for a period that isn't over"),
    Family("income:customer-fees", "4020", "income", "Fees we charged to wallet customers"),
    Family("income:dispute-fees", "4030", "income",
           "Fees for handling disputes, charged to merchants"),
    Family("income:fx-result", "4040", "income",
           "Result of currency positions, realised and unrealised"),
    Family("income:float-interest", "4050", "income",
           "Interest on customer money, where law and contract allow us to keep it"),
    Family("expense:bank-fees", "5030", "expense", "What banks charged us"),
    Family("expense:dispute-fees", "5040", "expense", "What the acquirer charged us per dispute"),
    Family("expense:operating-losses", "5050", "expense", "Losses from our own errors"),
    Family("expense:fraud-losses", "5060", "expense", "Losses from fraud that nobody refunds"),
    Family("expense:promotions", "5070", "expense", "Bonuses and goodwill credits to customers"),
    Family("expense:rounding", "5080", "expense", "Rounding differences below the agreed limit"),
    Family("expense:software", "5090", "expense",
           "Software and services, as an example of other costs"),
]

# kind of transaction -> what it may debit, what it may credit
RULES |= {
    "capital": ({"bank:operating"}, {"equity:capital"}),
    "top_up": ({"bank:customer-funds"}, {"wallet:*"}),
    "receipt_unidentified": ({"bank:customer-funds"}, {"suspense:receipts"}),
    "receipt_assigned": ({"suspense:receipts"}, {"wallet:*"}),
    "receipt_sent_back": ({"suspense:receipts"}, {"payout:in-transit"}),
    "top_up_card": ({"receivable:acquirer"}, {"wallet:*"}),
    "rail_credit": ({"receivable:rail:*"}, {"wallet:*"}),
    "rail_settlement": ({"bank:customer-funds"}, {"receivable:rail:*"}),
    "wallet_transfer": ({"wallet:*"}, {"wallet:*"}),
    "wallet_payment": ({"wallet:*"}, {"merchant:*", "income:merchant-fees"}),
    "withdrawal_sent": ({"wallet:*"}, {"withdrawal:in-transit", "income:customer-fees"}),
    "promotion": ({"expense:promotions"}, {"wallet:*"}),
    "own_funds_in": ({"bank:customer-funds"}, {"bank:operating"}),
    "prefunding": ({"bank:prefunding"}, {"bank:operating"}),
    "withdrawal_prefunded": ({"withdrawal:in-transit"}, {"bank:prefunding"}),
    "prefunding_refill": ({"bank:prefunding"}, {"bank:customer-funds"}),
    "pool_transfer_sent": ({"pool-transfer:in-transit"}, {"bank:customer-funds:*"}),
    "pool_transfer_arrived": ({"bank:customer-funds:*"}, {"pool-transfer:in-transit"}),
    "float_interest": ({"bank:customer-funds"}, {"income:float-interest"}),
    "card_sale": ({"receivable:acquirer"}, {"merchant:*", "tax:vat-payable", "income:merchant-fees"}),
    "settlement": ({"bank:customer-funds", "expense:acquirer-fees", "expense:rounding"},
                   {"receivable:acquirer"}),
    "fee_invoice": ({"tax:vat-recoverable", "expense:acquirer-fees", "expense:software"},
                    {"payable:suppliers"}),
    "fee_paid": ({"payable:suppliers"}, {"bank:operating"}),
    "funds_available": ({"merchant:*:pending"}, {"merchant:*:available"}),
    "refund": ({"merchant:*", "income:merchant-fees"}, {"receivable:acquirer"}),
    "reserve_held": ({"merchant:*"}, {"merchant:*:reserve"}),
    "margin_sweep": ({"bank:operating"}, {"bank:customer-funds"}),
    "payout_sent": ({"merchant:*"}, {"payout:in-transit", "income:merchant-fees"}),
    "payout_confirmed": ({"payout:in-transit", "withdrawal:in-transit"}, {"bank:customer-funds"}),
    "payout_rejected": ({"payout:in-transit", "withdrawal:in-transit"},
                        {"wallet:*", "merchant:*", "suspense:receipts"}),
    "payout_returned": ({"bank:customer-funds"}, {"wallet:*", "merchant:*", "suspense:receipts"}),
    "bank_fee": ({"expense:bank-fees"}, {"bank:operating"}),
    "chargeback": ({"merchant:*"}, {"receivable:acquirer"}),
    "dispute_fee_cost": ({"expense:dispute-fees"}, {"receivable:acquirer"}),
    "dispute_fee": ({"merchant:*"}, {"income:dispute-fees"}),
    "chargeback_won": ({"receivable:acquirer"}, {"merchant:*"}),
    "reserve_used": ({"merchant:*:reserve"}, {"merchant:*"}),
    "merchant_write_off": ({"expense:merchant-losses"}, {"merchant:*"}),
    "merchant_recovery": ({"bank:operating"}, {"expense:merchant-losses"}),
    "top_up_loss": ({"expense:fraud-losses"}, {"receivable:acquirer"}),
    "merchant_fee": ({"merchant:*"}, {"income:merchant-fees"}),
    "tax_withheld": ({"merchant:*"}, {"tax:withheld"}),
    "tax_paid": ({"tax:vat-payable", "tax:withheld"}, {"bank:operating", "tax:vat-recoverable"}),
    "fee_deferred": ({"wallet:*"}, {"deferred:fees"}),
    "fee_earned": ({"deferred:fees"}, {"income:customer-fees"}),
    "merchant_fee_invoiced": ({"receivable:merchant-fees"}, {"tax:vat-payable", "income:merchant-fees"}),
    "merchant_invoice_paid": ({"bank:operating"}, {"receivable:merchant-fees"}),
    "operating_loss": ({"expense:operating-losses"}, {"wallet:*", "merchant:*"}),
    "difference_write_off": ({"expense:operating-losses"}, {"receivable:acquirer"}),
    "bank_debit_unidentified": ({"suspense:payments"}, {"bank:customer-funds"}),
    "bank_debit_explained": ({"expense:bank-fees"}, {"suspense:payments"}),
    "reserve_released": ({"merchant:*:reserve"}, {"merchant:*"}),
    "top_up_chargeback": ({"wallet:*"}, {"receivable:acquirer"}),
}
```

A month with a payout that comes back, a chargeback, and a merchant that closes without paying. Then the check of rule 5:

```python
import sqlite3

import catalogue  # noqa: F401  (extends CHART and RULES)
from chart import RULES, family_of, open_from_chart, post_by_rule
from ledger import Entry, balance, create, unit

conn: sqlite3.Connection = create()

def book(kind: str, key: str, amounts: dict[str, int]) -> None:
    """Amounts in Rappen: debit > 0, credit < 0."""
    for code in amounts:
        if not conn.execute("SELECT 1 FROM accounts WHERE code = ?", (code,)).fetchone():
            open_from_chart(conn, code)
    with unit(conn):
        post_by_rule(conn, kind, key, [Entry(code, minor, "CHF") for code, minor in amounts.items()])

OWN, CUSTOMERS, ACQUIRER = "bank:operating", "bank:customer-funds", "receivable:acquirer"
LUNA, SOL, TRANSIT = "merchant:cafe-luna", "merchant:cafe-sol", "payout:in-transit"
FEES, ACQ_FEES = "income:merchant-fees", "expense:acquirer-fees"

book("capital", "capital:1", {OWN: 1000_00, "equity:capital": -1000_00})
book("top_up", "bank-credit:1", {CUSTOMERS: 200_00, "wallet:ana": -200_00})
book("card_sale", "sale:1", {ACQUIRER: 100_00, LUNA: -98_50, FEES: -1_50})
book("settlement", "batch:1", {CUSTOMERS: 98_80, ACQ_FEES: 1_20, ACQUIRER: -100_00})
book("payout_sent", "payout:1", {LUNA: 98_50, TRANSIT: -98_50})
book("payout_confirmed", "payout:1:confirmed", {TRANSIT: 98_50, CUSTOMERS: -98_50})
book("payout_returned", "payout:1:returned", {CUSTOMERS: 98_50, LUNA: -98_50})
book("payout_sent", "payout:2", {LUNA: 98_50, TRANSIT: -98_50})
book("payout_confirmed", "payout:2:confirmed", {TRANSIT: 98_50, CUSTOMERS: -98_50})
book("chargeback", "chargeback:1", {LUNA: 100_00, ACQUIRER: -100_00})
book("dispute_fee_cost", "chargeback:1:fee-cost", {"expense:dispute-fees": 15_00, ACQUIRER: -15_00})
book("dispute_fee", "chargeback:1:fee", {LUNA: 20_00, "income:dispute-fees": -20_00})
book("card_sale", "sale:2", {ACQUIRER: 200_00, SOL: -197_00, FEES: -3_00})
# the acquirer keeps the chargeback and its fees: 200.00 - 115.00 - 2.40 = 82.60
book("settlement", "batch:2", {CUSTOMERS: 82_60, ACQ_FEES: 2_40, ACQUIRER: -85_00})
book("merchant_write_off", "write-off:cafe-luna:1", {"expense:merchant-losses": 120_00, LUNA: -120_00})

def total(*types: str) -> int:
    """Credits minus debits over all accounts of these types."""
    marks = ", ".join("?" * len(types))
    return conn.execute("SELECT -sum(e.amount_minor) FROM entries e JOIN accounts a"
                        f" ON a.id = e.account_id WHERE a.type IN ({marks})", types).fetchone()[0]

def show(label: str, minor: int) -> None:
    print(f"{label:22}{minor / 100:9.2f}")

for code in (ACQUIRER, TRANSIT, LUNA):
    show(code, balance(conn, code))
missing = total("liability") - balance(conn, CUSTOMERS)
show("owed to customers", total("liability"))
show("customer account", balance(conn, CUSTOMERS))
show("missing", missing)
show("our result", total("income", "expense"))
book("own_funds_in", "funding:1", {CUSTOMERS: missing, OWN: -missing})
show("after the transfer", balance(conn, CUSTOMERS))
print("every rule uses known accounts:",
      all(family_of(pattern) for sides in RULES.values() for side in sides for pattern in side))
```

Output:

```text
receivable:acquirer        0.00
payout:in-transit          0.00
merchant:cafe-luna         0.00
owed to customers        397.00
customer account         282.90
missing                  114.10
our result              -114.10
after the transfer       397.00
every rule uses known accounts: True
```

The missing 114.10 is exactly Acme's loss of the month: income of 24.50 minus costs of 138.60. While a loss isn't covered with own money (D7), it sits in the customers' account.

## Sources

- The chart, the codes, the rates and all amounts are invented for this curriculum. The base is G14.2. They are not an official scheme of any country.
- Double entry, control accounts, allowances and accruals are general textbook knowledge; the lessons G2.2, G2.6 and G3.3 explain them.
- The order of reservation, acceptance and settlement in A5 for Bre-B follows annex 2 of [circular DSP-465 of 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf), Banco de la República.
- No accounting standard was consulted for the presentation in financial statements. Gross or net presentation of fees is treated in G2.6.

Checked on 22 December 2026.
