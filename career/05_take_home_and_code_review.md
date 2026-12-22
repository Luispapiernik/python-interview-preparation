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
| **Code-review round** | A pull request (PR, a proposed change), usually with planted problems, 30–45 min, out loud or written | Finding what matters first (money, concurrency, security), explaining impact, tone | A list of 20 style nits and no bug. Vague comments ("this looks off"). Harsh tone. |
| **Debugging round** | A failing test or a misbehaving service | Hypothesis-driven method, reading traces, minimal reproduction | Random edits until it passes. |

The take-home and the review round are the two formats where a senior's advantage is largest: speed at puzzles can be trained in weeks, but judgement comes from experience. Prepare to show it on purpose.

**Find out which format you'll get.** Ask the recruiter as soon as the round is booked: *"So that I can prepare well: what's the format of the technical round, how long is it, who will be there, and may I use my own editor and an AI assistant?"* It's a normal question, and most companies answer it in detail.

**Worked examples in this chapter:** a complete two-hour take-home (§12), a live extension of it (§8), a pull request to review (§10), and a debugging exercise (§11). Each has its solution in a closed block. Try before you open it.

---

## 2. The take-home: the first 20 minutes decide the next four hours

### 2.1 Three lists

**Read the brief twice, then write three lists** in a scratch file (it becomes part of your README later):

1. **Explicit requirements:** every verb in the brief: "create", "list", "must not", "should handle".
2. **Implicit requirements:** what the domain demands even if the brief doesn't say it. In payments: money as integer minor units (rappen, cents) or `Decimal`, with a currency; amounts strictly positive; state transitions that can't be skipped; idempotent creation, so that a retry doesn't create a second object; what happens when two requests arrive at once.
3. **Ambiguities:** anything you'd ask a product owner. "Can a payout include several currencies?" "Is the merchant ID in the URL or the token?"

A *payout* is money that a payment company sends to a merchant's bank account. The examples in this chapter use a small payouts service.

**Ask early, once.** If the brief invites questions, send one email with all of them in the first hour, and keep working on the parts that don't depend on the answers. Propose an answer to each, so that a "yes" is enough:

```text
Hello [name],
two questions about the assignment. If I don't hear from you, I'll go with my proposal.
1. Can a merchant have balances in several currencies? My proposal: one currency per merchant.
2. Should a failed payout return the money automatically? My proposal: yes.
Kind regards, Luis
```

If the brief doesn't invite questions, don't wait: choose the most reasonable interpretation and **write it down as an assumption**. An explicit assumption is a design decision; a silent one looks like a misunderstanding.

### 2.2 Scope with MoSCoW

MoSCoW is a way to sort work into four groups: must, should, could, won't. Do it before writing code:

| | Meaning | Example (payouts brief) |
|---|---|---|
| **Must** | The brief fails without it | Create a payout, list payouts, balance can't go negative |
| **Should** | What a senior adds because the domain needs it | Idempotency key on create, a test for the concurrent double payout |
| **Could** | Nice, only if time remains | Pagination with cursors, OpenAPI examples |
| **Won't (this time)** | Named in the README under "with more time" | Auth, rate limiting, a real bank adapter |

**How to judge your list:** the Musts together take at most 60 % of the time. If they take more, you've put a Should among them, or you've chosen a design that's too large.

### 2.3 Boring technology, and the database question

Use the stack the company uses if you know it (their job ad tells you: Django or FastAPI, Postgres). A take-home isn't the place to learn a framework.

Choose the database deliberately. SQLite is a database in a single file: nothing to install, fine for a CRUD brief (create, read, update, delete). But it allows only one writer at a time and has no row locks, so `SELECT … FOR UPDATE` doesn't exist there. If your solution depends on row locks, or if you want the concurrency test to show how the service behaves in production, use Postgres in `docker compose`. A test that passes on SQLite says little about two transactions that really run in parallel. (§12 shows a case where SQLite is a reasonable choice, and how to say so.)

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

A **walking skeleton** is the thinnest version in which all parts are connected: a request goes through the API to the database and back, even if it does almost nothing. It comes first because connection problems (Docker, ports, migrations) are unpredictable. You want to meet them in the first hour, not in the last.

For a 2-hour brief, halve each block. **Never skip the last two blocks:** a submission that fails at `docker compose up` may be rejected without anyone reading your domain model.

**The fresh-clone check**, as commands:

```bash
git status --short                      # prints nothing if everything is committed
git clone . /tmp/fresh && cd /tmp/fresh # a copy that contains only what is in Git
make up && make test                    # exactly the commands of your README, nothing else
```

It finds the typical faults: a file you forgot to commit, a package that exists only on your machine, an environment variable that is set only in your shell. Stop the containers of your working copy first (`docker compose down`), or their ports collide.

**Respect the time-box.** Reviewers compare submissions made with similar effort. Twenty hours on a 4-hour brief looks like poor judgement, or makes the comparison meaningless. If you go over, say so in the README, with how long you spent and on what. Many companies ask, so answer honestly.

**When you're behind schedule,** cut from the bottom of the MoSCoW list, never from the tests of the Musts. At 2:20 with an unfinished core: drop the Coulds, reduce the edges to one validation test and one conflict test, and name what's missing in the README.

**Commit like you work in a team.** Small commits with meaningful messages ("Add Payout aggregate with balance invariant", "Reject duplicate idempotency keys"). Some reviewers read the history, and a single 2,000-line "initial commit" hides your process.

