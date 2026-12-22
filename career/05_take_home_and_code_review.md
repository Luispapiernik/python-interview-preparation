# Take-Homes, Live Extensions and Code-Review Rounds

> Many Swiss teams replace or complement live coding with **a take-home assignment** (often followed by an interview where you extend your own code) or **a code-review round** (you review a pull request out loud). These rounds don't reward speed on algorithm puzzles. They reward judgement: what you build in a fixed time, what you leave out and say so, whether it runs the first time, and whether you can spot the bug that moves money twice. This chapter is the playbook. The practice is in `practice/U11_interview_formats.md`: drill **D11.1** (review a PR against the clock) and projects **P11.1** and **P11.2** (two timed take-home rehearsals).
>
> **When to read it:** day 21, after the Python exam. Your applications have been out for two weeks by then, so the first take-home invitation can arrive at any time.

---

## 1. What each format is really testing

| Format | Typical shape | What they're scoring | What loses it |
|---|---|---|---|
| **Take-home** | A brief, "about 3–4 hours", 3–7 days to submit | Scope decisions under a time-box, domain modelling, tests, a README that explains trade-offs, runs with one command | Doesn't run. No tests. Floats for money. Half the brief silently missing. A microservice architecture for a four-hour task. |
| **Follow-up: walk through and extend** | 45–60 min on a call, your repo on screen | Whether you own every line; how you change code under observation; trade-off reasoning | Not remembering why you did something. Panicking at a change request. Coding before asking one clarifying question. |
| **Pair programming on their code** | A small feature or bug in a real or realistic codebase | Reading unfamiliar code, asking good questions, small safe steps, collaboration | Rewriting their conventions. Working in silence. |
| **Code-review round** | A PR (usually with planted problems), 30–45 min, out loud or written | Finding what matters first (money, concurrency, security), explaining impact, tone | A list of 20 style nits and no bug. Vague comments ("this looks off"). Harsh tone. |
| **Debugging round** | A failing test or a misbehaving service | Hypothesis-driven method, reading traces, minimal reproduction | Random edits until it passes. |

The take-home and the review round are the two formats where a senior's advantage is largest — a junior can grind puzzles, but nobody can grind judgement. Prepare for them on purpose.

---

## 2. The take-home: the first 20 minutes decide the next four hours

**Read the brief twice, then write three lists** in a scratch file (it becomes part of your README later):

1. **Explicit requirements** — every verb in the brief: "create", "list", "must not", "should handle".
2. **Implicit requirements** — what the domain demands even if the brief doesn't say it. In payments: money as integer minor units (or `Decimal`) with a currency; amounts strictly positive; state transitions that can't be skipped; idempotent creation; what happens when two requests arrive at once.
3. **Ambiguities** — anything you'd ask a product owner. "Can a payout include several currencies?" "Is the merchant id in the URL or the token?"

**Ask early, once.** If the brief invites questions, send one email with all of them in the first hour, and keep working on the parts that don't depend on the answers. If it doesn't invite questions, don't block: choose the most reasonable interpretation and **write it down as an assumption**. An explicit assumption is a design decision; a silent one looks like a misunderstanding.

**Decide scope with MoSCoW** before writing code:

| | Meaning | Example (payouts brief) |
|---|---|---|
| **Must** | The brief fails without it | Create a payout, list payouts, balance can't go negative |
| **Should** | What a senior adds because the domain needs it | Idempotency key on create, a test for the concurrent double-payout |
| **Could** | Nice, only if time remains | Pagination with cursors, OpenAPI examples |
| **Won't (this time)** | Named in the README under "with more time" | Auth, rate limiting, a real bank adapter |

**Choose boring technology.** Use the stack the company uses if you know it (their job ad tells you: Django or FastAPI, Postgres). Make the database choice deliberately: SQLite is fine for a CRUD brief, but if the brief involves money and concurrency, use Postgres in `docker compose` so that your concurrency test means something — SQLite serialises writers, so a race you "fixed" there may never have been possible.

