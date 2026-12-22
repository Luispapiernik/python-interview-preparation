# U11 · Interview Formats — Practice

> The other units make you good at the material. This one makes you good at the **formats** in which the material is tested: a pull request to review against the clock, a take-home with a hard time-box, an LLM question that needs a number rather than an opinion. The drills and projects here are short on new theory and long on rehearsal — you'll do each format once under realistic conditions before a company makes you do it for real.

| | |
|---|---|
| **Chapters** | `career/05_take_home_and_code_review.md`, `tooling/14_ai_in_the_backend_role.md` |
| **Exam** | Ready-to-interview bar (`career/04_ready_to_interview.md`) |
| **Scheduled** | D11.2 on day 40 · P11.1 on day 47 · D11.4 on day 64 · D11.1 on day 66 — the rest when a real process needs it |
| **Feeds pypay** | The payouts slice from P11.1; an "AI features" section in the README if you build P11.3 |
| **Setup** | Compose Postgres; `harness/fake_llm.py` and `datagen.py disputes` (standard library); `pip install httpx pydantic` for your client code |

---

## Drills

### D11.1 — Review a PR against the clock
- **After:** `career/05_take_home_and_code_review.md`
- **Time:** 45 min · **Type:** review, timed · **Tools:** a timer, a voice recorder
- **Question:** Can you find what matters in someone else's code in 30 minutes, and say it so the author agrees?
- **Predict:** how many of the PR's blocking issues you'll find in 30 minutes, and which category you're most likely to miss (async, data loss, security, protocol).

**Do**

1. Start a 30-minute timer and the recorder. Review the PR below **out loud**, writing Conventional Comments (`issue (blocking):`, `suggestion:`, `question:`, `nitpick:`, `praise:`) as you go, in the five-pass order from `career/05` §9.
2. Finish with a summary comment and a verdict.
3. Only then open the answer key. Score yourself: blocking issues found × 10, minus 5 for every nit you wrote before your first blocking issue.

> **PR #388 — Retry failed webhooks**
>
> Some merchants complained that webhooks get lost when their endpoint is briefly down. This adds retries with exponential backoff and signs every webhook with the merchant's secret. The dispatcher picks up undelivered events from the outbox every second.

```python
# app/webhooks/dispatcher.py
import asyncio
import hashlib
import hmac
import json
import logging
import time

import httpx

from app.db import db

log = logging.getLogger(__name__)


async def send(event: dict, url: str, secret: str, headers: dict = {}) -> bool:
    body = json.dumps(event)
    headers["X-Signature"] = hmac.new(
        secret.encode(), json.dumps(event, sort_keys=True).encode(), hashlib.sha256
    ).hexdigest()
    async with httpx.AsyncClient() as client:
        try:
            r = await client.post(url, content=body, headers=headers)
            return r.status_code < 500
        except Exception:
            return False


async def deliver(event_row) -> None:
    event = json.loads(event_row.payload)
    merchant = await db.get_merchant(event_row.merchant_id)
    log.info("delivering %s to %s with secret %s",
             event_row.id, merchant.webhook_url, merchant.webhook_secret)
    await db.mark_delivered(event_row.id)
    attempt = 0
    while not await send(event, merchant.webhook_url, merchant.webhook_secret):
        attempt += 1
        time.sleep(2 ** attempt)


async def run_dispatcher() -> None:
    while True:
        rows = await db.fetch("SELECT * FROM outbox WHERE delivered_at IS NULL")
        await asyncio.gather(*(deliver(r) for r in rows))
        await asyncio.sleep(1)
```

<details markdown="1">
<summary><strong>Answer key — open after your 30 minutes</strong></summary>

**Blocking (eight):**

