# Day 47 — System Design Drills: Seven Timed Exercises with Model Answers

> **Method: 35 minutes per drill, out loud, on paper or a whiteboard app. Do NOT read the model answer first.** Design, then compare, then write down every element you missed: those deltas are your review-queue items. Drills 1–3 are the classics every loop uses; 4–7 are shaped for *your* CV (payments, IoT, scheduling, the payment core), because "design something you've actually built" is a common senior/staff move.

**What you need:** `week7_security_design/04_system_design_method.md`, a timer, and something that records your voice.

**How to run one drill:**

1. Read only the prompt. Start the timer at 35 minutes and speak from the first second.
2. Follow the phases: requirements 4 min, estimation 3, API and data 5, high level 9, deep dives 10, wrap 4.
3. Stuck for two minutes? Open **Hints**. They name the hard parts without solving them.
4. Stop at 35 minutes, even if you aren't finished. Then open the model answer and mark what you missed.
5. Cover the answers of the **follow-up questions** and answer them aloud.
6. Score yourself with the list at the end of the chapter.

One or two drills a day are enough. A model answer is one good design, not the only one. If yours differs, ask: "Which requirement makes mine better or worse?"

---

## Drill 1 — URL shortener (the calibration classic)

**Prompt:** Shorten URLs, redirect fast, 100M new URLs/month, read-heavy.

<details markdown="1">
<summary><strong>Hints</strong> (only if stuck)</summary>

- Calculate the storage. Is this really a storage problem?
- How do you create a short code that is unique and can't be guessed?
- Which HTTP status does the redirect use, and what does the browser do with it afterwards?

</details>

<details markdown="1">
<summary><strong>Model answer</strong> (open after your attempt)</summary>

**Requirements.** Create a short link, redirect, count clicks. Optional: custom alias, expiry. Redirect p99 under 50 ms at our servers, highly available. A new link must work at once. Click counts may be a minute late.

**Estimate.**

```text
writes    100M / month ÷ 2.6M s          ≈    40/s
redirects 100 per link                   ≈ 4,000/s on average, ~12,000/s at peak
storage   100M × 500 B = 50 GB/month     ≈ 600 GB/year ≈ 6 TB in ten years
```

Say what it means: 40 writes per second is nothing, and 6 TB in ten years is modest. **This is a latency and availability problem, not a storage problem.**

**API.**

```text
POST /v1/links   {"url": "https://…", "alias": null, "expires_at": null}
  → 201 {"short_url": "https://sho.rt/aZ3kP9x"}
GET  /{code}     → 302, Location: https://…       or 404 / 410 (expired)
```

**Data model.** One table: `links(code PRIMARY KEY, target_url, owner_id, created_at, expires_at, disabled)`. Every read is "one row by its key". That is a key-value pattern, so both PostgreSQL with replicas and DynamoDB fit. The code is also a perfect partition key, because it's random and therefore evenly spread.

**Diagram.**

```text
browser ─► LB ─► redirect service ─► Redis (code → url)
                     │      └─ miss ─► database
                     └─ click event ─► queue / stream ─► aggregator ─► click counts
creator ─► LB ─► link service ─► database
```

**Deep dive: creating the code.** Two options:

| | Counter written in base62 | Random 7 characters |
|---|---|---|
| How | Number 125 becomes `21` with the digits 0–9, a–z, A–Z | Choose 7 random characters of the 62 |
| Good | No collisions, short | Can't be guessed |
| Bad | Anyone can count through all links; needs a shared counter, or a range of numbers per node | A collision is possible |

I choose random. There are 62⁷ ≈ 3.5 trillion codes. After ten years 12 billion are used, so a new code collides with a chance of about 0.3 %. The primary key rejects it, and we try again with another code. Custom aliases use the same unique check plus a list of reserved words such as `login`.

**Deep dive: 301 or 302.** Both redirect. **301** means *moved permanently*: browsers may cache it and never ask us again. That saves load, but we don't see later clicks and can't change or disable the target for that browser. **302** (or 307, which also forbids changing the method) is temporary: every click comes to us. I choose 302, because click counts and the ability to disable a malicious link are product features. For a service without analytics, 301 would be right.

**Deep dive: the read path.** Cache-aside in Redis. A small number of links gets most clicks, so the hit rate can be very high; I'd expect above 90 % and measure it. Links almost never change, so a long TTL is safe, and disabling a link deletes its key. The click is **not** counted in the redirect. A counter row for a popular link would be updated thousands of times per second, and all those updates wait for one row lock. So the service puts an event into a stream and a consumer adds up per minute.

**Failure.**

| Dies | Then |
|---|---|
| Redis | 12,000 key lookups/s go to the database replicas. Possible, with a stampede guard |
| Database primary | Redirects continue from cache and replicas. Creating links fails for about a minute |
| Click stream | Redirect anyway, and drop or buffer the click. A redirect must never wait for analytics |

**Abuse.** Short links hide malware. Limit creation per user, check targets against a list of known bad URLs, and allow a link to be disabled. Don't reuse deleted codes: old e-mails would point to a stranger's page.

**Follow-up questions.**

- *"One link goes viral with 50,000 clicks per second. What happens?"* It's a hot key: all requests go to one Redis node. Each redirect instance keeps the hottest links in its own memory for a few seconds.
- *"The same URL is submitted twice. Same code?"* Not by default. Two owners want separate statistics. If wanted, look up a hash of the URL per owner.
- *"Users are worldwide."* Put a read replica and a cache in each region, or run the redirect at the CDN edge. Writes can stay in one region. A new link may then be missing abroad for a second, so on a miss ask the primary region before you answer 404.

**Grade yourself on:** did you estimate before designing? name the 301/302 trade-off? keep analytics off the hot path?

</details>

---

## Drill 2 — Rate limiter (algorithms meet infrastructure)

**Prompt:** Per-API-key rate limiting for a public API: 1,000 req/min per key, thousands of keys, multiple API nodes.

<details markdown="1">
<summary><strong>Hints</strong> (only if stuck)</summary>

- What does a client see if it sends 1,000 requests at 11:59:59 and 1,000 at 12:00:00?
- Two API nodes read the same counter at the same moment. What goes wrong?
- The place where you store the counters is down. Do you let requests through?

</details>

<details markdown="1">
<summary><strong>Model answer</strong></summary>

**Requirements.** 1,000 requests per minute per key, short bursts allowed, different limits per customer plan. All nodes share one limit. Less than 2 ms extra per request. A small error (a few percent) is acceptable, because this protects capacity. It isn't billing.

