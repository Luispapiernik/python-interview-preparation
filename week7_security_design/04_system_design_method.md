# Day 46 — The System Design Interview: Method, Building Blocks & Numbers

> **System design is the round that decides senior vs staff.** Other chapters hold the *material*: scaling (`week1_databases/06_scaling.md`), messaging (`week4_architecture/02_pubsub_messaging.md`), microservices (`tooling/09_monolith_microservices.md`), observability (`tooling/10_observability.md`), scalability (`tooling/11_scalability.md`). This chapter gives you the *method*: a repeatable 40-minute structure, the estimation reflexes, and enough about each building block to use it with a reason. Tomorrow you drill.

**How to read it.** §1 plays one complete interview, phase by phase, with the words you'd say. §2 teaches the arithmetic. §3 is a catalogue of building blocks. §4 and §5 hold the questions that come up in every design. §5b is a checklist for reviewing a design.

---

## 1. The 40-minute structure (use it every single time)

### 1.1 The problem: an open question and a clock

"Design a parcel tracking system." That is the whole question. There is no single right answer, and 40 minutes is far too short to design everything. Two things go wrong for strong engineers:

- They draw boxes in the first minute and later discover that they solved a different problem.
- They talk about whatever comes to mind, and time ends before the hard part.

A fixed order of phases solves both. The interviewer can follow you, and you always know what comes next.

| Phase | Time | What you do | What they're grading |
|---|---|---|---|
| **1. Requirements** | 5 min | Functional: core 3–4 features only. Non-functional: users/RPS, read:write ratio, latency targets, consistency needs, availability target | Do you engineer the problem or jump to boxes? |
| **2. Estimation** | 3 min | QPS, storage/year, bandwidth, cache size, in round numbers | Comfort with magnitude, not precision |
| **3. API + data model** | 5 min | 3–5 endpoints, request/response, key entities, IDs | Interface thinking |
| **4. High-level design** | 10 min | Boxes and arrows: client → LB → service → DB/cache/queue. **Narrate a request end-to-end** | Coherence |
| **5. Deep dives** | 12 min | The 2–3 hard parts, and *let the interviewer steer*: DB choice + partition key, cache strategy, the failure story | Depth on demand: this is where the level is set |
| **6. Wrap** | 5 min | Bottlenecks, SPOFs, evolution path, what you'd monitor | Judgment, honesty about trade-offs |

The abbreviations: **RPS** (requests per second) and **QPS** (queries per second) are used for the same idea. **LB** is a load balancer, the machine that spreads requests over several servers. A **SPOF** (single point of failure) is a part whose failure stops the whole system. **Functional** requirements say what the system does; **non-functional** ones say how well: how fast, how available, how consistent.

The rest of this section plays the parcel question through all six phases. Read the quoted text aloud at least once. It is an example of cadence, not a script to memorise.

### 1.2 Phase 1 — Requirements (minutes 0–5)

The question is vague on purpose. Your first job is to make it small and concrete. Ask few questions, propose a default with each one, and write the answers down where the interviewer can see them.

> "Before I draw anything, let me check what we're building. I see three core operations. Scanners in depots and couriers report *scan events* for a parcel. A receiver or a shop looks up the *status and history* by tracking number. And the receiver is *notified* when the parcel is out for delivery or delivered. I'd leave out route planning, pricing and label printing. Is that the right core?"
>
> "For scale, I'll assume a national carrier with 2 million new parcels a day, about 10 scans per parcel, and about 50 lookups per parcel, because shops poll our API. Does that sound reasonable? … Good."
>
> "How fresh must the tracking page be? I'd aim for a scan to be visible within about ten seconds. And what must never happen? I'd say: we never lose a scan we accepted, and a delivered parcel never goes back to 'in transit'."

**Why offer defaults?** "How many users?" makes the interviewer do the work. "I'll assume 2 million parcels a day, is that right?" shows judgement, and they only need to say yes.

What stands on the board after five minutes:

```text
IN SCOPE                              NOT NOW
 1. report scans (depot, courier)      routes, pricing, labels
 2. track by number (web, shop API)
 3. notify receiver on key steps

NON-FUNCTIONAL
 2M parcels/day · 10 scans + 50 lookups per parcel → reads 5 : writes 1
 lookup p99 < 200 ms · scan visible in ~10 s
 couriers are offline at times → scans arrive late, twice, out of order
 accepted scan is never lost · status never goes backwards
 lookups 99.9 % available (~43 min down per month)
```

(**p99** is the time that 99 % of requests stay below. **99.9 %** of a 30-day month leaves 43 minutes of downtime.)

The line about offline couriers decides the hardest part of the design later. You find such lines by asking: *what is unusual about these clients or this data?*

### 1.3 Phase 2 — Estimation (minutes 5–8)

Every number must lead to a decision. If it doesn't, don't calculate it.

> "A day has about 100,000 seconds. 2 million parcels times 10 scans is 20 million scans a day, so around 200 per second on average. Depots work in waves, so I'll take a factor of five for the peak: about 1,000 scans per second. Lookups are five times that: 1,000 average, 5,000 to 6,000 at peak."

```text
scans     2M × 10  = 20M/day  ÷ 86,400 ≈   230/s   × 5 ≈ 1,200/s peak
lookups   2M × 50  = 100M/day ÷ 86,400 ≈ 1,160/s   × 5 ≈ 5,800/s peak

scan storage   20M × 500 B  = 10 GB/day   × 90 days = 0.9 TB
parcel rows     2M × 1 KB   =  2 GB/day   × 90 days = 0.18 TB
delivery photo  2M × 200 KB = 400 GB/day  × 90 days = 36 TB

cache: parcels in transit = 2M/day × 3 days = 6M × 2 KB = 12 GB
```

Then say what the numbers *mean*. This is the part that is graded:

