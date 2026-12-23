# R13 — States and events

> State machines and event names used by the projects. Copy the table into the code; everything that isn't in the table is refused.

**Level:** reference · **Version:** 2, 23 December 2026 · **Used by:** G15.2, G15.7, B2 to B13

---

## 1. Rules for every machine

| # | Rule | Reason |
|---|---|---|
| 1 | A step that isn't in the table is refused and logged | A missing case must be visible |
| 2 | The new state, the ledger entries and the outbox row are written in one database transaction | None of the three can exist alone |
| 3 | The step is a guarded update: `UPDATE … SET status = 'sent' WHERE id = … AND status = 'created'` | Two triggers at the same moment: one changes a row, the other none |
| 4 | `unknown` is a real state. A timeout leads there and never to a failure | Silence proves nothing (G9.7) |
| 5 | Only a definite answer, a query or a reconciliation leaves `unknown` | A guess creates duplicates or lost money |
| 6 | The same trigger twice has no second effect: check the inbox (event id) before the state | Messages arrive more than once |
| 7 | A trigger that is too early is parked and tried again, not dropped | Messages arrive in any order |
| 8 | Final states have no exits. Later facts get their own record: return, dispute, refund | The history stays true |
| 9 | Each step is stored: from, to, trigger, time, actor, evidence | Audit trail (G14.9) |
| 10 | Every state that waits has an age limit and an alert | Nothing waits for ever |

Notation: **Trigger** is what arrives or is decided. **Condition or action** is checked or done in the same step. **Posting** points to R1; a dash means that no ledger entry is made. State names in code use American spelling (`authorized`), like the lab and most public APIs.

## 2. Overview

| Machine | Record | Starts as | Final states | Used by |
|---|---|---|---|---|
| `payment` | Payment | `authorizing` | `declined`, `reversed`, `voided`, `refunded` | B5, B6; `lab/01_PROOFS.md` |
| `card_attempt` | Card attempt | `sent` | `declined`, `reversed`, `cleared` | B4, B5 |
| `refund` | Refund | `pending` | `succeeded`, `failed` | B5, B6 |
| `hold` | Hold | `active` | `captured`, `released`, `expired` | B2, B4 |
| `payout` | Payout and withdrawal | `created` | `rejected`, `returned`, `completed` | B2, B6 |
| `transfer_out` | Outgoing transfer of a bank | `accepted` | `rejected`, `settled`, `returned` | B3, B9 |
| `transfer_in` | Incoming transfer | `received` | `credited`, `returned` | B2, B3, B12 |
| `instant_order` | Order on an instant rail | `created` | `rejected`, `completed` | B8, B11 |
| `alias` | Key in a directory | `active` | `cancelled` | B8, B11 |
| `dispute` | Dispute | `open` | `closed` | B6 |
| `merchant` | Merchant | `applied` | `refused`, `closed` | B6, B13 |
| `account` | Customer account or wallet | `pending` | `closed`, `refused` | B2, B9, B13 |
| `loan` | Loan | `approved` | `repaid`, `written_off`, `cancelled` | B9 |
| `invoice` | Invoice paid by reference | `issued` | `paid`, `cancelled` | B12 |
| `batch` | Settlement batch or statement | `received` | `reconciled` | B6, B7 |
| `break` | Reconciliation break | `open` | `matched`, `solved`, `written_off` | B7, B12 |
| `provider_call` | Call to a provider | `ready` | `succeeded`, `failed`, `abandoned` | B5, B10 |
| `webhook` | Webhook delivery | `pending` | `delivered` | B5 |
| `idempotency_key` | Idempotency key | `in_progress` | `expired` | B5, B10 |
| `case` | Alert and case | `open` | `dismissed`, `closed` | B13 |
| `instant_in` | Incoming order on an instant rail | `received` | `refused`, `expired`, `credited` | B8, B11 |
| `collection` | Direct debit, creditor's side | `created` | `cancelled`, `rejected`, `returned`, `refunded`, `reversed`, `completed` | G6.5, G12.5 |
| `bank_day` | Business day of a core system | `open` | `closed` | B9 |

The two shapes that repeat:

```text
 outgoing orders (payout, transfer, refund, provider call)

   created ──▶ sent ──────────▶ executed ──▶ (returned)
                │  └──────────▶ rejected
                │ timeout        ▲   ▲
                ▼                │   │ definite answer, query, reconciliation
             unknown ────────────┴───┘ (to executed or rejected)

 items that people work on (break, case, merchant check)

   open ──▶ in work ──▶ solved
               │ ▲  └──▶ given up, with a decision
               ▼ │
             waiting for somebody
```

## 3. The machines

### 3.1 Payment · `payment`

The merchant's payment as a whole. States and names are those of the lab; `requires_action` is added for payer authentication (3-D Secure, G10.5). Beside the state, the record keeps three amounts: authorized ≥ captured ≥ refunded.

Starts as `authorizing`. Final: `declined`, `reversed`, `voided`, `refunded`. Used by B5, B6; `lab/01_PROOFS.md`.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `authorizing` | `action_required` | `requires_action` | Send the payer to the bank's page | – |
| `requires_action` | `authenticated` | `authorizing` | Send the authorisation | – |
| `requires_action` | `authentication_failed` | `declined` | Also when the time for it is over | – |
| `authorizing` | `approved` | `authorized` | Store approval code and expiry | – |
| `authorizing` | `declined` | `declined` | Store the reason code (R7) | – |
| `authorizing` | `timeout` | `unknown` | Store the intent to reverse, or ask for the status | – |
| `unknown` | `approved_late` | `unknown` | Keep reversing, if a reversal was started | – |
| `unknown` | `reversal_acknowledged` | `reversed` | – | – |
| `unknown` | `query_approved` | `authorized` | Only if no reversal was started | – |
| `unknown` | `query_declined` | `declined` | Only if no reversal was started | – |
| `authorized` | `partly_captured` | `authorized` | captured + amount < authorized | M1 |
| `authorized` | `captured` | `captured` | captured + amount = authorized, or this is the last one, or the rest has expired | M1 |
| `authorized` | `voided` | `voided` | captured = 0; also when the authorisation expires. Release the hold at the issuer | – |
| `authorized` | `partly_refunded` | `authorized` | refunded + amount ≤ captured | M7, M8 |
| `captured` | `partly_refunded` | `captured` | refunded + amount < captured − disputed | M7, M8 |
| `captured` | `refunded` | `refunded` | refunded + amount = captured | M7, M8 |

