# Glossary — The Standard Definitions

> **How this file works.** Every term below has a precise, standard definition — the definition you would give in an interview, not a paraphrase. Throughout the study material, the **first mention of a term in each section is automatically linked here**; click it to jump to the definition, then use the **trail bar** (bottom of the screen) to jump back to where you were. Hovering a linked term shows the definition without leaving the page. If a definition here surprises you, the concept isn't yours yet.

---

## Computing and operating systems

### Process
An instance of a program in execution, together with the resources the operating system grants it: its own virtual address space, file descriptors, credentials, and at least one thread. Processes are isolated from each other by the OS; they communicate only through explicit inter-process communication (pipes, sockets, shared memory, signals).

### Thread
The unit of CPU scheduling: an independent stream of execution (program counter, register state, and stack) inside a process. All threads of a process share the same address space and resources, which makes data sharing cheap and data races possible.

### Virtual memory
An abstraction in which each process sees a private, contiguous address space, which the OS and hardware (the MMU, via page tables) translate to physical memory on demand. It provides isolation between processes, allows memory over-commitment, and enables swapping pages to disk.

### Page
The fixed-size unit (typically 4 KiB) in which virtual memory is mapped and managed. A *page fault* is the hardware trap raised when a process touches a page not currently mapped to physical memory; the OS resolves it by loading or allocating the page.

### System call
The controlled mechanism by which a user-space process requests a service from the kernel (opening files, sending network data, creating processes). It involves a privilege-mode switch, which is why syscalls are orders of magnitude more expensive than function calls.

### Context switch
The act of saving one thread's execution state and restoring another's so the CPU can run it. Switching between threads of the same process is cheaper than between processes (no address-space change), but both cost microseconds and pollute CPU caches.

### Scheduler
The OS component that decides which runnable thread gets which CPU core and for how long (the *time slice* or *quantum*). Modern schedulers are preemptive: they can interrupt a running thread when its slice expires or a higher-priority thread wakes.

### File descriptor
A small non-negative integer that indexes into a process's table of open I/O resources (files, sockets, pipes). Everything-is-a-file means the same read/write/close interface applies to all of them; leaking descriptors eventually exhausts the per-process limit.

### Signal
An asynchronous notification delivered by the kernel to a process (e.g., SIGTERM = polite termination request, catchable; SIGKILL = immediate termination, not catchable; SIGSEGV = invalid memory access). The default action can usually be replaced by a handler.

### Memory hierarchy
The layered arrangement of storage by speed and size: CPU registers (~ns, bytes) → L1/L2/L3 caches (ns, KB–MB) → RAM (~100 ns, GB) → SSD (~100 μs) → disk (~10 ms) → network. Each level is roughly 10–1000× slower and larger than the one above; most performance engineering is arranging for data to be found high in this hierarchy.

### Interrupt
A hardware signal that suspends the CPU's current execution to run a kernel handler (e.g., "network packet arrived", "timer fired"). Interrupts are how the OS regains control from running programs and how preemptive scheduling is possible.

### Kernel
The core of the operating system: the always-resident, privileged program that manages memory, schedules threads, mediates hardware access, and enforces isolation. User programs interact with it only through system calls.

### Program counter
The CPU register holding the address of the next instruction to execute (also *instruction pointer*). Branches, loops and calls work by changing it.

### Instruction set architecture (ISA)
The contract between software and a processor family: the instructions, registers and addressing rules a program may rely on. x86-64 and AArch64 (64-bit ARM) are the common ones; machine code for one doesn't run on the other.

### Locality of reference
The tendency of programs to reuse recently accessed data (*temporal locality*) and data next to it (*spatial locality*). Caches, page-based storage and the speed of contiguous arrays all depend on it.

### Translation lookaside buffer (TLB)
A small CPU cache of recent virtual-to-physical address translations. A hit avoids walking the page tables in memory; it caches *translations*, while the L1–L3 caches hold *data*.

### Copy-on-write (COW)
Sharing one physical copy between several owners until one of them writes, at which point the writer gets its own copy. It makes `fork()` cheap, because a child doesn't copy its parent's memory up front.

### Resident set size (RSS)
The part of a process's memory that is in physical RAM right now. Compare *virtual size*, the address space it has reserved, which can be far larger. RSS is the number to watch for growth.

### Zombie process
A process that has exited but whose parent hasn't collected its exit status with `wait()`. It uses no CPU or memory, only an entry in the process table. An *orphan* is the opposite case: still running, but its parent has died.

---

## Data representation

### Bit and byte
A bit is the smallest unit of information: one binary digit, 0 or 1. A byte is 8 bits, the smallest addressable unit of memory in practice, able to encode 256 distinct values.

### Two's complement
The standard encoding of signed integers: a negative number −x in n bits is represented as 2ⁿ − x. It makes addition circuitry uniform for positive and negative numbers and gives a single zero; the asymmetric range (e.g., −128..127 in 8 bits) follows from it.

### IEEE 754 floating point
The standard binary representation of real numbers as sign × mantissa × 2^exponent with fixed bit budgets (64-bit double: 1 sign, 11 exponent, 52 mantissa bits). It cannot represent most decimal fractions exactly — hence `0.1 + 0.2 != 0.3` — which is why money must use decimal or integer-cent representations.

### Unicode
The universal character set: a mapping from every character in every writing system to an integer *code point* (e.g., U+00E1 for á). Unicode defines *what* the characters are, not how they're stored in bytes — that's the job of an encoding.

### UTF-8
The dominant variable-length encoding of Unicode: ASCII characters take 1 byte (and are byte-compatible with ASCII), other code points take 2–4 bytes. Decoding bytes with the wrong encoding is the root cause of mojibake; "decode at the boundary, work in text, encode at the boundary" is the standard discipline.

### Endianness
The order in which a multi-byte value's bytes are stored: little-endian (least significant byte first — x86, ARM default) or big-endian ("network byte order"). It only matters when raw bytes cross between systems — binary file formats and network protocols must fix one.

### Hash function
A function mapping arbitrary-size input to a fixed-size value such that equal inputs always produce equal outputs and outputs are spread uniformly. Uses split by requirement: hash tables need speed and spread; *cryptographic* hash functions (e.g., SHA-256) additionally require preimage and collision resistance — it must be infeasible to find an input for a given output or two inputs with the same output.

### Serialization
Converting an in-memory data structure into a byte sequence that can be stored or transmitted, and back (deserialization). Formats trade off human readability (JSON, YAML), compactness and schema evolution (Protocol Buffers, Avro), and self-description; deserializing *untrusted* bytes with a format that can encode arbitrary objects (Python pickle) is code execution.

### Mojibake
Garbled text produced by decoding bytes with the wrong encoding — `Ã©` where `é` was written is UTF-8 read as Latin-1. The bytes are intact; the interpretation is wrong.

