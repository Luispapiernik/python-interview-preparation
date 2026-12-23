# R1 — Posting catalogue

> The ledger entries for every event, with one chart of accounts. Look up the event, copy the accounts, replace the amounts.

**Level:** reference · **Version:** 2, 23 December 2026 · **Used by:** G14, G15, all projects

---

## 1. How to read an entry

| Part | Meaning |
|---|---|
| Letter and number | Name of the event in this catalogue. **W** wallet, **M** card sales, **P** payouts, **D** disputes, **F** fees and taxes, **E** errors, **I** issuer, **Q** acquirer, **N** merchant, **A** transfers in banks' books, **X** currencies and tokens, **L** loans |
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
- A reservation (hold) is no entry (section 15). A bank first reserves the payer's money and posts the debit when it accepts the payment for execution.
- The code of section 17 knows the kinds of Acme Pay's events. Events without a kind belong to other books, or to the ledgers in several currencies of G14.6.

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
| 1110 | `receivable:rail:<rail>` + | asset | Incoming transfers, and sales by other methods than cards, booked before the rail has settled to us | Rail's settlement report |
| 1120 | `receivable:merchant-fees` + | asset | Fees invoiced to merchants, not paid yet | Invoice list |
| 1130 | `receivable:recall` + | asset | Money sent twice or to the wrong payee, claimed back | Case list |
| 1140 | `receivable:conversion-partner` + | asset | Tokens sold to a partner, money not here yet | Partner's statement |
| 1200 | `loan:<customer>` + | asset | Capital that a customer owes us, for example for a purchase in instalments | Loan system, contract |
| 1210 | `advance:<merchant>` + | asset | Future sales bought from a merchant, not collected yet | Contract, loan system |
| 1290 | `allowance:credit-losses` + | asset with a credit balance | Expected losses on loans and advances | Model, approved |
| 1500 | `tax:vat-recoverable` + | asset | VAT we paid to suppliers and may recover | Supplier invoices, tax return |
| 1900 | `suspense:payments` + | asset | Money that left our bank account for a reason not known yet | Internal work list |
| 1910 | `asset:own-test-wallets` + | asset | Our own money inside wallets that we use for tests | List of test wallets |
| 2010 | `wallet:<customer>` | liability | Owed to a wallet customer | The customer |
| 2011 | `held:review:<customer>` + | liability | Owed to a customer, stopped while a case is open | Case list |
| 2012 | `blocked:sanctions:<customer>` + | liability | Owed to a listed person, frozen by law | Report to the authority |
| 2020 | `merchant:<id>` | liability | Owed to a merchant, after our fee | The merchant's statement |
| 2021 | `merchant:<id>:pending` + | liability | Owed to a merchant, not payable yet | Contract, merchant's statement |
| 2022 | `merchant:<id>:available` + | liability | Owed to a merchant, payable now | The merchant's statement |
| 2030 | `merchant:<id>:reserve` | liability | Held back in case of later chargebacks | Contract, merchant's statement |
| 2100 | `payout:in-transit` | liability | Merchant payouts sent to the bank, not confirmed | Bank confirmation |
| 2110 | `withdrawal:in-transit` + | liability | Wallet withdrawals sent to the bank, not confirmed | Bank confirmation |
| 2200 | `payable:suppliers` + | liability | Invoices of suppliers, not paid yet | Supplier's invoice |
| 2210 | `payable:acquirer-fees` + | liability | Fees for services already received, invoice not here yet | Estimate, then the invoice |
| 2220 | `payable:partner:<name>` + | liability | Share of our fee, owed to a sales or software partner | Partner's statement |
| 2300 | `tax:vat-payable` + | liability | VAT charged to customers, owed to the tax office | Tax return |
| 2310 | `tax:withheld` + | liability | Tax kept back from a payout, owed to the tax office | Tax return |
| 2400 | `deferred:fees` + | liability | Fees received for a period that isn't over | Contract, schedule |
| 2410 | `unearned:merchant-fees` + | liability | Merchant fee for a credit that is still running | Schedule |
| 2420 | `unearned:advance-fees` + | liability | Price of an advance, not earned yet | Schedule |
| 2900 | `suspense:receipts` | liability | Money received, owner not known yet | Internal work list |
| 3010 | `equity:capital` | equity | Paid in by the owners | Contracts, bank |
| 3900 | `migration:opening` + | equity, temporary | Counterpart of the opening balances taken over from an old system. Zero at the end | Totals of the old system |
| 4010 | `income:merchant-fees` | income | Fees we charged to merchants | Fee calculation |
| 4020 | `income:customer-fees` + | income | Fees we charged to wallet customers | Fee calculation |
| 4030 | `income:dispute-fees` + | income | Fees for handling disputes, charged to merchants | Dispute list |
| 4040 | `income:fx-result` + | income | Result of currency positions, realised and unrealised | Revaluation report |
| 4050 | `income:float-interest` + | income | Interest on customer money, where law and contract allow us to keep it | Bank statement |
| 4060 | `income:fx-margin` + | income | Margin on conversions for merchants | Rate and margin per sale |
| 4070 | `income:currency-choice` + | income | Our part of the gain when a cardholder pays in the card's currency (G9.11) | Rate and markup per sale |
| 4080 | `income:advance-fees` + | income | Earned part of the price of advances | Schedule |
| 5010 | `expense:acquirer-fees` | expense | What the acquirer charged us | Acquirer's report |
| 5020 | `expense:merchant-losses` | expense | Merchant debts we can't collect | Decision, documented |
| 5030 | `expense:bank-fees` + | expense | What banks charged us | Bank statement, invoice |
| 5040 | `expense:dispute-fees` + | expense | What the acquirer charged us per dispute | Acquirer's report |
| 5050 | `expense:operating-losses` + | expense | Losses from our own errors | Decision, documented |
| 5060 | `expense:fraud-losses` + | expense | Losses from fraud that nobody refunds | Case file |
| 5070 | `expense:promotions` + | expense | Bonuses and goodwill credits to customers | Campaign list, case file |
| 5080 | `expense:rounding` + | expense | Rounding differences below the agreed limit | Reconciliation report |
| 5090 | `expense:software` + | expense | Software and services, as an example of other costs | Supplier invoices |
| 5100 | `expense:partner-share` + | expense | The part of our fee that a partner receives | Partner's statement |
| 5110 | `expense:credit-losses` + | expense | Losses on loans and advances, expected and final | Model, decision |
| 5120 | `expense:conversion` + | expense | What a partner charges for turning tokens into money | Partner's statement |

