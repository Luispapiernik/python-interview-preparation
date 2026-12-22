# Chapter Quiz Bank

Multiple-choice questions attached to existing chapters. Each `## doc:` heading names the chapter the quiz appears in (at the end of that chapter, in the site). Format: a `quiz` fence; each question starts with `Q:`, options are `- [ ]` / `- [x]`, and the explanation line starts with `>`. Questions answered wrongly are added to the review queue.

## doc: week1_databases/01_acid_and_isolation.md

```quiz
Q: What is PostgreSQL's default isolation level?
- [ ] Read Uncommitted
- [x] Read Committed
- [ ] Repeatable Read
- [ ] Serializable
> Read Committed: each statement sees a snapshot taken at the start of that statement. Two identical SELECTs in one transaction can therefore disagree.

Q: In PostgreSQL, which anomaly can still occur under Repeatable Read?
- [ ] Dirty read
- [ ] Non-repeatable read
- [ ] Phantom read
- [x] Write skew
> PostgreSQL's Repeatable Read is snapshot isolation: it prevents dirty, non-repeatable and phantom reads (stricter than the SQL standard requires) but not write skew. Only Serializable (SSI) prevents write skew.

Q: Two transactions each run SELECT balance, compute balance − 10 in Python, then `UPDATE … SET balance = <computed>`. Under Read Committed, what can happen?
- [ ] PostgreSQL raises a serialization error for the second transaction
- [x] A lost update: both read 100, both write 90
- [ ] The second UPDATE blocks forever
- [ ] Nothing — Read Committed prevents this
> The read-modify-write happens in the application, so the second write overwrites the first. Fix with SELECT … FOR UPDATE, an atomic UPDATE SET balance = balance − 10, a version column, or Repeatable Read (which would raise 40001 instead).

Q: What does requesting READ UNCOMMITTED do in PostgreSQL?
- [ ] Allows dirty reads of uncommitted rows
- [x] Behaves exactly like Read Committed
- [ ] Raises an error: the level is unsupported
- [ ] Disables MVCC for the transaction
> MVCC never exposes uncommitted row versions to other transactions, so PostgreSQL treats Read Uncommitted as Read Committed.

Q: Your transaction runs at Serializable and fails with SQLSTATE 40001. What should the application do?
- [ ] Lower the isolation level for that query
- [ ] Report a bug — 40001 means data corruption
- [x] Retry the whole transaction, ideally with jittered backoff
- [ ] Retry only the last statement
> 40001 (serialization_failure) is expected under Repeatable Read and Serializable. The whole transaction must be retried from the beginning, because its reads may now be different.
```

## doc: week1_databases/02_cap_and_distributed.md

```quiz
Q: In CAP, what does "C" mean?
- [ ] ACID consistency — constraints hold after each transaction
- [x] Linearizability — every read sees the latest completed write, as if there were one copy
- [ ] Eventual consistency
- [ ] Cache coherence between nodes
> CAP's C is linearizability, a property of replicated data. ACID's C is about application invariants and constraints — a different concept with the same letter.

Q: Why is "pick two of CAP" misleading?
- [ ] Because all three can be achieved with Raft
- [x] Because partitions happen anyway; the real choice is what to give up *during* a partition — consistency or availability
- [ ] Because availability is not well defined
- [ ] Because CAP only applies to NoSQL databases
> You can't opt out of network partitions in a distributed system. CAP describes the trade-off forced when one occurs; PACELC adds the latency/consistency trade-off when there is no partition.

Q: A PostgreSQL primary with asynchronous streaming replicas — in PACELC terms, during normal operation reads from replicas trade…
- [x] Consistency for lower latency (replicas may be stale)
- [ ] Availability for consistency
- [ ] Partition tolerance for latency
- [ ] Nothing — async replicas are always consistent
> The "Else" half of PACELC: with no partition, async replication chooses latency over consistency; a read from a replica may not reflect the latest commit.

Q: A 5-node Raft cluster can keep accepting writes with how many failed nodes?
- [ ] 1
- [x] 2
- [ ] 3
- [ ] 4
> Writes need a majority (3 of 5). Two nodes can fail and the remaining three still form a quorum.
```