### Grapheme cluster
What a reader perceives as one character. It may consist of several Unicode code points (a letter plus a combining accent, or an emoji with a skin tone), which is why `len(text)` can disagree with what a user counts.

### Message framing
The rule that lets a receiver find where one message ends and the next begins inside a byte stream: a length prefix, a delimiter or fixed-size records. TCP provides none, so every protocol on top of it defines its own.

---

## Networking

### OSI model and TCP/IP model
Layered reference models for network communication. The practical TCP/IP stack has four layers: link (Ethernet/Wi-Fi — delivery on one physical network), internet (IP — addressing and routing between networks), transport (TCP/UDP — process-to-process delivery semantics), application (HTTP, DNS, MQTT…). Each layer uses the one below and hides its details from the one above.

### IP (Internet Protocol)
The internet layer protocol providing best-effort, connectionless delivery of packets (datagrams) between hosts identified by IP addresses. "Best-effort" means packets can be lost, duplicated, reordered, or delayed — any stronger guarantee must be built above it.

### TCP (Transmission Control Protocol)
The transport protocol providing a reliable, ordered, duplicate-free **byte stream** between two processes, built on IP via sequence numbers, acknowledgments, retransmission, flow control, and congestion control. It guarantees delivery to the receiver's kernel buffer — not that the application processed the data — and preserves no message boundaries.