`captured` isn't final, but a payment may rest there for ever. Settlement, payout and disputes have their own records. They aren't states of the payment.

### 3.2 Card attempt · `card_attempt`

One authorisation message and its reversal, from the side that sent it (G9.7). A payment can have several attempts, but only one that is open or approved. `cleared` is added here.

Starts as `sent`. Final: `declined`, `reversed`, `cleared`. Used by B4, B5.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `sent` | `approved` | `approved` | Answer within the time limit | – |
| `sent` | `declined` | `declined` | – | – |
| `sent` | `timeout` | `reversal_pending` | Also after a restart with an open `sent` | – |
| `reversal_pending` | `approved` | `reversal_pending` | Late answer: never back to `approved` | – |
| `reversal_pending` | `declined` | `declined` | Late answer: nothing to reverse | – |
| `reversal_pending` | `reversal_acknowledged` | `reversed` | Repeat the reversal until this arrives | – |
| `approved` | `cancelled` | `reversal_pending` | Void by the merchant | – |
| `approved` | `presented` | `cleared` | Clearing record sent | Q1 |

### 3.3 Refund · `refund`

A separate record, because a payment can have several refunds. The merchant's balance is reduced when the refund is created, so the same money can't be paid out in between.

Starts as `pending`. Final: `succeeded`, `failed`. Used by B5, B6.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `pending` | `sent` | `sent` | Same key for every attempt | M7, M8 at creation |
| `sent` | `timeout` | `unknown` | Never create a second refund | – |
| `unknown` | `sent` | `sent` | Repeat with the same key | – |
| `sent` | `accepted` | `succeeded` | The acquirer has accepted it. The cardholder sees the money later | – |
| `unknown` | `accepted` | `succeeded` | – | – |
| `sent` | `refused` | `failed` | Give the amount back to the merchant | M13 |
| `unknown` | `refused` | `failed` | – | M13 |

### 3.4 Hold · `hold`

A reservation beside the ledger (G14.3).

Starts as `active`. Final: `captured`, `released`, `expired`. Used by B2, B4.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `active` | `final_amount_booked` | `captured` | The posting and this step are one database transaction | I1, or W10 |
| `active` | `released` | `released` | Void, reversal, cancelled order | – |
| `active` | `expired` | `expired` | Job; guarded update `WHERE status = 'active'` | – |

A presentment after `expired` or `released` is booked without a hold. It doesn't change the state.

### 3.5 Payout and withdrawal · `payout`

An order from Acme Pay to its bank. The posting is made when the record is created: P1 for a merchant, W11 for a wallet.

Starts as `created`. Final: `rejected`, `returned`, `completed`. Used by B2, B6.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `created` | `sent_to_bank` | `sent` | The reference is fixed before sending | P1 or W11 at creation |
| `created` | `cancelled` | `rejected` | Only before the first attempt to send | P3 |
| `sent` | `timeout` | `unknown` | Amount stays in `payout:in-transit` | – |
| `unknown` | `bank_has_no_order` | `created` | Only if the bank guarantees that the reference was never received | – |
| `sent` | `bank_executed` | `executed` | Confirmation or statement line | P2 |
| `unknown` | `bank_executed` | `executed` | – | P2 |
| `sent` | `bank_rejected` | `rejected` | With reason | P3 |
| `unknown` | `bank_rejected` | `rejected` | With reason | P3 |
| `executed` | `returned` | `returned` | Return with reason code (R7) | P4 |
| `executed` | `return_period_over` | `completed` | Job; the period depends on the rail | – |

### 3.6 Outgoing transfer of a bank · `transfer_out`

The payer's bank in a batch system (G14.11).

Starts as `accepted`. Final: `rejected`, `settled`, `returned`. Used by B3, B9.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `accepted` | `submitted` | `submitted` | In a file or as a message | A2 at acceptance |
| `accepted` | `cancelled` | `rejected` | Before submission | A6 |
| `submitted` | `timeout` | `unknown` | Ask for the status; don't send a new transfer | – |
| `submitted` | `cleared` | `cleared` | – | A3 |
| `unknown` | `cleared` | `cleared` | – | A3 |
| `submitted` | `rejected` | `rejected` | With reason | A6 |
| `unknown` | `rejected` | `rejected` | With reason | A6 |
| `cleared` | `cycle_settled` | `settled` | One event for all transfers of the cycle | A4 |
| `cleared` | `returned` | `returned` | Return arrives before the cycle settles | A7 |

A return after `settled` is a new incoming transfer that refers to the original (A7). It has its own record, so `settled` can stay final.

### 3.7 Incoming transfer · `transfer_in`

The payee's side: a bank, or Acme Pay reading its bank statement.

Starts as `received`. Final: `credited`, `returned`. Used by B2, B3, B12.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `received` | `account_found` | `credited` | One statement line or message is credited once | W2, A3 |
| `received` | `account_not_found` | `unassigned` | Owner and age for each item | W3, A8 |
| `unassigned` | `assigned` | `credited` | With evidence | W4 |
| `unassigned` | `sent_back` | `returned` | – | W5, A7 |
| `received` | `refused` | `returned` | For example account closed | A8, then A7 |

### 3.8 Order on an instant rail · `instant_order`

One order seen by the payer's participant. The steps follow annex 2 of the Bre-B circular. The state names are ours: the circulars publish the steps and times, and the codes of the messages only in a technical specification for participants (see Sources).

