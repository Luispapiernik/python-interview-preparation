# B10 — Payment orchestration platform

> You build the layer between one shop and several payment providers: it translates, chooses a route, survives the outage of a provider, and never charges a customer twice. Then you switch one provider off for ten minutes and measure success rate, cost and duplicates.

**Level:** project, stage 5 · **Needs:** B5, B7, G12.8 · **Look up:** R7, R11, R13

---

**What you start from.** The gateway of B5 (API, idempotency, webhooks, outbox), the matching engine of B7, and G12.8 for the theory: expected gain, circuit breaker, one live attempt per payment. G12.8 simulates the outage in one loop in which every timeout is known at once. Here a timeout takes time, and that changes the numbers.

Two differences from B5. The shop's API here is smaller: one call `POST /v1/payments` with the states of `payment` in R13, no intents. And B5's port `Acquirer` becomes your first adapter for the wider contract in section 5: its `in_progress` is `PENDING` there, and its `not_found` is `NOT_PROCESSED` only after the waiting time of the provider.

**How you work** (`practice/00_PRACTICE_SYSTEM.md` §2). Write down four predictions for the experiment of section 8: one payment per second for an hour, provider A silent for ten minutes, a timeout of 5 seconds, a breaker that opens after 5 timeouts in a row.

1. How many payments end as `unknown`, if the breaker protects all later ones?
2. How many with a timeout of 20 seconds?
3. How many customers have two holds, if you send every timeout to provider B at once?
4. What does the average payment cost with one provider, and with two?

## 1. The real system

**Payment orchestration** is a software layer that connects one merchant to several payment providers, chooses one for each payment, and brings the results together. The contracts, and the money, stay between the merchant and each provider.

*Documented:* Stripe describes such a product, in private preview in December 2026. Merchants write rules that name a main processor and a retry processor. Its documentation draws the borders clearly:

- The other processor's fees and its rules on losses stay as agreed with that processor, and that processor administers the refunds.
- Disputes and settlement aren't supported. The merchant uses the other processor's own dashboard for them.
- After an attempt with 3-D Secure, no retry at the second processor takes place.
- Failures that may be retried include network problems and outages. The page I cite doesn't say how a missing answer is treated. That question is the core of this project.

```text
              ┌─────────────────── you build this ────────────────────┐
 Café Luna's  │  API ─▶ router ─▶ attempt ─▶ adapter A ───────────────┼─▶ provider A ─┐
 shop ───────▶│          │         │   └───▶ adapter B ───────────────┼─▶ provider B ─┼─▶ schemes,
              │      route table  database   adapter C ───────────────┼─▶ provider C ─┘   issuers
              │      breaker      (truth)                             │
              │  resolver · webhook inbox · reports ─▶ B7 matching    │
              └────────────── vault (credentials, no numbers) ────────┘
```

## 2. Simplifications

- Three simulated providers, all cards only. No real provider, not even its test system, until every test passes.
- The vault is a table of tokens: "customer 77 has a credential usable at A and B". **No card number exists anywhere in this project.**
- Authorisation and capture are separate steps. The merchant captures when the goods leave. This keeps a forgotten approval a *hold* and not a charge.
- Providers decide by fixed arithmetic (section 8), so everybody who builds B10 gets the same numbers.
- 3-D Secure is one state and one rule: no other provider after an attempt with authentication.

## 3. The two flows

**Information flow,** the payment that hits the outage, and the next one:

```text
 Shop           Orchestrator            Provider A          Provider B
  │ pay, order 1203 │                        │                   │
  │────────────────▶│ store attempt: sending │                   │
  │                 │── authorise 50.00 ────▶│ approved          │
  │                 │        (answer lost) ✗ ┤                   │
  │                 │ 5 s: unknown           │                   │
  │◀ 202 "unknown" ─│                        │                   │
  │ pay, order 1209 │ breaker for A is open  │                   │
  │────────────────▶│── authorise 50.00 ────────────────────────▶│
  │◀ 201 authorized │◀───────────────────────────── approved ────│
  │                 │        …               │                   │
  │                 │── status of att-1203? ▶│  (A is back)      │
  │                 │◀─ approved ────────────│                   │
  │◀ webhook: authorized (or: voided)        │                   │
```