> "Three conclusions. First, 1,200 small writes per second fit on one PostgreSQL server, so I don't need sharding. Second, the photos are 97 percent of the bytes, so they go to object storage and never pass through my database. Third, everything people look at often fits in 12 gigabytes, so one Redis node can hold it."

(**Sharding** means splitting a table over several database servers. **Object storage**, such as Amazon S3, stores files under a key and is reached over HTTP.)

### 1.4 Phase 3 — API and data model (minutes 8–13)

The API is the contract. Derive it from the three operations, one or two endpoints each.

```text
POST /v1/scans                 (scanner or courier app, up to 100 events per call)
  {"events": [{"event_id": "0193c…", "tracking_number": "…", "type": "sorted",
               "scanned_at": "2026-12-01T18:00:03Z", "depot": "ZRH-2"}]}
  → 202 Accepted

GET  /v1/tracking/{tracking_number}
  → 200 {"status": "out_for_delivery", "events": [ … ]}

POST /v1/parcels/{tracking_number}/photo-upload
  → 200 {"upload_url": "https://…"}     the app then uploads the photo there directly
```

> "Two details matter. The *device* creates the `event_id`, before the first attempt. If the courier's phone sends the same scan again after a timeout, it has the same id and I can recognise it. And I answer 202, not 200: 202 means 'accepted, not processed yet', because processing will be asynchronous."

Accept a **batch** because a phone that was offline for an hour has 80 scans to send, and one request is cheaper than 80.

Now the data. Start from the questions the system must answer, not from the entities: *all events of one parcel, in order* and *the current status of one parcel*.

```sql
CREATE TABLE parcels (
    parcel_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tracking_number text NOT NULL UNIQUE,          -- random, not sequential
    merchant_id     bigint NOT NULL,
    status          text NOT NULL,
    status_at       timestamptz NOT NULL,          -- scan time of the event that set the status
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE scan_events (
    event_id    uuid NOT NULL,                     -- created by the device
    parcel_id   bigint NOT NULL,
    type        text NOT NULL,
    depot       text,
    scanned_at  timestamptz NOT NULL,              -- device clock
    received_at timestamptz NOT NULL DEFAULT now(),-- our clock
    PRIMARY KEY (event_id, scanned_at)
) PARTITION BY RANGE (scanned_at);

CREATE INDEX ON scan_events (parcel_id, scanned_at);
```

> "`parcels` holds the current status, so the most common question needs one row. `scan_events` holds the history and is only appended to. I partition it by week, so removing data older than 90 days means dropping a partition instead of deleting 140 million rows. The tracking number is random, because with a sequential one anybody could walk through other people's parcels."

**Partitioning** splits one logical table into several physical ones by a column, here one per week (`week1_databases/06_scaling.md` §4). PostgreSQL has a rule you must know here: a unique constraint on a partitioned table must include the partition column. That's why the key is `(event_id, scanned_at)`. It still finds duplicates, because a repeated scan carries the same `scanned_at` as the first attempt. Partitioning by `received_at` would break this: the second attempt arrives at another time and would count as new.

The tracking query must also help PostgreSQL to skip old partitions: `WHERE parcel_id = :id AND scanned_at >= :parcel_created_at`. Without the second condition it searches the index of every weekly partition.

### 1.5 Phase 4 — High-level design (minutes 13–23)

Draw the simplest thing that works, then show where it breaks. This earns you every extra box.

**Version 1:**

```text
scanner / courier app ──┐
                        ├──► load balancer ──► API (stateless, 4+ instances) ──► PostgreSQL
web page / shop API  ───┘                                                        primary + standby
```

*Stateless* means that an instance keeps nothing between requests, so any instance can serve any request and you can add more.

> "This version works at our size. Let me find where it hurts. Problem one: if the database fails over, it's away for about a minute. At peak that's 1,200 scans per second times 60: 72,000 scans that devices must resend, all at once. I want to accept scans even when the database is down, so I put a queue in front. Problem two: 5,800 lookups per second, two queries each, compete with the writes on the same server. I'd put a cache in front of the lookups. Problem three: photos, which go directly to object storage."

**Version 2:**

```text
                                   ┌──────────────┐  2 enqueue   ┌───────┐
 scanner ──1 POST /scans──► LB ───►│  scan API    │─────────────►│ queue │
                                   └──────────────┘◄─3 202 only  └───┬───┘
                                                      when stored    │ 4 batch
                                                                     ▼
                                   ┌─────────────┐  5 one tx    ┌────────────┐
                                   │ PostgreSQL  │◄─────────────│ scan worker│
                                   │ + standby   │              └─────┬──────┘
                                   └──▲───────┬──┘                    │ 6 delete key
                                miss  │       │ outbox relay          ▼
                                      │       ▼                 ┌────────────┐
                                      │   notification queue    │   Redis    │
                                      │       │                 └─────▲──────┘
                                      │       ▼                       │ hit
                                      │   e-mail / push worker        │
                                   ┌──┴───────────┐                   │
 receiver ──GET /tracking──► LB ──►│ tracking API │───────────────────┘
                                   └──────────────┘
 courier app ──PUT photo with a presigned URL──► object storage ──► CDN ──► receiver
```

**Narrate one write from end to end.** Point at each box while you speak:

> "A courier scans parcel A. The app sends the event to the load balancer, which picks a healthy scan API instance. The API checks the device's token and the format, and puts the event into the queue. Only when the queue confirms that it has stored the event do we answer 202, so an accepted scan is safe. A worker takes events in batches. In one database transaction it inserts the event, updates the parcel's status, and, if the status is important to the receiver, writes a row to an outbox table. After the commit it deletes the parcel's cache entry. A relay reads the outbox and gives the message to the notification queue."

The **outbox** is a table of messages to be sent, written in the same transaction as the business change. So the status and the intention to notify can't differ after a crash (`week4_architecture/02_pubsub_messaging.md` §3.2).

