# Day 12 — Scalability and Performance

> `week1_databases/06_scaling.md` covers scaling the *database*. This chapter covers the application and the system around it.

**What you will be able to do after this chapter:** estimate the capacity a system needs, and say which part breaks first; explain why latency explodes before a resource is full; choose between better code, a cache, a queue and more machines; write a rate limiter and a circuit breaker; and run a load test whose numbers you can trust.

**Words used everywhere:** *throughput* is how many requests are completed per second (rps, or QPS, queries per second). *Latency* is how long one request takes. *Capacity* is the throughput a system can sustain while its latency is still acceptable. *Scalability* means that you can raise the capacity by adding resources.

---

## 1. The ladder — and the rule that precedes it

### 1.1 The problem: scaling the wrong thing

An endpoint needs 900 ms at noon. Somebody doubles the number of application servers. The latency gets *worse*. The time was spent in a database query without an index, and now twice as many servers send it.

**Before anything: measure.** *"The most common scalability mistake is optimising something that isn't the bottleneck. Every scaling decision should start with a profile or a trace, not an intuition, because guesses about bottlenecks are usually wrong."*

The **bottleneck** is the one resource that limits the throughput. Improving anything else changes little or nothing. For the time of one request, **Amdahl's law** gives the numbers: if a part takes 80 % of the time and becomes 10 times faster, the total falls from 100 to 20 + 8 = 28, so 3.6 times faster. If you make the other 20 % ten times faster, the total falls from 100 to 82.

How to find it: a trace shows which hop takes the time (`tooling/10_observability.md` §2), a profiler shows which function (`week2_python/08_profiling_performance.md`), and `pg_stat_statements` shows which query uses the database.

### 1.2 The ladder

Climb it from the top. Each step usually costs more and is harder to undo than the previous one.

| # | Move | Typical gain | Cost |
|---|---|---|---|
| 1 | **Fix the code** — algorithms, N+1 (one query per item of a list), indexes | 10–1000× on the bad path | Hours |
| 2 | **Cache** (§4) | 10–100× on reads | Stale data, invalidation |
| 3 | **Vertical scale**: a bigger machine | 2–10× | Money, one restart |
| 4 | **Horizontal scale**: more machines (stateless tier) | Close to linear, until a shared resource is full | Requires statelessness |
| 5 | **Async / queue the work** (§5) | Removes it from the request path | The result comes later |
| 6 | **Shard / partition state**: split the data over several databases | Grows with the number of nodes | **Enormous complexity** |

### 1.3 Vertical or horizontal

| | Vertical | Horizontal |
|---|---|---|
| Ceiling | **Hard**: the biggest machine you can buy | Very high for a stateless tier |
| Complexity | **None** | Statelessness, load balancer, distributed state |
| Fault tolerance | **None — single point of failure** | Built in, if the rest can carry the load |
| Cost curve | More than linear at the top end | Roughly linear |

Horizontal scaling has one precondition: **statelessness**. Any instance must be able to serve any request, so nothing that matters may live only inside one instance. Typical violations:

| Violation | What the user sees with two instances | Fix |
|---|---|---|
| Login session in process memory | Logged out on every second request | Session in Redis or the database, or a signed token |
| Uploaded file on the local disk | The file exists on one server only | Object storage such as S3 |
| In-process cache used as the truth | Two servers give two different answers | Shared cache, or a short TTL if a small difference is acceptable |
| A counter or lock in memory | Limits are doubled, a job runs twice | Redis or the database |
| A scheduler inside the web process | The nightly job runs once per instance | One separate scheduler, or a database lock |

### 1.4 The section in one minute

> "Vertical first, because it's a config change and buys real headroom, and the cost curve only gets bad at the extreme. But it has a hard ceiling and gives you **no** fault tolerance — one instance is one outage. Horizontal is the real answer, and **its precondition is statelessness**: no session in local memory, no local file uploads, no in-process caches you rely on for correctness. Push state to Redis, the database, or object storage."

---

## 2. Back-of-envelope estimation — practise saying these out loud

### 2.1 The numbers to know

Orders of magnitude, not exact values:

```text
1 day ≈ 86,400 s ≈ 10⁵ s        1 M/day ≈ 12 QPS        1 B/day ≈ 12,000 QPS
Peak ≈ 2–3× average             (more for lunch-time or campaign traffic). Design for the peak.

L1 cache (inside the CPU)  ~1 ns          Main memory read           ~100 ns
SSD random read            ~100 µs        Round trip in a datacentre ~500 µs
Redis GET, server side     a few µs       … including the network    ~0.5 ms
Simple indexed SQL query   ~1 ms          Hard disk seek             ~10 ms
Zürich–California and back ~150 ms

1 KB × 1 M/day ≈ 1 GB/day ≈ 365 GB/year
```

(1 ms = 1,000 µs = 1,000,000 ns.) What can one server do? It depends on the work, not on the server. nginx serves tens of thousands of small static files per second. One Python process that does 8 ms of its own computing per request can never do more than 1,000 / 8 = 125 requests per second per core. So estimate from the *CPU time per request*, which you can measure.

### 2.2 Little's law: how many at the same time?

**Requests in progress = arrival rate × time each one stays.** Written `L = λ × W` (λ is the Greek letter lambda).

Think of a café: 2 guests arrive per minute and each stays 30 minutes, so on average 60 guests are inside. It holds for every stable system, whatever happens inside, as long as you use averages.

| Question | Calculation |
|---|---|
| 500 rps at 200 ms: how many requests are in progress? | 500 × 0.2 = **100** |
| 350 rps, each holds a DB connection for 20 ms: connections in use? | 350 × 0.02 = **7** |
| 40 threads, 200 ms per request: the highest throughput? | 40 / 0.2 = **200 rps** |
| Latency rises from 200 ms to 2 s at 500 rps | 500 × 2 = **1,000** in progress: ten times more memory, sockets, connections |

The third row is the law turned around, and it is the most useful form: **throughput limit = slots ÷ holding time**. A "slot" is a thread, a connection, or a permit of a semaphore (a counter that allows at most N users at a time). The last row shows why a slow dependency is dangerous: the load didn't change, but the number of occupied slots did.

### 2.3 Utilisation: why 95 % busy is already too late

*Utilisation* is the busy share of a resource: arrival rate × service time ÷ number of servers. If requests arrived like trains, one exactly every 100 ms, and each needed 99 ms, a server at 99 % would have no queue. Real requests arrive at random moments. Sometimes three come together, and two wait.

For random arrivals, random durations and one server, queueing theory gives a simple formula: **average time = service time ÷ (1 − utilisation)**. (The model is called M/M/1.) The table uses it for requests of 100 ms on average. The last column is the same model for eight servers that share one queue (the *Erlang C* formula):

| Utilisation | One server: average | One server: p99 | Eight servers, one queue: average |
|---|---|---|---|
| 50 % | 200 ms | 0.9 s | 101 ms |
| 80 % | 500 ms | 2.3 s | 129 ms |
| 90 % | 1,000 ms | 4.6 s | 188 ms |
| 95 % | 2,000 ms | 9.2 s | 311 ms |

Three lessons:

- Latency doesn't rise in a straight line. From 80 % to 90 % the load grows by one eighth and the average time doubles. This bend is called the **knee**.
- The p99 suffers long before the average looks bad.
- Many servers with one common queue are much better than one, because a slow request blocks only one of them. That is an argument for one shared pool.

So plan for about 60–70 % at peak. The rest is needed for randomness, for the failure of an instance and for the time until new instances start.

### 2.4 Capacity planning, worked through

*"10 million card transactions per day. What do we need?"* Say every step aloud, and name your assumptions.

```text
1. Rate       10,000,000 / 86,400                       ≈ 116 per second on average
              peak factor 3 (assumption)                ≈ 350 per second

2. App        measured: 8 ms CPU per request            → 125 rps per core at 100 %
              at 60 % utilisation                       →  75 rps per process (one core each)
              350 / 75 = 4.7                            →   5 processes
              one of two zones may fail                 →   5 per zone = 10 processes

3. Database   a request holds a connection for 20 ms    → 350 × 0.02 = 7 in use at peak
              10 processes × pool of 4                  =  40 connections (default limit: 100)

4. Storage    2 KB per transaction, indexes included    →  20 GB per day ≈ 7.3 TB per year

5. Network    350 × 4 KB in and out                     ≈ 1.4 MB/s, irrelevant

6. Partner    the acquirer allows us 400 rps            ← only 14 % above our peak
```