**Money flow.** The orchestrator isn't in it. After capture, each provider pays the merchant:

```text
 issuers ─▶ scheme ─▶ provider A ─▶ Café Luna's bank account
 issuers ─▶ scheme ─▶ provider B ─▶ Café Luna's bank account
 Café Luna ─▶ orchestrator: only the fee, by invoice
```

An authorisation moves nothing. It lowers what the cardholder can spend, in the issuer's system. Two authorisations for one order lower it twice. That is the damage you will measure.

## 4. Data model and postings

```sql
CREATE TABLE payments (
  id            uuid   PRIMARY KEY,
  merchant_id   text   NOT NULL,
  order_id      text   NOT NULL,                       -- the merchant's order
  amount_minor  bigint NOT NULL CHECK (amount_minor > 0),
  currency      char(3) NOT NULL,
  credential_id text   NOT NULL,                       -- vault token, never a card number
  margin_minor  bigint NOT NULL,                       -- what the shop earns on the goods: for the ranking
  state         text   NOT NULL,                       -- machine `payment` of R13
  late_until    timestamptz NOT NULL                   -- a later approval is voided
);
CREATE UNIQUE INDEX one_live_payment_per_order ON payments (merchant_id, order_id)
  WHERE state IN ('requires_action', 'authorizing', 'unknown', 'authorized', 'captured');

CREATE TABLE payment_attempts (
  id            uuid     PRIMARY KEY,                  -- also our reference at the provider
  payment_id    uuid     NOT NULL REFERENCES payments (id),
  attempt_no    smallint NOT NULL CHECK (attempt_no BETWEEN 1 AND 2),
  provider      text     NOT NULL,
  state         text     NOT NULL CHECK (state IN
                  ('sending', 'unknown', 'approved', 'declined', 'not_processed', 'voided')),
  provider_ref  text,
  raw_code      text,                                  -- the provider's code, untouched
  class         text CHECK (class IN ('never', 'retry_later', 'fix_data', 'other_method')),
  route_version int      NOT NULL,
  route_reason  jsonb    NOT NULL,                     -- ranking and reason for each provider
  started_at    timestamptz NOT NULL,
  UNIQUE (payment_id, attempt_no)
);
CREATE UNIQUE INDEX one_live_attempt ON payment_attempts (payment_id)
  WHERE state IN ('sending', 'unknown', 'approved');

CREATE TABLE routes (                                  -- data, versioned, second person approves
  version int, provider text, currency char(3), scheme text, segment text,
  approval numeric(5,4) NOT NULL, percent numeric(6,4) NOT NULL, fixed_minor int NOT NULL,
  enabled boolean NOT NULL, PRIMARY KEY (version, provider, currency, scheme, segment)
);
CREATE TABLE credential_reach (credential_id text, provider text, provider_token text NOT NULL,
                               PRIMARY KEY (credential_id, provider));
CREATE TABLE provider_events (                         -- inbox for webhooks
  provider text, event_id text, attempt_id uuid, body jsonb NOT NULL,
  received_at timestamptz NOT NULL, PRIMARY KEY (provider, event_id)
);
```

Captures and refunds have the tables of B5 §4.1, with `attempt_id` in place of the intent. The attempt says which provider has to do them.

The two partial indexes are the heart. `one_live_attempt` stops the platform from starting a second attempt. `one_live_payment_per_order` stops the *customer*, who reloads the page and presses "pay" again while the first payment is unknown.

**Postings.** The platform posts nothing for a payment. **The merchant's books** do, at capture, with one receivable per provider. These are the totals of the golden run in section 8:

| Account | Debit | Credit |
|---|---|---|
| `receivable:provider-a` (asset) | 125,950.00 | |
| `receivable:provider-b` (asset) | 35,150.00 | |
| `income:sales` | | 161,100.00 |

Books of Café Luna, when both providers have paid, 1.20% kept by A and 0.80% by B:

| Account | Debit | Credit |
|---|---|---|
| `bank:operating` (asset) | 159,307.40 | |
| `expense:payment-fees` | 1,792.60 | |
| `receivable:provider-a` (asset) | | 125,950.00 |
| `receivable:provider-b` (asset) | | 35,150.00 |

Books of the platform, one invoice for 3,600 payments at 0.03 (R1 F9, without tax):