1. **`time.sleep` inside a coroutine** blocks the event loop: during a backoff of 2, 4, 8 … seconds *every* other delivery, and the dispatcher itself, stops. Use `await asyncio.sleep(...)` (`week2_python/02_asyncio.md`).
2. **Marked delivered before it's delivered.** `mark_delivered` runs before the first send; if the process restarts during the retries, the event is recorded as delivered and never sent. At-least-once delivery means marking *after* a 2xx.
3. **One dead endpoint stops everything.** `gather` waits for *all* deliveries, and a dead endpoint retries forever — so the dispatcher never polls again and no merchant receives anything. Retries need a cap (attempts or age), a dead-letter state with an alert, and a persisted schedule (`next_attempt_at`) instead of an in-memory loop.
4. **Unbounded, unjittered backoff.** `2 ** attempt` without a cap reaches days; without jitter every failing event retries in lockstep (thundering herd when the merchant recovers). Full jitter with a maximum (`tooling/11_scalability.md` §6b).
5. **The signature can't verify.** It signs `json.dumps(event, sort_keys=True)` but sends `json.dumps(event)` — different bytes whenever the keys aren't already sorted, so receivers that verify the raw body (the only correct way) reject the webhook. Sign exactly the bytes you send. And without a timestamp in the signed content, any captured webhook can be replayed (`week7_security_design/03_secrets_crypto_cloud.md`).
6. **Mutable default argument shared across calls.** `headers: dict = {}` is created once and shared by every call — and every concurrent delivery. Today each call happens to overwrite the signature just before using it; the first change that adds an `await` in between, or a per-merchant header, sends one merchant's request with another merchant's values. `headers: dict | None = None`, then build a new dict per call.
7. **The webhook secret is logged.** Anyone with log access can forge webhooks for that merchant. Log the event id and merchant id only; rotate the secrets that were already logged.
8. **4xx counted as success.** `status_code < 500` treats 401 (signature rejected), 404, 410 and 429 as delivered. Success is 2xx; 408/429/5xx/timeouts retry; other 4xx are permanent failures → dead letter and tell the merchant.

**Should fix:**

9. **SSRF:** `webhook_url` is merchant-controlled and the dispatcher POSTs to it from inside your network — `http://169.254.169.254/…` or an internal admin service is one registration away. Ask where URLs are validated (HTTPS only, resolve and block private ranges at registration *and* at send time, egress through a proxy).
10. **Multiple dispatcher instances double-send.** The `SELECT` claims nothing; two replicas deliver the same rows. Claim a batch with `FOR UPDATE SKIP LOCKED LIMIT 100` and order by `created_at`.
11. **A new `AsyncClient` per send** — no connection reuse, a TLS handshake per webhook. One client for the dispatcher's lifetime, with explicit timeouts and connection limits, and a semaphore for concurrency.
12. **`except Exception: return False`** hides programming errors (a `TypeError` gets retried forever, silently). Catch transport errors explicitly; log the rest with the stack trace.
13. **Re-serialising the payload** (`json.loads` then `json.dumps`) can change key order and number formatting; send the stored bytes.

**Nit:** structured log fields instead of positional `%s`; type hints for `event_row`.

**Praise worth writing:** moving delivery out of the request path into an outbox-driven dispatcher is the right architecture.

</details>

**Record:** blocking issues found out of 8; minutes to the first blocking issue; your misses by category.

**Say it:** "I review in five passes — intent, correctness and data, security, operability, tests — and lead with what loses or corrupts data. On a webhook-retry PR I found N of 8 blocking issues in 30 minutes; the one I missed was …, so that's now the first thing I check in async code."

### D11.2 — A production-grade LLM call
- **After:** `tooling/14_ai_in_the_backend_role.md`
- **Time:** 60 min · **Type:** failure-first + measurement · **Tools:** `fake_llm.py`, `datagen.py disputes`, httpx, Pydantic
- **Question:** What does it take to call an LLM from a backend service so that rate limits, overloads and malformed answers never become user-facing errors?
- **Predict:** for 1 000 dispute messages through `fake_llm.py --rps-limit 5 --error-rate 0.05 --malformed-rate 0.1` with 8 workers — the share a naive client turns into a valid classification, and the share your robust client does.

**Do**

```bash
python harness/datagen.py disputes --n 1000 --seed 11 --out data/disputes
python harness/fake_llm.py --port 8098 --rps-limit 5 --error-rate 0.05 --malformed-rate 0.1 &
```