Starts as `created`. Final: `rejected`, `completed`. Used by B8, B11.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `created` | `payer_funds_reserved` | `reserved` | Hold on the payer's account (step 1) | – |
| `created` | `refused` | `rejected` | No funds, limit, key not found | – |
| `reserved` | `sent_to_system` | `submitted` | Steps 2 and 3 | – |
| `submitted` | `settlement_funds_reserved` | `guaranteed` | Reservation at the settlement system (4 and 5) | – |
| `submitted` | `refused` | `rejected` | Release the hold | – |
| `guaranteed` | `payee_validated` | `accepted` | Payee's participant says yes, the payer's system declares acceptance (6 to 11) | – |
| `guaranteed` | `refused` | `rejected` | Release both reservations | – |
| `submitted` | `time_limit` | `unknown` | – | – |
| `guaranteed` | `time_limit` | `unknown` | – | – |
| `accepted` | `settled` | `settled` | Gross, in central-bank money (12) | A5, central bank's books |
| `accepted` | `time_limit` | `unknown` | After acceptance: exception procedure of the operator | – |
| `unknown` | `settled` | `settled` | From status query or reconciliation | A5, central bank's books |
| `unknown` | `refused` | `rejected` | Only with a definite answer, and not after acceptance unless the operator's exception procedure says so. Release the hold | – |
| `settled` | `customers_booked` | `completed` | Debit and credit at the customers' accounts (13) | A5, participants' books |

There is no step from `accepted` to `rejected`. The circular allows rejections only before acceptance. A return is a new order.

| Question | Bre-B, annex 5 of the circular |
|---|---|
| When does `time_limit` fire? | 45 seconds after the payer's confirmation, if the payer's system hasn't received the first confirmation of the settlement mechanism. It comes before the acceptance |
| What are the 20 seconds, then? | A target for 99.5% of orders, from the payer's confirmation to the message "debited". Not a state change |
| How do I leave `unknown`? | Query with `pacs.028`, answer with `pacs.002` |

A participant sees fewer steps: `guaranteed` and `accepted` happen in the systems, and nobody reports them to the payer's bank (B8, B11). Then `submitted` leads straight to `settled`; add this step to your copy of the table. If a `settled` arrives after `rejected`, the machine refuses it, and that is right: open a case at once, because the money has moved (B11).

### 3.9 Key in a directory · `alias`

Register, change, move, block and cancel, as in section 3.4.3 of the circular (C3.4). A registration that fails creates no record.

Starts as `active`. Final: `cancelled`. Used by B8, B11.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `active` | `blocked` | `blocked` | By the customer, or by the participant for fraud | – |
| `blocked` | `reactivated` | `active` | – | – |
| `active` | `move_started` | `moving` | No other change of the key until the move ends | – |
| `moving` | `move_confirmed` | `cancelled` | The new provider's record becomes active in the same step | – |
| `moving` | `move_failed` | `active` | – | – |
| `active` | `cancelled` | `cancelled` | – | – |
| `blocked` | `cancelled` | `cancelled` | – | – |

Changing the key or its account is a cancellation and a registration in one transaction.

**Lookups while `moving`.** Decide it per directory and write it down. In B8 they still return the old account until the new one is active, so a key always leads to exactly one account. The Bre-B circular speaks of a *suspension* by blocking or by a move (section 4.1.2 h), and its central directory resolves only active keys. The technical specification for moves isn't published yet, so the behaviour there is open.

### 3.10 Dispute · `dispute`

States and triggers of G9.8. `closed` is added; the column `outcome` keeps won or lost.

Starts as `open`. Final: `closed`. Used by B6.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `open` | `evidence_sent` | `in_review` | Before the internal deadline | D1 to D3 at opening |
| `open` | `accepted` | `lost` | – | – |
| `open` | `deadline_passed` | `lost` | Job; alert if nobody decided | – |
| `in_review` | `evidence_accepted` | `won` | – | D4 |
| `in_review` | `evidence_rejected` | `lost` | – | – |
| `won` | `second_chargeback` | `lost` | New key for the posting | D1 |
| `won` | `period_over` | `closed` | The money may be paid out | – |
| `lost` | `loss_booked` | `closed` | Fees and, if the merchant can't pay, the loss are booked | D5 to D7 |

While a dispute is `open`, `in_review` or `lost`, the disputed part can't be refunded.

### 3.11 Merchant · `merchant`

Starts as `applied`. Final: `refused`, `closed`. Used by B6, B13.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `applied` | `checks_started` | `in_review` | – | – |
| `in_review` | `documents_missing` | `waiting` | Reminder, then expiry | – |
| `waiting` | `documents_received` | `in_review` | – | – |
| `waiting` | `expired` | `refused` | – | – |
| `in_review` | `approved` | `active` | Second person for high risk | – |
| `in_review` | `refused` | `refused` | Store the reason, don't always disclose it | – |
| `active` | `suspended` | `suspended` | No new sales; decide separately about payouts | – |
| `suspended` | `reinstated` | `active` | – | – |
| `active` | `terminated` | `closing` | No sales; refunds and disputes continue | – |
| `suspended` | `terminated` | `closing` | – | – |
| `closing` | `settled_up` | `closed` | Balance and reserve are zero, dispute period over | M9 release, P1, or D6 |

### 3.12 Customer account or wallet · `account`

Starts as `pending`. Final: `closed`, `refused`. Used by B2, B9, B13.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `pending` | `identity_verified` | `open` | – | – |
| `pending` | `refused` | `refused` | – | – |
| `open` | `blocked` | `blocked` | Direction matters: block debits, credits or both | – |
| `blocked` | `unblocked` | `open` | – | – |
| `open` | `closed` | `closed` | Balance zero, no active hold, no open payment | – |
| `blocked` | `closed` | `closed` | As above, and the reason for the block is solved | – |

### 3.13 Loan · `loan`

The number of days in arrears is a value and not a state (G3.3, G16.5).

Starts as `approved`. Final: `repaid`, `written_off`, `cancelled`. Used by B9.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `approved` | `paid_out` | `current` | – | L1 |
| `approved` | `cancelled` | `cancelled` | – | – |
| `current` | `instalment_missed` | `in_arrears` | Unpaid at the end of the due day | – |
| `in_arrears` | `arrears_paid` | `current` | – | L3 |
| `in_arrears` | `default_declared` | `defaulted` | Definition of default in the credit policy | L4 |
| `defaulted` | `recovered` | `current` | Only by a written rule | L3 |
| `current` | `last_instalment_paid` | `repaid` | Capital, interest and fees are zero | L3 |
| `defaulted` | `written_off` | `written_off` | Decision | L5 |

### 3.14 Invoice paid by reference · `invoice`