**Estimate.** With 5,000 keys that are 10 % active at the limit: 500 × 1,000 / 60 ≈ 8,300 checks per second. One Redis node handles about 100,000 simple operations. Memory: 5,000 keys × some 100 bytes, less than 1 MB. So one node is enough, plus a replica for failover.

**API.** The limiter is a step inside the API gateway or a middleware, after the key is identified and before any expensive work. On rejection:

```text
HTTP/1.1 429 Too Many Requests
Retry-After: 12
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 0
```

`Retry-After` is a standard header: wait 12 seconds. The `X-RateLimit-*` names are only a convention. An IETF draft defines standard `RateLimit` and `RateLimit-Policy` headers, but it's still a draft in December 2026.

**Diagram.**

```text
client ─► LB ─► API node 1..n ─► limiter step ─► business logic
                                     │ one atomic script per request
                                     ▼
                                   Redis (key: rl:{api_key})
```

**Deep dive: the algorithms.** Know all four and commit to one.

| Algorithm | How | Memory per key | Weakness |
|---|---|---|---|
| Fixed window | One counter per minute | 1 number | Twice the limit around the boundary |
| Sliding log | Store the time of each request, count those in the last 60 s | Up to 1,000 times | Memory grows with the limit |
| **Sliding window counter** | Current count + previous count × the part of the previous window that still overlaps | 2 numbers | An approximation: assumes an even spread |
| **Token bucket** | Tokens are added at a steady rate up to a maximum; each request takes one | 2 numbers | Two parameters to explain |

An example for the sliding window counter: 800 requests in the previous minute, 300 in this one, and we are 15 seconds into it. 75 % of the previous minute still overlaps: 800 × 0.75 + 300 = 900. That's below 1,000, so the request is allowed.

This program sends 1,000 requests in the last second of a minute and 1,000 in the first second of the next:

```python
from dataclasses import dataclass, field


@dataclass
class FixedWindow:
    limit: int
    window: float = 60.0
    counts: dict[int, int] = field(default_factory=dict)

    def allow(self, now: float) -> bool:
        w = int(now // self.window)
        if self.counts.get(w, 0) >= self.limit:
            return False
        self.counts[w] = self.counts.get(w, 0) + 1
        return True


@dataclass
class SlidingCounter(FixedWindow):
    def allow(self, now: float) -> bool:
        w = int(now // self.window)
        elapsed = (now % self.window) / self.window
        estimated = self.counts.get(w - 1, 0) * (1 - elapsed) + self.counts.get(w, 0)
        if estimated >= self.limit:
            return False
        self.counts[w] = self.counts.get(w, 0) + 1
        return True


@dataclass
class TokenBucket:
    rate: float                 # tokens added per second
    capacity: float             # largest burst
    tokens: float = 0.0
    updated: float = 0.0

    def allow(self, now: float) -> bool:
        self.tokens = min(self.capacity, self.tokens + (now - self.updated) * self.rate)
        self.updated = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True


times = [59 + i / 1000 for i in range(1000)] + [60 + i / 1000 for i in range(1000)]
limiters = {
    "fixed window": FixedWindow(1000),
    "sliding counter": SlidingCounter(1000),
    "token bucket": TokenBucket(rate=1000 / 60, capacity=100, tokens=100),
}
for name, limiter in limiters.items():
    print(f"{name:<16} {sum(limiter.allow(t) for t in times):>5} of 2000 allowed in 2 seconds")
```

```text
fixed window      2000 of 2000 allowed in 2 seconds
sliding counter   1017 of 2000 allowed in 2 seconds
token bucket       133 of 2000 allowed in 2 seconds
```

The fixed window lets 2,000 through in two seconds: twice the limit. The bucket allows its burst of 100 plus about 17 per second. I choose the **token bucket**, because burst and sustained rate are separate settings that I can sell and explain. The price: in any single minute a client can get the burst plus the rate, here 1,100 requests. If 1,000 is a hard contract, choose the sliding window counter. No timer refills the bucket: the tokens are calculated from the time since the last request. It's also a classic to implement live (`week2_python/06_coding_drills.md`, Drill 9).

**Deep dive: shared state and atomicity.** Counters in each node don't work: with 10 nodes a client gets up to 10× the limit. So the state is in Redis. Now there are two races:

1. *Read, then write.* Two nodes read "1 token left", and both allow. The check and the change must be one atomic step.
2. *`INCR`, then `EXPIRE`* in the fixed-window version. `INCR` creates the counter, `EXPIRE` gives it a lifetime. If the node crashes between the two, the counter never expires. If the Redis key is only the API key, that client is blocked forever.

The fix for both is a **Lua script**. Redis runs a script completely before it handles any other command:

```lua
-- KEYS[1] = bucket, ARGV[1] = tokens per second, ARGV[2] = capacity
local rate, cap = tonumber(ARGV[1]), tonumber(ARGV[2])
local t = redis.call('TIME')                        -- Redis' clock, the same for all nodes
local now = tonumber(t[1]) + tonumber(t[2]) / 1e6
local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(b[1]) or cap                -- a new client starts with a full bucket
local ts = tonumber(b[2]) or now
tokens = math.min(cap, tokens + (now - ts) * rate)
local allowed = 0
if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', KEYS[1], math.ceil(cap / rate) + 1)  -- after this time it would be full anyway
return allowed
```

For a fixed window there is a way without Lua. Put the minute into the key (`rl:{api_key}:{minute}`) and send `SET key 0 NX EX 120` before `INCR key`. `NX` creates the key only if it doesn't exist, and `EX` sets the lifetime (in seconds) in the same command, so no counter stays without one.

The price is one Redis round trip per request, about 0.5 ms in the same data centre. A node can remember "this key is blocked for 12 seconds" locally and skip the call.

**Failure: Redis is down.** *Fail open*: let requests through, stay available, accept abuse. *Fail closed*: reject, protect the backend, and turn a limiter problem into an outage. **There is no right answer, only a business answer.** For a public read API I'd fail open; for an endpoint that costs money per call or guards logins, closed. The middle way is a local limit per node, for example the limit divided by the number of nodes. Give the Redis call a timeout of a few milliseconds, because a *slow* Redis is worse than a dead one.

**Follow-up questions.**

- *"A client in Asia and one in Europe use the same key."* A global counter would cost over 100 ms per request. Give each region its own share of the limit and accept the error.
- *"One key gets 50,000 requests per second."* It's a hot key, and most of those requests are rejected. The local "blocked until" memory stops them before Redis.
- *"Is this protection against DDoS?"* No. A **DDoS** is an attack from many machines that fills the network before our code runs. That needs protection at the edge, in the CDN or cloud provider.
- *"How do you introduce a limit without breaking clients?"* First only log who would be rejected, talk to them, then switch it on.

</details>

---