**Then one read:** "The receiver opens the page. The tracking API looks in Redis. On a hit we answer in a few milliseconds. On a miss we read the parcel and its events, store the result in Redis, and answer."

Silence is the usual mistake in this phase. If you need to think, say so: "Give me a moment to think about where this fails."

### 1.6 Phase 5 — Deep dives (minutes 23–35)

Offer two or three hard parts and let the interviewer choose:

> "I see three interesting parts: duplicated and out-of-order scans, keeping the cache correct, and what happens when things fail. Which would you like first?"

If they don't choose, take the one with the highest business risk.

**Deep dive 1: duplicates and order.** The courier's phone was offline. "Out for delivery" (07:30) arrives *after* "delivered" (10:12), and "delivered" arrives twice.

> "I handle the two problems separately. For duplicates, the primary key on the event id decides. For order, the status only moves forward in *scan time*."

```sql
BEGIN;

INSERT INTO scan_events (event_id, parcel_id, type, depot, scanned_at)
VALUES (:event_id, :parcel_id, :type, :depot, :scanned_at)
ON CONFLICT DO NOTHING;                 -- 0 rows inserted: a duplicate, stop here

UPDATE parcels
SET status = :type, status_at = :scanned_at
WHERE parcel_id = :parcel_id
  AND status_at < :scanned_at;          -- 0 rows updated: an older scan arrived late

COMMIT;
```

`ON CONFLICT DO NOTHING` tells PostgreSQL to skip the row if the key exists, instead of raising an error. The same logic, run with SQLite on the four arrivals:

```text
arrives   type               inserted  status changed   parcel status afterwards
e1        sorted                1            1          sorted
e3        delivered             1            1          delivered
e2        out_for_delivery      1            0          delivered      (late: kept in the history)
e3        delivered             0            0          delivered      (duplicate: ignored)
```

The likely follow-up is: *"What if the device clock is wrong?"* A phone that is two days ahead would block every later scan.

> "I'd reject or correct a `scanned_at` that is in the future compared with our own clock, and flag one that is older than a week for review. And `delivered` is a final state: only an explicit correction by a person can leave it."

**Deep dive 2: the cache.** The strategy is **cache-aside**: the application looks in the cache, reads the database on a miss, and stores the result.

> "How long may an entry live? A lifetime of 60 seconds would keep it fresh, but one parcel is looked up 50 times in three days, so nearly every lookup would come after the entry expired. So I use a long lifetime of an hour or more, and the worker deletes the entry when a scan arrives. Ten scans mean about ten misses in 50 lookups, plus some expiries. I'd expect a hit rate of 60 to 80 percent, and I'd measure it."

```text
peak lookups 5,800/s × 30 % misses ≈ 1,700/s × 2 queries ≈ 3,500 simple reads/s on the database
without a cache                        5,800/s × 2 queries ≈ 11,600 simple reads/s
```

> "Honestly, the second number is still possible with two read replicas. So the cache is a choice for latency and cost. The system survives without it."

A rare race remains: a reader loads the old row, the worker commits and deletes the key, and then the reader stores the old value. The lifetime of one hour limits the damage. Also read misses from the primary: a replica that lags behind would put old data into the cache.

**Deep dive 3: failure.** Go through the boxes and say "this dies, then what?" Section 4.2 has the full table.

### 1.7 Phase 6 — Wrap (minutes 35–40)

Stop designing five minutes before the end, even if a part is unfinished. Cover four things:

> "To sum up. The **first bottleneck** will be writes on the single primary. At about five times today's volume I'd batch more, and then shard by tracking number, because every scan and every lookup arrives with it. What I'd lose is the merchant's list of all parcels, which would then need its own read model. The **single points of failure** are the primary, with about a minute of failover that the queue hides from the scanners, and the region, which I accept for now. I'd **monitor** lookup p99, error rate, and the age of the oldest scan in the queue, plus one business number: parcels delivered per hour compared with last week. And the **weak point** I'd check first with a load test is the cache hit rate, because I guessed it."

Naming your own weak point is a strength. The interviewer has seen it already.

### 1.8 What keeps you senior, and what fails you

**Three phrases to use throughout:**

- "Let me check the requirement before choosing" (before every technology pick).
- "The trade-off here is…" (both sides, then commit).
- "I'll start simple and show where it breaks" (credible monolith-first thinking, `tooling/09_monolith_microservices.md` §2).

| Anti-pattern | What the interviewer concludes | Do this instead |
|---|---|---|
| Microservices in minute one | Follows fashion | One service, split when a reason appears |
| Naming products before requirements ("we'll use Kafka") | For what? | "I need a durable buffer with retries, so a queue, for example SQS" |
| Silent diagramming | Can't judge your thinking | Say every arrow aloud |
| Designing for 100× the stated scale | Wastes money | Design for the peak, say what changes at 10× |
| Never committing | Can't lead | "I choose A, and I'd switch to B if…" |
| Ignoring a hint ("what about hot keys?") | Hard to work with | Follow it: hints show where the points are |

**If you get stuck,** go back to a concrete request and follow it through the boxes. The missing part usually shows itself.

### 1.9 The section in one minute

- 5 requirements, 3 estimation, 5 API and data, 10 high level, 12 deep dives, 5 wrap.
- Propose defaults instead of asking open questions. Ask what must never happen.
- Each number ends in a decision. Each extra box answers a problem you showed in the simple version.
- Narrate one write and one read end to end. Offer the hard parts and let them steer.
- Close with the bottleneck, the SPOFs, the monitoring and your weakest assumption.

---

## 2. Estimation numbers — memorize this card

### 2.1 The card

**Time and traffic**