**Respect confidentiality.** Many companies ask you not to publish their brief. Use a private repository and share access, or submit the archive the way they ask.

---

## 4. Right-sized architecture

You know hexagonal architecture well; a take-home is where you show you also know **when to stop**. The rule: **the structure should be explainable in 30 seconds, and every layer should earn its place through a test.**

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

The 30-second explanation: "The domain has the rules and imports nothing. The service runs one use case in one transaction. The repository has the SQL, and the API only translates between HTTP and the service. Dependencies point towards the domain."

This is enough. No interface for a single adapter, no event bus, no CQRS (separate models for reading and writing). **Mention** in the README how it would grow: "the repository is the place where an interface would go once there's a second storage backend". That sentence shows the architecture knowledge without the cost.

**The test for each layer:** if you deleted this file and moved its code up, would a test become harder to write, or would two reasons to change get mixed? If neither, remove the layer.

---

## 5. Tests that impress without eating the time-box

- **Domain unit tests first, and most of them.** They're fast, and they test what reviewers care about: can money be lost? Name them as behaviours: `test_payout_cannot_exceed_available_balance`, `test_failed_payout_returns_funds`.
- **A handful of API tests** through FastAPI's `TestClient`, which calls the application without a network (Django has its own test client): the happy path, a validation error (422, the input has the wrong form), a business-rule conflict (409, the input is fine but the state forbids it), not found (404).
- **One concurrency or idempotency test** if the domain has money in it. Few submissions have one, and it proves that you understand the problem:

```python
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest

from payouts.domain.payout import InsufficientFunds, Money
from payouts.service import PayoutService


@pytest.mark.parametrize("attempt", range(50))      # a race needs repetitions to show up
def test_two_concurrent_payouts_cannot_overdraw(
    service: PayoutService, merchant_id: str, attempt: int
) -> None:
    # available balance is 100_00 rappen; each payout asks for 80_00 — exactly one may succeed
    def pay(_: int) -> str:
        try:
            service.create_payout(merchant_id, Money(80_00, "CHF"), idempotency_key=str(uuid4()))
            return "ok"
        except InsufficientFunds:
            return "rejected"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = sorted(pool.map(pay, range(2)))

    assert results == ["ok", "rejected"]
```

`service` and `merchant_id` are *fixtures*: functions that pytest runs before each test to prepare a service and a new merchant with a balance of 100 francs. `80_00` is the number 8000; the underscore marks where the francs end. `pool.map` starts `pay` twice in two threads and collects both results.

Each `service.create_payout` call must open its own session and transaction, so that the two threads really compete for the row. **Run the test once against the version without the row lock and watch it fail.** A race test that never failed proves nothing: perhaps the two calls never overlapped. That failing run is worth a sentence in the README. A smaller version that runs without Postgres is in §12.

- **Determinism:** pass the current time in as a parameter instead of calling `datetime.now()` in the domain, no sleeps, no network. A flaky test in a take-home is worse than a missing one.
- **One property-based test** if it's natural. Such a test states a rule and lets a library (Hypothesis) try hundreds of random inputs. The classic: splitting an amount into instalments always sums to the total (`week4_architecture/03_testing.md`).
- **Don't chase coverage numbers.** Mention coverage only if it's high *and* the risky paths are the covered ones.

---

## 6. The README that does half the work

Reviewers often read the README first and decide how charitably to read the code. Use this template, and replace every number and decision with yours:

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
About 4 h 20 min (20 min over, on the concurrency test).

## AI assistance
Used for: <what, if the company's policy allows it — e.g. "drafting the Makefile and test fixtures">. I reviewed, ran and can explain every line.
~~~

**What each part does for you:**

- *Run it* comes first, because the reviewer's first action is to run it. Three commands at most.
- *Design in five bullets* tells them what to look at. Name the place of the most important rule.
- *Decisions* need a real alternative and a real reason. "FastAPI, because it's modern" isn't one.
- *Assumptions* are your answers to the list of ambiguities from §2.
- *With more time* is in priority order, and the first point is the biggest risk, not the easiest task. It shows that you know what's missing.
- *Time spent* is honest.

**How to judge it:** a person who hasn't seen the brief can run the service and name your two main decisions after two minutes.

**The last section** exists because many companies now allow AI assistants in take-homes but expect disclosure and full ownership. **Follow the company's stated policy.** If it's silent, ask. In the follow-up interview they'll point at single lines and ask why. `tooling/14_ai_in_the_backend_role.md` covers how to talk about your workflow.

---

## 7. What reviewers grade

A *rubric* is the reviewer's scoring table. They differ, but most look like this:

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

**Score yourself before you submit:** 0, 1 or 2 points per row, so 16 in total. 0 means that something from the right column is true. 2 means that you could show a reviewer the line that proves the middle column. Any 0 in the first three rows is a reason to stop polishing and repair it. With 12 or more, submit. Between 8 and 11, use the remaining time for the weakest row.

---

## 8. The follow-up: walk through it, then extend it live

### 8.1 The call

Most take-homes are followed by a 45–60 minute call. The usual agenda: **you present** (5–10 min), **they question choices** (15 min), **they ask for a change** (20–30 min), then your questions.