Starts as `issued`. Final: `paid`, `cancelled`. Used by B12.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `issued` | `part_received` | `part_paid` | 0 < received < amount | W2 or the biller's own books |
| `issued` | `full_received` | `paid` | received = amount | As above |
| `part_paid` | `full_received` | `paid` | – | As above |
| `issued` | `too_much_received` | `overpaid` | received > amount | As above |
| `part_paid` | `too_much_received` | `overpaid` | – | As above |
| `overpaid` | `difference_solved` | `paid` | Refund or credit note | W5 |
| `issued` | `cancelled` | `cancelled` | Only while nothing is received | – |

A payment that arrives after `cancelled` is an incoming transfer in state `unassigned`.

### 3.15 Settlement batch or statement · `batch`

Starts as `received`. Final: `reconciled`. Used by B6, B7.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `received` | `file_refused` | `refused` | Wrong total, sequence or duplicate: ask for a new file | – |
| `refused` | `new_file` | `received` | – | – |
| `received` | `lines_matched` | `matched` | Each line has a payment, refund, dispute or fee | M2 |
| `received` | `lines_open` | `part_matched` | Open lines become breaks | M2 or E4 |
| `part_matched` | `breaks_solved` | `matched` | – | – |
| `matched` | `bank_credit_found` | `reconciled` | Same amount and currency on the bank statement | – |

### 3.16 Reconciliation break · `break`

One item without its partner (G15.6).

Starts as `open`. Final: `matched`, `solved`, `written_off`. Used by B7, B12.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `open` | `partner_found` | `matched` | The normal case: it was only late | – |
| `open` | `assigned` | `in_work` | Owner and deadline | – |
| `in_work` | `partner_found` | `matched` | – | – |
| `in_work` | `corrected` | `solved` | Link to the correcting transaction | E1, E2, E7 |
| `in_work` | `given_up` | `written_off` | Within the limit of the person who decides | E5, F8 |

### 3.17 Call to a provider · `provider_call`

One operation at one provider. With several providers, a new operation at the next one starts only after `failed` or `abandoned`.

Starts as `ready`. Final: `succeeded`, `failed`, `abandoned`. Used by B5, B10.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `ready` | `sent` | `sent` | Key fixed before sending | – |
| `sent` | `success` | `succeeded` | – | – |
| `sent` | `definite_refusal` | `failed` | – | – |
| `sent` | `timeout` | `unknown` | – | – |
| `unknown` | `sent` | `sent` | Same provider, same key | – |
| `unknown` | `query_success` | `succeeded` | – | – |
| `unknown` | `query_not_found` | `abandoned` | Only if the provider guarantees that it can't appear later | – |
| `unknown` | `cancel_acknowledged` | `abandoned` | – | – |

⚠️ Failover from `unknown` straight to another provider is the classic way to charge twice (G12.8).

### 3.18 Webhook delivery · `webhook`

One event for one endpoint; the lab's P6.

Starts as `pending`. Final: `delivered`. Used by B5.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `pending` | `answer_2xx` | `delivered` | – | – |
| `pending` | `attempt_failed` | `pending` | attempt + 1, next time by backoff | – |
| `pending` | `attempts_used_up` | `dead` | Alert | – |
| `dead` | `replayed` | `pending` | By a person or by the merchant | – |

### 3.19 Idempotency key · `idempotency_key`

Starts as `in_progress`. Final: `expired`. Used by B5, B10.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `in_progress` | `result_stored` | `completed` | In the same transaction as the business effect | – |
| `in_progress` | `lease_over` | `in_progress` | A crashed request: another worker continues it | – |
| `completed` | `same_request` | `completed` | Return the stored answer | – |
| `completed` | `retention_over` | `expired` | Longer than any client may retry | – |

The same key with a different request is refused (422 in the lab) and changes nothing.

### 3.20 Alert and case · `case`

Starts as `open`. Final: `dismissed`, `closed`. Used by B13.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `open` | `assigned` | `in_review` | – | – |
| `in_review` | `information_requested` | `waiting` | To the customer or merchant, in neutral words | – |
| `waiting` | `information_received` | `in_review` | – | – |
| `waiting` | `deadline_passed` | `in_review` | Silence is also a finding | – |
| `in_review` | `explained` | `dismissed` | Reason stored; feeds the rule's quality | – |
| `in_review` | `suspicion` | `escalated` | Second person | – |
| `escalated` | `not_confirmed` | `dismissed` | – | – |
| `escalated` | `reported` | `reported` | To the authority of the country | – |
| `reported` | `measures_done` | `closed` | Limits, blocks, end of the relation | – |

The customer isn't told about a report. Rules on this differ by country (G18.4).

The case itself has no posting. If money is stopped while it is open, book W20; after a confirmed sanctions hit, W21.

### 3.21 Incoming order on an instant rail · `instant_in`

The same order as in 3.8, seen by the payee's participant.

Starts as `received`. Final: `refused`, `expired`, `credited`. Used by B8, B11.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `received` | `confirmed` | `confirmed` | Account exists, is open and can take the amount. Our yes is an offer, no credit yet | – |
| `received` | `refused` | `refused` | With reason | – |
| `confirmed` | `settled` | `settled` | The money is ours | A5; credit `incoming:to-credit` |
| `confirmed` | `cancelled_by_system` | `expired` | A definite no: time over, or the payer's side failed | – |
| `confirmed` | `time_limit` | `unknown` | Ask for the status | – |
| `unknown` | `settled` | `settled` | From status query or reconciliation | As above |
| `unknown` | `cancelled_by_system` | `expired` | Only a definite answer | – |
| `settled` | `customer_credited` | `credited` | Usually in the same second | `incoming:to-credit` to `deposit:<customer>` |

A credit before `settled` is a loan to the other bank. An amount that can't be credited after all leaves as a new order, a return.

### 3.22 Direct debit, creditor's side · `collection`

One collection under a mandate (G6.5).