## Drill 3 — News feed / timeline (the fan-out problem)

**Prompt:** Users follow users, post updates, read a reverse-chron feed. 10M DAU.

<details markdown="1">
<summary><strong>Hints</strong> (only if stuck)</summary>

- Is the feed computed when somebody posts, or when somebody reads?
- What happens in each version if the author has 10 million followers?
- The user scrolls while new posts arrive. Does page 2 repeat posts from page 1?

</details>

<details markdown="1">
<summary><strong>Model answer</strong></summary>

**Requirements.** Post, follow, read the feed with the newest first (*reverse-chronological*). No ranking at first. Feed p99 under 200 ms. A post may appear some seconds late: eventual consistency is fine here, and this is my example of where it's fine.

**Estimate.** Assume 10 feed reads per user per day, one post per five users per day, and 200 followers on average.

```text
feed reads   10M × 10 = 100M/day              ≈ 1,200/s, peak ×3 ≈ 3,500/s
posts        2M/day                           ≈    23/s
feed inserts 2M × 200 followers = 400M/day    ≈ 4,600/s, peak ×3 ≈ 14,000/s
```

**API.**

```text
POST /v1/posts                       {"text": "…"}  → 201 {"post_id": "…"}
PUT  /v1/following/{user_id}         → 204
GET  /v1/feed?limit=20&before=<cursor>
  → {"posts": [ … ], "next_cursor": "…"}
```

**Data model.** PostgreSQL is the source of truth: `posts(post_id, author_id, text, created_at)` and `follows(follower_id, followee_id)`, with an index in each direction. The feed itself is a derived list of post ids per user, in Redis.

**The core decision: fan-out on write or on read.**

| | On write (push) | On read (pull) |
|---|---|---|
| When somebody posts | Insert the post id into the feed of each follower | Insert one row |
| When somebody reads | Read one ready list | Fetch the recent posts of all 200 followed authors and merge them |
| Good for | Many reads | Authors with many followers |
| Breaks when | An author has 10M followers | A reader follows thousands of people |

**The celebrity problem.** One post by an account with 10 million followers is 10 million inserts. At 50,000 inserts per second that takes 200 seconds, and everybody else's posts wait behind it.

**The answer is a hybrid.** Normal accounts are pushed. Accounts above a limit, for example 100,000 followers, aren't. Their recent posts sit in a small cache and are merged in when a follower reads.

**Diagram.**

```text
author ─► post service ─► PostgreSQL (post + outbox) ─► queue ─► fan-out workers
                                                                    │ normal author:
                                                                    ▼ ZADD per follower
reader ─► feed service ─► 1 feed ids from Redis  feed:{user}
                          2 + recent ids of followed celebrities
                          3 merge, take 20
                          4 load the posts (MGET post cache, then PostgreSQL)
```

**One post, end to end:** the post and an outbox row are saved in one transaction, and the author gets an answer. A relay sends the message to the queue. A worker reads the followers in pages of 1,000 and adds the post id to each feed. If a worker crashes and the message comes again, nothing is duplicated, because of the data type we use.

**Deep dive: the feed list.** A Redis **sorted set** (`ZSET`) stores members with a score and keeps them sorted. `ZADD feed:42 <time> <post_id>` adds an entry, and adding the same member twice leaves one entry, so a repeated message is harmless. Then `ZREMRANGEBYRANK` cuts the list to a maximum length. How long? Calculate with roughly 100 bytes per entry:

```text
10M users × 800 entries × 100 B = 800 GB of RAM
10M users × 200 entries × 100 B = 200 GB of RAM
```

I'd keep 200, which is ten pages, and build older pages from PostgreSQL. Users who haven't been here for a month get no feed list at all. **The list is a cache.** Losing it costs a recalculation, not data.

**Deep dive: pagination.** `OFFSET 40` counts from the top. If three new posts arrive between two pages, the reader sees three posts again. The database also has to read and skip all rows before the offset. A **cursor** says "the 20 entries older than *this* post", with time and id. It's stable and fast (*keyset pagination*, `week1_databases/03_indexes.md` §3).

**Failure.**

| Dies | Then |
|---|---|
| Redis node | Rebuild the affected feeds from PostgreSQL when their users read; limit how many are rebuilt at once |
| Fan-out workers | Posts are saved; feeds are late. Alert on the age of the oldest message |
| PostgreSQL primary | Reading works from caches and replicas; posting fails for about a minute |

**Follow-up questions.**

- *"A post is deleted. It's in 200 feeds."* Don't chase the ids. In step 4 the post isn't found or is marked as deleted, so we skip it. A clean-up event can remove the ids later.
- *"Somebody unfollows an author."* Filter by the current follow list when reading, and let the old entries leave with time.
- *"Now the product wants ranking."* A separate service scores the candidates, for example the 200 in the feed list, by likes, closeness and age. The feed list becomes the source of candidates, and the rest stays.
- *"I posted, but I don't see my own post."* Read-your-own-writes: add the author's latest posts directly when the author reads.

**Grade yourself on:** did you explain both pure versions before the hybrid? say that the feed is a rebuildable cache? use a cursor?

</details>

---

## Drill 4 — Payment webhook processor (your actual job — must be flawless)

**Prompt:** Receive payment-provider webhooks (auth, capture, reversal), update order state, notify downstream. Providers retry aggressively; events can arrive out of order, duplicated, or minutes late.

<details markdown="1">
<summary><strong>Hints</strong> (only if stuck)</summary>

- What must be finished before you answer 200, and what must not happen before it?
- "Captured" arrives before "authorized". What do you do with it?
- A webhook never arrives at all. Who notices?

</details>

<details markdown="1">
<summary><strong>Model answer</strong></summary>

**Requirements.** A **webhook** is an HTTP request that the provider sends to us when something happened. We must verify it, record it, move the payment to the right state, and tell other systems. No event we confirmed may be lost, and none may take effect twice. State should be current within seconds. Answer the provider in well under a second, because it repeats a call that times out.

**Estimate.** Assume 2 million payments a day with 3 events each.

```text
events   6M/day ≈ 70/s, peak ×5 ≈ 350/s
storage  6M × 5 KB raw JSON = 30 GB/day  → 90 days = 2.7 TB
```

The rate is low. **This is a correctness problem, not a throughput problem.** Raw events older than 90 days move to object storage.

**API.** One endpoint per provider: `POST /webhooks/{provider}`. It answers 200 when the event is stored, 401 if the signature is wrong, and 5xx if we couldn't store it, so that the provider tries again.

**Data model.**