(A *zone* is a separate datacentre of the same cloud region.) The numbers are not the answer. What they *imply* is:

> "Five processes carry the peak, ten survive the loss of a zone. 350 writes per second fit comfortably on one Postgres instance, so I wouldn't shard. 7 TB per year is the real database topic: a table partitioned by month, where old data goes away with `DROP TABLE` instead of a huge `DELETE`, and reports over a year of data on a replica or a separate analytics database. **The first thing to break is not ours: the acquirer's limit is only 14 % above our peak.** So I'd negotiate that limit, and put a queue or a rate limiter in front of it."

**That's the shape:** convert to QPS, apply a peak factor, divide by the measured capacity per unit, compute storage, then say what the numbers *imply* and what breaks first.

Afterwards you replace the assumptions with measurements: the peak factor from your traffic graph, the CPU time per request and the knee from a load test (§8). Repeat the calculation when the traffic has grown by half. A plan is good for one order of magnitude at most.

---

## 3. Load balancing

### 3.1 What it does, and at which level

A **load balancer** receives all requests and gives each to one of several identical instances (the *pool*). It also notices broken instances and stops using them.

- **L4** (layer 4, transport) sees IP addresses and ports. It chooses an instance per *connection*. Fast, works for any protocol. Example: AWS Network Load Balancer.
- **L7** (layer 7, application) reads HTTP. It chooses per *request*, can route by path or host, ends TLS, adds headers and retries. Examples: AWS Application Load Balancer (ALB), nginx, Envoy, HAProxy.

Details and diagrams are in `week3_infra/06_networks.md` §7.

⚠️ **The gRPC and HTTP/2 trap:** these protocols send many requests over one long-lived connection. An L4 balancer distributes the *connection* once, and then all requests of that client go to the same instance. Two clients and ten instances: eight instances are idle. Use an L7 balancer that understands HTTP/2, or balance in the client.

### 3.2 The algorithms

| Algorithm | How it chooses | When |
|---|---|---|
| Round robin | One after the other | Requests cost about the same. The default of ALB and nginx |
| **Least connections** (ALB: *least outstanding requests*) | The instance with the fewest requests in progress | **Durations vary**: exports next to small reads |
| Least response time | The instance that answered fastest recently | Unequal machines. ⚠️ An instance that fails in 1 ms looks fast |
| **Consistent hash** | The same key goes to the same instance | **Cache affinity**: each instance keeps its own part of the data in memory |
| Random two choices | Two at random, then the less loaded one | Large pools, several balancers |

**Round robin with one slow instance.** Ten instances get 10 rps each. One becomes slow, 5 seconds instead of 50 ms. Round robin continues to send it 10 rps, so by Little's law 50 requests are stuck there, and 10 % of the users wait. Least connections sees 50 requests in progress and sends almost nothing more.

**Consistent hash.** With `hash(key) % N`, a change of N moves nearly every key to another instance, and all their caches are cold. Consistent hashing moves only about 1/N of the keys. The mechanism, with code, is in `week1_databases/06_scaling.md` §5.

### 3.3 The power of two choices

With several load balancers, none knows the complete load of the pool, and asking all instances for each request is expensive. Pure chance is cheap, but uneven. The compromise is to ask only two:

```python
import random


def spread(choices: int, requests: int = 1_000, servers: int = 100, seed: int = 1) -> int:
    """Send every request to the least loaded of `choices` random servers. Return the maximum load."""
    rng = random.Random(seed)
    load = [0] * servers
    for _ in range(requests):
        best = min((rng.randrange(servers) for _ in range(choices)), key=load.__getitem__)
        load[best] += 1
    return max(load)


print("average load", 1_000 // 100)
for choices in (1, 2, 3):
    print(choices, "random choice(s): busiest server has", spread(choices))
```

```text
average load 10
1 random choice(s): busiest server has 18
2 random choice(s): busiest server has 12
3 random choice(s): busiest server has 12
```

The second choice removes most of the unevenness; the third adds almost nothing. There is another benefit: if everybody chose the *globally* least loaded instance from slightly old data, all would hit the same one at the same time. Two random candidates avoid that.

> **"Power of two choices: pick two backends at random and send to the less loaded one. You get almost the benefit of least-connections at almost the cost of random, without global state."** Envoy's least-request policy works this way, and nginx offers it as `random two least_conn`.

### 3.4 Health checks

The balancer asks each instance regularly whether it is fine. Distinguish **liveness** ("is the process broken? then restart it") from **readiness** ("can it take traffic now? if not, take it out of the pool, but let it live").

*"Conflating them causes restart loops during a transient dependency outage — the app is alive, it just can't serve yet, and restarting makes it worse."* If the liveness check queries the database and the database is slow for 30 seconds, all instances are restarted at once and come back with empty caches and hundreds of new connections. `week3_infra/07_kubernetes.md` §3 shows the configuration.

---

## 4. Caching

### 4.1 When a cache helps, in numbers

A **cache** keeps a copy of a result in a place that is faster to reach. It helps when the same data is read much more often than it changes. The key figure is the **hit rate**: the share of reads answered by the cache.

A summary needs 20 ms from the database and 1 ms from Redis (an in-memory data store that many instances can share). There are 1,000 reads per second:

| Hit rate | Average latency | Queries that reach the database |
|---|---|---|
| 0 % (no cache) | 20 ms | 1,000 per second |
| 90 % | 1 + 0.10 × 20 = 3 ms | 100 per second |
| 95 % | 1 + 0.05 × 20 = 2 ms | 50 per second |
| 99 % | 1 + 0.01 × 20 = 1.2 ms | 10 per second |

Read the last column downwards and then upwards. Falling from 99 % to 95 % looks harmless, but the database gets *five times* the load. This is the hidden risk: after a year of growth the database can no longer work without the cache, and an empty Redis is an outage. Ask regularly: "what happens if the cache is empty at peak?"

**Don't cache** what must be correct at this moment. An account balance is read from the ledger before money moves; a copy that is ten seconds old may approve money that is gone.

### 4.2 The layers

A request can find its answer in many places, from near to far:

```text
browser → CDN → API gateway → in-process cache → Redis → materialized view → database buffer cache → disk
```

A *CDN* (content delivery network) keeps copies of files in many cities. An *in-process cache* (`functools.lru_cache`) is the fastest, but each process has its own copy, so instances can disagree. A *materialized view* is a query result stored as a table. The *buffer cache* is the database's own memory for pages.

### 4.3 The patterns

| Pattern | Flow | Trade-off |
|---|---|---|
| **Cache-aside** | The application reads the cache; on a miss it reads the database and stores the result | The most common. The first request after a miss is slow |
| **Read-through** | The same, but the cache library does the loading | Cleaner code; ties you to the library |
| **Write-through** | A write goes to the cache and the database together | The cache is fresh, writes are slower. If one of the two fails, they differ |
| **Write-behind** | A write goes to the cache; the database gets it later | Fast writes, **data is lost if the cache dies first**. Not for money |
| **Refresh-ahead** | Popular entries are renewed before they expire | No slow request; work is wasted on entries nobody reads |

Cache-aside in code, and the race between a reader and a writer, are in `week1_databases/06_scaling.md` §6.

### 4.4 Failure 1: the stampede

A dashboard summary is cached for 10 minutes. The query takes 200 ms, and 500 requests per second read it. At the moment the entry expires, every request misses, and for 200 ms every request starts the same query: about 100 identical queries. The database gets slower, so the queries take longer, so even more requests miss. This is a **stampede** (also *dogpile* or *thundering herd*).

The remedies are **single-flight** (one request rebuilds, the others wait for its result) and **stale-while-revalidate** (one rebuilds, the others get the old value at once). Measured:

```python
import asyncio
import time
from collections.abc import Awaitable, Callable


class Database:
    def __init__(self) -> None:
        self.queries = 0

    async def load(self, key: str) -> str:
        self.queries += 1
        await asyncio.sleep(0.2)                             # an expensive query: 200 ms
        return f"summary of {key}"


class Cache:
    def __init__(self, db: Database, ttl: float) -> None:
        self.db, self.ttl = db, ttl
        self.data: dict[str, tuple[str, float]] = {}         # key -> (value, expires at)
        self.building: dict[str, asyncio.Task[str]] = {}     # key -> rebuild in progress

    async def rebuild(self, key: str) -> str:
        value = await self.db.load(key)
        self.data[key] = (value, time.monotonic() + self.ttl)
        return value

    async def plain(self, key: str) -> str:                  # cache-aside
        value, expires = self.data.get(key, ("", 0.0))
        return value if time.monotonic() < expires else await self.rebuild(key)

    def start_or_join(self, key: str) -> asyncio.Task[str]:
        if key not in self.building:
            task = asyncio.create_task(self.rebuild(key))
            self.building[key] = task
            task.add_done_callback(lambda _: self.building.pop(key))
        return self.building[key]

    async def single_flight(self, key: str) -> str:          # one rebuilds, the others wait for it
        value, expires = self.data.get(key, ("", 0.0))
        return value if time.monotonic() < expires else await asyncio.shield(self.start_or_join(key))

    async def stale_while_revalidate(self, key: str) -> str:  # one rebuilds, nobody waits
        value, expires = self.data.get(key, ("", 0.0))
        if time.monotonic() >= expires:
            task = self.start_or_join(key)
            return value or await asyncio.shield(task)
        return value


async def measure(name: str) -> None:
    db = Database()
    cache = Cache(db, ttl=0.5)
    read: Callable[[str], Awaitable[str]] = getattr(cache, name)
    await cache.rebuild("m42")                               # warm cache, it expires after 0.5 s
    db.queries, slowest = 0, 0.0

    async def request() -> None:
        nonlocal slowest
        start = time.perf_counter()
        await read("m42")
        slowest = max(slowest, time.perf_counter() - start)

    tasks = []
    for _ in range(500):                                     # 500 requests in about one second
        tasks.append(asyncio.create_task(request()))
        await asyncio.sleep(0.002)
    await asyncio.gather(*tasks)
    print(f"{name:<24}{db.queries:>4} queries, slowest request {slowest * 1000:4.0f} ms")


async def main() -> None:
    for name in ("plain", "single_flight", "stale_while_revalidate"):
        await measure(name)


asyncio.run(main())
```

```text
plain                     81 queries, slowest request  202 ms
single_flight              2 queries, slowest request  206 ms
stale_while_revalidate     2 queries, slowest request    0 ms
```

(The exact numbers vary. In this run the entry expired twice, so 2 queries is the minimum; on a faster machine it expires only once.) `building` maps a key to the running rebuild. The first request creates the task, the others find it and wait for the same one. `asyncio.shield` protects the shared task: if one waiting client disconnects, the rebuild continues for the others. A real stale-while-revalidate also needs an upper limit for the age, for example "at most one minute older than the TTL".

This works inside one process. Ten instances still send ten queries, which is often good enough. If it isn't, use a lock in Redis:

```python
# single_flight.py
import asyncio
import random
import secrets
from collections.abc import Awaitable, Callable

import redis.asyncio as redis

r = redis.Redis(decode_responses=True)
release = r.register_script("""
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
""")


async def cached(key: str, load: Callable[[], Awaitable[str]], ttl: int) -> str:
    lock, token = f"{key}:lock", secrets.token_hex(8)
    for _ in range(100):                                     # wait at most about 2 seconds
        if (value := await r.get(key)) is not None:
            return value
        if await r.set(lock, token, nx=True, px=2000):       # only one caller gets the lock
            try:
                if (value := await r.get(key)) is None:      # maybe somebody finished just before us
                    value = await load()
                    await r.set(key, value, ex=ttl + random.randint(0, max(1, ttl // 10)))
                return value
            finally:
                await release(keys=[lock], args=[token])
        await asyncio.sleep(0.02)
    return await load()                                      # the lock holder is too slow: help yourself
```

- `SET lock token NX PX 2000` writes only if the key does *not exist* (`NX`) and lets it expire after 2,000 ms (`PX`). If the holder crashes, the lock disappears by itself. The time must be longer than a normal rebuild.
- `release` is a small Lua script. Redis executes a script as one step, with no other command in between. It deletes the lock only if it still contains *our* token. Otherwise a slow holder could delete the lock of its successor.
- If the lock expires too early, two callers rebuild. That is harmless here. This lock saves work; it doesn't protect correctness.

### 4.5 Failure 2: penetration

Somebody asks for `/products/999999999`, which doesn't exist. There is nothing to store, so every request goes to the database. A scanner or a broken client can send thousands. This is **cache penetration**.

- **Cache the negative result** ("not found") with a short TTL such as 30 seconds. Short, because the item may be created later.
- Reject impossible IDs before any lookup (wrong format).
- For very many different keys, use a **Bloom filter**: a compact bit array that answers "certainly not present" or "probably present". Ten million IDs with 1 % false positives need about 12 MB.

### 4.6 Failure 3: the avalanche

*Many* entries expire at the same moment, for example because a deployment filled them all with the same TTL, or because Redis restarted empty. This is an **avalanche**. **TTL jitter**, a random addition, spreads the expiry:

```python
import random
from collections import Counter

random.seed(1)
same = Counter(300 for _ in range(10_000))
jittered = Counter(300 + int(random.uniform(0, 30)) for _ in range(10_000))
print("same TTL:   ", max(same.values()), "keys expire in the worst second")
print("with jitter:", max(jittered.values()), "keys expire in the worst second")
```

```text
same TTL:    10000 keys expire in the worst second
with jitter: 376 keys expire in the worst second
```

> **"TTL jitter is the one-line fix people skip. If you populate 10,000 keys during a deploy with the same TTL, they all expire in the same second and you've built a scheduled outage. `ttl = base + random(0, base * 0.1)` costs nothing."**

Jitter doesn't help against an empty Redis. For that you need a limit on concurrent database queries (a small pool) and a plan for warming the cache.

### 4.7 Invalidation: how the old value disappears

| Strategy | How | Weakness |
|---|---|---|
| **TTL** (time to live) | The entry expires after N seconds | Readers see old data for up to N seconds |
| **Delete on write** | After the commit, delete the key | One forgotten code path leaves old data. So always combine it with a TTL |
| **Event-driven** | A consumer of change events deletes the keys | Slightly later than the write; needs reliable events (an outbox) |
| **Versioned keys** | The version is part of the key: `user:123:v7` | Uses more memory; the reader must know the current version |

**Versioned keys** need an explanation. Suppose the order page is built from ten tables and cached. The `orders` row has a `version` that every change increases. The reader loads `id` and `version` with a cheap query by primary key, and then asks the cache for `order:123:v7`. After a change the version is 8, so the reader asks for a key that doesn't exist yet and builds it. Nobody deletes anything, and v7 disappears by its TTL.

> *"Instead of deleting on write you bump a version in the key. There is no race between a delete and a late repopulation, because a late writer fills the old key, which nobody reads any more. It costs memory and one cheap lookup, and it's hard to get wrong."*

Static files use the same idea: `app.3f9a1c.js` can be cached for a year, because new content gets a new name.

### 4.8 The section in one minute

Cache what is read often and may be slightly old. Watch the hit rate and the load on the database behind it. Cache-aside is the default. **Stampede**: one hot key expires, fix with single-flight or stale-while-revalidate. **Penetration**: keys that don't exist, fix by caching the negative result. **Avalanche**: many keys expire together, fix with TTL jitter. Every entry has a TTL, even with explicit deletion.

---

## 5. Async work and queues

### 5.1 Out of the request path

A user asks for a yearly report that takes 40 seconds. In the request, it occupies a worker for 40 seconds, the load balancer may cut it at 60, and an impatient reload starts it again. **Move everything out of the request path that the user doesn't need to wait for:** emails, PDF generation, webhooks, reports, image processing, third-party calls that can be retried.

```text
client                       API                        queue               worker
  │── POST /reports ────────▶│── insert job, enqueue ───▶│                     │
  │◀─ 202 Accepted ──────────│                           │────── job ─────────▶│ 40 s of work
  │   Location: /reports/r7  │                           │                     │ stores the result
  │── GET /reports/r7 ──────▶│ {"status": "running"}     │◀───── ack ──────────│
  │── GET /reports/r7 ──────▶│ {"status": "done", "url": "…"}
```

`202 Accepted` means "I took the order, it isn't finished". The client asks again (*polling*) or receives a *webhook*, an HTTP call from you to the client. `ack` (acknowledge) tells the queue that the job is finished and can be deleted.

Message semantics (at-least-once delivery, idempotent consumers, outbox) are in `week4_architecture/02_pubsub_messaging.md`. Here are the scaling questions.

### 5.2 How many workers?