Accounts for several currencies (G14.6). Each account has one currency, and its code ends with it. The same ending works in other books: `deposit:ana:eur`, `receivable:scheme-settlement:eur`.

| Ledger code | Type | The balance means |
|---|---|---|
| `wallet:<customer>:<ccy>`, `merchant:<id>:<ccy>` | liability | Owed to the customer or merchant in this currency |
| `bank:<ccy>` | asset | Customer money at the bank in this currency; short for `bank:customer-funds:<ccy>` |
| `fx:position:<ccy>` | asset | Debit: we are short of this currency. Credit: we are long |
| `fx:receivable:<ccy>` | asset | Bought from a bank, not delivered yet |
| `fx:payable:<ccy>` | liability | Sold to a bank, not delivered yet |
| `fx:revaluation:chf` | asset | Difference between booked and current value of open positions |

⚠️ The numbers 1010 to 5120 follow a common habit and are not an official scheme. Some countries prescribe one. Finance decides the GL column, and engineers keep the ledger codes.

### 2.2 Other books in this catalogue

| Books | Ledger code | Type | The balance means |
|---|---|---|---|
| Banks | `bank:central-bank` | asset | The bank's money at the central bank |
| Banks | `bank:central-bank:instant` | asset | The part placed on the separate account for instant payments |
| Banks | `bank:clearing-deposit` | asset | Security placed at the central bank or the clearing system for a net system |
| Banks | `repo:central-bank` | liability | Credit from the central bank, secured, often only for the day |
| Banks | `deposit:<customer>` | liability | Owed to a customer on an account |
| Banks | `incoming:to-credit` | liability | Money has arrived, the payee is known, the credit isn't posted yet |
| Banks | `transfer:in-transit` | liability | Transfers accepted, not cleared yet |
| Banks | `clearing:interbank` | asset or liability | Open with other banks in the current cycle. Debit: they owe us |
| Banks | `nostro:<bank>:<ccy>` | asset | Our money at another bank |
| Banks | `vostro:<bank>:<ccy>` | liability | Another bank's money with us |
| Banks | `receivable:cover:<bank>` | asset | Credited to a customer before the cover from the other bank arrived |
| Banks | `payable:correspondent-charges` | liability | Charges of other banks that we promised to pay |
| Banks | `cheques:in-collection`, `cheques:undecided` | asset | Cheques credited but not collected; cheques settled but not yet charged to the drawer |
| Banks | `direct-debits:to-return` | asset | Collections settled that the debtor's account couldn't pay; they go back |
| Banks | `receivable:fraud-claims:<bank>`, `payable:fraud-claims:<bank>` | asset, liability | Shares between banks when a deceived payer is refunded |
| Banks | `expense:fraud-reimbursement` | expense | The bank's own share of such refunds |
| Banks | `migration:old-core`, `migration:new-core` | asset or liability | Position between two core systems during a move |
| Banks | `cash:atm`, `cash:vault`, `cash:in-transit` | asset | Banknotes in the machine, in the vault, on the way |
| Issuer | `payable:scheme-settlement` | liability | Owed to the card scheme for cleared sales |
| Issuer | `card-loan:<customer>` | asset | Owed by a credit card customer |
| Issuer | `receivable:disputes` | asset | Provisional credits to cardholders, not yet recovered |
| Issuer | `income:interchange` | income | The issuer's part of the fee |
| Issuer | `payable:points`, `expense:rewards` | liability, expense | Points promised to cardholders; their cost |
| Acquirer | `receivable:scheme-settlement` | asset | Cleared sales the scheme hasn't paid yet |
| Acquirer | `payable:scheme-fees` | liability | Fees owed to the scheme |
| Acquirer | `expense:interchange`, `expense:scheme-fees` | expense | What the acquirer pays to issuer and scheme |
| Lender | `loan:<customer>` | asset | Capital that the borrower owes |
| Lender | `interest-receivable:<customer>` | asset | Interest earned, not paid yet |
| Lender | `allowance:credit-losses` | asset with a credit balance | Expected losses, deducted from the loans |
| Lender | `income:interest`, `expense:credit-losses` | income, expense | Interest earned; losses on loans |
| Bank | `interest-payable:<customer>`, `expense:interest` | liability, expense | Interest owed on deposits; its cost |
| Merchant | `receivable:customers`, `deferred:subscriptions`, `giftcards:outstanding` | asset, liability, liability | Invoices not paid; goods and services paid but not delivered; gift cards not used |
| Merchant | `cash:till`, `cash:in-transit`, `tax:prepaid` | asset | Notes in the drawer, on the way to the bank; tax that somebody already kept back for us |
| Merchant | `expense:bad-debts`, `expense:cash-handling`, `expense:cash-differences` | expense | Unpaid invoices; costs and errors of cash |
| Merchant | `receivable:acme-pay`, `income:sales`, `expense:payment-fees`, `expense:chargebacks` | asset, income, expense, expense | The café's own books |
| Central bank | `reserve:<bank>`, `reserve:<bank>:instant` | liability | Owed to a bank; the part on the account for instant payments |
| Central bank | `guarantee:<bank>` | liability | Security of a participant in a net system |
| Central bank | `assets:other` | asset | Everything that stands behind the reserves, in one account (B3) |
| Token issuer | `reserve-assets`, `tokens:outstanding` | asset, liability | What stands behind the tokens; tokens in circulation |

### 2.3 The same account under other names

Many lessons introduce an account in words, before they use codes. Find the words in the right column and use the code on the left. "Ana", "Bank A" and "Café Luna" stand for any owner.

**A payment company or wallet**