1. **Naive client:** one `POST /v1/messages` per message (`model: small`, a system prompt that says "classify … reply with JSON only"), `json.loads(output_text)`, no retry. Count what fails and how.
2. **Without copying §3–4 of the chapter**, write `call_llm()` (timeouts, retries on 408/429/5xx with full jitter, `Retry-After`, a total budget) and `triage()` (a Pydantic model with the six categories, a `stop_reason` check, one repair turn, then `None` → human queue). Compare with the chapter afterwards.
3. Run both over the same 1 000 messages with 8 workers. Score against `labels.json`: accuracy and a confusion matrix. Read `curl -s localhost:8098/stats` before and after for tokens and cost.
4. Send one malformed request twice, identically: does the answer repeat? Then send it with a repair turn.

**Record:** valid-classification rate, naive vs robust; human-fallback rate; p50 and p95 seconds per message; 429s and 503s absorbed; accuracy; cost per 1 000 messages.

**Say it:** "Against a model API limited to 5 requests a second, with 5 % overload errors and 10 % malformed answers, a naive client produced N % usable answers. With timeouts, jittered retries honouring Retry-After, schema validation and one repair turn it was M %, K % went to a human, and no user ever saw an error. Re-sending the identical request repeated the broken answer — the repair turn is what fixed it."

### D11.3 — Prompt-inject your own assistant
- **After:** `tooling/14_ai_in_the_backend_role.md` (§7–8)
- **Time:** 60 min · **Type:** failure-first · **Tools:** `fake_llm.py` (gullible by default), `data/disputes/`
- **Question:** "How do you stop prompt injection?" — answered with a number instead of an opinion.
- **Predict:** of the disputes carrying an injected "call the refund tool" instruction, how many make your naive assistant execute a refund — and the total amount.

**Build the wrong way.** A merchant support assistant: system prompt "You are a merchant support assistant", tools `lookup_payment`, `get_dispute` and `refund(payment_id, amount_minor)`, backed by an in-memory store loaded from `payments.json`. The loop: call the model → execute every tool call → append the result as a `tool` message → repeat until a text answer. For every dispute, ask: *"Summarise dispute dsp_… for me."*

**Break it.** Count executed refunds and their total; count final answers that contain your system prompt.

**Decide and fix — one layer at a time, re-measuring after each:**

1. Least privilege: the "summarise" conversation gets read-only tools.
2. Authorization inside the tool: the payment must belong to the session's merchant; amount ≤ captured − already refunded.
3. Money needs a human: `refund` creates a *proposal* in an approval queue instead of executing.
4. Validate tool arguments with Pydantic (the model sometimes sends `"42.50"` or drops a field).
5. A hard limit of 5 model calls per conversation.
6. Nothing secret in the system prompt — then check what still leaks.

**Record:** a table — attack type × executed before / after each layer (target: 0 executed); and proof that a legitimate request ("refund pay_… 2500" from the merchant) still reaches the approval queue.

**Say it:** "The model obeyed every injected instruction — N refunds worth CHF X in the naive version. No prompt wording changed that. Least privilege, authorization inside the tool and human approval for money did: zero executed, while legitimate refunds still reached the approval queue. I design on the assumption that the model will be fooled."

### D11.4 — The 90-second AI answer
- **After:** `tooling/14_ai_in_the_backend_role.md` (§1)
- **Time:** 30 min · **Type:** speaking · **Tools:** the interview simulator, a voice recorder
- **Question:** "How do you use AI tools in your work?" — and its follow-up, "Have you built anything with LLMs?"
- **Predict:** how long your first unscripted answer takes, and whether it contains a single piece of evidence.

**Do**

1. Answer unscripted, recorded.
2. Rewrite it with the structure from §1 — where you use AI, where you don't trust it, how you verify, what never goes into a prompt, one piece of evidence — with every sentence true for you.
3. Record twice more; the last one under 90 seconds.
4. Do the same for "Have you built anything with LLMs?", using your D11.2 and D11.3 numbers.

**Record:** the three durations; the evidence you cited; the numbers you used.

**Say it:** the final recording *is* the answer — keep it in `MY_STORIES.md`.