| Fact | Use |
|---|---|
| 1 day = 86,400 s, round to 100,000 | Divide daily numbers by 10⁵ |
| 1M requests/day ≈ **12 RPS** (≈ 10) | Multiply up: 100M/day ≈ 1,200 RPS |
| Peak = 2–5× average | 2–3 for global traffic, 5 for office hours or waves |

**Storage:** 1 KB × 1 million = 1 GB. 1 KB × 1 billion = 1 TB. A short text post is about 300 bytes, a compressed photo 200 KB to 1 MB, and a minute of HD video about 50 MB.

**The latency ladder**

| Operation | Time | If RAM took 1 second |
|---|---|---|
| Read from RAM | ~100 ns | 1 second |
| Random read from SSD | ~100 μs | 17 minutes |
| Network round trip, same data centre | ~0.5 ms | 1.4 hours |
| Seek on a spinning disk | ~10 ms | 1.2 days |
| Round trip between regions (US↔EU) | ~80–150 ms | 9–17 days |

(1 ms = 1,000 μs = 1,000,000 ns.) **Two ratios drive designs. RAM is about 1,000× faster than SSD**, so data that is read often belongs in memory. **The same data centre is about 150–300× faster than another region**, so a request must not cross regions several times. Ten sequential calls cost 5 ms inside a data centre and more than a second between continents.

**What one node can do** (order of magnitude only, and say so):

| Node | Rough capacity |
|---|---|
| PostgreSQL | Thousands of write transactions/s; tens of thousands of simple indexed reads/s on good hardware |
| Redis | ~100,000 simple operations/s |
| One Python web instance | Hundreds to about 1,000 RPS |

Python is lower because in the default build one process runs Python code on one core at a time, due to the GIL (`week2_python/01_gil_threading_multiprocessing.md`). You run several processes and several instances.

### 2.2 The recipe, with a complete example

The order is always the same: **per day → per second → peak → bytes → decision.**

> "10 million daily active users. Each reads 10 times and writes once. That's 100 million reads a day, about 1,200 per second, and 10 million writes, about 120 per second. With a peak factor of three: about 3,500 and 350. A write is 1 KB, so 10 GB a day, 3.6 TB a year. With three copies, about 11 TB. It's read-heavy, ten to one, so I think about caching first. If a fifth of the 100 GB we read per day covers most requests, 20 GB of cache is enough."

```text
reads    10M × 10 = 100M/day  ÷ 86,400 = 1,157/s  × 3 ≈ 3,500/s
writes   10M × 1  =  10M/day  ÷ 86,400 =   116/s  × 3 ≈   350/s
disk     10M × 1 KB = 10 GB/day  × 365 = 3.65 TB/year  × 3 copies ≈ 11 TB
cache    100M × 1 KB = 100 GB read per day  × 20 % = 20 GB
```

The last line uses the **80/20 rule**: often a small part of the data gets most of the requests. It's a starting guess, not a law. In production you measure the hit rate.

**DAU** means daily active users. The three copies come from replication: a primary and two replicas each store everything.

### 2.3 Little's law: from latency to pool sizes

**Little's law** sizes pools, threads and queues: *concurrency = throughput × latency*. Think of a shop: if 10 people enter per minute and each stays 5 minutes, about 50 people are inside.

```text
300 requests/s × 0.2 s each   = 60 requests in progress on average
```

So you need at least 60 worker threads, or 60 connections if each request holds one all the time, plus room for peaks.

It also runs backwards. 20 connections at 50 ms per query give at most 20 / 0.05 = **400 queries/s**, whatever the CPU says. If you need 800, make the query faster or the pool bigger. A faster query is usually the better choice.

### 2.4 Check yourself with a script

You can't use this in the interview, but you can practise with it. Estimate on paper first, then run it.

```python
DAY = 86_400
KB, GB, TB = 10**3, 10**9, 10**12


def estimate(name: str, per_day: float, size: int, peak: float, keep_days: int) -> None:
    avg = per_day / DAY
    print(
        f"{name:<8} avg {avg:>6,.0f}/s   peak {avg * peak:>6,.0f}/s   "
        f"{per_day * size / GB:>5,.0f} GB/day   kept {per_day * size * keep_days / TB:>5.2f} TB"
    )


estimate("scans", 2e6 * 10, 500, peak=5, keep_days=90)
estimate("lookups", 2e6 * 50, 2 * KB, peak=5, keep_days=0)
estimate("photos", 2e6, 200 * KB, peak=5, keep_days=90)
```

```text
scans    avg    231/s   peak  1,157/s      10 GB/day   kept  0.90 TB
lookups  avg  1,157/s   peak  5,787/s     200 GB/day   kept  0.00 TB
photos   avg     23/s   peak    116/s     400 GB/day   kept 36.00 TB
```

For lookups, the GB per day are bandwidth, not storage: 200 GB / 86,400 s ≈ 2.3 MB/s, which is nothing for a modern network card.

**The most common mistake is a factor of 1,000.** Check with one anchor: 1 million × 1 KB = 1 GB.

### 2.5 The section in one minute

Per day, divide by 100,000, times the peak factor, times the size, then a decision. RAM is 1,000× faster than SSD, and the local data centre 150–300× faster than another region. Concurrency = throughput × latency.

---

## 3. The building blocks — one paragraph each (deep dives live elsewhere)

For each block: the problem it solves, how it works, what to say when you use it, and what it costs. The one-paragraph version is in §3.11.

### 3.1 Load balancer

**Problem:** one server isn't enough, and any server can die.

A **load balancer** receives all requests and passes each one to one of several servers. It sends a **health check** to each server every few seconds, for example `GET /health`, and stops using one that fails.

| | Layer 4 | Layer 7 |
|---|---|---|
| Sees | TCP connections (IP and port) | HTTP requests (path, headers) |
| Can | Forward very fast, any protocol | Route `/api` and `/images` differently, end TLS, retry another server |
| AWS name | Network Load Balancer | Application Load Balancer |