| Code here | Names in lessons |
|---|---|
| `bank:operating` | Own account; own bank account; own money at the bank; bank account (of a small company) |
| `bank:customer-funds` | Safeguarding account; safeguarded or protected customer funds; bank account for customer money, merchants' funds or shop money; separated account; pooled merchant account; trust account |
| `bank:prefunding` | Prefunded balance at the partner, at the shop, at Transfiya |
| `receivable:acquirer` | Due from acquirer; due from card acquirer; due from the clearing system (C4.5). In the lab: `acquirer:receivable` |
| `receivable:rail:<rail>` | `receivable:pse` (C8.1, C8.3) |
| `receivable:recall` | Due from employees, paid twice (G6.6) |
| `wallet:<customer>` | Owed to Ana; wallet: Ana; owed to wallet customers; customer balance; e-money owed to Ana; prepaid balance; prepaid credit |
| `merchant:<id>` | Owed to Café Luna; payable to merchants; payable to Café Luna. In the lab: `merchant:<id>:pending` |
| `merchant:<id>:reserve` | Merchant reserve; reserve of Café Luna; owed to Café Luna, reserve |
| `payout:in-transit` | Payments in transit; payout in transit; transfers to be paid out; `payout:in-transit:chf` (G15.4) |
| `withdrawal:in-transit` | Withdrawals in transit (S4.2) |
| `suspense:receipts` | Unidentified receipts; unassigned receipts; receipts not yet assigned; incoming payments to credit |
| `held:review:<customer>` | Customer money held for review; payments held for review; payable to merchants, held for verification; blocked funds, fraud claim |
| `blocked:sanctions:<customer>` | Blocked assets by order of law; customer balances, frozen by order |
| `income:merchant-fees` | Merchant fee income; merchant fees; acquiring commission (income); `income:fees` (G14.1) |
| `income:customer-fees` | Fee income; commission income; transfer fee |
| `expense:acquirer-fees` | Acquirer fees; acquiring commission (expense) |
| `expense:bank-fees` | Bank charges |
| `expense:promotions` | Promotion costs; `expense:goodwill` (G22.5) |
| `expense:operating-losses` | Operating losses; operational loss; loss from wrongly confirmed reversals |
| `income:fx-result` | Exchange gain, exchange loss, exchange result; FX income. A loss is a debit; `expense:fx-result` (G15.4) is the same result as a cost |
| `fx:position:<ccy>` | Currency position, EUR; FX position, EUR; conversion BGN/EUR |
| `tax:withheld` | Withheld VAT, ICA or income tax; GMF collected; withholding tax payable |
| `deferred:fees` | Deferred income |
| `loan:<customer>` | `loans:<customer>` (G20.7); loan to Beat; short loans; instalment loans; housing loans |
| `advance:<merchant>` | Advances to shops |
| `allowance:credit-losses` | Loan loss allowance; allowance for loan losses |

**Banks, issuers, acquirers, central bank**

| Code here | Names in lessons |
|---|---|
| `deposit:<customer>` | Deposits: Ana; customer deposits; low-amount deposits; ordinary deposits |
| `bank:central-bank` | Reserves at the central bank; deposit at the central bank; sight deposit at the SNB; settlement account at the SNB; account at the central bank |
| `bank:central-bank:instant` | IP settlement account at the SNB (S2.3); deposit at the central bank, MOL (C3.12); `bank:central-bank:mol` (B11) |
| `reserve:<bank>` | In the central bank's books: reserve account: Bank A; deposit account of Bank A; settlement account of Bank A; sight deposit: Bank A |
| `transfer:in-transit` | Outgoing payments in progress; instant payments in progress; payments in process (G17.2, G17.4); PSE payments to be cleared; payments to be sent |
| `incoming:to-credit` | Received orders to be credited; payments to be returned, if the reason is known |
| `clearing:interbank` | Clearing; due to clearing; due to or from settlement (between banks); bilateral account with Bank B |
| `receivable:scheme-settlement`, `payable:scheme-settlement` | Due from, due to scheme settlement; the same with network, brand's, UPI or TWINT settlement; due from the clearing system (acquirer in C4); `receivable:scheme` (G17.5); `receivable:scheme:<ccy>` (G9.11) |
| `payable:scheme-fees` | Due to scheme for fees; scheme fees owed; payable to the scheme |
| `expense:interchange` + `expense:scheme-fees` | `expense:scheme-and-interchange` (G17.5) |
| `card-loan:<customer>` | Owed by cardholders; card loans; card balance |
| `receivable:disputes` | Disputed card payments; disputes to resolve; claims from disputed payments; claims from impersonation cases; due from PISP |
| `interest-receivable:<customer>` | Card interest receivable; accrued interest receivable. B9 has one account per product, with the customers in a table behind it |
| `nostro:<bank>:<ccy>` | Nostro EUR at Bank C; account at the correspondent |
| `cheques:…`, `direct-debits:to-return` | Cheques in collection; cheques presented, undecided; direct debits to be returned |
| `payable:points` | Liability for points |

**Merchants**

| Code here | Names in lessons |
|---|---|
| `receivable:acme-pay` | Due from Acme Pay; claim on Acme Pay; owed by acquirer; `receivable:provider-a` (B10) |
| `receivable:customers` | Due from customers; receivable: Beat, invoice … |
| `deferred:subscriptions` | Prepaid subscriptions; customer prepayments |
| `expense:payment-fees` | Card fees; card processing; payment costs |
| `expense:chargebacks` | Losses from chargebacks; losses from disputes |
| `tax:prepaid` | VAT, ICA or income tax paid in advance; withheld taxes, to be credited |

⚠️ The same words can name two accounts. "Due from the clearing system" is a claim of the acquirer in C4.1 and of Acme in C4.5. "Settlement account of Bank A" is a debt in the central bank's books, and the same money is an asset in Bank A's books. First ask whose books they are, then translate.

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

The acquirer's fee appears at settlement, as in M2. Until settlement Acme lends Ana the money, and the chargeback risk stays with Acme (D9). G14.8 closes the gap on the same day with own money (W13) and lets the acquirer pay to the own account; M2 then debits `bank:operating`, and the rule in section 17 allows it.