## doc: week1_databases/03_indexes.md

```quiz
Q: You have a B-tree index on (merchant_id, created_at). Which query benefits MOST directly?
- [x] WHERE merchant_id = $1 AND created_at >= $2 ORDER BY created_at
- [ ] WHERE created_at >= $2 (no merchant filter)
- [ ] WHERE lower(merchant_name) = $1
- [ ] WHERE amount > 1000
> The leading column is constrained by equality and the second by a range that matches the sort order — the ideal shape. Queries on only the second column can't seek directly (PostgreSQL 18's skip scan can help when the leading column has few distinct values, but it's not the same).

Q: What makes an index "covering" so PostgreSQL can do an index-only scan?
- [ ] It is a unique index
- [x] It contains every column the query needs (e.g. via INCLUDE), and the visibility map shows the pages all-visible
- [ ] It is a hash index
- [ ] It was created CONCURRENTLY
> The index must hold all referenced columns, and PostgreSQL must be able to skip the heap visibility check — which depends on VACUUM having marked pages all-visible.

Q: Why can an index make writes slower?
- [ ] Indexes lock the whole table on every INSERT
- [x] Every INSERT/UPDATE of indexed columns must also update each index
- [ ] Indexes disable HOT updates for the whole table
- [ ] Indexes force synchronous replication
> Each index is another structure to maintain on writes, plus more WAL. Index what queries need, not everything.

Q: How do you build an index on a large production table without blocking writes?
- [ ] CREATE INDEX inside a transaction at Serializable
- [x] CREATE INDEX CONCURRENTLY
- [ ] Take an ACCESS EXCLUSIVE lock during low traffic
- [ ] ALTER TABLE … SET UNLOGGED first
> CONCURRENTLY builds without blocking writes (slower, and it can leave an INVALID index if it fails — check and drop/retry).
```

## doc: week1_databases/04_explain_analyze.md

```quiz
Q: What is the key difference between EXPLAIN and EXPLAIN ANALYZE?
- [ ] ANALYZE also updates table statistics
- [x] ANALYZE actually executes the query and reports real row counts and timings
- [ ] ANALYZE only works on SELECT
- [ ] ANALYZE shows the plan in JSON
> EXPLAIN ANALYZE runs the statement. For INSERT/UPDATE/DELETE, wrap it in BEGIN … ROLLBACK.

Q: A node shows rows=12 estimated but actual rows=480000. What is the most likely first fix?
- [ ] Add more RAM
- [x] Refresh statistics (ANALYZE), and consider extended statistics for correlated columns
- [ ] Rewrite the query as a CTE
- [ ] Disable nested loops globally
> Huge estimate errors usually mean stale or insufficient statistics, which lead the planner to a bad join strategy. Fix the estimate, then re-check the plan.

Q: In EXPLAIN (ANALYZE, BUFFERS), "shared read" counts are high and "shared hit" low. What does that tell you?
- [ ] The query is CPU-bound
- [x] Pages were read from outside PostgreSQL's buffer cache — the working set isn't cached
- [ ] Locks were waited on
- [ ] The plan was cached
> hit = found in shared buffers; read = fetched from the OS/disk. High reads point at I/O and cache size or a scan touching too many pages.
```

## doc: week1_databases/06_scaling.md

```quiz
Q: Your app scaled from 4 to 40 instances and PostgreSQL now rejects connections. What's the standard fix?
- [ ] Raise max_connections to 5000
- [x] Put a connection pooler (e.g. PgBouncer in transaction mode, or RDS Proxy) in front
- [ ] Switch to Serializable isolation
- [ ] Add a read replica
> Each PostgreSQL connection is a process with real memory cost. A pooler multiplexes many client connections onto few server connections.

Q: What is the main cost of sharding a relational database?
- [ ] More disk usage
- [x] Cross-shard queries and transactions become hard; resharding and the shard key are long-term commitments
- [ ] Indexes stop working
- [ ] You lose MVCC
> Sharding buys write scale by giving up easy joins, global constraints and single-node transactions. Exhaust indexes, caching, replicas and partitioning first.
```

