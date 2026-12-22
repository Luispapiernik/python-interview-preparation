# Foundations Exam — Answer Key

---

## Section A (25 pts)

### A1 — Memory hierarchy (5 pts)

Registers <1 ns → L1/L2/L3 caches ~1–30 ns → RAM ~100 ns → SSD ~100 μs → disk ~10 ms → same-DC network ~0.5 ms → cross-region ~80–150 ms. The two driving ratios: **RAM ≈ 1000× SSD** (justifies caching: Redis in front of Postgres, the buffer pool itself) and **same-DC ≈ 150–300× cross-region** (justifies locality: regional architecture, CDNs, and why chatty cross-region APIs die). Full marks: latencies within an order of magnitude + both ratios + one concrete justification each.

### A2 — Process vs thread (5 pts)

Process: an instance of a program in execution plus its OS-granted resources — a private virtual address space, file descriptors, credentials, ≥1 thread; isolated from other processes. Thread: the unit of CPU scheduling — program counter, registers, and stack — inside a process, **sharing the address space, heap, and descriptors** with siblings. Benefit from sharing: zero-cost data passing (no serialization — contrast multiprocessing's pickling). Danger from sharing: unsynchronized concurrent mutation → race conditions, requiring locks.

### A3 — Race condition (5 pts)

A bug where the outcome depends on the relative timing of concurrent operations. Concretely: `counter += 1` is LOAD, ADD, STORE; threads T1 and T2 both LOAD 5, both ADD, both STORE 6 — one increment lost. Database costume: the **lost update** anomaly — two read-modify-write transactions, the second overwriting the first. Fixes: threads → a lock making the composite atomic; database → atomic update (`UPDATE ... SET n = n + 1`, Django `F()`), `SELECT FOR UPDATE`, or Serializable-with-retry. Full marks requires saying it's the *same* anomaly.

### A4 — Virtual memory (5 pts)

Virtual memory: each process has its own private address space, translated to physical memory by OS + MMU via page tables. Page: the fixed translation unit (~4 KiB). Page fault: the trap when a process touches an unmapped page; the OS resolves it by allocating/loading. Thrashing: working set exceeds RAM → continuous faulting/swapping → throughput collapse. RSS = physical pages actually resident; virtual size = address space reserved. **Alert on RSS** (and swap activity) — virtual size is mostly noise.

### A5 — Durability gap (5 pts)

`write()` returns when data reaches the kernel's page cache — not the device; a crash before writeback loses it. The database's answer is the **WAL** with the rule: *the log record is fsynced to durable storage before commit is acknowledged.* Mapping: **Durability** and **Atomicity** answer the crash-mid-write problem of `foundations/01_how_computers_run_programs.md` §6 (log replay redoes committed work, uncommitted work is never visible — `foundations/04_database_internals.md` §4); **Isolation** answers the interleaving of concurrent writers from §5 of the same chapter, at transaction scale.

---

## Section B (25 pts)

### B1 — Floats and money (5 pts)

IEEE 754 is binary scientific notation with a fixed mantissa; 0.1 and 0.2 have infinite binary expansions and are stored rounded, so their sum differs from rounded 0.3. Rules: compare *computed* floats with a justified tolerance (`math.isclose`), not `==`; money follows exact decimal accounting rules → `decimal.Decimal` with explicit rounding, or integer minor units — because ledgers require exact sums, and binary floats cannot represent decimal cents exactly.

### B2 — Text (5 pts)

Character set: *which* characters exist, each assigned an integer code point (Unicode; á = U+00E1). Encoding: *how* code points become bytes. UTF-8 wins by: ASCII bytes unchanged (backward compatibility), variable length 1–4 bytes (compactness), self-synchronizing with no byte-order issue. Boundary rule: decode bytes→str at input, work in str, encode str→bytes at output. Prevents: mojibake (bytes decoded with the wrong encoding) and UnicodeDecodeError-at-a-distance (bytes smuggled deep into the program before failing).

### B3 — Hash tiers (5 pts)

Hashable contract: `a == b ⟹ hash(a) == hash(b)`, and the hash is stable over the object's lifetime — hence mutable containers are unhashable and defining `__eq__` without `__hash__` unhashes a class. Cryptographic adds: preimage resistance (output → input infeasible) and collision resistance (finding any colliding pair infeasible). Built on tier 1: dict/set, Week 6's hash-map patterns. On tier 2: Git's content-addressed object store, webhook HMAC signatures, password hashing (with deliberate slowness added).

### B4 — IP → TCP (5 pts)

IP's failure list: **lost, duplicated, reordered, delayed**. Sequence numbers → reordering and duplication; ACK + retransmission → loss; nothing cures delay — timeouts merely bound waiting (and are the root of ambiguity in §C4). Flow-control window → receiver overflow; congestion control → network overload. Promise-limits: delivery is to the receiving *kernel's buffer* (application processing unconfirmed — application-level acks are your job), and no message boundaries (framing is your job).

### B5 — RTT cost (5 pts)

Fresh HTTPS: TCP handshake 1 RTT + TLS 1.3 handshake 1 RTT + request/response 1 RTT ≈ 3 RTTs ≈ ~300 ms at 100 ms cross-region — before any work. Justifies connection pooling/keep-alive (and regional locality). Flow control protects **the receiver** (advertised buffer window, explicit); congestion control protects **the shared network** (inferred from loss/delay signals — slow start, AIMD).

---

## Section C (30 pts)

### C1 — B-tree derivation (6 pts)

Binary search over sorted disk data still costs ~30 page reads for 10⁹ keys. Trick: **width instead of height** — hundreds of sorted keys per node, one node = one page → fan-out ~500 → height 3–4; top levels stay cached, so a lookup is a few page reads. Sortedness gives: range scans (leaves in key order, linked — BETWEEN/ORDER BY walk sequentially) and the left-prefix rule (composite index sorted by a, then b, then c — conditions must consume a prefix; equality first, range last). Writes tax: every INSERT/UPDATE/DELETE must maintain every index's tree (plus splits) — indexes are bought with write throughput.

### C2 — WAL consequences (6 pts)

Rule: log record fsynced before commit acknowledges; data pages updated lazily. (1) Fast commits: sequential append is the disk's fastest operation — one fsync per commit instead of scattered page writes. (2) Crash recovery: replay from checkpoint; transactions without commit records never become visible. (3) Cheap rollback: abort = mark transaction dead; its versions are invisible by MVCC rules — O(1), no undo of pages. (4) Replication: ship the same log to replicas and replay — physical replication *is* WAL shipping; lag is replay lag.

### C3 — MVCC (6 pts)

Writes create new row versions stamped with creator (xmin) and eventually deleter (xmax) transaction ids; a snapshot records which transactions were committed at its creation; a version is visible if created-by-committed-before-snapshot and not deleted-by-committed-before-snapshot. Readers never block writers and vice versa — reads touch only versions. **Read Committed** = snapshot per statement (statements see fresh commits — non-repeatable reads). **Repeatable Read** = snapshot per transaction (stable view; concurrent same-row writes → serialization error, retry). **SSI** adds read/write dependency tracking across transactions, aborting potential cycles — catching **write skew** (both transactions read a condition, both act, jointly violating it), the anomaly snapshots alone allow.

### C4 — Exactly-once (6 pts)

Two Generals: over a lossy channel, the final acknowledgment can always be the lost one, so certain mutual knowledge is never reached. For the sender, a missing ack never proves the operation didn't happen — so **exactly-once *delivery* can't be assumed**. Menu: at-most-once (no retry — loss possible), at-least-once (retry on doubt — duplicates guaranteed). Construction of exactly-once *effect*: at-least-once delivery + idempotency key (the operation's unique id) stored **under a unique constraint in the same transaction as the side effect** — the constraint, not application logic, makes replays no-ops. Full marks: "same transaction" and "unique constraint" both present.

### C5 — Consistency ladder + CAP (6 pts)

**Linearizable**: every operation appears atomic at an instant between start and end; one-copy behavior. **Sequential**: some global order consistent with each process's order (not real time). **Causal**: causally-related ops seen in order everywhere; concurrent ones may differ. **Session guarantees**: read-your-own-writes, monotonic reads. **Eventual**: convergence, eventually; nothing meanwhile. Placement: balance → linearizable (per account); product page → eventual/cached with TTL; feed → eventual + read-your-own-writes. CAP: during a partition choose linearizability or availability — P isn't optional; PACELC adds: **else**, the everyday trade is latency vs consistency (sync replication costs RTT per write; async costs staleness).

---

## Section D (20 pts)

### D1 — Pipeline (5 pts)

Tokenize → parse (AST) → compile (bytecode in a **code object**: immutable instructions + constants + names, cached as .pyc) → evaluate (interpreter loop). **Frame**: one execution of a code object — locals, value stack, instruction pointer — stacked per call (RecursionError = depth bound). **Function object**: code object + defining environment: globals, closure cells, and **default values evaluated once, at def time** → the mutable-default trap (`def f(x, acc=[])` shares one list across calls).

### D2 — References (5 pts)

Call-by-object-reference: parameters are names bound to the caller's objects. Mutation through the parameter is visible to the caller (`xs.append` — caller sees it); rebinding is not (`xs = []` — caller unaffected): references are passed by value. Aliasing: `a = b` copies a reference; two names, one object; mutation through either visible through both — copy explicitly when independence is needed. `is` = identity, `==` = value (type-defined via `__eq__`); use `is` only for singletons like None — small-int/string interning makes `is` *appear* true for some values as an implementation accident, never a contract.

### D3 — Scopes and closures (5 pts)

LEGB: Local → Enclosing → Global → Builtins. Compile-time rule: any assignment anywhere in a function makes that name local to the entire function — so read-before-assign of an intended global raises **UnboundLocalError** (the read resolves to the unbound local); `global`/`nonlocal` redirect the binding. Closure trap: closures capture **variables** (cells), not values — `[lambda: i for i in range(3)]` → all 2 (one shared i, final value 2). Fixes: default argument (`lambda i=i: i` — defaults evaluate at def time) or a factory function creating a fresh scope per value.

### D4 — Protocols (5 pts)

**Iterable**: `__iter__` returns a fresh iterator. **Iterator**: has `__next__` (raises StopIteration when done) and is its own iterable. **Generator**: a function with `yield`, returning an iterator whose frame suspends between values — lazy, O(1) memory; the suspended-frame model prefigures coroutines. Mapping: `with` → `__enter__`/`__exit__` (exit guaranteed on every path); `for` → `__iter__`/`__next__`; `x[k]` → `__getitem__`; `x + y` → `__add__`. Attribute lookup: `__getattribute__` orchestrates → data descriptors on the type → instance `__dict__` → non-data descriptors (functions — hence bound methods) → class/MRO attributes → `__getattr__` fallback.

---

## Retention rule

Misses become review-queue flashcards automatically. The two hard-rule items (A3, C4) each have **five costumes** in this program — race/lost-update/F()/lock/serializable-retry, and QoS-1/webhook-key/SQS-redelivery/gRPC-deadline/outbox-relay. If you missed either, your next session is finding all five and saying the connection out loud.
