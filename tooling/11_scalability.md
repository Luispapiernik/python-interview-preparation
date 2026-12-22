# Day 12 — Scalability and Performance

> Week 1 Day 6 covered scaling the *database*. This is the application and system tier.

---

## 1. The ladder — and the rule that precedes it

**Before anything: measure.** *"The most common scalability mistake is optimising something that isn't the bottleneck. Every scaling decision should start with a profile or a trace, not an intuition. **I've never once guessed the bottleneck correctly.**"*

| # | Move | Typical gain | Cost |
|---|---|---|---|
| 1 | **Fix the code** — algorithms, N+1, indexes | 10–1000× | Hours |
| 2 | **Cache** | 10–100× on reads | Invalidation |
| 3 | **Vertical scale** | 2–10× | Money, one restart |
| 4 | **Horizontal scale (stateless tier)** | Linear-ish | Requires statelessness |
| 5 | **Async / queue the work** | Removes it from the request path | Eventual consistency |
| 6 | **Shard / partition state** | Unbounded | **Enormous complexity** |

**Vertical vs horizontal:**

| | Vertical | Horizontal |
|---|---|---|
| Ceiling | **Hard** — biggest instance available | Effectively none |
| Complexity | **None** | Statelessness, LB, distributed state |
| Fault tolerance | **None — single point of failure** | Built in |
| Cost curve | Superlinear at the top end | Roughly linear |

> "Vertical first, because it's a config change and buys real headroom, and the cost curve only gets bad at the extreme. But it has a hard ceiling and gives you **no** fault tolerance — one instance is one outage. Horizontal is the real answer, and **its precondition is statelessness**: no session in local memory, no local file uploads, no in-process caches you rely on for correctness. Push state to Redis, the database, or object storage."

---

## 2. Back-of-envelope estimation — practise saying these out loud

```
1 day ≈ 86,400s ≈ 10⁵          1M/day ≈ 12 QPS        1B/day ≈ 12K QPS
Peak ≈ 2–3× average            Design for peak.

L1 cache            ~1 ns          Memory read           ~100 ns
SSD random read     ~100 µs        Datacenter RTT        ~500 µs
Redis GET           ~0.1 ms        Postgres simple query ~1 ms
Cross-continent RTT ~150 ms        Disk seek (HDD)       ~10 ms

One modern server: ~10–50K QPS for simple requests
1 KB × 1M/day ≈ 1 GB/day ≈ 365 GB/year
```

**Worked example — say it this way:**
> "10 million transactions a day. That's roughly 116 QPS average, so design for ~350 at peak. At 2 KB per transaction record that's 20 GB a day, 7 TB a year — so retention and partitioning matter, and a time-partitioned table with a `DROP TABLE` retention policy is the obvious move. 350 QPS is comfortably within one Postgres instance for writes, so I wouldn't shard; I'd be more concerned about the *read* patterns — reporting queries over a year of data is where this gets interesting, and that's a read replica or a separate OLAP store."

**That's the shape:** convert to QPS, apply a peak multiplier, compute storage, then say what the number *implies*.

---

## 3. Load balancing

**L4** routes on IP/port (fast, protocol-agnostic — AWS NLB). **L7** inspects HTTP — path/host routing, TLS termination, retries, header rewriting (ALB, nginx, Envoy, HAProxy).

| Algorithm | When |
|---|---|
| Round robin | Uniform request cost |
| **Least connections** | **Variable request duration — the sane default** |
| Least response time | Heterogeneous backends |
| **Consistent hash** | **Cache affinity — route the same key to the same node** |
| Random two-choices | Near-optimal, very cheap — pick two at random, take the less loaded |

> **"Power of two choices is worth knowing: pick two backends at random and send to the less loaded one. It gets you almost the benefit of least-connections with almost the cost of random, and no global state. It's what a lot of modern proxies actually do."**

**Health checks:** distinguish **liveness** ("restart it") from **readiness** ("remove from the pool"). *"Conflating them causes restart loops during a transient dependency outage — the app is alive, it just can't serve yet, and restarting makes it worse."*

⚠️ **gRPC/HTTP-2 gotcha** (Day 7): long-lived connections mean an L4 LB balances *connections*, not *requests*.

---

## 4. Caching

### The layers
Browser → CDN → API gateway → **application (Redis)** → in-process (`lru_cache`) → database buffer cache → materialized views.

### Patterns

| Pattern | Flow | Trade-off |
|---|---|---|
| **Cache-aside** | Read cache → miss → read DB → populate | Most common; first request after invalidation is slow |
| **Read-through** | Cache library fetches on miss | Cleaner code; couples you to the cache layer |
| **Write-through** | Write cache + DB together | Consistent, slower writes |
| **Write-behind** | Write cache, flush async | Fast, **risks loss** |
| **Refresh-ahead** | Refresh before expiry | No cold miss; wasted work on cold keys |