### W7 · Instant transfer received, rail not settled to us yet

Kind `rail_credit` · key `rail-in:<rail's payment id>`

**Information:** The rail's credit message. **Money:** None yet. We credit the customer first.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:rail:instant` | 60.00 | |
| `wallet:ana` | | 60.00 |

With settlement in the same second, skip W7 and W8 and book W2. If the rail or the bank deducts a fee, W8 has a third line: `expense:bank-fees` or `expense:acquirer-fees`.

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

Needed after every event in which customers' claims grow at our cost, or in which the customer account pays a cost of ours: W12, P5, D6, D9, F8, E3, E5, E7, E8, L9. Rule 5 in section 16 gives the amount: margin of ours that is still in the customer account counts first.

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

### W20 · Money stopped for a review

Kind `funds_held` · key `hold-review:<case id>`

**Information:** Decision of the compliance team, with the case number. **Money:** None at any bank.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `wallet:beat` | 200.00 | |
| `held:review:beat` | | 200.00 |

Released: the same entry with the sides exchanged, kind `funds_released`. Sent back to the payer's bank: debit `held:review:beat`, credit `payout:in-transit`, kind `held_sent_back`; P2 follows. This is a decision about existing money. The hold for a payment (section 15) is something else.

### W21 · Money of a listed person blocked

Kind `funds_blocked` · key `sanction-block:<case id>`

**Information:** Confirmed hit; report to the authority. **Money:** None at any bank.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `wallet:beat` | 700.00 | |
| `blocked:sanctions:beat` | | 700.00 |

It goes neither forward nor back, and leaves this account only when the authority allows it (G18.3). Never merge it with W20: reason, duration and way out differ.

### W22 · Our own money in a test wallet

Kind `test_top_up` · key `test-top-up:<id>`

**Information:** Test plan. **Money:** From the own account to the customer account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 1.00 | |
| `wallet:acme-test` | | 1.00 |
| `asset:own-test-wallets` | 1.00 | |
| `bank:operating` | | 1.00 |

Real payments from this wallet use the normal events (G15.9).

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

A partial capture uses the captured amount, never the authorised one. For a sale by another method (direct debit, voucher, PSE, TWINT), debit `receivable:rail:<rail>`, kind `rail_sale` (G12.5, C4.14).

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

Release after the agreed period: the same entry with the sides exchanged, kind `reserve_released`, key `reserve:<payment id>:released`. If the reserve is kept per merchant and sales day, as in G8.6 §8 and B6, the key is `reserve-release:<merchant>:<sales date>`.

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

### M13 · Refund refused by the acquirer

Kind `refund_failed` · key `refund:<refund id>:failed`

**Information:** Definite refusal with a reason. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 40.00 | |
| `merchant:cafe-luna` | | 40.00 |

Undoes M7; after M8 it has three lines. It is a later fact and not a correction, so it has its own kind instead of `reversal`.

### M14 · Share of our fee for a partner

Kind `partner_share` · key `partner-share:<payment id>`

**Information:** Contract with the partner; later its statement. **Money:** None yet; M5 follows, with `payable:partner:mesa` in the place of the supplier.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:partner-share` | 0.26 | |
| `payable:partner:mesa` | | 0.26 |

Our fee stays complete in `income:merchant-fees` (G12.14).

### M15 · Direct debit comes back after we were paid

Kind `collection_returned` · key `collection:<id>:returned`

**Information:** Return with a reason code, weeks after the sale. **Money:** Leaves the account for customer money.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 39.20 | |
| `income:merchant-fees` | 0.80 | |
| `bank:customer-funds` | | 40.00 |

Sale of 40.00 with a fee of 2%, which goes back here. Before our settlement, credit `receivable:rail:direct-debit` instead (G12.5).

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

If the bank deducts it from the customer account, credit `bank:customer-funds` and add W13.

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

### F11 · Cost of the month, invoice not here yet

Kind `fee_accrued` · key `accrual:<supplier>:<month>`

**Information:** Own calculation from the sales of the month. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `expense:acquirer-fees` | 3,900.00 | |
| `payable:acquirer-fees` | | 3,900.00 |

The cost belongs to the month in which the service was used (G17.7).

### F12 · The invoice arrives and is higher

Kind `fee_invoice` · key `invoice:<supplier>:<number>`

**Information:** Invoice of 4,000.00. **Money:** None; M5 follows.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `payable:acquirer-fees` | 3,900.00 | |
| `expense:acquirer-fees` | 100.00 | |
| `payable:suppliers` | | 4,000.00 |

G17.7 leaves the debt on `payable:acquirer-fees` and pays it from there. The result is the same.

### F13 · Tax that a bank takes from a customer for the state

Key `tax-on-debit:<payment id>`

**Information:** Tax rule; shown on the statement. **Money:** None yet; the bank pays the tax office later.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | COP 2,383 | |
| `tax:withheld` | | COP 2,383 |

The Colombian GMF as an example, with the numbers of C5.3. It is never income of the bank.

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

### E8 · One payout order, executed twice

Kind `duplicate_execution` · key `duplicate:<statement line id>`

**Information:** Second debit on the statement for the same reference. **Money:** Has left the account for customer money a second time.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:recall` | 98.50 | |
| `bank:customer-funds` | | 98.50 |

If the second debit already stands in suspense (E6), because its reason was unknown at first, credit `suspense:payments` and not the bank.

W13 must follow on the same day, because the money belonged to customers. In E3 our own system ordered twice, so P1 and P2 are booked twice and the merchant's balance is negative. Here only one order exists, and the merchant's balance is right (G15.3, G22.11).

### E9 · The recalled money comes back

Kind `recall_repaid` · key `recall:<case id>:repaid`

**Information:** Bank's credit notification with the reference of the recall. **Money:** Arrives in the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 98.50 | |
| `receivable:recall` | | 98.50 |

If it arrives in the customer account, debit that one and sweep it (M10), since W13 has already filled the gap.

### E10 · The recall fails in part

Kind `recall_closed` · key `recall:<case id>:closed`