```sql
CREATE TABLE webhook_inbox (
    provider        text NOT NULL,
    event_id        text NOT NULL,          -- the provider's id, the same on every retry
    payment_ref     text NOT NULL,
    type            text NOT NULL,          -- authorized | captured | reversed
    raw_body        bytea NOT NULL,
    received_at     timestamptz NOT NULL DEFAULT now(),
    attempts        int NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    processed_at    timestamptz,
    PRIMARY KEY (provider, event_id)
);
```

Plus `payments(payment_ref, state, …)` and an `outbox` table for our own events.

**Diagram.**

```text
provider ──POST──► LB ──► webhook API ── 1 verify signature
                              │          2 INSERT into inbox, COMMIT
                              ◄── 200 ── 3 answer at once
                              ▼
                         PostgreSQL: inbox
                              │ workers take due rows (SKIP LOCKED)
                              ▼
      one transaction: payment state + outbox row + inbox.processed_at
                              │ relay
                              ▼
                 topic ──► orders · merchant notifications · analytics
```

**Deep dive: receiving.**

1. *Verify the signature.* The provider signs the body with a shared secret (**HMAC**, a hash that only someone with the secret can compute). We compute the same over the **raw bytes** and compare in constant time with `hmac.compare_digest`. Code: `week7_security_design/03_secrets_crypto_cloud.md` §1.
2. *Store the raw event and commit.*
3. *Answer 200.* No business work before that. If we updated orders and sent e-mails first, a slow database would make us exceed the provider's timeout. It would send the event again, so we'd create our own duplicates exactly when we are slow.

⚠️ The order matters. If you answered 200 and *then* put the event into a queue, a crash in between would lose it: the provider believes that we have it. Here the inbox table is the queue, so there is one write and no gap. With SQS instead, answer 200 only after SQS confirmed.

**Deep dive: idempotency.** This is the heart. Two places need it.

```sql
-- Receiving: the second delivery of the same event inserts 0 rows. Answer 200 anyway.
INSERT INTO webhook_inbox (provider, event_id, payment_ref, type, raw_body)
VALUES (:provider, :event_id, :payment_ref, :type, :raw_body)
ON CONFLICT (provider, event_id) DO NOTHING;
```

```sql
-- Processing: state, outgoing message and "done" mark commit together.
BEGIN;
UPDATE payments SET state = 'captured'
WHERE payment_ref = :ref AND state = 'authorized';       -- the state machine as a guard

INSERT INTO outbox (event_type, payment_ref) VALUES ('PaymentCaptured', :ref);

UPDATE webhook_inbox SET processed_at = now()
WHERE provider = :provider AND event_id = :event_id;
COMMIT;
```

The code runs the last two statements only if the first changed one row. The **unique constraint**, not an `if` in the application, makes duplicates safe. With `SELECT` first and `INSERT` afterwards, two parallel deliveries both find nothing and both continue. And because effect and mark commit together, a crash leaves either both or none.

**Deep dive: order.** Don't trust the order of arrival. The payment is a **state machine**: a list of states and allowed transitions.

```text
authorizing ──► authorized ──► captured
     └──────────────┴──► reversed
```

If the guard changes 0 rows, read the current state and decide:

| Situation | Example | Action |
|---|---|---|
| The event is *ahead* | `captured` arrives, state is `authorizing` | Leave it unprocessed, set `next_attempt_at` some seconds later |
| The event is *old* | `authorized` arrives, state is `captured` | Mark it as processed without effect |
| Still ahead after some minutes | The `authorized` event got lost | Ask the provider's API for the current state and use that |
| Impossible | `captured`, state is `reversed` | Alert a person: there may be a money difference |

A test of this logic with SQLite, where `captured` arrives first and `authorized` arrives twice:

```text
process captured     0 rows changed   state: authorizing    (stays in the inbox)
process authorized   1 row changed    state: authorized     (its duplicate was refused at the insert)
process captured     1 row changed    state: captured       (second attempt)
```

An SQS FIFO queue with the payment id as *message group* delivers one payment's messages in order. But it keeps the order in which *we* received them, not the order in which they happened. So the state machine is needed in any case.

**Failure.** Processing errors are retried with **exponential backoff and jitter**: wait 1, 2, 4, 8 … seconds plus a random part. After, say, ten attempts, the event goes to a dead-letter state and a person gets an alert. **A webhook there is money in limbo, so this is a business alert**, with a *runbook*: a short instruction on how to find the cause and process it again. One broken event (a *poison message*) must not stop the others, which is why each row has its own `next_attempt_at`.

If our whole endpoint is down, the provider retries, often for hours or days depending on the provider. For events that never come, we need the next step.

**Reconciliation.** Every day a job compares the provider's report with our payments: in both, only theirs, only ours, different amount. It catches everything the normal path missed. Mentioning it is what "has run payments in production" sounds like.

**Observability.** Time from the provider's event to our state change (p99), age of the oldest unprocessed event, dead-letter count, rate of invalid transitions, and error rate per provider.

**Trade-off.** Inbox table or queue? The table gives one transaction and easy inspection with SQL, and it carries 350 events per second without effort. A queue would absorb far more and survive a database outage. I'd switch when the inbox becomes a real load on the payment database.

**Follow-up questions.**

- *"Why not process at once and return the result?"* The provider doesn't need the result, only the confirmation. Our duration would become its problem.
- *"The provider sends no event id."* Build a key from stable fields: provider, payment reference, type, and the provider's timestamp. Or hash the raw body, if a retry sends identical bytes.
- *"Your secret leaked."* Accept two secrets for a time, change it at the provider, then remove the old one. Check the events since the leak against the provider's API.
- *"Can the notification to the shop go out twice?"* Yes, the relay is at-least-once. We send our own event id, and the shop deduplicates.

</details>

---

## Drill 5 — IoT telemetry ingestion (your MQTT story, systematized)

**Prompt:** 500k POS/IoT devices report status every 30 s over unreliable networks; dashboards need near-real-time fleet health; 90-day history.

<details markdown="1">
<summary><strong>Hints</strong> (only if stuck)</summary>

- Messages per second? Messages per month? What does a managed service charge per million?
- A dashboard asks "how many are online now?". An analyst asks "how was the battery in March?". Is that one database?
- How do you detect a device that sends *nothing*?

</details>

<details markdown="1">
<summary><strong>Model answer</strong></summary>

**Requirements.** Each device reports battery, signal strength, firmware and errors. A report is visible on the dashboard at most 10 seconds after it arrives. History for 90 days, per device and over the fleet. Losing single reports is acceptable, because the next one comes 30 seconds later. Losing an *error* event isn't. (**POS** means point of sale: the payment terminal in a shop.)

**Estimate.** Say the number before you choose anything.