Little's law again. 30 jobs per second at 2 seconds each: 30 × 2 = 60 jobs in progress, so 60 worker slots are 100 % busy. At 70 % utilisation you need 60 / 0.7 ≈ 86.

To clear a backlog you need capacity on top. With 18,000 waiting jobs and a target of 10 minutes, the additional rate is 18,000 / 600 = 30 per second: double the workers for a while.

### 5.3 What to configure

- **Competing consumers.** Several workers read the same queue, and each message goes to one of them. You scale by adding workers, until the database or partner behind them is full.
- **Visibility timeout / ack deadline.** After delivery, the queue hides the message for this time. Without an ack, it delivers the message again. If the timeout is 30 s and the job takes 40 s, *every* job runs at least twice. Set it above the longest processing time, or extend it regularly while working (a *heartbeat*).
- **DLQ** (dead letter queue). After some failed attempts a message moves to a separate queue, so one broken message doesn't block the rest. Put an alarm on "more than 0 messages", because nobody looks there by chance.
- **Separate queues instead of a priority field.** With one queue, 100,000 newsletter mails stand in front of a password-reset mail. With two queues and own workers for each, they don't.
- **Watch the age of the oldest message**, not only the depth. 10,000 messages are nothing at 5,000 per second and a disaster at 5 per second. The age says directly how late you are.

### 5.4 Bounded queues

A queue without a limit accepts everything. When the workers are too slow, it grows for hours. A job that starts after three hours may be useless: the user has left. A **bounded queue** has a maximum. When it is full, the producer must slow down or gets a refusal. This signal towards the source is called **backpressure**.

> **"An unbounded queue is a hidden outage. It looks healthy — nothing is erroring — while latency climbs to hours. I'd rather return 503 immediately than accept work I can't do in a useful timeframe. Failing fast is a feature."**

A payment that must not be lost is a different case. Then "bounded" means: accept it durably (in the database), tell the client the honest state `pending`, and alert on the age.

---

## 6. Rate limiting and load shedding

### 6.1 The problem, and the contract

One merchant's script has a bug and sends 2,000 requests per second. Your capacity is 1,500. All merchants suffer for one mistake. A **rate limiter** gives each client (API key, user, IP address) a maximum. Above it, the answer is `429 Too Many Requests` with the header `Retry-After: 2` ("try again in 2 seconds"). It protects capacity, makes password guessing slow and enforces price plans.

### 6.2 The algorithms

| Algorithm | Behaviour |
|---|---|
| Fixed window | One counter per minute, reset at the full minute. Very cheap; **allows twice the limit around the boundary** |
| Sliding window log | Remembers the time of each request in the last 60 seconds. Exact; memory grows with the limit |
| Sliding window counter | Two counters: this minute plus the still valid *share* of the last minute. Nearly exact, cheap |
| **Token bucket** | Tokens flow into a bucket at a fixed rate, up to its capacity; each request takes one. **Allows bursts** up to the capacity, then the rate. The most common choice |
| Leaky bucket | Requests wait in a queue that empties at a constant rate. Smooths bursts completely, but adds waiting |

The program sends 100 requests just before a full minute and 100 just after it. The limit is 100 per minute.

```python
from collections import deque
from dataclasses import dataclass, field


@dataclass
class FixedWindow:
    limit: int
    window: float
    start: float = 0.0
    count: int = 0

    def allow(self, now: float) -> bool:
        if now >= self.start + self.window:
            self.start, self.count = now - now % self.window, 0
        self.count += 1
        return self.count <= self.limit


@dataclass
class SlidingWindowLog:
    limit: int
    window: float
    times: deque[float] = field(default_factory=deque)

    def allow(self, now: float) -> bool:
        while self.times and self.times[0] <= now - self.window:
            self.times.popleft()                              # older than one window: forget it
        if len(self.times) >= self.limit:
            return False
        self.times.append(now)
        return True


@dataclass
class TokenBucket:
    rate: float                                               # tokens added per second
    capacity: float                                           # the largest possible burst
    tokens: float = field(init=False)
    updated: float = 0.0

    def __post_init__(self) -> None:
        self.tokens = self.capacity

    def allow(self, now: float) -> bool:
        self.tokens = min(self.capacity, self.tokens + (now - self.updated) * self.rate)
        self.updated = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True


# 100 requests just before the end of a minute, 100 just after it
burst = [59.0 + i * 0.01 for i in range(100)] + [60.0 + i * 0.01 for i in range(100)]
for limiter in (
    FixedWindow(limit=100, window=60),
    SlidingWindowLog(limit=100, window=60),
    TokenBucket(rate=100 / 60, capacity=20),
):
    allowed = sum(limiter.allow(t) for t in burst)
    print(f"{type(limiter).__name__:<18}{allowed} of 200 allowed within 2 seconds")
```

```text
FixedWindow       200 of 200 allowed within 2 seconds
SlidingWindowLog  100 of 200 allowed within 2 seconds
TokenBucket       23 of 200 allowed within 2 seconds
```

The fixed window lets 200 pass in two seconds, because its counter is reset in the middle. The token bucket gives 20 from the full bucket plus 3 that flowed in during two seconds. Notice that the bucket needs no timer: it calculates the missing tokens when the next request arrives. Two numbers per client are enough.

### 6.3 Several instances: the counter must be shared and atomic

With ten instances and local counters, a client gets ten times the limit. So the state lives in Redis. "Read the tokens, calculate, write them back" as three steps is a race: two instances both read "1 token left", and both allow. The calculation must be **atomic**, one indivisible step. A Lua script in Redis is:

```python
# token_bucket.py
import redis.asyncio as redis

r = redis.Redis()
take = r.register_script("""
local rate, capacity = tonumber(ARGV[1]), tonumber(ARGV[2])
local t = redis.call('TIME')
local now = t[1] + t[2] / 1000000
local saved = redis.call('HMGET', KEYS[1], 'tokens', 'updated')
local tokens = tonumber(saved[1]) or capacity
local updated = tonumber(saved[2]) or now
tokens = math.min(capacity, tokens + (now - updated) * rate)
local allowed = 0
if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'updated', now)
redis.call('EXPIRE', KEYS[1], math.ceil(capacity / rate) + 1)
return allowed
""")


async def allow(client: str, rate: float, capacity: int) -> bool:
    return bool(await take(keys=[f"rl:{client}"], args=[rate, capacity]))
```

It is the `TokenBucket.allow` from above. `TIME` returns seconds and microseconds from the Redis server, so the instances' clocks don't matter. `HMGET`/`HSET` read and write the two fields of a hash. `EXPIRE` removes a client's bucket once it would be full again anyway.

The simplest alternative is a fixed window: `INCR key`, and `EXPIRE key 60` if the result is 1. Put both into one script too. If the process dies between two separate commands, the key never expires, and that client stays blocked forever.

### 6.4 When Redis is down: fail open or fail closed?

*Fail open* means that all requests pass without a check. *Fail closed* means that all are refused.

> "You have to decide this before it happens. **For a public read API I'd fail open: a missing limiter is better than an outage. For a payment write path or a login I don't want unlimited traffic, so I wouldn't fail open completely.** The practical middle way is a local token bucket in each instance as a fallback, with the limit divided by the number of instances. It's less exact, but neither unlimited nor closed." Whatever you choose, give the Redis call a short timeout (some 10 ms) and an alert.

### 6.5 Load shedding

A rate limiter asks "does *this client* send too much?". **Load shedding** asks "am *I* overloaded?" and rejects work early, the least important first: health checks and payments stay, analytics and exports go. A simple trigger is the number of requests in progress, or how long a request has already waited. *"Shedding 10 % deliberately beats degrading 100 %."* A rejection costs a fraction of a millisecond. A request that times out after 30 seconds costs the full work and gives the user nothing.

---

## 6b. Resilience patterns — what keeps one slow dependency from taking you down

### 6b.1 The problem: slow is worse than down

A dependency that is *down* answers "connection refused" in a millisecond. The one that cascades is **slow**. Your service has 40 workers and handles 200 rps at 100 ms, so 20 workers are busy. Now one dependency, used by every request, needs 5 seconds. By Little's law you need 200 × 5 = 1,000 workers. After a fifth of a second all 40 are waiting, and *every* endpoint is dead. Your callers wait for you, and the same happens to them. That is a **cascading failure**. Four patterns stop it:

| Pattern | What it does | Key detail |
|---|---|---|
| **Timeout** | Bounds how long you wait | Know your client's default: `requests` waits forever, `httpx` 5 s, `aiohttp` 5 minutes in total. Derive the value from the dependency's measured p99 plus a margin, not from a round number. Connect and read timeouts are separate |
| **Retry with backoff + jitter** | Recovers from transient failures | Only for **idempotent** operations, which have the same effect when repeated, or with an idempotency key. Limit the attempts and keep a **retry budget** |
| **Circuit breaker** | Stops calling a dependency that is clearly failing | **Closed** → **open** → **half-open**, see §6b.4 |
| **Bulkhead** | Isolates resources per dependency | A separate pool or semaphore per downstream, for example 20 concurrent calls to the acquirer and 10 to the exchange-rate service, so one slow dependency fills only its own compartment |

A bulkhead in asyncio is one line per dependency: `acquirer_slots = asyncio.Semaphore(20)`, and `async with acquirer_slots:` around the call. Limit the waiting time for a slot as well.

### 6b.2 Deadlines, not a timeout per hop

A **timeout** bounds one wait. A **deadline** is the absolute moment by which the *whole* operation must be finished. The difference matters as soon as calls are nested or repeated. An API promises an answer in 2 seconds and calls service A, which calls B. If every hop has its own 2-second timeout and one retry, the request can take far longer, and B keeps working for a caller that has already given up.

```text
deadline 2,000 ms after arrival
0 ─ own work 100 ─┬─ call A, remaining budget 1,850 (50 kept for the answer)
                  └── A works 300 ─┬─ call B, remaining budget 1,500
                                   └── B knows: after 1,500 ms nobody is waiting any more
```

- **Propagate the remaining budget.** Each downstream call gets what's left, minus a little for its own response handling. gRPC sends the remaining time with every call; Go and Java pass it on by themselves, in Python you pass `context.time_remaining()` as the next call's timeout (`tooling/06_rpc_grpc.md` §2). With HTTP you send your own header.
- **One request has several timeouts:** DNS, TCP connect, TLS handshake, read inactivity, the end-to-end deadline, and the load balancer's own limit. In most HTTP clients a "5-second read timeout" counts between two pieces of data. A server that sends one byte every 4 seconds never triggers it.
- **Budget the stages.** If you must answer in 2 seconds and connecting took 1.9, the query has 0.1 left. Measure the stages, or you'll tune the wrong one.

Retries inside one deadline:

```python
import asyncio
import random
from collections.abc import Awaitable, Callable


async def call_with_retries(
    call: Callable[[], Awaitable[str]], *, total: float, per_try: float, attempts: int = 3, base: float = 0.1
) -> str:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + total                            # one absolute moment for everything
    for attempt in range(attempts):
        try:
            return await asyncio.wait_for(call(), min(per_try, deadline - loop.time()))
        except (TimeoutError, ConnectionError):               # transient failures only
            pause = random.uniform(0, base * 2**attempt)      # exponential backoff, full jitter
            if attempt == attempts - 1 or loop.time() + pause >= deadline:
                raise
            await asyncio.sleep(pause)
    raise AssertionError("attempts must be at least 1")


async def demo() -> None:
    durations = iter([5.0, 0.05])                             # the first call hangs, the second is fine

    async def acquirer() -> str:
        await asyncio.sleep(next(durations))
        return "approved"

    start = asyncio.get_running_loop().time()
    print(await call_with_retries(acquirer, total=2.0, per_try=0.5))
    print(f"{asyncio.get_running_loop().time() - start:.1f} s")


asyncio.run(demo())
```

```text
approved
0.6 s
```

(0.5 s for the attempt that hung, a random pause below 0.1 s, then 0.05 s.) *Exponential backoff* doubles the longest possible pause with each attempt (0.1, 0.2, 0.4 s). *Full jitter* takes a random value between zero and that limit, so that a thousand clients which failed together don't come back together. If the pause would end after the deadline, the function gives up at once.

### 6b.3 Retry amplification

Retries add traffic exactly when a dependency is unhealthy, and layers multiply. If the API, the worker and the database driver each make up to 3 attempts, **one user request can become 3 × 3 × 3 = 27 attempts** on the database. Two rules prevent it:

1. **Retry at one layer** — the one that knows whether the operation is safe to repeat and whether another attempt is still worth it.
2. **Bound the total.** A **retry budget** allows retries only up to a share of the normal traffic, for example 10 %. At 1,000 rps in a total outage, 3 attempts per request give 3,000 calls per second. With the budget there are 1,100.

Reliability isn't something TCP, or a retry library, gives you. It is an end-to-end property of the system: its policies and its application contracts.

### 6b.4 The circuit breaker, in code

Named after the fuse in a house. **Closed**: calls pass and failures are counted. **Open**: after too many failures, calls fail at once without touching the dependency. **Half-open**: after a cool-down one trial call may pass; success closes the breaker, failure opens it again.

```python
import time
from collections.abc import Callable
from typing import TypeVar

T = TypeVar("T")


class CircuitOpen(Exception):
    """The call was not made, because the dependency is considered broken."""


class CircuitBreaker:
    def __init__(self, threshold: int, cooldown: float, clock: Callable[[], float] = time.monotonic) -> None:
        self.threshold, self.cooldown, self.clock = threshold, cooldown, clock
        self.failures = 0
        self.opened_at: float | None = None
        self.trial_running = False

    @property
    def state(self) -> str:
        if self.opened_at is None:
            return "closed"
        return "half-open" if self.clock() - self.opened_at >= self.cooldown else "open"

    def call(self, fn: Callable[[], T]) -> T:
        state = self.state
        if state == "open" or (state == "half-open" and self.trial_running):
            raise CircuitOpen
        self.trial_running = state == "half-open"
        try:
            result = fn()
        except (TimeoutError, ConnectionError):               # only failures of the dependency count
            self.failures += 1
            if state == "half-open" or self.failures >= self.threshold:
                self.opened_at = self.clock()
            raise
        else:
            self.failures, self.opened_at = 0, None
            return result
        finally:
            self.trial_running = False


now = 0.0
broken = True
calls = 0


def acquirer() -> str:
    global calls
    calls += 1
    if broken:
        raise TimeoutError
    return "approved"


breaker = CircuitBreaker(threshold=3, cooldown=10, clock=lambda: now)
for second in (0, 1, 2, 3, 4, 12, 13, 22, 23):
    now, broken = float(second), second < 20
    before = breaker.state
    try:
        result = breaker.call(acquirer)
    except (TimeoutError, CircuitOpen) as exc:
        result = type(exc).__name__
    print(f"t={second:>2}  {before:<10}-> {result:<13}-> {breaker.state:<8} calls so far: {calls}")
```

```text
t= 0  closed    -> TimeoutError -> closed   calls so far: 1
t= 1  closed    -> TimeoutError -> closed   calls so far: 2
t= 2  closed    -> TimeoutError -> open     calls so far: 3
t= 3  open      -> CircuitOpen  -> open     calls so far: 3
t= 4  open      -> CircuitOpen  -> open     calls so far: 3
t=12  half-open -> TimeoutError -> open     calls so far: 4
t=13  open      -> CircuitOpen  -> open     calls so far: 4
t=22  half-open -> approved     -> closed   calls so far: 5
t=23  closed    -> approved     -> closed   calls so far: 6
```

Between t=2 and t=22 the acquirer got one call instead of every request. Your workers waited only for that one.

Details that matter: a *declined* card must not count as a failure, or a merchant with poor customers opens the breaker for everybody. Use one breaker per dependency (per acquirer, not one for "payments"). Libraries usually count the failure *rate* in a time window instead of consecutive failures, because at 1,000 rps with 30 % errors three failures in a row are common, and with 1 rps they say little. This small class is for one thread. And decide what the user gets while it is open: another acquirer, a cached value, or an honest error.

### 6b.5 Hedging: against the slow tail

A page needs answers from 10 servers. Each is slow in 2 % of the calls. The page is slow if *any* of them is: 1 − 0.98¹⁰ = 18 % of the pages. With 100 servers it is 87 %. Rare slowness becomes normal through *fan-out* (one request that causes many).

A **hedged request** sends a second copy to another replica if the first has not answered after a short time, and takes whichever answer comes first. Simulation: 98 % of the calls take 10–30 ms, 2 % take 300–1,000 ms, and the hedge starts after 30 ms:

```text
           p50      p99      p99.9    extra calls
single     20 ms    640 ms   961 ms   –
hedged     20 ms     50 ms    60 ms   2.0 %
```