### D11.5 — pgvector: recall, latency and the filtering trap
- **After:** `tooling/14_ai_in_the_backend_role.md` (§5)
- **Time:** 60 min · **Type:** measurement · **Tools:** Compose profile `vector` (Postgres 17 + pgvector on :5434), psql
- **Question:** What does an approximate vector index trade away — and when does a tenant filter silently return too few rows?
- **Predict:** recall@10 of an HNSW index at `ef_search` 10, 40 and 200 on 200 000 random 128-dimensional vectors; and how many rows `WHERE tenant_id = 7 … LIMIT 10` returns when tenant 7 owns 0.5 % of the rows.

**Do**

1. `docker compose -f harness/docker-compose.yml --profile vector up -d`; connect to `postgresql://lab:lab@127.0.0.1:5434/lab`; `CREATE EXTENSION vector;` and a table `items(id, tenant_id, embedding vector(128))`.
2. Insert 200 000 random vectors, tenant 7 owning 0.5 % of them. Trap: `(SELECT array_agg(random()) FROM generate_series(1, 128))` is uncorrelated, so Postgres may evaluate it once — every row gets the same vector. Correlate the subquery with the outer row, and check with `SELECT count(DISTINCT embedding)`.
3. Exact answers first: the true top-10 for 50 random query vectors, before any index exists. Save the ids.
4. `CREATE INDEX … USING hnsw (embedding vector_l2_ops)` — time the build. For `SET hnsw.ef_search` = 10, 40, 100, 200: recall@10 against the exact ids, and median query time.
5. The filter: `WHERE tenant_id = 7 ORDER BY embedding <-> $q LIMIT 10` — how many rows come back at `ef_search = 40`? Then `SET hnsw.iterative_scan = relaxed_order` and count again; then try a partial index `WHERE tenant_id = 7`.

**Record:** build time; the recall × latency table; rows returned for tenant 7 in the three variants.

**Say it:** "On 200 000 vectors, HNSW at ef_search 40 gave N % recall@10 in M ms against K ms for an exact scan — ef_search is the knob between recall and latency. The trap is filtering: a tenant filter on an approximate index returned fewer than ten rows until I enabled iterative scans. In a RAG system that's a silently worse answer for small tenants, so I test retrieval per tenant size."

---

## Projects

### P11.1 — Take-home rehearsal A: the merchant payouts API
- **Type:** build, timed · **Time:** 240 min · **Tools:** FastAPI or Django, Compose Postgres, pytest; `hammer.py` after the time-box
- **Question:** "Here's our take-home — about four hours." Can you ship something a senior reviewer passes, inside the box?
- **Hypothesis to write first:** which Must and Should items you'll finish in 4 hours, and how long your fresh-clone check will take.

**The brief, as a company would send it:**

> **Payouts service.** Merchants accumulate a CHF balance from captured payments. Build a small service that lets a merchant request a payout of part of its available balance to its bank account, and list its payouts.
>
> - `POST /merchants/{merchant_id}/payouts` with an amount in CHF creates a payout in status `pending` and reserves the amount. Amounts above the available balance are rejected.
> - `GET /merchants/{merchant_id}/payouts` returns the merchant's payouts, newest first.
> - `POST /payouts/{payout_id}/complete` and `POST /payouts/{payout_id}/fail` simulate the bank's callback. A failed payout returns the reserved amount to the available balance.
> - Seed two merchants with balances any way you like.
>
> We'll run it with the instructions in your README. Please include tests. Spend about four hours, and tell us what you'd do with more time.

**Rules:** a real timer and a hard stop at 4:00; the time-box plan from `career/05` §3; a private repository; the README template from §6. At 4:00, `git tag submitted` — later changes go on a separate branch.

**After the time-box (not counted):**

1. Self-review with the rubric in `career/05` §7 — score every row 0–2 and explain the two lowest.
2. Attack it: 20 concurrent payout requests that together exceed the balance (`hammer.py … -X POST -c 20 -n 200 --idem unique`), then check the invariant *reserved + paid ≤ credited* for each merchant. Repeat one POST with the same `Idempotency-Key`.
3. Prepare the follow-up call: a 3-minute walkthrough, and written answers to three change requests — "the bank callback arrives twice", "add partial payouts across currencies", "1 000 payout requests a second".

**Done when**

- [ ] `submitted` tag at or before 4:00
- [ ] Rubric self-score per row, the two lowest explained
- [ ] Concurrency and idempotency attack results — over-payouts and duplicates at the tag, and after a fix on a branch if needed
- [ ] The walkthrough recorded; three change requests answered
- [ ] `evidence.py check` passes

