# Day 47 — System Design Drills: Seven Timed Exercises with Model Answers

> **Method: 35 minutes per drill, out loud, on paper or a whiteboard app. Do NOT read the model answer first.** Design, then compare, then write down every element you missed — those deltas are your review-queue items. Drills 1–3 are the classics every loop uses; 4–7 are shaped for *your* CV (payments, IoT, scheduling, the payment core), because "design something you've actually built" is a common senior/staff move.

---

## Drill 1 — URL shortener (the calibration classic)

**Prompt:** Shorten URLs, redirect fast, 100M new URLs/month, read-heavy.

<details><summary><strong>Model answer sketch</strong> (open after your attempt)</summary>

**Estimate:** 100M/month ≈ 40 writes/s; redirects at 100:1 ≈ 4k reads/s. 500 B/URL → ~600 GB/decade — *tiny*; say so, it changes everything: this is a latency problem, not a storage problem.
**Key design point — code generation:** base62 of an auto-increment ID (predictable — enumeration risk; fine for internal) vs random 7-char (62⁷ ≈ 3.5T — collision-check-and-retry; opaque). Counter service or per-node ranges if distributed. Custom aliases: uniqueness check, reserved-word blocklist.
**Read path (the whole product):** GET /abc → cache (Redis, ~99% hit — hot URLs are very hot) → DB miss-fill → **301 vs 302**: 301 is cached by browsers (less load, but kills click analytics and breaks updates); 302/307 keeps control — pick per business need, *saying why* is the senior moment.
**Data:** DynamoDB or Postgres+replicas both fine at this scale; key = short code (perfect partition key — uniform, key-value access). Analytics: don't write on the redirect path — emit an event to a queue/Kinesis, aggregate offline.
**Failure/abuse:** rate-limit creation, malware-URL scanning, link expiry + soft delete.
**Grade yourself on:** did you estimate before designing? name the 301/302 trade-off? keep analytics off the hot path?
</details>

---

## Drill 2 — Rate limiter (algorithms meet infrastructure)

**Prompt:** Per-API-key rate limiting for a public API: 1,000 req/min per key, thousands of keys, multiple API nodes.

<details><summary><strong>Model answer sketch</strong></summary>

**Algorithms (know all four, commit to one):** fixed window (cheap; 2× burst at boundaries) · sliding log (exact; O(requests) memory) · **sliding window counter** (weighted two-window approximation — the practical default) · **token bucket** (allows controlled bursts; two numbers per key: tokens, last-refill — the one to implement live, and it's drill #9 from Week 2's coding list).
**Distributed state:** local counters diverge across nodes → centralize in Redis. Atomicity: `INCR`+`EXPIRE` has a race (crash between them → immortal key) → **Lua script** or `SET NX EX` pattern — naming the race is the senior detail. Cost: one Redis round-trip per request (~0.5 ms same-DC — acceptable; local L1 cache of "definitely blocked" keys shaves load).
**Redis dies?** Fail-open (availability, accept abuse) vs fail-closed (protect backend, reject users) — **there is no right answer, only a business answer**; saying that sentence is the point of the drill. Degraded local limiting as middle ground.
**Placement & UX:** at the gateway/middleware, before expensive work; return **429** + `Retry-After` + `X-RateLimit-Remaining` headers. Mention tiered limits and burst vs sustained as product knobs.
</details>

---

## Drill 3 — News feed / timeline (the fan-out problem)

**Prompt:** Users follow users, post updates, read a reverse-chron feed. 10M DAU.

<details><summary><strong>Model answer sketch</strong></summary>