## doc: week2_python/01_gil_threading_multiprocessing.md

```quiz
Q: A CPU-bound pure-Python function is run on 8 threads in standard CPython. What speedup do you expect?
- [x] Roughly none — the GIL lets only one thread execute Python bytecode at a time
- [ ] About 8×
- [ ] About 4×, because of hyper-threading
- [ ] It depends on the number of asyncio tasks
> In the default (GIL) build, threads give concurrency for I/O, not parallelism for CPU-bound bytecode. Use processes, C extensions that release the GIL, or the free-threaded build.

Q: Why do threads still help for I/O-bound work under the GIL?
- [ ] The GIL is disabled for network sockets
- [x] Blocking I/O calls release the GIL, so other threads run while one waits
- [ ] Threads run in separate interpreters
- [ ] The OS schedules I/O threads on the GPU
> CPython releases the GIL around blocking system calls, letting other threads make progress during the wait.

Q: Since Python 3.14, what is the default multiprocessing start method on Linux?
- [ ] fork
- [ ] spawn
- [x] forkserver
- [ ] thread
> 3.14 changed the Linux default from fork to forkserver, because fork in a multi-threaded process can deadlock children. macOS and Windows already defaulted to spawn.

Q: Pool.imap is called with the default chunksize on a million cheap tasks. What's the likely problem?
- [ ] It deadlocks
- [x] chunksize defaults to 1, so per-item pickling and IPC overhead dominate
- [ ] It runs everything in the parent process
- [ ] It returns results out of order
> Unlike Pool.map, imap defaults to chunksize=1. Batching items into chunks amortises inter-process overhead — the Fractales measurement showed a ~66× difference.

Q: What is the status of free-threaded ("no-GIL") CPython in 3.14?
- [ ] Removed after the 3.13 experiment
- [x] Officially supported as a separate build, not the default
- [ ] The default build
- [ ] Only available on Windows
> PEP 703 introduced it experimentally in 3.13; PEP 779 made it officially supported (phase II) in 3.14, still as an optional build.
```

## doc: week2_python/02_asyncio.md

```quiz
Q: A coroutine calls time.sleep(2). What happens to other tasks on the same event loop?
- [ ] They keep running — sleep is cooperative
- [x] They are all blocked for 2 seconds
- [ ] They are cancelled
- [ ] asyncio raises RuntimeError
> time.sleep blocks the thread, and the loop runs on that thread. Use await asyncio.sleep, or offload blocking work with asyncio.to_thread / run_in_executor.

Q: In an asyncio.TaskGroup, one task raises an exception. What happens to the others?
- [ ] They continue and the exception is logged
- [x] The remaining tasks are cancelled and the errors are raised together as an ExceptionGroup
- [ ] The event loop stops
- [ ] Only the failing task is retried
> TaskGroup (3.11+) gives structured concurrency: failure cancels siblings and surfaces as an ExceptionGroup, handled with except*.

Q: How do you call a blocking library function from async code without stalling the loop?
- [ ] Wrap it in async def
- [x] await asyncio.to_thread(func, *args)
- [ ] Call it inside asyncio.gather
- [ ] Use asyncio.run(func())
> to_thread runs it in a worker thread and awaits the result. Wrapping a blocking call in async def doesn't make it non-blocking.
```

## doc: week2_python/03_decorators_exceptions.md