### The three failure modes — name all three

| Failure | Mechanism | Fix |
|---|---|---|
| **Stampede / dogpile** (thundering herd) | Hot key expires, 10,000 requests hit the DB simultaneously | **Single-flight**: one request takes a short lock (`SET key:lock NX PX 500`) and rebuilds while the others wait briefly or serve the stale value (stale-while-revalidate); or probabilistic early expiry |
| **Penetration** | Repeated requests for keys that don't exist bypass the cache | Cache the negative result with a short TTL, or a Bloom filter |
| **Avalanche** | Many keys expire at the same instant | **Jitter the TTLs** |

> **"TTL jitter is the one-line fix people skip. If you populate 10,000 keys during a deploy with the same TTL, they all expire in the same second and you've built a scheduled outage. `ttl = base + random(0, base * 0.1)` costs nothing."**

**Invalidation strategies:** TTL (simple, stale window) · explicit on write (correct, easy to miss a path) · **versioned keys** (`user:123:v7` — never invalidate, just bump; old keys age out) · event-driven from the outbox.

> **Versioned keys are underused:** *"Instead of deleting on write you bump a version in the key. Nothing to invalidate, no race between delete and repopulate, and old entries fall out via TTL. It costs memory and it's very hard to get wrong."*

---

## 5. Async work and queues

**Move anything out of the request path that the user doesn't need to wait for:** emails, PDF generation, webhooks, report building, image processing, third-party calls that can retry.

```
POST /reports  →  enqueue job  →  202 Accepted + status URL
                       ↓
                  worker pool  →  writes result  →  client polls or gets a webhook
```

**Queue essentials — Week 4 Day 23 covered the messaging semantics; the *scaling* concerns:**

- **Competing consumers** — scale by adding workers
- **Visibility timeout / ack deadline** — must exceed the longest processing time or you get duplicate processing
- **DLQ** — with an alarm on depth > 0
- **Priority queues** — separate queues, not priority fields, so a flood of low-priority work can't starve high
- **Queue depth is your best autoscaling signal** — better than CPU, because it directly measures unserved demand
- **Backpressure** — bounded queues; reject or shed rather than accumulate unboundedly

> **"An unbounded queue is a hidden outage. It looks healthy — nothing is erroring — while latency climbs to hours. I'd rather return 503 immediately than accept work I can't do in a useful timeframe. **Failing fast is a feature.**"**

---

## 6. Rate limiting and load shedding

| Algorithm | Behaviour |
|---|---|
| **Token bucket** | Tokens refill at a rate; each request takes one. **Allows bursts.** Most common. |
| Leaky bucket | Fixed outflow rate; smooths bursts entirely |
| Fixed window | Simple; **allows 2× at a window boundary** |
| **Sliding window** | Accurate, more expensive |

```python
# Distributed rate limit MUST be atomic — read-then-write is a race
LUA = """
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c
"""
```
> "In a distributed setting the counter has to be atomic — a read-then-write across instances is a race that lets the limit be exceeded by however many instances you have. A Lua script in Redis makes it one atomic operation. **And you have to decide fail-open vs fail-closed when Redis is down: for a public API I'd fail open to preserve availability; for a payment write path I'd fail closed, because letting unlimited writes through is worse than rejecting them.**"

**Load shedding** — under overload, reject low-priority work early to protect the rest. *"Shedding 10% deliberately beats degrading 100%."*

---

## 6b. Resilience patterns — what keeps one slow dependency from taking you down

The failure that actually cascades isn't a dependency that's *down* (fast errors are cheap); it's one that's **slow**. Every request waiting on it holds a thread, a connection, a slot — until your own service has nothing left and starts timing out its callers, who do the same. Four patterns stop that chain:

| Pattern | What it does | Key detail |
|---|---|---|
| **Timeout** | Bound how long you wait | Most HTTP clients default to *no* timeout. Derive it from the dependency's measured p99 (plus margin), not a round number; set connect and read timeouts separately |
| **Retry with backoff + jitter** | Recover from transient failures | Only for **idempotent** operations (or with an idempotency key); exponential backoff with **full jitter** (`sleep(random.uniform(0, base * 2**attempt))`) so clients don't retry in lockstep; cap attempts and keep a **retry budget** (e.g. retries ≤ 10 % of traffic) so retries can't multiply load during an outage |
| **Circuit breaker** | Stop calling a dependency that's clearly failing | **Closed** (normal, counting failures) → **Open** after a threshold (fail immediately, no call) → **Half-open** after a cool-down (let a few trial calls through; success closes, failure re-opens). Fails fast and gives the dependency room to recover |
| **Bulkhead** | Isolate resources per dependency | Separate pools/semaphores per downstream (e.g. 20 concurrent calls to the acquirer, 10 to the FX service), so one slow dependency exhausts only its own compartment |

