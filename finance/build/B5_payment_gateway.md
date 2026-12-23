# B5 — Payment gateway

> You build the API of a payment company on top of your card network from B4, and you prove that one order leads to at most one charge, with doubled requests, lost answers, repeated webhooks and killed processes.

**Level:** project, stage 4 · **Needs:** B4, G12.3, G15.3 · **Look up:** R1, R7, R11, R13

---

## The task in one page

Beat buys for CHF 100.00 in the online shop of Café Luna. The shop's server talks to Acme Pay's gateway. The gateway asks the acquirer and tells the shop the result. Every arrow can break, and every program can die in the middle of a line.

**The invariant that decides "done":** for each payment intent, the issuer holds money exactly once if the intent is `authorized` or `captured`, and not at all otherwise. The merchant's books contain each captured payment exactly once.

Predict first, with a number: *of 1,000 orders, how many are charged twice if a timeout is treated as a decline and the customer tries again? 6% of the requests to the acquirer are lost, 6% come late, 8% of the answers are lost.*

**What you bring.** This is the next version of the payment service in `lab/00_THE_LAB.md`, not a second one:

| Piece | From | What changes |
|---|---|---|
| Ledger | B1 | Nothing |
| Idempotency, two kinds | Proof P2 | Answers as in G12.2 section 5 |
| Outbox, sender, dead deliveries, replay | Proofs P4, P6 | Headers, envelope and schedule of G12.3 |
| Unknown outcome, sweeper, reversal worker | Proof P5 | **First ask for the status, reverse only at a deadline** |
| Acquirer | B4 | Gets an HTTP face, section 5.3 |
| `payments` | The lab | Split into intents and attempts (G12.2) |
| New | – | Vault, payer authentication, API keys, list of events |

The proofs P1 to P7 must be green after the move, before you add anything.

**Order of work.** 1. Intents and attempts with an acquirer that always answers. 2. HTTP face of B4, magic cards. 3. **The wrong way:** timeout = declined; run T8 and keep the number. 4. `unknown`, resolver, sweeper. 5. Captures, refunds, ledger. 6. Webhooks. 7. Vault and authentication page. 8. Kill tests.

## 1. The real system

A **payment gateway** turns a shop's API call into a message for an acquirer and brings back the answer. G8.5 separates it from the roles that hold money. Stripe's *PaymentIntents* and Adyen's payments API are public examples of such interfaces; R11 has their documentation.

```text
 WHO DOES WHAT
                         ┌───────────────────── Acme Pay ──────────────────────┐
 Beat's browser ───────▶ │ vault zone:  card form · vault · acquirer adapter ──┼──▶ B4: acquirer,
     │   card number     │                 ▲ tokens and results only           │    scheme, issuer
     │                   │                 ▼                                   │
     └─ client_secret ─▶ │ core zone:   API · resolver · ledger · outbox       │
 Café's server ────────▶ │                 │                                   │
     ▲    secret key     │                 ▼                                   │
     └── signed events ──┼──────────── webhook sender                          │
                         └─────────────────────────────────────────────────────┘
```

The line between the two zones is the most valuable decision in the design. Only the vault zone ever sees a card number.

## 2. Simplifications

| Here | In reality |
|---|---|
| Acme Pay is between the acquirer and the café: its ledger contains merchant money, as in G12.2 | A *pure* gateway has only its fees in the books (G8.5). Then `receivable:acquirer` and `merchant:<id>` disappear from section 4.3 |
| Payer authentication is one page with "yes" and "no" | EMV 3-D Secure with several servers (G10.5) |
| Cards only, CHF only, one acquirer | Other methods (G12.5), routing (B10) |
| One presentment per payment, after its final capture | One per shipment (G9.4) |
| The issuer checks no security code; the vault throws it away | It is checked and never stored |
| Settlement and payout are missing | B6 |

## 3. The two flows

**Information**, with the lost answer that this project is about:

```text
 Beat            Café's server        Acme core            Vault zone         Acquirer (B4)
  │                  │──create──────────▶│                     │                  │
  │◀─client_secret───│◀──────────────────│                     │                  │
  │──card number───────────────────────────────────────────────▶│                  │
  │◀─pm_71c─────────────────────────────────────────────────────│                  │
  │──confirm pm_71c─────────────────────▶│ stores attempt      │                  │
  │                  │                   │──authorise att_9───▶│──card, att_9────▶│ hold 100.00
  │                  │                   │ 25 s: unknown       │      ✗ ◀─────────│
  │◀─"processing"────────────────────────│                     │                  │
  │                  │                   │──status att_9?─────▶│─────────────────▶│
  │                  │                   │◀───────────────────approved────────────│
  │                  │◀─payment.authorized (signed)            │                  │
  │                  │──capture 80.00───▶│                     │                  │
```

**Money**

```text
 authorised   nothing moves               Beat's available amount −100.00
 captured     acquirer owes Acme +80.00   Acme owes the café +78.80, income 1.20
 refunded     acquirer owes Acme −30.00   Acme owes the café −30.00
 end of day   the claim goes to the acquirer; settlement and payout belong to B6
```

## 4. Data model and postings

### 4.1 Tables

Take `payment_intents` and `attempts` with their constraints from G12.2 section 2, `events` and `deliveries` from G12.3 section 9, the ledger from B1. The two lessons refer to `merchants` and `endpoints` without showing them; here they are, with the other additions:

```sql
CREATE TABLE merchants (id bigint PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL);  -- 'cafe-luna'
CREATE TABLE api_keys (
  key_hash    text   PRIMARY KEY,                         -- never the key itself
  merchant_id bigint NOT NULL REFERENCES merchants (id),
  kind        text   NOT NULL CHECK (kind IN ('secret', 'public')),
  revoked_at  timestamptz
);
CREATE TABLE endpoints (
  id          bigint PRIMARY KEY,
  merchant_id bigint NOT NULL REFERENCES merchants (id),
  url         text   NOT NULL,
  secret      text   NOT NULL,                            -- encrypted; needed to sign
  old_secret  text,                                       -- valid during a change
  old_until   timestamptz
);
CREATE TABLE batches (
  name        text PRIMARY KEY,
  body        text NOT NULL,                              -- stored before it is sent
  accepted_at timestamptz
);
ALTER TABLE payment_intents
  ADD COLUMN client_secret_hash text  NOT NULL,
  ADD COLUMN last_error         jsonb,
  ADD COLUMN batch_name         text  REFERENCES batches (name);     -- claimed in this file

ALTER TABLE attempts
  ADD COLUMN reference           text NOT NULL UNIQUE,    -- 'att_…', our name at the acquirer
  ADD COLUMN started_at          timestamptz NOT NULL,
  ADD COLUMN next_check_at       timestamptz,             -- for the resolver
  ADD COLUMN reversal_started_at timestamptz,             -- from here on, never back to authorized
  ADD COLUMN reversed_at         timestamptz,             -- the acquirer has confirmed
  ADD COLUMN network_code        char(2),                 -- raw, beside our decline_reason
  ADD COLUMN approval_code       char(6);

CREATE TABLE captures (
  id           text PRIMARY KEY,                          -- cap_…
  intent_id    text    NOT NULL REFERENCES payment_intents (id),
  amount_minor bigint  NOT NULL CHECK (amount_minor > 0),
  fee_minor    bigint  NOT NULL CHECK (fee_minor >= 0),
  final        boolean NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_final_capture ON captures (intent_id) WHERE final;

CREATE TABLE refunds (
  id           text PRIMARY KEY,                          -- re_…
  intent_id    text   NOT NULL REFERENCES payment_intents (id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  status       text   NOT NULL CHECK (status IN
                 ('pending', 'sent', 'unknown', 'succeeded', 'failed')),
  batch_name   text   REFERENCES batches (name)
);

CREATE TABLE idempotency_keys (
  merchant_id  bigint NOT NULL,
  key          text   NOT NULL CHECK (length(key) BETWEEN 1 AND 255),
  fingerprint  text   NOT NULL,                           -- method, path and raw body
  attempt_id   bigint REFERENCES attempts (id),           -- lets another process finish it
  http_status  int,
  answer       text,                                      -- NULL: still running
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, key),
  CHECK ((http_status IS NULL) = (answer IS NULL))
);
```