For 2 % more traffic, the p99 falls by a factor of ten. Conditions: only for idempotent operations (in practice reads), the delay is about the p95 or higher, there is a budget as for retries, and the slowness is random per server. If all replicas are slow because of overload, hedging makes it worse.

### 6b.6 The arithmetic of a queue

With arrival rate λ and service rate μ (mu, jobs finished per second), a queue only absorbs *temporary* differences. If λ > μ for long, the backlog grows by λ − μ every second, whatever the queue's size. **A queue doesn't create capacity; it delays the moment you notice you don't have it.** An unbounded one turns overload into memory exhaustion. A bounded one forces a decision: backpressure (§5.4), load shedding (§6.5), or a bulkhead per workload, so that slow reports can't consume the workers that take payments.

### 6b.7 The answer that puts it together

> 🎯 **"How do you protect a service from a slow dependency?"** — "Timeouts first, derived from the dependency's p99, because without them every other pattern is moot. Retries only where the call is idempotent, with exponential backoff, full jitter and a retry budget — otherwise retries turn a partial outage into a total one. A circuit breaker so that once it's clearly failing we fail fast instead of queueing against it, and bulkheads so it can only exhaust its own pool. And for payments specifically: a timeout is an *unknown outcome*, not a failure, so the retry carries the same idempotency key."

The hub's retry-storm and circuit-breaker simulator (top of this chapter) shows the difference in numbers; practice project P0.2 in `practice/U00_foundations.md` builds it.

---

## 7. Autoscaling

### 7.1 The control loop

An **autoscaler** reads a metric at intervals and changes the number of instances. Kubernetes uses `wanted = ceil(current × metric ÷ target)`: 4 instances at 90 % with a target of 60 % give 4 × 90 / 60 = 6. The configuration is in `week3_infra/07_kubernetes.md` §5. Here is the question that decides whether it works: *which metric?*

| Metric | Good for | Weakness |
|---|---|---|
| **Backlog per worker, or age of the oldest message** | Queue workers. The best signal: it measures unserved demand directly | Only exists if there is a queue |
| **Requests in progress, or rps, per instance** | Web services that mostly wait for I/O | Needs a load test to know the right target |
| Latency | A useful alarm | Dangerous as a trigger: if the *database* is slow, more instances make it slower |
| **CPU** | Services that compute | Blind for services that wait: a worker with 5 % CPU can have 50,000 jobs waiting |

CPU is the default because it always exists, not because it is right for everybody.

### 7.2 The pitfalls

- **Flapping**: the number goes up and down all the time. Scale up fast and down slowly, with different thresholds and a waiting time before removing instances.
- **Cold start**: metric interval, start of the machine, image download, application start and empty caches add up to minutes. A spike of 30 seconds is over before help arrives. Keep headroom, and use **scheduled scaling** for known patterns ("add 10 instances at 11:30").
- ⚠️ **Autoscaling the app tier can kill the database.** More instances mean more connections:

```text
normal    4 instances × 2 processes × pool of 10  =   80 connections   (limit 100)
at peak  10 instances × 2 processes × pool of 10  =  200 connections   ✗ "too many clients already"
```

> "The failure I'd watch for is scaling the stateless tier into a stateful bottleneck. You add instances under load, each opens a connection pool, and now Postgres is at `max_connections` and everything fails. **The app tier scales; the database doesn't, at least not the same way.** So connection pooling through PgBouncer or RDS Proxy is a *precondition* for autoscaling, not an optimisation."

(*PgBouncer* and AWS *RDS Proxy* stand between application and database and let many clients share few connections: `week1_databases/06_scaling.md` §2.) The same happens with AWS Lambda, which starts one instance per concurrent request. Always set a maximum number of instances, calculated from what the next bottleneck can take.

---

## 8. Load testing

### 8.1 Four tests, four questions

| Type | Question it answers |
|---|---|
| **Load** | Does it meet the SLO (the latency and error target) at the expected peak? |
| **Stress** | Raise the load step by step: where does it break, and **how**? Clean 503s or a crash? Does it recover afterwards? |
| **Spike** | Can it absorb a sudden 10×? |
| **Soak** | Does it degrade over hours? (**memory leaks, connection exhaustion, full disks**) |

**Tools:** k6 (scripts in JavaScript), Locust (Python), Vegeta and wrk (command line), and `practice/harness/hammer.py` for the practice projects.

### 8.2 Closed and open load, and coordinated omission

A **closed-loop** tester simulates N users, and each sends the next request when the previous answer is there. When the server slows down, the users wait, so the tester sends *less* load exactly when the system struggles. An **open-loop** tester sends at a fixed rate, whatever happens. That is how real users behave: they don't know that your server is slow.

A server needs 10 ms per request, but it freezes completely for two seconds. Both testers want to send 50 requests per second for ten seconds:

```python
def percentile(values: list[float], q: float) -> float:
    return sorted(values)[int(q * len(values)) - 1]


def answered_at(sent: float) -> float:
    """The server needs 10 ms, but it freezes completely from second 4 to second 6."""
    return 6.01 if 4 <= sent < 6 else sent + 0.01


closed: list[float] = []                       # closed loop: one user, next request after the answer
t = 0.0
while t < 10:
    done = answered_at(t)
    closed.append(done - t)
    t = max(done, t + 0.02)                    # the user wants to send 50 requests per second

arrivals = [i / 50 for i in range(500)]        # open loop: 50 requests per second, whatever happens
open_ = [answered_at(t) - t for t in arrivals]

for name, values in (("closed", closed), ("open", open_)):
    print(f"{name:<7}{len(values)} requests  p50={percentile(values, 0.5) * 1000:.0f} ms"
          f"  p99={percentile(values, 0.99) * 1000:.0f} ms  slower than 0.5 s: {sum(v > 0.5 for v in values)}")
```

```text
closed 401 requests  p50=10 ms  p99=10 ms  slower than 0.5 s: 1
open   500 requests  p50=10 ms  p99=1910 ms  slower than 0.5 s: 76
```

The server was frozen for 20 % of the test, and the closed-loop tester reports a p99 of 10 ms. It recorded one slow request and left out the 99 that would have arrived in the meantime. Gil Tene gave this error its name: **coordinated omission**. The remedy has two parts: send at a fixed rate, and measure each latency from the *intended* send time. `hammer.py --rps` prints both values and warns when they differ.

The same in k6 (the file is the complete test):

```javascript
// load.js
import http from 'k6/http';

export const options = {
  scenarios: {
    capture: {
      executor: 'constant-arrival-rate',   // open loop
      rate: 200, timeUnit: '1s',           // 200 requests per second
      duration: '5m',
      preAllocatedVUs: 100, maxVUs: 500,   // "virtual users": how many may be in progress
    },
  },
  thresholds: {
    http_req_duration: ['p(99)<500'],      // ms; the run fails if this is not met
    http_req_failed: ['rate<0.001'],
  },
};

export default function () {
  http.post('http://localhost:8000/payments/p_1/capture');
}
```

`k6 run load.js` ends with an error code if a threshold fails, so a CI pipeline can use it. If k6 reports `dropped_iterations`, it had no free virtual user: it couldn't send the promised rate.

### 8.3 Finding the knee, and reading the result

Raise the rate in steps of a few minutes each and write down four numbers. An illustrative result for a service with 4 processes and a pool of 20 connections in total:

| Offered rps | Completed rps | p50 | p99 | In progress (rps × average) |
|---|---|---|---|---|
| 100 | 100 | 40 ms | 90 ms | 4 |
| 300 | 300 | 45 ms | 140 ms | 14 |
| 400 | 400 | 60 ms | 420 ms | 28 |
| 500 | 430 | 900 ms | 3,000 ms | > 400 |

The knee is near 400 rps. Above it, the completed rate stays at about 430 while the latency explodes. Where does 430 come from? Look for the resource that is full: 20 connections ÷ 430 per second = 46 ms holding time per request. If the measured holding time under this load is about 46 ms (a bit more than in a quiet system, because the database is busier), the pool is the limit. The capacity statement is then: *"300 rps with p99 below 150 ms; the limit is 430 rps, caused by the connection pool."* Exercise P9.1 in `practice/U09_operations.md` does this with a real service.

**Little's law checks the test itself.** 400 rps at 70 ms average must give 28 requests in progress. If your tool reports something quite different, the tool or the clock is wrong. And 100 virtual users at 200 ms can never send more than 100 / 0.2 = 500 rps.