**How it chooses a server.** *Round robin* takes the next one in turn. *Least outstanding requests* takes the server with the fewest requests in progress, which is better when some requests are slow.

**It requires a stateless application.** If the login session is in the memory of server 1, a request to server 2 is logged out. So sessions go to Redis or a signed token (`week7_security_design/02_authn_authz.md` §3).

**Follow-up: "Isn't the load balancer a SPOF?"** A managed one runs on several machines in several **Availability Zones** (separate data centres in one region), and DNS returns more than one address.

### 3.2 Cache

**Problem:** the same expensive question is asked again and again.

The default is **cache-aside with a TTL** (time to live, after which an entry disappears). On a miss, the application reads the database and fills the cache. Details, with the race it contains, are in `week1_databases/06_scaling.md` §6. Three things go wrong, and you should name them before being asked:

| Demon | What happens | Mitigation |
|---|---|---|
| **Invalidation** | The database changed, the cache still has the old value | Delete the key after the commit, plus a TTL as a safety net |
| **Stampede** | A popular key expires, and 500 requests miss at the same moment and run the same query | One request takes a lock per key and loads, the others wait; or serve the old value while one refreshes it (*stale-while-revalidate*); add random **jitter** to TTLs so that keys don't expire together |
| **Hot key** | One key gets so many requests that its single Redis node is full | A small cache in each application process for a second or two; or store the value under several keys (`k#1` … `k#8`) and read a random one |

**Say the cost:** a second copy of the truth, and a new failure mode. If the cache dies, can the database take the full load?

### 3.3 Database choices

**Start with PostgreSQL**: one writer (the *primary*) plus read replicas. It gives you transactions, constraints and flexible queries, and §2 shows how far one server goes.

Reach for another kind of store when a specific access pattern demands it:

| Store | Good at | You give up |
|---|---|---|
| Key-value / wide-column (DynamoDB, Cassandra) | Known lookups by key at very large scale, many writes | Joins and new questions later |
| Document (MongoDB) | Nested objects read and written as a whole | Relations between them become your job |
| Time-series (TimescaleDB, InfluxDB) | Measurements by time, with compression and expiry | General use |
| Column store (ClickHouse, BigQuery) | Sums over billions of rows | Fast single-row updates |

**The partition key is the most important choice at scale.** It's the column that decides on which server a row lives. Say three things: what you'd shard by, which query that makes fast, and **which query you give up**. For the parcels: "By tracking number. A parcel and all its scans stay on one shard. The merchant's list of parcels would have to ask all shards, so it needs a separate read model."

A bad key creates a **hot partition**: with the date as key, all of today's writes hit one server. Theory: `week1_databases/06_scaling.md` §5 and `week1_databases/07_nosql_and_orm.md`.

### 3.4 Queue vs log

**Problem:** the work is slower than the request, comes in bursts, or must survive a crash of the consumer.

| | Queue (SQS, RabbitMQ) | Log (Kafka, Kinesis) |
|---|---|---|
| A message is | A task: one worker takes it, then it's deleted | A record that stays for days, at a position (*offset*) |
| Read again | No | Yes: a consumer moves its offset back |
| Several independent readers | Each needs its own queue | Each has its own offset |
| Order | Usually none; per group in SQS FIFO | Per partition |
| Typical use | Send e-mails, resize images | Feed analytics, search and fraud from one stream |

**Always state the delivery guarantee:** "At-least-once, so my consumers are idempotent." *At-least-once* means that a message can arrive twice, because the acknowledgement can get lost. *Idempotent* means that the second time changes nothing. Full treatment: `week4_architecture/02_pubsub_messaging.md` §2.

**A queue doesn't create capacity.** If 1,200 messages arrive per second and workers handle 1,000, the queue grows by 200 per second. It only helps if the peak ends. Monitor the *age of the oldest message*, because that is the delay users feel.

### 3.5 CDN and object storage

**Problem:** files are large, and users are far away.

**Object storage** (Amazon S3, Google Cloud Storage) keeps files under a key, very durably and cheaply. The database stores only the key.

A **presigned URL** lets a client upload or download one file directly. Your API creates a URL with a signature and an expiry time, for example "PUT this key, within 10 minutes". The storage service checks the signature. So 400 GB of photos per day never touch your application servers.

A **CDN** (content delivery network) is a set of caches in many cities. The first user in Zürich fetches the file from the origin; the next one gets it from the local cache. It suits files that are the same for everyone. Put the version in the file name (`app.3f9a.js`), so you never have to invalidate it.

### 3.6 Search

**Problem:** `WHERE name LIKE '%shoe%'` reads every row, and it finds neither "shoes" nor typing errors.

PostgreSQL has **full-text search (FTS)**: it turns text into a list of normalised words (`tsvector`) and indexes it with a GIN index, a map from each word to its rows (`week1_databases/03_indexes.md` §2). That's enough for many products. **OpenSearch** (a fork of Elasticsearch) adds relevance tuning, facets, typo tolerance and scale over many nodes.

Its cost is a second copy of the data. You must feed it with changes, for example from an outbox. It's always slightly behind, and it needs its own operations.

> "I don't add a second data system until the first one demonstrably fails."

That is a staff-level sentence, if you can also say *how* it would fail: slow p99 on text queries, or ranking that the product team can't tune.

### 3.7 Rate limiter

**Problem:** one client sends 100× the normal traffic, by mistake or on purpose, and everybody suffers.

A **rate limiter** counts requests per client and rejects those above the limit with HTTP status 429 and a `Retry-After` header. It sits at the entrance, before expensive work. With several API servers, the count must be shared, usually in Redis. Drill 2 in `week7_security_design/05_system_design_drills.md` builds it completely.

### 3.8 ID generation

**Problem:** you need unique ids, perhaps on many servers at once, and sometimes ids that nobody can guess.

