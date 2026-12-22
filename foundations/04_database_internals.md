# Foundations 4 — Database Internals: How a Database Actually Stores and Protects Data

> Week 1 teaches you to *use* transactions, indexes, and EXPLAIN. This chapter builds the machine underneath so those behaviors are derivable instead of memorized: pages and buffer pools, B-trees from first principles, the WAL, and how MVCC implements isolation. Foundations 1 (memory hierarchy, crash-vs-durability gap) and 2 (bytes, hashing) are assumed.

---

## 1. The problem statement

A database is a program that keeps structured data **durable** (survives crashes), **consistent** (invariants hold), **concurrent** (many writers at once), and **queryable** (find things without scanning everything) — on hardware that fights back: RAM is fast but volatile, disks are durable but slow (SSD ~100 μs, and only in page-sized units), and the OS lies about when writes are durable (Foundations 1 §6). Every structure in this chapter is one of those four requirements meeting one of those three hostilities.

---

## 2. Pages and the buffer pool

Databases read and write disks in **pages** (Postgres: 8 KB) — never single rows — because storage devices transfer in blocks and the memory hierarchy rewards locality. A table is a file of pages ("heap file" in Postgres), each page holding row versions plus a small directory.

The **buffer pool** is the database's own cache of pages in RAM. Every read goes through it (hit = ~100 ns, miss = a disk read); every write dirties a page in it, flushed to disk later. Two consequences you'll use constantly in Week 1:

- **The cost of a query is roughly the number of pages it touches.** `EXPLAIN (BUFFERS)` shows hit vs read counts; an index's entire value proposition is touching fewer pages.
- **"The working set fits in RAM" is the single most important capacity question** for a database — it's Foundations 1's thrashing story at the storage layer.

---

## 3. B-trees, from first principles

You need to find one row among a billion without reading a billion. Sorted data + binary search gives O(log₂ n) ≈ 30 *disk reads* — still too many. The fix: make the tree **wide instead of tall**.

A **B-tree** stores hundreds of sorted keys per node, sized so one node = one page. With fan-out ~500, a billion keys need height **3–4** — three or four page reads to find anything, and the top levels live permanently in the buffer pool, so often it's one actual disk read. Nodes split when full (growing the tree upward), keeping it always balanced. That is the entire trick; everything else is bookkeeping.