| Account | Debit | Credit |
|---|---|---|
| `receivable:merchant-fees` (asset) | 108.00 | |
| `income:merchant-fees` | | 108.00 |

Refund of 50.00 for a sale made at A, in the books of Café Luna, when A keeps its fee. It can only use A:

| Account | Debit | Credit |
|---|---|---|
| `income:sales` | 50.00 | |
| `receivable:provider-a` (asset) | | 50.00 |

An authorisation, a timeout, a void and a change of route have no posting.

## 5. Interfaces

**To the shop:**

| Call | Answer |
|---|---|
| `POST /v1/payments` + `Idempotency-Key` | 201 `authorized` or `declined`; 202 `authorizing` (the result comes later) or `unknown`; 409 the order has a live payment; 422 key used for another request; 503 no route |
| `GET /v1/payments/{id}` | State, attempts, reasons |
| `POST /v1/payments/{id}/capture`, `/void`, `/refunds` | Always to the provider of the approved attempt |
| `GET /v1/routes/explain?…` | Ranking for a payment that isn't made |

```json
{"request":  {"order_id": "1203", "amount_minor": 5000, "currency": "CHF",
              "credential_id": "cred_77", "margin_minor": 1000},
 "response": {"id": "pay_1203", "state": "unknown", "retry_allowed": false,
              "message_key": "payment_being_checked",
              "attempts": [{"no": 1, "provider": "A", "state": "unknown"}]}}
```

`retry_allowed: false` matters. The shop must not offer the button "try again" for this order, and must not say "declined".

**To the providers:** one contract, three adapters.

```python
from dataclasses import dataclass
from enum import Enum
from typing import Protocol


class Outcome(Enum):
    APPROVED = "approved"
    DECLINED = "declined"
    NOT_PROCESSED = "not_processed"      # certain: the provider doesn't have it and never will
    PENDING = "pending"                  # accepted, the result comes by webhook
    UNKNOWN = "unknown"                  # everything else


@dataclass(frozen=True)
class Result:
    outcome: Outcome
    provider_ref: str | None = None
    raw_code: str | None = None


class Provider(Protocol):
    name: str

    def authorise(self, reference: str, token: str, amount_minor: int, currency: str,
                  timeout_s: float) -> Result: ...
    def status(self, reference: str) -> Result: ...
    def void(self, reference: str) -> Result: ...
    def capture(self, reference: str, amount_minor: int) -> Result: ...
    def refund(self, reference: str, refund_id: str, amount_minor: int) -> Result: ...
    def probe(self) -> bool: ...         # artificial test request, can't hold money
```

`reference` is the id of the attempt. After `PENDING` the attempt stays `sending` until the webhook comes. If nothing comes within the timeout, it becomes `unknown` like any other.

An adapter never raises a network error to the caller. It decides, and there is only one hard question: *was anything sent?*

| What the adapter sees | Outcome |
|---|---|
| Connection refused, name not found, TLS handshake failed | `NOT_PROCESSED` |
| Connection broken after the first byte of the request, timeout, HTTP 500, 502, 504 | `UNKNOWN` |
| HTTP 429, 503 | `NOT_PROCESSED` only if this provider's documentation promises it, else `UNKNOWN` |
| An answer with an unknown code | `DECLINED` with class `other_method` if the provider says "declined"; otherwise `UNKNOWN`, with an alert |

**The three simulated providers** differ on purpose:

| | A | B | C |
|---|---|---|---|
| Amount | `5000` (minor units) | `"50.00"` (text) | `5000` |
| Decline codes | Field 39: `05`, `51` | Words: `REFUSED`, `NO_FUNDS` | Field 39 |
| Our reference is unique there | Yes, for 24 hours | Yes, for 7 days | Yes |
| Status by our reference | Yes | Yes, up to 10 s behind | Yes |
| "Not found" is final | 60 s after the request | 5 minutes after | 5 minutes after |
| Result | In the answer | In the answer | `PENDING`, then a webhook, sometimes twice |
| Currencies, stored cards | CHF, EUR, JPY; yes | CHF, JPY; yes | EUR; no |

The simulators of section 8 decide by the order number *n*, which a real provider doesn't see. In the tests, let the token carry it: `tok-1203`.