---

## 3. The time-box plan

For a brief that says "about 4 hours":

| Block | Clock | Output |
|---|---|---|
| Understand and plan | 0:00–0:20 | The three lists, MoSCoW, a data-model sketch |
| Walking skeleton | 0:20–0:50 | Repo, one endpoint end to end, `make test` runs one test, `docker compose up` works |
| Core domain | 0:50–2:20 | The money and state rules, test-first, with no framework imports in the domain |
| Edges | 2:20–3:10 | Validation, error responses, idempotency or concurrency where the domain needs it, two or three API tests |
| Polish | 3:10–3:40 | README, `ruff`, `mypy`, delete dead code and unused boilerplate |
| Fresh-clone check | 3:40–4:00 | Clone into a new folder, follow your own README literally, run the tests |

For a 2-hour brief, halve each block. **Never skip the last two blocks** — a submission that fails at `docker compose up` is usually rejected without anyone reading your beautiful domain model.

**Respect the time-box.** Reviewers compare submissions made with similar effort; 20 hours on a 4-hour brief either looks like poor judgement or makes the comparison meaningless. If you go over, say so in the README, with how long you spent and on what. Many companies ask — answer honestly.

**Commit like you work in a team.** Small commits with meaningful messages ("Add Payout aggregate with balance invariant", "Reject duplicate idempotency keys"). Reviewers do read the history; a single 2 000-line "initial commit" hides your process.

**Respect confidentiality.** Many companies ask you not to publish their brief. Use a private repository and share access, or submit the archive the way they ask.

---

## 4. Right-sized architecture

You know hexagonal architecture well; a take-home is where you show you also know **when to stop**. The rule: **the structure should be explainable in 30 seconds and every layer should earn its keep through a test.**

```text
payouts/
  domain/          # Payout, Money, state rules — pure Python, no imports from fastapi/sqlalchemy
    payout.py
  service.py       # use cases: create_payout, list_payouts — one transaction each
  repository.py    # SQLAlchemy queries; the only place that knows SQL
  api.py           # FastAPI routes: parse → call service → map errors to HTTP
  db.py            # engine, session, migrations bootstrap
tests/
  test_domain.py   # fast, many: the invariants
  test_api.py      # a few: the HTTP contract, via TestClient
  test_concurrency.py   # one: two threads, one balance, one winner
docker-compose.yml
Makefile           # make up / make test / make lint
README.md
```

Four modules is enough. No ports-and-adapters interfaces for a single adapter, no event bus, no CQRS. **Mention** in the README how it would grow ("the repository is the seam where a port would go once there's a second storage backend") — that sentence shows the architecture knowledge without the cost.

---

## 5. Tests that impress without eating the time-box

- **Domain unit tests first, and most of them.** They're fast and they test the thing reviewers care about: can money be lost? Name them as behaviours: `test_payout_cannot_exceed_available_balance`, `test_failed_payout_returns_funds`.
- **A handful of API tests** through FastAPI's `TestClient` (or Django's test client): the happy path, a validation error (422), a business-rule conflict (409), not found (404).
- **One concurrency or idempotency test** if the domain has money in it — it's the test almost nobody submits, and it's the one that proves you understand the problem:

```python
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest


@pytest.mark.parametrize("attempt", range(50))      # a race needs repetitions to show up
def test_two_concurrent_payouts_cannot_overdraw(service, merchant_id, attempt):
    # available balance is 100_00 rappen; each payout asks for 80_00 — exactly one may succeed
    def pay(_):
        try:
            service.create_payout(merchant_id, Money(80_00, "CHF"), idempotency_key=str(uuid4()))
            return "ok"
        except InsufficientFunds:
            return "rejected"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = sorted(pool.map(pay, range(2)))

    assert results == ["ok", "rejected"]
```