```text
500,000 / 30 s  ≈ 17,000 messages/s  = 1.44 billion/day ≈ 43 billion/month
× 200 bytes     ≈ 3.3 MB/s ≈ 290 GB/day ≈ 26 TB raw in 90 days
```

17,000 inserts per second is too much for one ordinary PostgreSQL table with single-row inserts. The bytes are small, the *count* is large. So: a stream, and batches.

**The cost is a design input.** AWS IoT Core charges about 1 US dollar per million messages, falling to 0.70 at high volume (prices differ by region). 43 billion messages are roughly 30,000 dollars per month before anything is stored. Two ways out:

- **Report on change.** Send at once when something changes, and a full report every 5 minutes. The MQTT connection itself already shows that the device is alive, and its keep-alive pings aren't charged. That's up to ten times fewer messages.
- **Basic Ingest.** Devices publish to a reserved topic that goes directly to a rule. AWS doesn't charge the messaging fee for it, only the rule and its action. The price: these messages bypass the broker, so nobody can subscribe to them and they can't be retained. That fits the regular reports, not the online/offline topic.

"Do we really need every 30 seconds?" is the most valuable question in this drill.

**Interface.** **MQTT** is a light publish/subscribe protocol for devices: a *broker* receives messages on *topics* and passes them to subscribers.

```text
fleet/{device_id}/status    QoS 1, retained   {"seq": 8812, "device_time": "…", "battery": 81}
fleet/{device_id}/errors    QoS 1             {"seq": 8813, "code": "PRINTER_JAM"}
fleet/{device_id}/conn      Last Will, retained   {"state": "offline"}
```

- **QoS 1** means at-least-once: the sender repeats until it's confirmed.
- **Retained** means that the broker keeps the last message of a topic, and a new subscriber gets it immediately.
- **Last Will** is a message that the device leaves with the broker when it connects. The broker publishes it if the connection breaks without a goodbye. When the device comes back, it publishes `online` on the same topic.

More in `tooling/05_mqtt.md` §4.

**Diagram.**

```text
devices ─MQTT/TLS─► IoT Core ─rule─► Kinesis / Kafka (key = device_id)
                                       │
              HOT PATH ┌───────────────┴───────────────┐ COLD PATH
                       ▼                               ▼
              stream consumer                   batch writer (1–5 min)
                       ▼                               ▼
          Redis: last state per device         S3, Parquet files
                 + counters per region         date=2026-12-22/type=pos/…
                       ▼                               ▼
              dashboard API (poll 5 s)         Athena / Spark queries
```

**Two consumers on one stream.** *Hot*: small, fast, only the current state. *Cold*: complete, cheap, minutes late. They're separated on purpose: a heavy query about March can't slow the live dashboard. This is why I use a **log** (Kinesis or Kafka) and not a queue: both consumers read the same messages independently, and we can replay them after a bug.

**Data.** Hot: `HSET device:{id} last_seen … battery …`, 500,000 small hashes, a few hundred MB. Cold: **Parquet** is a file format that stores values column by column. It compresses well, and a query reads only the columns it needs. The directories by date and type are *partitions*: a query for one day reads one day. **Athena** runs SQL directly on such files.

If people often ask for the history of *one device*, files are slow. Then I'd add a time-series database such as TimescaleDB or InfluxDB. On AWS, Timestream for InfluxDB is the option; Timestream for LiveAnalytics has been closed to new customers since June 2025.

**Kinesis sizing:** a shard takes 1,000 records or 1 MB per second. That's 17 shards for single records. If records are packed together, 3.3 MB/s needs about 4, plus reserve.

**Deep dive: offline is an absence.** You can't receive an event that says "nothing came". Two mechanisms together:

1. *Last Will*: the broker notices the lost connection after about 1.5 × the keep-alive interval and publishes `offline`.
2. *A sweep*: every 30 seconds a job looks for devices with `last_seen` older than 2 minutes, which is four missed reports. (With a full report only every 5 minutes, this limit must grow to about 12 minutes, and the Last Will becomes the fast signal.) A Redis sorted set with the time as score finds them with one range query. This also catches a device that is connected but whose software hangs.

Add a **grace period**: alert only after, say, 3 minutes offline. A terminal in a shop with weak mobile reception would otherwise create an alert each minute (*flapping*). And if 5,000 devices of one operator go offline together, send one alert, not 5,000.

**Deep dive: time and duplicates.** Device clocks are wrong, sometimes by years after a battery change. So order and partition by the time *we received* it, and keep the device time as data. For duplicates and late messages, each device counts up a `seq`. The consumer ignores a `seq` that isn't greater than the last one. After a factory reset the counter restarts, so the device also sends a random *boot id* and the counter is compared only within one boot.

**Security and updates.** Each device has its own **X.509 certificate** (a signed file that proves an identity) and may publish only on its own topics. A stolen device is blocked alone. With one shared secret for the fleet, one opened device would compromise all. New firmware goes to 1 % first, then 10 %, then all, and stops automatically if error rates rise.

**Failure.**

| Dies | Then |
|---|---|
| Hot consumer | Messages wait in the stream; the dashboard shows "data from 10:42". Never show old data as current |
| Redis | Rebuild from the stream; complete after one report interval |
| Cold writer | Continue from the last saved offset; the stream must keep data longer than your longest repair, for example 3 days |
| Mobile network of a region | All devices reconnect at once afterwards. Devices wait a random time first |

**Trade-off: push or poll for the dashboard?** WebSockets would show changes at once, and need connection handling (`tooling/04_websockets.md` §5). The data is up to 30 seconds old anyway, so polling every 5 seconds is good enough and much simpler. I'd say this and move on.

**Follow-up questions.**

- *"Scale to 5 million devices."* The stream gets more shards, the consumers too, and Redis is split by device id. Report-on-change is then no longer optional because of the cost.
- *"Would you send payments over the same path?"* The same broker perhaps, but a different topic, rule and consumer. A flood of telemetry must not delay a payment.
- *"Why not write directly into PostgreSQL?"* In batches of 1,000 rows it could hold the *current state*. The 26 TB of history is the reason for files.

</details>

---

## Drill 6 — Distributed job scheduler (the staff-level closer)

**Prompt:** Cron-as-a-service: users register jobs (schedule + HTTP callback or task), at-least-once execution, no double-fire from a single trigger, horizontal scale, 1M jobs.

<details markdown="1">
<summary><strong>Hints</strong> (only if stuck)</summary>

- Three scheduler nodes look for due jobs at the same second. How do you avoid that all three start the same job, without electing a leader?
- A job runs for 20 minutes. Does your clock stand still?
- What do most people type as the minute when they write a cron job?

</details>

<details markdown="1">
<summary><strong>Model answer</strong></summary>

