# Day 2 — CAP, PACELC, and Distributed Consistency

> **Why this file exists:** The second half of your assigned homework. The interviewer specifically noted you could not answer on the CAP theorem. This one is dangerous because *the popular explanation of CAP is wrong*, and interviewers who know that are listening for whether you repeat the folk version.

---

## 1. CAP, stated correctly

Brewer's conjecture, proved by Gilbert & Lynch (2002):

> In a distributed system subject to **network partitions**, you cannot simultaneously guarantee **Consistency** and **Availability**.

The three letters:

| Letter | Precise meaning |
|---|---|
| **C — Consistency** | *Linearizability.* Every read returns the most recent completed write, as if there were a single copy of the data. **This is NOT the C in ACID.** |
| **A — Availability** | Every request to a **non-failing** node returns a non-error response. Note: *some* response, in *finite* time. It says nothing about latency. |
| **P — Partition tolerance** | The system continues to operate despite arbitrary network messages being dropped or delayed between nodes. |

---

## 2. The thing almost everyone gets wrong

**The folk version:** "Pick two of three — CA, CP, or AP."

**Why it's wrong:** Partitions are not a design choice. Networks fail. Cables get cut, switches reboot, a cloud AZ becomes unreachable. If your system spans more than one machine, **P is mandatory**. You do not get to opt out of physics.

So the real statement is:

> **CAP is not "pick 2 of 3." It is: when a partition happens, you must choose between C and A. That is the only choice CAP describes.**

"CA" systems don't meaningfully exist in a distributed setting. A single-node PostgreSQL is sometimes labelled CA, but only because with one node there are no partitions to tolerate — which means CAP isn't saying anything about it.

> 🎯 **Lead with this.** Opening your answer by correcting the popular framing immediately separates you from candidates reciting a blog post.

---

## 3. What the choice actually looks like

Picture a 3-node cluster. The network splits: node A on one side, nodes B and C on the other. A write arrives at node A.

**CP choice — refuse the write.**
Node A can't reach a quorum, so it returns an error or blocks. Data stays consistent; that node is unavailable. Chosen by systems where a wrong answer is worse than no answer.
*Examples:* etcd, ZooKeeper, Consul, HBase, MongoDB with majority write concern, Spanner.

**AP choice — accept the write.**
Node A takes the write locally and reconciles later. The system stays up; two clients can now read different values for the same key. Requires a conflict-resolution story — last-write-wins, vector clocks, or CRDTs.
*Examples:* Cassandra, DynamoDB (default), Riak, CouchDB.

**The senior point:** this is a *per-operation* decision, not a system-wide one. DynamoDB lets you request a strongly consistent read on a case-by-case basis. Cassandra exposes tunable consistency per query (`ONE`, `QUORUM`, `ALL`). Real systems don't have a single CAP label — they have a knob, and your job is knowing which position to turn it to for which operation.

```
Cassandra tunable consistency:
  R + W > N  ⟹  strong consistency
  where N = replication factor, R = read quorum, W = write quorum

  N=3, W=1, R=1  → fast, eventually consistent  (1+1 = 2, not > 3)
  N=3, W=2, R=2  → strongly consistent          (2+2 = 4 > 3)
  N=3, W=3, R=1  → fast reads, slow/fragile writes
```

---

## 4. PACELC — the extension that matters more in practice

Daniel Abadi's observation: CAP only tells you about behaviour *during a partition*, which is rare. It says nothing about the other 99.9% of the time. PACELC fills the gap:

> **If there is a Partition (P), choose between Availability (A) and Consistency (C);**
> **Else (E), choose between Latency (L) and Consistency (C).**

The "else" branch is the one you live with daily. Synchronous replication to another region costs you real milliseconds on every single write. Asynchronous replication is fast but means a replica can serve stale data.

| System | Classification | Reading |
|---|---|---|
| PostgreSQL (sync replication) | PC/EC | Consistent always; pays latency |
| PostgreSQL (async replication) | PC/EL | Consistent under partition; stale reads on replicas normally |
| DynamoDB | PA/EL | Available and fast by default; strong reads opt-in |
| Cassandra | PA/EL | Tunable, but defaults favour availability and latency |
| MongoDB (majority) | PC/EC | Consistency-first |
| Google Spanner | PC/EC | Consistent globally — pays for it with TrueTime atomic clocks |

> 🎯 **This is the paragraph that makes you sound senior:** "CAP only describes behaviour during partitions, which are rare. PACELC is more useful day to day, because it names the trade-off you're always making — consistency versus latency. When I chose async read replicas, I wasn't making a CAP decision, I was making the E-branch decision: accepting stale reads to avoid paying cross-AZ round-trip on every write."

---