⚠️ JPY has no decimals: 5000 minor units are `"5000"` for B, not `"50.00"`. Take the number of decimals from a table of currencies.

**Daily report** of each provider, translated into the common format of B7: provider, our reference, provider's reference, type (`sale`, `refund`, `fee`, and `open_authorisation` for a hold that isn't captured), gross, fee, currency, day, batch. In B7 each provider is a comparison of its own, like `acquirer` there: movements of `receivable:provider-a` against the lines of A.

## 6. State machines

The payment follows `payment` in R13, the call to a provider follows `provider_call`. The attempt has the six states of G12.8:

```text
             ┌──▶ approved ──▶ voided
 sending ────┼──▶ declined
     │       └──▶ not_processed
     │ timeout             ▲
     ▼                     │ "not found", and that is final
  unknown ─────────────────┤
     │ query, webhook,     └── or: void confirmed ──▶ voided
     └ report ──▶ approved · declined
```

| Attempt ends as | Payment | Second attempt at another provider |
|---|---|---|
| `not_processed`, customer still waiting | stays `authorizing` | Yes |
| `declined`, class `never`, `fix_data`, `retry_later` | `declined` | No |
| `declined`, class `other_method`, no 3-D Secure before | stays `authorizing` | Once, if the rule is switched on |
| `unknown` | `unknown` | **No** |
| Resolved as approved before `late_until` | `authorized`, webhook to the shop | – |
| Resolved as approved after `late_until` | Void until confirmed, then `reversed` | New payment allowed afterwards |
| Resolved as declined or not processed | `declined`, webhook with a link for a new payment | New payment, new key |

The **resolver** is the worker that empties `unknown`: it asks after 5, 15, 60 seconds, then each minute, always at the *same* provider. A webhook or a report line has the same effect as a query. After 24 hours without a fact, a person gets the case.

**The breaker, per provider:**

```text
 closed ──5 timeouts or technical errors in a row──▶ open ──probe every 30 s──▶ 2 good probes ──▶ closed
```

The first probe runs 30 seconds after the opening. The two good ones must follow each other.

Declines don't count: they are answers. A probe is an artificial test request that can't hold money. A new route table or a manual switch by operations is a second way to close a route.

## 7. Failure list

| # | Inject | What must stay true |
|---|---|---|
| F1 | A loses every answer for ten minutes | No order has two holds |
| F2 | A refuses connections | The waiting customers are served by B in the same request |
| F3 | Kill the platform after "sending" is stored, and after the answer but before it is stored | After the restart every `sending` older than the timeout becomes `unknown` and is resolved |
| F4 | C sends its webhook twice, or before its own HTTP answer | One change of state |
| F5 | The customer reloads and pays the order again, 20 times at once | One live payment per order |
| F6 | B's status service is behind and says "not found" after 5 s for a payment that it has | The platform waits for B's five minutes before it believes it |
| F7 | A and B fail together | 503 or `unknown`, quickly; no endless loop; at most two attempts |
| F8 | The database with the route table can't be read | The last valid table from memory works; without the database for *attempts* nothing is sent |

F8 draws a line. A lost route table costs some centimes. A lost attempt table costs the protection against double charges, so the platform must fail closed there.

## 8. Acceptance tests

**T1. Routes on a normal day.** Expected gain = approval × (margin − cost), rounded to 0.01 (G12.8). A: 90%, 1.2%, stored cards yes. B: 88%, 0.8%, yes. C: 91%, 0.9% + 0.10, only cards typed in now. Amount 50.00:

| Payment | A | B | C | Route |
|---|---|---|---|---|
| CHF, margin 10.00, stored card | 8.46 | 8.45 | currency | A, B |
| CHF, margin 2.50, stored card | 1.71 | 1.85 | currency | B, A |
| EUR, margin 10.00, new card | 8.46 | currency | 8.60 | C, A |
| EUR, margin 10.00, stored card | 8.46 | currency | no credential | A |

**T2. The golden outage.** Orders 0 to 3,599, one per second, CHF 50.00, margin 10.00, stored cards.