**Requirements.** Register, change, pause and delete a job; see its history. **Cron** is the Unix tool that starts commands on a schedule; `0 9 * * 1` means every Monday at 09:00. Each trigger creates exactly one *execution record*, and the callback is called at least once. Start within 5 seconds of the planned time in normal operation.

**Estimate.** The number of fires depends on the schedules, so state the assumption.

```text
1M jobs, each once per hour      ≈   280 fires/s on average
1M jobs, each once per minute    ≈ 17,000 fires/s
but: most people write minute 0  → up to 1M fires at 09:00:00
```

I design for the hourly average and treat the peak at :00 as the real problem. 280 fires per second are a few hundred small transactions. PostgreSQL handles that, and I'd *say so* instead of reaching for Cassandra.

**API.**

```text
POST  /v1/jobs   {"schedule": "0 9 * * 1", "timezone": "Europe/Zurich",
                  "callback_url": "https://…", "guarantee": "at_least_once"}
PATCH /v1/jobs/{id}              pause, change
GET   /v1/jobs/{id}/executions   history
```

The time zone is a field, because "09:00 in Zürich" is a different UTC time in summer and in winter.

**Data model.**

```sql
CREATE TABLE jobs (
    job_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id    bigint NOT NULL,
    schedule     text NOT NULL,
    timezone     text NOT NULL,
    callback_url text NOT NULL,
    enabled      boolean NOT NULL DEFAULT true,
    next_fire_at timestamptz NOT NULL
);
CREATE INDEX ON jobs (next_fire_at) WHERE enabled;

CREATE TABLE executions (
    execution_id  uuid PRIMARY KEY,
    job_id        bigint NOT NULL REFERENCES jobs,
    scheduled_for timestamptz NOT NULL,
    status        text NOT NULL,               -- pending | queued | succeeded | failed
    attempts      int NOT NULL DEFAULT 0,
    UNIQUE (job_id, scheduled_for)             -- one record per trigger
);
```

**Diagram.**

```text
API ─► PostgreSQL: jobs, executions
           ▲ 1 claim due jobs (SKIP LOCKED), write executions, advance next_fire_at
           │
  scheduler nodes 1..n ── 2 relay pending executions ──► queue (SQS)
                                                           │ 3
                                                           ▼
                                          worker pool ── 4 HTTP callback ──► customer
                                                    └─── 5 write the result, delete the message
```

**Deep dive: claiming.** Each scheduler node runs this in a loop. If it got a full batch of 100, it repeats at once; otherwise it waits a second:

```sql
BEGIN;
SELECT job_id, schedule, timezone, next_fire_at
FROM jobs
WHERE enabled AND next_fire_at <= now()
ORDER BY next_fire_at
LIMIT 100
FOR UPDATE SKIP LOCKED;

-- for each row, the application calculates the following time from the schedule
INSERT INTO executions (execution_id, job_id, scheduled_for, status)
VALUES (:execution_id, :job_id, :next_fire_at, 'pending')
ON CONFLICT (job_id, scheduled_for) DO NOTHING;

UPDATE jobs SET next_fire_at = :following_time WHERE job_id = :job_id;
COMMIT;
```

`FOR UPDATE` locks the selected rows until the commit. `SKIP LOCKED` tells the query to leave out rows that another transaction has locked, instead of waiting. **It is the most important phrase in this drill.** Node 1 gets jobs 1–100, node 2 at the same moment gets 101–200. N nodes share one table, and nobody needs a leader (`week1_databases/01_acid_and_isolation.md` §5).

⚠️ `next_fire_at` must move forward **in the same transaction as the claim**. If the worker did it after the execution, the job would still look due one second later, and the next poll would fire it again. The unique constraint on `(job_id, scheduled_for)` is the second line of defence.

**Deep dive: scheduling is not executing.** The scheduler only writes and forwards. A separate worker pool makes the calls. So both scale independently, and a slow job can't stop the clock.

When a worker receives a message from SQS, the message becomes invisible to others for the **visibility timeout**, for example 60 seconds. If the worker finishes, it deletes the message. If it dies, the message appears again and another worker takes it. That gives at-least-once. For a job that runs longer, the worker extends the timeout regularly.

**Deep dive: the guarantee is part of the product.** A worker calls the customer, the customer does the work, and the worker dies before it notes the result. The job is called again. So we send the execution id with each call (`Idempotency-Key: <execution_id>`), and the customer can recognise the repetition. Customers who can't may choose *at-most-once*: we mark the execution as done *before* the call and never retry. They accept that a call may be lost. Offering the choice in the API is better than hiding the problem.

**Deep dive: the peak at :00.** If 100,000 jobs are due at 09:00:00 and the claim loop handles 5,000 per second in total, the last starts 20 seconds late. Options: more nodes; larger batches; and **jitter**, which spreads jobs over, say, the first minute. Many customers don't need the exact second, so offer "any time within the hour" as a schedule. It also protects *their* servers.

**Failure.**

| Dies | Then |
|---|---|
| Scheduler node during the claim | Its transaction rolls back, the locks go, another node takes the rows |
| Scheduler node after the commit | The execution is `pending`; the relay of any node sends it |
| Worker | The visibility timeout ends, the message is delivered again |
| PostgreSQL primary | Nothing fires for about a minute, then the due jobs are found because `next_fire_at` is in the past |
| The customer's endpoint | Retries with backoff, then `failed` and a notification |

**Misfire policy.** After an outage of one hour, a job for every minute has missed 60 fires. Run all 60, one, or none? Usually "one, now" is right. Make it a setting per job.

**One tenant must not use everything.** Limit concurrent executions per customer, otherwise one customer with 200,000 slow callbacks fills the worker pool.

**Security.** Customers choose the callback URL, and our workers call it from inside our network. That's the SSRF risk of `week7_security_design/01_owasp_web_security.md` §4: accept only public addresses, don't follow redirects, and run the workers without access to internal services.

**Observability.** The main number is **schedule lag**: actual start minus planned start, p99. Then queue age, failure rate per tenant, and the number of `pending` executions older than a minute.

**Build or buy.** "This is essentially Celery beat with high availability, or a small part of Temporal. For real workflow needs I'd evaluate Temporal, or EventBridge Scheduler on AWS, before building." *Celery beat* is the scheduler process of Celery; only one may run, otherwise tasks are sent twice. *Temporal* is a workflow engine that saves each step, so long processes survive crashes. *EventBridge Scheduler* is AWS' managed service for exactly this problem.

**Follow-up questions.**