### Deadlines, not a timeout per hop

A **timeout** bounds one wait. A **deadline** is the absolute moment by which the *whole* operation must be finished. The difference matters as soon as calls are nested: an API with a 2-second promise calls service A, which calls service B. If every hop has its own 2-second timeout, the request can take far longer than 2 seconds — and B keeps working for a caller that has already given up.

- **Propagate the remaining budget.** Each downstream call gets what's left, minus a little for its own response handling (gRPC does this for you — `tooling/06_rpc_grpc.md` §2).
- **One request has several timeouts:** DNS, TCP connect, TLS handshake, read inactivity, the end-to-end deadline, and the load balancer's own limit. In most HTTP clients a "5-second read timeout" is per read, *not* a 5-second total.
- **Budget the stages.** If you must answer in 2 seconds and connecting took 1.9, the query has 0.1 left. Measure the stages, or you'll tune the wrong one.

### Retry amplification

Retries add traffic exactly when a dependency is unhealthy, and layers multiply: if the API, the worker and the database driver each make up to 3 attempts, **one user request can become 27 attempts** on the database. Two rules prevent it:

1. **Retry at one layer** — the one that knows whether the operation is safe to repeat and whether another attempt is still worth it.
2. **Bound the total** with a deadline and a retry budget, not just a per-layer count.

Reliability isn't something TCP, or a retry library, gives you. It is an end-to-end property of the system: its policies and its application contracts.

### The arithmetic of a queue

With arrival rate λ and service rate μ, a queue only absorbs *temporary* differences. If λ > μ for long, the backlog grows by λ − μ every second, whatever the queue's size. **A queue doesn't create capacity; it delays the moment you notice you don't have it.** An unbounded one turns overload into memory exhaustion; a bounded one forces a decision:

- **Backpressure** — tell the producer to slow down: block, or answer `429`/`503` with `Retry-After`.
- **Load shedding** — drop what matters least, chosen in advance: analytics events, expensive reports, fresh dashboards (serve them from cache).
- **Bounded concurrency** — a pool, a semaphore or a worker limit per dependency, so a slow database can't collect every request you have.
- **Bulkheads by workload** — separate limits for payment calls, reports and search. If reports get slow, they must not consume the workers that take payments.

### The answer that puts it together

> 🎯 **"How do you protect a service from a slow dependency?"** — "Timeouts first, derived from the dependency's p99, because without them every other pattern is moot. Retries only where the call is idempotent, with exponential backoff, full jitter and a retry budget — otherwise retries turn a partial outage into a total one. A circuit breaker so that once it's clearly failing we fail fast instead of queueing against it, and bulkheads so it can only exhaust its own pool. And for payments specifically: a timeout is an *unknown outcome*, not a failure, so the retry carries the same idempotency key." The hub's retry-storm/circuit-breaker simulator (top of this chapter) shows the difference in numbers; practice project P0.2 builds it.

---

## 7. Autoscaling

**Metrics, in order of usefulness:** **queue depth** (best — measures demand directly) > **request latency** > RPS > CPU (worst — a lagging indicator).

**The pitfalls:**

- **Scale-up must be faster than scale-down** — asymmetric thresholds and cooldowns prevent flapping
- **Cold start** — new instances take time to be useful; **predictive/scheduled scaling** for known traffic patterns beats reactive
- ⚠️ **Autoscaling the app tier can kill the database** — more instances means more connections. **This is exactly the Lambda + RDS Proxy problem** from Week 3 Day 16.

> "The failure I'd watch for is scaling the stateless tier into a stateful bottleneck. You add ten application instances under load, each opens a connection pool, and now Postgres is at `max_connections` and everything fails. **The app tier scales; the database doesn't, at least not the same way.** So connection pooling through PgBouncer or RDS Proxy is a *precondition* for autoscaling, not an optimisation."

---

## 8. Load testing

| Type | Question it answers |
|---|---|
| **Load** | Does it meet SLO at expected traffic? |
| **Stress** | Where does it break, and **how**? |
| **Spike** | Can it absorb a sudden 10×? |
| **Soak** | Does it degrade over hours? (**leaks, connection exhaustion, disk fill**) |

**Tools:** k6 (JS, excellent), Locust (Python), Vegeta, wrk — and `practice/harness/hammer.py` for the practice projects.