**The day before:** re-read your own code from start to end. Write down the three weaknesses you'd fix first, and say them before they find them, because it's a strong signal of judgement. Have the repo running locally with the tests green. Prepare a 3-minute walkthrough that follows one request from the route to the database.

The walkthrough has a fixed shape: "The service does X. A request to create a payout enters here. The route parses it and calls the service. The service locks the merchant row, asks the domain whether the balance allows it, and stores the payout with its key. The rule that matters is this method. This test shows two requests at once. What I'd improve first is ____."

**"Why did you…?"** has a three-part answer: the reason, the alternative, and when you'd change your mind. "A row lock, because one merchant rarely has parallel payouts and it's easy to reason about. The alternative is a version column with a retry. I'd change it if one merchant created many payouts per second."

**Change requests you should expect for a payments brief:** partial refunds or partial payouts; idempotency if you didn't add it; "two requests at the same time"; pagination; "what if the bank call times out?"; "how would this handle 1,000 requests per second?"; "how would you deploy and monitor it?".

### 8.2 The live-extension protocol

Say each step out loud:

1. **Restate** the change in your own words.
2. **Ask one clarifying question.** There is always one ("Partial refunds: can there be several, and is the limit the captured amount?").
3. **Say the plan**, starting with the test you'll write first.
4. **Small steps**, running the tests after each one.
5. **Summarise**: what changed, what you'd still do, what risk remains.

If you get stuck, say which hypothesis you're testing. They can't score silence.

### 8.3 Try it: a change to the gift-card service

Read §12 first; it has the code of a small gift-card service. The interviewer says: *"A customer returns the goods. Put the money back on the card."* Take 15 minutes: say the five steps out loud and write the code.

<details markdown="1">
<summary><strong>A model run</strong></summary>

**1. Restate.** "A redemption took money from the card. Now I need to undo one specific redemption, so the amount is on the card again."

**2. Ask.** "Is it always the whole redemption, or can part of the goods come back? And what if the card has expired in the meantime?" Say they answer: "Whole redemption only. Put it back on the card even if it has expired."

**3. Plan.** "The risk is that the till repeats the request, and the customer gets the money twice. So I'll write the test first: cancelling twice returns the money once. I need to remember that a redemption was cancelled, so I'll add a column. The change of that column and the balance go into one transaction."

**4. Small steps.** The test:

```python
def test_cancelling_twice_returns_the_money_once(cards: GiftCards) -> None:
    code = cards.issue(100_00, now=NOW)
    cards.redeem(code, 30_00, key="k1", now=NOW)
    cards.cancel("k1")
    cards.cancel("k1")
    assert cards.balance(code) == 100_00
```

The table `redemptions` gets the column `cancelled INTEGER NOT NULL DEFAULT 0`, the `INSERT` gets a fifth value `0`, and the class gets this method:

```python
def cancel(self, key: str) -> None:
    """Put the money of one redemption back on the card. Safe to repeat."""
    with self._transaction():
        row = self._db.execute(
            """UPDATE redemptions SET cancelled = 1 WHERE key = ? AND cancelled = 0
               RETURNING code, amount_minor""",
            (key,),
        ).fetchone()
        if row is not None:
            self._db.execute(
                "UPDATE cards SET balance_minor = balance_minor + ? WHERE code = ?", (row[1], row[0])
            )
```

The condition `cancelled = 0` does the work: the second call changes no row, gets no row back, and adds nothing. All seven tests pass.

**5. Summarise.** "A redemption can be cancelled once, and repeating is safe. Two things are open. An unknown key is silently ignored at the moment, and I'd rather raise an error. And existing databases need a migration for the new column, because `CREATE TABLE IF NOT EXISTS` doesn't change an existing table."

**What makes it good:** the question had consequences for the design; the risk was named before the code; and the summary contains two weaknesses that the interviewer didn't have to find.

</details>

---

## 9. The code-review round

### 9.1 The method: five passes, in priority order