**The core decision — fan-out on write vs read:** precompute per-follower feed lists (write cost = followers×, reads O(1)) vs assemble at read time (writes cheap, reads expensive). **Celebrity problem** breaks pure write-fanout (10M inserts per post) → **hybrid**: fanout-on-write for normal accounts, celebrities merged in at read time from a small "celebrity posts" cache. This hybrid *is* the expected answer.
**Storage:** posts in Postgres (source of truth) + feed lists in Redis (`ZSET` per user, capped at ~800 entries, rebuildable — it's a cache, losing it is a recompute, not data loss — say that). Fanout via queue workers (async, retryable, lag-tolerant: eventual consistency is *fine* for feeds, cite it as your consistency example).
**Read path:** feed IDs from Redis → hydrate posts (multiget from post cache) → paginate by score/cursor, not offset (deep-offset pagination is O(n) and unstable — a nice DB callback to `week1/03`).
**Extras if time:** ranking = separate scoring service consuming the same events; deletes/edits = tombstone events chasing the fanout.
</details>

---

## Drill 4 — Payment webhook processor (your actual job — must be flawless)

**Prompt:** Receive payment-provider webhooks (auth, capture, reversal), update order state, notify downstream. Providers retry aggressively; events can arrive out of order, duplicated, or minutes late.

<details><summary><strong>Model answer sketch</strong></summary>

**Ingest:** verify HMAC signature (constant-time — Day 43) → **persist the raw event and return 200 *fast*** (do no business work in the request; a slow handler causes provider retries, i.e., self-inflicted duplicates) → enqueue.
**Idempotency (the heart):** provider event ID as idempotency key, stored with a unique constraint **in the same transaction as the side effect** — the constraint, not application logic, is what makes duplicates safe. At-least-once + idempotent consumer = the honest "exactly-once".
**Ordering:** don't trust arrival order; model payment state as a **state machine** where transitions validate (capture before auth recorded → park in a pending table / retry later, or fetch authoritative state from the provider's API). Per-payment-ID FIFO grouping (SQS FIFO group ID) if the queue supports it — but the state machine must still defend itself.
**Failure:** retries with backoff + jitter; **DLQ with alerting and a redrive runbook** — a webhook in the DLQ is money in limbo, so DLQ depth is a *business* alert. Poison-pill isolation. Reconciliation job comparing provider reports vs internal state daily — the safety net that catches everything the happy path missed; mentioning reconciliation is what "has run payments in production" sounds like.
**Observability:** end-to-end event lag p99, DLQ depth, state-machine invalid-transition rate, per-provider error rate.
</details>

---

## Drill 5 — IoT telemetry ingestion (your MQTT story, systematized)

**Prompt:** 500k POS/IoT devices report status every 30 s over unreliable networks; dashboards need near-real-time fleet health; 90-day history.

<details><summary><strong>Model answer sketch</strong></summary>

**Ingest:** MQTT (QoS 1 — at-least-once; retained last-status messages; **Last Will** flags ungraceful disconnects — this is `tooling/05` cashing in) via IoT Core → rules route to Kinesis/Kafka. 500k/30 s ≈ **17k msg/s** — say the number before choosing anything.
**Two consumers, one stream:** (a) real-time: rolling aggregates → Redis → dashboards (WebSocket/SSE push or 5 s polling — argue it: polling is fine at this refresh rate and much simpler); (b) archival: batch to S3 Parquet, partitioned by date/device-type → Athena/Spark for the 90-day queries — **hot path and cold path separated on purpose**; time-series DB (Timestream/Influx) as the middle option if ad-hoc device-level history queries are common.
**Fleet-offline detection is a *absence* problem:** you detect silence, not events — LWT gives instant ungraceful-disconnect signals; a sweep over "last seen" timestamps catches the rest; grace periods to avoid flapping alerts.
**Edge cases that show real IoT experience:** clock skew (use server receive time for ordering, device time as payload data); duplicate/replayed messages (device ID + sequence number dedup); firmware fleet = staged rollout with health gates; per-device auth via X.509 certs (IoT Core model), never a shared secret across the fleet.
</details>

---

## Drill 6 — Distributed job scheduler (the staff-level closer)

**Prompt:** Cron-as-a-service: users register jobs (schedule + HTTP callback or task), at-least-once execution, no double-fire from a single trigger, horizontal scale, 1M jobs.

<details><summary><strong>Model answer sketch</strong></summary>