Each `service.create_payout` call opens its own session and transaction, so the two threads really compete for the row. Run the test once against the version without the row lock and watch it fail — that failing run is worth a sentence in the README.

- **Determinism:** freeze time (inject a clock), no sleeps, no network. A flaky test in a take-home is worse than a missing one.
- **One property-based test** if it's natural — splitting an amount into instalments that always sum to the total is the classic (Hypothesis, `week4_architecture/03_testing.md`).
- **Don't chase coverage numbers.** Mention coverage only if it's high *and* the risky paths are the covered ones.

---

## 6. The README that does half the work

Reviewers often read the README first and decide how charitably to read the code. Use this template:

~~~markdown
# Payouts service — take-home for <Company>

## Run it
    make up        # docker compose: API on :8000, Postgres on :5432
    make test      # 23 tests, ~2 s
    make lint      # ruff + mypy

## What it does
- POST /payouts — creates a payout if the merchant's available balance covers it
- GET /payouts?cursor=… — lists payouts, newest first

## Design in five bullets
- Money is integer minor units + ISO currency (`Money(amount_minor=1250, currency="CHF")`).
- The balance invariant lives in one place: `Merchant.reserve()`; the service holds a row lock (SELECT … FOR UPDATE).
- POST is idempotent via the `Idempotency-Key` header (unique per merchant, response replayed).
- Domain code has no framework imports; the API layer only maps errors to HTTP status codes.
- Postgres, not SQLite: the concurrency test needs real row locks.

## Decisions and trade-offs
| Decision | Alternative | Why |
|---|---|---|
| Row lock on the merchant | Optimistic version column | Contention per merchant is low; simpler to reason about |
| Synchronous payout creation | Queue + worker | The brief has no bank call; I'd add an outbox when there is one |

## Assumptions
- One currency per merchant (the brief's examples are all CHF).
- Authentication is out of scope; the merchant id comes from a header.

## With more time (in priority order)
1. Outbox + worker for the bank transfer, with an `unknown` state for timeouts.
2. Auth (merchant-scoped API keys) and rate limiting.
3. Structured logging with a request id; metrics for payout latency and failures.

## Time spent
About 4 h 10 min (20 min over, on the concurrency test).

## AI assistance
Used for: <what, if the company's policy allows it — e.g. "drafting the Makefile and test fixtures">. I reviewed, ran and can explain every line.
~~~

The last section matters more each year: many companies now allow AI assistants in take-homes but expect disclosure and full ownership. **Follow the company's stated policy.** If it's silent, ask. In the follow-up interview they will point at random lines and ask why — `tooling/14_ai_in_the_backend_role.md` covers how to talk about your workflow.

---

## 7. What reviewers grade

Rubrics differ, but most look like this:

| Area | A strong submission | Sinks it |
|---|---|---|
| **Runs first time** | One command, README followed literally works | Missing env var, undocumented step, port clash |
| **Correctness** | Meets every Must; edge cases tested | Ignores part of the brief without saying so |
| **Domain modelling** | Money as integers/`Decimal` with currency; explicit states; invariants in one place | `float` money; status strings assigned anywhere; rules duplicated in routes |
| **Structure** | Small, layered, explainable; framework at the edges | Everything in `main.py`, or five layers for two endpoints |
| **Tests** | Behaviour-named, fast, deterministic; the risky path covered | None, or only happy-path API tests |
| **API design** | Correct status codes (201, 404, 409, 422), consistent error body | 200 for everything; stack traces in responses |
| **Production thinking** | Idempotency, transactions, config via env, logging — or a README line explaining what's missing | Secrets in the repo; `print` debugging left in |
| **Communication** | Assumptions, trade-offs, "with more time", clean history | No README; one giant commit |

---

## 8. The follow-up: walk through it, then extend it live

Most take-homes are followed by a 45–60 minute call. The usual agenda: **you present** (5–10 min), **they question choices** (15 min), **they ask for a change** (20–30 min), questions for them.

**The day before:** re-read your own code end to end; write down the three weaknesses you'd fix first (say them before they find them — it's the strongest signal in the call); have the repo running locally with tests green; prepare a 3-minute walkthrough that follows a request from route to database.