**Information:** Agreement with the merchant; decision about the rest. **Money:** None; the set-off is swept (M10).

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 60.00 | |
| `expense:operating-losses` | 38.50 | |
| `receivable:recall` | | 98.50 |

Set-off against the merchant's balance only if contract and law allow it.

### E11 · Unexplained debit was a payout

Kind `bank_debit_assigned` · key `assign-debit:<statement line id>`

**Information:** Match found by hand, with evidence. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `payout:in-transit` | 98.50 | |
| `suspense:payments` | | 98.50 |

Follows E6. The payout then moves to `executed` (R13) without P2.

### E12 · Opening balance taken over from an old system

Kind `migration_opening` · key `migration:<account>`

**Information:** List of balances, signed by finance. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `migration:opening` | 98.50 | |
| `merchant:cafe-luna` | | 98.50 |

One entry per account. Assets stand on the other side. `migration:opening` must be zero at the end (G22.9). Splitting one account into two needs no such account: post from the old to the new ones.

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

Whether and when the credit is due depends on law and contract. The refund of an unauthorised transfer uses the same entry, if another party may owe the money (G6.14, G18.13).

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

### I10 · Interest on a credit card balance

Key `card-interest:<account>:<statement id>`

**Information:** Statement. **Money:** None.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `interest-receivable:ana` | 16.89 | |
| `income:interest` | | 16.89 |

G11.4 calculates the amount.

### I11 · Charge-off of a credit card

Key `charge-off:<account>`

**Information:** Decision; by a fixed number of days in some countries. **Money:** None.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `allowance:credit-losses` | 2,100.00 | |
| `expense:credit-losses` | 900.00 | |
| `card-loan:beat` | | 3,000.00 |

As L5. The debt still exists in law.

### I12 · Points promised with a purchase

Key `points:<payment id>`

**Information:** Rule of the programme. **Money:** None.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `expense:rewards` | 0.40 | |
| `payable:points` | | 0.40 |

The cost is booked when the promise is made, without the share of points that experience says nobody will use (G11.6). A refund of the purchase mirrors it.

### I13 · Points redeemed

Key `redemption:<id>`

**Information:** Order in the app. **Money:** None yet; the partner is paid later.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `payable:points` | 100.00 | |
| `payable:partner:railway` | | 100.00 |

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

### N5 · Invoice for something not delivered yet

Key `invoice:<number>`

**Information:** Invoice to the customer. **Money:** None.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `receivable:customers` | 30.00 | |
| `deferred:subscriptions` | | 30.00 |

When the customer's card is captured: debit `receivable:acme-pay` 29.55 and `expense:payment-fees` 0.45, credit `receivable:customers` 30.00 (G12.6).

### N6 · One part delivered

Key `delivery:<subscription>:<day>`

**Information:** Till or delivery system. **Money:** None.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `deferred:subscriptions` | 1.00 | |
| `income:sales` | | 1.00 |

### N7 · The invoice is never paid

Key `invoice:<number>:written-off`

**Information:** Decision after the last reminder. **Money:** None.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `deferred:subscriptions` | 16.00 | |
| `expense:bad-debts` | 14.00 | |
| `receivable:customers` | | 30.00 |

After 14 days of delivery, 14.00 were earned with N6 and are lost. The other 16.00 were never delivered, so they are no loss.

### N8 · Gift card sold, later used

Key `gift-card:<id>:sold` / `gift-card:<id>:used:<receipt number>`

**Information:** Till. **Money:** Notes in the drawer at the sale; none at the use.

Books of Café Luna, sale of the card:

| Account | Debit | Credit |
|---|---|---|
| `cash:till` | 50.00 | |
| `giftcards:outstanding` | | 50.00 |

Books of Café Luna, use:

| Account | Debit | Credit |
|---|---|---|
| `giftcards:outstanding` | 50.00 | |
| `income:sales` | | 50.00 |

### N9 · Cash takings counted by the bank

Key `cash-bag:<number>`

**Information:** Counting report. **Money:** Notes become a balance at the café's bank.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 2,930.00 | |
| `expense:cash-handling` | 20.00 | |
| `expense:cash-differences` | 50.00 | |
| `cash:in-transit` | | 3,000.00 |

The day before, the bag moved 3,000.00 from `cash:till` to `cash:in-transit` (G6.1).

### N10 · Payout arrives with tax withheld

Key `bank-credit:<statement line id>`

**Information:** Payout report, certificate. **Money:** 96.50 arrive at the café's bank.

Books of Café Luna:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` | 96.50 | |
| `tax:prepaid` | 2.00 | |
| `receivable:acme-pay` | | 98.50 |

The other side of F3. The café deducts the 2.00 in its own tax return (C4.4).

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

Until the bank accepts the order for execution, the amount is only reserved, without an entry.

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

Then credit the customer, or return it as in A7, with `suspense:receipts` on the debit side. If the payee is known and only the credit is late, use `incoming:to-credit` (C3.5).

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

### A13 · Own card at another bank's machine

Key `clearing:<network's reference>`

**Information:** Clearing record of the network. **Money:** In the next settlement of the network, from Bank A to Bank B.

Books of Bank A (issuer):

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 200.00 | |
| `payable:scheme-settlement` | | 200.00 |

Books of Bank B (owner of the machine):

| Account | Debit | Credit |
|---|---|---|
| `receivable:scheme-settlement` | 200.00 | |
| `cash:atm` | | 200.00 |

Without the fee between the banks (G6.1, C2.7).

### A14 · Cheque credited, then settled

Key `cheque:<id>` / `cheque:<id>:settled`

**Information:** Image or paper of the cheque through the clearing. **Money:** At settlement, from Bank A to Bank B.

Books of Bank B, deposit:

| Account | Debit | Credit |
|---|---|---|
| `cheques:in-collection` | 2,000.00 | |
| `deposit:cafe-luna` | | 2,000.00 |

Books of Bank B, settlement:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 2,000.00 | |
| `cheques:in-collection` | | 2,000.00 |

Books of Bank A, settlement:

| Account | Debit | Credit |
|---|---|---|
| `cheques:undecided` | 2,000.00 | |
| `bank:central-bank` | | 2,000.00 |