- A approves order *n*, unless *n* mod 10 = 0. B approves, unless *n* mod 25 is 3, 11 or 19.
- Orders with *n* mod 20 = 7 always go to B first: the 5% that keep the second route warm. With one provider this rule is off. The share is a parameter of the router, stored with the version of the route table.
- A is silent for orders sent in seconds 1,200 to 1,799. If *n* mod 3 = 0, A has processed the order and only the answer is lost. Otherwise nothing has arrived. A's status service is silent in the same time.
- All other answers come within the same second. The timeout is 5 seconds.
- In each second: first timeouts, then the probe, then the new order. A probe at A succeeds outside the outage.
- No second attempt after a decline.

| | One provider | Send timeouts to B at once | Breaker, no switch |
|---|---|---|---|
| Authorised with a clear answer | 2,700 (75.0%) | 3,228 (89.7%) | 3,220 (89.4%) |
| – of them in the ten minutes | 0 | 528, nearly all after 5 s of waiting | 521 |
| `unknown` at first | 600 | 0 | **8** |
| – later found approved at A | 180 | nobody asks | 2 |
| **Orders with two holds** | 0 | **146** | **0** |
| Hold at A, no sale at all | 0 after the resolver | 24 | 0 |
| Average provider cost per authorised payment | 0.600 | 0.558 | 0.556 |

The breaker opens at second 1,209 and closes at second 1,839. The eight unknown orders are 1200 to 1206 and 1208. Six are resolved without a sale: 1200 as declined, the other five as not found. Orders 1203 and 1206 are approved, and `late_until` (here 15 minutes) lets both count. The final result is 3,222 sales: 2,519 at A and 703 at B, as in the postings of section 4.

Read the second column again: in the end it wins six sales more, 3,228 against 3,222, and has 146 customers with CHF 50.00 held twice, CHF 7,300 in total. Nobody in the platform knows about them.

