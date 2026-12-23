# B2 — Wallet

> After this project you can run a stored-value wallet whose customers never spend more than they have, whose pooled bank account covers every balance each evening, and whose withdrawals survive a bank that doesn't answer.

**Level:** project, stage 2 · **Needs:** B1, G14.3, G14.8, G6.11 · **Look up:** R1, R7, R13, R14

---

**What you build:** a wallet service on top of the ledger of B1, a bank simulator that keeps its own books and misbehaves on demand, and a daily closing job that compares the two. You write all code. This page fixes the behaviour and the numbers of one test week.

**The two sentences to prove:** the *available* balance never goes below zero through a customer's action. And every evening, the bank's statement of the pooled account equals what Acme Pay owes to its customers.

## 1. The real system

A **stored-value wallet** is an app balance that the wallet company owes to the customer. The money of all customers lies in one **pooled account** at a bank. The bank knows the total, and only the company's ledger knows the owners (G14.8).

```text
  Ana    Beat    Café Luna          customers: have a claim on Acme Pay
     \     |     /
   +---------------+   orders, references    +---------------------+
   |   Acme Pay    | ----------------------> |  Bank A             |
   |  wallet API   | <---------------------- |  customer-funds     |
   |  ledger (B1)  |   answers, statement    |  operating          |
   +---------------+                         +---------------------+
        |     ^                                        ^
        |     | report                                 | pays two days later
        v     |                                        |
   file of balances for            +-----------+       |
   an independent party            | Acquirer  |-------+
                                   +-----------+
```

| Who | Does what | Earns |
|---|---|---|
| Wallet company | Holds the balances, moves them, protects the money | Fees from merchants; interest on the pool where law and contract allow it |
| Bank | Keeps the pooled account and the company's own account, executes payment orders | Account and payment fees |
| Acquirer | Collects card top-ups | A fee per card payment |
| Supervisor | Licenses the wallet company, asks for proof of the daily check | – |

What the rules look like in two places (both documented, details in G18.9):

- **European Union.** An e-money institution must protect the funds it received for e-money. For funds from a payment instrument such as a card, Article 7 of Directive 2009/110/EC sets an outer limit: protected at the latest five business days after the e-money was issued.
- **United Kingdom.** New safeguarding rules of the FCA for payment and e-money firms apply since 7 May 2026. Their stated aims are fewer shortfalls and a faster return of the money if a firm fails.

## 2. Simplifications

| Left out | In reality |
|---|---|
| One bank, one pooled account, CHF only | Several banks, money in transit between them (G14.8 §8) |
| Identity check is a field in a table | Providers, documents, lists, reviews (G18.1) |
| Merchants keep their balance in the wallet system; no merchant payouts | Payouts, reserves, disputes (B6) |
| Card top-ups always succeed, no chargebacks | A loss weeks later, when the wallet is empty (R1 D9) |
| Withdrawals are free | A fee, and a decision about giving it back |
| No interest on the pool | G14.8 §5 |
| Bank days are Monday to Friday | Holidays per country (R12) |

## 3. Money flow and message flow

**Message flow of a withdrawal whose answer is lost:**

```text
 Beat         wallet service                     Bank A
  | withdraw 100  |                                |
  |-------------->| hold? balance? book W11        |
  |<- "on its way"| state sent                     |
  |               |-- order ref=WD-1, 100.00 ----->| executes, books -100.00
  |               |              X  answer lost    |
  |               | state unknown                  |
  |               |-- query ref=WD-1 ------------->|
  |               |<-- executed -------------------|
  |<--- "paid" ---| state executed, book P2        |
```

**Money flow of the main events:**

| Event | Bank A owes Acme (pool) | Bank A owes Acme (own) | Acme owes customers |
|---|---|---|---|
| Top-up by transfer 300 | +300 | – | Ana +300 |
| Transfer Ana → Beat 50 | – | – | Ana −50, Beat +50 |
| Hold 80 | – | – | – (only the available balance falls) |
| Payment 74.50 at the café | – | – | Ana −74.50, café +73.75 |
| Fee swept 0.75 | −0.75 | +0.75 | – |
| Card top-up 200 | – | – | Beat +200 |
| Prefunding 200 | +200 | −200 | – |
| Acquirer pays 197.60 | – | +197.60 | – |
| Withdrawal ordered 100 | – | – | Beat −100, in transit +100 |
| Withdrawal executed | −100 | – | In transit −100 |