```quiz
Q: Why use functools.wraps inside a decorator?
- [ ] It makes the wrapper run faster
- [x] It copies the wrapped function's metadata (__name__, __doc__, __qualname__…) and sets __wrapped__
- [ ] It enables the decorator to take arguments
- [ ] It caches results
> Without wraps, introspection, logging, documentation tools and inspect.signature see the wrapper instead of the original.

Q: What does "raise NewError(...) from err" do?
- [ ] Suppresses err
- [x] Sets __cause__ so the traceback shows err as the direct cause
- [ ] Re-raises err with a new message
- [ ] Converts err into a warning
> Explicit chaining preserves the original failure. "from None" suppresses the context instead.
```

## doc: week2_python/04_oop_mro.md

```quiz
Q: class A; class B(A); class C(A); class D(B, C). What is D.__mro__?
- [ ] D, B, A, C, object
- [x] D, B, C, A, object
- [ ] D, C, B, A, object
- [ ] D, A, B, C, object
> C3 linearisation keeps local precedence (B before C) and puts A after both of its subclasses. Try it in the C3 simulator.

Q: In that diamond, B.__init__ calls super().__init__(). Which class's __init__ runs next when constructing D?
- [ ] A
- [x] C
- [ ] object
- [ ] D
> super() follows the MRO of the instance's type (D), not B's parents. After B comes C — that's what makes cooperative multiple inheritance work.
```

## doc: week2_python/05_internals_memory.md

```quiz
Q: Two objects reference each other and nothing else references them. How does CPython free them?
- [ ] Reference counting frees them immediately
- [x] The cyclic garbage collector detects the unreachable cycle and frees it
- [ ] They are never freed
- [ ] Only when the interpreter exits
> Reference counts never reach zero inside a cycle; the generational cycle collector handles these.

Q: What does `del x` actually do?
- [ ] Frees the object immediately
- [x] Removes the name binding and decrements the object's reference count; the object is freed only if the count reaches zero
- [ ] Triggers a full garbage collection
- [ ] Marks the object for the cycle collector
> del unbinds a name. If other references remain, the object lives on.
```

## doc: week4_architecture/02_pubsub_messaging.md

```quiz
Q: A service writes to its database and then publishes an event to a broker. A crash between the two loses the event. What pattern fixes this?
- [ ] Two-phase commit between the database and the broker
- [x] Transactional outbox: write the event to an outbox table in the same transaction, relay it afterwards
- [ ] Publish first, then write
- [ ] Increase the broker's retention
> The outbox makes the state change and the event atomic in one local transaction; a relay publishes at-least-once afterwards.

Q: The broker guarantees at-least-once delivery. What must consumers do?
- [ ] Nothing — the broker deduplicates
- [x] Be idempotent, e.g. record processed event IDs in the same transaction as the effect
- [ ] Use QoS 2
- [ ] Process messages in a single thread
> At-least-once means duplicates will happen. Idempotent consumers turn at-least-once delivery into exactly-once effects.

Q: What's the key difference between RabbitMQ and Kafka?
- [ ] Kafka doesn't persist messages
- [x] RabbitMQ is a broker that routes and deletes messages once acknowledged; Kafka is a replayable log where consumers track their own offsets
- [ ] RabbitMQ can't do pub/sub
- [ ] Kafka can't guarantee ordering
> Work distribution vs event streams. Kafka keeps ordering per partition and lets new consumers replay history.
```

## doc: week5_architecture/02_ddd_tactical.md

```quiz
Q: What is an aggregate primarily?
- [ ] A database view joining several tables
- [x] A consistency boundary: a cluster of objects changed together in one transaction, accessed through its root
- [ ] A class with many attributes
- [ ] A microservice
> The aggregate root enforces invariants for everything inside it; other aggregates are referenced by ID and kept consistent eventually.

Q: Should a Payment aggregate hold a reference to the full Merchant aggregate?
- [ ] Yes, so it can validate merchant limits directly
- [x] No — reference the merchant by ID; cross-aggregate rules are handled by a domain service or eventually
- [ ] Yes, if they're in the same database
- [ ] Only if Merchant is immutable
> Object references across aggregates blur transaction boundaries and invite contention. IDs keep aggregates small and independent.
```