**Change requests you should expect for a payments brief:** partial refunds or partial payouts; idempotency if you didn't add it; "two requests at the same time"; pagination; "what if the bank call times out?"; "how would this handle 1 000 requests per second?"; "how would you deploy and monitor it?".

**The live-extension protocol** — say each step out loud:

1. **Restate** the change in your own words.
2. **Ask one clarifying question** — there is always one ("Partial refunds: can there be several, and is the limit the captured amount?").
3. **Say the plan**, starting with the test you'll write first.
4. **Small steps**, running the tests after each one.
5. **Summarise**: what changed, what you'd still do, what risk remains.

If you get stuck, narrate the hypothesis you're testing. Silence is the only failure mode they can't score.

---

## 9. The code-review round

### The method — five passes, in priority order

1. **Intent and blast radius (first 3–5 minutes).** Read the PR description and the test names before the code. What should this change do? What does it touch — money, auth, schema, a public API?
2. **Correctness and data.** State transitions, invariants, transactions, concurrency (check-then-act without a lock), idempotency (what happens on retry?), error paths and partial failure (what if the external call times out *after* doing the work?), money types.
3. **Security.** Authorization on every object lookup (BOLA, `week7_security_design/01_owasp_web_security.md`), input validation, injection, secrets, PII and card data in logs.
4. **Operability and design.** Timeouts and retries on calls out, logging and metrics, N+1 queries and missing indexes, unbounded queries, backwards compatibility of the API and the migration, business logic in the right layer.
5. **Tests and readability.** Would the tests catch the bugs you found? Naming, structure. Style only if the linter can't catch it — and then as a nit.

### How to write each comment

Use a label so the author knows what's blocking — the **Conventional Comments** style is widely recognised:

| Label | Meaning |
|---|---|
| `issue (blocking):` | Must change before merge — correctness, security, data loss |
| `suggestion:` | Better way; author decides |
| `question:` | You don't understand something yet — ask, don't accuse |
| `nitpick:` | Cosmetic; never blocks |
| `praise:` | Something done well — say it, it calibrates the rest |

Each blocking comment has three parts: **what you see → why it matters (the concrete failure) → what to do instead**, ideally with code. "This could be a problem" is not a review comment; "Two concurrent requests both pass this check and the payment is refunded twice — lock the row with `with_for_update()` or make the update conditional" is.

### Time management in a 30–45 minute round

Spend the first five minutes understanding, the next twenty finding problems in the five-pass order, and the last five to ten **prioritising and summarising**. End with a verdict, the way you would on a real PR: *"Request changes — four blocking issues, all about money moving incorrectly; the endpoint shape and the naming are good."*

---

## 10. Worked example — review this PR

Set a timer for **25 minutes** and write your comments before opening the answer key.

> **PR #214 — Add partial refunds**
>
> Merchants asked for partial refunds. This adds `POST /payments/{payment_id}/refunds`, checks that we don't refund more than the payment, calls the acquirer and stores the refund. Tested manually against the acquirer sandbox. No migration needed — the `refunds` table already exists.

```python
# app/api/refunds.py
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.acquirer import acquirer_client
from app.auth import current_merchant
from app.db import get_session
from app.models import Payment, Refund

log = logging.getLogger(__name__)
router = APIRouter()


class RefundIn(BaseModel):
    amount: float
    reason: str | None = None


@router.post("/payments/{payment_id}/refunds")
def create_refund(
    payment_id: int,
    body: RefundIn,
    merchant=Depends(current_merchant),
    db: Session = Depends(get_session),
):
    payment = db.execute(select(Payment).where(Payment.id == payment_id)).scalar_one()

    already_refunded = sum(r.amount for r in payment.refunds)
    if already_refunded + body.amount > payment.amount:
        raise HTTPException(400, "Refund exceeds payment amount")

    log.info(f"Refunding {body.amount} on card {payment.card_number}")

    try:
        result = acquirer_client.refund(payment.acquirer_ref, body.amount)
    except Exception:
        raise HTTPException(500, "Acquirer error")

    refund = Refund(
        payment_id=payment.id,
        amount=body.amount,
        acquirer_ref=result["id"],
        status="succeeded",
    )
    db.add(refund)
    payment.status = "refunded"
    db.commit()
    return refund
```