The café's credit isn't available yet. Bank A then debits `deposit:beat`, or returns the cheque, and the entries are mirrored (G6.2).

### A15 · Direct-debit file with customers who can't pay

Key `collection-file:<id>` / `collection-file:<id>:returns`

**Information:** Collection file; the next day the returns. **Money:** The complete file in the first cycle, the returns in a later one.

Books of Bank A, due date:

| Account | Debit | Credit |
|---|---|---|
| `deposit:<97 customers>` | 3,880.00 | |
| `direct-debits:to-return` | 120.00 | |
| `clearing:interbank` | | 4,000.00 |

Books of Bank A, returns:

| Account | Debit | Credit |
|---|---|---|
| `clearing:interbank` | 120.00 | |
| `direct-debits:to-return` | | 120.00 |

Numbers of G6.5. Bank B books the returns as in A10.

### A16 · Payment stopped at a correspondent

Key `order:<id>:held`

**Information:** Question to Bank A about payer or purpose. **Money:** Inside Bank C's books.

Books of Bank C (correspondent):

| Account | Debit | Credit |
|---|---|---|
| `vostro:bank-a:eur` | EUR 1,000.00 | |
| `held:review:<payment>` | | EUR 1,000.00 |

Released: debit `held:review:<payment>`, credit `bank:central-bank` or the next bank. Refused: back to `vostro:bank-a:eur`. Confirmed sanctions hit: to `blocked:sanctions:<payment>` (G7.7). A bank that checks before the debit has no entry, only a waiting message.

### A17 · Payment abroad, sender pays all charges

Key `order:<id>` / `charges:<claim id>`

**Information:** Order with the charge option OUR; later the claim of Bank C. **Money:** EUR 1,000.00 at Bank C, later EUR 10.00.

Books of Bank A, execution:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana:eur` | EUR 1,040.00 | |
| `nostro:bank-c:eur` | | EUR 1,000.00 |
| `income:customer-fees` | | EUR 15.00 |
| `payable:correspondent-charges` | | EUR 25.00 |

Books of Bank A, claim:

| Account | Debit | Credit |
|---|---|---|
| `payable:correspondent-charges` | EUR 10.00 | |
| `nostro:bank-c:eur` | | EUR 10.00 |

If the claims are higher than 25.00, Bank A pays the difference (G7.3).

### A18 · Credit before the cover has arrived

Key `incoming:<id>` / `cover:<id>`

**Information:** Direct message from Bank A; later the credit notification of Bank D. **Money:** Only at the second step, in Bank D's books.

Books of Bank B, on trust:

| Account | Debit | Credit |
|---|---|---|
| `receivable:cover:bank-a` | EUR 1,000.00 | |
| `deposit:beat:eur` | | EUR 1,000.00 |

Books of Bank B, cover arrives:

| Account | Debit | Credit |
|---|---|---|
| `nostro:bank-d:eur` | EUR 1,000.00 | |
| `receivable:cover:bank-a` | | EUR 1,000.00 |

Between the two steps Bank B carries the risk that Bank A never pays (G7.3).

### A19 · Liquidity moved to the account for instant payments

Key `liquidity:<id>`

**Information:** Order to the central bank. **Money:** Between two accounts of the same bank.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank:instant` | 500.00 | |
| `bank:central-bank` | | 500.00 |

Books of the central bank:

| Account | Debit | Credit |
|---|---|---|
| `reserve:bank-a` | 500.00 | |
| `reserve:bank-a:instant` | | 500.00 |

Payments on the instant rail then use the `:instant` accounts in A5.

### A20 · Credit of the central bank for the day

Key `intraday:<date>`

**Information:** Agreement; securities as collateral. **Money:** New central-bank money until the evening.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `bank:central-bank` | 800.00 | |
| `repo:central-bank` | | 800.00 |

The repayment in the evening has the sides exchanged (G16.6).

### A21 · A deceived payer is refunded, two banks share

Key `reimbursement:<case id>`

**Information:** Claim of Ana, answer of Bank B. **Money:** Later, 450.00 from Bank B to Bank A.

Books of Bank A:

| Account | Debit | Credit |
|---|---|---|
| `expense:fraud-reimbursement` | 450.00 | |
| `receivable:fraud-claims:bank-b` | 450.00 | |
| `deposit:ana` | | 900.00 |

Books of Bank B:

| Account | Debit | Credit |
|---|---|---|
| `expense:fraud-reimbursement` | 450.00 | |
| `payable:fraud-claims:bank-a` | | 450.00 |

The British rule as an example: a loss of GBP 1,000 with an excess of 100 (G6.13).

### A22 · Account moved to a new core system

Key `core-move:<account>`

**Information:** Migration run, both totals signed. **Money:** None.

Books of Bank A, old core:

| Account | Debit | Credit |
|---|---|---|
| `deposit:ana` | 100.00 | |
| `migration:new-core` | | 100.00 |

Books of Bank A, new core:

| Account | Debit | Credit |
|---|---|---|
| `migration:old-core` | 100.00 | |
| `deposit:ana` | | 100.00 |

A payment from a customer in one core to a customer in the other uses the same two accounts (G16.8).

## 13. Currency conversion and tokens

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

### X6 · Sale in euros, the merchant wants francs

Key `sale:<payment id>`

**Information:** Capture with the rate used. **Money:** None yet.

Books of Acme Pay as acquirer, euro half:

| Account | Debit | Credit |
|---|---|---|
| `receivable:scheme-settlement:eur` | EUR 100.00 | |
| `fx:position:eur` | | EUR 100.00 |