The vault has its own database: `payment_methods` (`id`, encrypted card number, expiry, brand, last four digits) and `sent_authorisations` (`reference`, `payment_method`, answer).

### 4.2 Four rules for writing

1. State, ledger entries, event and stored answer are **one** database transaction.
2. No transaction is open during a call to another system.
3. Each change of state is a guarded update: `… WHERE id = … AND status = …`. Zero rows means that somebody else was faster: read again, don't write.
4. `status` of the intent and of its attempt change together, by the mapping of G12.2 section 3. The one exception: after a cancellation the intent is `canceled`, whatever the attempt says.

### 4.3 Postings

| Event | Kind and key | R1 |
|---|---|---|
| Confirmed, declined, unknown, reversed, cancelled | None | Section 15 |
| Captured, each capture | `card_sale` · `sale:<capture id>`. R1 has one capture per payment and uses the payment id | M1 |
| Refund created, the fee is kept | `refund` · `refund:<refund id>` | M7 |
| Refund refused by the acquirer | `refund_failed` · `refund:<refund id>:failed` | M13 |

Order 501, books of Acme Pay. Capture of 80.00, merchant fee 1.50%:

| Account | Debit | Credit |
|---|---|---|
| `receivable:acquirer` | 80.00 | |
| `merchant:cafe-luna` | | 78.80 |
| `income:merchant-fees` | | 1.20 |

Refund of 30.00:

| Account | Debit | Credit |
|---|---|---|
| `merchant:cafe-luna` | 30.00 | |
| `receivable:acquirer` | | 30.00 |

Afterwards the acquirer owes 50.00, the café has 48.80, the fee is 1.20.

**The fee with several captures.** Calculate it on the *total* captured so far and subtract what is already booked. Four captures of 1.00 cost 0.02, 0.01, 0.02 and 0.01, together 0.06, exactly 1.50% of 4.00. If you round each capture alone, half up, you charge 4 × 0.02 = 0.08.

## 5. Interfaces

### 5.1 The API for merchants

Bodies, errors and headers are those of G12.2 sections 4 to 6, in Problem Details. Every `POST` needs an `Idempotency-Key`.

| Request | With | Success | Refusals beside 400, 401, 422 |
|---|---|---|---|
| `POST /v1/payment_intents` | Secret key | 201, `open` | – |
| `GET /v1/payment_intents/{id}` | Secret key, or `client_secret` | 200 | 404 |
| `POST …/{id}/confirm` | `client_secret` or secret key | 200: `requires_action`, `processing`, `authorized`, `captured`, or `open` with `last_error` | 409 `attempt_in_progress_or_successful` |
| `POST /a/{token}` | Payer's browser: yes or no | 303 back to the shop, whatever the result (G12.1) | 404, also after 15 minutes |
| `POST …/{id}/captures` | Secret key | 201 with the id of the capture | 409 `not_capturable` |
| `POST …/{id}/cancel` | Secret key | 200, `canceled` | 409 `attempt_in_progress`, `already_captured` |
| `POST …/{id}/refunds` | Secret key | 201, `pending` | 409 `exceeds_captured` |
| `GET /v1/events?after=&limit=` | Secret key | 200, ordered | – |
| `POST /v1/webhook_endpoints` | Secret key | 201, shows the signing secret once | 422 `url_not_allowed` |
| `POST /v1/events/{id}/replay` | Secret key | 202 | 404 |

**Answer times.** The shop waits 40 seconds, the gateway 25, the acquirer 20, the scheme 10. After 25 seconds the confirmation answers `processing`.

With `capture_method: automatic`, the approval creates the final capture in the same transaction.

### 5.2 The vault