<details markdown="1">
<summary><strong>Answer key — open after your 25 minutes</strong></summary>

**Blocking — money or security (a strong review finds at least five of these eight):**

1. **No authorization on the lookup (BOLA).** `merchant` is resolved and never used: any merchant can refund any payment by changing the id. Scope the query: `.where(Payment.id == payment_id, Payment.merchant_id == merchant.id)`, and answer **404**, not 403, so ids of other merchants can't be probed. Sequential integer ids make it worse — they're trivially enumerable.
2. **Check-then-act race → over-refund.** Two concurrent requests both read `already_refunded`, both pass the check, both refund. Lock the payment row (`select(...).with_for_update()`) for the check, or keep a `refunded_minor` column and make the update conditional: `UPDATE payments SET refunded_minor = refunded_minor + :amt WHERE id = :id AND refunded_minor + :amt <= captured_minor RETURNING id` — zero rows means the refund would exceed the limit.
3. **Client retries refund twice.** There's no idempotency key. A client whose request timed out retries and creates a second refund. Require an `Idempotency-Key` header, store it with a unique constraint per merchant, and replay the first response.
4. **Timeout = unknown outcome, treated as failure.** No timeout is set on the acquirer call, and *any* exception becomes a 500 with nothing recorded — but if the timeout happened after the acquirer processed the refund, money has moved and you have no record, and the merchant's retry refunds again. Record the refund as `pending` first (short transaction), call the acquirer **outside** any transaction with a timeout and your refund id as its idempotency key, and on timeout mark it `unknown` for a resolver to query later. Same three-step shape as the capture use case in `week5_architecture/03_hexagonal_clean_onion.md`.
5. **`float` money, and no positivity check.** `0.1 + 0.2 != 0.3`; refunds accumulate rounding errors and comparisons against the limit become unreliable. And `-50.0` passes validation — a negative refund. Use `amount_minor: int = Field(gt=0)` (rappen) and take the currency from the payment.
6. **Card number in the logs.** Logging `payment.card_number` puts the PAN into every log pipeline and every place logs are shipped — a PCI DSS violation, and logs are read by far more people than the database. Log the payment id and, at most, the last four digits. (And ask why the payments table holds a PAN at all — it should hold a token.)
7. **Wrong state after a partial refund.** `payment.status = "refunded"` after refunding CHF 5 of CHF 100 marks the whole payment refunded; the next partial refund, reporting and reconciliation all break. The state is `partially_refunded` until the refunded total equals the captured amount — and state changes belong in the domain (`payment.refund(...)`), not assigned in a route.
8. **Wrong base and no state check.** The limit is `payment.amount` (the authorized amount) instead of the **captured** amount, and nothing checks the payment's state: refunding an authorization that was never captured, or a voided payment, must be rejected (an uncaptured authorization is voided or reversed, not refunded).

**Should fix:**

9. `scalar_one()` raises `NoResultFound` for an unknown id → a 500 instead of a 404. Use `scalar_one_or_none()` and raise a not-found error.
10. Status codes and contract: a business-rule violation is **409** (or 422) with a machine-readable error code, not a bare 400; creation should return **201**; and returning the ORM object without a `response_model` either fails to serialise or leaks fields — define a `RefundOut` schema.
11. No ledger postings and no event. A refund must write balanced ledger entries and emit a `refund.succeeded` event (outbox, in the same transaction) so webhooks and reconciliation see it.
12. "Tested manually" — ask for tests that would have caught 1–8: another merchant gets 404; over-refund rejected; two concurrent refunds → one succeeds; same idempotency key → same refund; acquirer timeout → `unknown`, not `failed`.