Starts as `created`. Final: `cancelled`, `rejected`, `returned`, `refunded`, `reversed`, `completed`. Used by G6.5, G12.5.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `created` | `cancelled` | `cancelled` | Before it is sent | – |
| `created` | `sent` | `sent` | Mandate valid, customer informed in time | – |
| `sent` | `rejected` | `rejected` | Before settlement, with reason code | – |
| `sent` | `settled` | `settled` | On the due date | A9, or `rail_sale` (M1) and W8 |
| `sent` | `timeout` | `unknown` | No news after the due date: ask, don't collect again | – |
| `unknown` | `settled` | `settled` | – | As above |
| `unknown` | `rejected` | `rejected` | – | – |
| `settled` | `returned` | `returned` | By the debtor's bank, for example no money | A10, M15 |
| `settled` | `refunded` | `refunded` | At the debtor's request, without a reason within the period | A10, M15 |
| `settled` | `reversed` | `reversed` | By the creditor, who collected by mistake | A10 |
| `settled` | `period_over` | `completed` | Job; the period is a rule of the scheme | – |

The order in the shop stays `captured`. The return is a fact about the collection, as a dispute is for a card payment. A new attempt is a new record with `attempt` + 1. A claim that no mandate existed can come after `completed`; it gets a case of its own.

### 3.23 Business day · `bank_day`

The end of day in a core system (B9, G16.2). There is always exactly one `open` day.

Starts as `open`. Final: `closed`. Used by B9.

| From | Trigger | To | Condition or action | Posting |
|---|---|---|---|---|
| `open` | `cut_off` | `closing` | The next day opens in the same database transaction | – |
| `closing` | `controls_passed` | `controlled` | Interest, fees and provisions are booked, details equal the ledger | L2, L4, L7 |
| `closing` | `control_failed` | `stopped` | No figure leaves the bank. Payments of the next day go on | – |
| `stopped` | `corrected` | `closing` | Repeat the controls | E1, E2 |
| `controlled` | `export_confirmed` | `exported` | The general ledger has the batch | – |
| `controlled` | `timeout` | `export_unknown` | Ask for the batch by its number | – |
| `export_unknown` | `resent` | `export_unknown` | The same file with the same number | – |
| `export_unknown` | `export_confirmed` | `exported` | – | – |
| `exported` | `day_closed` | `closed` | Only after the day before it | – |

## 4. Events

### 4.1 Names

| Rule | Example |
|---|---|
| `<machine>.<new state>`, written in the past or as a state | `payment.captured`, `payout.executed` |
| Amount changes without a new state get their own name | `payment.partly_captured`, `payment.partly_refunded` |
| An event is a fact and never an order | `payout.created`, not `payout.send` |
| Orders to another component are commands: verb first | `send_payout`, `reverse_attempt` |
| Names are never reused with another meaning. A new meaning is a new version | `"version": 2` |

The lab's names `payment.authorized`, `payment.declined`, `payment.captured`, `payment.voided`, `payment.refunded` and `payment.reversed` follow the rule.

### 4.2 Envelope

| Field | Type | Meaning |
|---|---|---|
| `id` | UUID | Identifies the event; key of the consumer's inbox |
| `type` | text | Name from 4.1 |
| `version` | integer | Version of `data` for this type |
| `source` | text | Producing service |
| `subject` | text | Id of the payment, payout … the event is about; also the partition key |
| `sequence` | integer | 1, 2, 3 … per subject, counting published events only. A gap means that one is missing |
| `occurred_at` | UTC time | When it happened in the world |
| `recorded_at` | UTC time | When we wrote it |
| `causation_id` | UUID | Event or command that caused this one |
| `correlation_id` | UUID | The same for everything that one customer action started |
| `data` | object | Content per type. Amounts as `amount_minor` + `currency` |

The CloudEvents specification 1.0 requires `id`, `source`, `specversion` and `type`, and it knows `subject` and `time` as optional fields. This envelope maps to it: `occurred_at` becomes `time`, and the other fields become extension attributes with short lower-case names, or part of the data.

```json
{
  "id": "0b1f7a52-6a2e-4d57-9a53-2f6f0f3f7c11",
  "type": "payout.executed",
  "version": 1,
  "source": "payouts",
  "subject": "po_1042",
  "sequence": 3,
  "occurred_at": "2026-12-22T09:14:07Z",
  "recorded_at": "2026-12-22T09:14:08Z",
  "causation_id": "5d0c1d3e-5b61-4a0e-8d0a-8f5a1a4b9f02",
  "correlation_id": "c9a5b7a0-13cc-4f0e-a0d4-3a7f5b0f6d21",
  "data": {
    "merchant_id": "cafe-luna",
    "amount_minor": 9850,
    "currency": "CHF",
    "bank_reference": "BA-77120",
    "ledger_transaction": "payout:po_1042:confirmed"
  }
}
```

Never in an event: card numbers, security codes, identity numbers, full account numbers, free text of a compliance case.

### 4.3 The catalogue of published events

These events leave the component that owns the machine. All other steps stay in its own history table.

| Event | Data beside ids | Main consumers |
|---|---|---|
| `payment.requires_action` | redirect address, expiry | Checkout |
| `payment.authorized` | amount, expiry | Merchant webhook, risk |
| `payment.declined` | reason class, retry allowed | Merchant webhook, routing (B10) |
| `payment.unknown` | attempt id | Operations, reversal worker |
| `payment.partly_captured`, `payment.captured` | amount, total captured | Ledger check, merchant webhook, settlement expectation |
| `payment.voided`, `payment.reversed` | reason | Merchant webhook |
| `refund.pending`, `refund.succeeded`, `refund.failed` | amount, reason | Merchant webhook, balance view |
| `payment.partly_refunded`, `payment.refunded` | total refunded | Merchant webhook |
| `hold.active`, `hold.captured`, `hold.released`, `hold.expired` | amount, purpose | Balance view, customer notification |
| `payout.created`, `payout.sent`, `payout.executed`, `payout.rejected`, `payout.returned` | amount, reason | Merchant webhook, treasury |
| `payout.unknown` | age | Operations |
| `transfer_in.credited`, `transfer_in.unassigned` | amount, statement line | Customer notification, invoice matching; work list |
| `transfer_out.settled`, `transfer_out.rejected`, `transfer_out.returned` | amount, reason | Customer notification, treasury |
| `instant_order.completed`, `instant_order.rejected`, `instant_order.unknown` | amount, times per step, reason | Customer notification; operations |
| `alias.active`, `alias.blocked`, `alias.cancelled` | type, provider | Directory copies, cache deletion |
| `dispute.open`, `dispute.won`, `dispute.lost` | amount, reason, deadline | Merchant webhook, refund lock, risk |
| `merchant.active`, `merchant.suspended`, `merchant.closed` | risk class, limits | Payments, payouts, risk |
| `account.open`, `account.blocked`, `account.closed` | direction of the block | Payments |
| `loan.current`, `loan.in_arrears`, `loan.defaulted`, `loan.repaid` | amount due, days | Collections, accounting |
| `invoice.paid`, `invoice.part_paid`, `invoice.overpaid` | received, open | Biller's system |
| `batch.reconciled`, `batch.part_matched` | totals, number of breaks | Treasury, finance |
| `break.open`, `break.written_off` | amount, age, side | Operations, finance |
| `webhook.dead` | endpoint, last error | Operations, merchant support |
| `case.escalated`, `case.reported` | **only the case id** | Compliance, nobody else |
| `instant_in.credited` | amount, order id | Customer notification |
| `collection.settled`, `collection.rejected`, `collection.returned`, `collection.refunded` | amount, reason code, mandate | Merchant webhook, subscriptions, exposure |
| `bank_day.stopped`, `bank_day.closed` | day, failed control | Operations, finance. B9 writes `day.stopped`, `day.closed` |
| `ledger_transaction.posted` | key, kind, effective time, entries | Read models, monitoring (B1) |