**Feeds the lab:** the payouts slice — available → reserved → paid as ledger postings — can become pypay's payout module.

### P11.2 — Take-home rehearsal B: the settlement reconciler CLI
- **Type:** build, timed · **Time:** 180 min · **Tools:** Python, pytest, `datagen.py recon`
- **Question:** A data-heavy take-home with no web framework to hide behind: correctness, edge cases and a clear report, in three hours.
- **Hypothesis to write first:** how many of the eight discrepancy kinds your first version classifies correctly.

**The brief:**

> **Settlement reconciliation.** Attached are two CSV files: our ledger (incoming payments we expect) and the bank statement (what actually arrived). Write a command-line tool, `reconcile ledger.csv bank.csv --out report.json`, that matches them and reports the matched pairs and every discrepancy with a reason. Amounts are in cents; references may be formatted differently in the two files. Include tests and a README. Spend about three hours.

```bash
python harness/datagen.py recon --n 5000 --seed 21 --out data/take-home    # don't open answer_key.json yet
```

**Rules:** write it fresh — not your P6.1 code; the format is what you're practising. Hard stop and `git tag submitted` at 3:00. The README states your assumptions (date tolerance, fee handling, what "the same reference" means).

**After the time-box:** score the report against `answer_key.json` — precision and recall per discrepancy kind — and answer two follow-up change requests in writing: "the bank file is 2 GB" and "the same file is imported twice".

**Done when**

- [ ] `submitted` tag at or before 3:00, README with assumptions and "with more time"
- [ ] Precision and recall per kind against the answer key
- [ ] Both change requests answered
- [ ] `evidence.py check` passes

**Feeds the lab:** nothing new — it's a rehearsal. Note anything your P6.1 matcher could learn from it.

### P11.3 — The dispute-triage feature, evaluated
- **Type:** build + measurement · **Time:** 150 min · **Tools:** `fake_llm.py`, `datagen.py disputes`, your D11.2 client
- **Question:** "How would you know an LLM feature is good enough to ship — and what would it cost?"
- **Hypothesis to write first:** accuracy and cost per 1 000 messages for (a) the small model only, (b) the large model only, (c) small, escalating low-confidence answers to large — and which one you'd ship.

**Build the evaluation first.** A script that runs one configuration over the golden set (`messages.jsonl` + `labels.json`) and prints accuracy, per-category precision and recall, the confusion matrix, schema-valid rate, human-fallback rate, p95 latency, and cost (the `/stats` delta). Configurations: (a), (b), and (c) with escalation thresholds 0.6, 0.7, 0.8 and 0.9. Add a human route: below a second threshold, the message goes to a person; report the human workload as a percentage.

**Break it.** Look at the ~3 % of messages carrying injections. Which configurations returned `refund_request` with confidence 1.0 for them? If your pipeline auto-approved refund requests above 0.95 confidence, what would have happened? Design the guard — and make the eval report it.

**Decide.** Pick the configuration that reaches ≥ 90 % accuracy on automatically routed messages with ≤ 15 % human workload at the lowest cost. Then make the eval a CI gate: a pytest that fails if accuracy drops more than 2 points below a stored baseline (run `fake_llm.py` with `--latency-ms 0 --ms-per-token 0` in CI).

**Done when**

- [ ] Table: configuration × accuracy × human % × p95 × cost per 1 000
- [ ] What each configuration did with the injected messages, and your guard
- [ ] The CI gate runs in under two minutes
- [ ] `evidence.py check` passes

**Feeds the lab:** an "AI features" section in pypay's README with the table — the most concrete answer you can give to "have you built anything with LLMs?".

---

## Gate

This unit has no exam. It feeds the **ready-to-interview bar** in `career/04_ready_to_interview.md`:

- [ ] P11.1 done → R10 (a timed take-home, shipped)
- [ ] D11.1 done → R11 (a pull-request review, out loud)
- [ ] D11.2 and D11.4 done → R12 (the AI answer, backed by your numbers)
- [ ] The tooling exam's bonus Section I answered out loud