## 5. Consistency models, ordered from strong to weak

You need this vocabulary because "eventually consistent" is far too coarse a term.

| Model | Guarantee |
|---|---|
| **Linearizable** (strong) | Reads return the latest completed write. The system behaves as one copy. Requires consensus — costly. |
| **Sequential** | All nodes see operations in the same order, but that order need not match real time. |
| **Causal** | Causally-related operations are seen in order by everyone; concurrent ones may be seen in any order. *The sweet spot for many apps — it's the strongest model achievable while staying available under partition.* |
| **Read-your-writes** | A client always sees its own prior writes. Cheap, and prevents the single most common user-visible bug ("I saved it and it's gone"). |
| **Monotonic reads** | You never see time go backwards — once you've read a value, you won't later read an older one. |
| **Eventual** | If writes stop, replicas converge. Says nothing about *when*, or what you see meanwhile. |

**Why this matters practically:** the "I updated my profile and it still shows the old name" bug is a read-your-writes violation caused by round-robin load balancing across async replicas. The fix isn't strong consistency — it's routing that user's reads to the primary for a few seconds, or using a session token to pin them to a sufficiently-caught-up replica (next section shows how).

---

## 6. Replication in practice — what PostgreSQL actually does

The theory above becomes concrete the moment you add a replica.

**Physical (streaming) replication.** The primary writes every change to its **WAL** (write-ahead log). A standby connects, receives the WAL stream and replays it, producing a byte-for-byte copy of the whole cluster. A standby that accepts read-only queries while replaying is a **hot standby** (a *read replica*). Every point in the WAL has an address, the **LSN** (log sequence number) — think of it as "how far into history this server is".

**Logical replication** sends row-level changes for chosen tables (publish/subscribe). It's used for upgrades across major versions, feeding other systems, or replicating a subset — not for HA.

**Synchronous vs asynchronous** — the PACELC "else" choice, as a setting:

| Mode | COMMIT returns when… | Cost | What you can lose if the primary dies |
|---|---|---|---|
| Async (default) | the primary has flushed its own WAL | lowest latency | the last few transactions the replica hadn't received (**RPO > 0**) |
| Sync (`synchronous_standby_names` + `synchronous_commit = on`) | a standby has also flushed the WAL | +1 network round trip per commit | nothing that was acknowledged |
| `remote_apply` | a standby has *applied* it (visible to reads there) | slowest | nothing; and reads on that standby see the write |

**Replication lag** is how far a replica is behind, in bytes of WAL or seconds. On the primary: `SELECT client_addr, replay_lag FROM pg_stat_replication;`. On a replica: `SELECT now() - pg_last_xact_replay_timestamp();`. Lag grows with write bursts, long queries on the replica that conflict with replay, and slow networks — and it's never exactly zero with async replication.

**Read-your-writes with LSNs** — the precise fix for the profile bug:

```sql
-- on the primary, right after the user's write (same connection)
SELECT pg_current_wal_lsn();                        -- e.g. 0/3A2B1C8 — return it to the client / keep it in the session
-- later, before reading on a replica
SELECT pg_last_wal_replay_lsn() >= '0/3A2B1C8';     -- true → this replica has the write; false → wait briefly or use the primary
```

**Failover.** Postgres itself doesn't elect a new primary. Tools such as **Patroni** do, and they use a consensus store (etcd, Consul, ZooKeeper — §7) to agree on who the leader is, so two nodes can never both believe they're primary. With async replication, promoting a replica after the primary dies **loses whatever hadn't been replicated** — committed and acknowledged to the client. That's the real meaning of "async replication has an RPO". For a ledger, that pushes you to synchronous replication (or to a managed service that does it, e.g. Multi-AZ RDS) and to an idempotent, reconcilable design for the remainder.

> 🎯 **Say this:** "Postgres streams its WAL to replicas. Async is the default, so replicas lag and a failover can lose acknowledged commits; sync replication closes that gap at the cost of a round trip per commit. For read-your-writes I return the write's LSN and only read from a replica whose replay LSN has passed it — otherwise I read from the primary."

---

## 7. Consensus: how CP systems stay consistent

If you claim CP, something has to decide what "the truth" is. That's a consensus algorithm.

**Raft** (understandable by design) and **Paxos** (older, harder) both work on the same principle:

1. Elect a **leader**.
2. All writes go through the leader.
3. The leader replicates each entry to followers and waits for a **majority (quorum)** to acknowledge.
4. Once a majority acks, the entry is committed.

**Why a majority?** Because two disjoint majorities cannot exist in one cluster. With 5 nodes, a quorum is 3 — so a 2/3 network split can only ever have a quorum on one side. That side keeps operating; the minority side refuses writes. **Split-brain becomes structurally impossible.**

