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

### Amdahl's law
The gain from speeding up one part is limited by the share of the total time that part uses. If a part takes 5 % of a request, making it 100 times faster makes the request only about 5 % faster. It is the reason to measure before optimising.

### Cache line
The block of memory, 64 or 128 bytes, that a CPU loads into its cache at once. Data that lies side by side comes in the same line, so walking through an array in order is much faster than jumping around in memory.

### Load average
On Linux, the average number of processes that are running, waiting for a CPU core, or in uninterruptible sleep (usually disk), over 1, 5 and 15 minutes. It is only meaningful relative to the number of cores.

### OOM killer
The part of the Linux kernel that kills a process with SIGKILL when a machine or a container's cgroup runs out of memory. The process leaves no traceback; the exit code is 137.

### Page cache
Memory in which the operating system keeps file contents. A `write` normally ends there: the data survives the death of the process, but not a power loss, until `fsync` has returned.

### systemd
The service manager and first process (PID 1) of most Linux distributions. A unit file describes how to start, restart, limit and stop a service; `journalctl` shows its logs.

### Working set
The memory pages (or database pages) a program needs in the near future. If the working set fits in RAM, most accesses are fast; if it does not, the machine reads the same pages from disk again and again (thrashing). It is the number to compare with RAM when you size a server, not the total data size.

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

### Content addressing
Storing data under a name that is calculated from the data itself, usually a hash. The same content is stored once, and content can't change without getting another name. Git objects and container image layers work this way.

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

### CLOSE_WAIT
The TCP state of a socket whose peer has closed while the local program has not called `close()`. No timer removes it, so a growing number means a file-descriptor leak in the program.

### Congestion window (cwnd)
The sender's own limit on unacknowledged bytes in flight, adjusted from signs of congestion such as loss or delay. It starts at about 10 segments (14 kB) and doubles each round trip during slow start, so short transfers are limited by round trips and not by bandwidth. The sender uses the smaller of this window and the receive window.

### Delayed ACK
A receiver's TCP waits a short time (about 40 ms on Linux) before it acknowledges data, hoping to send the acknowledgement together with an answer. Combined with Nagle's algorithm in the sender it causes a stall of about 40 ms when a message is written in two small pieces. `TCP_NODELAY` or a single write removes it.

### Hop-by-hop header
An HTTP header that is valid only for one connection, such as `Connection` or `Transfer-Encoding`. A proxy must remove it and not forward it.

### Nagle's algorithm
A TCP rule that holds back a small write while earlier data is unacknowledged. Together with delayed ACKs on the other side it can stall a request sent in two small writes for about 40 ms. Send the message in one write or set `TCP_NODELAY`.

### Receive window (rwnd)
The free buffer space that a TCP receiver announces in every ACK. When the application does not read, the window falls to zero and the sender's `sendall()` blocks: backpressure without data loss.

### Reverse proxy
A server that receives requests on behalf of the applications behind it. It can end TLS, cache, limit rates and balance load. A forward proxy is the opposite: it sends requests out on behalf of clients.

### Slowloris
An attack, or an accident, in which a client opens a connection and sends its request extremely slowly. A server that waits without a read timeout loses a worker for each such client. Header timeouts and event-loop servers limit the damage.

### TIME_WAIT
The TCP state in which the side that closed first keeps a finished connection (60 seconds on Linux), so that late packets are not taken for a new connection. Many short outgoing connections can use up the ephemeral ports this way; reuse connections instead.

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

### Access pattern
One precise question an application asks its database, with its input and its order, such as "the 20 newest payments of a merchant". In DynamoDB or Cassandra you list the access patterns first and derive the keys from them.

### Advisory lock
A PostgreSQL lock on a number chosen by the application instead of on a row. The database only guarantees that one session holds it; its meaning is a convention in your code. Used for "only one instance of this job may run".

### Bitmap scan
A scan that first collects matching row addresses from one or more indexes and then reads each table page once, in physical order. It is the middle ground between an index scan and a sequential scan, and it loses the index order.

### Buffer pool
The database's own cache of table and index pages in memory (`shared_buffers` in PostgreSQL). Queries read and change pages there; changed ("dirty") pages are written to the data files later, because the write-ahead log already makes the change durable.

### Change data capture (CDC)
Reading committed changes from a database's own log (in PostgreSQL, the WAL) and publishing them as events, for example with Debezium. An alternative to polling an outbox table.

### Common table expression (CTE)
A named intermediate result written with `WITH name AS (…)`. It makes a query readable step by step, and with `RECURSIVE` it can follow chains and trees of unknown depth.

### Compaction
Copying only the live records of old segments into a new file and removing the old files. It frees the space of overwritten and deleted records and costs extra writes (write amplification).

### Composite index
An index over several columns, sorted by the first, then the second, and so on. It can seek only on a left prefix of its columns, so equality columns go first and the range or sort column last.

### Covering index
An index that contains every column a query needs, so the query can be answered by an index-only scan without reading the table. In PostgreSQL, `INCLUDE` adds columns to the index entries that are only returned, never searched.

### Database migration (schema migration)
A versioned file that describes one step in the history of a database schema and is applied in order in every environment. The risks are locks on busy tables and old application code that runs against the new schema during a deployment.

### Database trigger
A function that the database runs automatically before or after an `INSERT`, `UPDATE`, `DELETE` or `TRUNCATE`, once per row or once per statement. It runs inside the caller's transaction, so its time, locks and errors belong to the caller. Good for audit logs and invariants that must hold for every writer; bad for emails, HTTP calls and business workflows.

### Deferred constraint
A constraint declared `DEFERRABLE INITIALLY DEFERRED`, which PostgreSQL checks at `COMMIT` instead of at each statement. It allows rules that are only true at the end of several statements, such as "the postings of a journal entry sum to zero" (written as a constraint trigger).

### Denormalization
Storing a value that could be derived from other rows, on purpose, to make a measured slow read fast. It brings back redundancy, so it needs a mechanism that keeps the copy correct (generated column, trigger, same transaction, refresh) and a periodic reconciliation query.

### DuckDB
A database for analysis that runs inside your process, like SQLite, but stores and processes data by column. It can query Parquet and CSV files directly with SQL.

### Eviction policy (Redis)
The rule for what Redis does when it reaches `maxmemory`. The default, `noeviction`, makes writes fail. A cache usually uses `allkeys-lru` or `allkeys-lfu`, which delete keys to make room.

### Expand–contract (parallel change)
A way to change a schema without downtime: add the new structure, write to both, backfill old rows, switch reads, stop writing the old one, then remove it. At each step the running code version and the previous one both work.

### Extended statistics
PostgreSQL statistics about several columns together, created with `CREATE STATISTICS` and filled by `ANALYZE`. They correct row estimates for correlated columns such as city and country, which the planner otherwise treats as independent.

### Fan-out (in a join)
The multiplication of rows when one row matches several rows on the other side. Summing after such a join counts the same amount more than once. The fix is to aggregate the "many" side to the grain of the join first.

### Generic plan and custom plan
Two ways to plan a prepared statement: a custom plan uses the actual parameter values, a generic plan is made once for any value. PostgreSQL may switch to the generic one after five executions, which can be slow for unusually frequent values. `plan_cache_mode` controls it.

### Global secondary index (GSI)
A copy of a DynamoDB table organised under a different key and maintained by the service. It is updated a moment after the table, so its reads are only eventually consistent. A local secondary index (LSI) keeps the same partition key and must be defined when the table is created.

### Group commit
One fsync of the write-ahead log that makes several transactions durable at once, because they committed at nearly the same moment. It is the reason why many small concurrent commits cost less than one fsync each.

### Guarded atomic update
An `UPDATE` whose `WHERE` clause contains the business rule, such as `captured + 100 <= authorized`. PostgreSQL checks the condition on the newest row version after waiting for the lock, so concurrent writers can't break the rule. No returned row means that the change was refused.

### Hash slot (Redis Cluster)
One of 16,384 groups into which Redis Cluster divides all keys. Each primary owns some slots. Commands on several keys need all keys in the same slot, which a hash tag such as `{merchant7}` forces.

### Hot partition
A partition that receives far more traffic than the others, because many requests use the same partition key. It is throttled while the rest of the system is idle. Remedies are a key with more, evenly used values, or a suffix that splits one key into several.

### Hot row
A database row that many transactions want to change at the same time, such as the balance of a large merchant. Only one can hold its lock, so the throughput is limited to one divided by the time the lock is held. More clients don't help; shorter transactions or splitting the row do.

### HOT update (heap-only tuple)
A PostgreSQL update that writes a new row version without adding index entries. It is possible when no indexed column changed and the row's page has free space. It makes frequent updates cheaper, and it is one argument against indexing columns that change all the time.

### Identity Map
A per-session dictionary that guarantees one in-memory object per database row. Loading the same primary key twice returns the same object, so two copies cannot disagree.

### Keyset (cursor) pagination
Reading the next page by asking for the rows after the last row already seen, instead of skipping rows with `OFFSET`. It stays fast on deep pages and does not repeat rows when new ones are inserted at the top.

### Lazy and eager loading
Lazy loading fetches a related object only when the code first touches it, which hides a query inside an attribute access. Eager loading fetches it together with the parent, by a join or by a second query with all the keys.

### Log sequence number (LSN)
The address of a position in PostgreSQL's write-ahead log, for example `0/3A2B1C8`. Comparing the LSN of a write with the replay LSN of a replica tells you whether the replica already contains that write.

### N+1 query problem
One query loads N parent records, and then the code triggers one more query per parent, usually through lazy loading in a loop. Each query is fast, but the round trips add up. Fix it with eager loading and keep it fixed with a query-count assertion in tests.

### OLTP and OLAP
Online transaction processing is many small reads and writes of single records, such as capturing a payment. Online analytical processing is few large reads over many rows, such as volume per month. Row storage suits the first, column storage the second.

### Optimistic and pessimistic locking
Two ways to protect a read-modify-write. Pessimistic: lock the row before reading it (`SELECT … FOR UPDATE`), so others wait. Optimistic: read without a lock and write only if a version column is unchanged, otherwise retry. Pessimistic fits frequent conflicts and short transactions; optimistic fits rare conflicts or a user between read and write.

### Parquet
A file format that stores a table column by column with compression. Queries read only the columns they need, which makes it cheap to keep and analyse large histories in object storage.

### Partial index
An index with a `WHERE` clause that contains only the rows matching it, for example only pending jobs. It is small and cheap to maintain, but the query must contain the same condition. A unique partial index enforces conditional rules such as "one active subscription per customer".

### Partition key and sort key
In DynamoDB, the partition key is hashed to choose where an item lives, and the sort key orders the items that share a partition key. An efficient query names one partition key and optionally a range of sort keys; everything else is a scan of the whole table.

### Partition pruning
Skipping whole parts of a data set because the query's filter excludes them, for example all directories except `date=2026-12-22`. It works only when the filter uses the column by which the data is partitioned.

### QuerySet (Django)
A lazy description of a database query in Django's ORM. Methods such as `filter` return a new QuerySet without touching the database; the SQL is sent when the data is needed, for example by a loop, `len()` or `list()`.

### Savepoint
A mark inside a transaction to which you can roll back without losing the work before it. In PostgreSQL it is the way to continue after one failed statement. Nested `transaction()` blocks in psycopg and nested `atomic()` blocks in Django are savepoints.

### Schema-on-read
The database stores a record without checking its structure, and each program that reads it assumes one. Errors appear at read time, possibly months after the bad write. The opposite, schema-on-write, is what a relational database does.

### Selectivity
The fraction of a table's rows that a condition keeps. A condition that keeps few rows makes an index worthwhile; one that keeps a large part makes a sequential scan cheaper. The planner estimates it from statistics.

### Serializable Snapshot Isolation (SSI)
PostgreSQL's implementation of the Serializable level. Transactions run on snapshots, the database records which transaction read what another one wrote, and it aborts one of them (SQLSTATE 40001) when these dependencies could form a cycle. It adds no lock waits; the price is aborts that the application must retry.

### Skip scan
A B-tree scan that works without a condition on the leading column by doing one seek per distinct value of it. PostgreSQL has it since version 18; it pays off only when that column has few distinct values.

### Snapshot isolation
An isolation technique in which a transaction reads from one fixed snapshot and fails if it tries to change a row that was changed after that snapshot. It is what PostgreSQL's Repeatable Read does. It prevents dirty reads, non-repeatable reads, phantoms and lost updates, but not write skew.

### SQLSTATE
A five-character error code defined by the SQL standard and returned with every database error. Code should test it instead of the message text. Important ones in PostgreSQL: 40001 serialization failure, 40P01 deadlock, 23505 unique violation, 55P03 lock not available.

### Tombstone
A record in a log-structured store that says "this key is deleted". It is needed because older segments still contain the key's value. If compaction drops it too early, the deleted key comes back after a restart.

### Torn write
A write of which only a part reached the disk before a power loss. Databases detect it with a checksum per record or page, and treat a torn record at the end of the log as "never committed".

### Transaction ID wraparound
PostgreSQL transaction ids have 32 bits and are compared in a circle, so old rows must be frozen by vacuum before they are about two billion transactions old. If that can't happen, the server refuses writes to protect the data.

### Transaction pooling (PgBouncer)
A pooler mode in which a client gets a server connection only for the duration of one transaction, so that many clients share few PostgreSQL processes. Session state such as `SET`, `LISTEN` or session advisory locks doesn't survive between transactions.

### Unit of Work
An object that collects all changes made during one business operation and writes them to the database together, in one transaction. SQLAlchemy's `Session` is one.

### Upsert
One atomic statement that inserts a row, or updates it if the key already exists; in PostgreSQL, `INSERT … ON CONFLICT (key) DO UPDATE`. The unique index decides between concurrent writers, so there is no race as with "select, then insert".

### UUIDv7
A 128-bit identifier that starts with the creation time in milliseconds and ends with random bits. Any client can create one without asking a server, and new values sort last, so a B-tree index stays compact. It reveals the creation time.

### Vacuum and bloat
In PostgreSQL every update leaves a dead row version behind. Vacuum marks the space of dead versions as reusable; bloat is the space they take until then. A long-open transaction or an abandoned replication slot stops vacuum from cleaning any table.

### Visibility map
A small file per PostgreSQL table that marks the pages whose rows are visible to every transaction. Index-only scans use it to skip the table; writes clear the marks and `VACUUM` restores them. High `Heap Fetches` in a plan means it is out of date.

### Window function
A SQL function with `OVER (…)` that computes a value for each row from a set of related rows without collapsing them. Used for top-N per group, running totals and comparison with the previous row.

### work_mem
The PostgreSQL memory limit for one sort or hash operation, 4 MB by default. Larger operations use temporary files. It applies per operation and per connection, so raise it for one statement, not globally.

### Write skew
A concurrency anomaly in which two transactions read overlapping rows, each checks the same rule, and each writes a different row, so that together they break the rule. Example: the last two doctors on call both sign off. Snapshot isolation does not prevent it; Serializable, an explicit lock on common rows, or a constraint does.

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

### Bulkhead
A separate, limited pool of threads or connections for each dependency, so that one slow dependency cannot use up the resources of the whole service.

### Cache stampede
A popular cache entry expires and many requests miss at the same moment, so all of them run the same expensive query. It is prevented with a lock per key, by serving the old value while one request refreshes it, or with random variation (jitter) in expiry times.

### Choreography and orchestration
Two ways to run a process across services. In choreography each service reacts to events and nobody holds the whole flow; in orchestration a coordinator drives the steps and records where each case is.

### Consistent hashing
A mapping of keys to servers on a circle of hash values, with several points per server. Adding or removing one of N servers moves about 1/N of the keys, while `hash(key) % N` moves nearly all of them.

### Dual-write problem
A process must change two systems, for example a database and a message broker, without a common transaction. A crash between the two writes leaves them in disagreement: a change nobody was told about, or an announcement of something that never happened. The outbox pattern avoids it by storing the message in the same database transaction.

### Fan-out on write and on read
Two ways to build a feed. On write, a new post is inserted into the ready-made feed of every follower; on read, the feed is assembled from the followed authors when somebody opens it. Large systems combine them, because one post by an author with millions of followers would cause millions of writes.

### Full jitter
A retry delay chosen at random between zero and the exponential backoff limit. It spreads the retries of many clients, so a recovering server isn't hit by all of them at the same moment.

### Hedged request
A second copy of a slow idempotent request, sent to another replica after a short delay; the first answer wins. It cuts tail latency for a few percent of extra traffic, but makes a general overload worse.

### Hot key
One key that receives so many requests that the single cache or database node holding it is overloaded, while the others are idle. Typical answers are a short-lived copy in each application process, or several copies of the value under different keys.

### In-sync replicas (ISR)
The copies of a Kafka partition that are up to date with the leader, including the leader. `acks=all` waits for the current ISR, and `min.insync.replicas` sets how many copies it must contain for a write to be accepted.

### Load shedding
Rejecting less important work early when the system itself is overloaded, so that the rest still succeeds. A rate limiter asks whether one client sends too much; load shedding asks whether the service has too much.

### Misfire
A planned start time of a scheduled job that passed while no scheduler was running. The misfire policy says what happens afterwards: run once, skip, or catch up on all missed times.

### Network partition
A failure that splits the nodes of a system into groups that cannot exchange messages while the nodes themselves keep running. From inside it looks the same as a crash of the other nodes: messages get no answer. The CAP theorem describes the choice a system has during this time.

### Redrive
Sending messages or jobs from the dead letter queue through the normal queue again, after the cause of the failure is repaired. It must keep the original id, so that effects that already happened aren't repeated.

### Retry budget
A limit on retries as a share of normal traffic, for example 10 %. It stops retries from multiplying the load on a dependency that is already failing.

### RPO and RTO (recovery point / recovery time objective)
RPO is how much recent data you accept to lose in a disaster, measured in time; RTO is how long the service may be down. Asynchronous replication has an RPO above zero, synchronous replication brings it to zero for the failure of one node.

### Scatter-gather
A query that must be sent to all shards and whose partial answers are then combined. It is as slow as the slowest shard, and its cost grows with the number of shards. A good shard key makes such queries rare.

### Single point of failure (SPOF)
A part of a system whose failure stops the whole system. You find them by asking "this dies, then what?" for each box in a design. The remedy is a second copy plus an automatic switch, or an explicit decision to accept the risk.

### Snowflake ID
A 64-bit identifier made of a timestamp, a machine number and a counter, first used at Twitter. It is unique without a central database, sorted by time, and half the size of a UUID. Machine numbers must be assigned, and clocks that go back must be handled.

### Sweeper
A background loop that looks for work that got stuck, such as a payment that is `authorizing` for longer than the timeout, and moves it to a state from which it can be resolved. It covers the case where the process that should have recorded the outcome has died.

### Token bucket
A rate-limiting algorithm. A bucket fills with tokens at a constant rate up to a maximum, and each request takes one. It allows short bursts while keeping the average rate limited.

### Two Generals problem
A proof that two parties who talk over a channel that can lose messages can never both be certain that they agree, because the last message may always be the lost one. For a sender it means that a missing acknowledgement does not prove that the operation did not happen.

### Unbounded fan-out
Starting one task for each item without a limit, for example 10,000 coroutines with `gather`. Coroutines are cheap, so the program survives, but the dependency behind it is flooded. The remedy is a semaphore or a fixed number of workers, sized to the capacity of the dependency.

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
A decorator generating boilerplate (`__init__`, `__eq__`, `__repr__`, ordering, hashing) from class-level type annotations. `frozen=True` yields immutable instances, hashable if every field is hashable (used for value objects); `slots=True` adds the memory optimization; validation at runtime is *not* included — that's pydantic's job at trust boundaries.

### Code object
The immutable, compiled form of a block of Python: bytecode, constants and names. A *function object* wraps one together with its globals, defaults and closure; a *frame* is one execution of it.

### Free-threaded Python
A CPython build without the Global Interpreter Lock, so threads can run Python code in parallel. Experimental in 3.13, officially supported since 3.14, and not the default build.

### Abstract syntax tree (AST)
The source code of a program as a tree of objects, one node per piece of syntax. Python builds it before it creates bytecode. The `ast` module gives access to it without running the code; linters, security scanners and pytest's `assert` rewriting depend on it.

### Aliasing
Two names or containers that refer to the same mutable object, so a change through one is visible through the other. In Python, assignment and `append` store references and never copy. Check with `is`.

### Bound method
The object you get from `instance.method`. It remembers the instance and inserts it as the first argument, `self`, when it is called. Functions create it through their `__get__` method, which is why a decorator that returns a plain object breaks on methods.

### Chunk size (multiprocessing)
The number of items that a process pool sends to a worker in one message. `Pool.imap` uses 1 by default, `Pool.map` calculates a value of about four chunks per worker. For cheap functions a size of 1 can make the pool slower than a plain loop.