Books of Acme Pay as acquirer, franc half:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:chf` | CHF 94.00 | |
| `merchant:cafe-luna:chf` | | CHF 93.06 |
| `income:fx-margin` | | CHF 0.94 |

Market rate 0.9400, margin 1%. If the merchant is paid in euros, there is no conversion and only the pair receivable and merchant (G12.10).

### X7 · Cardholder chooses the own currency at the terminal

Key `sale:<payment id>`

**Information:** Offer accepted on the screen. **Money:** None yet.

Books of the acquirer, franc half:

| Account | Debit | Credit |
|---|---|---|
| `receivable:scheme-settlement:chf` | CHF 98.70 | |
| `fx:position:chf` | | CHF 98.70 |

Books of the acquirer, euro half:

| Account | Debit | Credit |
|---|---|---|
| `fx:position:eur` | EUR 105.00 | |
| `merchant:restaurant:eur` | | EUR 101.50 |
| `income:currency-choice` | | EUR 3.50 |

The dinner costs EUR 100.00, and 1.50 is the restaurant's share of the gain (G9.11).

### X8 · Payment in tokens, converted by a partner

Kind `token_sale` · key `token-sale:<chain transaction id>`

**Information:** Block with enough confirmations; order to the partner. **Money:** Tokens move on the chain; the partner pays francs later.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `receivable:conversion-partner` | 9,980.00 | |
| `expense:conversion` | 20.00 | |
| `merchant:cafe-luna` | | 9,950.00 |
| `income:merchant-fees` | | 50.00 |

Only when the payment is final (G21.1). Before that there is a pending event and no entry. Example of G21.2. If Acme keeps tokens for customers, they get an asset account of their own.

### X9 · Issuer creates tokens

Key `mint:<order id>`

**Information:** Order of a customer with a contract. **Money:** 1,000.00 arrive at the issuer's bank.

Books of the token issuer:

| Account | Debit | Credit |
|---|---|---|
| `reserve-assets` | 1,000.00 | |
| `tokens:outstanding` | | 1,000.00 |

Redemption has the sides exchanged, and the tokens are destroyed. When tokens pass from one holder to another, the issuer books nothing (G21.2).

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

### L9 · Purchase in instalments

Kind `loan_purchase` · key `purchase:<id>`

**Information:** Contract accepted at the checkout. **Money:** None yet; the payout to the merchant follows.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `loan:ana` | 200.00 | |
| `merchant:cafe-luna` | | 192.00 |
| `unearned:merchant-fees` | | 8.00 |

The provider lends, and the merchant pays 4%. No customer has paid yet, so W13 must bring 192.00 of own money before the payout; the instalments are swept later (M10). Expected loss as in L4, kind `credit_loss_expected`. Instalment by card: debit `receivable:acquirer`, credit `loan:ana`, kind `instalment` (G20.7).

### L10 · Part of the merchant fee is earned

Kind `credit_fee_earned` · key `purchase:<id>:earned:<month>`

**Information:** None. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `unearned:merchant-fees` | 4.00 | |
| `income:merchant-fees` | | 4.00 |

Spread over the life of the credit. The accounting standard and the contract decide the pattern.

### L11 · Goods of 60.00 come back

Kind `loan_reduced` · key `return:<id>`

**Information:** Return confirmed by the merchant. **Money:** None.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 60.00 | |
| `loan:ana` | | 60.00 |

If Ana owes less than 60.00, the rest is paid back to her (G20.7).

### L12 · Advance paid to a merchant

Kind `advance_paid` · key `advance:<id>`

**Information:** Contract: 22,400.00 of future sales for 20,000.00. **Money:** Leaves the own account.

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `advance:cafe-luna` | 22,400.00 | |
| `bank:operating` | | 20,000.00 |
| `unearned:advance-fees` | | 2,400.00 |

Never from customer money (G20.8).

### L13 · Daily part of the sales repays the advance

Kind `advance_repaid` · key `advance:<id>:<day>`

**Information:** Merchant's statement. **Money:** None; the 80.00 become our money, so they are swept (M10).

Books of Acme Pay:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 80.00 | |
| `advance:cafe-luna` | | 80.00 |
| `unearned:advance-fees` | 8.57 | |
| `income:advance-fees` | | 8.57 |

2,400 ÷ 22,400 of each payment is earned, in the simplified model of G20.8.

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
| Token payment seen, not final | A pending event with its confirmations (G21.1) | X8 |
| Voucher or payment request issued | An order that waits. No debt exists yet (G12.5) | M1 with `receivable:rail:<rail>` |

## 16. Rules the books must satisfy

| # | Rule | Check |
|---|---|---|
| 1 | Debits equal credits per transaction and currency | At commit |
| 2 | Every transaction kind has a posting rule, except `reversal`, which must be the exact mirror of its original | At posting |
| 3 | `payout:in-transit` and `withdrawal:in-transit` equal the sum of orders sent without confirmation, rejection or return | Every hour |
| 4 | `receivable:acquirer` equals captured sales minus refunds, disputes and settled batches, item by item | After each report |
| 5 | `bank:customer-funds` ≥ wallets + merchants with a credit balance + reserves + payouts and withdrawals in transit + unidentified receipts + held and blocked money. Money still at the acquirer or the rail may be deducted only if licence and law allow it | Daily, before any sweep (M10) |
| 6 | `bank:*` equals the bank statement after the listed open items | Daily |
| 7 | `suspense:*`: every item has an owner and an age; the balance returns to zero | Daily |
| 8 | Merchants with a debit balance are reported separately, never netted against the others | Daily |
| 9 | `clearing:interbank` is zero after the last cycle has settled | Each cycle |
| 10 | `fx:receivable:*`, `fx:payable:*` are zero when no deal is open; closed positions are zero after X4 | Daily |
| 11 | `merchant:<id>` = sales − fees − refunds − disputes − reserve movements − payouts | Per merchant, daily |
| 12 | A GL control account equals the sum of its detail accounts | Daily and at closing |
| 13 | `held:*`, `blocked:*` and `receivable:recall` equal the open cases, item by item | Daily |
| 14 | `migration:old-core` and `migration:new-core` agree each evening; `migration:opening` is zero when the move is over | During a migration |
| 15 | `loan:*` and `advance:*` equal the balances in the loan system; `unearned:*` is zero when the credit is repaid | Daily |

## 17. The catalogue as code

`catalogue.py` extends `chart.py` from G14.2, which needs `ledger.py` from G14.1. The accounts for several currencies are missing here, because `fx.py` (G14.6) opens and checks them itself. In a ledger with two accounts per merchant (M6), replace `merchant:*` by `merchant:*:pending` in the rules for `card_sale` and `rail_sale` and by `merchant:*:available` in the others. B6 also takes a reserve from `:pending`, before the money becomes payable. `migration_opening` has no rule here, since it may touch every account: allow it only in the migration job, for a few days. With several banks, allow `bank:customer-funds:*` wherever `bank:customer-funds` stands.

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
    Family("receivable:recall", "1130", "asset", "Money sent twice or wrongly, claimed back"),
    Family("receivable:conversion-partner", "1140", "asset", "Tokens sold, money not here yet"),
    Family("loan:*", "1200", "asset", "Capital that a customer owes us"),
    Family("advance:*", "1210", "asset", "Future sales bought from a merchant, not collected yet"),
    Family("allowance:credit-losses", "1290", "asset", "Expected losses, deducted from the loans"),
    Family("asset:own-test-wallets", "1910", "asset", "Our own money inside test wallets"),
    Family("held:review:*", "2011", "liability", "Owed to a customer, stopped while a case is open"),
    Family("blocked:sanctions:*", "2012", "liability", "Owed to a listed person, frozen by law"),
    Family("payable:acquirer-fees", "2210", "liability", "Services received, invoice not here yet"),
    Family("payable:partner:*", "2220", "liability", "Share of our fee, owed to a partner"),
    Family("unearned:merchant-fees", "2410", "liability", "Merchant fee for a credit still running"),
    Family("unearned:advance-fees", "2420", "liability", "Price of an advance, not earned yet"),
    Family("migration:opening", "3900", "equity", "Counterpart of opening balances, zero at the end"),
    Family("income:advance-fees", "4080", "income", "Earned part of the price of advances"),
    Family("expense:partner-share", "5100", "expense", "The part of our fee that a partner receives"),
    Family("expense:credit-losses", "5110", "expense", "Losses on loans and advances"),
    Family("expense:conversion", "5120", "expense", "Cost of turning tokens into money"),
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
    "rail_settlement": ({"bank:customer-funds", "expense:acquirer-fees", "expense:bank-fees"},
                        {"receivable:rail:*"}),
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
    "rail_sale": ({"receivable:rail:*"}, {"merchant:*", "tax:vat-payable", "income:merchant-fees"}),
    "settlement": ({"bank:customer-funds", "bank:operating", "expense:acquirer-fees",
                    "expense:bank-fees", "expense:rounding"}, {"receivable:acquirer"}),
    "fee_invoice": ({"tax:vat-recoverable", "expense:acquirer-fees", "expense:software",
                     "payable:acquirer-fees"}, {"payable:suppliers"}),
    "fee_paid": ({"payable:suppliers", "payable:acquirer-fees", "payable:partner:*"},
                 {"bank:operating"}),
    "funds_available": ({"merchant:*:pending"}, {"merchant:*:available"}),
    "refund": ({"merchant:*", "income:merchant-fees"}, {"receivable:acquirer"}),
    "reserve_held": ({"merchant:*"}, {"merchant:*:reserve"}),
    "margin_sweep": ({"bank:operating"}, {"bank:customer-funds"}),
    "payout_sent": ({"merchant:*"}, {"payout:in-transit", "income:merchant-fees"}),
    "payout_confirmed": ({"payout:in-transit", "withdrawal:in-transit"}, {"bank:customer-funds"}),
    "payout_rejected": ({"payout:in-transit", "withdrawal:in-transit"},
                        {"wallet:*", "merchant:*", "suspense:receipts"}),
    "payout_returned": ({"bank:customer-funds"}, {"wallet:*", "merchant:*", "suspense:receipts"}),
    "bank_fee": ({"expense:bank-fees"}, {"bank:operating", "bank:customer-funds"}),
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
    "funds_held": ({"wallet:*", "merchant:*"}, {"held:review:*"}),
    "funds_released": ({"held:review:*"}, {"wallet:*", "merchant:*"}),
    "held_sent_back": ({"held:review:*"}, {"payout:in-transit"}),
    "funds_blocked": ({"wallet:*", "merchant:*", "held:review:*"}, {"blocked:sanctions:*"}),
    "test_top_up": ({"bank:customer-funds", "asset:own-test-wallets"}, {"wallet:*", "bank:operating"}),
    "refund_failed": ({"receivable:acquirer"}, {"merchant:*", "income:merchant-fees"}),
    "partner_share": ({"expense:partner-share"}, {"payable:partner:*"}),
    "collection_returned": ({"merchant:*", "income:merchant-fees"},
                            {"bank:customer-funds", "receivable:rail:*"}),
    "fee_accrued": ({"expense:acquirer-fees"}, {"payable:acquirer-fees"}),
    "duplicate_execution": ({"receivable:recall"}, {"bank:customer-funds", "suspense:payments"}),
    "recall_repaid": ({"bank:operating", "bank:customer-funds"}, {"receivable:recall"}),
    "recall_closed": ({"merchant:*", "wallet:*", "expense:operating-losses"}, {"receivable:recall"}),
    "bank_debit_assigned": ({"payout:in-transit", "withdrawal:in-transit"}, {"suspense:payments"}),
    "token_sale": ({"receivable:conversion-partner", "expense:conversion"},
                   {"merchant:*", "income:merchant-fees"}),
    "loan_purchase": ({"loan:*"}, {"merchant:*", "unearned:merchant-fees"}),
    "credit_loss_expected": ({"expense:credit-losses"}, {"allowance:credit-losses"}),
    "instalment": ({"receivable:acquirer", "bank:operating", "wallet:*"}, {"loan:*"}),
    "credit_fee_earned": ({"unearned:merchant-fees"}, {"income:merchant-fees"}),
    "loan_reduced": ({"merchant:*"}, {"loan:*", "wallet:*"}),
    "advance_paid": ({"advance:*"}, {"bank:operating", "unearned:advance-fees"}),
    "advance_repaid": ({"merchant:*", "unearned:advance-fees"}, {"advance:*", "income:advance-fees"}),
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

Checked on 23 December 2026.
