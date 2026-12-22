# Day 46 — The System Design Interview: Method, Building Blocks & Numbers

> **System design is the round that decides senior vs staff.** The content you already have — scaling (`week1/06`), microservices (`tooling/09`), messaging (`week4/02`), observability (`tooling/10`), scalability (`tooling/11`) — is the *material*. What's been missing is the *method*: a repeatable 40-minute structure, and the estimation reflexes. Today installs both; tomorrow you drill.

---

## 1. The 40-minute structure (use it every single time)

| Phase | Time | What you do | What they're grading |
|---|---|---|---|
| **1. Requirements** | 5 min | Functional: core 3–4 features only. Non-functional: users/RPS, read:write ratio, latency targets, consistency needs, availability target | Do you engineer the problem or jump to boxes? |
| **2. Estimation** | 3 min | QPS, storage/year, bandwidth, cache size — round numbers | Comfort with magnitude, not precision |
| **3. API + data model** | 5 min | 3–5 endpoints, request/response, key entities, IDs | Interface thinking |
| **4. High-level design** | 10 min | Boxes and arrows: client → LB → service → DB/cache/queue. **Narrate a request end-to-end** | Coherence |
| **5. Deep dives** | 12 min | The 2–3 hard parts — *let the interviewer steer*; DB choice + partition key, cache strategy, the failure story | Depth on demand — this is where the level is set |
| **6. Wrap** | 5 min | Bottlenecks, SPOFs, evolution path, what you'd monitor | Judgment, honesty about trade-offs |

**The three phrases that keep you senior throughout:**

- "Let me check the requirement before choosing" (before every tech pick)
- "The trade-off here is…" (both sides, then commit)
- "I'll start simple and show where it breaks" (monolith-first credibility, from `tooling/09`)

**Anti-patterns that fail candidates:** microservices in minute one; naming products before requirements ("we'll use Kafka" — for what?); silent diagramming; designing for 100× the stated scale; never committing to a choice.

---

## 2. Estimation numbers — memorize this card

**Time & traffic:** 1 day ≈ 86,400 s (round to 100k). 1M requests/day ≈ **12 RPS** (≈ 10). 100M/day ≈ 1,200 RPS. Peak = 2–5× average.
**Storage:** 1 KB × 1M = 1 GB. 1 KB × 1B = 1 TB. A tweet ≈ 300 B; a photo ≈ 200 KB–1 MB; a video-minute ≈ 50 MB.
**Latency ladder (the classic):** RAM ~100 ns · SSD ~100 μs · same-DC network ~0.5 ms · disk seek ~10 ms · cross-region (US↔EU) ~80–150 ms. **Rule: RAM is ~1000× faster than SSD; same-DC is ~150–300× faster than cross-region — cache and locality decisions fall out of these ratios.**
**Single-node ballparks (order of magnitude only, say so):** Postgres: thousands of write transactions/s, tens of thousands of simple indexed reads/s on good hardware; Redis: ~100k ops/s; a Python app server: hundreds–1k RPS per instance (GIL — scale horizontally; you know this story from Week 2).

**Little's law — the formula that sizes pools, threads and queues:** *concurrency = throughput × latency*. 300 requests/s × 0.2 s each = 60 requests in flight on average — so 60 worker threads or DB connections, plus headroom for peaks. It also runs backwards: 20 connections at 50 ms per query cap you at 400 queries/s, whatever the CPU says.

**Worked one-liner (rehearse the cadence):** "10M DAU, 10 reads + 1 write each → 100M reads/day ≈ 1,200 read RPS, 120 write RPS, peak ×3 ≈ 4k/400. Writes at 1 KB → 100 GB/day → ~36 TB/year raw, ×3 replication ≈ 100 TB. Read-heavy 10:1 → cache-first design; the 80/20 rule says ~20 GB of cache covers the hot set."

---

## 3. The building blocks — one paragraph each (deep dives live elsewhere)

- **Load balancer:** L4 vs L7; health checks evict bad nodes; stateless app tier is what makes "just add instances" true (sessions → Redis, from Day 44).
- **Cache:** cache-aside + TTL as default; the three demons — invalidation (TTL + event-driven purge), stampede (per-key lock / stale-while-revalidate / jittered TTLs), hot key (local cache layer, key splitting). Details in `week1/06`.
- **Database:** start Postgres, single writer + replicas. Reach for NoSQL when a specific access pattern demands it (DynamoDB: known key-based lookups at scale). **Partition key choice is the whole game at scale** — say what you'd shard by and what query it optimizes, and name the cross-shard query you're giving up.
- **Queue (SQS/Rabbit) vs log (Kafka/Kinesis):** queue = task distribution, consumed-and-gone; log = replayable ordered stream, multiple independent consumers. From `week4/02` — and always state the delivery guarantee: at-least-once + idempotent consumers is your Bold story.
- **CDN / object storage:** static and media at the edge; presigned URLs so uploads bypass your app tier.
- **Search:** Postgres FTS until it hurts, then OpenSearch — "I don't add a second data system until the first one demonstrably fails" is a staff sentence.
- **Rate limiter, ID generation, websockets/notification fan-out:** recognize as named subproblems; drills tomorrow.