## doc: week5_architecture/03_hexagonal_clean_onion.md

```quiz
Q: In hexagonal architecture, who defines a driven port such as PaymentRepository?
- [x] The application/domain core, describing what it needs
- [ ] The database adapter
- [ ] The web framework
- [ ] The infrastructure team
> Ports belong to the inside; adapters implement them. That's dependency inversion — dependencies point inward.

Q: Which statement best describes the dependency rule?
- [ ] Outer layers must never call inner layers
- [x] Source-code dependencies point inward; the domain imports nothing from frameworks or infrastructure
- [ ] Every layer depends on the database
- [ ] Inner layers call adapters directly
> It's enforceable mechanically — import-linter contracts in CI make it a build failure.
```

## doc: tooling/01_tcp_udp_quic.md

```quiz
Q: Which side of a TCP connection enters TIME_WAIT?
- [x] The side that closes first (the active closer)
- [ ] The server, always
- [ ] The client, always
- [ ] Both sides
> The active closer holds TIME_WAIT for 2×MSL. Many short outbound connections → TIME_WAIT pile-up; connection pooling is the fix.

Q: Thousands of sockets sit in CLOSE_WAIT on your service. What does that mean?
- [ ] The network is dropping FIN packets
- [x] The peer closed, but your application never called close() — a resource leak in your code
- [ ] Normal behaviour under load
- [ ] The kernel's TIME_WAIT table is full
> CLOSE_WAIT means "remote closed, waiting for the local application to close." It's almost always an application bug.

Q: Why does HTTP/3 run over QUIC instead of TCP?
- [ ] UDP is always faster than TCP
- [x] QUIC's independent streams avoid TCP-level head-of-line blocking, and it combines transport and TLS handshakes
- [ ] TCP can't carry encrypted traffic
- [ ] Browsers dropped TCP support
> With HTTP/2 over TCP, one lost packet stalls every stream; QUIC isolates loss to the affected stream.
```

## doc: tooling/02_http.md

```quiz
Q: Which HTTP method is NOT idempotent by definition?
- [ ] PUT
- [ ] DELETE
- [x] POST
- [ ] GET
> GET, HEAD, OPTIONS, PUT and DELETE are idempotent; POST is not (and PATCH isn't guaranteed). That's why payment APIs add an Idempotency-Key header to POST.

Q: Which Cache-Control directive prevents a response from being stored at all?
- [ ] no-cache
- [x] no-store
- [ ] private
- [ ] max-age=0
> no-cache allows storage but forces revalidation before reuse. no-store forbids storing — the one for sensitive data.

Q: A client updates a resource with If-Match: "etag-v7" and gets 412. What happened?
- [ ] The server doesn't support ETags
- [x] The resource changed since the client read version v7 — optimistic concurrency rejected a lost update
- [ ] The request body was malformed
- [ ] The client isn't authenticated
> If-Match with an ETag is HTTP's version of a version column: 412 Precondition Failed prevents overwriting someone else's change.
```

## doc: tooling/05_mqtt.md

```quiz
Q: A publisher sends at QoS 2; a subscriber subscribed at QoS 0. What guarantee does the subscriber get?
- [x] QoS 0 — at most once
- [ ] QoS 2 — exactly once
- [ ] QoS 1 — at least once
- [ ] The broker rejects the subscription
> The effective QoS for a subscriber is the minimum of the publish QoS and the subscription QoS.

Q: When does the broker publish a client's Last Will and Testament?
- [ ] On every clean DISCONNECT
- [x] When the client disconnects ungracefully — e.g. its keepalive lapses or the network drops
- [ ] When the client subscribes
- [ ] Only when the will is marked retained
> A clean DISCONNECT discards the will. Ungraceful loss triggers it — the broker announces the device's death on its behalf.

Q: Which QoS levels does AWS IoT Core support?
- [ ] 0, 1 and 2
- [x] 0 and 1 only
- [ ] 1 and 2 only
- [ ] Only 1
> IoT Core doesn't support QoS 2 — requesting it gets no PUBACK/SUBACK. That forces the QoS 1 + idempotency design.

Q: A dashboard subscribes to a device's status topic and immediately receives "online" from hours ago. Why?
- [ ] The broker replays the topic's full history
- [x] The last status was published with the retain flag; the broker keeps one retained message per topic
- [ ] The subscription used QoS 2
- [ ] Persistent sessions replay everything
> Retained messages give late subscribers the last known value. Combine with LWT (retained) so a dead device's status flips to offline.
```