| Kind | How it works | Good | Watch out |
|---|---|---|---|
| Sequence (`bigint` identity) | The database counts | Small, sorted, simple | Needs the database; guessable from outside |
| UUIDv4 | 122 random bits | Any client can create it | Random position in the B-tree index: more page writes and a less useful cache |
| **UUIDv7** | 48 bits of time in ms, then random bits | Any client can create it; new ids sort last, so the index stays compact | Shows the creation time |
| Snowflake (from Twitter) | 64 bits: 41 time, 10 machine, 12 counter | 4,096 ids per ms per machine, sorted, half the size of a UUID | You must assign machine numbers and handle a clock that goes back |
| Random short code | For example 7 characters | Short, not guessable | Check for collisions |

**What to say:** "UUIDv7 as the default when clients or several services create ids, `bigint` inside one database, and a random code where people see it." UUIDv7 is available as `uuidv7()` in PostgreSQL 18 and later, and `uuid.uuid7()` in Python 3.14 and later. An unguessable id is never the access check. You still verify that the caller may see the object.

### 3.9 Consistent hashing

**Problem:** you have 4 cache nodes and choose one with `hash(key) % 4`. You add a fifth node. Now `hash(key) % 5` gives a different node for 80 % of the keys. The cache is practically empty, and the database gets the full load.

**Consistent hashing** places the nodes on a circle of hash values. A key belongs to the next node clockwise. A new node takes over only the piece just before it, about 1/5 of the keys, and all other keys stay.

```text
        hash circle                         add node E between A and B

      A ●───────────● B                     A ●────● E ─────● B
        │  keys →B  │                          keys→E  keys→B
        │           │                       only the keys between A and E move
      D ●───────────● C
```

With one point per node, the pieces would have very different sizes. So each node gets many points (*virtual nodes*), for example 200. `week1_databases/06_scaling.md` §5.3 has the runnable code: 80 % of keys move with modulo, 19 % with the ring.

**Where you meet it:** clients of cache clusters, Cassandra and DynamoDB-style stores, load balancers that want the same user on the same server. Redis Cluster uses a relative: a fixed 16,384 *slots*, and slots move between nodes.

### 3.10 WebSockets and notification fan-out

**Problem:** the server has news, but in HTTP only the client can start.

**Polling** asks every few seconds. It's simple, and good enough for many dashboards. **Server-Sent Events (SSE)** keep one HTTP response open and push text to the client. **WebSockets** keep a connection open in both directions (`tooling/04_websockets.md` §4 compares them).

An open connection lives on *one* server. If user 7 is connected to server A and the event arrives at server B, B must reach A. The usual answer is a **pub/sub channel** such as Redis Pub/Sub: B publishes "for user 7", and every server that holds a connection of user 7 sends it on.

**Fan-out** means that one event becomes many messages. One post to 10 million followers is 10 million writes. Drill 3 is about this.

### 3.11 The section in one minute

- **Load balancer:** L4 or L7; health checks remove bad nodes; a stateless application makes "add instances" true.
- **Cache:** cache-aside + TTL; invalidation, stampede, hot key.
- **Database:** PostgreSQL first; another store for a specific access pattern; the partition key decides everything at scale, so name the query you give up.
- **Queue vs log:** a task that is consumed and gone, or a replayable stream with many readers. At-least-once plus idempotent consumers.
- **CDN and object storage:** static files near the user; presigned URLs bypass your servers.
- **Search:** PostgreSQL FTS until it hurts, then OpenSearch.
- **IDs:** UUIDv7 or `bigint` inside, random codes outside. **Consistent hashing:** only 1/N of the keys move.

---

## 4. The four cross-cutting conversations (where staff-level shows)

These four come up in every design. Raise them yourself.

### 4.1 Consistency

"Where is eventual consistency acceptable?" is the question underneath every design. **Eventual consistency** means that copies may differ for a while and agree later. Answer it for each piece of data, not for the system:

| Data | Needs | Why |
|---|---|---|
| Feed, timeline, parcel page | Eventual | Ten seconds late hurts nobody |
| Account balance, last item in stock | Strong: decided in one transaction on the primary | Two buyers would get the same item |
| "My own" recent change | Read-your-own-writes | Otherwise the user believes it failed and does it again |

**CAP** says that during a network partition a replicated system must choose between answering and being consistent. **PACELC** adds that even without a partition you trade latency against consistency (`week1_databases/02_cap_and_distributed.md` §4).

**Read-your-own-writes.** A user posts a comment. It goes to the primary. The page reloads from a replica that is 300 ms behind, and the comment is missing. The standard fix is to send *this user's* reads to the primary for a few seconds after a write, for example with a timestamp in the session. Other users can read the replica.

### 4.2 Failure: "this dies, then what?"

Every box in your diagram needs an answer.

| Box | What happens | Answer |
|---|---|---|
| Load balancer / zone | A data centre fails | Managed, in several Availability Zones |
| Application instance | Requests in progress fail | Stateless; the health check removes it, others take over, autoscaling replaces it; clients retry idempotent calls |
| Database primary | No writes for a while | The managed service promotes the standby. AWS gives 1–2 minutes as typical for a classic RDS Multi-AZ instance, and often under 35 s for a Multi-AZ cluster. The queue holds the writes |
| Cache | All reads go to the database | Degrade: serve from the database, with a stampede guard, a limit on concurrent queries, and fewer extras on the page |
| Queue consumer | Backlog grows | Messages wait; restart, add workers. A message that always fails goes to a **dead-letter queue (DLQ)** after some attempts. Someone gets an alert, fixes the cause and sends it again (*redrive*) |
| Region | Everything is away | The honest answer below |

> "For a region failure I'd go active-passive: a copy of the data in a second region that we switch to. I'd state the RTO and the RPO. Active-active only if the business case pays for resolving conflicts between two writers."