### 4.4 Order and duplicates

| Situation | What the consumer does |
|---|---|
| `id` already in the inbox | Nothing; confirm |
| `sequence` is the expected next number | Apply |
| `sequence` is higher | Park, wait for the missing one, or read the current state from the owner |
| `sequence` is lower, `id` is new | Error of the producer: alert |
| Unknown `type` | Confirm and ignore, count it |
| Unknown `version` | Stop this subject, alert |

## 5. Translation to outside vocabularies

### 5.1 ISO 20022 transaction status

The codes appear in the status reports pacs.002 and pain.002. R3 has the messages and the full list.

| Code | Name | Our state (`transfer_out`) |
|---|---|---|
| RCVD, PATC, ACFC | Received; more signatures needed; funds checked | `submitted` |
| ACTC | Accepted, technical validation | `submitted` |
| ACCP | Accepted, customer profile | `submitted` |
| ACSP | Accepted, settlement in process | `submitted` |
| ACWC | Accepted with change | `submitted`; store the change |
| PDNG | Pending, further checks follow | `submitted` |
| ACSC | Settlement on the debtor's account completed | `cleared` or `settled`, as the rail defines it |
| ACCC | Settlement on the creditor's account completed | `settled` |
| ACWP | Accepted, not posted to the creditor's account yet | `settled`, if the rail settles before this answer; the customer's credit is still open |
| BLCK, CANC | Blocked at the other side; cancelled | No state of ours: open a case; `rejected` |
| RJCT | Rejected, with a reason code (R7) | `rejected` |
| no answer | – | `unknown` |

⚠️ Which code is the last one, and what it promises, differs between banks and rails. Read the operator's guideline for each connection, and write the mapping as data.

### 5.2 A public payment API: Stripe

| Stripe PaymentIntent | `payment` here |
|---|---|
| `requires_payment_method`, `requires_confirmation` | Before `authorizing`, no record of ours yet. The first is also the state after a declined attempt |
| `requires_action` | `requires_action` |
| `processing` | `authorizing` |
| `requires_capture` | `authorized` |
| `succeeded` | `captured` |
| `canceled` | `voided` |

| Stripe Payout | `payout` here |
|---|---|
| `pending` | `created` |
| `in_transit` | `sent` |
| `paid` | `executed`. Stripe documents that some payouts still move from `paid` to `failed` |
| `failed` | `rejected` or `returned` |
| `canceled` | `rejected`, trigger `cancelled` |

A lesson from the comparison: neither list has a state *unknown* for the caller. The caller's own silence must be stored on the caller's side.

### 5.3 Other names in lessons

Some lessons use shorter or older lists. This is the translation.

| Lesson | Name there | Here |
|---|---|---|
| G15.1, G15.2 (payout) | `sending` | `sent`, before the bank has acknowledged anything |
| G15.2 (payout) | `cancelled` | `rejected`, trigger `cancelled` |
| G14.12 (payout) | `paid` | `executed` |
| G14.11 (transfer) | `sent` | `submitted` in `transfer_out` |
| G12.2 (what the merchant sees) | `open` · `processing` · `canceled` | No live attempt; last one `declined` or `reversed` · `authorizing` or `unknown` · `voided` |
| G12.8, B10 (attempt) | `sending` · `approved` · `declined` | `provider_call` in `sent` · `succeeded` · `failed` |
| G12.8, B10 (attempt) | `not_processed` · `voided` | `abandoned`, trigger `query_not_found` · `cancel_acknowledged` |
| G15.3 (provider call) | `sending` | `sent` |
| G6.5 (collection) | `CREATED`, `SENT` … | The same names in `collection` |
| G6.10 (request with a QR code) | `WAITING`, `PAID` | `issued`, `paid` in `invoice`. `EXPIRED` and `CANCELLED` are both `cancelled` |
| S3.7 (invoice) | `paid` plus a credit balance | `overpaid` |
| G3.3 (loan) | `active` | `current` or `in_arrears` |
| G18.4 (case) | `new` · `in_analysis` · `information_requested` | `open` · `in_review` · `waiting` |
| G18.4 (case) | `closed_explained` · `to_report` · `follow_up` · `closed_reported` | `dismissed` · a task inside `escalated` · `reported` · `closed` |
| G18.3 (hit on a list) | `info_requested` · `false_positive` · `confirmed` | `waiting` · `dismissed` · `escalated` |
| G5.4, B3 (cycle of a net system) | `open`, `closed`, `calculated`, `settled`, `failed` | No machine here. B3 has its table and those of the rails |

A payment that ends as `declined` after `unknown` needs a new payment for the same order. So the rule "one live payment per order" belongs beside the rule "one live attempt per payment" (B10).

## 6. The machines as code