Corollary that gets asked: **always use an odd number of nodes.** 3 nodes tolerate 1 failure; 4 nodes *also* tolerate only 1 (quorum is 3). The fourth node adds cost and no fault tolerance.

**Two-phase commit (2PC)** is worth distinguishing — it's for atomic commit across systems, not consensus. Coordinator sends `prepare`, all participants vote, coordinator sends `commit` or `abort`. Its fatal flaw: if the coordinator dies after everyone votes yes, participants are **blocked holding locks indefinitely**. This is exactly why microservice architectures favour **Sagas** (compensating transactions) over distributed 2PC. Expect this to come up under Solution Architecture too — see Week 4.

---

## 8. Connecting to your own work

Bold.co payments is a genuinely good CAP story. Use it:

> "Payment processing forces the CAP conversation constantly. Authorization has to be CP — if I can't reach a quorum, I must decline rather than risk double-charging, because an incorrect authorization costs real money and a declined one costs a retry. But the webhook notification pipeline for those same events is deliberately AP: I'd rather deliver a notification twice than not at all, so it's at-least-once delivery with idempotency keys on the consumer side. Same system, opposite choices, because the cost of being wrong is asymmetric between the two paths."

And Headcount365:

> "The vendor-agnostic middleware was integrating external APIs I didn't control and couldn't make consistent. So the design accepted eventual consistency and invested in reconciliation instead — error-reconciliation workflows that detect and repair divergence. That's the practical shape of choosing A over C: you're not avoiding the inconsistency, you're budgeting to detect and fix it."

---

## 9. 🎯 The 90-second answer

**Q: "Explain the CAP theorem."**

> "CAP says that in a distributed system experiencing a network partition, you can't have both consistency and availability.
>
> I'd start by flagging that the popular 'pick two of three' framing is misleading. Partitions aren't something you choose — networks fail, that's a given. So P is mandatory for any real distributed system, and the actual statement is narrower: *when a partition occurs*, you choose between C and A. There's no meaningful 'CA' distributed system.
>
> Also, the C in CAP is linearizability — every read sees the latest write, as though there's one copy. That's a different thing from the C in ACID, which is about constraints. People conflate them constantly.
>
> Concretely: partition splits the cluster, a write arrives at a minority node. CP means refuse it — etcd, ZooKeeper, Spanner. AP means accept it and reconcile later — Cassandra, Dynamo. And it's usually per-operation, not per-system: DynamoDB lets you ask for a strongly consistent read; Cassandra gives you R + W > N as a tunable knob.
>
> In practice I find PACELC more useful. It adds: *else*, when there's no partition, you're still choosing between latency and consistency. That's the trade-off you make every day — synchronous replication costs milliseconds on every write, async gives you stale replica reads. Partitions are rare; that latency decision is constant."

**Follow-ups to have ready:**

- *"Is Postgres CP or AP?"* → Single node: CAP doesn't apply. With sync replication it's PC/EC; with async replicas it's PC/EL, since you accept stale reads for latency.
- *"What's the C in CAP vs the C in ACID?"* → CAP's C is linearizability, a distributed-systems ordering property. ACID's C is constraint satisfaction, a single-node integrity property. Unrelated despite sharing a letter.
- *"How do CP systems avoid split-brain?"* → Majority quorum. Two disjoint majorities can't coexist, so only one side can commit. Hence odd node counts.
- *"What's eventual consistency, and is it good enough?"* → Replicas converge if writes stop. Usually too weak a guarantee on its own — most apps actually need read-your-writes and monotonic reads, which are cheap to add and prevent the bugs users actually notice.
- *"Why not 2PC across microservices?"* → Coordinator failure blocks participants holding locks. Sagas with compensating transactions trade atomicity for availability, which is the right trade at service boundaries.

---

## 10. Self-check

1. Why is "pick two of three" a misleading description of CAP?
2. What exactly does the C in CAP mean, and how does it differ from ACID's C?
3. What does the A in CAP guarantee — and what does it *not* guarantee?
4. Give the PACELC classification of Postgres with async replicas, and justify it.
5. In Cassandra with N=3, give an R/W pair that's strongly consistent and one that isn't.
6. Why does a 4-node cluster tolerate no more failures than a 3-node one?
7. A user updates their profile and immediately sees the old value. Which consistency model was violated, and what's the cheapest fix?
8. Why do microservices prefer Sagas to 2PC?
9. What can you lose when an async replica is promoted after the primary dies — and what does synchronous replication cost?
10. How do you guarantee read-your-writes with replicas using LSNs?

**Tomorrow: indexes — the mechanical foundation for Day 4's `EXPLAIN ANALYZE`, which is the other item the interviewer named.**