**Make the test realistic:** the data volume of production (a query without index is fast on 10,000 rows and terrible on 10 million), many different IDs (with one ID you only test the cache), the real mix of endpoints, a load generator on another machine, and fake versions of external partners. Never send a load test to a real acquirer.

> "**Soak testing is the one people skip and it catches the worst bugs** — memory leaks, file descriptor leaks, connection pool exhaustion, and disks filling with logs. Those don't appear in a ten-minute load test; they appear at 4am on day three. And I'd load test against a realistic data volume, because a query that's fast on 10,000 rows and pathological on 10 million is a very common production surprise."

---

## 9. Lab

**Goal:** make each failure happen, measure it, fix it, measure again. About 3 hours; steps 1–6 are the core. You need Docker, `uv` and this repo.

### 9.1 Setup

Start PostgreSQL and Redis from the practice harness, and create a project next to it:

```bash
cd "/path/to/this/repo/practice/harness"
docker compose --profile cache up -d
export HAMMER="$PWD/hammer.py"

docker compose exec -T postgres psql -U lab -d lab <<'SQL'
DROP TABLE IF EXISTS sc_items, sc_orders;
CREATE TABLE sc_orders (id int PRIMARY KEY, merchant int NOT NULL);
CREATE TABLE sc_items (id bigserial PRIMARY KEY, order_id int NOT NULL, amount int NOT NULL);
INSERT INTO sc_orders SELECT i, i % 500 FROM generate_series(1, 20000) i;
INSERT INTO sc_items (order_id, amount) SELECT 1 + i % 20000, 100 + i % 900 FROM generate_series(1, 200000) i;
CREATE INDEX ON sc_items (order_id);
ANALYZE sc_orders, sc_items;
SQL

mkdir -p ~/scale-lab && cd ~/scale-lab
uv init --bare --python 3.13
uv add fastapi uvicorn redis "psycopg[binary,pool]"
```

Save `single_flight.py` (§4.4), `token_bucket.py` (§6.3) and this application:

```python
# app.py
import asyncio
import os
import uuid
from collections import Counter
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Response
from psycopg_pool import AsyncConnectionPool

from single_flight import cached, r
from token_bucket import allow

pool = AsyncConnectionPool("postgresql://lab:lab@127.0.0.1:5432/lab", min_size=5, max_size=20, open=False)
queries: Counter[str] = Counter()
jobs: dict[str, str] = {}
queue: asyncio.Queue[str] = asyncio.Queue(maxsize=50)
leak: list[bytes] = []


async def worker() -> None:
    while True:
        job = await queue.get()
        await asyncio.sleep(2)                                # the slow report
        jobs[job] = "done"


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    await pool.open()
    workers = [asyncio.create_task(worker()) for _ in range(4)]
    yield
    for w in workers:
        w.cancel()
    await pool.close()


app = FastAPI(lifespan=lifespan)


@app.get("/orders")
async def orders(mode: str = "join") -> dict[int, int]:
    if os.getenv("LEAK"):
        leak.append(os.urandom(10_000))                       # step 8: 10 KB per request, never freed
    async with pool.connection() as conn:
        if mode == "join":
            rows = await (await conn.execute(
                "SELECT o.id, sum(i.amount)::int FROM sc_orders o JOIN sc_items i ON i.order_id = o.id "
                "WHERE o.id <= 50 GROUP BY o.id")).fetchall()
            return dict(rows)
        result: dict[int, int] = {}
        for (order_id,) in await (await conn.execute("SELECT id FROM sc_orders WHERE id <= 50")).fetchall():
            row = await (await conn.execute(
                "SELECT sum(amount)::int FROM sc_items WHERE order_id = %s", (order_id,))).fetchone()
            result[order_id] = row[0] if row else 0
        return result


async def load_summary(merchant: int) -> str:
    queries["summary"] += 1
    async with pool.connection() as conn:
        row = await (await conn.execute(
            "SELECT count(*)::text, pg_sleep(0.2) FROM sc_orders WHERE merchant = %s", (merchant,))).fetchone()
    return row[0] if row else "0"


@app.get("/summary/{merchant}")
async def summary(merchant: int, mode: str = "plain") -> dict[str, str]:
    key = f"summary:{merchant}"
    if mode == "none":
        return {"orders": await load_summary(merchant)}
    if mode == "lock":
        return {"orders": await cached(key, lambda: load_summary(merchant), ttl=5)}
    value = await r.get(key)
    if value is None:
        value = await load_summary(merchant)
        await r.set(key, value, ex=5)
    return {"orders": value}


@app.get("/queries")
async def query_count() -> dict[str, int]:
    seen = dict(queries)
    queries.clear()
    return seen


@app.get("/limited")
async def limited() -> dict[str, bool]:
    if not await allow("lab", rate=10, capacity=20):
        raise HTTPException(429, "too many requests", headers={"Retry-After": "1"})
    return {"ok": True}


@app.post("/reports", status_code=202)
async def create_report(response: Response, wait: bool = False) -> dict[str, str]:
    if wait:                                                  # the slow way: inside the request
        await asyncio.sleep(2)
        return {"status": "done"}
    job = uuid.uuid4().hex
    try:
        queue.put_nowait(job)
    except asyncio.QueueFull:
        raise HTTPException(503, "queue full", headers={"Retry-After": "10"}) from None
    jobs[job] = "running"
    response.headers["Location"] = f"/reports/{job}"
    return {"status": "running", "id": job}


@app.get("/reports/{job}")
async def report(job: str) -> dict[str, str]:
    return {"status": jobs.get(job, "unknown")}
```

```bash
uv run uvicorn app:app --port 8000 --no-access-log
curl -s 'localhost:8000/summary/42'        # second terminal; expect {"orders":"40"}
```

For step 8, save this loop. Every 10 seconds it prints the time, the memory of the server (`rss`, in KB) and the number of its open files and sockets:

```bash
# soak.sh
PID=$(lsof -ti tcp:8000 -sTCP:LISTEN | head -1)
while sleep 10; do
  echo "$(date +%T) $(ps -o rss= -p "$PID") $(lsof -p "$PID" | wc -l)"
done
```

Set `HAMMER` again in every new terminal. *If something fails:* "connection refused" on 5432 or 6379 means that a container isn't running (`docker compose ps`).

### 9.2 The steps

Write your prediction before each run. Numbers differ between machines; the *pattern* is what counts.

1. **Baseline.** `python3 "$HAMMER" 'http://localhost:8000/orders?mode=join' -c 20 -t 20`. Note p50, p99 and the throughput. This is a closed loop with 20 users, so `throughput ≈ 20 ÷ average latency`. Check it.
2. **N+1.** The same with `mode=n1`. It sends 51 queries instead of one. Expect a throughput many times lower. Locally each round trip costs a fraction of a millisecond; with a database 1 ms away you would add about 50 ms.
3. **Cache.** Compare `/summary/42?mode=none` and `?mode=plain` with `-c 20 -t 20`. Without a cache the pool gives the limit: 20 connections ÷ 0.2 s = 100 rps. With it, the limit is the CPU of one Python process (or of the load generator): expect at least ten times more, and a p50 of about 10 ms.
4. **Stampede.** Call `curl -s localhost:8000/queries` to reset the counter. Then `python3 "$HAMMER" 'http://localhost:8000/summary/42?mode=plain' -c 200 --rps 500 -t 16 --timeline`, and read `/queries` again. The key expires about three times, and each time around 100 requests miss: expect some hundred queries, and a high p99 in those seconds. Repeat with `mode=lock`: about three or four queries.
5. **Avalanche.** Run `python3 "$HAMMER" 'http://localhost:8000/summary/{rand:500}?mode=lock' -c 200 --rps 500 -t 20 --timeline`. Now 500 different keys share a TTL of about 5 seconds. A lock per key doesn't help, because the *keys* are many. The pool of 20 allows 100 summaries per second, so the start alone takes seconds. Think about the remedies: a longer TTL with more jitter, stale-while-revalidate, warming before the start.
6. **Rate limit.** `python3 "$HAMMER" http://localhost:8000/limited -c 50 -n 500`, a burst from 50 threads. The number of 200 answers must be about 20 + 10 × duration in seconds, however many threads you use. Start the app with `--workers 4` and repeat: the same limit, because the state is in Redis.
7. **Queue.** `python3 "$HAMMER" 'http://localhost:8000/reports?wait=true' -X POST -c 20 -n 60` shows a p50 of 2 seconds. Without `wait=true` the answer takes milliseconds, and after about 54 accepted jobs (50 in the queue and 4 in work) you get 503: backpressure. Follow one job with the URL from the `Location` header: `curl -i -X POST localhost:8000/reports`.
8. **Soak, shortened.** Start the app with `LEAK=1 uv run uvicorn …` and run step 1 at a fixed rate for ten minutes (`--rps 50 -t 600`). Without the limit the leak would eat gigabytes; like this it is about 300 MB. In another terminal, run `bash soak.sh`. The memory climbs in a straight line, about 5 MB per line of output (500 requests × 10 KB), and never falls. Without `LEAK` it becomes flat after the start. **Look for the slope, not for the absolute value.** A real soak test runs for hours.
9. **Estimate a system you know,** aloud, in under 3 minutes. Use the six lines of §2.4 as a checklist: rate, app, database, storage, network, partner limits. End with what breaks first.
10. **Design the overload.** Workers process 80 jobs/s; producers create 120 jobs/s for ten minutes. Compute the backlog growth per second and after ten minutes, and how long it takes to drain once producers drop to 50/s. Then decide: queue bound, what the producer gets when it's full, priorities, what you shed first, and the alert. Finish by explaining why adding retries makes it worse.