```python
"""State machines of the projects as data, with the checks that every machine must pass."""
from typing import NamedTuple


class Machine(NamedTuple):
    start: str                                 # state of a new record
    final: frozenset[str]                      # nothing leaves these states
    steps: dict[tuple[str, str], str]          # (state, trigger) -> next state


class IllegalStep(Exception):
    """The trigger isn't allowed in this state. Nothing was changed."""


def machine(start: str, final: str, steps: str) -> Machine:
    table: dict[tuple[str, str], str] = {}
    for line in filter(str.strip, steps.splitlines()):
        source, trigger, target = line.split()
        if (source, trigger) in table:
            raise ValueError(f"two rules for {trigger} in {source}")
        table[source, trigger] = target
    return Machine(start, frozenset(final.split()), table)


MACHINES = {
    "payment": machine("authorizing", "declined reversed voided refunded", """
        authorizing      action_required        requires_action
        requires_action  authenticated          authorizing
        requires_action  authentication_failed  declined
        authorizing      approved               authorized
        authorizing      declined               declined
        authorizing      timeout                unknown
        unknown          approved_late          unknown
        unknown          reversal_acknowledged  reversed
        unknown          query_approved         authorized
        unknown          query_declined         declined
        authorized       partly_captured        authorized
        authorized       captured               captured
        authorized       voided                 voided
        authorized       partly_refunded        authorized
        captured         partly_refunded        captured
        captured         refunded               refunded"""),
    "card_attempt": machine("sent", "declined reversed cleared", """
        sent              approved               approved
        sent              declined               declined
        sent              timeout                reversal_pending
        reversal_pending  approved               reversal_pending
        reversal_pending  declined               declined
        reversal_pending  reversal_acknowledged  reversed
        approved          cancelled              reversal_pending
        approved          presented              cleared"""),
    "refund": machine("pending", "succeeded failed", """
        pending  sent      sent
        sent     timeout   unknown
        unknown  sent      sent
        sent     accepted  succeeded
        unknown  accepted  succeeded
        sent     refused   failed
        unknown  refused   failed"""),
    "hold": machine("active", "captured released expired", """
        active  final_amount_booked  captured
        active  released             released
        active  expired              expired"""),
    "payout": machine("created", "rejected returned completed", """
        created   sent_to_bank        sent
        created   cancelled           rejected
        sent      timeout             unknown
        unknown   bank_has_no_order   created
        sent      bank_executed       executed
        unknown   bank_executed       executed
        sent      bank_rejected       rejected
        unknown   bank_rejected       rejected
        executed  returned            returned
        executed  return_period_over  completed"""),
    "transfer_out": machine("accepted", "rejected settled returned", """
        accepted   submitted      submitted
        accepted   cancelled      rejected
        submitted  timeout        unknown
        submitted  cleared        cleared
        unknown    cleared        cleared
        submitted  rejected       rejected
        unknown    rejected       rejected
        cleared    cycle_settled  settled
        cleared    returned       returned"""),
    "transfer_in": machine("received", "credited returned", """
        received    account_found      credited
        received    account_not_found  unassigned
        unassigned  assigned           credited
        unassigned  sent_back          returned
        received    refused            returned"""),
    "instant_order": machine("created", "rejected completed", """
        created     payer_funds_reserved       reserved
        created     refused                    rejected
        reserved    sent_to_system             submitted
        submitted   settlement_funds_reserved  guaranteed
        submitted   refused                    rejected
        guaranteed  payee_validated            accepted
        guaranteed  refused                    rejected
        submitted   time_limit                 unknown
        guaranteed  time_limit                 unknown
        accepted    settled                    settled
        accepted    time_limit                 unknown
        unknown     settled                    settled
        unknown     refused                    rejected
        settled     customers_booked           completed"""),
    "alias": machine("active", "cancelled", """
        active   blocked         blocked
        blocked  reactivated     active
        active   move_started    moving
        moving   move_confirmed  cancelled
        moving   move_failed     active
        active   cancelled       cancelled
        blocked  cancelled       cancelled"""),
    "dispute": machine("open", "closed", """
        open       evidence_sent      in_review
        open       accepted           lost
        open       deadline_passed    lost
        in_review  evidence_accepted  won
        in_review  evidence_rejected  lost
        won        second_chargeback  lost
        won        period_over        closed
        lost       loss_booked        closed"""),
    "merchant": machine("applied", "refused closed", """
        applied    checks_started      in_review
        in_review  documents_missing   waiting
        waiting    documents_received  in_review
        waiting    expired             refused
        in_review  approved            active
        in_review  refused             refused
        active     suspended           suspended
        suspended  reinstated          active
        active     terminated          closing
        suspended  terminated          closing
        closing    settled_up          closed"""),
    "account": machine("pending", "closed refused", """
        pending  identity_verified  open
        pending  refused            refused
        open     blocked            blocked
        blocked  unblocked          open
        open     closed             closed
        blocked  closed             closed"""),
    "loan": machine("approved", "repaid written_off cancelled", """
        approved    paid_out              current
        approved    cancelled             cancelled
        current     instalment_missed     in_arrears
        in_arrears  arrears_paid          current
        in_arrears  default_declared      defaulted
        defaulted   recovered             current
        current     last_instalment_paid  repaid
        defaulted   written_off           written_off"""),
    "invoice": machine("issued", "paid cancelled", """
        issued     part_received      part_paid
        issued     full_received      paid
        part_paid  full_received      paid
        issued     too_much_received  overpaid
        part_paid  too_much_received  overpaid
        overpaid   difference_solved  paid
        issued     cancelled          cancelled"""),
    "batch": machine("received", "reconciled", """
        received      file_refused       refused
        refused       new_file           received
        received      lines_matched      matched
        received      lines_open         part_matched
        part_matched  breaks_solved      matched
        matched       bank_credit_found  reconciled"""),
    "break": machine("open", "matched solved written_off", """
        open     partner_found  matched
        open     assigned       in_work
        in_work  partner_found  matched
        in_work  corrected      solved
        in_work  given_up       written_off"""),
    "provider_call": machine("ready", "succeeded failed abandoned", """
        ready    sent                 sent
        sent     success              succeeded
        sent     definite_refusal     failed
        sent     timeout              unknown
        unknown  sent                 sent
        unknown  query_success        succeeded
        unknown  query_not_found      abandoned
        unknown  cancel_acknowledged  abandoned"""),
    "webhook": machine("pending", "delivered", """
        pending  answer_2xx        delivered
        pending  attempt_failed    pending
        pending  attempts_used_up  dead
        dead     replayed          pending"""),
    "idempotency_key": machine("in_progress", "expired", """
        in_progress  result_stored   completed
        in_progress  lease_over      in_progress
        completed    same_request    completed
        completed    retention_over  expired"""),
    "case": machine("open", "dismissed closed", """
        open       assigned               in_review
        in_review  information_requested  waiting
        waiting    information_received   in_review
        waiting    deadline_passed        in_review
        in_review  explained              dismissed
        in_review  suspicion              escalated
        escalated  not_confirmed          dismissed
        escalated  reported               reported
        reported   measures_done          closed"""),
    "instant_in": machine("received", "refused expired credited", """
        received   confirmed            confirmed
        received   refused              refused
        confirmed  settled              settled
        confirmed  cancelled_by_system  expired
        confirmed  time_limit           unknown
        unknown    settled              settled
        unknown    cancelled_by_system  expired
        settled    customer_credited    credited"""),
    "collection": machine("created", "cancelled rejected returned refunded reversed completed", """
        created  cancelled    cancelled
        created  sent         sent
        sent     rejected     rejected
        sent     settled      settled
        sent     timeout      unknown
        unknown  settled      settled
        unknown  rejected     rejected
        settled  returned     returned
        settled  refunded     refunded
        settled  reversed     reversed
        settled  period_over  completed"""),
    "bank_day": machine("open", "closed", """
        open            cut_off           closing
        closing         controls_passed   controlled
        closing         control_failed    stopped
        stopped         corrected         closing
        controlled      export_confirmed  exported
        controlled      timeout           export_unknown
        export_unknown  resent            export_unknown
        export_unknown  export_confirmed  exported
        exported        day_closed        closed"""),
}


def advance(name: str, state: str, trigger: str) -> str:
    try:
        return MACHINES[name].steps[state, trigger]
    except KeyError:
        raise IllegalStep(f"{name}: {trigger!r} isn't allowed in {state!r}") from None


def problems(name: str) -> list[str]:
    m, found = MACHINES[name], []
    states = {m.start, *m.final, *(s for s, _ in m.steps), *m.steps.values()}
    reached, todo = set(), [m.start]
    while todo:
        state = todo.pop()
        if state not in reached:
            reached.add(state)
            todo += [target for (source, _), target in m.steps.items() if source == state]
    found += [f"{state} can't be reached" for state in states - reached]
    found += [f"{source} is final and has an exit" for source, _ in m.steps if source in m.final]
    leaves = {source for (source, _), target in m.steps.items() if source != target}
    found += [f"{state} has no exit and isn't final" for state in states - leaves - m.final]
    can_end = set(m.final)
    while grown := {s for (s, _), t in m.steps.items() if t in can_end} - can_end:
        can_end |= grown
    found += [f"{state} can never reach an end" for state in states - can_end]
    return found


if __name__ == "__main__":
    for name, m in MACHINES.items():
        states = {m.start, *m.steps.values()}
        print(f"{name:16}{len(states):3} states {len(m.steps):3} steps   {problems(name) or 'ok'}")
    state = MACHINES["payout"].start
    for trigger in ("sent_to_bank", "timeout", "bank_rejected", "bank_executed"):
        try:
            state = advance("payout", state, trigger)
            print(f"{trigger:14}-> {state}")
        except IllegalStep as error:
            print("refused:", error)
```