Properties that follow (these become Week 1's index rules):

- **Range scans are free**: leaves are in key order (and linked), so `BETWEEN`, `ORDER BY key`, and prefix queries walk leaves sequentially.
- **The left-prefix rule**: a composite index on `(a, b, c)` is sorted by a, then b, then c — usable for conditions on `a`, `a,b`, `a,b,c`, but not `b` alone (the b's are scattered across all a's). Equality columns first, the range column last: a range on `a` leaves the b-order useless below it.
- **Every index taxes every write**: INSERT/UPDATE/DELETE must maintain each B-tree. Indexes are bought with write throughput and storage.
- Other index types answer other shapes (hash: equality only; GIN: contains/membership over arrays and JSON; BRIN: huge naturally-ordered tables) — the B-tree is the default because *sorted order* answers the most question shapes.

**LSM trees** — the other storage-engine family (Cassandra, RocksDB, LevelDB): writes append to a memtable flushed as sorted immutable files, compacted in the background; reads may consult several files (Bloom filters keep this cheap). Trade: much faster writes, slower/more-variable reads — the standard "write-optimized vs read-optimized" storage answer, worth one fluent paragraph in any design interview.

---

## 4. The WAL: durability and atomicity

The **write-ahead log** is an append-only file with one rule: **the log record of a change reaches durable storage (fsync) before the commit is acknowledged.** Sequential appends are the fastest thing a disk does, so this makes commits both durable and fast; the actual data pages are updated lazily in the buffer pool and flushed whenever convenient.

Crash recovery follows immediately: on restart, replay the log forward from the last **checkpoint** (a periodic "everything before here is on disk" mark), redoing committed work; transactions with no commit record are simply never made visible. **Atomicity and durability are both corollaries of the log.** So is **replication**: ship the same WAL stream to replicas and replay it there — physical replication *is* WAL shipping, and replication lag is replay lag. When Week 1 says "rollback is O(1) in Postgres," this is why: aborting just marks the transaction dead; its row versions are ignored by visibility rules (§5) and cleaned later.

`synchronous_commit = off` trades the fsync-before-ack rule for latency — a crash can lose the last few commits but never corrupts consistency. Knowing that knob exists, and what it does and doesn't risk, is a senior flourish.

---

## 5. MVCC: isolation without readers blocking writers

The naive concurrency answer — lock everything you read or write — collapses under load. **MVCC (multi-version concurrency control)** is the answer relational databases converged on: **writers create new row versions instead of overwriting; readers read the versions visible to their snapshot.** Readers never block writers, writers never block readers.

Mechanics in Postgres, concretely: every row version carries the creating transaction's id (xmin) and, once deleted/updated, the deleting one's (xmax). A **snapshot** is "which transaction ids were committed as of my start." Visibility check: a version is visible if its creator committed before my snapshot and its deleter (if any) did not. An UPDATE is a delete-marking plus an insert of a new version. Dead versions accumulate — **vacuum** reclaims them; a long-running transaction pins old versions alive (its snapshot might need them), which is why "long transactions bloat the database" is a real operational rule.

Now Week 1's isolation levels become *derivable*:

- **Read Committed** = new snapshot per statement → two identical SELECTs in one transaction can disagree (non-repeatable reads allowed).
- **Repeatable Read** = one snapshot per transaction → stable reads; in Postgres this is full snapshot isolation (phantoms excluded too, beyond the SQL standard). Concurrent writes to the same row surface as serialization errors you must retry.
- **Serializable** = snapshot isolation + tracking of read/write dependencies among transactions (SSI), aborting one when a dependency cycle could make the outcome non-serial — catching **write skew**, the anomaly snapshots alone permit (two transactions each read a condition, both act, jointly violating it: the two-doctors-on-call story).
- Writes still take **row locks** — two transactions updating the same row serialize; that plus foreign keys and explicit `SELECT FOR UPDATE` is where **deadlocks** (Foundations 1 §5, same cycle, database costume) come from, resolved by detection and victim abort.

---

## 6. Query execution: from SQL to a plan

SQL is declarative — you state *what*, the database chooses *how*. The **planner/optimizer** parses the query, enumerates strategies (scan choices: sequential vs index; join algorithms: nested loop, hash join, merge join; orders of joining), prices each using **statistics** about your data (row counts, value distributions collected by ANALYZE), and executes the cheapest plan.

Everything Week 1 teaches about `EXPLAIN ANALYZE` is auditing this process: **estimated vs actual rows** is the planner's model vs reality (a large mismatch means the stats misled it — every downstream choice was priced wrong); seq scan on a huge table with a selective filter means it couldn't use an index (wrong columns, wrong expression, or its estimates said "not selective enough"); a nested loop exploding means the inner side ran far more than priced. **You fix plans by fixing what the planner believes** (ANALYZE, better indexes, rewritten predicates), not by wishing for a different join type.

One derivable rule to carry: an index lookup costs ~4 page reads *per row found* (tree walk + heap fetch); a sequential scan costs pages-in-table but streams. So for queries returning a large fraction of the table, **the seq scan is genuinely cheaper** — "why isn't it using my index" often has the answer "because it's right."

---

## 7. What "NoSQL" changes, seen from the internals

With this chapter absorbed, the NoSQL trade-offs of Week 1 become mechanical rather than ideological. A key-value or document store typically: drops cross-entity transactions (no multi-aggregate WAL coordination), drops joins (no planner; access is by key, denormalize instead), partitions by key from day one (Foundations 6 takes over from here), and often chooses LSM storage (write-optimized). What you gain is horizontal scale and model fit for a *specific* access pattern; what you lose is exactly the machinery of §4–§6 — which is why the standard senior answer is "relational until an access pattern demonstrably demands otherwise, and keep the money in the relational core."

---

## 8. Self-check

1. State the four requirements and three hostilities; map two structures from this chapter to the pairs they answer.
2. Why pages? What two facts follow for query costing and capacity planning?
3. Derive the B-tree: what problem, what trick, what height for a billion keys, and why range scans and the left-prefix rule fall out of "sorted."
4. Why does every index slow writes? When is a sequential scan genuinely the right plan?
5. B-tree vs LSM in one paragraph: mechanism and workload trade-off.
6. State the WAL rule. Derive from it: fast commits, crash recovery, O(1) rollback, and replication.
7. Explain MVCC mechanics (xmin/xmax, snapshot, visibility). Why do readers never block writers? What does vacuum do, and why do long transactions bloat?
8. Derive Read Committed vs Repeatable Read from snapshot timing. What extra machinery makes Serializable, and what anomaly does it uniquely catch?
9. Where do row locks and deadlocks still occur under MVCC, and how are deadlocks resolved?
10. What does the planner price plans with, and what are the two honest fixes when EXPLAIN shows estimate ≠ actual?

**Q: "How does a relational database guarantee ACID?"** *(now answerable from mechanism, not acronym)*
→ "Durability and atomicity come from the write-ahead log: every change is logged and fsynced before commit acknowledges, so recovery replays committed work and uncommitted work is never made visible — rollback is just marking the transaction dead. Isolation comes from MVCC: writers create new row versions, readers read a snapshot's worth of versions, so reads and writes don't block each other; the isolation level is really the snapshot policy — per statement for Read Committed, per transaction for Repeatable Read, plus dependency tracking for Serializable, which is what catches write skew. Consistency is the contract half: the engine enforces the invariants you declared — constraints, foreign keys — at commit. And the operational corollaries follow: retry serialization failures, keep transactions short so vacuum can reclaim versions, and treat the buffer pool's hit rate as the database's vital sign."