**Nits:**

13. f-string in a log call → use structured logging (`log.info("refund_requested", extra={"payment_id": ..., "amount_minor": ...})`); `reason` is accepted and then dropped.
14. Business logic in the route (fat controller) and a module-level `acquirer_client` — move the flow into a `RefundService` with the client injected, so it's unit-testable with a fake.

**Praise worth writing:** the endpoint shape (`POST /payments/{id}/refunds`) is the right resource design, and the feature is small and focused.

**Example summary comment:** *"Request changes. The resource design is right and the feature is needed. Five blocking issues, all about money moving incorrectly: authorization on the lookup (1), concurrent over-refund (2), client retries (3), the acquirer timeout (4) and float amounts (5). Plus the PAN in the logs (6), which I'd fix today regardless of this PR. Happy to pair on the pending → call → complete flow — it's the same pattern as captures."*

**Score yourself:** blocking issues found × 10, minus 5 for every nit you listed *before* the blocking issues. 50+ is a pass; 70+ is what a senior payments interviewer hopes to hear.

</details>

---

## 11. Pair programming and debugging rounds — the short version

**Pairing on their code:** run the tests first; read the test names before the implementation; find the entry point and follow one request; ask about conventions before introducing your own; narrate; make the smallest change that passes a new test; ask "would you like me to refactor this, or keep the change minimal?" before refactoring.

**Debugging round:** reproduce → read the whole error and trace → form one hypothesis and say it → test it with the cheapest experiment (a print, a breakpoint, `git bisect` on history) → fix → add the regression test → explain the root cause in one sentence. The method is what's scored; `foundations/` and the Python week give you the tools.

---

```quiz
Q: A take-home brief says "about 4 hours". You've spent 4 hours and the concurrency test isn't finished. What's the best move?
- [ ] Keep going until everything is done — quality is what counts
- [x] Stop at a green state, describe the missing test and how you'd write it in the README, and report the time honestly
- [ ] Remove the concurrency test and don't mention it
> The time-box is part of the assessment. A green, honest submission with a clear "with more time" section beats an over-time one, and hiding a gap is worse than naming it.
```

```quiz
Q: In a code-review round you have found three style issues and one place where two concurrent requests can both pass a balance check. How do you present them?
- [ ] In the order you found them, so the reviewer sees your process
- [x] The race first as a blocking issue with its failure scenario and a fix, the style points last as nits
- [ ] Only the style issues — races are speculative without a load test
> Prioritising is what's being scored. Lead with what moves money incorrectly, explain the concrete failure, propose the fix, and label cosmetic points as non-blocking.
```

```quiz
Q: The acquirer call in a refund endpoint times out. Which handling is correct?
- [ ] Return 500 and record nothing — the client can retry
- [ ] Mark the refund failed so the merchant knows it didn't happen
- [x] Mark the refund unknown, return a pending response, and let a resolver query the acquirer using the refund's idempotency key
> A timeout says nothing about whether the acquirer processed the refund. Treating it as failure, or recording nothing, leads to double refunds on retry. Unknown + resolver is the only state that matches reality.
```

---

## Self-check

1. What three lists do you write in the first 20 minutes of a take-home, and what happens to them afterwards?
2. Recite the six blocks of the 4-hour time-box. Which two are never skipped, and why?
3. When is SQLite the wrong choice for a take-home, even though it's simpler?
4. What sections does your README have, and which one do reviewers increasingly ask about?
5. Name the five steps of the live-extension protocol.
6. What are the five review passes, in order? Why does style come last?
7. What three parts does a blocking review comment have? Write one for the BOLA issue in §10 from memory.
8. From the PR in §10, name the eight blocking issues without looking.
