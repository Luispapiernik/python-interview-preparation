# Foundations 6 — Distributed Systems: The Honest Fundamentals

> Week 1's CAP, Week 4's delivery guarantees, and Week 7's design drills all stand on a small set of impossibility facts and coping patterns. This chapter derives them in order, so that "at-least-once + idempotency" stops being a slogan and becomes the only conclusion left standing. Foundations 3 (IP's failure list) is assumed.

---

## 1. What makes a system "distributed," and why that's a problem

A **distributed system** is components on multiple machines cooperating by **message passing** — with **no shared memory, no shared clock, and independent failures**. Each absence breaks an assumption single-machine programming silently relies on:

1. **No shared memory** → all knowledge travels in messages, which (Foundations 3) can be lost, duplicated, reordered, delayed.
2. **No shared clock** → "at the same time" is undefined; timestamps from different machines aren't comparable at fine grain.
3. **Independent failures** → parts die while others continue — and, critically, **a dead node and a slow network are indistinguishable from the outside**. A timeout tells you *something* is wrong, never *what*.

That third point is the generator of most of this chapter. Formally: in an **asynchronous** system (no bound on message delay), you cannot build a perfect failure detector — and the **FLP result** shows deterministic consensus is impossible with even one faulty process. Practice escapes with timeouts, randomness, and majority votes; the impossibilities tell you what *must* be traded, not that nothing works.

**The Two Generals problem** — the second load-bearing impossibility: two parties communicating over a lossy channel can never reach *certain* agreement that both will act, because the last acknowledgment can always be lost, regresing infinitely. Consequence: **exactly-once *delivery* is unachievable**. Any sender must retry-on-doubt (introducing duplicates) or not (risking loss). The entire delivery-semantics menu — at-most-once, at-least-once — is just choosing which; and **exactly-once *effect*** is engineered on top: at-least-once delivery + duplicate suppression at the receiver via an **idempotency key** stored transactionally with the side effect. Week 4 B3, the tooling track's MQTT QoS and gRPC deadlines, and your Bold webhooks are this one paragraph, four times.

---

## 2. Time and order

Wall clocks (**physical clocks**) drift, and NTP corrections make them *jump — backwards included*; comparing timestamps across machines at millisecond grain is fiction. What replaces them is *logical* time:

- **Happened-before** (Lamport's relation, the honest primitive): a → b if a precedes b in one process, or a is a send and b its receive, or transitively. Events unrelated by → are **concurrent** — neither is "first," and no clock fix will change that; it's an ontological fact about distributed events.
- **Lamport clocks**: each process counts events; messages carry the count; receivers take max(local, received)+1. Gives a total order *consistent with* happened-before — enough for "process in some agreed order."
- **Vector clocks**: one counter per node; comparison reveals *whether* two events are ordered or concurrent — the tool for conflict *detection* (Dynamo-style stores use them to spot concurrent writes needing resolution).

Design consequences you'll reuse: last-write-wins by timestamp silently drops concurrent updates (know that you're accepting it); ordering guarantees in real systems are **per-key/per-partition**, not global (Week 4 B5 — global order = one serialization point = no scale); and "the event with the later timestamp happened later" is only true within one process.

---

## 3. Replication: copies and their price

Replicate for durability (survive node loss), availability (serve despite failures), latency (serve near users), and read scale. The price is the **consistency problem**: copies that can disagree. The standard configurations:

- **Single-leader**: all writes to one leader, shipped (WAL, Foundations 4) to followers. Simple, ordered, the relational default. *Synchronous* followers → no loss on failover but write latency and availability coupling; *asynchronous* → fast writes, replication lag, and possible loss of recent commits on failover. **Failover is the hard part**: detecting leader death (timeouts — see §1's indistinguishability), electing a successor (consensus, §4), and fencing the old leader against **split-brain** (two nodes believing they lead → divergent writes; prevented by quorums and fencing tokens).
- **Multi-leader / leaderless** (Dynamo-family): writes at multiple nodes; conflicts are structural, resolved by vector clocks + merge, CRDTs, or last-write-wins. **Quorums** make read-your-writes arithmetic: with N replicas, W-node writes and R-node reads overlap when **W + R > N**.

**Consistency models — the contract vocabulary**, strongest first: **Linearizability** — every operation appears to occur atomically at some instant between invocation and response; the system behaves as one copy (CAP's C). **Sequential** — some global order consistent with each process's order, not real time. **Causal** — causally-related operations seen in order everywhere; concurrent ones may differ. **Session guarantees** — read-your-own-writes, monotonic reads (never see older after newer). **Eventual** — replicas converge, eventually; nothing promised meanwhile. Interviews are won by *placing systems and needs* on this ladder: money wants linearizable-per-account; feeds want eventual with read-your-own-writes.

**CAP, stated honestly** (Week 1's version, now derivable): during a **P**artition — which §1 makes unavoidable — a replicated system must refuse some requests (**C**: stay linearizable, sacrifice availability) or answer from both sides (**A**: stay available, sacrifice linearizability). No partition, no dilemma — hence **PACELC**: *else*, the everyday trade is **L**atency vs **C**onsistency (synchronous replication costs every write an RTT; asynchronous costs staleness).

---

## 4. Agreement: consensus, leases, and the systems that sell it

**Consensus** — nodes agreeing on one value/order despite failures — underlies leader election, distributed locks, atomic configuration, and replicated state machines. **Paxos** proved it possible (majority quorums, two phases); **Raft** made it teachable: nodes are follower/candidate/leader; a candidate wins an election by majority vote in a numbered *term*; the leader replicates a log, entries committing once a majority store them; a failed leader's successor is guaranteed (by election rules) to hold all committed entries. Majorities are the trick — any two majorities intersect, so decisions survive minority failure. Cost: every decision is a quorum round-trip — consensus is expensive; use it for *coordination*, not data-path traffic.

Practical packaging: **ZooKeeper/etcd** are consensus-backed stores exposing primitives — leader election, locks, watches, configuration. **Leases** are the honest distributed lock: a lock *with an expiry*, renewed by heartbeat, so a dead holder's lock frees itself; correctness against the resurrected-holder race needs **fencing tokens** (monotonic numbers checked by the resource). Say "lease + fencing token" instead of "distributed lock" and you sound like you've been burned properly.

**Distributed transactions**: **two-phase commit** (coordinator: prepare-all, then commit-all) gives cross-resource atomicity but **blocks** — participants hold locks while a crashed coordinator is in doubt. Modern designs prefer the **saga**: a sequence of local transactions with compensating actions (Week 4/5's pattern), trading atomicity for availability plus explicit failure choreography.

---

## 5. The coping patterns (why every design drill answer looks alike)

From §1–§4, the standard moves — each is "which impossibility am I routing around":

- **Timeout + retry + exponential backoff + jitter** — the only failure detector you get, made safe (idempotency, §1) and herd-proof (jitter — Week 3 E5).
- **Idempotency keys everywhere effects happen** — the Two Generals tax, paid once per side effect.
- **Per-key ordering, not global** — §2's concurrency fact, embraced (partition by payment ID).
- **Quorums for the control plane, leases+fencing for exclusivity** — §4 without overpaying.
- **Event logs + outbox** — turn "update state and tell others" from a dual-write race into local-transaction + replay (Week 4 B6).
- **Backpressure and bounded queues** — unbounded buffering converts overload into memory death (Foundations 3's flow control, generalized).
- **Degrade explicitly** — pick per-feature what happens under partition/overload: serve stale, shed load, fail closed for money and open for browsing (Week 7's fail-open/closed rate-limiter question is this pattern surfacing).

---

## 6. Self-check

1. State the three absences defining a distributed system and one broken assumption per absence.
2. Why are a dead node and a slow network indistinguishable, and what's the only detector available?
3. Prove exactly-once delivery impossible (Two Generals). Derive the full delivery-semantics menu and the exactly-once-*effect* construction.
4. Why are cross-machine timestamps unreliable? Define happened-before and concurrency; Lamport vs vector clocks — what does each buy?
5. Sync vs async single-leader replication: name each side's cost, and the three hard parts of failover.
6. Define split-brain and its two preventions. State the quorum inequality and what it guarantees.
7. Recite the consistency ladder with one-sentence definitions; place a bank balance, a product page, and a social feed.
8. State CAP honestly, then PACELC. Which trade-off do you pay on every request even without partitions?
9. Raft in five sentences. Why majorities? Why is consensus kept off the data path?
10. Why is a lease more honest than a lock, and what does the fencing token specifically prevent? 2PC vs saga — what's traded?

**Q: "How do you handle failures in a distributed system?"**
→ "Start from what's impossible and design backwards. I can't distinguish slow from dead — so everything gets timeouts, and every retry assumes duplicates, which means every side effect carries an idempotency key stored transactionally. I can't get exactly-once delivery — so I aim for exactly-once effect. I can't order events globally without a serialization point — so I choose per-key ordering, partitioned by the ID whose invariants matter. Coordination that genuinely needs agreement — leader election, locks — goes through a consensus service, as leases with fencing tokens, and stays off the data path. And failure behavior is a per-feature product decision made in advance: payments fail closed, browsing degrades to stale. The pattern underneath: route around impossibilities instead of pretending reliability, and make every 'what if this half fails?' answerable before production asks it."