**RTO** (recovery time objective) is how long you may be down. **RPO** (recovery point objective) is how much recent data you may lose. With asynchronous replication a few seconds late, the RPO is those few seconds.

### 4.3 Idempotency and exactly-once (your home turf)

A client sends "capture CHF 50", the answer gets lost, and it sends the request again. The network can't tell you whether the first one worked.

> "Exactly-once *delivery* doesn't exist, because the acknowledgement can always be lost. Exactly-once *effect* is achievable: the sender gives each operation a stable idempotency key, and the receiver stores the key in the same transaction as the side effect. A unique constraint rejects the second one."

Then connect it to your work: idempotency across vendor APIs was a design goal of your Headcount365 middleware, and at Bold you built webhook notifications for payment events. Add the concrete mechanism only as you really built it: "In our case the key was ____ and it was stored in ____."

**The two halves:** deduplication at the consumer, and the outbox at the producer. If the effect is outside your database, such as a call to an acquirer, no transaction covers both. Then you pass the key on to the other side and reconcile unclear cases (`domain/01_card_payments.md` §10b).

### 4.4 Observability

Close every design with "the three signals I'd watch":

1. **p99 latency per endpoint.** The average hides the slow requests.
2. **Error rate by class**: 4xx separately from 5xx, timeouts separately.
3. **Queue depth and consumer lag**, best as the age of the oldest message.

Add **one business metric**, for example payments authorised per minute. All servers can be healthy while a wrong configuration declines every card. Only the business number shows it. More in `tooling/10_observability.md` §4. Saying this unprompted shows that you operate what you design.

### 4.5 The section in one minute

Consistency per entity: money strong, timelines eventual, own writes from the primary. For each box: "it dies, then what?" Exactly-once effect through a key in the same transaction. Three technical signals plus one business metric.

---

## 5. Choosing under pressure — the decision one-liners

An interviewer asks "SQL or NoSQL?" to see whether you commit *and* know your limits. So each answer has two parts: a default, and the condition that would change it.

| Question | The committed answer | What would change it |
|---|---|---|
| SQL or NoSQL? | "Postgres until an access pattern breaks it; then the store that fits *that pattern*, and I keep the transactional core relational." | Write volume above one primary, with only key lookups |
| Microservices? | "Monolith first; split when team scaling or independent deploy/scale needs force it. The split boundary comes from the domain model (Week 5), not from tech enthusiasm." | Several teams block each other's releases |
| Sync or async? | "User-facing read path: sync. Anything with a side effect that can tolerate 100 ms: queue it. I get retries, smoothing and decoupling." | The user needs the result to continue, such as a card authorisation |
| Push or pull (feeds)? | "Fan-out-on-write for normal users, fan-out-on-read for celebrities: a hybrid, because both pure versions collapse." | A small network: pull is enough |
| Strong or eventual? | "Per entity, not per system: money strong, timelines eventual." | The cost of being wrong for a second |
| Cache everything? | "Cache the read-heavy hot set with a measured hit rate; caching write-heavy or long-tail data is complexity without payoff." | A measured hit rate, for example under 50 % |

**Async isn't free.** The user sees "processing", consumers must be idempotent, and you must operate a queue and its DLQ. Mention the price when you choose it.

*Long tail* means the many items that are each requested rarely. Each of them is evicted before it's asked for again.

**The sentence for any choice:** "I choose A because the requirement is X. It costs me Y. I'd move to B when Z." With Z as a number, for example "when writes pass 5,000 per second", it's a decision that others can check later.

---

## 5b. The review checklist for a distributed workflow

When the design crosses a network, or when you're handed someone else's to review, ask these in order. There are six groups; if you remember only the group names under pressure, the questions come back. After each question you find the answer for the parcel system from §1, as a model.

**Boundaries and failure modes**

- Which components run independently? *Devices, scan API, queue, workers, PostgreSQL, Redis, notification provider.*
- Which network calls can time out? *All arrows in the diagram.*
- What can fail after the remote side performed the action but before the caller received the response? *The 202 to the courier, and the "sent" from the e-mail provider.*
- Which failures are partial rather than total? *In a batch of 100 scans, one is invalid: store the 99 and put the one aside.*

**Business invariants**

- What must never happen? (Double charge, duplicate booking, negative inventory, two active owners.) *An accepted scan is lost; "delivered" goes back.*
- What may happen temporarily? (Stale dashboard, delayed notification, out-of-date search index.) *The page is some seconds old.*
- What is the smallest scope in which ordering is required? *One parcel.*

**Delivery and effects**

- Can a message be delivered more than once? *Yes, by the device and by the queue.*
- What stable ID identifies one logical operation? *`event_id`, created on the device before the first attempt.*
- Is deduplication stored atomically with the effect? *Yes: event, status and outbox row in one transaction.*
- What happens when the effect is external to the local database? *An e-mail may be sent twice after a crash. That is acceptable here; for a payment it wouldn't be.*
- How long are idempotency records retained? *90 days, as long as the partition. Longer than any device stays offline.*

**Time and coordination**

- Are timestamps being used as if they prove causality? *Partly: `scanned_at` comes from different clocks. So we check it against our clock and make `delivered` final.*
- Is a monotonic clock used for durations and deadlines? *Yes, for timeouts. The wall clock can jump (`foundations/06_distributed_systems.md` §2).*
- Does the workflow really require a global order, or only per-entity order? *Per parcel.*
- Is consensus necessary, and if so, what decision is it coordinating? *Only "who is the database primary", and the managed service does that.*

**Replication and consistency**

- Which consistency model does each read path require? *Tracking page: eventual. Customer service: primary.*
- Can a follower read be stale? *Yes, so cache misses read from the primary.*
- What is the replication-lag behavior during failover? *The standby is synchronous, so no committed scan is lost.*
- What prevents split-brain and stale leaders? *The managed service isolates the old primary before it promotes the new one (**fencing**). Split-brain means that two servers both act as the leader.*