Look at the card top-up: the claim appears without money. The prefunding closes the gap on the same day.

## 4. Data model and postings

### 4.1 Tables

| Table | Source | Notes |
|---|---|---|
| Everything of B1 | B1 | Imported as a package |
| `account_balances` | G14.4 §3 | Now `held_minor` is used: available = balance − held |
| `holds` | G14.3 §4 | `reference` unique; `expires_at` required |
| `pool_checks` | G14.8 §7 | One row per day, plus a reference to the statement |

```sql
CREATE TABLE wallets (
  id         text PRIMARY KEY,                         -- 'ana'
  status     text NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending', 'open', 'blocked', 'closed', 'refused')),
  top_up_ref text NOT NULL UNIQUE,                     -- 'ANA-7731', given to the customer
  day_limit_minor bigint NOT NULL CHECK (day_limit_minor >= 0)
);

CREATE TABLE withdrawals (
  id           text PRIMARY KEY,                       -- 'WD-1', also the reference at the bank
  wallet_id    text   NOT NULL REFERENCES wallets (id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  iban         text   NOT NULL,
  status       text   NOT NULL DEFAULT 'created'
               CHECK (status IN ('created', 'sent', 'unknown', 'executed',
                                 'rejected', 'returned', 'completed')),
  reason       text,                                   -- ISO 20022 code (R7)
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX withdrawals_open ON withdrawals (updated_at)
  WHERE status IN ('created', 'sent', 'unknown');

CREATE TABLE statement_lines (                         -- written by the import only
  account        text   NOT NULL,                      -- 'bank:customer-funds'
  line_id        text   NOT NULL,                      -- the bank's id
  booking_date   date   NOT NULL,
  amount_minor   bigint NOT NULL CHECK (amount_minor <> 0),
  kind           text   NOT NULL CHECK (kind IN ('credit', 'order', 'return', 'fee', 'own')),
  reference      text   NOT NULL,
  reason         text,                                 -- of a return: 'AC04'
  transaction_id uuid   REFERENCES transactions (id),  -- what we booked for it
  PRIMARY KEY (account, line_id)
);
```

### 4.2 Posting rules

Codes and accounts are those of R1.

| Event | R1 | Key |
|---|---|---|
| Top-up by transfer, reference known | W2 | `bank-credit:<line id>` |
| Money without a usable reference; later assigned | W3, W4 | `bank-credit:<line id>`, `assign:<line id>` |
| Card top-up; own money moved in | W6, W13 | `sale:<id>`, `funding:<id>` |
| Transfer between wallets | W9 | `transfer:<id>` |
| Payment to a merchant, capture of a hold | W10 | `wallet-payment:<id>` |
| Withdrawal ordered, executed, rejected, returned | W11, P2, P3, P4 | `withdrawal:<id>`, `…:confirmed`, `…:rejected`, `…:returned` |
| Fee income moved out of the pool | M10 | `sweep:<day>` |
| Acquirer pays to the own account | M2 | `batch:<id>` |
| Bank takes its fee from the pool | P5, then W13 | `bank-fee:<line id>`, `funding:<line id>` |

R1 §17 allows what this wallet needs: `settlement` may debit `bank:operating`, and `bank_fee` may credit `bank:customer-funds`. If you loaded an older copy of the rules in B1, widen these two as a reviewed change of data.

The merchant fee is **1% of the amount, rounded half up to a whole Rappen**. For 74.50 this is 0.745, so 0.75.

**Capture of the hold**, books of Acme Pay, in the same database transaction as the end of the hold:

| Account | Debit | Credit |
|---|---|---|
| `wallet:ana` | 74.50 | |
| `merchant:cafe-luna` | | 73.75 |
| `income:merchant-fees` | | 0.75 |

**Withdrawal ordered**, then **returned** by the payee's bank after execution:

| Account | Debit | Credit |
|---|---|---|
| `wallet:beat` | 100.00 | |
| `withdrawal:in-transit` | | 100.00 |

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 100.00 | |
| `wallet:beat` | | 100.00 |

**The bank takes 5.00 from the pool**, and Acme refills it on the same day:

| Account | Debit | Credit |
|---|---|---|
| `expense:bank-fees` | 5.00 | |
| `bank:customer-funds` | | 5.00 |