**Closed vs open load — and coordinated omission.** A *closed-loop* tester (N virtual users, each sending the next request when the previous answers) slows down when the server slows down, so it quietly sends *less* load exactly when the system struggles, and the latencies it records leave out the time requests would have waited. That bias is **coordinated omission** (Gil Tene). Real users arrive at their own pace — use an **open-loop** tester that sends at a fixed arrival rate (`k6` constant-arrival-rate, `hammer.py --rps`) and measure latency from the *intended* send time. `hammer.py` prints both and warns when they diverge.

**Little's law** connects the numbers you measure: *requests in flight = arrival rate × time in system*. At 500 rps and 200 ms latency there are ~100 requests in flight; if your workers or connection pool hold fewer than that, requests queue and latency climbs until the equation balances again. It's how you size pools and how you sanity-check a load-test result.

> "**Soak testing is the one people skip and it catches the worst bugs** — memory leaks, file descriptor leaks, connection pool exhaustion, and disk filling with logs. Those don't appear in a ten-minute load test; they appear at 4am on day three. And I'd load test against a realistic data volume — a query that's fast on 10,000 rows and pathological on 10 million is the most common production surprise, and it's an index problem you can only see with real cardinality."

---

## 9. Lab

```bash
pip install locust
# Or: brew install k6
k6 run --vus 100 --duration 60s script.js
```

1. Baseline a FastAPI endpoint. Record p50/p95/p99 and max RPS.
2. Add an N+1 query. **Measure the degradation.** Fix it. Measure again.
3. Add Redis cache-aside. Measure hit rate and latency change.
4. **Trigger a stampede**: 1000 concurrent requests on one expired hot key. Then fix with a lock.
5. **Trigger an avalanche**: populate 10k keys with identical TTLs. Watch the cliff. Add jitter.
6. Implement a token-bucket limiter with the Lua script. Verify it holds under concurrency.
7. Move a slow operation to a queue; return 202 + status URL. Compare p99.
8. Soak test for 2 hours. Graph memory and fd count. **Look for the slope.**
9. Do a back-of-envelope for a system you know, out loud, in under 3 minutes.
10. **Design the overload.** Workers process 80 jobs/s; producers create 120 jobs/s for ten minutes. Compute the backlog growth per second and after ten minutes, and how long it takes to drain once producers drop to 50/s. Then decide: queue bound, what the producer gets when it's full, priorities, what you shed first, and the alert (queue *age* tells you more than depth). Finish by explaining why adding retries makes it worse. *(Answer: +40/s → 24,000 jobs; draining at 80 − 50 = 30/s takes 800 s, about 13 minutes.)*

---

## 10. 🎯 Interview answer

**Q: "How would you scale this system?"**
> "First I'd measure — I want a profile or a trace before I decide anything, because I've never guessed a bottleneck correctly. Then in order of cost:
>
> **Fix the code.** N+1s, missing indexes, algorithmic problems. This is usually the biggest win and it's free.
>
> **Cache** where the read pattern justifies it, being deliberate about invalidation and watching for stampede, penetration, and avalanche — TTL jitter is a one-line fix people skip.
>
> **Vertical scale**, because it's one restart and buys real headroom — but it has a hard ceiling and gives no fault tolerance.
>
> **Horizontal scale**, whose precondition is statelessness. That's where I'd check for session state in local memory, local file writes, in-process caches treated as authoritative.
>
> **Move work out of the request path** into queues for anything the user doesn't need synchronously, with a bounded queue so backpressure is real rather than an unbounded latency climb.
>
> **Shard last**, and only with a clear reason, because the shard key is close to irreversible.
>
> **The two things I'd watch throughout:** autoscaling the app tier into a database connection limit — which is why pooling is a precondition for autoscaling, not an optimisation — and that queue depth is a much better autoscaling signal than CPU, because it measures unserved demand directly rather than lagging behind it."

---

## 11. Self-check

1. What precedes every scaling decision?
2. Vertical vs horizontal — the ceiling, the complexity, the fault tolerance.
3. What is the precondition for horizontal scaling? Name three violations.
4. 10M requests/day is how many QPS? What peak do you design for?
5. L4 vs L7. What's power-of-two-choices?
6. Liveness vs readiness — what breaks if you conflate them?
7. Name the five caching patterns and one trade-off each.
8. Stampede vs penetration vs avalanche — mechanism and fix for each.
9. What are versioned cache keys and why are they hard to get wrong?
10. Why is an unbounded queue a hidden outage?
11. Why must a distributed rate limiter be atomic? Fail-open or fail-closed?
12. Best autoscaling signal, and why CPU is the worst?
13. How can autoscaling the app tier cause an outage?
14. What does soak testing catch that load testing doesn't?
15. Name the four resilience patterns for a slow dependency and the key detail of each.
16. What is coordinated omission, and how does an open-loop load test avoid it?
17. 400 rps at 250 ms latency — how many requests are in flight, and what does that tell you about pool size?

**Tomorrow: Git internals and GitHub Actions.**