**Resilience and operations**

- Are deadlines propagated across service calls? *The tracking API has 200 ms in total: 20 ms for Redis, the rest for the database.*
- Are retries bounded, jittered, and safe? *Devices wait 1, 2, 4 … up to 60 s, plus a random part.*
- Can retries amplify an outage? *Yes, when all depots come back at once. The queue absorbs it.*
- Are queues and concurrency bounded? *A fixed number of workers with a fixed connection pool.*
- What is shed or degraded first under overload? *Shop polling (429), then the event history on the page. Never the scans.*
- How will operators detect, replay, and reconcile incomplete work? *An alert on message age and on the DLQ, a redrive script, and a daily report of parcels without a scan for three days.*

---

## 6. Self-check

1. Recite the six phases with their minute budgets. What happens in a design interview with no requirements phase?
2. 50M requests/day — average RPS, peak RPS? 500-byte records at 2k writes/s — storage/year?
3. The latency ladder: RAM, SSD, same-DC, cross-region — and the two ratios that drive design.
4. Cache stampede: what is it, three mitigations?
5. Queue vs log — three differences and one canonical use each.
6. "This dies — then what?" for: cache cluster, DB primary, an entire region.
7. Exactly-once: what's impossible, what's achievable, and the mechanism you actually shipped?
8. When do you *not* cache? When is adding OpenSearch premature?
9. The read-your-own-writes problem and its standard fix.
10. Deliver the three observability signals + one business metric for a payment API, unprompted.
11. A service handles 500 requests/s and each holds a database connection for 40 ms. How many connections are busy on average?
12. Why is `event_id` created by the device and not by the API?
13. You add a fifth node to four cache nodes. How many keys move with modulo, and how many with consistent hashing?
14. When do you use UUIDv7, a `bigint` sequence, and a random code?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Requirements 5, estimation 3, API and data model 5, high-level design 10, deep dives 12, wrap 5. Without requirements you design for a scale and features you invented. You can't justify any choice, because there is nothing to compare it with, and the interviewer has to stop you in the middle.

**2.** 50M / 86,400 ≈ 580 RPS, or 500 with the 100,000 shortcut. Peak with a factor of 2–5: about 1,200–2,900. Storage: 2,000 × 500 B = 1 MB/s, × 86,400 = 86 GB/day, × 365 ≈ 31.5 TB per year for one copy, and about 95 TB with three.

**3.** 100 ns, 100 μs, 0.5 ms, 80–150 ms. RAM is about 1,000× faster than SSD, so hot data goes to memory. The same data centre is 150–300× faster than another region, so keep the data near the code and avoid repeated cross-region calls.

**4.** A popular entry expires and many requests miss at once, so all of them run the same expensive query. Mitigations: a lock per key, so that only one loads; stale-while-revalidate, where the old value is served during the refresh; and jitter on TTLs, so that many keys don't expire together.

**5.** A queue deletes a message after processing, a log keeps it. A queue message goes to one worker, a log record can be read by many independent groups. A log can be replayed and is ordered per partition; a standard queue is neither. Uses: a queue for sending e-mails, a log for feeding analytics and search from the same events.

**6.** Cache: reads fall through to the database, protected by a stampede guard and a limit on concurrent queries, with fewer features. Primary: the standby is promoted within roughly one or two minutes; writes wait in the queue or are retried with idempotency keys. Region: switch to a passive second region with a stated RTO and RPO; active-active only if the business pays for conflict resolution.

**7.** Exactly-once *delivery* is impossible, because the acknowledgement can be lost and the sender must choose between sending again and losing the message. Exactly-once *effect* is possible: at-least-once delivery plus a key stored in the same transaction as the effect. For the last part, name only what you built: which key, which table or store, and what happened to a duplicate.

**8.** Don't cache data that is written about as often as it's read, long-tail data with a low hit rate, or values where an old answer is dangerous, such as the balance used to approve a payment. OpenSearch is premature while PostgreSQL full-text search meets the latency and the relevance the product needs.

**9.** The user writes to the primary and then reads from a replica that is behind, so the own change seems to be missing. Fix: for a few seconds after a write, read that user's data from the primary, or wait until the replica has reached the position of the write.

**10.** "I'd watch p99 latency per endpoint, the error rate by class, with acquirer timeouts separate from our own 5xx, and the lag of the webhook queue. And one business number: authorised payments per minute compared with the same hour last week, because a wrong configuration can decline every card while all servers look healthy."

**11.** Little's law: 500 × 0.04 = 20 busy on average. Plan for the peak, for example 40, and check that the total over all instances stays below the database's limit.

**12.** The dangerous repetition happens between device and API. If the API created the id, each attempt would get a new one, and a repeated scan would look like a new event. The id must exist before the first attempt.

**13.** Modulo: about 80 %, because a key stays only if both remainders agree. Consistent hashing: about 1/5, only the keys that the new node takes over.

**14.** UUIDv7 when clients or several services create ids and you want a compact index. `bigint` when one database creates them and nobody outside sees them. A random code when people see or type it and it mustn't be guessable, together with a real permission check.

</details>

**Q: "Walk me through how you'd design [anything]."**

> 🎯 "Before boxes: who uses it, what are the core three operations, and what scale and latency are we honestly designing for? I'll estimate QPS and storage from that in 30 seconds, because those numbers pick half the architecture. Then an API and data model, then the simplest design that works: typically stateless services behind a load balancer, Postgres, cache-aside Redis, and a queue for side effects. Then I'd rather go deep where it's hard than broad where it's easy: for this system the hard parts are [X and Y], and the trade-off I'd surface first is [Z]. And at the end I'll tell you the first bottleneck and what I'd monitor to see it coming."