`POST https://vault.acme.example/v1/payment_methods` with the *public* key accepts number, expiry and security code from the browser. It answers `{"id": "pm_71c", "brand": "visa", "last4": "1111", "exp": "2028-12"}`. The core calls `authorise` with `pm_71c` and never sees more.

### 5.3 The acquirer

The port inside Acme Pay. Both sides of a `Protocol` can be tested with the same tests:

```python
from dataclasses import dataclass
from typing import Literal, Protocol

Outcome = Literal["approved", "declined", "in_progress", "not_found", "unknown"]


@dataclass(frozen=True, slots=True)
class Result:
    outcome: Outcome
    code: str | None = None                 # field 39, raw
    approval: str | None = None             # field 38


class Acquirer(Protocol):
    def authorise(self, reference: str, payment_method: str, amount_minor: int,
                  currency: str) -> Result: ...           # a timeout is Result("unknown"), no exception
    def status(self, reference: str) -> Result: ...
    def reverse(self, reference: str) -> bool: ...        # True: confirmed
    def present(self, batch: dict[str, object]) -> list[str] | None: ...
    # references of refused records, [] = all accepted, now or before; None: no answer, send it again
```

Give B4's acquirer an HTTP face with the paths of `lab/00_THE_LAB.md` §2.4, plus two:

| Request | Behaviour |
|---|---|
| `POST /authorizations` `{"reference": "att_9", "pan": …, "expiry": "2812", "amount_minor": 10000, "currency": "CHF"}` | Stores `reference` with a new B4 key, sends the `0100`, waits up to 20 s. The same reference again: the stored answer, no second message |
| `POST /reversals` `{"reference": "att_9"}` | Starts the `0420`. An unknown reference is stored as reversed, and a later authorisation with it is refused with `05` |
| `GET /authorizations/{reference}` | `approved`, `declined`, `in_progress` or `not_found`. B4's `reversal_pending` and `reversed` are `declined` |
| `POST /batches` | The daily file of B4, section 5.4, with `reference` in place of `key`. The answer lists refused records: `{"batch": …, "refused": [{"reference": "re_1", "reason": …}]}`. A known batch name gets the first answer again and isn't claimed again |

The `0100` of an online sale has entry mode `810`, condition `59` and no field 55; in B4's dialect it has 77 bytes. The issuer skips the chip check for it.

**Refunds need one addition to B4:** a record `"kind": "refund"` in the daily file, booked with I5 and Q5 of R1. The batch job collects captured intents and `pending` refunds without a `batch_name`, stores file and names in one transaction, and only then sends. After a crash it sends the stored text again, so new captures can't slip into an old name. A refund is `sent` with the file, `succeeded` if the answer doesn't list it, and `failed` if it does. A sale that is listed stays in the receivable, on a work list with an owner. With refunds in the file, `total_minor` is sales minus refunds.

### 5.4 Magic cards

Test cards let a merchant's developer produce every result on demand. The vault accepts them in test mode. The first three are accounts at B4's issuer, `pm_auth` is handled by the core, and the last three are faults in the acquirer's HTTP face:

| Method | Result |
|---|---|
| `pm_ok` | Approved |
| `pm_poor` | `51`, class `retry_later` |
| `pm_stolen` | `43`, class `never`. The customer's text says only "use another card" |
| `pm_auth` | `requires_action`, then as the payer decides |
| `pm_silent` | Approved, but the answer is lost |
| `pm_lost` | The request is lost |
| `pm_late` | The request reaches the acquirer after 200 seconds |

### 5.5 Events

Envelope of R13 section 4.2, headers of G12.3. The signature follows Standard Webhooks: HMAC-SHA256 over `id.timestamp.body` with a secret of 24 to 64 random bytes, shown to the merchant in base64 behind `whsec_`. An event id must not contain a full stop, since the full stop separates the parts.

| Change | Event |
|---|---|
| Payer must act | `payment.requires_action` |
| Approved | `payment.authorized` |
| Refused | `payment.declined` with `class` |
| Reversed after silence | `payment.reversed`, reason `no_answer` |
| Captured, not final; final | `payment.partly_captured`; `payment.captured`. Both with the total |
| Authorisation cancelled or expired | `payment.voided` |
| Refund | `refund.pending`; then `refund.failed`, or `refund.succeeded` together with `payment.partly_refunded` or `payment.refunded` |