---

## 4. The four cross-cutting conversations (where staff-level shows)

**Consistency:** "Where is eventual consistency acceptable?" is the question underneath every design. Feed/timeline: yes. Balance/inventory: no — transactional core, CAP/PACELC vocabulary from `week1/02`. Read-your-own-writes (route the author's reads to primary briefly) is the trick to name for "I posted but don't see it."

**Failure:** every box in your diagram must have an answer to "this dies — then what?" LB → multiple AZs; app → stateless, autoscaled; DB → replica promotion (mention: automated via the managed service; say the failover window); cache → degrade to DB with a stampede guard; queue → DLQs + redrive; region → the honest answer: "active-passive with RTO/RPO stated, active-active only if the business case pays for the conflict-resolution complexity."

**Idempotency & exactly-once (your home turf):** "Exactly-once delivery doesn't exist; exactly-once *effect* is achievable — idempotency keys stored transactionally with the side effect; that's how our payment webhooks survived retries." Deduplication at the consumer, outbox pattern at the producer (`week4/02`).

**Observability:** close every design with "the three signals I'd watch": p99 latency per endpoint, error rate by class, queue depth/consumer lag — plus one business metric (payments authorized/min). From `tooling/10`; saying it unprompted is what "operates what he designs" sounds like.

---

## 5. Choosing under pressure — the decision one-liners

| Question | The committed answer |
|---|---|
| SQL or NoSQL? | "Postgres until an access pattern breaks it; then the store that fits *that pattern* — and I keep the transactional core relational." |
| Microservices? | "Monolith first; split when team scaling or independent deploy/scale needs force it — the split boundary comes from the domain model (Week 5), not from tech enthusiasm." |
| Sync or async? | "User-facing read path: sync. Anything with a side effect that can tolerate 100 ms: queue it — retries, smoothing, decoupling for free." |
| Push or pull (feeds)? | "Fan-out-on-write for normal users, fan-out-on-read for celebrities — hybrid; pure versions both collapse." |
| Strong or eventual? | "Per-entity, not per-system: money strong, timelines eventual." |
| Cache everything? | "Cache the read-heavy hot set with a measured hit rate; caching write-heavy or long-tail data is complexity without payoff." |

---

## 5b. The review checklist for a distributed workflow

When the design crosses a network — or when you're handed someone else's to review — ask these in order. There are six groups; if you remember only the group names under pressure, the questions come back.

**Boundaries and failure modes**

- Which components run independently?
- Which network calls can time out?
- What can fail after the remote side performed the action but before the caller received the response?
- Which failures are partial rather than total?

**Business invariants**

- What must never happen? (Double charge, duplicate booking, negative inventory, two active owners.)
- What may happen temporarily? (Stale dashboard, delayed notification, out-of-date search index.)
- What is the smallest scope in which ordering is required?

**Delivery and effects**

- Can a message be delivered more than once?
- What stable ID identifies one logical operation?
- Is deduplication stored atomically with the effect?
- What happens when the effect is external to the local database?
- How long are idempotency records retained?

**Time and coordination**

- Are timestamps being used as if they prove causality?
- Is a monotonic clock used for durations and deadlines?
- Does the workflow really require a global order, or only per-entity order?
- Is consensus necessary, and if so, what decision is it coordinating?

**Replication and consistency**

- Which consistency model does each read path require?
- Can a follower read be stale?
- What is the replication-lag behavior during failover?
- What prevents split-brain and stale leaders?

**Resilience and operations**

- Are deadlines propagated across service calls?
- Are retries bounded, jittered, and safe?
- Can retries amplify an outage?
- Are queues and concurrency bounded?
- What is shed or degraded first under overload?
- How will operators detect, replay, and reconcile incomplete work?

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

**Q: "Walk me through how you'd design [anything]."**
→ "Before boxes: who uses it, what are the core three operations, and what scale and latency are we honestly designing for — I'll estimate QPS and storage from that in 30 seconds, because those numbers pick half the architecture. Then an API and data model, then the simplest design that works — typically stateless services behind a load balancer, Postgres, cache-aside Redis, and a queue for side effects. Then I'd rather go deep where it's hard than broad where it's easy: for this system the hard parts are [X and Y], and the trade-off I'd surface first is [Z]. And at the end I'll tell you the first bottleneck and what I'd monitor to see it coming."