| Account | Debit | Credit |
|---|---|---|
| `bank:customer-funds` | 5.00 | |
| `bank:operating` | | 5.00 |

### 4.3 What counts as owed

`wallet:*` + `merchant:*` + `withdrawal:in-transit` + `suspense:receipts`, each account alone, negative balances counted as zero. The list in G14.8 has no merchants, because no merchant existed there. Every new liability of a later project must be added here.

## 5. Interfaces

### 5.1 Wallet API

Every `POST` needs `Idempotency-Key`. Amounts are strings in francs, as in the lab. For the tests, `POST /admin/wallets` creates an open wallet with its `top_up_ref` and day limit, and `POST /admin/receipts/{line id}/assign` with `{"wallet": "ana"}` books W4.

| Request | Success | Refusals |
|---|---|---|
| `POST /wallets/{id}/transfers` `{"to": "beat", "amount": "50.00"}` | `201` | `409 insufficient_funds`, `wallet_blocked`, `day_limit` |
| `POST /wallets/{id}/holds` `{"merchant": "cafe-luna", "amount": "80.00", "expires_at": …}` | `201` | As above |
| `POST /holds/{id}/capture` `{"amount": "74.50"}` | `201` | `409 not_active`; `422` more than the hold |
| `POST /holds/{id}/release` | `200` | `409 not_active` |
| `POST /wallets/{id}/card-top-ups` `{"amount": "200.00"}` | `201` | `409` |
| `POST /wallets/{id}/withdrawals` `{"amount": "100.00", "iban": …}` | `202` with the state | `409` |
| `GET /wallets/{id}/balance` | `200` | `404` |
| `GET /withdrawals/{id}` | `200` with state and reason | `404` |

```json
{"wallet": "ana", "currency": "CHF", "balance": "250.00", "held": "80.00", "available": "170.00",
 "holds": [{"id": "h1", "merchant": "cafe-luna", "amount": "80.00",
            "expires_at": "2027-01-19T10:00:00Z"}]}
```

**Day limit:** transfers, holds and withdrawals that a wallet orders on one calendar day in Zürich may not add up to more than `day_limit_minor`. Refused orders don't count; a later release or rejection doesn't give anything back. Set 1,000.00 for the test week, and a limit that never matters in parts B and C.

Only a hold whose capture has not happened can be captured, and only once. A capture after the expiry is refused here. That differs from G14.3, where a card scheme obliges the bank to pay: this wallet makes its own rules, and the merchant agrees to them.

### 5.2 Bank simulator

It has **its own database** and never imports your ledger. Otherwise your test compares your error with your error.

| Request | Behaviour |
|---|---|
| `POST /orders` `{"reference": "WD-1", "account": "customer-funds", "amount_minor": 10000, "iban": …}` | `executed`, `accepted` (executed on the next bank day) or `rejected` with a code. The same reference again: the first answer, no second payment |
| `GET /orders/{reference}` | State, or `404 not_received`: nothing with this reference *so far* |
| `POST /orders/{reference}/cancel` | `cancelled` if it wasn't executed. The bank remembers this even for a reference it has never seen, and refuses it from then on. Otherwise `409 executed` |
| `GET /lines/{account}?after={line id}` | Lines booked so far, also during the day, in the form of the `L` lines below |
| `GET /statements/{account}/{date}` | Statement as below; `404` until the day is closed |
| `POST /admin/credits`, `/admin/fees`, `/admin/returns` | Creates money from outside, a fee, a return with a reason |
| `POST /admin/close-day` | Closes the day of both accounts. At the start of the next bank day, the bank executes the orders it has `accepted` |
| `POST /admin/faults` | `lose_request`, `lose_answer`, `reject`, `next_day`, `delay_ms`, `missing_statement` |

Sweeps and refills are orders too. Their payee is `"to_account": "operating"` or `"customer-funds"` in place of `iban`, and the bank books a line on both accounts.

⚠️ `404` isn't a "no". Your order can still be on its way. Two reactions are safe: send the *same* reference again, because the bank executes a reference once, or cancel it and wait for `cancelled`. Giving the money back or using a new reference after a `404` can pay twice.

### 5.3 Statement file

```text
H|STATEMENT|1|customer-funds|2027-01-13|69425
L|A-0007|2027-01-13|-10000|order|WD-1|
T|1|59425
```