### Closure cell
The small object in which Python keeps a variable that an inner function captures from an outer one. Both functions reach the variable through the cell, so the value survives after the outer call ends and changes are visible to both. A function's cells are in `__closure__`.

### Context variable (`contextvars`)
A variable with a separate value for each asyncio task or thread. Every task gets a copy of the context when it is created. It is used for data that follows a request, such as a trace id, where `threading.local()` fails because all tasks share one thread.

### Convoy effect (GIL)
The slowdown of an I/O-bound thread by a CPU-bound one. After each completed I/O operation, the first must take the GIL back and waits up to the switch interval (5 ms) for it. Programs with many short I/O operations suffer most.

### Cooperative multiple inheritance
A discipline in which every class of a hierarchy calls `super()` and passes on the arguments it does not use. Each class is then visited exactly once, in MRO order. One class that omits the call silently cuts the chain for all classes after it.

### Coroutine, Task and Future (asyncio)
A coroutine is the paused call you get from an `async def` function; it does nothing until something drives it. A Task drives one coroutine on the event loop, concurrently with others. A Future is a box for a later result; a Task is a Future filled by its coroutine.

### Cyclic garbage collector (GC)
CPython's second memory mechanism. It finds groups of containers that refer to each other but can't be reached by the program, which reference counting can never free. It is generational: new objects are checked often, survivors rarely.

### Event-loop lag
How much later than planned an event loop runs a timer. It is measured by a task that sleeps for a fixed time and records how late it wakes up. High lag means that something blocks the loop, and it raises the latency of every request in the process.

### Exception chaining
The link between a new exception and the one that led to it. `raise New() from error` sets `__cause__`, a deliberate translation. Raising inside an `except` block without `from` sets only `__context__`. Both appear in the traceback, so a domain error keeps its technical origin.

### Exception group and `except*`
An `ExceptionGroup` (3.11+) is an exception that contains several others, for example the failures of parallel tasks in an `asyncio.TaskGroup`. `except*` handles the matching part of the group, and several `except*` clauses can run for one raise.

### faulthandler
A module of Python's standard library that prints the stack of every thread on a fatal error or a chosen signal. With `python -X faulthandler`, `kill -ABRT <pid>` shows where a hanging program waits (and ends it).

### Finalizer
Code that runs when an object is about to be destroyed; in Python, the method `__del__` or a function registered with `weakref.finalize`. The time at which it runs is not guaranteed, so files and connections should be closed by a context manager instead.

### Frame (Python)
The record of one running function call: its local variables, its position in the code and a link to its caller. A paused generator or coroutine keeps its frame on the heap, so its local variables stay alive while it waits. A stored exception does the same through its traceback.

### Gradual typing
A type system in which annotations are optional and typed and untyped code work together. In Python, unannotated values have the type `Any`, the interpreter ignores annotations, and a separate checker such as mypy or pyright verifies them, usually in CI.

### High-water mark (memory)
The highest memory use a process has reached. CPython returns a 1 MiB arena to the operating system only when it is completely empty, so memory can stay near the peak although most objects are gone. It looks like a leak but stops growing; a real leak grows with the number of requests.

### Immortal object
A built-in object such as `None`, `True` or a small integer whose reference count never changes (since Python 3.12). It is never freed and its memory is never written, which helps when threads or interpreters share it.

### Interning
Keeping one shared copy of equal immutable values, so that comparing them can start with identity. CPython interns names in source code and caches small integers (−5 to 256; up to 1024 since 3.15). It is the reason `is` sometimes appears to work for values.

### Lazy evaluation
Producing a value only when somebody asks for it, instead of computing everything in advance. Python generators work this way, so a program can process a 10 GB file with constant memory. The price: a generator can be read only once, and errors appear at the first use, not at creation.

### Lazy import
An import that loads the module only at its first use, which shortens start-up time. Python 3.15 adds the syntax `lazy import name` (PEP 810), allowed only at module level. An import error then also appears only at the first use.

### Memoisation and LRU cache
Memoisation stores the result of a call and returns it when the same arguments come again. An LRU (least recently used) cache limits the memory by dropping the entry that was not used for the longest time. In Python: `functools.lru_cache`. On a method it keeps the instances alive.

### Memory fragmentation
Memory that is free but split into pieces too small or too scattered to be used or returned. CPython's object allocator reduces it by keeping blocks of one size together.

### Metaclass
The class of a class; `type` by default. It builds the class object when the `class` statement runs, and a custom one can change the class while it is created, as Django models do. For registries and checks, `__init_subclass__` or a class decorator is simpler.

### Mixin
A small class that adds one capability to the class that inherits from it, and that is never used alone. It should have no state of its own, and it must be listed before the main base class, otherwise its overrides are never reached.

### ParamSpec
A type variable for a complete parameter list. With it, a decorator can tell the type checker that the wrapped function has the same parameters as the original: `def timer[**P, R](func: Callable[P, R]) -> Callable[P, R]`. It has no effect at runtime.

### Pickle
Python's built-in format for turning objects into bytes and back, used to send arguments and results between processes. Functions are stored by module and name, so lambdas fail; locks, sockets and open files fail too. Never unpickle untrusted data: loading it can run arbitrary code.

### pymalloc
CPython's allocator for requests up to 512 bytes. It takes 1 MiB *arenas* from the operating system and divides them into pools of equal blocks. An arena is returned only when it is completely empty, which is why RSS can stay high after a memory spike without any leak.

### RAII (resource acquisition is initialization)
A C++ rule: a resource such as memory, a file or a lock belongs to an object, and the object's destructor releases it automatically at the end of the scope. Python's `with` statement has the same purpose, but must be written at each use.

### Recursive descent parser
A parser written by hand with one function per grammar rule, where the functions call each other. It's easy to debug and gives good error messages. A rule that begins with itself must be rewritten as a loop, or the function calls itself forever.

### Start method (fork, spawn, forkserver)
How `multiprocessing` creates a process. `fork` copies the parent and is unsafe if it has threads. `spawn` starts a fresh interpreter and is the default on macOS and Windows. `forkserver` forks from a clean helper process and is the default on Linux since Python 3.14.