Output:

```text
payment           9 states  16 steps   ok
card_attempt      6 states   8 steps   ok
refund            5 states   7 steps   ok
hold              4 states   3 steps   ok
payout            7 states  10 steps   ok
transfer_out      7 states   9 steps   ok
transfer_in       4 states   5 steps   ok
instant_order     9 states  14 steps   ok
alias             4 states   7 steps   ok
dispute           5 states   8 steps   ok
merchant          8 states  11 steps   ok
account           5 states   6 steps   ok
loan              7 states   8 steps   ok
invoice           5 states   7 steps   ok
batch             5 states   6 steps   ok
break             5 states   5 steps   ok
provider_call     6 states   8 steps   ok
webhook           3 states   4 steps   ok
idempotency_key   3 states   4 steps   ok
case              7 states   9 steps   ok
instant_in        7 states   8 steps   ok
collection       10 states  11 steps   ok
bank_day          7 states   9 steps   ok
sent_to_bank  -> sent
timeout       -> unknown
bank_rejected -> rejected
refused: payout: 'bank_executed' isn't allowed in 'rejected'
```

`problems` checks four things: every state can be reached, final states have no exit, every other state has one, and from every state the machine can come to an end. Run it as a unit test whenever somebody edits a table. Conditions such as "captured + amount ≤ authorized" aren't in this table. They belong to the function that calls `advance`, and into `CHECK` constraints.

## Sources

- The machines and names are designs for this curriculum. `payment` follows `lab/01_PROOFS.md`, `hold` follows G14.3, `card_attempt` G9.7 and `dispute` G9.8.
- [Banco de la República, circular DSP-465 of 20 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf): sections 3.4.3, 3.4.4, 4.1.2 and 5.2 to 5.4 and annex 2, for `alias` and `instant_order`; [annex 5 in the version of 5 March 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-8-2026.pdf), for times, time-out and status query; [circular DSP-470 of 24 November 2026](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/ceos_dsp-470_Asunto_19_nov_24_2026.pdf), for lookups in the central directory. Read directly. The November version of annex 5 wasn't available. Error codes of the settlement mechanism stand in a specification that isn't public (B11).
- [Stripe, payment lifecycle](https://docs.stripe.com/payments/paymentintents/lifecycle) and [payout object](https://docs.stripe.com/api/payouts/object): status names. Read as a search summary.
- [Payments Canada, pacs.002 for the Real-Time Rail](https://www.payments.ca/sites/default/files/RTR_FItoFI_PaymentStatusReport_pacs.002.pdf) and [Rabobank, transaction status](https://developer.rabobank.nl/transaction-status-payment-initiation): meaning of the ISO 20022 codes. Read as a search summary. The mapping to our states is ours.
- [CloudEvents specification](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md): required and optional fields. Read as a search summary.

Checked on 23 December 2026.