<details markdown="1">
<summary><strong>Model answers for steps 5, 9 and 10</strong></summary>

**Step 5.** All 500 keys are requested within the first seconds, so they expire within the same few seconds, again and again. With TTL jitter of 10 % (0.5 s here) the spread is small. A TTL of 60 s with 30 s of jitter gives 500 rebuilds spread over at least 30 s: at most about 17 per second, far below the 100 per second that the pool allows. (`ttl=5` in the lab is short on purpose.)

**Step 9.** Example, a parcel-tracking service: 2 M parcels per day × 10 scans = 20 M events per day ≈ 230 per second, peak × 3 ≈ 700 per second. One event is 300 bytes: 6 GB per day, 2.2 TB per year, so partition by month. The writes can be collected in batches of 100, which leaves 7 inserts per second. Readers look at "where is my parcel?" perhaps 5 times per parcel: 10 M per day, 350 rps at peak, almost always for the last status, so keep that in its own small table. What breaks first: reports over a year of events on the main database.

**Step 10.** The backlog grows by 120 − 80 = 40 jobs/s, so 40 × 600 = **24,000 jobs** after ten minutes. Then 80 − 50 = 30 jobs/s remain for draining: 24,000 / 30 = **800 s, about 13 minutes**. A job that arrives at the end of the peak waits 24,000 / 80 = 300 s, 5 minutes.

*Bound:* if a result is useless after 2 minutes, the queue may hold 2 × 60 × 80 = 9,600 jobs. *When full:* `503` or `429` with `Retry-After`; for payments, store them durably as `pending`. *Priorities:* separate queues and workers for payments and for reports. *Shed first:* analytics, then exports. *Alert:* the age of the oldest job (for example above 60 s), because it tells more than the depth.

*Retries make it worse:* clients that get no answer send the job again. If each does so once, the arrival rate becomes up to 240/s instead of 120/s, and the backlog grows by 160/s, four times faster, with no additional useful work.

</details>

Clean up: `docker compose --profile cache down` in the harness folder.

---

## 10. 🎯 Interview answer

**Q: "How would you scale this system?"**

> "First I'd measure — I want a profile or a trace before I decide anything, because guesses about bottlenecks are usually wrong. Then in order of cost:
>
> **Fix the code.** N+1s, missing indexes, algorithmic problems. This is usually the biggest win and the cheapest.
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
> **The two things I'd watch throughout:** autoscaling the app tier into a database connection limit — which is why pooling is a precondition for autoscaling, not an optimisation — and the scaling signal. For workers that's the backlog, because it measures unserved demand directly, while the CPU of a waiting worker shows nothing."

Likely follow-ups: "How do you know you have enough capacity?" (§2.4 and §8.3), "Why is it slow at 90 % when 10 % is still free?" (§2.3), "What if one dependency gets slow?" (§6b.7).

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
18. Why does latency explode at 90 % utilisation although 10 % is still free?
19. A token bucket has a rate of 10 per second and a capacity of 50. What does it allow? How does it differ from a fixed window?
20. What is a hedged request, and when does it make things worse?
21. Your cache hit rate falls from 99 % to 95 %. Why should you care?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A measurement that shows the bottleneck: a trace, a profile, `pg_stat_statements`. Improving anything else doesn't raise the throughput.

**2.** Vertical: a hard ceiling (the largest machine), no additional complexity, no fault tolerance. Horizontal: a very high ceiling, needs statelessness and a load balancer, survives the loss of an instance if the others can carry the load.

**3.** Statelessness: any instance can serve any request. Violations: sessions in process memory, uploads on the local disk, an in-process cache used as the truth, counters or locks in memory, a scheduler in every web process.

**4.** 10,000,000 / 86,400 ≈ 116 per second on average. With a peak factor of 3, about 350. Say that the factor is an assumption and that you would read it from the traffic graph.

**5.** L4 sees IP and port and distributes connections. L7 reads HTTP and distributes requests, can route by path and retry. Power of two choices: take two random instances and use the less loaded one. Nearly as even as least connections, without global state.

**6.** Liveness failing means restart, readiness failing means no traffic. If liveness checks the database, a short database problem restarts all instances at once, and they come back with empty caches and many new connections, which makes the outage longer.

**7.** Cache-aside: the first request after a miss is slow. Read-through: ties you to the library. Write-through: slower writes. Write-behind: data loss if the cache dies. Refresh-ahead: wasted work on cold keys.

**8.** Stampede: one hot key expires and all its readers query the database. Fix: single-flight or stale-while-revalidate. Penetration: keys that don't exist always miss. Fix: cache the negative result, or a Bloom filter. Avalanche: many keys expire together. Fix: TTL jitter.

**9.** The version of the data is part of the key. A change creates a new version, so readers ask for a new key. No deletion can be forgotten, and a late writer only fills the old key. Cost: more memory and a cheap way to know the current version.

**10.** Nothing fails, so error alerts stay silent, while the waiting time grows to hours and results become useless. In the end memory or disk is full. A bounded queue makes the overload visible with a refusal. Alert on the age of the oldest message.

**11.** With "read, calculate, write" in separate steps, two instances can both use the last token. A Lua script in Redis makes it one step. Open or closed is a business decision: open for public reads, not completely open for logins and payment writes. A local limiter per instance is a good fallback.

**12.** For queue workers: backlog per worker, or the age of the oldest message, because it measures unserved demand. For web services: requests in progress per instance. CPU is the worst signal for services that wait, because it stays low while work piles up. For services that really compute, CPU is fine.

**13.** Every new instance opens its own connection pool. The sum passes `max_connections`, and new connections are refused, also for the old instances. Put PgBouncer or RDS Proxy in front, use small pools, and set a maximum number of instances.

**14.** Slow accumulation: memory leaks, file descriptor leaks, connections that are never returned, disks that fill with logs. You look for a slope over hours.

**15.** Timeout: from the measured p99, separate for connect and read. Retry: only idempotent calls, backoff with full jitter, a budget. Circuit breaker: closed, open, half-open; only real failures count. Bulkhead: a separate limit per dependency.

**16.** A closed-loop tester waits for slow answers before it sends the next request, so it leaves out exactly the requests that would have suffered. An open-loop tester sends at a fixed rate and measures from the intended send time.

**17.** 400 × 0.25 = 100. The service needs at least 100 concurrent slots (threads or tasks), plus reserve. The *database* pool must only cover the time a connection is held: with 20 ms of the 250 ms, 400 × 0.02 = 8 connections.

**18.** Requests arrive randomly, so they come in groups and wait for each other. For one server the average time is service time ÷ (1 − utilisation): ten times the service time at 90 %.

**19.** A burst of up to 50 at once, then 10 per second on average. It has no window boundary, while a fixed window allows up to twice the limit around the moment of the reset.

**20.** A second copy of a slow request, sent to another replica after a short wait; the first answer wins. It cuts the tail for little extra traffic. It makes things worse if the whole system is overloaded, without a budget, or for operations that aren't idempotent.

**21.** The misses grow from 1 % to 5 %, so the database gets five times as many queries. The average latency hardly shows it.

</details>

**Tomorrow: Git internals and GitHub Actions.**