1. **Intent and blast radius (first 3–5 minutes).** Read the PR description and the test names before the code. What should this change do? What does it touch: money, login, the database schema, a public API? The *blast radius* is what can break if the change is wrong.
2. **Correctness and data.** State transitions, invariants (rules that must always hold), transactions, concurrency (a check followed by an action without a lock), idempotency (what happens on a retry?), error paths and partial failure (what if the external call times out *after* doing the work?), money types.
3. **Security.** Authorization on every object lookup (BOLA, broken object level authorization: a user reads or changes somebody else's object by changing the ID; `week7_security_design/01_owasp_web_security.md`), input validation, injection, secrets, personal and card data in logs.
4. **Operability and design.** Timeouts and retries on outgoing calls, logging and metrics, N+1 queries (one query per row of a list) and missing indexes, unbounded queries, backwards compatibility of the API and the migration, business logic in the right layer.
5. **Tests and readability.** Would the tests catch the bugs you found? Naming, structure. Style only if the linter can't catch it, and then as a nit (a tiny remark).

Why this order? The time is limited, and the damage falls from pass to pass. A duplicate refund costs money today. A bad name costs a minute next month.

### 9.2 How to write each comment

Use a label so the author knows what's blocking. The **Conventional Comments** style is widely recognised:

| Label | Meaning | Example |
|---|---|---|
| `issue (blocking):` | Must change before merge: correctness, security, data loss | "Two requests at once both pass this check, so the payout is created twice. Lock the merchant row with `with_for_update()`." |
| `suggestion:` | A better way; the author decides | "`Decimal` parsing could move into `Money.parse()`, then the CSV import can use it too." |
| `question:` | You don't understand something yet; ask, don't accuse | "Can `settled_at` be null here? If yes, the sort in line 40 fails." |
| `nitpick:` | Cosmetic; never blocks | "`data` → `payout_row`?" |
| `praise:` | Something done well; it helps the author to repeat it | "Good that the test uses two real connections." |

Each blocking comment has three parts: **what you see → why it matters (the concrete failure) → what to do instead**, ideally with code. "This could be a problem" isn't a review comment. "Two concurrent requests both pass this check and the payment is refunded twice; lock the row with `with_for_update()` or make the update conditional" is.

**Exercise (5 minutes).** Rewrite these four comments: (a) "Why no index???" (b) "Catching Exception is bad practice." (c) "This is not how we do it." (d) "Did you think about retries?"

<details markdown="1">
<summary><strong>Possible rewrites</strong></summary>

(a) `issue (blocking):` "This filters `payouts` by `merchant_id`, which has no index. With a few million rows each page load reads the whole table. Please add an index on `(merchant_id, created_at)` in this migration."

(b) `issue (blocking):` "`except Exception` also catches programming errors such as a `TypeError`, and returns 'declined' for them. The customer sees a decline and we see nothing. Catch the client's timeout and connection errors, and let the rest go to the error handler."

(c) `suggestion:` "The other handlers validate with a Pydantic model instead of reading `request.json()`. The same here would give us the 422 responses for free. See `create_payment` for an example."

(d) `question:` "What happens if the client times out and sends this request again? As I read it, a second payout is created. If so, we need an idempotency key before merging."

The pattern: name the concrete failure, offer the way out, and leave the person out of it.

</details>

### 9.3 Time management in a 30–45 minute round

Spend the first five minutes understanding, the next twenty finding problems in the five-pass order, and the last five to ten **prioritising and summarising**. Talk while you read: "I see a check here and a write there. I'm looking for a lock between them. There isn't one."

End with a verdict, the way you would on a real PR: *"Request changes. Four blocking issues, all about money moving incorrectly. The endpoint shape and the naming are good."*

---

## 10. Worked example — review this PR

Set a timer for **25 minutes** and write your comments before opening the answer key.

What you need to know about the code: it's a FastAPI route with SQLAlchemy. `Depends(current_merchant)` resolves the merchant who sent the request. `db.execute(select(...))` runs a query, and `scalar_one()` returns the single result or raises an exception. The *acquirer* is the bank side that moves the card money. A payment is first *authorized* (amount reserved) and later *captured* (charged), possibly for less.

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
4. **Timeout = unknown outcome, treated as failure.** No timeout is set on the acquirer call, and *any* exception becomes a 500 with nothing recorded — but if the timeout happened after the acquirer processed the refund, money has moved and you have no record, and the merchant's retry refunds again. Record the refund as `pending` first (short transaction), call the acquirer **outside** any transaction with a timeout and your refund id as its idempotency key, and on timeout mark it `unknown` for a resolver to query later. The current code also keeps a database connection occupied during the call, so a slow acquirer can exhaust the connection pool. The same three-step shape is in `week5_architecture/03_hexagonal_clean_onion.md` §3.6.
5. **`float` money, and no positivity check.** `0.1 + 0.2 != 0.3`; refunds accumulate rounding errors and comparisons against the limit become unreliable. And `-50.0` passes validation — a negative refund. Use `amount_minor: int = Field(gt=0)` (rappen) and take the currency from the payment.
6. **Card number in the logs.** Logging `payment.card_number` puts the PAN into every log pipeline and every place logs are shipped — a PCI DSS violation, and logs are read by far more people than the database. PAN is the primary account number, the full card number, and PCI DSS is the card industry's security standard. Log the payment id and, at most, the last four digits. (And ask why the payments table holds a PAN at all — it should hold a token.)
7. **Wrong state after a partial refund.** `payment.status = "refunded"` after refunding CHF 5 of CHF 100 marks the whole payment refunded; the next partial refund, reporting and reconciliation all break. The state is `partially_refunded` until the refunded total equals the captured amount — and state changes belong in the domain (`payment.refund(...)`), not assigned in a route.
8. **Wrong base and no state check.** The limit is `payment.amount` (the authorized amount) instead of the **captured** amount, and nothing checks the payment's state: refunding an authorization that was never captured, or a voided payment, must be rejected (an uncaptured authorization is voided or reversed, not refunded).

**Should fix:**

9. `scalar_one()` raises `NoResultFound` for an unknown id → a 500 instead of a 404. Use `scalar_one_or_none()` and raise a not-found error.
10. Status codes and contract: a business-rule violation is **409** (or 422) with a machine-readable error code, not a bare 400; creation should return **201**; and returning the ORM object without a `response_model` either fails to serialise or leaks fields — define a `RefundOut` schema.
11. No ledger postings and no event. A refund must write balanced ledger entries and emit a `refund.succeeded` event (through an outbox, a table written in the same transaction and published afterwards) so webhooks and reconciliation see it.
12. "Tested manually" — ask for tests that would have caught 1–8: another merchant gets 404; over-refund rejected; two concurrent refunds → one succeeds; same idempotency key → same refund; acquirer timeout → `unknown`, not `failed`.

**Nits:**

13. f-string in a log call → use structured logging (`log.info("refund_requested", extra={"payment_id": ..., "amount_minor": ...})`); `reason` is accepted and then dropped.
14. Business logic in the route (fat controller) and a module-level `acquirer_client` — move the flow into a `RefundService` with the client injected, so it's unit-testable with a fake.

**Praise worth writing:** the endpoint shape (`POST /payments/{id}/refunds`) is the right resource design, and the feature is small and focused.

**Example summary comment:** *"Request changes. The resource design is right and the feature is needed. Five blocking issues, all about money moving incorrectly: authorization on the lookup (1), concurrent over-refund (2), client retries (3), the acquirer timeout (4) and float amounts (5). Plus the PAN in the logs (6), which I'd fix today regardless of this PR. Happy to pair on the pending → call → complete flow — it's the same pattern as captures."*

**Score yourself:** blocking issues found × 10, minus 5 for every nit you listed *before* the blocking issues. 50+ is a pass; 70+ is what a senior payments interviewer hopes to hear. If you missed one, find the pass of §9.1 that should have caught it, and start with this pass in your next review.

**The corrected flow.** This is the core of a fixed version, for issues 1–5, 7 and 8. It's illustrative: it needs PostgreSQL and the models to run.

```python
class RefundService:
    def __init__(self, sessions: sessionmaker[Session], acquirer: Acquirer) -> None:
        self._sessions = sessions        # created with expire_on_commit=False
        self._acquirer = acquirer

    def refund(self, merchant_id: int, payment_id: int, amount_minor: int, key: str) -> Refund:
        # 1. Short transaction: check the rules and store the intention
        with self._sessions.begin() as db:
            payment = db.scalar(
                select(Payment)
                .where(Payment.id == payment_id, Payment.merchant_id == merchant_id)
                .with_for_update()
            )
            if payment is None:
                raise PaymentNotFound(payment_id)
            existing = db.scalar(
                select(Refund).where(Refund.payment_id == payment_id, Refund.idempotency_key == key)
            )
            if existing is not None:
                if existing.amount_minor != amount_minor:
                    raise KeyReused(key)
                return existing
            refund = payment.begin_refund(amount_minor, key)
            db.add(refund)
            db.flush()                   # sends the INSERT, so refund.id exists

        # 2. The external call, with no transaction open
        outcome = self._acquirer.refund(
            payment.acquirer_ref, amount_minor, key=f"refund-{refund.id}", timeout_s=10
        )

        # 3. Short transaction: record the answer
        with self._sessions.begin() as db:
            payment = db.get_one(Payment, payment_id, with_for_update=True)
            return payment.finish_refund(refund.id, outcome)
```

Read it with the issues in mind. The query contains the merchant (1). The row lock makes a second request for this payment wait until the first has stored its refund, so the limit is checked against the true sum (2), and a retry finds the existing refund (3). A unique constraint on `(payment_id, idempotency_key)` is the safety net. (Unique per merchant works too; then the lookup must also use the merchant.) The intention is stored before the call, and `outcome` is one of *succeeded*, *declined* or *unknown*; the acquirer client turns a timeout into *unknown* (4). Amounts are integers (5). `begin_refund()` is in the domain. It rejects a payment that isn't captured and any amount above captured minus refunded, where pending and unknown refunds count as refunded (8). `finish_refund()` sets `partially_refunded` or `refunded` (7), and releases the amount if the acquirer declined.

</details>

---

## 11. Pair programming and debugging rounds — the short version

### 11.1 Pairing on their code

You get an unfamiliar codebase, a task and a partner. In this order:

1. **Run the tests.** Now you know whether the setup works, and what "green" looks like.
2. **Read the test names, then the entry point.** Follow one request from the route to the database. Say what you understand: "So the handler validates, and the service decides."
3. **Ask about conventions** before you introduce your own: "I see that errors are returned as values here, not raised. Should I follow that?"
4. **Write a failing test, then the smallest change** that makes it pass.
5. **Ask before refactoring:** "This function now has two jobs. Shall I split it, or keep the change minimal?"

Think of your partner as a colleague and not as an examiner. "I'm not sure how this library treats null. I'd look it up, or do you know?" is a good sentence.

### 11.2 The debugging method

Reproduce → read the whole error and trace → form **one** hypothesis and say it → test it with the cheapest experiment (a print, a breakpoint, a smaller input) → fix → add a test that would have caught it → explain the root cause in one sentence.

Read a Python traceback from the bottom: the last line has the exception, and the lines above it show the calls that led there. If the bug is new and the history is available, `git bisect` finds the commit that introduced it by binary search: `git bisect start`, `git bisect bad` for the current state, `git bisect good <old commit>`, then test each version that Git checks out and mark it good or bad. With 1,000 commits that's about 10 steps.

The method is what's scored. A wrong hypothesis that you tested quickly is a good step.

### 11.3 Exercise: the missing payout

A merchant says: "One of my payouts isn't in the list. When I choose 100 rows per page, I see it." Set a timer for 10 minutes. Find the cause and fix it. The program runs as it is:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class Payout:
    id: int
    created_at: str


def page(payouts: list[Payout], limit: int, before: str | None = None) -> list[Payout]:
    """Newest first. Pass the created_at of the last row to get the next page."""
    rows = sorted(payouts, key=lambda p: p.created_at, reverse=True)
    if before is not None:
        rows = [p for p in rows if p.created_at < before]
    return rows[:limit]


def all_ids(payouts: list[Payout], limit: int) -> list[int]:
    ids: list[int] = []
    before: str | None = None
    while batch := page(payouts, limit, before):
        ids += [p.id for p in batch]
        before = batch[-1].created_at
    return ids


payouts = [
    Payout(1, "2026-12-01T10:00:00"),
    Payout(2, "2026-12-01T10:00:05"),
    Payout(3, "2026-12-01T10:00:05"),
    Payout(4, "2026-12-01T10:00:09"),
]
print(all_ids(payouts, limit=10))
print(all_ids(payouts, limit=2))
```

```text
[4, 2, 3, 1]
[4, 2, 1]
```

<details markdown="1">
<summary><strong>Solution, told the way you'd say it</strong></summary>

**Reproduce.** "With ten rows per page all four are there. With two, number 3 is missing. So the data is fine, and the problem is at the border between two pages."

**Hypothesis.** "What's special about 3? It has the same time as 2, and 2 is the last row of page one. The next page asks for rows *before* that time, so a row with exactly the same time is skipped."

**Cheapest experiment.** "I change the time of 3 by one second. If it appears, the hypothesis is right." It appears.

**Why not `<=`?** "Then 2 appears on both pages, and if a whole page has the same time, the list never ends."

**Fix.** "The cursor must identify one row exactly. So I sort by time *and* ID, and use both as the cursor":

```python
Cursor = tuple[str, int]


def page(payouts: list[Payout], limit: int, before: Cursor | None = None) -> list[Payout]:
    rows = sorted(payouts, key=lambda p: (p.created_at, p.id), reverse=True)
    if before is not None:
        rows = [p for p in rows if (p.created_at, p.id) < before]
    return rows[:limit]
```

The caller passes `(batch[-1].created_at, batch[-1].id)` and gets `[4, 3, 2, 1]` for both page sizes. In PostgreSQL the same condition is `WHERE (created_at, id) < (:t, :id) ORDER BY created_at DESC, id DESC`, with an index on `(created_at, id)`.

**Regression test.** "Pages of every size from 1 to 5 must together return each ID exactly once, with data that contains equal times."

**Root cause in one sentence.** "The cursor was a column that isn't unique, so rows with the same value as the last one were skipped."

</details>

---

## 12. Worked example: a two-hour take-home, from brief to submission

The rehearsal in `practice/U11_interview_formats.md` (P11.1) is the four-hour payouts brief. This is a smaller one, solved completely, so that you know what "finished" looks like before you try.

### 12.1 The brief

> **Gift cards.** Our shops sell gift cards. Write the core of a gift-card service in Python: issue a card with an amount, redeem part or all of it at the till, and show the balance. Cards are valid for 24 months. Tills sometimes lose the network and repeat a request. No HTTP API is needed. Please include tests. About two hours.

Take 10 minutes and a sheet of paper. Write the three lists and the MoSCoW table from §2. Then compare.

<details markdown="1">
<summary><strong>The three lists and the scope</strong></summary>

**Explicit:** issue; redeem partly or completely; show the balance; valid for 24 months; repeated requests.

**Implicit:** integers for money; positive amounts only; the balance never goes below zero, also with two tills at once; a repeated request redeems once; card codes that can't be guessed, because the code *is* the money; the time is passed in, so that expiry can be tested.

**Ambiguities, with my assumptions:** Does "24 months" mean calendar months or days? I take 730 days. Is a card valid on its last instant? It's invalid from the moment of expiry. Which currency? One currency, not stored. Can a redemption be undone? Not requested, so I name it in the README.

| | |
|---|---|
| **Must** | Issue, redeem, balance, expiry, no negative balance, repeat-safe redemption |
| **Should** | A test with two tills at the same time; distinct errors for unknown, expired and insufficient |
| **Could** | A list of all redemptions |
| **Won't** | HTTP API, cancelling, several currencies, reports |

The sentence about lost networks is the heart of this brief. It says "idempotency" without using the word. A submission that ignores it has missed the point.

**The database:** SQLite, because the brief wants a core without infrastructure, and the reviewer can run it at once. The safety against two tills comes from one conditional `UPDATE`, which works the same in Postgres. The README says so.

</details>

### 12.2 The code

Try it yourself first: 60 minutes for code and tests. The solution uses only the standard library, plus pytest for the tests.

<details markdown="1">
<summary><strong>Solution: giftcards.py</strong></summary>

```python
# giftcards.py
import secrets
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta


class GiftCardError(Exception):
    """Base class, so that the outer layer can catch one type."""


class UnknownCard(GiftCardError): ...


class CardExpired(GiftCardError): ...


class InsufficientBalance(GiftCardError): ...


class KeyReused(GiftCardError): ...


@dataclass(frozen=True)
class Redemption:
    code: str
    amount_minor: int
    balance_minor: int  # what was left on the card afterwards


VALIDITY = timedelta(days=730)  # assumption: "24 months" means 730 days

SCHEMA = """
CREATE TABLE IF NOT EXISTS cards (
    code          TEXT PRIMARY KEY,
    balance_minor INTEGER NOT NULL CHECK (balance_minor >= 0),
    expires_at    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS redemptions (
    key           TEXT PRIMARY KEY,
    code          TEXT NOT NULL REFERENCES cards (code),
    amount_minor  INTEGER NOT NULL CHECK (amount_minor > 0),
    balance_minor INTEGER NOT NULL
);
"""


class GiftCards:
    def __init__(self, path: str) -> None:
        self._db = sqlite3.connect(path, isolation_level=None, timeout=10)
        self._db.executescript(SCHEMA)

    @contextmanager
    def _transaction(self) -> Iterator[None]:
        self._db.execute("BEGIN IMMEDIATE")  # take the write lock before the first read
        try:
            yield
        except BaseException:
            self._db.execute("ROLLBACK")
            raise
        self._db.execute("COMMIT")

    def issue(self, amount_minor: int, *, now: datetime) -> str:
        if amount_minor <= 0:
            raise ValueError("amount must be positive")
        code = secrets.token_hex(8)
        with self._transaction():
            self._db.execute(
                "INSERT INTO cards VALUES (?, ?, ?)", (code, amount_minor, (now + VALIDITY).isoformat())
            )
        return code

    def balance(self, code: str) -> int:
        row = self._db.execute("SELECT balance_minor FROM cards WHERE code = ?", (code,)).fetchone()
        if row is None:
            raise UnknownCard(code)
        return row[0]

    def redeem(self, code: str, amount_minor: int, *, key: str, now: datetime) -> Redemption:
        if amount_minor <= 0:
            raise ValueError("amount must be positive")
        with self._transaction():
            seen = self._db.execute(
                "SELECT code, amount_minor, balance_minor FROM redemptions WHERE key = ?", (key,)
            ).fetchone()
            if seen is not None:
                previous = Redemption(*seen)
                if (previous.code, previous.amount_minor) != (code, amount_minor):
                    raise KeyReused(key)
                return previous  # a retry: same answer, no second effect

            updated = self._db.execute(
                """UPDATE cards SET balance_minor = balance_minor - :amount
                   WHERE code = :code AND balance_minor >= :amount AND expires_at > :now
                   RETURNING balance_minor""",
                {"amount": amount_minor, "code": code, "now": now.isoformat()},
            ).fetchone()
            if updated is None:
                raise self._why_not(code, now)

            self._db.execute(
                "INSERT INTO redemptions VALUES (?, ?, ?, ?)", (key, code, amount_minor, updated[0])
            )
            return Redemption(code, amount_minor, updated[0])

    def _why_not(self, code: str, now: datetime) -> GiftCardError:
        row = self._db.execute("SELECT expires_at FROM cards WHERE code = ?", (code,)).fetchone()
        if row is None:
            return UnknownCard(code)
        if row[0] <= now.isoformat():
            return CardExpired(code)
        return InsufficientBalance(code)
```

**Reading it, in the order a reviewer would ask:**

- **Why one `UPDATE` with conditions?** The check (enough money, not expired) and the change are one statement, so nothing can happen between them. `RETURNING` gives back the new balance, or no row if a condition failed. Only then does `_why_not` find the reason, for a useful error.
- **What does `key` do?** The till creates it once per sale and sends it again with every repeat. The table `redemptions` has it as its primary key. A repeat finds the stored row and returns the same answer. The same key with another amount is a bug in the till, so it's an error.
- **Why `BEGIN IMMEDIATE`?** It takes SQLite's write lock at the start. A second till waits (up to 10 seconds, from `timeout=10`) and then sees the result of the first. So two repeats that arrive at the same moment are also safe. In Postgres, the primary key on `redemptions.key` would stop the second one.
- **Why is `now` a parameter?** So a test can jump 730 days ahead without waiting or patching.
- **Why does the table repeat the rule with `CHECK (balance_minor >= 0)`?** It's a second line of defence if somebody later writes another `UPDATE`.
- **`secrets.token_hex(8)`** gives 16 random hexadecimal characters from the operating system's secure source. The `random` module can be predicted.

</details>

<details markdown="1">
<summary><strong>Solution: test_giftcards.py</strong></summary>

```python
# test_giftcards.py
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from giftcards import CardExpired, GiftCards, InsufficientBalance, KeyReused, UnknownCard

NOW = datetime(2026, 12, 1, tzinfo=timezone.utc)


@pytest.fixture
def cards(tmp_path: Path) -> GiftCards:
    return GiftCards(str(tmp_path / "cards.db"))


def test_redeeming_part_leaves_the_rest(cards: GiftCards) -> None:
    code = cards.issue(100_00, now=NOW)
    assert cards.redeem(code, 30_00, key="k1", now=NOW).balance_minor == 70_00
    assert cards.balance(code) == 70_00


def test_cannot_redeem_more_than_the_balance(cards: GiftCards) -> None:
    code = cards.issue(20_00, now=NOW)
    with pytest.raises(InsufficientBalance):
        cards.redeem(code, 20_01, key="k1", now=NOW)
    assert cards.balance(code) == 20_00


def test_a_card_is_dead_at_the_moment_of_expiry(cards: GiftCards) -> None:
    code = cards.issue(20_00, now=NOW)
    cards.redeem(code, 1_00, key="k1", now=NOW + timedelta(days=729))
    with pytest.raises(CardExpired):
        cards.redeem(code, 1_00, key="k2", now=NOW + timedelta(days=730))


def test_unknown_card(cards: GiftCards) -> None:
    with pytest.raises(UnknownCard):
        cards.redeem("nope", 1_00, key="k1", now=NOW)


def test_a_retry_with_the_same_key_redeems_once(cards: GiftCards) -> None:
    code = cards.issue(100_00, now=NOW)
    first = cards.redeem(code, 30_00, key="k1", now=NOW)
    assert cards.redeem(code, 30_00, key="k1", now=NOW) == first
    assert cards.balance(code) == 70_00
    with pytest.raises(KeyReused):
        cards.redeem(code, 40_00, key="k1", now=NOW)


def test_two_tills_cannot_spend_the_same_money(tmp_path: Path) -> None:
    path = str(tmp_path / "cards.db")

    def redeem(code: str, key: str) -> str:
        try:
            GiftCards(path).redeem(code, 80_00, key=key, now=NOW)  # own connection per thread
            return "ok"
        except InsufficientBalance:
            return "rejected"

    with ThreadPoolExecutor(max_workers=2) as pool:
        for attempt in range(50):
            code = GiftCards(path).issue(100_00, now=NOW)
            results = pool.map(redeem, [code, code], [f"a{attempt}", f"b{attempt}"])
            assert sorted(results) == ["ok", "rejected"]
```

Run it with `uv run --with pytest pytest -q` in the folder of the two files. The expected last line is `6 passed`, with a time of about a second or less.

`tmp_path` is a pytest fixture that gives each test its own empty folder. In the last test, each thread opens its own connection, as two tills would.

**Did the race test prove anything?** Replace the conditional `UPDATE` with the naive version (read the balance and the expiry, check and subtract in Python, write the result, no transaction), and the other five tests still pass. The last one fails, because both tills get `ok`. That's the point of §5: without this test, the bug isn't visible.

</details>

### 12.3 The README, and the score

<details markdown="1">
<summary><strong>README and self-assessment</strong></summary>

```markdown
# Gift cards — take-home for <Company>

## Run it
    uv run --with pytest pytest -q      # 6 tests, no other setup

## Design
- `GiftCards.redeem()` holds the main rule: one conditional UPDATE, so two tills can't spend the same money.
- Every redemption has a key from the till. A repeated request returns the first answer.
- Amounts are integers in the smallest unit.

## Decisions
| Decision | Alternative | Why |
|---|---|---|
| SQLite | PostgreSQL | No setup for you. The UPDATE works the same in PostgreSQL; the race test should then run there too |
| Balance stored on the card | Sum of all redemptions | Fast and simple; the redemptions table still allows a check that both agree |

## Assumptions
- "24 months" is 730 days; the card is invalid from that moment on.
- One currency.

## With more time
1. Cancel a redemption (returned goods).
2. A daily check: issued amount − redemptions = balance, for every card.
3. A limit on attempts with wrong codes, so that nobody can guess cards.

## Time spent
<your honest time>
```

**Scored with §7:** runs first time 2; correctness 2; domain modelling 1 (amounts are plain integers without a currency type); structure 2; tests 2; API design: not part of this brief; production thinking 1 (no logging, no migration); communication 2. That's 12 of 14.

**What a reviewer would still ask:** "What if the till never learns the result?" (It repeats with the same key.) "How would you run this with ten servers?" (PostgreSQL. The `UPDATE` stays, and the unique key handles repeats.) "Why does an unknown card give a different error from an expired one?" (Useful for the cashier. For a public API I'd return the same answer for both, so that nobody can test which codes exist.)

</details>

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
9. How do you know that a concurrency test tests anything?
10. What do you ask the recruiter when a technical round is booked?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Explicit requirements, implicit requirements (what the domain demands), and ambiguities. The requirements become the MoSCoW scope. The ambiguities become one email with questions, or the "Assumptions" in the README.

**2.** Understand and plan; walking skeleton; core domain; edges; polish; fresh-clone check. Polish and the fresh-clone check are never skipped, because a submission that doesn't start, or that nobody can understand, isn't judged by its good code.

**3.** When the solution depends on row locks or on transactions that really run in parallel, as in most briefs with money and concurrency. SQLite allows one writer at a time and has no `SELECT … FOR UPDATE`, so a passing test says little about Postgres.

**4.** Run it, what it does, design in five bullets, decisions and trade-offs, assumptions, with more time, time spent, AI assistance. The last one is asked about more and more: what you used it for, and whether you can explain every line.

**5.** Restate the change, ask one clarifying question, say the plan starting with the test, work in small steps with the tests running, and summarise what changed and which risk remains.

**6.** Intent and blast radius; correctness and data; security; operability and design; tests and readability. Style comes last because it causes the least damage, and a linter finds most of it.

**7.** What you see, why it matters, what to do instead. "`merchant` is resolved but never used in the query. Any merchant can refund any payment by changing the ID in the URL. Add `Payment.merchant_id == merchant.id` to the `where`, and return 404 when nothing matches."

**8.** No authorization on the lookup; the race that allows refunding too much; no idempotency key for client retries; a timeout treated as a failure with nothing recorded; float amounts without a check for positive values; the card number in the logs; the status `refunded` after a partial refund; the limit taken from the authorized amount, without a check of the payment's state.

**9.** Run it against the version without the protection and see it fail. Repeat it many times, because a race doesn't happen in each run. And give each thread its own connection and transaction.

**10.** The format, the length, who will be there, and which tools are allowed: your own editor, documentation, an AI assistant.

</details>