- *"100× more jobs?"* 28,000 fires per second are too much for one primary. Split `jobs` by `hash(job_id)` over several databases; every node serves some of them. No query needs all jobs together.
- *"What about 02:30 when the clocks change?"* In spring 02:30 doesn't exist, in autumn it happens twice. Decide and document: for example run at 03:00, and only on the first occurrence.
- *"How precise can it be?"* About a second with polling. For milliseconds, load the next minute's jobs into memory and use a timer there.
- *"Why not Redis with a sorted set?"* It's fast and works, but a job is a promise to a customer. I want it in a durable store with transactions.

</details>

---

## Drill 7 — The payment processing core (the one a Swiss payments team will ask)

**Prompt:** Design the API and backend that lets merchants authorize, capture, void and refund card payments through an acquirer. 2 000 merchants, 300 payments/s at peak, money must never be lost or duplicated, merchants get webhooks for every state change.

<details markdown="1">
<summary><strong>Hints</strong> (only if stuck)</summary>

- The acquirer doesn't answer within your timeout. Is the payment declined?
- Two capture requests for the same payment arrive together. The first takes all of the authorised amount. What stops the second?
- How would you find out that CHF 50 are missing?

</details>

<details markdown="1">
<summary><strong>Model answer</strong></summary>

**The words first.** The **acquirer** is the bank or company that processes card payments for merchants. **Authorize** reserves an amount on the card. **Capture** takes it, completely or partly. **Void** cancels an authorization before capture. **Refund** returns captured money. **Reversal** cancels an authorization whose outcome we don't know. (`domain/01_card_payments.md` §4.)

**Requirements.** Those four operations plus a query. Authorization p99 is dominated by the acquirer, about 1–3 seconds. Availability 99.95 % for authorizations. Invariants: captured ≤ authorized; refunded ≤ captured; one merchant request has at most one effect; every movement of money has a ledger entry.

**Estimate.**

```text
300 payments/s peak ÷ 5  = 60/s average ≈ 5M payments/day
× 5 KB (payment, attempts, ledger, events) ≈ 26 GB/day ≈ 9.5 TB/year
database: 300 × ~5 small transactions      ≈ 1,500 transactions/s at peak
waiting for the acquirer: 300/s × 1 s      ≈ 300 calls in progress (Little's law)
```

One PostgreSQL primary carries this. I partition by month and archive old data, since accounting records must be kept for ten years in Switzerland. The 300 waiting calls mean: async I/O or enough threads, and **no database connection held while waiting**.

**API.**

```text
POST /v1/payments                 {"amount": 5000, "currency": "CHF", "card_token": "tok_…"}
POST /v1/payments/{id}/capture    {"amount": 3000}
POST /v1/payments/{id}/void
POST /v1/payments/{id}/refunds    {"amount": 1000}
GET  /v1/payments/{id}
```

Amounts are integers in the smallest unit (5000 = CHF 50.00), because floating-point numbers can't represent most decimal fractions exactly. The currency is an ISO 4217 code.

**Every POST needs an `Idempotency-Key` header.** We store it with a unique constraint on `(merchant_id, key)`, together with a hash of the request and later the response.

| The key is | Answer |
|---|---|
| New | Do the work, store the response |
| Known and finished, same request | The stored response again |
| Known and still in progress | 409: try again soon |
| Known, but with a different request | 422: a mistake in the client |

You build this in `practice/U01_databases.md` P1.2.

**State machine.**

```text
authorizing ─┬─► authorized ─┬─► captured (part or all) ─► refunded (part or all)
             ├─► declined    └─► voided
             └─► unknown ─► authorized | declined | reversed
```

Only the methods of the payment object change the state, and each checks the transition. This is an **aggregate** (`week5_architecture/02_ddd_tactical.md` §2).

**Diagram.**

```text
merchant ─► gateway (TLS, API key, rate limit) ─► payment API ─► PostgreSQL primary
                                                      │            payments, ledger,
                                                      │            idempotency keys, outbox
                                                      ▼                  │ relay
                                               acquirer adapter          ▼
                                                      │            topic ─► webhook dispatcher ─► merchants
                                                      ▼                  └► analytics, risk
                                                  acquirer
   resolver job: finds "unknown", asks or reverses
   daily reconciliation: ledger ↔ acquirer settlement file ↔ bank statement
```

**One authorization, end to end.**

1. Transaction 1: insert the idempotency key and the payment as `authorizing`. Commit.
2. Call the acquirer, **outside any transaction**, with our own reference and a timeout a little above its p99.
3. Transaction 2: save the result, the outbox row and the response for the key. Commit.
4. Answer the merchant.

Why write *before* the call? If we crash during step 2, the row `authorizing` proves that something may have happened, and the resolver finds it.

**Deep dive: timeout ≠ declined.** This is what separates payments engineers from generic backend candidates.

```text
we ── authorize CHF 50 ──────────► acquirer ── approved, CHF 50 reserved
we ◄───────────── answer lost ──── acquirer
our timeout fires: we know NOTHING about the outcome
```

If we said "declined", the customer would try again, and CHF 50 would be reserved twice. So the state is `unknown`, and the merchant gets "pending" and later a webhook. The **resolver** asks the acquirer by our reference. If that isn't possible, it sends a reversal and repeats it until it's confirmed. (`practice/U00_foundations.md` P0.2, `practice/U10_payments_domain.md` P10.1.)

**Deep dive: two captures at the same time.** Reading, checking and writing in three steps lets both pass. One guarded statement does it in one step:

```sql
UPDATE payments
SET captured = captured + :amt, state = 'captured'
WHERE payment_id = :id
  AND state IN ('authorized', 'captured')
  AND captured + :amt <= authorized;
-- 1 row: allowed.  0 rows: refuse with 409.
```

PostgreSQL locks the row for the update. The second request waits, checks the condition again on the new values, and changes nothing. The alternative is `SELECT … FOR UPDATE`, which is right when the check needs more logic than one condition. In `practice/U01_databases.md` P1.1 you measure both. A capture that the acquirer must confirm needs the same care as the authorization: reserve the amount first, then call, then confirm or release.

**Deep dive: the ledger.** A single `balance` column can't explain itself. A **double-entry ledger** records each movement as at least two entries that sum to zero, and is only ever appended to. A capture of CHF 50.00 with a fee of CHF 0.75:

```text
entry   account                      amount (Rappen)
1       receivable from acquirer         +5000
2       owed to merchant 981             −4925
3       our fee income                     −75
                                 sum         0
```

Balances are sums over entries, perhaps cached. An error is corrected by a new, opposite entry, never by an update. A **deferred constraint trigger**, which PostgreSQL runs at commit, rejects a transaction whose entries don't sum to zero.