`H`: account, day, opening balance. `L`: line id, booking date, amount, kind, reference, reason. `T`: number of lines, closing balance.

| Kind of line | Reference |
|---|---|
| `credit` | What the payer wrote, or the acquirer's batch id |
| `order` | Reference of your order |
| `return` | Reference of the order that comes back, with the reason |
| `fee` | Empty |
| `own` | Reference of the sweep or refill |

The kind comes from the bank, never from the text. A payer can write `WD-1` into the reference of a transfer, and that must not become a return.

Refuse the file if opening + lines ≠ closing, if the opening differs from the last closing, or if the number is wrong.

### 5.4 Balance file for an independent party

One line per customer and one total, every night, with the hash chain of B1 §5.4: `B|ana|25050|CHF`. It must be readable without your software.

### 5.5 Events

`hold.active`, `hold.captured`, `hold.released`, `hold.expired`, `payout.executed`, `payout.unknown`, `payout.rejected`, `payout.returned`, `transfer_in.credited`, `transfer_in.unassigned`, `account.blocked`, in the envelope of R13. A withdrawal uses the names of the machine `payout`.

## 6. State machine

The machine `payout` of R13 §3.5, for withdrawals:

```text
 created --> sent --+--> executed --+--> completed
    ^               |        ^      +--> returned     P4, back to the wallet
    |               |        |
    |               +--> rejected                     P3, back to the wallet
    |               |        ^
    |               v        | definite answer, query, or statement line
    +----------- unknown ----+
     after "not received": same reference again
```

- Each step is a guarded update together with its posting. Two triggers for the same step: one changes a row, the other changes none.
- R13 allows `unknown` → `created` only if the bank guarantees that it never got the reference. This bank guarantees something else that is enough: it executes a reference once. So the step is safe only with the *same* reference.
- From `unknown` there is no way out by time alone. After 60 seconds, ask. After one hour, alert.
- The statement is the strongest witness. A line with the reference `WD-1` moves the withdrawal to `executed`, even if no answer ever came.

Holds: `active` → `captured`, `released` or `expired`. Wallets: `pending` → `open` ⇄ `blocked` → `closed`. Closing needs balance zero, no active hold and no open withdrawal.

## 7. Failure list

| Inject | Must stay true |
|---|---|
| 200 holds at once on one wallet | Sum of holds ≤ balance |
| Bank answer lost after execution | One payment at the bank, one posting P2 |
| Order lost before the bank | No loss: query, then the same reference again |
| Answer *and* statement line arrive together | P2 booked once |
| Return arrives twice | P4 booked once |
| Statement missing in the evening | The check fails loudly and doesn't say "covered" |
| Statement imported twice | Nothing changes |
| Capture and expiry at the same moment | Exactly one wins |
| Top-up with a wrong reference | Money in `suspense:receipts`, still part of the cover |
| Service killed between posting and bank call | The order is sent after the restart, once |
| Bank fee taken from the pool | Found on the same day, refilled from own money |

## 8. Acceptance tests

**A. The test week.** Monday 11 to Friday 15 January 2027. Fees are swept and gaps are filled every evening *before* the bank closes its day, so the statement already contains these movements.

| Day | Events, in this order |
|---|---|
| Mon | Capital 5,000.00 to the own account. Credits: 300.00 for Ana, 120.00 for Beat, 75.00 with the reference `ANNA-7731`. Ana sends Beat 50.00 |
| Tue | Beat tops up 200.00 by card; prefunding 200.00. Hold of 80.00 for Ana at Café Luna. Ana tries to send 171.00. Capture 74.50. The 75.00 is assigned to Ana |
| Wed | Beat withdraws 100.00 (`WD-1`, answer lost after execution). Ana withdraws 60.00 (`WD-2`, rejected with `AC01`) |
| Thu | `WD-1` is returned with `AC04`. The acquirer pays 197.60, fee 2.40. The bank takes 5.00 from the pool. Ana withdraws 40.00 (`WD-3`, execution on the next day) |
| Fri | `WD-3` is executed. Beat withdraws 30.00 (`WD-4`, request lost before the bank; the query says `not_received`; sent again and executed) |

Expected every evening, after the closing job:

| Evening | Ana | Beat | Café Luna | Suspense | In transit | **Owed** | **Statement, pool** | Swept | Own account |
|---|---|---|---|---|---|---|---|---|---|
| Mon | 250.00 | 170.00 | 0.00 | 75.00 | 0.00 | **495.00** | **495.00** | 0.00 | 5,000.00 |
| Tue | 250.50 | 370.00 | 73.75 | 0.00 | 0.00 | **694.25** | **694.25** | 0.75 | 4,800.75 |
| Wed | 250.50 | 270.00 | 73.75 | 0.00 | 0.00 | **594.25** | **594.25** | 0.00 | 4,800.75 |
| Thu | 210.50 | 370.00 | 73.75 | 0.00 | 40.00 | **694.25** | **694.25** | 0.00 | 4,993.35 |
| Fri | 210.50 | 340.00 | 73.75 | 0.00 | 0.00 | **624.25** | **624.25** | 0.00 | 4,993.35 |

- The transfer of 171.00 is refused, because 170.00 are available, although the balance is 250.00.
- With a day limit of 100.00, a second transfer of 60.00 on the same day is refused with `day_limit`.
- Final states: `WD-1` returned, `WD-2` rejected, `WD-3` and `WD-4` executed.
- Control for Friday: own account = 5,000.00 + 0.75 − 2.40 − 5.00 = 4,993.35. `receivable:acquirer` and `withdrawal:in-transit` are zero.

`WD-4` goes `unknown` → `created` → `sent` → `executed`, always with the same reference. Repeat the case with the lost request arriving ten seconds late, after your repetition: the bank still pays once.

**B. Concurrency**

1. Balance 500.00, 200 simultaneous holds of 10.00: exactly 50 accepted, 150 refused, available 0.00.
2. Balance 100.00, one hold of 80.00 and one transfer of 80.00 at the same time, 500 repetitions: always exactly one succeeds.
3. Capture and expiry of the same hold at the same time, 500 repetitions: exactly one wins, and `held_minor` ends at 0, never below.
4. The same withdrawal request 50 times with one key: one row, one order at the bank, 50 equal answers.

**C. Random month.** Six wallets, 30 bank days, 60 random actions per day from a fixed seed: credits (10% with an unknown reference), transfers, card top-ups with prefunding, holds, captures, bank fees, withdrawals with a random fault. After **each action**: no wallet's available balance is below zero. **Each evening**: owed = pool in the ledger = pool on the statement; no withdrawal is `unknown`; `drift()` is empty. Run it with at least five seeds.

**D. The check can fail.** Four sabotages, each on a fresh copy: book a card top-up without prefunding; let the bank omit the line of an executed withdrawal, with matching totals in the file; add 9.00 to a wallet with a raw posting against `income:float-interest`, past the posting rules; remove the statement. The closing job must report a shortfall of the right size, a difference on the right account, or a missing statement. It never says "covered".

**E. Crash.** Kill the service 20 times at random points during test C. After the restart, the month ends with the same balances as a run with the same seed without crashes.

## 9. Operations

**The daily closing job**, in this order:

1. Import the lines of the day so far, for both accounts; match withdrawals, credits, returns, fees.
2. Resolve every `unknown` with a query, and send again what the bank doesn't know.
3. Compute own money inside the pool *from the entries* on `income:merchant-fees` since the last sweep, and order the sweep. Order refills only for bank fees that were recognised. An unexplained gap is never refilled by a program, because that would hide it.
4. When the bank has closed the day, fetch the final statement and import it.
5. Compare: ledger with statement, statement with owed. Store the result with the statement's hash.
6. Write the balance file and send it out.

| Metric | Alert |
|---|---|
| Cover = statement − owed | Any value except 0.00 after closing |
| Closing job finished | Not by its time |
| Withdrawals in `unknown` | Older than 1 hour |
| `suspense:receipts` | Item older than 2 bank days |
| Own account | Less than two days of expected card top-ups |
| Declines by `insufficient_funds` | Sudden change |

**Runbook: the cover is negative.**

1. Fill the gap from the own account today (W13), with two approvers. Investigate afterwards.
2. Is there a difference between ledger and statement? Then a movement is booked on one side only. Look at the lines without a transaction.
3. No difference? Then a claim was created without money. List today's credits to wallets by kind.
4. Never close the gap by changing a customer's balance.

**Deployment.** Stop the sender of bank orders before a release, let open calls end, start the new version, then the sender. Orders that were `created` wait in the database.

## 10. Security and compliance notes