### UDP (User Datagram Protocol)
The transport protocol that adds only ports (process addressing) and a checksum to IP: connectionless, unreliable, unordered, but with preserved datagram boundaries and no connection state. The choice for latency-sensitive or loss-tolerant traffic (DNS queries, real-time media, QUIC's substrate).

### Port
A 16-bit number that, together with an IP address, identifies a specific communication endpoint (socket) on a host — the mechanism by which the transport layer delivers to the right *process*. Well-known ports conventionally identify services (80 HTTP, 443 HTTPS, 5432 Postgres).

### Socket
The OS abstraction for a network communication endpoint, exposed to programs as a file descriptor supporting read/write/close plus connection operations. A TCP connection is identified by the 4-tuple (source IP, source port, destination IP, destination port).

### DNS (Domain Name System)
The distributed, hierarchical, cached database that resolves human-readable names to records — most importantly A/AAAA (name → IP address). Resolution walks root → TLD → authoritative servers, with results cached according to each record's TTL; DNS is also a common load-balancing and failover lever.

### Latency and bandwidth
Latency is the time for one unit of data to travel from source to destination (bounded below by distance and the speed of light — cross-region ~80–150 ms round trip). Bandwidth is the volume of data transferable per unit time. They are independent: a truck of disks has enormous bandwidth and terrible latency.

### TLS (Transport Layer Security)
The protocol that adds confidentiality, integrity, and authentication to a byte stream: certificates and asymmetric cryptography establish the server's identity and agree keys, then symmetric authenticated encryption (AES-GCM) protects the data. TLS 1.3 mandates ephemeral key exchange, guaranteeing forward secrecy.

### HTTP
The application-layer request/response protocol of the web: methods (GET, POST, PUT, PATCH, DELETE) applied to resources identified by URLs, with status codes (2xx success, 3xx redirection, 4xx client error, 5xx server error), headers, and bodies. HTTP/1.1 is text-based with one response at a time per connection; HTTP/2 multiplexes binary streams over one TCP connection; HTTP/3 runs over QUIC/UDP to eliminate transport-level head-of-line blocking.

### Idempotent operation
An operation where performing it N times has the same effect as performing it once. In HTTP, GET/HEAD/PUT/DELETE are defined as idempotent, POST is not; in distributed systems, idempotency is what makes retries safe, since a client that times out cannot know whether its request executed.

### Head-of-line blocking
The situation where the item at the front of an ordered queue delays every item behind it: one slow HTTP/1.1 response blocks the connection; one lost TCP packet stalls all HTTP/2 streams sharing that connection (since TCP re-serializes); QUIC removes it by recovering losses per-stream.

### NAT (Network Address Translation)
A router technique rewriting private source addresses to a shared public address (tracking the mapping per connection), which conserves IPv4 addresses and incidentally blocks unsolicited inbound connections — the reason peer-to-peer protocols need hole-punching or relays.

### ARP (Address Resolution Protocol)
How an IPv4 host finds the MAC address of a neighbour on its local network. For a remote destination, it resolves the *gateway's* address, not the destination's. IPv6 uses Neighbor Discovery instead.

### MTU (maximum transmission unit)
The largest packet a link carries, commonly 1500 bytes on Ethernet and less inside tunnels and VPNs. TCP sizes its segments to fit (the *MSS*). When path-MTU discovery is blocked, small requests work and large ones hang.

### CIDR notation
An address plus the number of leading bits that identify the network: `10.0.0.0/16` fixes 16 bits and leaves 16 for hosts (65,536 addresses).

### Ephemeral port
The temporary local port the operating system assigns to an outgoing connection. The range is finite, so opening connections without reusing them can exhaust it.

### Bandwidth-delay product (BDP)
Bandwidth × round-trip time: how much data must be in flight to keep a path full. At 100 Mbit/s and 100 ms it is 1.25 MB; a window smaller than that caps throughput however fast the link is.

---

## Databases and transactions

### Transaction
A group of database operations executed as a single logical unit with the ACID guarantees: it either completes entirely (commits) or has no effect (aborts/rolls back). Transactions are the database's mechanism for maintaining invariants in the presence of failures and concurrency.

### ACID
The four transactional guarantees. **Atomicity**: all-or-nothing effect. **Consistency**: a transaction moves the database from one state satisfying all declared constraints to another. **Isolation**: concurrent transactions do not interfere; each behaves as if alone (to a degree set by the isolation level). **Durability**: once committed, effects survive crashes. In PostgreSQL, isolation comes from MVCC, durability from the WAL, and atomicity from both — a transaction's row versions become visible only once its commit is recorded, so an abort or crash leaves nothing behind.

### WAL (Write-Ahead Log)
The append-only log to which a database writes every change *before* applying it to the data pages, with the rule "log reaches durable storage before commit returns." It makes commits durable and crash recovery possible (replay the log), and doubles as the shipping mechanism for replication.

### MVCC (Multi-Version Concurrency Control)
A concurrency mechanism in which writes create new versions of rows rather than overwriting, and each transaction reads the versions visible to its snapshot. Readers never block writers and writers never block readers; the cost is old versions that must be cleaned up (vacuum in PostgreSQL).

### Snapshot
A consistent view of the database as of a moment in time — the set of transaction effects visible to a reader. Under Read Committed, PostgreSQL takes a snapshot per *statement*; under Repeatable Read, one per *transaction*.

### Isolation level
The declared degree to which one transaction's effects are hidden from concurrent ones, standardized as Read Uncommitted, Read Committed, Repeatable Read, and Serializable, each excluding more anomalies at more cost. Definitions are in terms of the anomalies they forbid.

### Read anomalies
**Dirty read**: seeing another transaction's uncommitted data. **Non-repeatable read**: re-reading a row within one transaction and seeing a different committed value. **Phantom read**: re-running a predicate query and seeing new matching rows. **Lost update**: two read-modify-write cycles where the second overwrites the first. **Write skew**: two transactions each read a condition, both act on it, and their combined writes violate it — the anomaly only Serializable prevents.

### Serializability
The isolation guarantee that the outcome of concurrently executing transactions equals *some* serial (one-at-a-time) execution of them. PostgreSQL implements it optimistically (SSI — Serializable Snapshot Isolation), aborting transactions whose dependencies could form a cycle; applications must retry serialization failures (SQLSTATE 40001).

### Index
An auxiliary data structure that maps key values to row locations so queries can find rows without scanning the table. The default structure is the B-tree; every index accelerates some reads and taxes every write, and the optimizer chooses whether using it is cheaper than scanning.

### B-tree
A self-balancing ordered tree with high fan-out (hundreds of keys per node) so its height stays 3–4 levels even for billions of keys, giving O(log n) lookups, range scans in key order, and node sizes matched to disk pages. It is the default index structure of essentially every relational database.

### Query planner / optimizer
The database component that transforms a declarative SQL query into an execution plan (scan/join/sort operators), choosing among alternatives by cost estimates based on table statistics. Bad statistics → bad estimates → bad plans, which is why `EXPLAIN ANALYZE` compares estimated vs actual rows.

### Normalization
The systematic elimination of redundancy from a relational schema so every fact is stored once. 1NF: atomic values. 2NF: no attribute depends on part of a composite key. 3NF: no attribute depends on a non-key attribute. Denormalization is the deliberate, documented reintroduction of redundancy for read performance.

### Foreign key
A constraint declaring that values in one table's column(s) must exist as a key in another table, making referential integrity a database-enforced invariant rather than an application convention.

### Connection pool
A cache of pre-established database connections shared by application threads/requests. Postgres connections are expensive (a process each, with per-connection memory), so pooling (client-side, or a proxy like PgBouncer) is a precondition for scaling the application tier — not an optimization.

### Replication
Maintaining copies of data on multiple nodes. *Synchronous* replication waits for replicas before acknowledging commit (no data loss, higher latency); *asynchronous* replication acknowledges immediately and ships changes after (fast, but a crashed primary can lose recent commits — the replication lag is also why replicas serve stale reads).

### Partitioning and sharding
Splitting one large table/dataset into pieces. Partitioning divides a table within one database (by range, list, or hash) for manageability and pruning; sharding distributes partitions across *machines*, buying write scalability at the price of cross-shard queries, transactions, and rebalancing. The shard key choice determines which queries stay single-shard.

### NoSQL
An umbrella term for non-relational data stores, usefully split by data model: key-value (Redis, DynamoDB), document (MongoDB), wide-column (Cassandra), and graph (Neo4j). They typically trade relational guarantees (joins, cross-entity transactions, schema) for horizontal scalability and model fit to a specific access pattern.

### ORM (Object-Relational Mapper)
A library mapping database rows to program objects and generating SQL from object operations (Django ORM, SQLAlchemy). It removes boilerplate and injection risk at the cost of hiding query costs — the N+1 problem (one query per object in a loop) being the canonical failure.

### Functional dependency
`X → Y`: whenever two rows agree on X they must agree on Y. It states a rule of the domain, not a pattern in today's data, and it is the tool normalization is defined with.

### Grain of a table
What exactly one row represents: one order, one order line, one customer per day. Stating the grain of every input is how you detect a join that will multiply rows before it corrupts a SUM.

### Three-valued logic
SQL's logic of TRUE, FALSE and UNKNOWN. Comparing with NULL gives UNKNOWN, and `WHERE` keeps only TRUE — which explains `IS NULL` and the `NOT IN` trap.

### Database checkpoint
The point at which all pages changed before a certain WAL position have been written to the data files, so crash recovery can start replaying from there. A *commit* makes one transaction durable; a checkpoint limits how much log must be replayed.

### Bloom filter
A compact structure that answers "definitely not present" or "possibly present". False positives happen, false negatives don't. LSM storage engines use it to skip files that can't contain a key.

---

## Distributed systems

### Distributed system
A system whose components run on multiple networked computers that fail independently and communicate by message passing — with no shared memory, no shared clock, and no reliable way to distinguish a slow node from a dead one. Every distinctive difficulty of the field follows from those three absences.

### CAP theorem
In the presence of a network **P**artition, a distributed data system must choose between **C**onsistency (linearizability) and **A**vailability (every request to a non-failed node gets a non-error response). Partitions are not optional — networks fail — so the real content is the C-vs-A choice *during* partitions, refined by PACELC: Else (no partition), the trade-off is Latency vs Consistency.

### Linearizability
The strongest single-object consistency model: every operation appears to take effect atomically at some instant between its start and end, so once any client sees a written value, all later reads see it (the system behaves like one copy). This is CAP's "C" — distinct from ACID's C.

### Eventual consistency
The weak guarantee that, in the absence of further writes, all replicas converge to the same value. It says nothing about *when*, and permits anomalies like reading your own write's absence — the model you accept where staleness is tolerable (feeds, caches, DNS).

### Read-your-own-writes consistency
A session guarantee that a client always sees the effects of its own completed writes, typically implemented by routing that client's reads to the primary (or a sufficiently caught-up replica) for a period after a write.

### Quorum
The rule that with N replicas, writes acknowledged by W nodes and reads consulting R nodes overlap (see each other) whenever W + R > N. Quorums let a system tolerate node failures while preventing split-brain decisions.

### Consensus
The problem of getting a set of failure-prone nodes to agree on a single value/order — the foundation under leader election, distributed locks, and replicated state machines. Practical algorithms (Paxos, Raft) guarantee safety always and liveness when a majority can communicate; ZooKeeper/etcd package consensus as a service.

### Logical clocks
Orderings that replace unusable wall clocks in distributed systems: a Lamport clock is a counter incremented per event and merged on message receipt (giving a total order consistent with causality); vector clocks track a counter per node and can detect *concurrency* (neither event happened-before the other). Physical clocks drift and jump; "happened-before" is the honest primitive.

### Idempotency key
A unique identifier attached to a request so the receiver can detect and suppress duplicate executions of the same logical operation — the standard mechanism (stored under a uniqueness constraint, in the same transaction as the side effect) that converts at-least-once delivery into exactly-once *effect*.

### Two-phase commit
The classic protocol for atomic commit across multiple resources: a coordinator asks all participants to *prepare* (vote), then broadcasts commit or abort. It is blocking — a crashed coordinator can leave participants holding locks in doubt — which is why modern designs prefer sagas and idempotent, eventually-consistent steps.

### Saga
A sequence of local transactions, each with a compensating action, used to achieve a business-level outcome across services without distributed transactions: if step k fails, compensations for steps k−1…1 run. Trades atomicity for availability; requires designing every step to be compensatable.

### Outbox pattern
Writing the state change and the event-to-publish in the *same local database transaction* (the event goes into an "outbox" table), with a relay process publishing outbox rows to the broker afterwards. It closes the dual-write problem — the crash window between committing state and publishing the event.

### Dead-letter queue (DLQ)
A queue to which messaging systems move messages that have failed processing a configured number of times, isolating "poison pills" so they cannot block the main flow while preserving them for diagnosis and controlled replay (redrive).

### Backpressure
The propagation of "slow down" from an overloaded consumer back to producers — via bounded queues, blocking writes, or explicit windowing (TCP's receive window is backpressure). Systems without backpressure fail by unbounded queue growth and memory exhaustion.

### Circuit breaker
A resilience pattern that stops calling a failing dependency after an error threshold (open state), fails fast for a cooldown, then probes with limited traffic (half-open) before resuming. It prevents a slow dependency from consuming all callers' threads and gives the dependency room to recover.

### Partial failure
Some components fail while others keep working — the defining difficulty of distributed systems. The caller often can't tell whether the remote side failed, is slow, or finished and lost its reply.

### FLP impossibility
In a fully asynchronous system, no deterministic consensus protocol can guarantee that it terminates if even one process may crash (Fischer, Lynch, Paterson). Real protocols stay safe always and make progress when the network behaves.

### PACELC
CAP extended to normal operation: if there is a **P**artition, choose **A**vailability or **C**onsistency; **E**lse choose **L**atency or **C**onsistency. The second half is the trade-off you pay on every request.

### Replication lag
How far a replica is behind the primary, in time, bytes or log position. It is why a read from a replica may miss a write that was just acknowledged.

### Split-brain
Two nodes both believing they are the leader and both accepting writes for the same data. Majority elections keep two leaders from being elected in the same term; *fencing* stops the old one from acting.

### Distributed lease
Ownership granted for a limited time and renewed by heartbeat, so a crashed holder frees it automatically. A paused holder can still wake up after expiry and act, which is why it needs a fencing token.

### Fencing token
A number that increases with every ownership grant and is checked **by the protected resource**, which rejects any request carrying a lower token than it has already seen. It stops a stale lease holder from writing.

### CRDT (conflict-free replicated data type)
A data type whose merge operation makes concurrently modified replicas converge to the same value without coordination: grow-only counters, observed-remove sets, collaborative text.

### Causal consistency
Operations related by cause and effect are seen in that order everywhere — a reply never appears before the message it answers. Concurrent operations may be seen in different orders.

### Anti-entropy
Background comparison and repair of replicas, often using Merkle trees to find the differing ranges cheaply. *Read repair* does the same opportunistically when a read finds replicas that disagree.

### Monotonic clock
A clock that only moves forward, for measuring elapsed time (`time.monotonic()`). Use it for timeouts and durations; a wall clock (`time.time()`) can jump when it is corrected.

### Deadline propagation
Passing the time left for the whole operation to each downstream call, instead of giving every hop its own timeout. Work stops when the original caller has given up.

---

## Python language and runtime

### CPython
The reference implementation of Python: a bytecode interpreter written in C. Source is tokenized, parsed to an AST, compiled to bytecode (`.pyc`), and executed by the evaluation loop; "Python behavior" questions are usually CPython-implementation questions.

### Bytecode
The instruction set of Python's virtual machine — a compact, portable intermediate form (LOAD_FAST, BINARY_OP, …) produced by compilation and executed by the interpreter loop. `dis.dis()` shows it; reasoning at bytecode level answers questions like why `x += 1` is not atomic.

### GIL (Global Interpreter Lock)
CPython's mutex ensuring only one thread executes Python bytecode at a time, existing to make reference-counting memory management safe and single-threaded execution fast. Released during blocking I/O and by C extensions, so threads help I/O-bound work; CPU parallelism needs processes — a constraint being lifted by the free-threaded build (PEP 703; supported in 3.14).

### Reference counting
CPython's primary memory management: every object carries a count of references to it and is freed the instant the count reaches zero. Deterministic and prompt, but unable to free *reference cycles* — hence the supplementary generational cycle collector, which only tracks container objects (the only ones that can form cycles).

### Namespace and scope (LEGB)
A namespace is a mapping from names to objects; scope is the region of code where a name binding is visible. Name resolution searches Local → Enclosing (closures) → Global (module) → Built-in, at *compile-time-determined* scopes — assignment anywhere in a function makes a name local to it (the cause of UnboundLocalError).

### First-class functions and closures
Functions are objects: assignable, passable, returnable. A closure is a function that captures variables from its enclosing scope — capturing the *variable*, not its value at definition time (the late-binding behavior behind the `[lambda: i for i in range(3)]` trap).

### Decorator
Syntactic sugar: `@d` above a function definition rebinds the name to `d(function)`. Decorators wrap behavior around callables (retry, caching, auth); `functools.wraps` copies identity metadata to the wrapper so introspection, docs, and pickling keep working.

### Descriptor
An object whose class defines `__get__`/`__set__`/`__delete__`, hooked into attribute access on classes. Data descriptors (with `__set__`) take precedence over instance dictionaries; functions are non-data descriptors — which is exactly how methods, `@property`, `classmethod`, and `staticmethod` work.

### MRO (Method Resolution Order)
The linearization of a class and its ancestors that Python searches for attributes, computed by the C3 algorithm (children before parents, left-to-right base order preserved, each class appearing once). `super()` means "the next class in the *instance's* MRO", not "my parent" — the fact that makes cooperative multiple inheritance coherent.

### Duck typing and protocols
Python's structural style: an object's suitability is determined by the methods it actually has, not its declared type ("if it quacks…"). `typing.Protocol` (PEP 544) formalizes this for static checkers — conformance by shape, no inheritance required — while ABCs provide the nominal alternative with explicit registration and shared implementation.

### Iterator protocol and generators
An *iterable* returns an iterator from `__iter__`; an *iterator* additionally implements `__next__`, raising StopIteration when exhausted. A generator function (`yield`) builds an iterator whose stack frame is suspended and resumed between values — lazy sequences with O(1) memory, and the substrate on which coroutines were originally built.

### Context manager
An object implementing `__enter__`/`__exit__`, used with `with` to guarantee cleanup on any exit path (exception included). Returning true from `__exit__` suppresses the exception; `contextlib.contextmanager` builds one from a generator with the `try/finally` around its `yield`.

### asyncio and the event loop
Cooperative single-threaded concurrency: coroutines (`async def`) suspend at `await` points, and the event loop interleaves thousands of them while I/O completes in the background (via OS readiness APIs like epoll). One blocking call anywhere freezes *every* coroutine on that loop — the cardinal sin; CPU work belongs in a process pool, blocking libraries in a thread pool.

### `__slots__`
A class declaration replacing the per-instance `__dict__` with fixed storage for the named attributes, cutting per-instance memory substantially and preventing accidental attribute creation. Defeated if any ancestor lacks slots.

### Dataclass
A decorator generating boilerplate (`__init__`, `__eq__`, `__repr__`, ordering, hashing) from class-level type annotations. `frozen=True` yields immutable, hashable instances (value objects); `slots=True` adds the memory optimization; validation at runtime is *not* included — that's pydantic's job at trust boundaries.

### Code object
The immutable, compiled form of a block of Python: bytecode, constants and names. A *function object* wraps one together with its globals, defaults and closure; a *frame* is one execution of it.

### Free-threaded Python
A CPython build without the Global Interpreter Lock, so threads can run Python code in parallel. Experimental in 3.13, officially supported since 3.14, and not the default build.

---

## Concurrency (general)

### Race condition
A bug in which the outcome depends on the relative timing of concurrent operations — canonically, two unsynchronized read-modify-write cycles losing one update. The fix is making the composite operation atomic: a lock, an atomic instruction, or pushing the operation into a single serializing authority (the database, one thread).

### Mutual exclusion (lock/mutex)
A primitive guaranteeing at most one thread executes a protected critical section at a time. Correctness requires *every* access path to acquire the lock; performance requires holding it briefly — coarse locks serialize, fine-grained locks risk deadlock.

### Deadlock
A cycle of threads (or transactions) each holding a resource the next needs, so none can proceed. The four necessary conditions are mutual exclusion, hold-and-wait, no preemption, and circular wait; the standard prevention is a global lock-acquisition order, and databases resolve it by detecting the cycle and killing one victim.

### Atomicity (operation)
The property of an operation appearing indivisible to all observers — it either has fully happened or not at all, with no visible intermediate state. Provided at different levels by CPU instructions, locks, and transactions.

### Thread pool / process pool
A fixed set of pre-created workers consuming tasks from a queue, amortizing creation cost and bounding concurrency. In Python: `ThreadPoolExecutor` for blocking I/O (GIL released), `ProcessPoolExecutor` for CPU work (separate interpreters, arguments pickled across).

---

## Software design and architecture

### Coupling and cohesion
Coupling is the degree to which modules depend on each other's internals; cohesion is the degree to which a module's contents belong together (change for the same reason). The universal design objective — low coupling, high cohesion — underlies SOLID, bounded contexts, and microservice boundaries alike.

### Encapsulation and information hiding
Restricting access to a module's internal state and representation so it can change without breaking clients — the module exposes a contract (interface) and hides the mechanism. Invariant enforcement requires it: state that anyone can mutate is state no one can guarantee.

### SOLID
Five object-oriented design principles. **S**ingle Responsibility: a module answers to one actor. **O**pen/Closed: extend behavior by adding code, not editing working code. **L**iskov Substitution: subtypes must honor the base type's behavioral contract. **I**nterface Segregation: many client-specific interfaces over one fat one. **D**ependency Inversion: high-level policy depends on abstractions it owns; details implement them.

### Design pattern
A named, reusable solution-shape for a recurring design problem in a context (GoF catalog: creational/structural/behavioral). Patterns are vocabulary more than code; in Python several dissolve into language features (Strategy → functions, Singleton → modules, Iterator → the protocol).

### Dependency injection
Supplying a component's dependencies from outside (constructor arguments) rather than having it construct them, making dependencies explicit, swappable, and testable. The mechanical enabler of Dependency Inversion and hexagonal ports.

### Domain-Driven Design (DDD)
An approach placing a model of the business domain — expressed in code and in a *ubiquitous language* shared with domain experts — at the center of the system. Strategic DDD partitions the domain (bounded contexts, context mapping, core/supporting/generic subdomains); tactical DDD gives model building blocks (entities, value objects, aggregates, domain events, repositories).

### Bounded context
The boundary — linguistic, model, team, and often deployment — within which a domain model is consistent and every term has exactly one meaning. Different contexts may model "the same" real-world concept differently; integration between contexts is explicit (translation, events), which is what makes it the natural service boundary.

### Ubiquitous language
The shared, rigorous vocabulary of a bounded context, used identically by domain experts and in the code (class, method, event names). Divergence between how the business speaks and how the code speaks is treated as a modeling bug.

### Entity and value object
An entity has an identity that persists through attribute changes (Payment #123); equality is by identifier. A value object *is* its attributes (Money(10, "USD")); equality is by value, it has no lifecycle, and it should be immutable — a mutable shared value corrupts every holder.

### Aggregate
A cluster of entities and value objects treated as one consistency unit, with a single *root* entity as the only entry point enforcing the cluster's invariants. External references go to the root's ID only, and one transaction modifies at most one aggregate; cross-aggregate consistency is eventual, via domain events.

### Domain event
An immutable record that something business-meaningful happened ("PaymentCaptured"), named in past tense, recorded by the aggregate and published *after* the transaction commits. Distinct from an *integration event*, the stable, versioned contract exposed to other contexts.

### Repository
A tactical DDD abstraction giving the domain collection-like access to aggregates ("get by ID, add, save") while hiding storage; in hexagonal terms it is a driven port whose adapter wraps the ORM or database client.

### Hexagonal architecture (Ports and Adapters)
An architecture in which the application core defines *ports* (interfaces, in its own language) for everything it needs or offers, and infrastructure provides *adapters* implementing them (HTTP controller, Postgres repository). Dependencies point inward only; the core is testable with no I/O, and technologies are swappable at the edges. Clean and Onion architecture are the same dependency rule drawn differently.

### Anticorruption layer (ACL)
A translation boundary that converts an external system's model into your context's model so foreign concepts and quirks never leak inward. The test for a leak: external vocabulary (vendor field names, `if vendor == X`) appearing in domain code.

### Anemic domain model
The anti-pattern of entities as data bags (getters/setters) with all behavior in external service classes — procedural code in object clothing. Its cost: invariants cannot be enforced where the data lives; the tell: services full of get-mutate-save sequences.

### Event-driven architecture
A style in which components communicate by publishing and reacting to events through a broker rather than calling each other, gaining space/time/synchronization decoupling at the cost of eventual consistency, delivery-semantics engineering, and harder end-to-end reasoning.

### Microservices and the modular monolith
Microservices: independently deployable services aligned to bounded contexts, bought with the distributed-systems tax (network failure modes, operational overhead, data consistency). Modular monolith: one deployable with enforced internal module boundaries — the default until team scale or independent-scaling pressure forces the split, and the practice ground for finding correct boundaries first.

### Conway's Law
"Organizations design systems that mirror their communication structures." Its architectural consequence: service boundaries that fight team boundaries lose; the *inverse Conway maneuver* is restructuring teams to induce the architecture you want.

### ADR (Architecture Decision Record)
A short immutable document capturing one architectural decision: context (the constraints then in force), the decision, and its consequences (including accepted costs). Superseded rather than edited, the log preserves *why* the system is shaped as it is.

### Technical debt
Design or implementation shortcuts whose cost compounds over time as friction on every future change. Fowler's quadrant classifies it by deliberate/inadvertent and prudent/reckless; managing it is a portfolio exercise — pay down what sits on the roadmap's critical path, and price it for product in velocity and incident terms.

### Fitness function
An automated, continuously executed test of an *architectural* property (dependency direction, latency budget, dependency freshness) — architecture's unit tests. The premise: documented-but-unenforced architecture decays, because every deadline rewards small violations.

---

## Algorithms and data structures

### Big-O notation
The standard asymptotic upper bound on how an algorithm's resource use grows with input size n, ignoring constants and lower-order terms: O(g(n)) means the cost is eventually bounded above by c·g(n). Companion notions: Ω (lower bound), Θ (tight bound); *amortized* analysis averages occasional expensive operations over the sequence that makes them rare.

### Array (dynamic array / list)
A contiguous block of elements addressable by index in O(1). Python's `list` is a dynamic array of object references with geometric over-allocation — append amortized O(1), insert/delete at the front O(n), slicing O(k) with a copy.

### Hash table
A structure mapping keys to values by hashing the key to a bucket index: average O(1) insert/lookup/delete, degraded by collisions. Requirements: keys hashable and equal keys hashing equal. Python's `dict` (open addressing, insertion-ordered since 3.7) and `set` are hash tables — the single most useful structure in interviews.

### Linked list
Nodes each holding a value and a reference to the next (and optionally previous) node: O(1) insertion/removal *given the node*, O(n) access by position, no cache locality. Interview value: pointer manipulation (reversal, cycle detection, merging) — and the honest note that Python code rarely hand-rolls one.

### Stack and queue
Abstract data types defined by discipline: stack is LIFO (push/pop the same end — function calls, undo, matching); queue is FIFO (enqueue one end, dequeue the other — BFS frontiers, buffering). Python: `list` as stack; `collections.deque` for queues (O(1) both ends; `list.pop(0)` is O(n)).

### Heap (priority queue)
A complete binary tree satisfying the heap property (each parent ≤ its children, for a min-heap), stored in an array: O(1) peek-min, O(log n) push/pop, O(n) build (heapify). The structure behind "top K," schedulers, K-way merge, and Dijkstra; Python's `heapq` is a min-heap on a list.

### Binary search tree (BST)
A binary tree with the ordering invariant left-subtree < node < right-subtree *recursively*, giving O(height) search/insert/delete and sorted in-order traversal. Balanced variants (AVL, red-black) guarantee height O(log n); an unbalanced BST degenerates to a linked list — the reason the invariant alone is not enough.

### Graph
A set of vertices and edges (directed or undirected, optionally weighted) — the model for any pairwise relationship: dependencies, networks, states-and-moves. Standard representation is the adjacency list (dict of neighbor lists, O(V+E) space); many problems present as grids or implicit state spaces that must be *recognized* as graphs.

### BFS and DFS
The two fundamental graph traversals. Breadth-first search explores in distance order using a queue — it finds shortest paths in unweighted graphs and processes level by level. Depth-first search follows one path fully using a stack/recursion — it answers reachability, finds components, detects cycles, and underlies topological sort and backtracking. Both are O(V+E) with a visited set (marked at enqueue time for BFS).

### Topological sort
An ordering of a directed acyclic graph's vertices such that every edge points forward. Kahn's algorithm repeatedly removes zero-in-degree vertices; if the order comes up short, the remainder contains a cycle — making topological sort simultaneously the scheduler and the cycle detector for dependency systems.

### Dijkstra's algorithm
The shortest-path algorithm for non-negative edge weights: greedily settle the nearest unsettled vertex using a min-heap of tentative distances, O((V+E) log V). Non-negativity is what makes the greedy claim ("first settlement is final") true; negative edges require Bellman-Ford.

### Dynamic programming (DP)
Solving a problem by combining solutions to overlapping subproblems, computing each subproblem once (memoization top-down, or tabulation bottom-up). The discipline: define the state precisely, write the transition, set base cases, choose the order, locate the answer; complexity = number of states × work per transition.

### Greedy algorithm
Building a solution by repeatedly taking the locally best choice, never revising. Correct only when the problem has the greedy-choice property (provable by an exchange argument — e.g., interval scheduling by earliest end time); when choices interact, DP is required. The interview skill is the justification, not the code.

### Backtracking
Exhaustive search over a decision tree with undo: choose, recurse, un-choose, pruning branches that cannot lead to solutions. Generates permutations/combinations/subsets and solves constraint problems; output size (2ⁿ, n!) is itself the complexity lower bound.

### Two pointers and sliding window
Array/string techniques maintaining index invariants to replace nested loops: converging pointers on sorted data discard one element per step (pair-sum); a sliding window keeps the largest valid segment ending at the right pointer, both pointers only advancing. Both are O(n) by the "each element enters and leaves once" amortization argument.

### Binary search
Halving a sorted search space by comparing against the middle element: O(log n). The robust template maintains a half-open invariant ([lo, hi): left of lo rejected, hi onward accepted); *binary search on the answer* applies the same halving to any monotonic predicate ("minimum capacity such that…").

### Amortized analysis
Charging the cost of rare expensive operations across the many cheap operations that made them possible, yielding a truthful per-operation average — the argument behind dynamic-array append O(1), hash-table resizing, and monotonic-stack O(n).

---

## Security and cryptography

### CIA triad
The three classical security objectives: **Confidentiality** (information disclosed only to the authorized), **Integrity** (information not modified undetected), **Availability** (systems usable when needed). Every control serves at least one; every attack violates at least one.

### Authentication and authorization
Authentication (authn) establishes *who you are* (credentials, tokens, certificates); authorization (authz) decides *what you may do* (roles, policies, ownership). HTTP encodes the difference as 401 (authn failed) vs 403 (authz denied).

### Threat model and trust boundary
A threat model states what you protect, from whom, and which attacks are in scope. A trust boundary is any point where data or control crosses from less-trusted to more-trusted context (user input, webhook payloads, queue messages); validation belongs *at* the boundary, because everything inside assumes it happened.

### Least privilege
Granting every principal (user, service, process) exactly the permissions its function requires and no more, so a compromise's blast radius is the principal's narrow grant, not the system. The organizing principle of IAM, database users, container capabilities, and CI tokens.

### Defense in depth
Layering independent controls so a single failure doesn't produce a breach (parameterized queries *and* least-privilege DB user *and* input validation). Its premise is that any one control will eventually fail.

### Injection
The vulnerability class where untrusted data crosses a trust boundary and is interpreted as code: SQL injection (string-built queries), command injection (`shell=True`), template injection, deserialization attacks (pickle). The general cure is keeping data and code channels separate — parameterization rather than escaping.

### XSS (Cross-Site Scripting)
Execution of attacker-controlled script in a victim's browser in your page's context (stored, reflected, or DOM-based), exploiting the user's trust in the site. Defenses: context-aware output encoding (autoescaping), Content-Security-Policy, HttpOnly cookies.

### CSRF (Cross-Site Request Forgery)
Tricking a victim's browser into sending a state-changing request to a site where the victim is logged in, riding the automatically attached cookie — exploiting the site's trust in the browser. Defenses: same-site cookies, anti-CSRF tokens, no state changes on GET; header-token APIs are largely immune because nothing attaches automatically.

### SSRF (Server-Side Request Forgery)
Inducing a server to make requests to attacker-chosen destinations — classically the cloud metadata endpoint (169.254.169.254) to steal instance credentials — via user-supplied URLs (webhooks, fetchers). Defenses: destination allowlists, resolve-then-validate IP filtering, egress controls, IMDSv2.

### Password hashing
Storing passwords only as outputs of a deliberately slow, salted hash (argon2id, bcrypt, scrypt) so database theft doesn't yield credentials. Salt (per-user randomness) defeats precomputed tables; the tunable work factor keeps brute force expensive as hardware improves; a pepper (server-side secret outside the DB) makes a DB dump alone insufficient.

### Symmetric vs asymmetric encryption
Symmetric: one shared key encrypts and decrypts (AES-GCM — fast, used for bulk data; GCM adds integrity, making it authenticated encryption/AEAD). Asymmetric: a public/private key pair — public encrypts or verifies, private decrypts or signs (RSA, elliptic curves) — solving key distribution and enabling signatures; too slow for bulk, hence hybrid schemes like TLS.

### Digital signature and HMAC
Both prove integrity and authenticity of a message. A signature uses a private key (anyone with the public key verifies — non-repudiation); an HMAC uses a shared secret (either holder can produce it — webhook signing). Verification must use constant-time comparison to avoid timing side channels.

### JWT (JSON Web Token)
A self-contained signed token — base64url-encoded header and claims plus a signature — verifiable by anyone holding the key, enabling stateless authentication across services. Claims are *encoded, not encrypted*; correctness demands validating algorithm, expiry, issuer, and audience, and revocation requires an auxiliary mechanism (short lifetimes + revocable refresh tokens).

### OAuth 2.0 and OpenID Connect
OAuth 2.0: a framework for *delegated authorization* — a user grants an application scoped access to their resources at a provider without sharing credentials, via the authorization-code flow (with PKCE binding the code to its requester). OIDC: the authentication layer on top, adding a signed identity token — "Sign in with X."

### RBAC / ABAC
Authorization models: Role-Based Access Control maps users→roles→permissions (auditable, coarse); Attribute-Based Access Control evaluates policies over attributes of user, resource, and context (fine-grained, harder to audit); relationship-based (ReBAC) derives permissions from graphs like document sharing.

### Secrets management
The lifecycle discipline for credentials: never in source control, provisioned at runtime from a dedicated store (Vault, AWS Secrets Manager) under IAM control, rotated automatically, and access-audited. The strategic direction is eliminating long-lived secrets entirely in favor of short-lived identity-bound credentials (roles, OIDC federation).

---

## Web, APIs, and messaging

### REST
An architectural style for HTTP APIs: resources identified by URLs, manipulated through uniform methods with representation transfer, stateless requests, and status codes as outcomes. In practice "RESTful" means resource-oriented design with correct method/status semantics, versioned contracts, and pagination/filtering conventions.

### Webhook
An HTTP callback: a provider POSTs event notifications to a URL you register — push instead of poll. Consumer obligations: verify the signature (HMAC, constant-time), respond fast (do the work asynchronously), and be idempotent, because providers retry and duplicates are guaranteed.

### Message queue vs event log
A queue (SQS, RabbitMQ) delivers each message to one consumer and forgets it — work distribution. A log (Kafka, Kinesis) is an ordered, durable, replayable record that many consumer groups read at their own offsets — event backbone. Delivery semantics (at-most/at-least/exactly-once effect) and per-key ordering are the design axes.

### Rate limiting
Bounding request rates per principal to protect capacity and price abuse: token bucket (steady rate + bounded burst), fixed/sliding windows, sliding-window counters. Distributed enforcement centralizes counters (Redis, atomic via Lua); the Redis-down policy (fail open vs closed) is a business decision.

### Cache
Storage of derived or remote data closer or faster for reuse, governed by hit rate and an invalidation policy (TTL, event purge, versioned keys). The classic pathologies: stampede (hot key expires under load → single-flight/stale-while-revalidate), penetration (nonexistent keys → negative caching), avalanche (mass simultaneous expiry → jitter).

### CDN (Content Delivery Network)
A geographically distributed cache serving content from locations near users, cutting latency and origin load. Correctness hinges on cache-key discipline (`Vary`, `private`, `no-store`), or one user's authorized response leaks to another.

### Load balancer
The traffic distributor in front of replicated servers: L4 (connection-level) or L7 (request-level, can route by path/header), health-checking members and evicting failures. It is what makes a stateless application tier horizontally scalable — and statelessness is what makes it safe.

---

## Infrastructure and operations

### Container
An OS-level virtualization unit: processes isolated by kernel namespaces (what they can see) and cgroups (what they can use), sharing the host kernel. Contrast with a virtual machine, which virtualizes hardware and runs its own kernel — containers start faster and pack denser; VMs isolate harder.

### Image (container image)
An immutable, layered filesystem plus metadata from which containers are instantiated; layers are content-addressed and shared, and each Dockerfile instruction creates one — the reason instruction order determines cache efficiency and why secrets must never enter any layer.

### Infrastructure as Code (IaC)
Managing infrastructure through declarative, version-controlled definitions applied by a tool (Terraform, CloudFormation) that reconciles desired against actual state. Its pillars: reproducibility, reviewability (infra changes as PRs), drift detection, and disaster recovery as `apply`.

### Terraform state
Terraform's mapping from configuration names to real resource identifiers — the memory that lets it plan diffs and destroy what it owns. It must be remote (shared truth), locked (concurrent applies corrupt), and encrypted (it contains secrets in plaintext).

### CI/CD
Continuous Integration: every merge builds and tests automatically. Continuous Delivery: every green build is deployable; release is a human decision. Continuous Deployment: release is automatic. The pipeline holds production credentials, making it itself a production security surface.

### Deployment strategies
Blue/green: two full environments, instant switch and rollback, double cost. Canary: a traffic fraction on the new version, ramped under metrics. Feature flags: deploy dark, release per cohort. Rolling: replace instances gradually — all require backward compatibility between adjacent versions, delivered by expand-and-contract schema/API migration.

### Kubernetes
The dominant container orchestrator: you declare desired state (deployments, replica counts, services) and controllers reconcile reality toward it — scheduling, self-healing, service discovery, autoscaling. Conceptually: a distributed systems control loop over a fleet of machines.

### IAM (Identity and Access Management)
The cloud's permission system: identities (users, roles), JSON policies (effect/action/resource/condition), and evaluation rules (explicit deny > allow > default deny). The modern rule: humans authenticate through SSO, workloads assume *roles* granting short-lived credentials, and nobody holds long-lived keys.

---

## Testing, delivery, and quality

### Test pyramid
The strategy of many fast unit tests (one behavior, no I/O), fewer integration tests (real collaborators at seams), and few end-to-end tests (whole system, slow, flaky). Inverting it produces suites that are slow, non-localizing, and distrusted.

### Test double
A stand-in for a real collaborator in tests: *stub* (canned answers), *mock* (asserts on interactions), *fake* (working lightweight implementation, e.g., in-memory repository), *spy* (records calls). The craft is doubling at process boundaries while testing real logic — over-mocking couples tests to implementation.

### Code coverage
The fraction of code executed by tests (line, or the stricter branch coverage). A diagnostic for what's untested, not a quality score: coverage without assertions proves only that code ran (Goodhart's law applies to coverage targets); mutation testing — do seeded bugs fail the suite? — is the honest measure.

### Contract test
A test verifying that a service honors the expectations its consumers publish (and that consumers' assumptions match the provider), run in each side's own CI. It catches cross-service breakage without standing up both systems — the scalable alternative to integration-testing every pair.

### Property-based testing
Testing universally quantified properties ("for all valid inputs, decode(encode(x)) == x") against generated inputs, with automatic shrinking of failures to minimal cases (Hypothesis). It finds the edge cases example-based tests never enumerate.

---

## Observability and reliability

### Observability
The ability to determine a system's internal state from its external outputs — in practice, telemetry rich enough (structured logs, metrics, traces with correlated context) to answer questions you did not anticipate when instrumenting. Distinct from monitoring, which watches for *known* failure modes.

### Metrics, logs, traces
The three telemetry signals. Metrics: cheap numeric time series, aggregated, low-cardinality labels only. Logs: discrete structured events with full context. Traces: the tree of timed spans one request produces across services — where cross-service latency lives. High-cardinality questions belong in traces/logs, never metric labels.

### Percentiles (p50/p99)
Latency described by distribution position: p99 = the value 99% of requests beat. Averages hide tails; percentiles from different instances cannot be averaged — merge histograms instead. SLOs bind on percentiles because the tail is what users feel.

### SLI, SLO, SLA and error budget
SLI: the measured service-level indicator (fraction of good events). SLO: the internal target for it (99.9%/30 days). SLA: the external contract with penalties, looser than the SLO. Error budget: 1 − SLO — the failure allowance whose burn rate arbitrates ship-vs-stabilize as arithmetic instead of argument (99.9%/30d ≈ 43 minutes).

### Incident, postmortem
An incident is an unplanned degradation requiring intervention; severity encodes user impact. A (blameless) postmortem reconstructs the timeline and contributing causes and commits to systemic fixes — its premise: human error is a symptom of a system that allowed it.

### Chaos engineering
Deliberately injecting failures (killed instances, latency, partitions) in controlled experiments to verify the system's resilience assumptions before reality tests them — turning "we think failover works" into evidence.

---

## AI in backend systems

### Large language model (LLM)
A neural network trained on large amounts of text to predict the next token; served behind an API, it turns a prompt into generated text or structured output. For a backend it behaves like a slow, rate-limited, per-token-billed external dependency whose output is untrusted input — timeouts, retries with backoff, schema validation and cost budgets apply.

### LLM token
The unit an LLM reads and writes — a word piece of a few characters (roughly four characters of English text on average). Prices, context-window sizes, rate limits and latency are all counted in tokens: input tokens (the prompt) and output tokens (the answer) are usually priced differently.

### Vector embedding
A fixed-length vector of numbers that represents the meaning of a text (or image); texts with similar meaning get nearby vectors, measured by cosine or Euclidean distance. The basis of semantic search and RAG; stored in Postgres with pgvector and searched with an approximate nearest-neighbour index.

### RAG (retrieval-augmented generation)
Answering with an LLM from your own data: retrieve the most relevant chunks (vector and/or keyword search, filtered by what the user may see), put them into the prompt, and ask for an answer with citations. Gives the model fresh and private knowledge without training it; reduces but doesn't eliminate invented answers.

### HNSW (Hierarchical Navigable Small World)
A graph-based approximate nearest-neighbour index (used by pgvector, among others): layers of proximity graphs searched from coarse to fine. Fast, with high but not perfect recall; `ef_search` trades recall for latency. Filters applied after the index scan can return fewer rows than requested.

### Prompt injection
An attack where text the model reads — typed by a user (direct) or hidden in a document, email, web page or tool result (indirect) — contains instructions the model follows instead of the developer's. OWASP LLM01. Not reliably preventable at the model; contained by least-privilege tools, authorization outside the model, output validation and human approval for consequential actions.

### Excessive agency
Giving an LLM-driven application more functionality, permissions or autonomy than its task needs — e.g. a support assistant with an unrestricted refund tool. OWASP LLM03 in the 2026 list; it bounds how much damage a successful prompt injection can do.

### Model Context Protocol (MCP)
An open protocol, introduced by Anthropic in 2024 and now governed under the Linux Foundation's Agentic AI Foundation, that standardises how AI applications connect to tools and data: an MCP server exposes tools, resources and prompts over JSON-RPC (stdio or HTTP). Each server is a dependency to vet and an API to secure.

### Evals (LLM)
A repeatable measurement of an LLM feature against a labelled golden set — accuracy, schema-valid rate, fallback rate, latency, cost — run in CI whenever the prompt or model version changes, so a regression fails the build instead of reaching users.