**Deep dive: webhooks to merchants.** The state change and an outbox row commit together. The dispatcher sends with an HMAC signature and a timestamp, retries with backoff for some days, then stops and shows the failure in the merchant's dashboard. Each merchant has its own queue or concurrency limit, so one dead endpoint can't stop the other 1,999 (`practice/U02_python.md` P2.2).

**Consistency choices.** Authorization and ledger choose consistency (**CP**): if the database can't confirm, decline rather than guess. Notifications and analytics choose availability (**AP**): late and repeated is fine. Reads that decide about money go to the primary, never to a replica.

**Security.** Card data goes from the browser or terminal directly to a tokenization service; we see only a token. A **PAN** (the card number) never enters our system, which keeps most of it out of the scope of **PCI DSS**, the card industry's security standard. Every query contains the merchant id, so nobody reads foreign payments (*BOLA*, `week7_security_design/01_owasp_web_security.md` §1). An audit log records who did what.

**Failure.**

| Fails | Then |
|---|---|
| Acquirer slow | Short timeout, circuit breaker, a limit on calls in progress. Clear refusals instead of a full system |
| Acquirer down | Refuse, or use a second acquirer if the contract exists. **Never** send the same payment to a second one while the first outcome is unknown |
| Our crash after the call | The row stays `authorizing`; the resolver treats it as `unknown` |
| Database primary | No authorizations for up to a minute or two. A synchronous standby, because an RPO above zero means lost money |

**Reconciliation.** Every day we compare three sources: our ledger, the acquirer's settlement file, and the bank statement (**camt.053**, the ISO 20022 message for an end-of-day statement). Each difference becomes a case that somebody closes. It's the safety net for everything else.

**Observability.** Authorization p99 and approval rate per acquirer, number and age of `unknown` payments, webhook age per merchant, open reconciliation differences. **SLO** (a target we measure ourselves against): 99 % of unknown outcomes resolved within 5 minutes.

**Follow-up questions.**

- *"Why not one distributed transaction with the acquirer?"* The acquirer doesn't offer it, and locks would be held during a network call. State machine, idempotency and reversal do the same job.
- *"Where would you split into services?"* Not at the start: payment, ledger and outbox gain from one transaction. The webhook dispatcher goes first, because its load and failures are different.
- *"10× traffic?"* Shard by `merchant_id`. Payments of a merchant stay together. Very large merchants get their own shard. Platform-wide reports move to an analytics store.
- *"How do you test this?"* An acquirer simulator that delays, duplicates and drops answers, and a test that checks the invariants after thousands of random runs: ledger sum zero, captured ≤ authorized.

**Grade yourself on:** did you say "unknown outcome" before being asked? idempotency key stored in the same transaction as the effect? reconciliation?

</details>

---

## Scoring every drill (log it — this feeds the review queue)

Give one point for each. Be strict: it counts only if you *said* it.

- ✅ estimated before designing
- ✅ stated the core trade-off with both sides
- ✅ narrated a request end-to-end
- ✅ answered "X dies, then what?" for every box
- ✅ named the observability signals
- ✅ finished inside 35 min

**≤ 3 checks: repeat the drill in 3 days with a different variant. Missed elements go into your notes for the site's review queue.**

A variant changes one requirement, so that you can't recite:

| Drill | Variant |
|---|---|
| 1 | Links expire after 10 minutes and may be opened only once |
| 2 | Limit by the *cost* of a request, not by the number |
| 3 | Groups of up to 500 people instead of followers |
| 4 | The provider sends no webhooks: you must ask it |
| 5 | Devices are connected only once per day |
| 6 | Jobs depend on each other: B starts after A |
| 7 | Merchants in the EU and Switzerland, with data kept in each region |

A log line is enough: `2026-12-22 · drill 4 · 4/6 · missed: failure of Redis, business metric · repeat 25.12`.

---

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
12. In the scheduler, why must `next_fire_at` be advanced in the claiming transaction?
13. What does reconciliation find that idempotency and retries can't?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** 301 is permanent: browsers may cache it, which saves requests. It breaks click counts and later changes, because the browser no longer asks. 302 is temporary: every click reaches the server. You keep analytics and control, and pay with load and one round trip per click.

**2.** The bucket stores the tokens and the time of the last refill. It adds `elapsed × rate` up to the capacity, and each request takes one. The sliding counter adds the current count and the overlapping part of the previous window. Use the bucket when clients work in bursts, for example a sync job after each hour, because burst size and sustained rate are separate settings.

**3.** `INCR` and `EXPIRE` are two commands. A crash between them leaves a counter that never expires. A Lua script makes them one atomic step. Fail-open keeps the API available without protection; fail-closed protects the backend and refuses users. The business decides, because it carries the cost of either error.

**4.** One post means one insert per follower, so 10 million followers are 10 million inserts and a blocked queue for everybody. Hybrid: push for normal authors; for very large accounts keep the posts in a small cache and merge them when a follower reads.

**5.** The provider waits only for a limited time. Slow work leads to a timeout, and the provider sends the event again, so you create duplicates under load. Also, a failure in business code would refuse an event that you could have saved. But you must verify and *store* the event before the 200.

**6.** In the same database as the effect, written in the same transaction, for example as the primary key `(provider, event_id)` of the inbox. A check in code has a gap between reading and writing in which a parallel request does the same. The constraint is checked atomically by the database, so exactly one insert wins.

**7.** A state machine that accepts only allowed transitions, and delivery in order per payment, such as a FIFO group. The state machine is non-negotiable, because a FIFO queue only keeps the order in which you received events.

**8.** The Last Will is a message that the broker publishes when a device disappears without a goodbye: it solves sudden disconnection. A retained message is the last value of a topic, given to each new subscriber at once: it solves "what is the state now?" for a dashboard that has just started.

**9.** The dashboard needs the current state in seconds; analysis needs the full history cheaply. Together, a heavy historical query would slow the live view. Tiers: Redis for the last state, a time-series database for per-device history if needed, and Parquet files in object storage for the 90 days.

**10.** `FOR UPDATE` locks the selected rows, and `SKIP LOCKED` leaves out rows that others have locked. Each node gets different jobs, so the database does the coordination. If a node dies, its transaction ends and its rows are free. No leader election is needed.

**11.** The payment becomes `unknown`. A resolver asks the acquirer by our reference or sends a reversal until it's confirmed. "Declined" is wrong because the acquirer may have approved. The customer would pay again, and the money would be reserved or taken twice.

**12.** Otherwise the job stays due after the claim commits, and the next poll, one second later, claims it again. Moving the time and writing the execution record in one transaction means that each trigger is claimed once.

**13.** Things that never entered your system: a webhook that never came, a payment that exists only at the acquirer, a wrong amount or fee, a bug in your own code. Retries and idempotency only protect messages you know about.

</details>