**T3. How many are unknown?** With one payment per second and a timeout of 20 seconds, 23. With 20 payments per second and 5 seconds (order *n* arrives in second *n* // 20), 95. Derive the rule before you look at hint 2.

**T4. Retry after a soft decline.** A's code is `05` when *n* mod 20 = 0, else `51`. Switch on the rule for class `other_method` (`05`), with the breaker: 3,368 clear authorisations and 851 of them at B. No attempt has the number 3.

**T5. The wall in the database.** Remove the check in Python, start 20 parallel requests for one order: one live payment. Force a second attempt while the first is `unknown`: the insert fails.

**T6. Three spellings.** The same approval, decline and unknown code from A, B and C gives the same `Result`. B gets `"50.00"` for CHF and `"5000"` for JPY.

**T7. Not found isn't always no.** In F6 B says "not found" on the first query. The attempt stays `unknown`, and a later query, after B has caught up, makes it `approved`. A payment that B really never got becomes `not_processed` only when five minutes are over.

**T8. Late approval.** The resolver finds an approval after `late_until`. The void is repeated until A confirms it. The shop never gets `authorized`.

**T9. The refund follows the payment.** Disable A in the route table and refund a payment of A. It goes to A.

**T10. Reconciliation.** Feed the reports of A and B to B7. In the third column of T2 every line finds its attempt. In the second column, capture only the orders that the platform knows, and let A report its open authorisations: 170 holds without a sale at A (146 + 24) must appear as breaks, class `missing_in_ledger`.

**T11. Fair comparison.** Load the table of G12.8 §5 (A better for domestic and for foreign cards, worse in total). Your calculation of approval rates per segment ranks A first in both.

## 9. Operations

| Metric | Per | Alert |
|---|---|---|
| Clear answers within 5 s | platform, provider | Error budget (G12.13) |
| Approval rate against the normal value of this hour | provider × scheme × issuer country | More than 5 standard deviations below |
| Number and age of `unknown` | provider | Any older than 15 minutes |
| **Orders with more than one hold or charge** | from reports | Any. Target zero, and it must be *measured* and not assumed |
| Share of traffic per provider | provider | Below 1%: a cold route |
| Cost per approved payment | provider, segment | Trend |
| Breaker openings, time open | provider | Each opening |

**Runbook "provider silent":** confirm on a second signal (probe, the provider's status page, other schemes). Check that the breaker is open. Tell provider B about the load. Watch B's latency and approval. Work on the `unknown` list and never bulk-send it to B. After recovery, return traffic in steps: 5%, 25%, 100%. Compare A's report with the attempts the next day.

**Deployment.** The platform is now the single point of failure in front of everything. Run several instances with one database. A route table goes live like code: version, second person, a replay of yesterday's payments with a list of changed decisions, one click back. Document an emergency path in which the shop calls one provider directly, with the *same* order reference, and test it every quarter.

**Decisions you make live:** Do you accept a late approval, and for how long? Is a sale worth a double hold? How much traffic do you give away to learn? Who may move all traffic at 02:00?

## 10. Security and compliance notes

- **Card data.** This project has tokens only. A real orchestrator that sees or forwards card numbers is in the full scope of PCI DSS (version 4.0.1, G10.7). Most merchants keep the vault with a specialised provider for this reason.
- **Security codes** may never be stored after the authorisation, also not in a log of a failed request. Log adapters with a list of allowed fields.
- **Provider keys** live in a secret store, one per provider and merchant, and can be exchanged without a release.
- **Schemes limit repeated attempts** after declines (G12.7, R7 §3). Your limit of two attempts is a design choice, theirs is a rule with a price.
- **Role.** Software that never holds money usually needs no payment licence. This changes as soon as payouts pass through your account, and rules on initiation services or outsourcing may apply. A lawyer in the country must confirm.

## 11. The gap to production

| Here | Real life |
|---|---|
| Three simulators | A contract, an onboarding check and a certification or test phase per provider, each taking weeks or months |
| Tokens in a table | PCI DSS assessment or a vault partner; network tokens in the merchant's name (G12.8 §4) |
| Fixed approval rates | Measurement per segment with enough data; contracts with minimum volumes |
| One authentication state | 3-D Secure outside the providers, exemptions, results passed on (G12.12) |
| Refunds and reports | Disputes per provider with different formats and deadlines |
| You | People on call day and night: all payments of all merchants depend on you |
| Fee of 0.03 | A business case: G20.3 |

🎯 **Say it in an interview:** "I switched one provider off for ten minutes. Sending timeouts to the second provider won six sales more than my design, of 3,600 orders, and produced 146 double holds. With a breaker and one live attempt per payment I had eight unknown payments, all resolved by asking the same provider, and no duplicates."

## Hints

<details markdown="1">
<summary><strong>Hint 1: the order of writing</strong></summary>

Transaction 1: insert the attempt as `sending`, with provider, reference and reason. Commit. Then call the provider, outside any transaction. Transaction 2: guarded update `WHERE state = 'sending'` with the result, plus the outbox row. If the update changes no row, somebody else (webhook, resolver) was faster: read the state and answer with it.

</details>

<details markdown="1">
<summary><strong>Hint 2: the number of unknown payments</strong></summary>

The first timeout is known only after the timeout has passed. Until the fifth one is known, new payments still go to A. So about *rate × timeout + limit − 1* payments are lost to the unknown, minus the share that goes to B anyway. With 1 per second: 5 + 4 = 9, minus one order of the 5%. With 20 per second, all five timeouts fall into the same second, so the limit adds nothing: 100 minus 5%. A short timeout protects more than a clever breaker. But a timeout shorter than a normal slow answer creates unknown payments on a healthy day: look at your 99.9th percentile first.

</details>

<details markdown="1">
<summary><strong>Hint 3: breaker state with several instances</strong></summary>

If each of ten instances counts alone, each needs its own five timeouts. Share the counter, for example in one row per provider or in Redis, and keep a local copy with a short life. If the shared store fails, count locally. The breaker is an optimisation, so it may be a little wrong. The unique index may not.

</details>

<details markdown="1">
<summary><strong>Hint 4: `not_processed` after a query</strong></summary>

"Not found" proves something only if the provider can't accept the request later. Send an expiry time with the authorisation where the API allows it, or use the provider's documented waiting time. Store this rule per provider as data, with its source.

</details>

## Sources

- [Stripe, Orchestration](https://docs.stripe.com/payments/orchestration): private preview, terms of the third-party processor, refunds, no disputes or settlement. [Retries](https://docs.stripe.com/payments/orchestration/retries): main and retry processor, no retry after 3-D Secure. Both pages opened.
- Lifetimes of idempotency keys at real providers: G15.3 §5 and R11. The three simulated providers are invented.
- All prices, approval rates and the outage are invented. The numbers of T2 to T4 were calculated with a reference simulation.

Checked on 23 December 2026.