**Core loop:** jobs table with `next_fire_at` indexed; scheduler nodes poll: `SELECT … WHERE next_fire_at <= now() … FOR UPDATE SKIP LOCKED LIMIT 100` — **`SKIP LOCKED` is the single most important phrase in this drill**: N workers share one queue-like table without stepping on each other, no coordinator needed (calls back to `week1/01` locking).
**Don't execute in the scheduler:** claiming node just enqueues an execution message (SQS) with a visibility timeout; worker pool executes, acks, writes history, computes and writes back `next_fire_at`. Separation = scheduling tier and execution tier scale independently, and a slow job can't stall the clock.
**Failure map:** worker dies mid-job → visibility timeout re-delivers (at-least-once ⇒ *executions must be idempotent or user opts into at-most-once* — expose the guarantee as an API-level choice, that's product-grade thinking); scheduler dies → another node's next poll picks the rows up, nothing owned; DB is the SPOF → managed HA Postgres; 1M jobs ≈ a few hundred fires/s worst case — Postgres survives, *say so* instead of reaching for Cassandra.
**Extras:** misfire policy (fire-immediately vs skip), jitter to prevent thundering herd at :00, per-tenant concurrency caps, exactly-once *effect* via execution-ID idempotency at the callback. Compare to real systems in one line: "this is essentially Sidekiq/Celery-beat with HA, or a simplified Temporal — for real workflow needs I'd evaluate Temporal before building." (Build-vs-buy sentence = staff signal.)
</details>

---

## Drill 7 — The payment processing core (the one a Swiss payments team will ask)

**Prompt:** Design the API and backend that lets merchants authorize, capture, void and refund card payments through an acquirer. 2 000 merchants, 300 payments/s at peak, money must never be lost or duplicated, merchants get webhooks for every state change.

<details><summary><strong>Model answer sketch</strong></summary>

**API:** `POST /payments` (authorize), `POST /payments/{id}/capture`, `/void`, `/refunds` — every POST takes an **`Idempotency-Key`**, stored with a unique `(merchant_id, key)` constraint and the stored response replayed on retry (Week 1 P1.2). Amounts as integer minor units + ISO currency.
**State machine:** authorizing → authorized | declined | **unknown** → captured (partial captures allowed up to the authorized amount) → refunded/partially refunded; voided only before capture; reversed when an outcome is unknown. Illegal transitions are impossible by construction (an aggregate, Week 5).
**Concurrency:** captures on one payment serialised by a guarded atomic update or a row lock (`captured + :amt <= authorized`) — Week 1 P1.1 numbers decide which.
**The acquirer call:** outside any DB transaction, with a timeout derived from its p99, the STAN/idempotency reference forwarded. **Timeout ≠ declined:** the payment goes to `unknown`, a resolver queries or reverses it (Week 0 P0.2, domain P10.1). This paragraph is what separates payments engineers from generic backend candidates.
**Ledger:** append-only double-entry journal (postings sum to zero, enforced by a deferred constraint trigger); balances derived; never updated in place.
**Events & webhooks:** state change + outbox row in one transaction → relay → per-merchant webhook dispatch with HMAC signing, retries with backoff, DLQ, and per-merchant isolation so one dead endpoint can't stall others.
**Consistency choices:** authorization and ledger are CP (decline rather than guess); notifications and analytics are AP (at-least-once, consumers idempotent). Reads that decide about money go to the primary.
**Security & compliance:** tokenise card data at the edge so PANs never enter the system (PCI scope), tenant-scoped queries (BOLA), webhook signing, audit log.
**Operations:** daily reconciliation against the acquirer's settlement file and the bank statement (camt.053) — the safety net that finds what everything else missed; SLOs on authorization latency and unknown-outcome resolution time.
**Grade yourself on:** did you say "unknown outcome" before being asked? idempotency key stored in the same transaction as the effect? reconciliation?
</details>

---

## Scoring every drill (log it — this feeds the review queue)

✅ estimated before designing · ✅ stated the core trade-off with both sides · ✅ narrated a request end-to-end · ✅ answered "X dies, then what?" for every box · ✅ named the observability signals · ✅ finished inside 35 min. **≤ 3 checks: repeat the drill in 3 days with a different variant. Missed elements go into your notes for the site's review queue.**

## Self-check

1. 301 vs 302 for a shortener — what does each optimize and what does each break?
2. Token bucket vs sliding window counter — mechanics and when bursts argue for the bucket.
3. The Redis rate-limiter race and its fix. Fail-open vs fail-closed — whose decision is it?
4. Why does the celebrity break fan-out-on-write, and what's the hybrid?
5. Why must the webhook handler do *no business logic* before returning 200?
6. Where exactly does the idempotency key live, and why is a unique constraint the mechanism?
7. Out-of-order payment events: two defenses, and which one is non-negotiable?
8. What are LWT and retained messages, and which fleet-health problem does each solve?
9. Hot path vs cold path in telemetry — why separate, and the three storage tiers.
10. Explain `FOR UPDATE SKIP LOCKED` and why it removes the need for a scheduler coordinator.
11. In the payment core, what happens when the acquirer call times out — and why is "declined" the wrong answer?