### Structural and nominal typing
Nominal typing asks what a class is declared to be: it must inherit from the interface (Python's ABCs). Structural typing asks what it has: any class with the right methods conforms (`typing.Protocol`). Structural interfaces avoid an import from the implementation to the interface.

### Structured concurrency
A style in which concurrent tasks belong to a block of code and cannot outlive it: the block waits for all of them and cancels the rest if one fails. In Python, `asyncio.TaskGroup` (3.11+) provides it. It prevents orphaned tasks and lost errors.

### Subinterpreter
A second, isolated Python interpreter inside the same process, with its own modules and, since Python 3.12, its own GIL. Python 3.14 exposes it through `concurrent.interpreters` and `InterpreterPoolExecutor`. It gives CPU parallelism without extra processes, but most data is copied, and many C extensions do not support it yet.

### Type narrowing
A type checker gives a variable a more precise type inside a branch after a check such as `isinstance` or `is None`. Together with `assert_never` it can prove that all cases of a `Literal` or `Enum` are handled.

### Variance (covariant, contravariant, invariant)
The rule that says how `Box[Card]` and `Box[Payment]` are related when `Card` is a subtype of `Payment`. Read-only containers are covariant (`Sequence`), function parameters are contravariant, and mutable containers are invariant (`list`), because something of the wrong type could be put in.

### Vectorisation (NumPy)
Replacing a Python loop over elements by one call on a whole array. The loop then runs in compiled code, which is often faster than several Python processes.

### Weak reference
A reference that does not keep its object alive. Calling it returns the object, or `None` after the object has been freed. Used for caches, listener lists and links back to a parent.

### Wheel and sdist
The two formats of a Python package. A wheel (`.whl`) is ready to unpack; an sdist (`.tar.gz`) is source code that must be built during installation. If no wheel fits the platform, the installer needs a compiler.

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

### Check-then-act
A race pattern: a program checks a condition and then acts on it, while another thread or process changes the world in between. The solution is one atomic step: a conditional `UPDATE`, a unique constraint, or a lock around both parts.

### Condition variable
A lock combined with a waiting room. `wait()` releases the lock and sleeps as one step, and takes the lock again on wake-up; `notify()` wakes a waiter. The waiter must re-check its condition in a `while` loop, because another thread may have been faster.

### Critical section
A stretch of code that only one thread (or task) may execute at a time, because it reads and changes shared state in several steps. A lock marks its beginning and end. Keep it short, and put the check and the action that depends on it inside the same section.

### Embarrassingly parallel
A problem that splits into independent pieces with no communication between them, such as one calculation per pixel or one job per page. It is the easiest kind of work to spread over processes. The remaining difficulties are message cost and load imbalance.

### Executor (`concurrent.futures`)
An object that owns a pool of workers (threads, processes or subinterpreters) and a queue of calls waiting for them. `submit()` returns a future, an object that will hold the result or the exception. The same interface serves I/O-bound work with threads and CPU-bound work with processes.

### Load imbalance
Some workers get more expensive pieces of work than others, so the fast ones wait for the slowest. Smaller pieces, handed out when a worker becomes free, reduce it. Too small pieces cost more in messages than they save.

### Semaphore
A counter of free places. Acquiring takes one and waits if there is none; releasing gives it back. It limits how many operations run at the same time, for example twenty parallel calls to one API. It does not limit the rate per second.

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

### C4 model
Four zoom levels for architecture diagrams: system context, container, component, code. A C4 container is an application or data store that must be running, not a Docker container. Level 2 is the most useful.

### Change coupling
Files in different modules that keep changing in the same commits. They share knowledge, so the boundary between them is probably in the wrong place. Found in the version history, not in the imports.

### Client-side prediction
A technique for online games and other interactive systems: the client shows the effect of an action at once, without waiting for the server. When the server's answer arrives, the client corrects its state and applies the later inputs again (reconciliation). The server keeps the authority.

### Composition root
The single place in a program that creates the concrete implementations and passes them to the code that needs them, usually at start-up. Everything else depends on interfaces, so changing an implementation is a change in this one place.

### Context map
A diagram of bounded contexts in which every connection has a named relationship (Partnership, Shared Kernel, Customer/Supplier, Conformist, Anticorruption Layer, Open Host Service, Published Language, Separate Ways). Upstream is the side whose changes force work on the other side, downstream is the side that must react. It shows who has to adapt when a model changes.

### CQRS (Command Query Responsibility Segregation)
Using one model for changes (aggregates that protect rules) and another for reading (queries that return data shaped for one screen). The light version uses one database and separate query functions; the full version fills a separate read store from events and accepts that it lags. It does not require event sourcing.

### Cyclomatic complexity
A count of the decision points of a function: 1, plus 1 for each `if`, loop, `except` or boolean operator. It gives an upper limit for the number of tests needed to take every branch. Tools: `radon`, `ruff` rule C901.

### Data Transfer Object (DTO)
An object with data and no behaviour, used to carry values across a boundary, such as the input and output of a use case. It keeps internal objects (aggregates, ORM rows) from leaking to callers.

### Dependency rule
Source-code dependencies (imports) may only point inward, from technology toward business policy. It is the common core of hexagonal, onion and clean architecture. It speaks about imports, not about which code calls which at runtime.

### Design document (RFC)
A short document that describes a change before it is built: problem, goals and non-goals, proposal, alternatives, cost, rollout and open questions. Its purpose is to collect corrections while they are cheap. The decision that follows is recorded in an ADR.

### Distributed monolith
Several services that can't live independently: they must be deployed together, share database tables, or call each other in deep synchronous chains. It has all the costs of microservices and none of the benefits.

### Double buffering
Two copies of the data: one is only read, the other is only written, and after each step they swap roles. It prevents readers from seeing half-finished updates, and the swap costs the same for any size because nothing is copied. Everything that must hold in one copy, such as border values, must be set in both.

### Double-entry bookkeeping
Recording every movement of money as two or more entries on different accounts that sum to zero. Money can then never appear or disappear in the books, and an unbalanced booking is refused. Corrections are new bookings, not edits.

### Driving and driven side (primary and secondary)
In hexagonal architecture, a driving adapter calls the application (HTTP route, CLI, queue consumer), and a driven adapter is called by it (repository, broker, external API). The application implements its driving ports; adapters implement the driven ports that the application defines.

### Event sourcing
Storing the sequence of events as the source of truth and computing the current state by applying them in order. It gives a complete history and the state at any past moment. The costs are old event formats that must stay readable, snapshots for long histories, and read models for queries.

### Event storming
A workshop in which domain experts and developers build a business process on a wall from sticky notes, starting with past-tense domain events in time order and then adding commands, policies and aggregates. Its most valuable output is the hot spots, the points where people disagree or nobody knows. Seams between clusters of events are candidates for bounded contexts.

### Fat controller
A controller (or Django view) that contains the business logic. Its rules can only be tested through HTTP and get copied into workers and scripts. The cure is an application service that every entry point calls.

### Hotspot (code)
A file that is both complex and changed often. Combining `git log` change counts with a complexity measure finds it. Hotspots are where refactoring pays back fastest; complex code that nobody changes costs nothing.

### Integration event
A versioned message published to other bounded contexts, such as `payment.captured.v1`, made of plain strings and numbers. It is a public contract, so it changes only by compatible additions or a new version. The internal domain event stays separate, so the model can be refactored without breaking consumers.

### Invariant
A rule that must always hold, for example "captured never exceeds authorized". In DDD an aggregate is sized around its true invariants and checks them in every method that changes state. A rule that may be late or repaired afterwards is not an invariant and belongs outside the aggregate.

### Modular monolith
One deployable application divided into modules with enforced boundaries: each module has a public interface and owns its tables. It keeps function calls and local transactions, and wrong boundaries stay cheap to move.

### MVC (Model-View-Controller)
A pattern that separates data and rules (model), presentation (view) and input handling (controller), so that each can change alone. It organises the edge of an application, not the whole of it. Django calls the controller "view" and the view "template" (MVT).

### Null Object
An object with the normal interface that does nothing, for example a debug sink that ignores every image. Callers don't need an `if` for the missing case.

### Quality attribute scenario
A testable form of a non-functional requirement. It names the situation, the event, the expected response and a measure, for example "p99 below 200 ms at 50 requests per second". The measure is what forces or permits a design.

### Rule of Three
Write the first case directly, tolerate the second, extract the abstraction at the third. It protects against abstracting before you know what really varies. It does not apply to duplicated knowledge, such as a fee rate written in two files.

### Shotgun surgery and divergent change
Two opposite code smells. Shotgun surgery: one logical change needs edits in many classes. Divergent change: one class is edited for many unrelated reasons. The first is a sign of too much or wrong separation, the second of too little.

### Specification pattern
A business rule as an object that can be combined with others (`high & ~swiss`). It is a use of the Composite pattern. Django's `Q` objects work this way.

### Strangler Fig
Replacing a legacy system step by step: a router in front sends one capability at a time to the new system until the old one can be removed. Each step can be undone by changing the route. The hard part is the data, so each table needs exactly one writer at a time.

### Subdomain (core, supporting, generic)
A part of the business problem, such as routing payments or logging people in. Core subdomains are why customers choose the company and deserve the best engineers and rich modelling; supporting ones are needed but not special and are built plainly; generic ones are the same everywhere and are bought. Subdomains describe the problem, bounded contexts describe the solution.

### Thin slice
The smallest program that contains only the risky part of a design, built to measure one assumption before the rest exists. It turns a sentence such as "four relays can move 10,000 events per second" into a number.

### Walking skeleton
The thinnest version of a system in which all parts are connected and work end to end. Building it first brings integration problems to light early.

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

### Associative operation
An operation where the grouping doesn't matter: `(a * b) * c = a * (b * c)`. It allows splitting work: each server can combine its own part, and the partial results can be combined later. Addition is associative; averaging averages is not.

### Bellman-Ford algorithm
A shortest-path algorithm that also allows negative edge weights. It goes through all edges V − 1 times and improves distances, O(V·E); if one more round still improves something, there is a negative cycle.

### Binary search on the answer
Binary search over the possible answers instead of over an array. It works when the check "is this value enough?" is monotonic: once true, true for all larger values. Typical phrase: "the smallest speed or capacity such that ...".

### Count-min sketch
A small table of counters, addressed by several hash functions, that estimates how often each item occurred in a stream. It uses fixed memory. The estimate can be too high, never too low.

### Directed acyclic graph (DAG)
A graph whose edges have a direction and that contains no cycle. Dependencies between tasks, build steps or services form a DAG, and only a DAG has a topological order. If a cycle appears, the tasks on it wait for each other forever.

### Exchange argument
The usual proof for a greedy algorithm: take any optimal solution, replace its first choice by the greedy choice, and show that the result is not worse. Repeating the step turns the optimal solution into the greedy one.

### Ghost cells (halo)
A frame of extra cells around a grid that is read and never updated, so every real cell has a complete neighbourhood. In distributed simulations the frame holds a copy of the neighbour process's edge, and refreshing it is called a halo exchange.

### Hash flooding
A denial-of-service attack that sends many keys with colliding hashes, so that hash-table operations drop from O(1) to O(n). Python counters it by mixing a random value per process into the hashes of `str` and `bytes`.

### Kahn's algorithm
A topological sort: repeatedly output a node without open prerequisites and reduce the count of the nodes behind it. If fewer than all nodes come out, the graph has a cycle. It runs in O(V + E).

### Lazy deletion
Leaving an outdated entry in a data structure and skipping it when it comes out, instead of searching for it and removing it. Python's `heapq` can't change an entry inside the heap, so Dijkstra pushes a new, better entry and ignores the stale one later.

### Loop invariant
A statement that is true before and after every step of a loop, for example "everything left of `lo` is smaller than the target". Saying it is the shortest way to argue that a loop is correct, and the line that breaks it is where the off-by-one error is.

### LRU cache (least recently used)
A cache with fixed capacity that removes the entry that was not used for the longest time. O(1) `get` and `put` need a hash map (find the entry) plus a doubly linked list (keep the order of use). In Python: `OrderedDict`, or `functools.lru_cache` for function results.

### Monotonic stack
A stack whose values are kept in increasing or decreasing order: a new element first removes every element it beats. It answers "next greater/smaller element" for all positions in O(n), because each element is pushed once and popped at most once. The same idea with a deque gives the maximum of every sliding window.

### Multi-source BFS
A breadth-first search that starts with several nodes in the queue at distance 0. Each node then gets the distance to its nearest source, in one O(V + E) run. Used when something spreads from many points at once.

### Precision and recall
Two measures for a program that finds matches. Precision is the share of its matches that are correct, and recall is the share of the true matches that it found. In reconciliation, low precision is worse, because nobody checks a wrong match.

### Prefix sum
The running total of the first i elements of a list, stored for every i. Any range sum is then one subtraction, `P[j + 1] - P[i]`. With a hash map of earlier prefix sums you can count subarrays with a given sum in O(n), also with negative numbers.

### Pseudo-polynomial
A running time that grows with the *value* of a number in the input, not with its number of digits. The coin-change table is an example: an amount ten times larger needs ten times more steps, although it has only one more digit.

### Quickselect
An algorithm for the kth smallest element without full sorting: split the list around a random pivot and continue only in the part that contains k. O(n) on average, O(n²) in the worst case. For streams or small k, a heap is the better choice.

### Stable sort
A sort that keeps the original order of elements with equal keys. It allows sorting by several criteria in passes, least important first. Python's `sorted` and `list.sort` are stable.

### Timsort
The sorting algorithm of Python: it finds parts that are already in order (runs) and merges them. O(n log n) in the worst case, O(n) for sorted or nearly sorted data, stable, with up to O(n) extra memory.

### Trie (prefix tree)
A tree that stores words letter by letter, so that words with the same beginning share a path. Lookup by word or prefix takes time proportional to its length, whatever the number of words. Used for autocomplete and longest-prefix matching.

### Uniform grid (spatial partitioning)
A way to find objects that are near each other. The area is divided into equal squares, and each object is compared only with objects in its own and the neighbouring squares. With 1,000 small objects this can replace about 500,000 comparisons by a few hundred.

### Union-Find (disjoint set union)
A structure that keeps elements in groups and supports two operations: find the representative of an element's group, and merge two groups. With union by size and path compression the average cost is nearly constant. Used for connectivity while links are added, and in Kruskal's algorithm; it can't remove links.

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

### AEAD (authenticated encryption with associated data)
Encryption that also detects changes: decryption fails if the ciphertext or the associated data was modified. AES-GCM and ChaCha20-Poly1305 are the common algorithms. The nonce must never repeat with the same key.

### Broken object level authorization (BOLA, IDOR)
The endpoint authenticates the caller but does not check that this caller may access the requested object, so changing an id reveals other customers' data. It is first in the OWASP API Security Top 10. The structural fix is to scope every query by tenant or owner in the data layer.

### Certificate (X.509)
A document that binds a public key to a name, such as a domain, and is signed by a certificate authority. A client checks the signature chain up to a trusted root, the name and the validity dates.

### Certificate chain
The path from a server's certificate through intermediate CAs to a root that the client already trusts, each signed by the next. A server must send its own certificate and the intermediates; if one is missing, fresh clients fail while browsers often still work.

### Content-Security-Policy (CSP)
A response header that tells the browser which scripts and other resources a page may load. It is a second layer against XSS: an injected inline script does not run even if output encoding failed.

### Crypto-shredding
Deleting data by destroying the key that encrypts it. Useful for backups and append-only logs, where single records cannot be removed. It needs a separate key per person or group from the beginning.

### Dependency confusion
An attack in which someone publishes a public package with the name of a company's internal one and a higher version, so that a badly configured installer takes the public one. The defence is to bind each internal package to the internal index.

### DNS rebinding
An attack on programs that check a hostname and then connect by name: the second DNS lookup returns another, internal address. The defence is to connect to exactly the IP address that was checked.

### Envelope encryption
Data is encrypted with a data key, and the data key is encrypted with a key that never leaves a key management service. The wrapped data key is stored next to the data. Access control, audit and the off switch are then in one place.

### Fail open / fail closed
What a system does when a check cannot be completed. Failing closed denies; failing open allows. Authorization and signature checks must fail closed. OWASP Top 10:2025 lists failing open under Mishandling of Exceptional Conditions.

### Front channel and back channel
In OAuth, the front channel is everything that travels through the browser (redirects, addresses), and the back channel is the direct connection between two servers. The authorization code uses the first, the tokens only the second.

### Instance metadata service (IMDS)
A small HTTP server at `169.254.169.254`, reachable only from inside a cloud machine, that gives the machine its settings and its temporary credentials. It is the classic target of SSRF. IMDSv2, the newer version on AWS, requires a session token that must be requested first, which stops simple attacks.

### JWKS (JSON Web Key Set)
A JSON document in which a token issuer publishes its public keys, each with an id (`kid`). Verifiers cache it and look up the key named in the token header, which makes key rotation possible without a deployment.

### Mass assignment
A security error in which a client sets fields it shouldn't control, such as `status` or `is_admin`, because the server copies the request body into the model. Separate input models with an explicit list of fields prevent it.

### Mutual TLS (mTLS)
TLS in which the client also presents a certificate, so both sides prove their identity with a private key that is never sent. Common between services in a mesh and in banking integrations. It authenticates the caller; authorization is still separate.

### Nonce
A number used once. In encryption it makes equal messages produce different ciphertexts; in protocols it ties an answer to one request, so that an old answer cannot be replayed.

### OAuth2 client credentials
The OAuth2 flow for a server that acts for itself, without a user. The server exchanges its id and secret for a token that is valid for a short time, and sends only the token to the API. It replaces long-lived API keys when tokens must expire quickly.

### Passkey (WebAuthn)
A login credential made of a key pair created for one site. The device signs a fresh challenge together with the site's origin, and the server stores only the public key. It resists phishing because a copied site has another origin.

### PKCE (Proof Key for Code Exchange)
An addition to the OAuth 2.0 authorization code flow. The client sends the hash of a one-time secret with the first request and the secret itself when it exchanges the code. A stolen code is useless without the secret.

### Preimage resistance and collision resistance
The two properties that make a hash function cryptographic. Preimage resistance: from an output it is infeasible to find an input. Collision resistance: it is infeasible to find any two inputs with the same output. Python's `hash()` promises neither; SHA-256 is designed for both.

### Pwn request
An attack on GitHub Actions: a workflow with secrets, usually started by `pull_request_target`, checks out and executes the code of a stranger's pull request. The defence is never to execute pull request code in a privileged workflow.

### ReBAC (relationship-based access control)
Authorization derived from relations between objects, for example member of a group that is viewer of a folder. It fits products in which users share individual objects. Google's Zanzibar paper is the best-known description.

### Refresh token rotation
Each refresh token works once and is replaced at every use. If a used token appears again, two parties hold it, so the server revokes all tokens that descend from the same login.

### Replay attack
Sending a recorded, valid message a second time. The signature is still correct, because nothing was changed. A signed timestamp with an age limit stops late copies, and a stored message id stops copies within the limit.

### Row-level security (RLS)
A PostgreSQL feature that adds a condition to every query on a table, for example only rows of the current tenant. It protects even when application code forgets the filter. Superusers and roles with `BYPASSRLS` are not restricted.

### Same-origin policy
The browser rule that a script may read pages and responses only from its own origin (scheme + host + port), unless the other side allows it with CORS. XSS is serious because the injected script runs inside the victim site's origin.

### SBOM (Software Bill of Materials)
A machine-readable list of all components in a build. When a new vulnerability is published, it answers quickly which systems contain the affected version.

### Server Name Indication (SNI)
The host name that a TLS client sends unencrypted in its first message so that a server with many certificates can choose the right one. Encrypted Client Hello (ECH, RFC 9849) hides it.

### STRIDE
A memory aid for threat modelling: spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege. You ask the six questions at each trust boundary of a design.

### Tokenization (payments)
Replacing a card number with a random stand-in that works only for one merchant at one provider. The provider keeps the real number. It removes most systems from PCI DSS scope.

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

### API gateway
A single entry point in front of several services. It handles routing, authentication, rate limits and TLS once for all of them. Business rules and object-level permissions stay in the services.

### ASGI (Asynchronous Server Gateway Interface)
The async successor of WSGI: `async app(scope, receive, send)`, where a connection is an exchange of events. One process can hold thousands of open connections, and WebSockets fit the model. FastAPI is ASGI-only; Django supports both.

### Backend for Frontend (BFF)
A small backend that serves exactly one type of client, for example the mobile app. It calls the internal services and returns one answer in the shape that this client needs.

### Backplane
A shared publish/subscribe system between the instances of a real-time service. An instance publishes each message to it, and whichever instance holds the recipient's connection delivers it.

### Binding (AMQP)
A rule that connects a queue to an exchange, usually with a key or a pattern. The exchange copies a message to every queue whose binding matches the routing key. If nothing matches, the message is dropped.

### Celery
A Python library for background tasks. The application sends a task as a message to a broker (RabbitMQ, Redis or SQS), and a separate worker process runs it. By default the message is acknowledged just before the task starts, so a crash loses the task.

### Conflation
Keeping only the newest waiting value per key instead of every message, for example the last report of each device. It limits the backlog to the number of keys, and it is right only when a newer value replaces the older one.

### Consumer group
In Kafka, a set of consumers with the same `group.id` that share a topic's partitions, each partition going to one member. The partition count therefore limits the group's parallelism; different groups each read the whole topic.

### CORS (Cross-Origin Resource Sharing)
Response headers with which a server allows scripts from other origins to read its responses. The browser enforces it, and for requests beyond a simple form it asks first with a preflight `OPTIONS` request. It is not access control: `curl` and other servers ignore it.

### Delivery limit
A setting of RabbitMQ quorum queues: after this number of failed deliveries, the queue drops a message or sends it to the dead letter exchange. It stops the endless loop of a poison message. Classic queues don't have it.

### Device Shadow
A JSON document in AWS IoT Core with the desired and the reported state of a device. The backend can change the desired state while the device is offline, and the device applies the difference when it returns.

### ETag
A label for one version of an HTTP resource. With `If-None-Match` it lets a server answer 304 without a body; with `If-Match` it makes a write conditional and answers 412 if the resource has changed, which prevents lost updates.

### GraphQL
A query language for APIs in which the client names exactly the fields it wants, and the server fills each one with a resolver function. It fits clients with different needs. The main risk is one database query per item in the resolvers.

### gRPC
An RPC framework that uses Protocol Buffers for messages and HTTP/2 for transport. It generates typed clients and servers, supports streams in both directions, and has deadlines and status codes built in.

### HPACK
The header compression of HTTP/2. Both sides keep a table of headers already sent on the connection, so a repeated token or cookie costs about one byte.

### Inbox pattern (idempotent consumer)
The consumer stores the ID of every processed event in a table, under a unique constraint and in the same transaction as the business effect. A redelivered event finds its ID and is skipped. It is the consumer-side partner of the outbox.

### Last Will and Testament (LWT)
A message that an MQTT client leaves with the broker when it connects. The broker publishes it if the connection ends without a proper goodbye, so other systems learn that a device disappeared.

### Late acknowledgement (acks_late)
A Celery setting that acknowledges a task after it has run instead of before. A crash then causes a redelivery instead of a loss, so the task must be idempotent.

### Long polling
A technique in which the server holds a request open until it has something to say, and the client asks again after each answer. It gives fast delivery over plain HTTP, at the cost of one full request per message.

### Middleware
Code that wraps every request and response of a web application like the layers of an onion. It is the place for request IDs, logging, authentication and timing, not for business rules. A layer can answer by itself, and then the inner layers never run.

### MQTT
A light publish/subscribe protocol over TCP for devices on unreliable networks. All clients connect to a broker, which passes messages on by topic. It has delivery levels, stored last values and detection of dead clients built in.

### MQTT QoS (quality of service)
The delivery guarantee of an MQTT message on one hop between a client and the broker: 0 is at most once, 1 is at least once, 2 is exactly once. A subscriber gets the lower of the publish level and its subscription level.

### Offset (Kafka)
The number of a record inside its partition. A consumer group commits the offset it has reached; committing after processing gives at-least-once, committing before gives at-most-once.

### OpenAPI
A standard file format (JSON or YAML) that describes an HTTP API: paths, parameters, bodies and responses. FastAPI generates it from type hints. It is used for documentation, generated clients and automatic checks for breaking changes.

### Parked event
An event that arrived before the state machine can accept it, stored in its own table and tried again later. After a limit it is marked dead and somebody is alerted. It keeps early events from being applied in the wrong order or lost.

### Parking lot (messaging)
A last queue that no program reads. Messages that failed for good wait there until a person has looked at them, fixed the cause and sent them back.

### Persistent session (MQTT)
The state a broker keeps for a client after it disconnects: its subscriptions and the QoS 1 and 2 messages that arrived meanwhile. It is found again by the client id and should have an expiry time.

### Poison message
A message that fails on every attempt, for example because its body is invalid. Without a retry limit and a dead-letter queue it wastes capacity for ever, or blocks an ordered partition.

### Prefetch
In RabbitMQ, the maximum number of unacknowledged messages the broker sends to one consumer. Low values share work fairly; high values reduce waiting for the network.

### Presigned URL
A URL with an expiry time and a signature that allows one upload or download directly from object storage. The application creates it but the file never passes through the application servers.

### Problem Details (RFC 9457)
A standard JSON format for HTTP errors with the members `type`, `title`, `status`, `detail` and `instance`, plus your own extension members. Clients branch on the stable `type` URI, never on the text.

### Protocol Buffers (protobuf)
A schema language and a compact binary format. Fields are identified on the wire by numbers, not names, so a number must never be reused after its field is deleted.

### Publisher confirm
The broker's acknowledgement to the producer that it has stored a published message. Without confirms, a message sent during a broker failure can disappear silently. It says nothing about processing.

### Quorum queue
RabbitMQ's replicated queue type. A message counts as stored when a majority of the copies (usually two of three) have it, so the loss of one node loses nothing that was confirmed. The copies agree through Raft.

### Rebalance (Kafka)
The redistribution of partitions when a consumer joins, leaves or is considered dead. Records processed but not yet committed are read again by the new owner, so it is a normal source of duplicates.

### Receipt handle
The ticket that SQS gives with each receive of a message. You delete a message, or extend its visibility timeout, with this ticket and not with the message ID. If the timeout expired and another consumer received the message, the old ticket may no longer work, and the message is processed twice.

### Remote Procedure Call (RPC)
A style of communication in which calling another service looks like calling a local function. Generated code sends the arguments and returns the result. The danger is that it hides delays, failures and unknown outcomes.

### Replay buffer
The last N events that a server keeps so that a client can continue after a reconnect. The client sends the number of the last event it saw. If the gap is older than the buffer, the client must load the complete state again.

### Retained message
An MQTT message that the broker stores as the last value of its topic and sends to every new subscriber at once. There is one per topic, and an empty retained message deletes it.

### Server-Sent Events (SSE)
A standard format for one HTTP response that stays open while the server writes text events into it. It works from server to client only. The browser reconnects by itself and sends the id of the last event it received.

### Shared subscription
An MQTT subscription of the form `$share/group/filter`. The broker gives each message to only one member of the group, so several consumers can divide the work.

### Varint
An integer written with 7 bits per byte, where the top bit says that another byte follows. Small numbers take one byte. Protobuf uses it, and MQTT uses it for packet lengths.

### Visibility timeout
The time during which a message received from SQS is hidden from other consumers. If the consumer doesn't delete the message before it ends, the message is delivered again. It must be longer than the worst-case processing time, and handlers must still be idempotent.

### WebSocket
A protocol that starts as an HTTP request and then turns the TCP connection into a two-way message channel. Both sides can send at any time. It suits chat, live collaboration and other cases where the client also sends often.

### Worker process (web server)
One of several copies of the application that a server such as gunicorn starts. A sync worker handles one request at a time; threads or an event loop inside the worker allow more. Database connections in use grow with servers × workers × threads.

### WSGI (Web Server Gateway Interface)
The synchronous interface between Python web servers and applications: the server calls `app(environ, start_response)` once per request and gets an iterable of bytes. One request occupies one worker process or thread until it is finished. Django and Flask support it.

---

## Infrastructure and operations

### Container
An OS-level virtualization unit: processes isolated by kernel namespaces (what they can see) and cgroups (what they can use), sharing the host kernel. Contrast with a virtual machine, which virtualizes hardware and runs its own kernel — containers start faster and pack denser; VMs isolate harder.

### Image (container image)
An immutable, layered filesystem plus metadata from which containers are instantiated; layers are content-addressed and shared; instructions that change files (`COPY`, `RUN`, `ADD`) create a layer, the others only add metadata — the reason instruction order determines cache efficiency and why secrets must never enter any layer.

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

### Adaptive Query Execution (AQE)
Spark's ability to change a running plan with the sizes measured after each shuffle: it merges small partitions, splits skewed ones in joins, and switches to a broadcast join. On by default since Spark 3.2.

### Apache Spark
An engine that processes large data on many machines. The data is split into partitions, a driver plans the work, and executors run one task per partition. PySpark is its Python interface.

### Blast radius
How much one mistake or one break-in can damage. Small separate Terraform states, roles with few rights and canary releases all keep it small. In a design discussion, "how far does it spread?" is often more useful than "can it happen?".

### Broadcast join
A join in which the small table is copied to every executor, so the large table doesn't have to be shuffled. Spark does it automatically below 10 MB by default.

### Cache avalanche
Many cache entries expire at the same moment, or the cache restarts empty, and the database gets the full load at once. A random addition to each lifetime (TTL jitter) spreads the expiry; a limit on concurrent queries protects the database.

### Cache penetration
Requests for items that don't exist: nothing can be cached, so every one reaches the database. The usual answers are caching the "not found" result for a short time, rejecting impossible ids, and a Bloom filter.

### cgroup (control group)
A kernel feature that measures and limits the CPU, memory and number of processes of a group. It decides what a container can *use*. Above the memory limit a process is killed; above the CPU limit the group is throttled.

### Cold start
The extra delay when a serverless platform must create an execution environment, start the runtime and run module-level code before the handler. It happens at every scale-up, not only at the first request. Mitigations: fewer imports, SnapStart, provisioned concurrency.

### Connection draining
The phase in which a server that will stop takes no new requests and finishes those in progress. It must be shorter than the grace period of the platform, or the rest is killed. Together with a readiness check it makes deployments without failed requests possible.

### CPU throttling
Pausing a group of processes until the next 100 ms period because its CPU quota is used up. It causes latency spikes even when average CPU use is low.

### Data skew
An uneven distribution in which one key or partition has far more rows than the others. One task then runs much longer than the rest, and more machines don't help.

### Definition of Done (DoD)
The team's checklist that every item must pass to count as finished, such as reviewed, tested, deployed and monitored. Acceptance criteria, in contrast, belong to one story.

### DORA metrics
Measures of software delivery from the DORA research programme: deployment frequency, lead time for changes, failed deployment recovery time, change failure rate and deployment rework rate. Speed and stability tend to improve together.

### Drift (infrastructure)
A difference between the real resource and what the infrastructure code and state say, usually caused by a manual change. It appears in a plan as a change nobody wrote. The options are to apply, to update the code, or to ignore the attribute.

### Feature flag
A condition in the code whose value can be changed at run time. It separates deploying code from releasing a feature, and switches a feature off without a deployment. Old flags become debt, so each needs an owner and an end date.

### GitOps
Operating a system with a Git repository as the desired state: a controller in the cluster (Argo CD, Flux) applies what is in Git continuously. A deployment is a merge, a rollback is a revert.

### Horizontal Pod Autoscaler (HPA)
A Kubernetes control loop that sets the number of replicas from a metric: `ceil(replicas × current / target)`. CPU utilisation is measured relative to the CPU *request*. Its maximum must respect limits behind the service, such as database connections.

### Image digest
The SHA-256 hash that identifies an image by its content. A tag can be moved to another image; a digest cannot. Pin by digest for reproducible builds.

### Ingress and Gateway API
The two Kubernetes APIs for routing HTTP traffic from outside to Services. Ingress is frozen; the Gateway API is its successor and separates the platform's Gateway from the teams' routes. Both need an installed implementation.

### Linux namespace
A kernel feature that gives a group of processes its own copy of a system list: process IDs, network interfaces, mounts, hostname and others. It decides what a container can *see*. Not related to Python namespaces or Kubernetes namespaces.

### Multi-stage build
A Dockerfile with several `FROM` lines, where only the last stage becomes the image. Build tools stay in the earlier stages, so the result is smaller and has fewer programs to attack or patch.

### OIDC federation (CI/CD)
A way for a pipeline job to get cloud credentials without a stored key. The CI provider signs a short-lived token that names the repository and environment; the cloud trusts that signer and returns temporary credentials for one role. The condition on the token's `sub` claim decides who may use the role.

### OOMKilled
The status of a container that the kernel killed because it exceeded its memory limit. The exit code is 137 (128 + SIGKILL 9), and the logs contain no traceback.

### Overlay filesystem (OverlayFS)
A filesystem that shows several read-only directories and one writable directory as one. Container images use it for shared layers. A deletion is stored as a marker (whiteout), so deleting a file in a later layer does not make an image smaller.

### PID 1 (container)
The first process of a container, which receives SIGTERM when the container is stopped. The kernel ignores signals for which PID 1 has no handler, and PID 1 must collect orphaned zombie processes. A shell at PID 1 does not forward signals to its child.

### Pod
The smallest unit Kubernetes schedules: one or more containers that share an IP address and volumes. Pods are replaced, never moved, so they are normally created by a Deployment, StatefulSet or Job.

### Readiness and liveness probes
Health questions that Kubernetes asks each container. If readiness fails, the pod gets no traffic from the Service; if liveness fails, the container is restarted. Dependency checks belong in readiness only.

### Reconciliation loop (control loop)
A program that repeatedly compares desired state with actual state and acts to reduce the difference. Kubernetes controllers and GitOps tools work this way. It repairs failures without needing to know their cause.

### Region and Availability Zone (AZ)
A Region is a geographic area with its own copy of a cloud's services; an Availability Zone is one or more separate data centres inside it, with independent power and network. Running in at least two AZs protects against losing a building; running in two Regions protects against losing an area, at the price of replication lag.

### Salting (data processing)
Adding a small random value to a hot key so that its rows are spread over several partitions. The partial results must be combined in a second step. Not related to salting passwords.

### Security Group and Network ACL
Two AWS packet filters. A security group is attached to a network interface, is stateful (replies are allowed automatically) and has only allow rules. A network ACL is attached to a subnet, is stateless (the return path needs its own rule for ephemeral ports) and has allow and deny rules.

### Service mesh
A layer of proxies between services that handles encryption (mTLS), retries, traffic shifting and metrics without application code. It can run as a sidecar in each pod or as a shared proxy per machine. Its operating cost pays off only with many services.

### Shadow traffic
Copying real requests to a new version whose answers are compared but never returned to users. It tests with real load and no user risk, but only for reads, because a copied write would really happen.

### Shuffle (Spark)
The movement of rows between machines so that rows with the same key come together, for example for a `groupBy` or a join. It uses disk and network, ends a stage, and is usually the most expensive part of a job.

### Terraform provider
A plugin that translates Terraform resources into the API calls of one platform, such as AWS or Docker. Its version is pinned in the configuration and recorded in `.terraform.lock.hcl`, so that every run uses the same one.

### tini
A very small program that runs as PID 1 in a container and starts your application (`docker run --init`). It passes signals on and collects finished child processes (zombies). It doesn't make the application shut down cleanly; for that, the application needs its own SIGTERM handler.

### VPC (Virtual Private Cloud)
A private network inside AWS, cut into subnets that each live in one AZ. A subnet is public only because its route table sends external traffic to an internet gateway; private subnets go out through a NAT gateway and accept no new connections from the internet.

### WIP limit
The maximum number of items allowed in progress at once in a Kanban column. It makes people finish work before starting more; by Little's law, fewer items in progress at the same throughput means a shorter cycle time.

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

### Backlog refinement
Preparing the coming work items before planning: splitting them, clarifying acceptance criteria and estimating. The Scrum Guide describes it as an ongoing activity, not as a separate event.

### Brownfield
Work in an existing system with its history, users and conventions, as opposed to *greenfield*, a new project without any. It needs reading, small safe changes and respect for rules that you didn't set.

### Characterization test
A test that records what existing code does today, including its bugs, before you change it. It shows whether a later change altered behaviour. It is written around a seam, a place where behaviour can be replaced without editing the code.

### Churn (code)
How often a file was changed in a period, counted from the version history. High churn together with high complexity marks a hotspot, the place where refactoring pays back first.

### Contract test for a port
One set of tests that runs against every implementation of an interface, for example the in-memory and the SQLite repository. It keeps fakes honest: a fake that is friendlier than the real adapter fails it.

### Conventional Comments
A style for code-review comments that starts each one with a label such as `issue (blocking):`, `suggestion:` or `nitpick:`, so that the author knows what must change.

### Flaky test
A test that passes and fails with the same code, usually because of time, shared state, sleeps or a real race. It trains a team to ignore red builds, so it is quarantined at once and then fixed or deleted.

### Git object model
Git stores four kinds of immutable objects named by their hash: blob (file content), tree (directory), commit (one tree plus parents, author and message) and annotated tag. Branches are only movable names for commits, which is why rebase creates new commits instead of changing old ones.

### Golden master
A recording of everything that existing code returns or writes for a large set of inputs. You run the changed code with the same inputs and compare the recordings, so every difference in behaviour becomes visible. It is the automatic form of a characterization test, useful before refactoring code without tests.

### Goodhart's law
When a measure becomes a target, it ceases to be a good measure. In testing: a fixed coverage goal produces tests that execute lines without checking results.

### Ice-cream cone (test anti-pattern)
The test pyramid upside down: many slow end-to-end tests and few unit tests. The suite takes long, failures are hard to locate, and random failures teach the team to press "run again".

### Lock file
A generated file with the exact version and hash of every direct and transitive dependency, such as `uv.lock`. Applications commit it so that all environments are identical; libraries publish version ranges instead.

### London and Detroit schools (of unit testing)
Two styles of unit testing. London (mockist) isolates each class with mocks and checks the interactions; Detroit (also Chicago or classicist) uses real collaborators where practical and checks the resulting state. The first couples tests more strongly to the implementation.

### MoSCoW
A way to agree on scope by sorting work into must, should, could and won't (this time).

### Mutation testing
Breaking the code on purpose in small steps and running the tests for each change. A mutant that no test detects shows code that runs under test but is not really checked. In Python the usual tool is `mutmut`.

### Positive control
A check inside a test that something works which *should* work, for example that a tenant can read its own payment. Without it, a route that always fails looks perfectly secure.

### Ratchet (quality rule)
A way to introduce a rule into old code: today's violations are recorded as accepted, every new one fails the build, and the list may only get shorter.

### Reflog
Git's local list of every position that `HEAD` and each branch had. It recovers commits after a bad reset, a rebase or a deleted branch, by default for 90 days if they are reachable and 30 days if not. Work that was never committed is not in it.

### Service container
A container that a CI system starts next to a job, for example a real PostgreSQL for the integration tests. It exists only for this job, so every run begins with an empty database.

### Test fixture
Something a test needs, prepared before it and cleaned up after it. In pytest a fixture is a function that a test requests by parameter name; its scope (test, module, session) decides how often it is created.

### Three-point estimate
An estimate with a best, a likely and a worst case instead of one number. A common mean is (best + 4 × likely + worst) / 6. The distance between best and worst shows the uncertainty that a single number hides.

### Toxiproxy
A TCP proxy for tests that is controlled over HTTP. It adds faults ("toxics") such as latency, dropped answers or limited bandwidth between a service and its dependency, separately for each direction.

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

### Burn rate
Observed error rate divided by the error rate the SLO allows. A burn rate of 1 uses the budget exactly by the end of the period; 14.4 uses 2 % of a 30-day budget in one hour. Alerts on two windows (for example 1 hour and 5 minutes) page for relevant damage that is still happening.

### Cardinality (of a metric label or field)
The number of different values a field can have: low for an HTTP status, unlimited for a payment ID. In Prometheus every combination of label values is a separate time series in memory, so high-cardinality labels bring the monitoring system down. IDs belong in logs and traces.

### Closed-loop and open-loop load
In a closed loop each simulated client waits for its answer before it sends the next request, so the load falls when the service gets slower. In an open loop requests start at fixed times, like independent users. Use the first to find the maximum throughput and the second to measure realistic latency.

### Consumer lag
How far a consumer is behind the newest message, as a count or, better for alarms, as the age of the oldest waiting message. It shrinks only if consumers process faster than messages arrive.

### Context propagation (`traceparent`)
Passing the trace ID and the caller's span ID to the next service, for HTTP in the W3C header `traceparent`, so that spans from different processes form one trace. Queues and outbox tables need it written into the message by hand or by an instrumentation library.

### Continuous profiling
Running a low-overhead sampling profiler on all production instances all the time and storing the results by version. Comparing the flame graphs before and after a deployment shows which function became slower.

### Coordinated omission
A measurement error of closed-loop load tests: the tester waits for slow answers and so doesn't send, or count, the requests that would have suffered. Avoid it with a fixed arrival rate and latencies measured from the intended send time.

### Flame graph
A picture of many sampled call stacks. Each box is a function, standing on its caller, and its width is the share of samples, so of time. The x-axis is not a timeline. Look for wide plateaus at the top edge: those functions were doing the work themselves.

### Flapping
A state that changes back and forth quickly, for example a device with weak reception that is reported online and offline every few seconds. A grace period before the alert prevents it.

### Game day
An exercise in which faults are injected into a system on purpose, and a team practises noticing, diagnosing and repairing them. It tests the dashboards, alerts and runbooks, not only the code.

### Head and tail sampling
Two ways to keep only some traces. Head sampling decides at the start of a request and is cheap, but loses most rare failures. Tail sampling waits for the whole trace and keeps the failed and slow ones, at the price of memory and of routing all spans of a trace to one Collector.

### Little's law
Average number of things in a system = arrival rate × average time each one stays. 175 transactions per second that each hold a connection for 20 ms use 3.5 connections on average; it is the standard way to size pools and worker counts.

### MTTD and MTTR
Mean time to detect: the time from the start of a fault until somebody notices it. Mean time to restore: the time until the service works again. Better alerts shorten the first; practised, safe mitigation steps shorten the second.

### OpenTelemetry (OTel) and the Collector
The vendor-neutral standard for producing and transporting traces, metrics and logs: an API, SDKs, instrumentation libraries and the protocol OTLP. The Collector is a separate process between services and backends that receives, scrubs, samples and exports telemetry, so these things change without redeploying applications.

### Profiler (tracing and sampling)
A tool that measures where a running program spends its time or memory. A tracing profiler (`cProfile`) records every function call: exact counts, but it slows the program. A sampling profiler (`py-spy`, `profiling.sampling`) looks at the call stack many times per second from outside: almost no overhead, so it can be used in production.

### Prometheus and PromQL
Prometheus is an open-source metrics system that fetches (*scrapes*) numeric time series from each service's `/metrics` page. PromQL is its query language; the typical query takes the rate of counters, sums over instances and then calculates a percentile from histogram buckets.

### Rolling aggregate
A count, sum or average over the last N minutes. Usually built from one small counter per minute that are added when read; store sum and count, because averages can't be added.

### Single-flight (request coalescing)
When many requests need the same missing cache entry, only one rebuilds it and the others wait for that result, or get the stale value meanwhile. The standard cure for a cache stampede.

### Utilisation, saturation and the knee
Utilisation is the busy share of a resource; saturation is work waiting for it. With random arrivals the waiting time grows like 1 ÷ (1 − utilisation), so latency bends sharply upwards well before 100 %. That bend is the knee, and it is why you plan for 60–70 % at peak.

### Wide event
One structured record per request that carries every field you may later want to filter or group by (merchant, version, region, cache state, duration, result). It lets you answer questions nobody prepared, which pre-aggregated counters can't.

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

### Character error rate (CER)
A quality measure for text recognition: the number of inserted, deleted and replaced characters needed to correct the result, divided by the length of the true text.

### Context window
The maximum number of tokens that a language model can process in one call, input and output together. The model has no other memory, so everything it should know must be inside.

### Intersection over union (IoU)
A quality measure for detected boxes in an image: the area shared by the found and the true box, divided by the area that both cover together. 1.0 is a perfect match.

### Model cascade
A cheap model answers first, and only answers with a low confidence go to a stronger model or to a person. It lowers the cost if the confidence really separates right from wrong answers, which must be checked on labelled data.

### Optical character recognition (OCR)
Turning a picture of text into characters. Engines such as Tesseract work best on clean printed text, and errors are measured as character error rate: the edits needed to correct the output, divided by the length of the true text.

### Recall@k (vector search)
The share of the k true nearest neighbours that an approximate index returns. It is measured against an exact search on the same data. It falls when the index looks at fewer candidates, and it depends strongly on the data.

### Reciprocal rank fusion (RRF)
A way to merge several ranked search results by position: each list gives a document `1 / (60 + rank)` points and the points are added. Used to combine keyword and vector search, whose scores have different scales.

### Repair turn
A second request to a language model that contains its invalid answer and the validation error, and asks for a correction. Repeating the identical request often gives the identical mistake; the changed request usually doesn't. One repair, then a fallback.

### Tool calling
A model answers with the name of a function and JSON arguments instead of text; the application decides whether to run it and sends the result back. The caller is untrusted, so authorization, validation and limits belong in the tool, not in the prompt.

## Payments and Swiss finance

### 3-D Secure (3DS)
A protocol with which the issuer authenticates the cardholder before an online card payment, silently from risk data or with a challenge in the banking app. If an authenticated payment is fraudulent, the loss generally moves from the merchant to the issuer.

### Authorization, clearing and settlement
The three phases of a card payment. Authorization asks the issuer in real time and creates a hold; clearing exchanges the final records in a batch; settlement moves the money between banks, usually days later. Authorized is therefore not the same as paid.

### Banker's rounding (HALF_EVEN)
Rounding an exact half to the even neighbour: 0.125 becomes 0.12 and 0.135 becomes 0.14. Over many amounts the ups and downs cancel, while HALF_UP adds a small amount every time. Which rule applies is a business or contract decision.

### Batch booking
One entry on a bank statement that stands for several transactions. In a camt.053 it is one `Ntry` with several `TxDtls`. Reconciliation must match the single transactions, or many payments disappear behind one sum.

### BYOK and HYOK
Two models for encryption keys in the cloud. With BYOK (bring your own key) the customer imports a key into the provider's key service, which then uses it. With HYOK (hold your own key) the key stays in the customer's own hardware, so the provider cannot decrypt without it.

### camt.053
The ISO 20022 end-of-day bank statement. It lists the booked entries of an account with their references and is the usual input for reconciliation. camt.054 adds the details of batch bookings.

### Capture (card payment)
The merchant's request to collect an authorized amount, completely or partly. In shops it usually happens automatically; in e-commerce it is often sent when the goods are shipped. The captured total must never exceed the authorized total.

### Client-identifying data (CID)
All data that reveals who a bank's client is, including the fact that somebody is a client. Swiss banking secrecy makes its disclosure a criminal offence. It must stay out of logs, tickets and test systems.

### EMV cryptogram (ARQC)
A code that the chip of a card calculates for each payment with a secret key that only the issuer also knows. It covers the amount, a random number from the terminal and a counter. A copied code is useless for another payment, which defeats card cloning.

### Interchange
The fee that the acquirer pays to the issuer for each card payment. Together with scheme fees and the acquirer's markup it forms the merchant discount rate, the total price for the merchant.

### ISO 20022
The international standard for financial messages, usually in XML. Messages named pain go from customer to bank, pacs between banks, and camt from bank to customer. In Switzerland the Swiss Payment Standards by SIX define the exact rules.

### ISO 8583
The message format of card networks: a message type (MTI), a bitmap that says which fields are present, and numbered fields for amount, currency, trace number and response code. Every acquirer uses its own dialect.

### Issuer and acquirer
The issuer is the bank that gave the cardholder the card; it approves or declines each payment. The acquirer is the bank or company with the contract with the merchant; it sends the merchant's transactions into the card network and pays the merchant. The card scheme connects the two.

### Largest-remainder method
A way to split an amount into parts without losing a unit. Round every ideal share down, then give the units that are left, one each, to the parts with the largest remainders. The parts always sum to the total, and each differs from its ideal share by less than one unit.

### Operational resilience
The ability of a firm to keep its critical functions running during a severe disruption. FINMA expects banks to define critical functions, set a tolerance for disruption and test it. In engineering terms: service objectives, recovery targets and evidenced drills.

### Orphaned hold
A block on a customer's card that no payment of our system claims, for example because the acquirer approved and the answer was lost. The customer can't use the money although nothing was bought. A timeout reversal releases it.

### PAN and BIN
The PAN (primary account number) is the long number on a card. Its first six or eight digits are the BIN (bank identification number), which tells the network which issuer to ask. A full PAN must never appear in logs.

### QR-bill and QR-IBAN
The QR-bill is the Swiss payment slip with a QR code. A QR-IBAN is a special account number (institution ID 30000 to 31999) that must be used with a 27-digit QR reference, so that the biller can match each payment automatically.

### Reconciliation (payments)
The comparison of independent records of the same money: your ledger, the acquirer's settlement report and the bank statement. Each difference, called a break, must be explained by a cause such as a missing transaction, a different amount or the cut-off time.

### RTGS (real-time gross settlement)
A settlement method that moves the full amount of each payment immediately and finally. It leaves no credit risk between banks but needs enough balance at every moment. The alternative is netting, which moves only the difference at the end of a period.

### Settlement cut-off
The time of day at which an acquirer closes the batch of the day. Sales after it appear in the next settlement report, so a reconciler must class them as a timing difference and check again tomorrow.

### SIC (Swiss Interbank Clearing)
The system in which Swiss banks settle payments in francs, one by one and finally, on accounts at the Swiss National Bank. SIX operates it. Since August 2024 it also offers instant payments around the clock.

### Timeout reversal
A message that undoes an authorization whose response never arrived. It identifies the original by its trace number and is repeated until it is confirmed. It is idempotent: without an original, or the second time, it changes nothing.

### Unknown outcome
The state of an operation whose answer was lost, for example a payment authorization that timed out. It may or may not have been executed. It must be stored as its own state and resolved with a status inquiry, a retry with the same idempotency key, or a reversal, never treated as a failure.

### Void, refund and chargeback
A void cancels a card payment before clearing and releases the hold. A refund is a new transaction that returns money after settlement. A chargeback is forced by the issuer, usually after the cardholder disputes the payment.

## Money, banking and accounting

### Accounting invariant
A statement about the books that must be true at every observable moment, such as "debits equal credits per transaction and currency". Each one belongs in the strongest place that can see its data: a type, a constraint, a database transaction or, for comparisons with outside data, a scheduled job. See G14.12.

### Accounting period close
The moment after which no new transaction may be dated into a month, quarter or year, because its results have been reported. Later corrections are booked in the current period and point to the original.

### Accrual accounting
Recording income when it is earned and costs when they are used, whether or not money has moved. It creates claims and debts for the time between, such as accrued income, accrued expenses and prepaid items. It is the reason why profit and cash flow differ.

### Ageing report
A list of open items grouped by the time since their first entry. On accounts that should return to zero, the age of an item says more than its amount. See G14.13.

### Appropriateness and suitability
Two checks before investment services. Appropriateness asks whether the client understands the instrument. Suitability also asks whether it fits the client's finances and goals. In Switzerland the Financial Services Act prescribes which one is needed.

### Asset, liability, equity
An asset is something a party controls that brings a benefit, for example money, a machine or a claim. A liability is an obligation that somebody else can demand. Equity is what remains when liabilities are subtracted from assets, so assets always equal liabilities plus equity. The same account balance is an asset for the customer and a liability for the bank.

### Assignment of a business line (cesión)
The transfer of assets, liabilities and contracts from one legal entity to another by contract. For customers the debtor or creditor changes while balance and terms stay the same. Nequi moved from Bancolombia to its own financing company in this way on 1 September 2026. Software needs the legal entity with a validity date for each account.

### ATL (apoyo transitorio de liquidez)
The emergency loan of Colombia's central bank as lender of last resort. It is meant for a credit institution that is solvent and can't find money in the market. It needs endorsed securities or loans as collateral and costs more than the normal overnight window.

### Audit trail
The unbroken chain of records from a number in a report back to the event that caused it, and forward again: source, actor, approval, rule version, times. It is part of the data and is written together with the posting. Application logs aren't an audit trail. See G14.9.

### Bank capital (equity)
Assets minus debts: the owners' money that absorbs losses first. It is a difference and not a stock of cash, so a bank can lose all its capital while its reserves don't change. Borrowing adds liquidity but never capital. See G1.6.

### Basis point (bp)
One hundredth of a percent, so 100 basis points are 1%. Payment companies use it for take rates: 17 basis points mean 0.17 per 100 of volume.

### Bearer instrument
An object whose value can be used by whoever holds it, without a register of owners. Banknotes and coins are the common example. The payment is final at handover, and a lost instrument can't be blocked.

### Billón
In Spanish a million millions, 10 to the power of 12. In US English this is a trillion. Colombian reports give large amounts in *billones de pesos*, so a wrong translation is a factor of 1,000.

### Bitemporal data
Data with two independent times: when a fact counts in the real world, and when the system learned it. A ledger needs both to answer "what was the balance on 31 December, as we knew it on 1 January?". See G14.9.

### Breakage
The part of a prepaid balance, gift card or loyalty programme that customers will never use. It is estimated, for points as one minus the ultimate redemption rate, and accounting and unclaimed-money rules decide whether and when it may become income. (G11.5, G11.6)

### Business date
The day on which a bank is booking now. The bank switches it when it closes a day, not at midnight, and nightly jobs take it as a parameter instead of reading the server clock. See G16.2.

### Business-day convention
The contract's rule for a date that falls on a day on which the settlement system is closed. Following takes the next business day, preceding the one before. Modified following takes the next one unless it lies in another month.

### Cash concentration (sweeping, zero balancing)
A bank service that moves balances from several accounts of a company or group to one header account, usually every evening. Between different group companies each move is a loan. Notional pooling is the alternative without moving money. See G16.9.

### Cash discount (Skonto)
A price reduction for paying an invoice early, for example 2% within 10 days. When a customer uses it, the seller's income and the VAT on it both fall. A receivables program must check rate and date before it closes the invoice.

### Central counterparty (CCP)
A clearing house that steps between the buyer and the seller of a trade and becomes the counterparty of both (novation). It nets the positions of each member and protects itself with margin and a default fund. It removes many small risks and concentrates them in one supervised institution.

### Central securities depository (CSD)
The institution that keeps the top-level register of securities and moves them from one participant's account to another, usually at the same moment as the money (delivery versus payment). SIX SIS has this role in Switzerland. Below it, custodians and brokers keep their own registers, which must be reconciled with it.

### Central-bank reserves
The balances that commercial banks hold in accounts at the central bank; in Switzerland they are called sight deposits at the SNB. Banks use them to settle with each other. Only transactions with the central bank, with the state's account there or in cash change their total. Don't confuse them with capital, provisions or the reserve that an acquirer keeps from a merchant. See G1.4 and G1.6.

### Certified bank rate and usury ceiling (IBC, tasa de usura)
The *interés bancario corriente* is the average rate that Colombian lenders really charged for a kind of credit, certified by the financial supervisor for a period. The maximum legal rate is one and a half times this value. Fees kept by the lender count as interest. Don't confuse it with the IBC of the payroll, the base for social security contributions.

### Chart of accounts
The agreed list of all accounts in a ledger. Each account has a code, a type (asset, liability, equity, income or expense) and one sentence that says what its balance means. It gives meaning to numbers that already balance.

### Cohort (vintage)
All customers, sales or loans that started in the same period, followed over time. Losses are measured by cohort because they arrive months later; dividing this month's losses by this month's volume hides them while a company grows. (G20.1)

### Compensation account (cuenta de compensación)
An account of a Colombian resident at a bank abroad, registered at the central bank, which may be used for operations that must pass through the exchange market. The holder reports its movements every month.

### Core banking system (core)
The bank's official record of its contracts with customers and of every change in the balances under them. Its four objects are customer, product (with versions), account and posting. Unlike a plain ledger, it also decides whether the contract allows a movement. See G16.1.

### Credit conversion factor (CCF)
The share of an unused credit limit that a bank expects to be drawn before a customer defaults. Exposure at default = balance + CCF × unused limit. It explains why an open limit needs capital and a provision although it isn't an asset. (G11.4)

### Cut-off of knowledge
The booking time up to which entries are included in a report, in addition to the end of the period. With both dates fixed, a report can be reproduced exactly although later entries for the same period have arrived.

### Data lineage
The recorded path of data from its origin through each transformation to its use. Followed upstream it explains a number, followed downstream it shows what a change breaks and where a person's data must be deleted. It exists per column (design) and per execution (run).

### Data reconciliation
The comparison of a copy of data with its source, with an explanation for every difference. It asks whether the copy is complete, accurate and timely. It differs from reconciling with a bank statement, because a copy isn't an independent witness: a perfect copy of a wrong row is still wrong.

### Day-count convention
The rule that turns two dates into a fraction of a year for an interest calculation. ACT/360 counts real days and divides by 360, 30E/360 gives every month 30 days. The same loan yields different amounts under different conventions, so the convention belongs in the contract and in the data model.

### Days past due (DPD)
The number of days since the due date of the oldest loan instalment that isn't fully paid. It drives reminders, provisions and the definition of default. It should be calculated from schedule and payments, because late or corrected payments make it jump. See G16.5.

### Debit and credit
The two columns of an accounting entry. Debit is the left column and names where value went; credit is the right column and names where it came from. Assets and expenses grow with debit; liabilities, equity and income grow with credit. A bank "credits" a customer because the account is a debt in the bank's own books.

### Deferred income
Money received for a service that hasn't been delivered yet. It is a liability, because the company owes the service or the money back. It becomes revenue step by step as the service is delivered.

### Deposit side and loan side of the margin
A way to split a bank's interest margin with an inner price for money, here roughly the policy rate. The deposit side earns policy rate minus funding cost, the loan side asset yield minus policy rate. At a high rate most of the margin comes from cheap deposits, at a rate of zero from the loans.

### Detection time
The time from a wrong movement of money to the first person who knows about it. It is the sum of the wait for the witness (for example the bank statement), the run of the reconciliation, and the wait until somebody looks.

### Double leverage
A parent company finances its shares in a subsidiary partly with debt. The same equity then has to absorb losses in two places. It is the core of the Swiss debate on the capital of large banks after Credit Suisse.

### Dunning
The process of collecting an overdue payment with repeated charges, messages and finally a limit to the service. In subscriptions its plan depends on the reason of the refusal.

### Effective annual rate (EAR)
The growth of an amount over one full year after all compounding. A nominal 24% compounded monthly is 26.82% effective. To turn an effective rate into a monthly one, take the twelfth root of (1 + rate); dividing by twelve overcharges.

### Electronic invoice code (CUFE)
*Código Único de Factura Electrónica*, a hash over the main fields of a Colombian electronic invoice. It identifies the invoice at the tax office DIAN, which validates it before the customer receives it. Credit notes refer to it.

### End of day (EOD, close of business)
The work that applies the passing of a day to all accounts: completeness checks, interest accrual, interest payment and fees at period ends, loans, controls, export to the general ledger, statements. Each step must be repeatable without booking twice. See G16.2.

### Establecimiento de crédito (Colombian credit institution)
An institution that collects money from the public and lends it out. There are four kinds: banks, financing companies, finance corporations and financial cooperatives. Only they may use deposits for their own loans.

### Evidence thread
The unbroken chain of records that connects one payment from the customer's click to the last figure in which it is counted: request, decision, partner's answer, ledger transaction, bank line, payout, report. Each record names the one before it. An auditor follows the thread in both directions, and a missing link is a finding even if all amounts are right.

### Exchange market with mandatory channel (mercado cambiario)
In Colombia the authorised intermediaries and the registered accounts abroad through which certain operations must pass, for example trade in goods, foreign loans, investments and derivatives. Each operation carries a purpose code. Services, travel and family support are free.

### Expected credit loss (ECL)
The average loss a lender expects on a loan: probability of default × loss given default × exposure at default. Under IFRS 9 it is booked as an expense from the first day, for twelve months or, once the risk has clearly increased, for the whole remaining life. Booking it moves no money.

### Expected loss
The average yearly loss from credit risk: probability of default × exposure at default × loss given default. It belongs into the price. Rare, larger losses are covered by capital.

### Fiat money
Money that its issuer doesn't promise to exchange for a commodity such as gold. A banknote is fiat money and still a liability of the central bank, issued against assets on its balance sheet. The limit on its quantity is institutional: a mandate for stable prices and an independent central bank. See G1.2 and G1.4.

### Fogafín
Colombia's deposit insurer for banks, financing companies, finance corporations and SEDPE. It covers up to 50 million pesos per person and institution and is financed by premiums of the institutions. It also takes part in the orderly closing or transfer of failed institutions. Cooperatives have their own fund, Fogacoop.

### Form 10-K, 10-Q and 8-K
Reports that companies listed in the USA file with the securities regulator SEC. The 10-K is annual, audited and contains the risk factors. The 10-Q is quarterly and unaudited, and the 8-K reports an important event. All are free in the database EDGAR.

### Forward rate (currency)
A price fixed today for exchanging two currencies on a later date. It follows from the spot rate and the interest difference between the two currencies, so the currency with the higher interest rate is cheaper in the forward. It isn't a forecast.

### FX position
The amount of a currency that a company has more (long) or less (short) than it owes. In a multi-currency ledger it is the balance of a position account, which stands between the two halves of each conversion.

### Golden data
A small, fixed set of test events with results that were calculated in advance. A correct program must reproduce the results exactly. In a ledger project it is a list of transactions with the expected trial balances.

### Grace period (credit card)
The time between a card purchase and the due date in which no interest is charged, on condition that the full statement balance is paid by the due date. If it isn't paid in full, the contract and the law decide from which day and on which purchases interest runs. Cash advances normally have none. (G11.4)

### Haircut
The part of a collateral's value that a lender ignores as a safety margin. With a haircut of 2%, bonds worth 100 support a loan of 98. If lenders raise haircuts in a crisis, borrowers lose funding although nobody has cancelled a loan.

### Hash chain (seal)
A series of fingerprints in which each one covers new records and the fingerprint before it. A later change of any record breaks all following fingerprints. Against an administrator, who can recompute the chain, it helps only if the newest fingerprint is also kept outside their reach (an anchor).

### Herfindahl-Hirschman index (HHI)
A measure of market concentration: the sum of the squared market shares in percent. A monopoly has 10,000, ten equal companies have 1,000. The result depends on whether companies of one group are counted together.

### Herstatt risk
The risk in a currency exchange that one side pays its currency and never receives the other one. It is named after a German bank closed in June 1974 after it had received marks and before it had paid dollars. Payment versus payment (PvP) removes it by linking both transfers.

### Illegal deposit-taking (captación masiva y habitual)
In Colombia the collection of repayable money from the public without a licence. The legal test counts debts to more than 20 persons or more than 50 obligations without goods or services in return, and in addition asks for more than half of the net assets or an offer to unknown people. It is a crime, and a public agent can take over the company.

### Industrial bank (USA)
A special bank charter of a few US states, for example Utah. Such a bank can take insured deposits and lend, and its parent may be a commercial company. Block uses one, Square Financial Services, for its loans.

### Input tax
The value-added tax that a company has paid to its suppliers. In most VAT systems it may subtract this from the VAT it has collected, so it is a claim on the tax office. See G14.10.

### Intraday liquidity
The money a bank needs during the day to send each payment on time. It is measured by the deepest point of the day's running balance, not by the sum of the day. See G16.6.

### Involuntary churn
The share of subscribers who are lost because a payment failed and not because they decided to leave. It is measured separately from voluntary churn, since better recovery helps against the first and a better product against the second.

### Journal export
A dated file with all ledger transactions that were committed since the last export, with counts, control sums and a hash. An independent party can rebuild the balances from the files, and can notice if an old entry was changed.

### Lender of last resort
The role of a central bank when it lends to a bank that is solvent but can no longer find money on the market. The loan is given against good collateral, so a bank must prepare that collateral before the crisis. It helps against a lack of liquidity, not against losses.

### Letter of credit (L/C)
A bank's promise to pay a seller when the seller presents exactly the agreed documents in time. The bank examines papers, not goods. It replaces trust in the buyer with trust in a bank.

### Liquidity coverage ratio (LCR)
A Basel rule for banks: high-quality liquid assets must be at least equal to the net cash outflow assumed for 30 days of stress. The outflow rates are fixed per kind of funding, for example 5% of stable insured retail deposits and 100% of deposits from other financial firms. A real run can be faster than the rule assumes.

### Lombard loan
A loan secured by a portfolio of securities. The bank gives each security a lending value, for example 50% of its price. If prices fall and the limit drops below the loan, the bank demands money or more securities (margin call) and otherwise sells.

### Look-through deposit insurance
A rule by which a deposit insurer doesn't count a wallet company as one depositor of a bank, but counts each customer whose money lies in the common account. In Colombia Fogafín applies it to SEDPE, up to COP 50 million per customer deposit. It works only if the wallet company delivers the data on who owns what.

### Memo balance (shadow balance)
A working copy of an account balance that is changed during the day by cards and transfers, while the official posting happens later, typically at night. After the night run both must agree. See G16.3.

### Migration posting
A normal, balanced ledger transaction that moves balances from old accounts to new ones when the chart of accounts or a posting rule changes. It has a key and an approval, and no historical entry is changed.

### Minor unit
The smallest unit in which a currency is normally recorded, such as the cent. ISO 4217 lists the number of decimals: two for the Swiss franc, none for the yen, three for the Kuwaiti dinar. Storing amounts as whole minor units avoids binary rounding errors, but the number of decimals must come from reference data.

### Mirror accounts
Two accounts in the ledgers of two companies that show the same debt, once as a liability and once as an asset. An acquirer's "payable to the aggregator" and the aggregator's "receivable from the acquirer" are a pair. They must be equal, apart from messages on the way. In a group's consolidated statement both are eliminated.

### Monetary base
The narrowest measure of money: banknotes in circulation plus the banks' reserves at the central bank. When the public wants more cash, notes rise and reserves fall, and the monetary base stays the same. See G1.4.

### Net interest margin (NIM)
The interest a bank receives minus the interest it pays, divided by its average assets (some banks divide by interest-earning assets only). It pays for customer service, credit risk and the risk of lending long while borrowing short. Check the denominator before comparing two banks.

### Net revenue (payment companies)
Usually the fees that remain after passing on interchange, scheme fees and similar costs. Accounting standards don't define it, so each company chooses what it subtracts. Compare the definitions in the notes of the reports before comparing the numbers.

### Net stable funding ratio (NSFR)
A Basel ratio that compares funding expected to stay for a year with assets that need to be financed for a year. It must be at least 100%. It completes the liquidity coverage ratio (LCR), which looks at 30 days.

### Payroll-deducted loan (libranza)
A Colombian loan whose instalments the employer or pension fund deducts from the salary and pays to the lender. The deductions may not exceed half of the net salary. The credit risk of the customer falls, and the risk that the employer doesn't pass on the money appears.

### Point-in-time recovery (PITR)
Restoring a database to a chosen moment by loading a full copy and replaying the archived log up to that moment. It helps against wrong commands, which replicas copy faithfully. For a payment system the restored state is only the start: the hours after it must be rebuilt from banks, partners and the own event journal.

### Posting rule
The definition of which accounts a kind of event may debit and which it may credit. It stops entries that balance but make no sense, for example a chargeback that debits the company's own bank account. Rules are data, with a history, and are reviewed by finance.

### Principal and agent (revenue)
The test that decides whether revenue is shown gross or net. A principal controls the service before it reaches the customer and reports the full price as revenue; an agent arranges somebody else's service and reports only its own fee. Two payment companies with the same sale, cash and profit can therefore report very different revenue.

### Principal risk
The risk of losing the full value of an exchange because one side delivers and the other doesn't. The remedy is a mechanism that moves both legs or none, such as payment-versus-payment.

### Proration
The division of a price by time when something changes inside a billing period. The unused days of the old plan are credited and the same days of the new plan are charged. One part is calculated and the other found by subtraction, so that no cent is lost.

### Real value unit (UVR)
A Colombian unit of account whose value in pesos follows consumer prices every day. Many housing loans are written in it. The debt in units falls with each repayment, while the debt in pesos can rise.

### Register of electronic invoices as securities (RADIAN)
The register of the Colombian tax office for electronic invoices that circulate as securities. It records acceptance, endorsements and payment, so that an invoice can't be sold twice there. It moves no money.

### Repo (repurchase agreement)
A sale of a security with the promise to buy it back at a fixed date and price; in effect a loan with collateral. Central banks use repos to add reserves to the banking system or to absorb them. See G1.7.

### Reserve requirement (encaje)
A share of its customers' deposits that a credit institution must hold as cash or in its account at the central bank. In Colombia it is 7% of demand deposits and 2.5% of term deposits under 18 months, measured as an average over two weeks. It is a test on a balance, not a separate blocked account.

### Retrocession
A payment from a product provider, such as a fund company, to the bank that sold its product. In Switzerland it belongs in principle to the client, unless the client was informed and gave it up.

### Revaluation (foreign currency)
Translating open claims, debts and money in a foreign currency again at the closing rate. The difference is an exchange gain or loss, although nothing was paid. Things bought at a fixed cost, such as a machine, keep the rate of the purchase day.

### Reversing entry
A posting that is the exact mirror of an earlier one: same accounts and amounts, sides exchanged. It cancels a wrong posting without deleting it. It isn't the same as a refund, which records a new, real event, or a card reversal, which is a message.

### Risk-weighted assets (RWA)
A bank's assets multiplied by weights for their risk, for example 0% for government bonds in the own currency and 100% for a loan to a company without rating. Minimum capital is a percentage of this sum. The weights make a company loan more expensive than a mortgage.

### Seigniorage
The income from issuing money. For a banknote, it is the return on the assets that the central bank bought when it issued the note, minus the cost of production and handling. It isn't the face value, because the note is a debt that can come back. See G1.4.

### Singleness of money
The property that one unit of a currency is worth one unit, whoever issued it: a franc at Bank A, a franc at Bank B and a banknote exchange at par. It results from supervision, settlement in central-bank money and deposit insurance. Private banknotes lost it in the past, and stablecoins can lose it when their market price leaves 1.00. See G1.2 and G1.3.

### Subledger and control account
A subledger is a detailed book that explains one line of the general ledger, for example one account per merchant. The control account is that one line. It must always equal the sum of its details, and nobody posts to it by hand.

### Suspense account
A temporary place for amounts whose right account isn't known yet, such as a bank credit without a usable reference. Each item needs an owner and an age, and the balance should return to zero.

### Systemically important bank
A bank whose failure would disturb payments and loans for a whole country. It needs more capital and an emergency plan. In Switzerland these are UBS, Zürcher Kantonalbank, the Raiffeisen group and PostFinance.

### Target minus posted
A way to post figures that depend on time, such as interest or provisions. The program computes the correct total as known today, subtracts what has already been posted, and books only the change. Rounding errors can't add up, and late or corrected entries repair themselves.

### Tax on account movements (GMF, cuatro por mil)
A Colombian tax of 4 per thousand on money that leaves a current, savings or deposit account. The institution collects it for the tax office DIAN, so in its books the tax is a liability and not income. A natural person has a monthly exemption of 350 UVT, which since December 2024 may be spread over several accounts.

### Tax register (RUT)
Colombia's *Registro Único Tributario*. It contains the tax number NIT, the activity code and the tax responsibilities of a person or company. For a payment company it decides which taxes are withheld from a merchant's payouts.

### Term deposit certificate (CDT)
In Colombia a *certificado de depósito a término*: money lent to a credit institution for a fixed term at an agreed rate. The institution doesn't redeem it early, but the holder can sell it, because it is a registered security.

### Tie-out
The proof that a total and its details agree, for example that "owed to merchants" in the general ledger equals the sum of all merchant accounts. It is a control that runs daily and before a period is closed.

### Transaction margin dollars
PayPal's own measure: net revenue minus transaction expense and minus transaction and credit losses. It shows what is left after the costs that come with each payment, before staff, development and marketing. It isn't defined by accounting standards.

### Trial balance
A list of all accounts with their balances, debit balances in one column and credit balances in the other. Equal totals show that every entry was balanced. They don't show that the entries are right: a wrong account, a missing event or a duplicate leaves the totals equal.

### Two-tier monetary system
The structure of modern money. The central bank owes banknotes to the public and reserves to the banks; commercial banks owe deposits to their customers. A payment between customers of two banks changes both ledgers of the banks and is settled in the ledger of the central bank. See G1.2.

### Unassigned receipts
An account for money that has arrived and whose purpose or owner isn't known yet. It is a liability, because the money belongs to somebody else until proven otherwise. Each item needs an owner and an age, and the account should be looked at before reminders are sent.

### Value date
The day from which an amount counts for interest. It can differ from the booking date, the day on which the entry is written. If the payer's value date is earlier than the payee's, the banks in between have the use of the money.

### Withholding tax
Tax that the payer of an amount must keep back and pass to the state, as an advance on the recipient's own tax. For the payer it is a debt to the tax office, neither income nor cost. The recipient needs a certificate to claim it. See G14.10.

## Payment systems and financial engineering

### Acceptance (payment order)
The moment when all checks of a payment order are positive and nobody may reject it any more. Before it, reservations are released if something fails. After it, the order must be completed, even if it is late. It is a status, and the settlement is a separate event.

### Account updater
A service of a card scheme through which issuers report new card numbers, new expiry dates and closed accounts, and merchants or their providers update stored cards. It moves information only, never money.

### Acquirer reference number (ARN)
A 23-digit number that the acquirer gives to a sale or refund when it is presented for clearing. It doesn't exist at authorisation. Disputes and searches for refunds use it. See G9.4.

### Advance crediting
The receiving bank credits its customer before it has received the money from the paying bank. The customer sees an instant payment, and the bank carries a short credit risk until settlement. UBS describes this for TWINT payments between people.

### Advice (card message)
A message that states a fact, such as "this was approved" or "this was reversed". Unlike a request it can't be refused, only confirmed, and the sender stores and repeats it until the confirmation arrives (store and forward). See G9.1 and G9.6.

### Affiliate licence
A licence with which a bank issues or accepts cards of a scheme under the membership of a principal member. The bank keeps the responsibility towards its customers. In Switzerland SIX offers it to banks that issue debit cards.

### Agent float (mobile money)
Electronic money that an agent has bought in advance and sells to customers for notes. A cash-in lowers the float and raises the notes in the drawer by the same amount. If one of the two stocks runs out, the agent can't serve customers until it is rebalanced.

### Aggregator (agregador)
In Colombia a service provider of an acquirer that signs up shops, gives them technology and collects their sales money in their name. The acquirer stays responsible to the payment system. The global term is payment facilitator.

### Aggregator (open banking)
A company that connects to many banks and offers their account data and payment initiation to other companies through one interface. Its costs are mostly fixed per bank, so it depends on volume. Not to be confused with a payment aggregator, which collects card sales for merchants.

### Agreement on due diligence of the banks (CDB, VSB)
Self-regulation of the Swiss Bankers Association on identifying customers and beneficial owners, recognised by FINMA as a minimum standard. The version CDB 27 replaces CDB 20 on 1 January 2027.

### App switch
A jump from a web page or app into another app on the same phone, with data such as a payment id, and back. It replaces scanning a code when the shop and the payment app are on one screen. The user's return is not a proof of payment.

### Approval rate (authorisation rate)
The share of authorisation requests that issuers approve. The number depends on its unit: first attempts, all attempts or orders. A change of the total can come from another mix of customers, so it is read by segment.

### Asset freeze
A sanction under which whoever holds property of a listed person must block it and may not make money available to them. In the books of a payment company the balance stays a liability to that person, but in a separate account that no normal payout can use.

### Authorisation hold
A reservation of a part of a balance for a named purpose until a given time. No debt changes, so it is not a ledger entry. It ends when the final amount is booked, when it is released, or when it expires.

### Authorised push payment fraud (APP fraud)
Fraud in which the real account holder orders a transfer because a criminal has deceived them. Strong authentication doesn't stop it, since the customer approves personally. Countries differ on who carries the loss: the customer, the payer's bank, or both banks.

### Automated clearing house (ACH)
An operator that collects payment files from banks, sorts them by receiving bank and calculates what the banks owe each other. It is cheap and works in cycles on business days. In American texts "the ACH" is the specific network whose rules Nacha writes.

### Available balance
The amount a customer may still spend: the actual (booked) balance minus active holds, plus any agreed overdraft. The actual balance is what the bank owes by its books. The names differ between companies.

### Bank Master (Switzerland)
The public list of Swiss institution numbers (IID), published by SIX as a file and an interface. It shows name, address, BIC and whether an institution accepts normal and instant customer payments. Software looks up the number in positions 5 to 9 of the IBAN.

### Banking as a service (BaaS)
A model in which a licensed institution lets other companies offer accounts, cards or payments under their own brand, often through a platform in the middle. The work is divided, but the responsibility towards supervisor and scheme stays with the licence holder.

### Banking correspondent (corresponsal bancario)
A third party, usually a shop, that offers services of a Colombian bank in the bank's name and under its responsibility. The bank credits a deposit at once, and the shop owes the bank the notes. An operating limit, the *cupo*, controls this debt. Not the same as a correspondent bank.

### Banking secrecy (Switzerland)
Article 47 of the Banking Act. Employees, organs and agents of banks and fintech licence holders may not reveal client relations. It also protects companies, it punishes negligence, and it doesn't end with the job.

### Below-the-line testing
A check of a monitoring rule from the other side. Analysts examine a sample of behaviour that stayed just under the limit, as if the rule had fired. If they find real cases, the limit is too high.

### Beneficial owner
The human being who in the end owns or controls a customer that is a company. Ownership counts from a percentage set by law, at most 25% in the FATF standard. Control must be checked as well, because a small multiplied share can hide a decisive vote.

### Bilateral fee (TWINT)
The part of the merchant's fee that an acquirer passes to the customer's bank for a TWINT payment. Each bank and each acquirer agree on it between themselves. TWINT's conditions name a typical range of 0% to 2%; the actual rates aren't public. It has the place that interchange has with cards.

### Bilateral scheme (esquema bilateral)
An arrangement in which two institutions clear and settle payments between themselves without a payment system operator. In Colombia it is legal, because a payment system starts at three participants. Since Decree 1069 of 2025 such schemes must manage their risks and report to the supervisor.

### Billing information (QR-bill)
A coded line in the Swiss QR Code with data for the payer's bookkeeping: invoice number, date, VAT and payment conditions. It starts with `//S1` in the only published syntax. Banks never send it with the payment.

### BIN sponsor (sponsor bank)
A scheme member that issues cards for another company's programme. It lends its licence, its card number range and its settlement account, and stays responsible to the scheme, to the cardholder and to its supervisor.

### bLink
The open-banking platform of SIX in Switzerland. Banks offer account data and take payment orders there, and software companies or other banks use them with the customer's consent. Participation is voluntary, so data and depth of history differ per bank. A submitted payment must still be approved by the customer in e-banking.

### Bre-B
Colombia's arrangement for instant payments, in full operation since 6 October 2025. Several competing payment systems are connected by common rules, a central key directory (DICE) and a settlement mechanism (MOL) of the central bank. It is a brand and a set of rules, not one central processor.

### Break (reconciliation)
A difference between two records of the same money that isn't explained yet. Each break gets a class, an owner and an age. It ends when it disappears by timing, when one side corrects its books, or when somebody accepts the loss.

### Break-glass access
Emergency access to production that is available at any time and never silent. It is personal, expires after a short time, raises an alarm, is recorded in a place that the user can't change, and is reviewed the next day.

### Buy now, pay later (BNPL)
A short loan for one purchase, granted at the checkout. The provider pays the merchant at once, minus a fee, and collects from the customer in parts, often without interest. In the EU and the UK, plans by third parties came under consumer-credit rules in 2026.

### Buyer protection
A promise of a payment company to give the buyer the money back if goods don't arrive or are clearly different from the description. As long as the seller's money is still on hold, the refund comes from there. After the payout it may cost the company its own money. It has its own periods and exclusions and is separate from a chargeback (K3.3).

### Canonical format
The one agreed internal shape into which data from all sources is translated. For payment files it typically contains the event, reference, signed amount in minor units, fee, currency, business date and the exact source line.

### Card data portability
The right and the technical procedure to move stored card data from one payment provider to another, usually directly between two companies that comply with PCI DSS. The contract clause decides whether a merchant can really change its provider.

### Card scheme
An organisation that lets issuers and acquirers who don't know each other pay each other under one brand. It writes the rules, routes authorisations, clears and settles, and decides disputes between its members. It doesn't issue cards, lend money or owe the merchant the payout.

### Card vault
A separate system that stores card numbers in encrypted form and gives out tokens in their place. It sits in its own network, together with the adapter that sends card numbers to the acquirer. All other systems work with tokens and so have far fewer duties under PCI DSS.

### Cardholder data environment (CDE)
The systems, people and processes that store, process or transmit card data. PCI DSS applies to it and to everything that is connected to it or could affect its security. Together this is the scope.

### Cardholder verification method (CVM)
The way a card payment checks that the right person is paying: online PIN, PIN checked by the chip, signature, verification on the phone, or none. The chip carries an ordered list, and the terminal uses the first method that fits.

### Cash voucher (recaudo)
A payment code that a customer pays in notes at a counter, for example of a postal payment operator. The operator collects for the shop or its provider and owes the money until it transfers it. The result can come days after the order.

### CENIT (Compensación Electrónica Nacional Interbancaria)
The automated clearing house run by Colombia's central bank. It nets batch transfers in five cycles per business day and settles them on accounts at the central bank. Its typical traffic is payments of the State and social security.

### Central-bank digital currency (CBDC)
A digital debt of the central bank in the national unit, beyond today's reserve accounts. A retail CBDC is for the public, a wholesale CBDC for banks and markets. Moving a deposit into a retail CBDC drains reserves from the bank, which is why designs contain holding limits. See G1.3.

### Charge options (OUR, SHA, BEN)
They say who pays the banks in a cross-border transfer. With OUR the payer bears all charges, with SHA each side pays its own part, and with BEN the payee bears everything. The ISO 20022 codes are DEBT, SHAR and CRED.

### Check digit
One or two digits that are calculated from the other characters of an identifier. A program repeats the calculation and refuses a number with a typing error. A correct check digit doesn't prove that the account, card or company exists. R6 has the methods and the code.

### Circular
An instruction of an authority below a law and a decree or ordinance. FINMA circulars explain how the authority applies the law. In Colombia the central bank and the superintendencies issue circulars that bind their addressees. Always quote number, year and version, because circulars are re-issued.

### Clearing account
A temporary account for debts that are fixed and not yet settled, for example between two banks or with an acquirer. It must return to zero for each cycle or batch, not only in total, because opposite errors can cancel each other. See G14.13.

### Clearing and settlement mechanism (CSM)
The term of the European Payments Council for an operator that processes SEPA payments between participants, for example STEP2 or TIPS. Two banks need adherence to the same scheme and a common or connected CSM to reach each other.

### Clearing file
The file in which a payment company or acquirer claims its captured sales and refunds, one line per operation. A file number protects against repetition, and control totals against missing lines. Accepted plus rejected lines must equal the lines sent, because a rejected line is a claim that was never made.

### Clearing stop
One of three times at the end of the day in the Swiss SIC system after which a class of payments is no longer accepted: 17:00 for customer payments, 18:00 for payments between banks, 18:15 for everything (R12).

### Closed loop (payments)
A payment system in which one company serves both the payer and the payee. A payment is then a posting between two debts of the same company, without a card network or a second bank. It is cheap only if the payer's balance wasn't loaded with a card.

### Closed network (payments)
A payment network in which only the customers of the issuing institution can pay. A sale is one posting in that institution's books, so it is instant and cheap, but outsiders can't use the code. "Internal" describes one payment, "closed" describes who has access.

### Commercial agent exemption
An exception in European payment law for somebody who negotiates or concludes sales for another person and handles the money. It covers only agents who act for one side, the buyer or the seller. A marketplace that collects from buyers for sellers is therefore normally not covered.

### Compensation (saga)
A new business action that offsets an earlier step of a process that can't finish, such as selling back a currency that was bought. Unlike a rollback it is visible, it can cost money, and it can fail.

### Competition Commission (COMCO)
The Swiss competition authority, in German *Wettbewerbskommission* (WEKO). It applies the Cartel Act. In payments it is known for the settlements that limit interchange fees of Visa and Mastercard, because Switzerland has no act on interchange.

### Conditions of participation
The contract terms that the operator or manager of a payment system sets for its participants. The Swiss National Bank uses the conditions of SIC to make banks reachable for instant payments, where the Colombian central bank issues a public resolution.

### Confirmation (Colombian open finance)
The second step of the customer's consent under Decree 368 of 2026. The customer authorises the data recipient first. The data provider then shows the content of this authorisation and lets the customer approve or refuse before any data flow.

### Contribution margin (payments)
What one payment, merchant or customer leaves after all costs that it causes: passed-on fees, processing, losses and service. The sum of the contributions must pay the fixed costs. (G20.1)

### Control group (fraud)
A small random share of payments that would be blocked and is allowed on purpose, within strict limits. It is the way to learn how many blocked payments were good, because a blocked payment never shows its outcome.

### Coordination deduction (BVG)
The part of a salary that the Swiss second pension pillar ignores, because the first pillar already covers it: CHF 26,880 a year in 2027. Salary minus this deduction is the coordinated salary, on which the compulsory pension contributions are calculated. It changes with the maximum AHV pension.

### Correspondent bank
A bank that keeps an account for another bank, the respondent, and makes and receives payments for it. It gives the respondent access to a currency or a system in which it has no account of its own. A cross-border payment can pass through several of them.

### Corresponsal digital
In Colombia, a company whose web or mobile application offers the products of a supervised financial institution. The institution stays responsible, and its name and brand must be visible at all times. The rule comes from Decree 1297 of 2022.

### Country pack
The part of a payment platform that answers the questions of the core for one country, for example which deductions stand between a sale and the payout, or when the next payout day is. The core asks in its own words and contains no country name. Every pack must pass the same contract test (K3.5).

### Cover payment
A way to send a cross-border payment in which the customer information goes directly to the payee's bank, and a separate bank-to-bank payment moves the money through the correspondents. The payee's bank must match the two. In the serial method, information and money travel together from bank to bank.

### Creditor reference (SCOR, ISO 11649)
An international reference for an invoice: `RF`, two check digits, and up to 21 letters or digits. It travels with the payment and lets the biller match it to the invoice. On a Swiss QR-bill it goes with a normal IBAN, never with a QR-IBAN.

### Critical mass (network)
The share of users from which a network grows by itself. Below it users leave, because too few others take part, and bonuses only delay the end. It is a local number: many users in one town can be enough, while the same number spread over a country isn't.

### Crosswalk table
A table that ties together all identifiers of one business object in different systems or message formats. In payment translation it holds the short key that fits into the narrow format and the complete reference that doesn't, so nothing has to be cut.

### CUD (Sistema de Cuentas de Depósito)
The large-value payment system of Colombia's central bank. It keeps the deposit accounts of banks and other financial institutions and moves money between them in real time. Most Colombian payment systems settle there in the end.

### Cuota
One monthly part of a single credit card purchase in Colombia. The customer chooses the number at the till, and the issuer finances it. One cuota paid on time is usually free of interest, and more cuotas bear interest from the start. The shop is paid once.

### Cyclic redundancy check (CRC)
A checksum computed from all bytes of a message, stored at its end. It finds reading and transmission errors. It gives no protection against forgery, because everybody can compute it. EMVCo payment QR codes end with a CRC of four characters.

### De-risking
Ending or refusing business relations with whole groups of customers or countries in order to avoid risk and not to manage it. It is often rational for a single bank, and it can cut small countries and remittance companies off from the financial system.

### Decree 2555 of 2010
The collection of the Colombian government's financial rules. New decrees normally change its articles instead of standing alone. Low-value payments are in part 2, book 17, so the address of a rule looks like 2.17.3.1.2.

### Default guarantee (Ausfallgarantie)
A promise by a third party, usually a bank, to pay if a particular debtor doesn't. Four Swiss banks give such guarantees for the credit in the TWINT prepaid app. It is different from deposit insurance, which covers deposits at banks.

### Defensor del Consumidor Financiero
The ombudsman that every institution supervised by the Superintendencia Financiera must have. It examines complaints of customers free of charge and quickly. Its decision binds only if the parties accepted this in advance.

### Degraded mode
A planned way of working while a component is down: refuse, queue, decide with limits, let a stand-in decide, or continue without the component. It is chosen per operation before the incident, together with risk and compliance.

### Delayed notification method
A payment method whose result is known only minutes or days after the customer has left the checkout, such as a voucher, a bank transfer or a direct debit. The shop needs a waiting state with an end, and events from the provider.

### Deposit from the public (Publikumseinlage)
In Swiss law every liability of a company towards its customers, unless it is on a closed list of exceptions in the Banking Ordinance. Taking such deposits as a business needs a banking or fintech licence. The number of 20 depositors or any public advertising makes it a business.

### Difference list
A tool for moving a system to another country. Every part goes into one of four columns: stays, changes, disappears, appears. Ledger and unknown outcomes usually stay, tax rules disappear, and legal limits and proofs appear (K3.2).

### Direct debit mandate
The payer's permission that a named creditor may collect money from the payer's account and that the payer's bank may execute these collections. In SEPA Core the creditor keeps it; in other systems the payer's bank receives it first. Without a mandate a collection is unauthorised.

### DLT trading facility
A Swiss licence for a platform that trades securities on a distributed ledger and may also keep and settle them. In contrast to a stock exchange, it may admit private persons directly. FINMA gave the first licence in March 2025.

### DUKPT (derived unique key per transaction)
A method that gives each payment at a terminal its own encryption key. The terminal deletes the way back to earlier keys, and the acquirer's HSM recalculates each key from a base key and the key serial number. A stolen terminal doesn't reveal past PINs.

### Dynamic currency conversion (DCC)
An offer at a foreign terminal, cash machine or website to pay in the currency of the card instead of the local one. The merchant's side converts and earns the mark-up. The customer must have a free choice, and the default is the local currency.

### Dynamic linking
A rule for strong customer authentication: the proof of approval is tied to the exact amount and payee that the payer saw. If one of them changes afterwards, the proof is invalid.

### eBill
A Swiss service, operated by SIX, that puts an invoice into the customer's e-banking. The customer approves it once or with a standing rule, and the bank sends an ordinary credit transfer. It is an interface, not a rail: approved doesn't mean paid.

### Effectively once
The property of an outcome: the final balances are the same as if each intention had been executed exactly one time, although messages and programs may have run several times. It is built from a stored intent, a stable key, a receiver that remembers the key, an expiry time for the order, and reconciliation as evidence. Exactly-once *processing*, in contrast, exists only inside one commit.

### EFT/POS 2000 (ep2)
The Swiss technical standard for card terminals and their connection to acquirers, introduced in 2003 and maintained by the association Technical Cooperation ep2. One terminal can serve several acquirers, because all of them use the same interfaces for authorisation, submission and configuration. New terminals need an ep2 certificate.

### Electronic Banking Internet Communication Standard (EBICS)
A protocol for exchanging orders and files between customers and banks over the internet, used mainly in Germany, France, Switzerland and Austria. Beside the transport it carries typed orders and signatures that authorise them, also from several persons. The payment files inside are usually ISO 20022 messages.

### Embedded payments
Payment functions inside software whose main purpose is something else, such as a restaurant or booking system. The software company starts the payment and shows the result, and a payment provider processes it. The software company earns a share of the volume and, depending on the model, carries onboarding and losses.

### EMV kernel
The tested software in a terminal that leads the dialogue with a chip or a contactless card. For contactless, each scheme has its own kernel, and the entry point starts the right one. EMVCo's common kernel is called C-8.

### esisuisse
The Swiss deposit insurance, an association of the banks that the law demands. It covers CHF 100,000 per customer and bank. After a failure the other banks contribute, together at most 1.6% of all secured deposits. It doesn't cover holders of a fintech licence.

### Estatuto Orgánico del Sistema Financiero (EOSF)
The basic statute of the Colombian financial system, Decree 663 of 1993. Although it is called a decree, it has the rank of a law. It defines the kinds of financial institution, the government's tools of intervention and the powers of the supervisor.

### ETL and ELT
Two orders of loading data. ETL (extract, transform, load) converts data before storing it. ELT (extract, load, transform) stores the original first and converts it afterwards, so that a corrected rule can run again over the same originals. Data that may not be stored, such as card numbers, must be replaced before either load.

### euroSIC
The payment system for euros between banks in Switzerland, operated by SIX. It settles payment by payment in commercial-bank money, on accounts behind which stands the Swiss Euro Clearing Bank (SECB) in Frankfurt. Its last clearing day is 31 December 2027.

### Event journal (payments)
An append-only copy of every accepted event, kept in another system and account than the ledger. After a disaster it is the only witness of transfers between the company's own customers, which no bank has seen.

### Exchange market intermediary (IMC)
*Intermediario del mercado cambiario*: an institution that may carry out exchange operations in Colombia under the central bank's Resolución Externa 1 of 2018. The list contains banks, financing companies, brokers, the specialised SICSFE and also the SEDPE. A foreign transfer company needs one of them to pay out in Colombia (C6.7, K3.4).

### Exit plan
A tested description of how a function moves away from a supplier, for the friendly case and for the case in which the supplier is suddenly gone. It names trigger, target, data, keys, steps with durations and budget. The most common gap: the steps take longer than the notice period.

### Extended Liquidity Facility (ELF)
A lending facility of the Swiss National Bank, planned from the beginning of 2027. All banks in Switzerland can prepare mortgages or securities as collateral and draw up to a limit without a separate application. It includes the older emergency liquidity assistance.

### External code set
A list of codes that ISO 20022 publishes outside the message schemas, for example the reasons for a rejection. It can grow every quarter without a new message version. Software must therefore survive an unknown code (R3).

### Failover (payments)
The change to another provider because the first one doesn't work. It is safe for new payments and for payments that were certainly not processed. After a timeout the outcome is unknown, so the same payment may not be sent to a second provider.

### Failure domain
A group of things that fail from one cause: a server, a zone, a region, a provider, but also all copies that run the same software or use the same certificate. Copies protect only if they are in different failure domains.

### False decline
An honest payment that is refused, usually by a fraud rule or model. It costs the income from the payment and often the customer. The best refusal threshold balances this cost against the cost of missed fraud.

### False match
In reconciliation, two records that are joined although they describe different events. It is worse than a break that isn't found, because it hides two problems and makes the list look clean. The defence is to demand uniqueness for every rule that has no reference, counted over all records and not only over the open ones.

### FAPI
A security profile of the OpenID Foundation that narrows OAuth 2 to a strict set of options for financial and other sensitive interfaces. Version 2.0, final since February 2025, uses pushed authorisation requests, PKCE, client authentication with keys and sender-constrained tokens.

### FBO account (for the benefit of)
A bank account in which one institution holds the pooled money of many beneficiaries. The bank has the money, and usually a payment company keeps the list that says who owns which share. If the list is wrong, the money is there and nobody can say whom to pay.

### Federated directory
A directory kept by one member of a group for its own part of the entries, while a central directory or a rule connects the parts. In Bre-B each system has one, and the central directory decides whether a key is free.

### Financial intelligence unit (FIU)
The national office that receives reports about suspicious transactions, analyses them and passes the relevant ones to police or prosecutors. It isn't a supervisor. Switzerland's is MROS, Colombia's is UIAF.

### FinSA and FinIA
Two Swiss acts in force since 2020. The Financial Services Act regulates the conduct towards clients of investment services. The Financial Institutions Act licenses portfolio managers, trustees, managers of collective assets, fund companies and securities firms.

### Fintech licence (Switzerland)
A licence under article 1b of the Swiss Banking Act. The holder may accept deposits from the public up to CHF 100 million, but may not lend them or pay interest, and the deposits aren't insured. A reform to replace it is a proposal.

### First-party fraud
Fraud by the customer personally, with a real identity, for example taking a loan with the plan never to repay it. It often hides in the credit losses, because nobody complains. Disputing one's own card payment is a related case (friendly fraud).

### Float (customer funds)
The total of customer money that lies in a wallet company's pool at a given moment because customers don't spend it at once. It may earn interest, and it is a debt to customers, not a resource of the company. See G14.8.

### Form A and form K
Two Swiss declarations at account opening. Form K names the natural persons who control an operating company. Form A names the person to whom the money belongs, if it isn't the customer.

### Four-eyes principle
No single person can both start and approve a critical action, such as a payment to a new payee, a manual correction or a release. It protects against errors and against fraud from inside. The system must enforce it, because a rule on paper is easily skipped.

### Franquicia
The usual Colombian word for a card brand such as Visa or Mastercard. The brand owner licenses the name, sets the rules and the interchange, and doesn't issue cards or lend.

### Friendly fraud (first-party misuse)
A cardholder disputes a payment that he or she did make, by mistake or on purpose. Clear merchant names on statements prevent the mistakes. Stored evidence, such as the device and earlier orders, helps against the rest.

### Full-stack volume
In the reports of Adyen, the share of volume for which it does the whole chain up to acquiring, and not only the gateway. It was 84% in 2025. The rest brings only a part of the fee.

### Grey failure
A part that is alive according to its health check and too slow or too faulty to be useful. It is often worse than a dead part, because nothing replaces it. Watching completed payments per minute finds it.

### Gridlock (payment system)
A state in which payments in a gross settlement system wait for each other. Each bank could pay if another paid first, so nothing moves although the total money would be enough. A liquidity-saving mechanism solves it by settling a matching group of payments in the same instant.

### Habeas data
The constitutional right in Colombia to know, update and correct what databases store about a person. Law 1266 of 2008 applies it to credit data and Law 1581 of 2012 to personal data in general.

### Hardware security module (HSM)
A tamper-protected device that holds keys and executes a short list of commands with them. Keys never leave it in readable form. A payment HSM knows PIN blocks, card verification values and EMV cryptograms.

### Hosted payment page
A page for entering payment data that the payment company operates under its own address. The shop sends the customer there or shows the page in a frame. Card numbers never reach the shop's servers, which keeps its PCI DSS effort small.

### Hot account
An account that so many transactions want to update at once that they mostly wait for each other's row lock. If a commit takes 5 ms, one balance row allows about 200 updates per second. Remedies are entries without a live balance, sharded balances, batches or a single writer.

### IBAN and BIC
The IBAN (ISO 13616) identifies an account: country, two check digits and the national number, with a fixed length per country. The BIC (ISO 9362) identifies an institution with 8 or 11 characters. Correct check digits show that an IBAN was typed consistently, not that the account exists or who owns it.

### Imputed mortgage rate
The rate, often 5%, that a bank uses to test whether a borrower could still pay in bad times. It has nothing to do with the rate in the contract. Swiss banks compare interest at this rate, maintenance and repayment with about one third of the gross income.

### Imputed rental value (Eigenmietwert)
A taxable income that Swiss home owners are treated as earning from living in their own home. In exchange they deduct mortgage interest and maintenance. It is abolished on 1 January 2029, together with most of these deductions.

### Incremental authorisation
A request that raises the amount of an earlier authorisation, for example at a hotel. It refers to the first one, so that the issuer keeps one hold and not two. According to Stripe it doesn't extend the validity. See G9.3.

### Indirect participant
An institution that takes part in a payment system but settles through the account of another institution, its sponsor. Its customers notice nothing. Its claim is on the sponsor and not on the central bank.

### Information Office for Consumer Credit (IKO)
The register demanded by the Swiss Consumer Credit Act. Lenders must query it before each consumer credit and report new contracts and arrears. It isn't the same as ZEK, the lenders' private register with a longer history.

### Instant payment
A payment whose message is transmitted and whose final funds are available to the payee within seconds, at practically all hours. The term says nothing about how the banks settle: each payment at once, or net in cycles.

### Interchange++ (IC++)
A price model in which the merchant pays the real interchange, the real scheme fees and a separate margin of the acquirer. The merchant sees each layer and carries the variation. With a blended price the merchant pays one rate and the acquirer carries the variation.

### Interlinking (instant payments)
Connecting national instant payment systems so that a payment starts in one and ends in the other within seconds. It consists of two domestic payments with a currency provider in between that has money in both systems.

### Interoperability (payments)
The ability to send and receive payments between customers of different institutions or payment systems, whoever serves each side. It needs common formats, a way to find the payee, and a way to settle. Large networks gain least from it, so it often needs a law or a central bank.

### Issuer processor
The company whose software answers authorisations for an issuer, manages cards and reads clearing files. It works under contract and doesn't owe the money. If it fails, cards stop, but no balance is lost.

### Just-in-time funding (JIT)
A card design in which the card itself holds no balance and each purchase is funded at the moment of its authorisation from one shared programme account. Only ledger balances move at that moment; the company's money must already be at the issuing bank. The company's own server may take the decision, within two or three seconds. (G11.5)

### Key block (TR-31)
An encrypted key together with a header that says what the key may be used for, bound by a MAC. It stops a correct key from being used for a wrong purpose, such as a PIN key for decrypting data.

### Kill switch (payments)
A prepared control that stops one kind of outgoing payment at once, without a deployment. It is divided by rail, product and customer, so that nobody hesitates to use it. Switching on again needs a second person.

### Large-value payment system
A system in which banks settle payments one by one, usually on accounts at the central bank and with immediate finality. Examples are T2, Fedwire, SIC and CUD. Clearing houses and card schemes settle their net results in it. The name describes the purpose and isn't a minimum amount.

### Last mile (payments)
The final domestic step of a cross-border payment, from the paying partner's local money to the recipient's account, wallet or cash. It has its own rail, limits and data rules, which the sender doesn't see. In Colombia, for example, the legal maximum of a low-amount deposit can stop a transfer that was correct everywhere else.

### Launch gap
The difference between a payment system that works and a company that may, can and should move other people's money. It has six kinds: licence, partners, certification, controls, capital and people. Each missing item is written as a sentence that can become true, with an owner, a proof and a mark: documented, guess or unknown. K3.6 builds the list for four products.

### Ledger-based security (Registerwertrecht)
A right, for example a bond or a share, that by agreement is entered in a securities ledger and can be used and transferred only there. Swiss law has known it since February 2021 (Code of Obligations, articles 973d to 973i). The holders, and not the issuer, must control the entries.

### Legal entity identifier (LEI)
A code of 20 characters that identifies a company or fund worldwide. It is defined in ISO 17442, and the last two characters are check digits. It names a legal entity, while a BIC names an institution in payment messages and an IBAN names an account.

### Legal hold
An order inside a company to stop the planned deletion of certain records, because a court case or an investigation needs them. It has a named reason and an owner, and it must be lifted explicitly.

### Liability shift (cards)
A scheme rule that moves the loss from fraud to the side that didn't use the better protection. A shop without a chip terminal pays for a counterfeit chip card; an online payment authenticated with 3-D Secure normally puts the loss on the issuer. It covers fraud only, not disputes about goods.

### Local acquiring
Processing a card payment through a merchant company and an acquirer in the customer's country, so that the issuer sees a domestic payment. It usually brings more approvals and lower fees. The local company must really be the seller; a false merchant location breaks the scheme's rules.

### Low-amount deposit (depósito de bajo monto)
The legal product behind most Colombian wallets: a demand deposit for natural persons that can be opened with simplified identification. In exchange, neither the balance nor the debits of a calendar month may exceed 210.5 UVT (COP 11,024,727 in 2026). State aid and low-amount loans aren't counted. It is insured like any deposit, and a person may have one per institution.

### LSV+ and BDD
The Swiss direct debits. With LSV+ the payer may object within 30 days of the notice; BDD is for companies and has no objection. Both end on 30 September 2028 and are followed by eBill Direct Debit.

### Luhn algorithm
The method for the last digit of a card number. From right to left, every second digit is doubled, all digits are added, and the check digit fills the sum up to a multiple of 10. It finds every single wrong digit and nearly all exchanges of two neighbours, except 0 and 9.

### Maintenance agency and registration authority (ISO)
An organisation appointed by ISO to keep the living part of a standard: a code list or a register. SIX maintains the currency codes of ISO 4217, and Swift registers BICs and is the registration authority of ISO 20022.

### Margin number (Randziffer, Rz)
The number of a paragraph in a FINMA circular. A complete reference has year, number and margin number, for example FINMA 2008/3, mn. 18.1.

### Merchant acquirer limited purpose bank (MALPB)
A special bank charter of the US state of Georgia for merchant acquiring and settlement only, without public deposits. It lets a payment company become a direct member of the card networks and depend less on sponsor banks. Stripe and Checkout.com each have one.

### Merchant advice code (MAC)
A code that Mastercard adds to some refused authorisations. It tells the merchant what to do next, for example ask for updated card data, wait a stated time, or never try again.

### Merchant cash advance (MCA)
A sum paid to a merchant now in exchange for a larger, fixed sum from its future sales, delivered as a share of each day (the holdback). The factor rate is the ratio of the two sums and not an interest rate. If the buyer doesn't carry the risk of low sales, a court may treat the contract as a loan.

### Merchant category code (MCC)
A four-digit code for a merchant's main activity, based on ISO 18245 and assigned by the acquirer. Schemes use it for interchange, issuers for blocks and rewards, acquirers for risk rules.

### Merchant float
Money that an acquirer has received from the card schemes and that isn't due to the merchants yet. It is held in segregated accounts and has an equal debt to merchants against it. Under a sponsor bank this money appears in the bank's books and not in the processor's.

### Merchant funding
The payment from the acquirer or payment company to the merchant, also called payout. It follows their contract and is separate from the settlement between the banks, although many people call both "settlement". See G9.5.

### Merchant of record (MoR)
The company that is the seller towards the customer in a card payment. It owes the invoice, the sales tax and the refund, and its name is on the card statement. The real producer is its supplier or principal.

### Merchant service charge (MSC, MDR)
Everything a merchant pays for a card sale, also called merchant discount rate. It consists of interchange for the issuer, scheme fees for the network and the acquirer's margin. Only the last part can really be negotiated.

### Merchant underwriting
The acquirer's decision whether to accept a merchant and on which terms. It is a credit decision, because the acquirer pays the chargebacks if the merchant closes. The main figure is the exposure: daily sales times the days between payment and delivery.

### Merchant-initiated transaction (MIT)
A card payment that the merchant starts under an earlier agreement, while the customer isn't present, for example a monthly subscription. Nobody can authenticate at that moment. So the message carries the reason and a reference to the first payment, in which the customer took part.

### Merchant-presented and customer-presented QR code (MPM, CPM)
In the merchant-presented mode the shop shows the code and the customer's app sends the order. In the customer-presented mode the phone shows a short-lived code and the shop asks for the money, as with a card. The first behaves like a push payment, the second like a pull payment.

### Message type indicator (MTI)
The four digits at the beginning of an ISO 8583 message. They give the edition, the class, the function and the sender: `0100` is an authorisation request, `0420` a reversal advice. R2 has the tables.

### Method profile
A data record that describes how a payment method behaves: when it is approved, when the money arrives, which account holds the claim until then, and how the payment can come back. It lets one ledger serve cards, bank transfers and instant payments with the same debt to the shop.

### Money laundering
Hiding or disguising where the proceeds of a crime come from, so that they can be used as if they were legal. The crime behind the money is called the predicate offence. The payments themselves look correct and all books balance, so only a comparison with the customer's profile and outside facts reveals it.

### Money mule
A person whose account receives stolen money and passes it on, knowingly or not. Typical signs are a new account, many unknown senders and an outflow within minutes.

### MROS (Money Laundering Reporting Office Switzerland)
The Swiss financial intelligence unit, part of the federal police office. Banks and payment companies send it reports about suspicious customers through the system goAML, and it passes cases to prosecutors. It supervises nobody.

### Multibanking (Switzerland)
A bank's app shows the customer's accounts at other banks. For private customers it started in November 2025 on the platform bLink, mostly for reading only. No law obliges banks to take part.

### Neobank
A bank or bank-like app without branches, built for the phone. The word isn't a legal term: some have a banking licence and lend out deposits, others are e-money companies or apps in front of a partner bank. (G20.4)

### Net debit cap
A limit on how much a bank may owe in a clearing cycle that settles net. A payment that would push the bank's net position below the limit waits for a later cycle or is refused. If the cap equals a deposit that the bank has placed, the cycle can settle even when the bank fails.

### Net revenue retention (NRR)
The recurring revenue from last year's customers today, including growth, reductions and losses, divided by their revenue a year ago. Above 100% the existing customers grow faster than others leave. Gross retention is the same without counting growth. (G20.3)

### Netting
Offsetting obligations so that only the difference is paid. Bilateral netting does it for each pair of banks, multilateral netting for all members together, and the net positions always sum to zero. It saves liquidity and creates credit between the banks until the net amounts are settled.

### Network token (EMV payment token)
A substitute card number issued by the scheme's token service, valid only for one merchant or one device. The issuer can put a new card behind it, so it survives a replacement. A PSP token, in contrast, is an id in one payment company's vault.

### Nostro and vostro account
Two names for one account that a bank holds at another bank. The owner of the money calls it nostro ("ours") and books an asset. The bank that keeps the account calls it vostro ("yours") and books a liability. The daily comparison of the own record with the other bank's statement is called nostro reconciliation.

### Operating effectiveness
The answer to the question whether a control really worked during a whole period. Design effectiveness asks only whether it could reach its objective. To test operation, the list of expected runs must come from an independent source such as the calendar, because a missing run isn't in the list of runs.

### Oversight (of payment systems)
The task, usually of a central bank, of checking that shared payment systems are safe and efficient and of asking for changes. Supervision looks at one company; oversight looks at a system and everybody who depends on it.

### Own funds
The company's own money that a payment or e-money institution must keep, as a minimum or as a share of payment volume or balances. It absorbs losses. It isn't customers' money and is never part of the safeguarded pool.

### Partial approval
The issuer approves less than the requested amount, usually with response code `10`. The merchant collects the rest in another way or reverses the approved part. Treating it as a full approval gives goods away, treating it as a refusal leaves a hold behind. See G9.3.

### Participant without accounts (Bre-B)
A member of a Colombian instant payment system that offers no deposit accounts to customers, for example a company that collects for shops. Its keys point to accounts that it holds itself at an institution, so it is the payee and the shop is its creditor until the payout.

### Path dependence
The effect that earlier decisions make some later choices cheap and others expensive. Payment systems show it strongly: Switzerland had a gross interbank rail since 1987 and only needed a better invoice form, while Colombia had several closed instant systems and needed a bridge between them. In a comparison it explains why two countries solve the same problem differently.

### Payment account reference (PAR)
One constant value for all numbers that belong to the same card account: plastic, phone, watch, stored cards. It serves to recognise a card for limits, fares or loyalty, and can't be used to pay.

### Payment attempt
One try to pay an order with one method. An order can have many attempts, but at most one may be live, which means open or paid. A second real payment is stored, booked as money to be returned, and refunded.

### Payment facilitator (payfac)
A company that signs small merchants in its own name and brings them under its contract with an acquirer. It checks them, usually receives and pays out their money, and answers first for their chargebacks. In several countries it is called an aggregator.

### Payment hub
A system between a bank's channels and core on one side and the payment systems on the other. It takes orders in one internal format, checks them, chooses the rail and keeps the state of each payment. It never changes the rail while the outcome is unknown. See G16.4.

### Payment initiation service provider (PISP)
A company that sends a transfer order to the customer's bank with the customer's consent, for example after a click in a web shop. The bank authenticates the customer, decides and executes. The provider never holds the money.

### Payment instrument institution (Zahlungsmittelinstitut)
A Swiss licence proposed in October 2025 to replace the fintech licence. It would have no limit on customers' funds, separate them in a bankruptcy and allow the issue of a stablecoin. It isn't law. It isn't the same as a payment institution in the EU.

### Payment intent
An object in a payment API that represents the merchant's intention to collect one amount for one order. It lives through several states and can contain several attempts, of which only one may be alive. The order counts as paid when its intent is paid.

### Payment key (llave)
An alias in Bre-B that stands for exactly one account: identity document, mobile number, e-mail, an alphanumeric code starting with @, or a merchant code. It is needed to receive, not to send. Changing it moves no money.

### Payment orchestration
A software layer that connects one merchant to several payment providers, chooses a route for each payment and unifies the results. The merchant keeps its own contract with each acquirer and is paid by each of them directly. It normally doesn't touch the money.

### Payment reference
A code that identifies what a payment is for, such as an invoice number with a check digit. The payee creates it, the payer sends it back, and it must arrive unchanged so that software can close the right invoice. Bre-B added it to its rules in November 2026 as *Referencia de Pago*.

### Payment scheme and payment rail
A scheme is the set of rules that payment providers have agreed on, such as SEPA Instant Credit Transfer. A rail is the system that clears and settles the payments between them, such as TIPS. One scheme can run on several rails.

### Payment slip (IS, ISR)
The printed form at the bottom of Swiss invoices before the QR-bill. The red slip (IS) carried free text, the orange one (ISR; German *ESR*, French *BVR*) a numeric reference that a program could match. Both ended on 30 September 2022.

### Payment transparency (FATF Recommendation 16)
The rule that information about payer and payee must accompany a payment through the whole chain. For crypto-assets it is called the travel rule. It was revised in June 2025, and countries are expected to apply the new version by the end of 2030.

### Payment versus payment (PvP)
A settlement mechanism for currency trades in which one currency is transferred finally if and only if the other one is, too. It removes the risk of losing the full amount, but not the risk of needing the currency elsewhere at a worse price. CLS is the best-known example.

### Payout advance (anticipo)
Own money that a payment company pays to merchants before the acquirer's funding has arrived. It is a loan, so it needs its own booking and an approved limit. Using other merchants' money instead is a misuse of customer funds.

### PIN block
A fixed format that mixes a PIN with the card number or random data before encryption, so that equal PINs give different ciphertexts. ISO 9564 defines formats 0 to 4; format 4 uses AES. It may not be stored after the authorisation, not even encrypted.

### Pivot (saga)
The step of a multi-step process after which there is no way back, usually the payment itself. Steps before it can be compensated. Steps after it must be repeatable until they succeed.

### Planted error
A mistake that a test puts into data on purpose, with the truth stored separately, in order to measure whether a control finds it. The share of planted errors found says more about a reconciliation than its match rate. Planted errors belong into copies, never into production data.

### Pooled account (omnibus account)
One bank account that holds the money of many customers of a wallet or payment company. The bank knows only the total; the company's ledger says who owns which part, so that ledger is the proof of ownership. In the United States it is often called an FBO ("for benefit of") account. See G14.8.

### Pre-arbitration
A stage of a card dispute after the merchant's defence. The parties still disagree, and one side offers the other a last chance to accept before the scheme decides in arbitration. Names and order differ by scheme and by type of dispute.

### Prefunding (payments)
Money that a participant places in a settlement account before its customers pay. It limits or removes credit risk between the participants, and it can run out: then payments are refused although the customers have money.

### Prenotification
A test entry with the value zero in a batch clearing system. It announces a future debit or credit and lets the receiving bank check account and identity number. In Colombia it is obligatory before the first direct debit.

### Presentment
The moment when a claim is laid before the paying side with the demand to pay: a cheque or its image at the drawer's bank, or a card sale at the issuer. Until then the paying bank may know nothing about a cheque.

### Presentment and settlement currency
The presentment currency is the one in which the customer pays; the settlement currency is the one in which the acquirer pays the merchant. If they are equal (like-for-like settlement), nobody converts. If not, the merchant pays a margin on sales and again on refunds.

### Price Supervisor
The Swiss authority (*Preisüberwacher*) that examines prices of companies with market power under the Price Supervision Act. It has an agreement with the acquirer Worldline on debit-card fees until 30 September 2027.

### Principles for Financial Market Infrastructures (PFMI)
The 24 principles of 2012 by the central banks' payment committee (CPMI) and the securities regulators (IOSCO) for payment, clearing and settlement systems. Among other things they ask for clear finality, settlement in central-bank money where practical, and recovery designed for two hours.

### Provisioning (card token)
Adding a card to a phone, watch or shop as a token. The issuer accepts, refuses, or first verifies the cardholder, which the industry calls the green, red and yellow path. A mistake here gives a criminal a carrier that works in every shop.

### Prudential and conduct supervision
Prudential supervision asks whether a company will still be able to pay everybody: capital, liquidity, risk management. Conduct supervision asks whether it treats customers and markets fairly: prices, information, complaints. Some countries put both in one authority, others separate them ("twin peaks").

### PSE (Pagos Seguros en Línea)
A payment button of ACH Colombia for web shops and bills. The customer chooses the own bank and authorises the payment there, and the shop gets a confirmation at once. The money follows in the cycles of the clearing house, so PSE is an interface and not an instant rail.

### Push and pull payments
In a push payment the payer orders its own bank to send money, as in a transfer. In a pull payment the payee collects the money with the payer's permission, as with cards and direct debits. The money flows in the same direction; the first message starts on the opposite side.

### R-transactions (SEPA)
The common name for the exception messages of the SEPA schemes. For direct debits they include reject, refusal, return, refund and reversal. They differ in who acts, whether settlement has already happened, and which deadline applies.

### Rate guarantee (currency exchange)
A promise to exchange at a fixed rate for some hours. It is a free option for the customer, who can let it expire if the market moves in the customer's favour. Hedging makes its cost predictable, but doesn't make it smaller.

### Recognised self-regulation (minimum standard, Switzerland)
Rules written by an industry association that the supervisor FINMA has declared a minimum standard. From then on they bind the whole sector, also companies that aren't members. Examples are the mortgage rules and the due-diligence agreement of the Swiss Bankers Association.

### Recourse (payments)
The right or procedure by which a payer can get money back after the payment, such as a direct-debit refund or a card chargeback. It creates a new payment in the other direction. Whoever collects for a merchant carries credit risk while recourse is open.

### Reference architecture
A general design with named parts and responsibilities, used to compare a real system with it. It doesn't describe a particular company, and its parts are responsibilities, not necessarily separate services.

### Register of unsupervised acquirers (RANV)
The list of companies that may act as card acquirers in Colombia without being supervised as a financial institution. The Superintendencia Financiera keeps it and checks legal form, capital and the separation of merchants' funds. Supervised institutions that acquire aren't in it.

### Regulatory perimeter
The border between activities that need a licence and activities that are free. The activity decides, not the technology or the company's name. A quick warning sign is a liability to customers on your balance sheet for money they gave you to keep or pass on.

### Regulatory sandbox (Switzerland)
A company may hold deposits of up to CHF 1 million in total without a licence. It may not do interest-margin business, and it must tell each customer before the deposit that FINMA doesn't supervise it and that no deposit insurance exists.

### Regulatory test space (espacio controlado de prueba)
The Colombian regulatory sandbox. A certificate allows a company to test an innovative financial product with relaxed rules and limits, for at most two years. It ends with a licence, a changed project or an orderly end. The supervisor's own programme, laArenera, can relax only the supervisor's instructions.

### Reject and return (payments)
A reject refuses a payment before settlement, so no money has moved between the banks. A return comes after settlement, for example because the account is closed, and is a second payment in the other direction with a reason code and the original reference.

### Relative market power
In Swiss competition law, a company has it if a particular customer or supplier has no reasonable alternative to it, even if it doesn't dominate the whole market. Abuse of the position can be forbidden. Retailers use the term in their complaint about TWINT's fees.

### Relay attack (contactless)
Transporting the live radio dialogue between a distant card and a terminal. Nothing is copied: the cryptogram is genuine, but it proves the presence of the card and not its distance. Limits, timing checks and unlocking on the phone contain it.

### Remittance corridor
A pair of sending and receiving country in one direction, such as Switzerland to Kenya. Prices, partners, laws and customers differ by corridor, and also between the two directions.

### Reorganisation (blockchain)
The replacement of the newest blocks of a chain by another valid version. A payment that was visible can disappear through it. For this reason a receiver books only after finality or after a number of confirmations.

### Request to pay (RTP, SRTP)
A structured message with which a payee asks a payer for a payment, including amount, account and reference. The payer accepts or refuses, and the payment itself is then a normal transfer. Acceptance is the payer's statement, not a guarantee by the bank. In the United States "RTP" is also the name of an instant payment network, which is something else.

### Reserva bancaria
The Colombian duty of supervised institutions to keep customers' information confidential. The open-finance decree confirms it for all data whose sharing the customer hasn't expressly authorised. The Swiss counterpart, article 47 of the Banking Act, is a criminal provision that also binds suppliers.

### Responsable and encargado (Colombian data law)
The *responsable* decides why and how personal data is processed, like the controller in Europe. The *encargado* processes it on somebody else's behalf, like the processor. One company can be both for different data sets.

### Response code (card payments)
The two characters in field 39 of an ISO 8583 response that say whether a card payment is approved and, if not, why. `00` is approved, `51` no funds. The same code can mean different things in two networks, so the key is network and code.

### Retention schedule
A table that gives each category of data a purpose, a legal basis, the event that starts the clock, and an end date. It decides what is deleted at once, what is only restricted, and when it goes. It replaces the question "do we delete the customer?".

### Retracto
The right of a Colombian consumer to withdraw from a sale at a distance without a reason, within five business days of delivery. It is a claim against the seller, not against the bank or the card scheme.

### Reversal marker
A note that a receiver stores when a reversal arrives for a request it has never seen. If the delayed original comes later, the receiver finds the marker and refuses it. Without the marker, the original would create a hold that nobody releases.

### Reverse shadow
The phase after a switch in which the new system decides and keeps feeding the old one. The old books stay correct, so the way back remains open until the feed is stopped.

### Reversión del pago
A right of consumers in Colombia (article 51 of Law 1480 of 2011) to get the money of a purchase at a distance back through the payment chain. It covers any electronic instrument and five reasons: fraud, not requested, not received, not as ordered, defective. The customer must complain to the shop and notify the issuer within five business days. It isn't the chargeback, which is a right between members of a card scheme.

### Rolling reserve
A percentage of each day's sales that an acquirer holds back and releases after a fixed time, as security for later disputes and refunds. In the acquirer's books it is a liability to the merchant, not income. See G9.5.

### Safeguarding (customer funds)
The duty of a payment or e-money company to keep customer money apart from its own, so that it can be returned if the company fails. In the ledger it is a daily check: money held in safeguarding accounts must cover everything owed to customers. A balanced ledger alone doesn't prove it.

### Sanctions screening
Comparing customers, owners and payments with lists of persons, companies, ships and places with which dealings are prohibited. It is a prohibition and not a question of risk, so it applies to every amount. Existing customers are compared again whenever a list changes.

### SARLAFT and SAGRILAFT
Two Colombian systems against money laundering. SARLAFT binds institutions that the Superintendencia Financiera supervises. SAGRILAFT binds companies above certain sizes under the Superintendencia de Sociedades, which joined it with its ethics programme in one system in July 2026.

### SEBRA (Servicios Electrónicos del Banco de la República)
The secured electronic entrance to the systems of Colombia's central bank: network, portal, users and certificates. Institutions use it to reach the CUD, CENIT and other services. It isn't a payment system, and no money moves in it.

### SEDPE (sociedad especializada en depósitos y pagos electrónicos)
A Colombian financial institution that may only take electronic deposits and make payments with them. It is supervised by the Superintendencia Financiera and its deposits are insured by Fogafín. It may not lend its customers' money.

### Segmentation (anti-money laundering)
Dividing customers, products, channels and places into groups that are similar inside and different from each other, using real data. It makes "unusual" measurable, because each operation is compared with its own group and not with one limit for everybody.

### Self-assessment questionnaire (SAQ)
A form with which smaller merchants confirm that they meet PCI DSS. Which form applies depends on the design of the checkout: SAQ A for fully outsourced pages, SAQ A-EP for own forms that send data directly to the provider, SAQ D when card data reaches the merchant's servers. The acquirer decides what it accepts.

### Self-regulatory organisation (SRO, Switzerland)
A private organisation, recognised by FINMA, that supervises whether financial intermediaries without a FINMA licence respect the Anti-Money Laundering Act. Membership isn't a licence to take deposits.

### Sender-constrained token
An access token that works only together with the key of the client for which it was issued, by mutual TLS or by a signature on each request (DPoP). A stolen token alone is useless, unlike a bearer token, which serves whoever holds it.

### Settlement account (Abwicklungskonto, Switzerland)
An exception from the Swiss definition of a deposit: a balance without interest that serves only to carry out a customer's transactions. FINMA expects the money to move on, as a rule within 60 days. Money that stays becomes a deposit.

### Settlement asset
What the participants of a payment system use to discharge their debts to each other: usually balances at the central bank, sometimes balances at a commercial bank. Customers don't see it, but it decides which institution the participants depend on while they settle. See G1.8 and G5.5.

### Settlement finality
The legally defined moment from which a completed transfer can't be undone, not even in the bankruptcy of a participant. It is fixed by law and by the rules of the settlement system, not by a database commit. Money can still come back later, but only through a new payment.

### Settlement ledger
The record of payment batches with partners: what an acquirer, scheme or bank says it will pay, for which payments, minus which fees, and which bank credit paid it. It connects one bank line with many single payments.

### Settlement report
The acquirer's list of the sales, refunds, disputes and fees that make up one payment to its customer, with a batch number. It is the bridge between the single payments in the ledger and the one amount on the bank statement. Compare it gross with gross on one side, and net with the bank credit on the other.

### Shadow run (parallel run)
A new calculation gets the same real inputs as the old one, and its results are compared and never used. Each difference is classified, and the new code takes over when no unexplained difference is left. It works for calculations, not for actions such as sending a payment.

### Sight deposit account (SNB)
The basic account of a bank at the Swiss National Bank. At the start of the clearing day its balance moves to the bank's settlement account in SIC, and in the evening it returns. The money for instant payments lies permanently on a separate settlement account.

### Simulated clock
A clock object that a test moves forward itself, instead of reading the computer's time. A weekend passes in milliseconds, and the same test always gives the same result. All components of the test must use the same clock.

### Social security form (PILA)
The *Planilla Integrada de Liquidación de Aportes*, one electronic form with which Colombian employers pay health, pension, accident insurance and family fund contributions. An information operator splits it into money and files for each fund. The control is that both totals agree.

### Soft decline
A refusal by the issuer that can be repaired. Most often it means "repeat this payment with strong authentication" (Visa code 1A, Mastercard code 65). The right answer is one new attempt with a 3-D Secure challenge.

### Soft law
Rules without legal force that are followed because ignoring them is expensive. The standards of the Basel Committee and the FATF Recommendations are examples: they bind a company only after its country has put them into national law. Lesson G19.6.

### SPBVI and EASPBVI
An SPBVI (*sistema de pago de bajo valor inmediato*) is a Colombian instant payment system for retail payments, such as Transfiya or Entrecuentas. The EASPBVI is the company that runs it. It connects participants, keeps a federated directory and clears orders, but holds no money.

### SR number
The number of a federal rule in the systematic collection of Swiss law, for example 955.0 for the Anti-Money Laundering Act. It stays the same when the text changes, so a quotation also needs a date. The texts are on Fedlex. The English versions have no legal force.

### Stablecoin
A token on a blockchain that aims at a fixed value, usually one unit of a currency. The common type is a debt of a private issuer who holds bank deposits and short bonds as a reserve. The market price can differ from the redemption value, and the issuer normally keeps the interest.

### Staged wallet
A wallet that splits a purchase into two payments: it charges the customer's card or account, and it pays the merchant itself. For the card scheme the wallet company is the merchant, so chargebacks hit it first. A pass-through wallet only presents somebody else's card, and a stored-value wallet holds a balance.

### Stand-in processing
The card scheme answers an authorisation in the issuer's name when the issuer doesn't respond in time. It uses limits that the issuer agreed to in advance and reports the result later with an advice. The issuer carries the risk of these approvals. See G9.1.

### Standing order
An instruction by a payer to its bank to pay a fixed amount to the same payee on regular dates. The payer's bank stores the plan, and only the payer can change it. It is a push payment, unlike a direct debit.

### State machine (payment)
A list of the states a payment can be in and of the allowed transitions between them. Everything that isn't in the list is ignored as a repetition or treated as a contradiction. Each transition carries its posting, and both are committed together.

### Straight-through processing (STP)
Processing of a payment from order to final state without a person touching it. The STP rate is the share of payments for which this works; the rest are manual cases. See G16.4.

### Structuring
Splitting an amount into several parts so that each stays below a limit for checks or reports. A single payment shows nothing. It becomes visible as a sum over a time window and over connected persons. In several countries it is an offence in itself.

### Sub-account (marketplace)
The file and running balance of one seller at a payment provider, opened through a platform; also called connected account. It isn't a bank account. The provider owes the seller directly, so the platform doesn't hold the seller's money.

### Submission (of card sales)
The delivery of a terminal's finished sales to the acquirer, usually once a day. It turns approved payments into claims that can be cleared. An approved sale that is never submitted is never paid.

### Supervisory category (FINMA)
One of five classes into which FINMA sorts banks, by total assets, assets under management, privileged deposits and required capital. A bank belongs to the highest category in which it reaches at least three of the four thresholds. Category 1 has the closest supervision.

### Swiss Payment Standards (SPS)
The Swiss rules for ISO 20022 messages between customers and banks, published by SIX with a yearly release. They say which fields are required in `pain.001`, `pain.002` and the `camt` reports, and how the bank recognises a domestic, SEPA or foreign payment.

### System operator (EASPBV)
In Colombia the *entidad administradora de sistema de pago de bajo valor*: the supervised company that clears and settles retail payments between institutions. Nobody else may run this activity as a payment system. Since Decree 1692 of 2020 it may process for acquirers and issuers, but it may not be one of them.

### System trace audit number (STAN)
A six-digit number that the sender gives to each ISO 8583 message (field 11). The response repeats it, so the sender finds the open request. It restarts, so it is unique only together with the time and the acquirer or terminal.

### Tag, length, value (TLV)
A way to pack fields into one text or byte string: first the number of the field, then its length, then its content. A reader can skip fields that it doesn't know. EMV chip data, ISO 8583 private fields and EMVCo payment QR codes use it (R5).

### Take rate
Revenue of a payment company divided by the payment volume. The number depends on whether revenue is taken before or after interchange and scheme fees, so "gross" or "net" must be said with it. A falling take rate can come from the mix of customers without any price change. (G20.1)

### Terminal verification results (TVR)
Five bytes in which a payment terminal records everything unusual about a chip payment, one bit per fact: expired application, PIN entered online, amount over the floor limit. The TVR states facts. The action codes of issuer and acquirer turn them into a decision.

### Third-party acquiring (Wirecard)
The name Wirecard used for sales that partner companies were said to process in its place, against a commission. The commissions were said to lie in trust accounts in Asia. No reliable confirmation of this money was found, and the company became insolvent in June 2020.

### Three lines (risk management)
A division of work for controls. The first line does the business and runs the controls, the second (risk, compliance) sets rules and checks the first, and the third (internal audit) checks both independently and reports to the board.

### Time mark (marca de tiempo)
A time with milliseconds that each party of a Bre-B order adds to the message at a defined point, under a fixed name such as `T110` (the customer has confirmed) or `T140` (the customer has been told). The marks show in whose hands the seconds were spent. The 20-second target runs from `T110` to `T140`.

### Timing difference
A difference between two records with a known reason and an expected end, for example a payout after the bank's cut-off that appears on the next statement. If the expected day passes without the entry, it becomes a real break.

### Tipping off
Telling a customer that a suspicious activity report was or will be filed about them. Many countries forbid it. Support tools, app messages and data exports must therefore hide the existence of a case.

### Tokenised deposit
An ordinary claim on a commercial bank, recorded on a shared programmable ledger. The debtor is the bank, as with every deposit. It differs from a stablecoin (private issuer) and from a central-bank digital currency (central bank).

### Tolerance for disruption
The largest failure of a critical service that a company is willing to accept in a severe but plausible case, as a time, a number of customers or an amount of damage. The board approves it. It belongs to the service, while a recovery time objective (RTO) belongs to one system. In the United Kingdom it is called impact tolerance.

### Traffic Light Protocol (TLP)
An international convention for labels on security information. The colour says how far the receiver may pass a message on, from red (only the named persons) to clear (public). Colombian supervised institutions use it in incident reports.

### Training-serving skew
A difference between how a model's input value is calculated for training and how it is calculated in live operation. The model then decides on numbers with another meaning. One shared definition, or training on logged live values, prevents it.

### Transaction monitoring
The continuous comparison of payments with rules, models and the customer's profile, in order to find behaviour that needs an explanation. It creates alerts, which are grouped into cases for a person. Its first control is completeness: every transaction in the ledger must have reached it.

### Transaction risk analysis exemption (TRA)
A European exemption from strong customer authentication for low-risk payments. A provider may use it up to 100, 250 or 500 euros, depending on its own fraud rate for remote card payments. If the acquirer's side asks for it, a loss from fraud normally stays with the merchant.

### Transactor and revolver
Two kinds of credit card customers. A transactor pays the full statement each month and uses the card as a means of payment. A revolver carries a balance and pays interest. The mix of the two decides the profit of a card portfolio. (G11.4, G11.6)

### Transparency register (Switzerland)
A federal register of the beneficial owners of companies, in force since 1 October 2026 with transition periods. Authorities and persons with duties under the Anti-Money Laundering Act can read it, the public can't. Intermediaries must report lasting differences within 30 days.

### Trapped cash
Money that a company has collected in a country and can't take out quickly, because of limits, permits or missing currency. It loses value if the local currency falls. Payment companies watch its amount and its age per country, and reduce it with local payouts where the law allows.

### Travel rule
The duty of crypto service providers to send the names of payer and payee along with a transfer. The blockchain carries only addresses, so the data travel through a separate channel. In the EU it applies since 30 December 2024.

### TWINT
Swiss mobile payment scheme and app, owned by banks together with SIX and Worldline. In the bank versions the app reaches the user's bank account; in the prepaid version the user has a credit at TWINT AG. Shops accept it through an acquirer or a payment service provider.

### Two-sided market
A market in which one company brings together two groups that need each other, such as cardholders and merchants. The number of transactions depends on how the price is divided between the groups, not only on its total. Interchange is the tool that divides the price in card networks.

### Ultimate debtor
The person or company that owes an invoice, when somebody else's account pays it. The *debtor* is always the holder of the account that is debited, and the bank fills it in. On a Swiss QR-bill only the ultimate debtor can be named. It is also how a person who pays in cash at a post counter appears in the message.

### Unidad de Valor Básico (UVB)
A Colombian unit of account for amounts in rules. The finance ministry publishes its value before 1 January of each year. For 2026 it is COP 12,110, so the maximum of 1,000 UVB per Bre-B order is COP 12,110,000. Code should store the limit in UVB and the value with its year.

### Uniform salary declaration (ELM)
The Swiss standard, published by the association Swissdec, with which payroll programs send salary data to compensation offices, insurers and tax offices. It carries information only. The salaries themselves are paid with a separate payment order to the bank.

### Unique End-to-end Transaction Reference (UETR)
One identifier for a payment through all banks of a chain, in the format of a UUID version 4. The first bank creates it, and nobody may change it. It is used for tracking and for matching a customer payment with its cover.

### Usage guideline (ISO 20022)
A narrower version of a published ISO 20022 message, written by a community such as Swift users (CBPR+), the SEPA schemes or the Swiss banks. It says which optional elements are mandatory or forbidden, how long texts may be and which codes are allowed. A connection is specified by message, version and guideline together.

### UVT (Unidad de Valor Tributario)
A Colombian unit of account that the tax office revalues every year: COP 52,374 in 2026. Limits for low-amount deposits, tax allowances and withholdings are expressed in it. It isn't the UVB, which limits Bre-B orders. Store the unit and the year, never only the peso amount.

### Validation portal (SIX)
A free website that checks Swiss payment files (`pain.001`) and QR codes against the published guidelines. It answers with a `pain.002` and a report of errors and notes. Only artificial test data may be uploaded, and a bank can still refuse a file that passed.

### Verification of payee
A check before a transfer in which the payer's provider asks the payee's provider whether the name belongs to the IBAN. Providers in the euro area have had to offer it since 9 October 2025. It protects against invoices with a swapped account number.

### Version token
A number that grows with each change of an account and is returned with every write. The client sends back the highest one it has seen, and the server never answers from a copy that is older. Customers then always see their own payments.

### Vested benefits account (Freizügigkeitskonto)
A Swiss account that keeps the money of the second pension pillar when a person leaves an employer and has no new pension fund. It is locked like the pension itself. In a bank failure it is preferential up to CHF 100,000, but not covered by deposit insurance.

### Virtual account number (virtual IBAN)
A normal-looking account number that a bank assigns to a company so that incoming payments land in one pooled account with a label. It identifies the payer or customer. It isn't an account of its own. See G14.8.

### Virtual IBAN
An account number that only leads to another account and holds no money itself. A foreign provider can offer its customers a virtual IBAN of a Swiss bank. Then the customer has no contract with the Swiss bank and no Swiss deposit insurance.

### Voluntary return
A new payment in the opposite direction, made because the payee agrees that the first one was a mistake. In Bre-B the payee's silence counts as a refusal. The first payment stays in the books.

### Wait file (SIC)
The queue of payments that the paying bank can't cover yet. They are settled by priority and order of arrival, some against a waiting payment in the other direction. What still waits at the end of the clearing day is deleted. The instant service has no such queue.

### Watermark (stream processing)
A statement of a stream processor that all events up to a certain event time are believed to have arrived. Results for older windows can then be treated as final, and events that arrive afterwards are late and need their own rule.

### Web skimming
An attack in which foreign script code on a shop's page copies the card data that customers type, or replaces the real form with a false one. Defences are few scripts, a content security policy, and an alarm when the delivered page changes.