## doc: tooling/10_observability.md

```quiz
Q: An SLO of 99.9% over 30 days allows roughly how much total failure time?
- [ ] 4.3 minutes
- [x] 43 minutes
- [ ] 4.3 hours
- [ ] 7.2 hours
> 0.1% of 30 days = 0.001 × 43,200 min = 43.2 minutes of error budget.

Q: Why shouldn't you put user IDs or payment IDs into Prometheus metric labels?
- [ ] Labels can't contain UUIDs
- [x] Every unique label combination is a new time series — high cardinality explodes memory and cost
- [ ] It breaks histograms
- [ ] Prometheus requires numeric labels
> Keep labels low-cardinality (route, status class, region). Put request-level identifiers in traces and logs.

Q: Why do mature teams alert on SLO burn rate rather than on CPU usage?
- [ ] CPU metrics are unreliable in containers
- [x] Burn rate measures user-visible harm against the budget; CPU is a cause that may not affect users at all
- [ ] Burn-rate alerts fire less often by design
- [ ] CPU can't be graphed in Grafana
> Alert on symptoms users feel, with urgency proportional to how fast the budget is burning; investigate causes like CPU after.
```

## doc: tooling/11_scalability.md

```quiz
Q: A hot cache key expires and 5,000 requests hit the database at once. What is this, and one fix?
- [ ] Cache penetration; use a Bloom filter
- [x] Cache stampede; let one request recompute while others wait (request coalescing / lock) or refresh early
- [ ] Cache avalanche; use a CDN
- [ ] Thundering herd; add read replicas only
> Stampede = many concurrent misses on one hot key. Coalesce, lock, or use probabilistic early expiration. (Avalanche = many keys expiring together — add TTL jitter.)

Q: A token bucket has capacity 100 and refills 10 tokens/second. What does it allow?
- [ ] Exactly 10 requests every second, no bursts
- [x] Bursts of up to 100 requests, then a sustained 10 requests/second
- [ ] 100 requests per second sustained
- [ ] 1,000 requests per minute evenly spaced
> Capacity bounds the burst; the refill rate bounds the long-run average.

Q: Why add jitter to retry backoff?
- [ ] It makes retries faster
- [x] It spreads retries so clients that failed together don't retry together and re-overload the recovering service
- [ ] It's required by HTTP
- [ ] It reduces the number of retries
> Without jitter, synchronized retries create load spikes exactly when a dependency is recovering.
```

## doc: week3_infra/01_docker.md

```quiz
Q: Why copy requirements.txt and install dependencies before copying the application source in a Dockerfile?
- [ ] Docker requires that order
- [x] So the dependency layer stays cached when only source code changes
- [ ] It makes the image smaller
- [ ] It avoids running as root
> Layers are cached top-down; anything after a changed layer rebuilds. Put rarely-changing steps first.

Q: Your container ignores SIGTERM and is killed after the grace period. A common cause?
- [ ] The image is too large
- [x] The app runs as a child of a shell (shell-form CMD), so PID 1 is the shell and doesn't forward signals
- [ ] The container has no network
- [ ] SIGTERM is disabled in Docker
> Use exec-form CMD/ENTRYPOINT (JSON array) or an init like tini so your process receives signals and can shut down gracefully.
```