- **Personal data:** names, IBANs, behaviour. Mask IBANs in logs and events.
- **Money out is the critical path.** A new withdrawal account needs stronger authentication and a waiting time (R14: PAY-04), and withdrawals have limits (PAY-05).
- **No customer request can reach `bank:operating` or the sweep.** Separate credentials at the bank for customer orders and treasury orders (MON-01, MON-02, MON-08).
- **Rules:** protection of customer funds (G18.9), identity check and monitoring (G18.1, G18.4), strong customer authentication where the law asks for it (G12.12).
- **`blocked` has a direction.** A block for suspected fraud often stops debits only. Don't tell the customer about a report to an authority (G18.4).

## 11. The gap to production

- **Licence.** Holding balances for the public needs a licence almost everywhere: e-money, deposit or a similar one (G18.10; C5.6 for Colombia, S7.12 for Switzerland). A lawyer in that country must confirm which one applies.
- **Contracts:** a bank that agrees to hold customer funds and confirms the status of the account; an acquirer; an identity provider.
- **Own money:** capital by law, plus prefunding for card top-ups.
- **Controls:** external audit of the daily check, a plan for returning the money if the company ends, a second bank.
- **Product risks not simulated:** card fraud on top-ups, account takeover, deceived customers.
- **People:** operations every bank day, compliance, support, treasury with two approvers.

---

## Order of work

1. **Predict.** 100 withdrawals, 20% of the answers lost after execution. How many customers are paid twice if your code answers a timeout with a new withdrawal? Write the number.
2. **Wrong way first:** holds as "read available, then insert", and a retry with a new reference. Run part B, test 1, and then 100 withdrawals with `lose_answer` 0.2. Keep the numbers.
3. **Decide:** who may create a hold, and which row do they meet on? When does the pool check stop the business, and when does it only call a person? Is a payment to a merchant one step, or always hold and capture?
4. **Build:** bank simulator → top-ups and statement → transfers, holds → withdrawals with `unknown` → closing job → test week → random month → crashes.

## Hints

<details markdown="1">
<summary><strong>Hint 1: one row for the decision</strong></summary>

Holds, transfers and withdrawals must all pass the same guarded update on `account_balances`. For a hold, only `held_minor` changes. With liabilities stored as negative numbers, the condition for an additional amount *x* is `balance_minor + held_minor + x <= 0`.

</details>

<details markdown="1">
<summary><strong>Hint 2: when do you call the bank?</strong></summary>

Never inside the database transaction. Commit 1: posting W11, state `created`. Commit 2: state `sent`. Then the call. Then commit 3 with the result. If the process dies after commit 2, nobody knows whether the call happened, so a restart treats an old `sent` like `unknown`.

</details>

<details markdown="1">
<summary><strong>Hint 3: answer and statement line at the same time</strong></summary>

Both use the same function `mark_executed(id)`: a guarded update from `sent` or `unknown`, and the posting with the key `withdrawal:<id>:confirmed`. The statement import always links its line to the transaction, even if the function had nothing to change.

</details>

<details markdown="1">
<summary><strong>Hint 4: the sweep hides a problem</strong></summary>

If you compute the sweep as "pool minus owed", the cover is zero by construction, and money that nobody credited moves to your own account. Compute it from the income entries inside the pool. Then a surplus stays visible.

</details>

<details markdown="1">
<summary><strong>Hint 5: the month differs after a crash</strong></summary>

Give each random action its id and its fault *before* the run, from the seed. If the random generator lives in the service, a restart changes the story, and two runs can't be compared.

</details>

## Done when

- [ ] The five evenings match, and tests B to E pass with five seeds.
- [ ] The wrong version's double payments are in `EVIDENCE.md`, next to your prediction.
- [ ] Somebody can compute Ana's balance from the balance file without your software.
- [ ] You can explain in one minute why ledger and bank can agree while customer money is missing.

## Sources

- [Directive 2009/110/EC, Article 7](https://www.legislation.gov.uk/eudr/2009/110/article/7): protection of funds, five business days. Page read; the text is the version of the end of 2020.
- [FCA, PS25/12](https://www.fca.org.uk/publications/policy-statements/ps25-12-changes-safeguarding-regime-payments-and-e-money-firms): new safeguarding rules, start on 7 May 2026, aims. Page read.
- The test week and all fees are invented. The balances were calculated by a program.

Checked on 23 December 2026.