`unknown` isn't published to merchants. An intent that is cancelled while `open` publishes nothing.

## 6. State machines

**Intent**, what the merchant sees (G12.2 section 3):

| From | What happens | To |
|---|---|---|
| `open` | Confirmed | `processing`, or `requires_action` |
| `open` | Cancelled, or 24 hours over | `canceled` |
| `requires_action` | Payer says yes | `processing` |
| `requires_action` | Payer says no, 15 minutes over, or cancelled. The attempt is `declined` each time: no request was sent yet | `open`; `canceled` if cancelled |
| `processing` | Approved | `authorized` |
| `processing` | Declined, or reversal confirmed | `open`, with `last_error` |
| `authorized` | Capture, not final and something is left | `authorized` |
| `authorized` | Final capture, nothing left, or expired after a part | `captured` |
| `authorized` | Cancelled or expired, nothing captured. Reverse at the acquirer | `canceled` |

**Attempt** uses `payment` of R13. The unknown state needs a plan with times, counted from `started_at`, the start of the authorisation (after the payer's yes, if there was one):

| Time | Who | What |
|---|---|---|
| 0 s | API | Transaction 1: key, attempt `authorizing`, intent `processing`. Commit. Then the call |
| 25 s | API | No answer: attempt `unknown`, stored answer `processing` |
| 35 s | Sweeper | Attempt still `authorizing`: its process is dead. The same step as at 25 s |
| Then every 5 s, 10 s, 20 s … | Resolver | `status`. `approved` or `declined` end it. **`not_found` and `in_progress` end nothing** |
| 120 s | Resolver | Sets `reversal_started_at` and commits. Then `reverse`, again and again, until confirmed |
| Confirmed | Resolver | Attempt `reversed`, intent `open`, `last_error` = `no_answer` |

Why not stop at `not_found`? The request can still be in a queue and arrive later (G22.3). Only the reversal closes the door, since the acquirer then remembers the reference and refuses a late original. After `reversal_started_at`, an `approved` from a slow status answer changes nothing.

A cancelled attempt becomes `voided` at once. The resolver still has to release the hold: it repeats `reverse` for each row with `reversal_started_at` and without `reversed_at`.

Deliveries follow `webhook`, refunds follow `refund` of R13. A refund in `unknown` is repeated with the **same** reference and never created anew.

## 7. Failure list

| # | Injected | What must stay true |
|---|---|---|
| F1 | The same request 50 times at once | One effect, one answer |
| F2 | Two confirmations with different keys at once | One attempt |
| F3 | Request to the acquirer lost, late, or its answer lost | The invariant |
| F4 | `kill -9` at each point of T5 | The invariant, and nothing `processing` after five minutes |
| F5 | Merchant's server down, slow, or answering with a redirect | Others get their events in time |
| F6 | Events three times, in random order | One sale in the café's books |
| F7 | Forged, old or changed event | Refused by the receiver |
| F8 | Endpoint address inside Acme's own network | No request goes there |
| F9 | Merchant A uses ids or keys of merchant B | 404, no trace of B |

## 8. Acceptance tests

Time is a clock that the test moves, except in T5 and T9.

- **T1, the story of G12.2 section 4.** Create 100.00 manual, confirm with `pm_auth`, authenticate, capture 80.00 final, refund 30.00. End: `captured`, 8000 captured, 3000 refunded, the balances of section 4.3. Events of the payment in sequence 1, 2, 3 …, without a gap.
- **T2, keys.** Each of the seven lines of the table in G12.2 section 5 is one test. In addition, 50 threads send the same confirmation: at most one row in `attempts`, one hold at the issuer. All answers are 200 or 409 `still_in_progress`. Once it has finished, 50 more get identical bytes.
- **T3, two keys at once.** 20 threads confirm one intent with 20 different keys and `pm_ok`. One gets 200, 19 get 409.
- **T4, silence.** `pm_silent`: `processing` after 25 s, `authorized` before 60 s, one hold. `pm_lost`: `open` with `no_answer` shortly after 120 s, no hold. `pm_late`: `reversed` first, then the request arrives at 200 s and gets `05`, no hold. In all three, a second confirmation during `processing` gets 409.
- **T5, killed processes.** Real programs. An environment variable names a point where the process calls `os._exit(9)`. It starts again after two seconds, and the client repeats with the same key:

| Killed | Final state | How |
|---|---|---|
| After transaction 1, before the call | `open`, after about 2 minutes | Sweeper, `not_found`, reversal |
| After the acquirer's answer, before transaction 2 | `authorized`, within 60 s | Sweeper, `status` says approved |
| After transaction 2, before the HTTP answer | `authorized`, at once | Stored answer |
| In a capture, before the commit | `captured`, one posting | The repetition does the work |
| In a capture, after the commit | `captured`, one posting | Stored answer |
| Resolver, after the acquirer confirmed the reversal | `open` | The reversal is repeated |
| Sender, after the café's 200 | One sale at the café | Event sent twice, same id |
| Batch job, after the acquirer accepted | One claim | Same batch name again |

- **T6, amounts.** Authorised 100.00. Two simultaneous captures of 60.00, not final: one 201, one 409. Two simultaneous refunds of 40.00 after a capture of 60.00: one 201, one 409. Four captures of 1.00 on another intent: fees of 2, 1, 2 and 1 Rappen.
- **T7, webhooks.** The café is down for the first 100 minutes. Two events of minute 0 arrive at their fifth attempt, at minute 156 (jitter switched off). A second merchant gets all its events within a minute. Every event three times in random order: one sale of 80.00. A forged signature gives 401, a message older than five minutes 400, a replay by Acme 200 without effect. During the change of a secret, both the old and the new one verify. `http://…`, `https://127.0.0.1/` and `https://169.254.169.254/` are refused at creation. A name that points to a public address at creation and to `10.0.0.5` at delivery is refused **at the connection**.
- **T8, random histories.** The core with a simulated acquirer, clock and client. 3,000 seeds, 10 orders each, faults until second 900: request to the acquirer 6% lost, 6% late by 26 to 400 seconds, answer 8% lost; status query 15% lost; reversal 10% lost in each direction; the process dies with 3% at each of the first five points of T5; the client repeats, sends twice in 10%, and in 10% presses "pay" again with a new key while the first try runs. After a decline or a reversal the customer tries again, up to three tries. When quiet: the invariant, nothing `processing`, no pending delivery. **0 of 3,000 may be broken.**
- **T9, load with kills.** Real programs, 20 clients, 10,000 orders, `fault_proxy.py` with `lose_response_rate` 0.05 between gateway and acquirer, the API killed every 20 seconds. The three queries below find nothing in the end, and B4 has as many active holds as there are intents in `authorized` or `captured` before clearing.
- **T10, separation.** For each path with an id, merchant A asks for an object of merchant B: 404, the same body as for an id that doesn't exist. The same idempotency key at both merchants creates two objects.
- **T11, secrets.** Search the core's database, all logs, the traces and the events for the card number: no hit. Search *everything*, the vault too, for the security code: no hit. Send a card number as `reference`: refused with 400, and not in the log.

Save the queries as a file for `practice/harness/invariants.py`. Each returns violations:

```sql
-- name: one_live_attempt
SELECT intent_id FROM attempts WHERE status NOT IN ('declined', 'reversed', 'voided')
 GROUP BY intent_id HAVING count(*) > 1;

-- name: every_capture_is_booked_once
SELECT c.id FROM captures c
  LEFT JOIN transactions t ON t.idempotency_key = 'sale:' || c.id
 WHERE t.id IS NULL;

-- name: totals_agree
SELECT i.id FROM payment_intents i
 WHERE i.captured_minor <> (SELECT coalesce(sum(amount_minor), 0) FROM captures WHERE intent_id = i.id)
    OR i.refunded_minor <> (SELECT coalesce(sum(amount_minor), 0) FROM refunds
                             WHERE intent_id = i.id AND status <> 'failed');
```

**Sabotage.** Remove one protection at a time and run T8.

<details markdown="1">
<summary><strong>Expected results of the sabotage</strong> (open after your own run)</summary>

A small model of this specification gave these numbers for 3,000 seeds, that is 30,000 orders:

| Version | Broken histories | What broke |
|---|---|---|
| Complete | 0 | – |
| Timeout = declined | 2,181 | 2,765 orders with two charges, 954 holds without a payment |
| `not_found` = declined | 1,304 | 1,241 orders with two charges, 436 holds without a payment |
| No sweeper | 1,787 | 2,767 orders for ever in `processing`, 976 of them with a hold |
| No unique index on the live attempt | 286 | 299 orders with two charges |
| `approved` accepted after the reversal began | 3 | 3 payments without a hold: the café ships and gets nothing |
| Café without an inbox and without a unique sale | 1,892 | 2,815 sales booked more than once |

So the wrong way charges about 92 of 1,000 orders twice. The third line is the trap for people who have learned the first lesson: they ask for the status and believe `not_found`. The sixth line is so rare that only the random test shows it, and it is the most expensive one for the merchant.

</details>

## 9. Operations

| Metric | Target or alert |
|---|---|
| Confirmations with a clear answer within 5 s | 99.5%. Alert on the burn rate (G12.13), counted in payments |
| Attempts in `unknown`, number and oldest age | Oldest over 5 minutes: wake somebody. Each one is a customer who waits |
| Share of `unknown` that ends in `reversed` | A rise means lost sales |
| Approval rate by brand, issuer and version of our software | Deviation from the same hour of past weeks |
| 409 and 422 per merchant | A new high: a bug in that merchant's integration. Tell them |
| Events: fact to first attempt, p99; dead per day | Over 60 s for *all* merchants: the fault is ours |

**Runbook "many unknown attempts".** 1. Acquirer or own network? Compare `status` calls with new authorisations. 2. Mark nothing `declined` by hand. 3. If more than half of the attempts time out for two minutes, answer new confirmations with 503 *before* an attempt is stored. 4. Tell merchants the period, and that no action is needed. 5. Afterwards compare intents with the acquirer's list, one by one.

**Deployment.** API, resolver, sender and batch job are one image with four commands; the vault is a second image in a second network. Migrations come first and must work with the old code too, because both versions run side by side during a deployment.

## 10. Security and compliance notes

- **Scope.** With this split, the vault zone stores, processes and transmits card data. The core is a connected system and has fewer duties, not none (G10.7 section 4). A gateway is a *service provider* under PCI DSS 4.0.1 and is assessed as one.
- **Security code:** in memory only, for one authorisation. Never in the database, never in a crash report.
- **The page with the card form:** few scripts, a content security policy, detection of changes (requirements 6.4.3 and 11.6.1; G12.1 section 5).
- **API keys:** store a hash. The secret key is for servers, the public key only creates payment methods, `client_secret` confirms one intent. A limited key can be forbidden to refund.
- **Personal data:** no names or emails in events. Events and logs have a deletion date, the ledger has its own (G14.9).
- **Refunds** move money out. Set a limit per key and day, and an alert.

## 11. The gap to production

| Missing | What it takes |
|---|---|
| **Legal role** | In the EU, PSD2 Article 3(j) excludes technical service providers that never get possession of the funds. The European Banking Authority wrote in 2022 that gateways without possession of the funds do a technical service. **Section 4.3 isn't that case:** here Acme receives merchant money. Then it needs a licence, or the contract model of G8.6. Other countries differ, and a lawyer there must confirm |
| Acquirer | A contract, their specification, certification tests, limits per merchant |
| Card data | A PCI DSS assessment as a service provider, tests of the separation, HSM or key service for the vault |
| Authentication | A certified 3-D Secure server, or a supplier |
| Merchants | Checks before the first payment, monitoring (G12.4), contracts, support |
| Money | Settlement, reserve, payouts, disputes: B6. Daily reconciliation: B7 |
| Availability | A second route (B10), two sites, people on duty |

## Hints

<details markdown="1">
<summary><strong>1 · Where does the idempotency row get its answer?</strong></summary>

From whoever ends or interrupts the attempt: the API at 25 seconds, or the sweeper at 35. Both write `… WHERE answer IS NULL`. Later results don't change it. The replay says `processing` for ever, and the client reads the state with `GET`.

</details>

<details markdown="1">
<summary><strong>2 · Two processes, one attempt</strong></summary>

A slow API process and the resolver may both hold a result. Put the whole outcome into one function: guarded update of the attempt, then intent, event, stored answer, posting. If the update changes no row, return without doing anything. The guard for `approved` from the resolver is `status = 'unknown' AND reversal_started_at IS NULL`.

</details>

<details markdown="1">
<summary><strong>3 · Simultaneous captures</strong></summary>

Update the intent first: `SET captured_minor = captured_minor + 6000 WHERE status = 'authorized' AND captured_minor + 6000 <= authorized_minor`. The row lock serialises the rest of the transaction, so the fee on the running total is safe to calculate afterwards. If you calculate it before, two captures use the same total.

</details>

<details markdown="1">
<summary><strong>4 · The name that changes its address</strong></summary>

Resolve the name yourself, check *every* address you get with the module `ipaddress` (`is_global` and not `is_multicast`), and connect to the address you have checked, with the original name in the `Host` header and for TLS. If the HTTP library resolves the name a second time, the check was useless.

</details>

<details markdown="1">
<summary><strong>5 · T8 is red with one hold too many</strong></summary>

Print all events of this intent. Usual causes: the attempt was stored after the call; `not_found` was believed; the client created a new key inside its retry loop; the simulated acquirer forgets a reversal for a reference that it has never seen.

</details>

## Decisions to write down

1. The deadline is 120 seconds. What do the shop, the customer and the issuer each lose if it is 30 seconds, or 30 minutes?
2. B4's terminal reverses at once, B5's gateway asks first. Which fact about the customer makes both right?
3. After a crash before the call, the customer waits two minutes for nothing. Which guarantee from the acquirer would make this faster, and would you rely on it?

🎯 **Interview sentence:** "My gateway stores the attempt before it calls the acquirer, allows one live attempt per intent, and treats a timeout as unknown. It asks for the status for two minutes and then reverses, because *not found* isn't a no. In 30,000 simulated orders with lost messages and crashes there was no double charge; with a timeout treated as a decline there were 2,765."

⚠️ Use your own numbers, after your own run.

## Sources

- [Standard Webhooks, specification 1.0.0](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md): signed content, headers, length and form of the secret, no full stop in the id. Opened and read.
- [PSD2 on EUR-Lex](https://eur-lex.europa.eu/eli/dir/2015/2366/oj/eng), Article 3(j), and the [EBA's advice on the review of PSD2, 2022](https://www.eba.europa.eu/sites/default/files/document_library/Publications/Opinions/2022/Opinion%20od%20PSD2%20review%20%28EBA-Op-2022-06%29/1036016/EBA%27s%20response%20to%20the%20Call%20for%20advice%20on%20the%20review%20of%20PSD2.pdf): technical providers and gateways. Read as a search summary. PSD3 and the PSR are adopted but not yet in application (G18.13).
- [PCI SSC, PCI DSS 4.0.1](https://blog.pcisecuritystandards.org/just-published-pci-dss-v4-0-1): current version. Scope and requirements as explained in G10.7 and G12.1.
- [Stripe, how PaymentIntents work](https://docs.stripe.com/payments/paymentintents/lifecycle) and [Adyen, result codes](https://docs.adyen.com/online-payments/build-your-integration/payment-result-codes): public examples. Read as search summaries for G12.2.
- The API of Acme Pay, times, prices and test cards are invented. The numbers of the sabotage table come from a program that was run.

Checked on 22 December 2026.
