# Chapter Quiz Bank

Multiple-choice questions attached to existing chapters. Each `## doc:` heading names the chapter the quiz appears in (at the end of that chapter, in the site). Format: a `quiz` fence; each question starts with `Q:`, options are `- [ ]` / `- [x]`, and the explanation line starts with `>`. The explanation says why the right option is right and why each other option is wrong. New questions go to the end of a block, because the saved answers depend on the order. Questions answered wrongly are added to the review queue.

## doc: week1_databases/01_acid_and_isolation.md

```quiz
Q: What is PostgreSQL's default isolation level?
- [ ] Read Uncommitted
- [x] Read Committed
- [ ] Repeatable Read
- [ ] Serializable
> Each statement sees a snapshot taken at its own start, so two identical SELECTs in one transaction can disagree. Read Uncommitted exists only as a name in PostgreSQL and behaves like Read Committed. Repeatable Read is the default of MySQL's InnoDB, not of PostgreSQL. Serializable is the strictest level, and you must ask for it.

Q: In PostgreSQL, which anomaly can still occur under Repeatable Read?
- [ ] Dirty read
- [ ] Non-repeatable read
- [ ] Phantom read
- [x] Write skew
> Write skew: two transactions check the same rule, change different rows, and together break it. Only Serializable (SSI) detects that. Dirty reads never happen in PostgreSQL at any level. Non-repeatable reads are prevented because the whole transaction uses one snapshot. Phantoms are prevented by the same snapshot, which is more than the SQL standard requires of this level.

Q: Two transactions each run SELECT balance, compute balance − 10 in Python, then `UPDATE … SET balance = <computed>`. Under Read Committed, what can happen?
- [ ] PostgreSQL raises a serialization error for the second transaction
- [x] A lost update: both read 100, both write 90
- [ ] The second UPDATE blocks forever
- [ ] Nothing — Read Committed prevents this
> The computation happens in the application, so the second write overwrites the first. Fix it with an atomic `UPDATE … SET balance = balance - 10`, `SELECT … FOR UPDATE` or a version column. The serialization error (40001) would come under Repeatable Read, not under Read Committed. The second UPDATE does wait for the row lock, but only until the first transaction ends, not forever. And Read Committed prevents only dirty reads, so "nothing" is wrong.

Q: What does requesting READ UNCOMMITTED do in PostgreSQL?
- [ ] Allows dirty reads of uncommitted rows
- [x] Behaves exactly like Read Committed
- [ ] Raises an error: the level is unsupported
- [ ] Disables MVCC for the transaction
> PostgreSQL accepts the name and gives you Read Committed. Row versions of uncommitted transactions are never shown to others, so dirty reads are impossible. There is no error, because the SQL standard allows a database to give you a stricter level than you asked for. MVCC (keeping several row versions) is how the storage works and can't be switched off per transaction.

Q: Your transaction runs at Serializable and fails with SQLSTATE 40001. What should the application do?
- [ ] Lower the isolation level for that query
- [ ] Report a bug — 40001 means data corruption
- [x] Retry the whole transaction, ideally with jittered backoff
- [ ] Retry only the last statement
> 40001 (`serialization_failure`) is an expected answer: "I can't put your transaction in a safe order, please run it again." Retry from the beginning, because its reads may now be different. Retrying only the last statement would reuse decisions based on the old reads, and the transaction is already aborted. Lowering the level brings back the anomaly that you wanted to exclude. Nothing is corrupt: the abort is what prevented the wrong result.
```

## doc: week1_databases/02_cap_and_distributed.md

```quiz
Q: In CAP, what does "C" mean?
- [ ] ACID consistency — constraints hold after each transaction
- [x] Linearizability — every read sees the latest completed write, as if there were one copy
- [ ] Eventual consistency
- [ ] Cache coherence between nodes
> Linearizability is a property of replicated data: once a write is confirmed, every later read sees it. ACID's consistency is about declared constraints, a different idea with the same letter. Eventual consistency is what you get when you give C up. Cache coherence is a hardware topic: keeping the caches of CPU cores equal.

Q: Why is "pick two of CAP" misleading?
- [ ] Because all three can be achieved with Raft
- [x] Because partitions happen anyway; the real choice is what to give up *during* a partition — consistency or availability
- [ ] Because availability is not well defined
- [ ] Because CAP only applies to NoSQL databases
> You can't choose to have no partitions, because networks fail. So the only choice is what a node does while it can't reach the others. Raft doesn't give all three: it chooses consistency, and the minority side stops answering. Availability is well defined in the theorem (every healthy node answers). And the theorem covers every replicated system, relational ones too.

Q: A PostgreSQL primary with asynchronous streaming replicas — in PACELC terms, during normal operation reads from replicas trade…
- [x] Consistency for lower latency (replicas may be stale)
- [ ] Availability for consistency
- [ ] Partition tolerance for latency
- [ ] Nothing — async replicas are always consistent
> This is the "Else" half of PACELC: without a partition, asynchronous replication answers quickly and accepts that a replica may be behind. Availability isn't what is traded in normal operation, and partition tolerance only matters when the network is split. "Always consistent" is wrong, because the replica applies changes after the primary has already confirmed them.

Q: A 5-node Raft cluster can keep accepting writes with how many failed nodes?
- [ ] 1
- [x] 2
- [ ] 3
- [ ] 4
> A write needs a majority, which is 3 of 5, so two nodes may fail. One failure is survivable too, but it isn't the maximum. With three or four failed nodes only two or one are left, which is no majority, so the cluster refuses writes.
```

## doc: week1_databases/03_indexes.md

```quiz
Q: You have a B-tree index on (merchant_id, created_at). Which query benefits MOST directly?
- [x] WHERE merchant_id = $1 AND created_at >= $2 ORDER BY created_at
- [ ] WHERE created_at >= $2 (no merchant filter)
- [ ] WHERE lower(merchant_name) = $1
- [ ] WHERE amount > 1000
> Equality on the first column and a range on the second, in the order of the sort: PostgreSQL finds one place and reads on from there. Without a merchant filter, the leading column is missing, and only skip scan (PostgreSQL 18) can sometimes help when that column has few distinct values. `lower(merchant_name)` is another column inside a function and needs its own expression index. `amount` isn't in this index at all.

Q: What makes an index "covering" so PostgreSQL can do an index-only scan?
- [ ] It is a unique index
- [x] It contains every column the query needs (e.g. via INCLUDE), and the visibility map shows the pages all-visible
- [ ] It is a hash index
- [ ] It was created CONCURRENTLY
> An index-only scan needs every column of the query in the index and pages marked all-visible, which VACUUM does; otherwise PostgreSQL still has to look at the table. Uniqueness has nothing to do with which columns are stored. A hash index stores only hash values, so it can never return the column. CONCURRENTLY describes how the index was built, not what it contains.

Q: Why can an index make writes slower?
- [ ] Indexes lock the whole table on every INSERT
- [x] Every INSERT/UPDATE of indexed columns must also update each index
- [ ] Indexes disable HOT updates for the whole table
- [ ] Indexes force synchronous replication
> Each index is one more structure to change, plus more WAL. An INSERT doesn't lock the whole table; it writes to the pages it needs. HOT updates (updates that touch no index) are lost only when an indexed column changes or the page is full, not for the whole table. Replication mode is a separate setting that indexes don't influence.

Q: How do you build an index on a large production table without blocking writes?
- [ ] CREATE INDEX inside a transaction at Serializable
- [x] CREATE INDEX CONCURRENTLY
- [ ] Take an ACCESS EXCLUSIVE lock during low traffic
- [ ] ALTER TABLE … SET UNLOGGED first
> CONCURRENTLY builds in several phases while writes continue. It's slower, and a failure leaves an `INVALID` index that you drop and build again. It can't run inside a transaction block, so the Serializable option fails at once. An ACCESS EXCLUSIVE lock blocks reads and writes, the opposite of the goal. UNLOGGED removes crash safety and rewrites the table under that same heavy lock.
```

## doc: week1_databases/04_explain_analyze.md

```quiz
Q: What is the key difference between EXPLAIN and EXPLAIN ANALYZE?
- [ ] ANALYZE also updates table statistics
- [x] ANALYZE actually executes the query and reports real row counts and timings
- [ ] ANALYZE only works on SELECT
- [ ] ANALYZE shows the plan in JSON
> EXPLAIN shows the plan with estimates. EXPLAIN ANALYZE runs the statement and measures, so wrap an UPDATE or DELETE in `BEGIN … ROLLBACK`. Updating statistics is the separate command `ANALYZE table`, which has a similar name. It works for INSERT, UPDATE and DELETE as well, which is exactly why it's dangerous. JSON is only an output format, `FORMAT JSON`, available for both.

Q: A node shows rows=12 estimated but actual rows=480000. What is the most likely first fix?
- [ ] Add more RAM
- [x] Refresh statistics (ANALYZE), and consider extended statistics for correlated columns
- [ ] Rewrite the query as a CTE
- [ ] Disable nested loops globally
> An estimate that is wrong by a factor of 40,000 usually comes from old statistics or from columns that depend on each other, and it leads to a bad join choice. More RAM doesn't change the estimate. A CTE that is used once is merged into the query since PostgreSQL 12, so rewriting changes nothing by itself. Disabling nested loops for the whole server repairs one query and harms all those where a nested loop is best.

Q: In EXPLAIN (ANALYZE, BUFFERS), "shared read" counts are high and "shared hit" low. What does that tell you?
- [ ] The query is CPU-bound
- [x] Pages were read from outside PostgreSQL's buffer cache — the working set isn't cached
- [ ] Locks were waited on
- [ ] The plan was cached
> `hit` means found in PostgreSQL's shared buffers; `read` means fetched from outside, from the operating system's cache or the disk. Many reads point to I/O or to a scan that touches too many pages. A CPU-bound query would show high time with few reads. Lock waits don't appear in buffer counts; look at `pg_stat_activity`. Plan caching concerns prepared statements and isn't visible here either.
```

## doc: week1_databases/06_scaling.md

```quiz
Q: Your app scaled from 4 to 40 instances and PostgreSQL now rejects connections. What's the standard fix?
- [ ] Raise max_connections to 5000
- [x] Put a connection pooler (e.g. PgBouncer in transaction mode, or RDS Proxy) in front
- [ ] Switch to Serializable isolation
- [ ] Add a read replica
> A connection is a server process with its own memory. A pooler lets thousands of clients share a few dozen of them. Raising the limit to 5,000 gives you 5,000 processes that compete for the same cores and memory, which is slower. The isolation level doesn't change the number of connections. A replica takes over some reads, but every instance still opens its connections to the primary.

Q: What is the main cost of sharding a relational database?
- [ ] More disk usage
- [x] Cross-shard queries and transactions become hard; resharding and the shard key are long-term commitments
- [ ] Indexes stop working
- [ ] You lose MVCC
> Sharding buys write capacity and gives up easy joins, global uniqueness and single-node transactions; the shard key is hard to change later. The disk space is about the same in total. Indexes and MVCC still work normally, but only inside each shard. That's why sharding is the last step, after indexes, caching, replicas and partitioning.

Q: A user saves the profile, the page reloads from a read replica, and the old name appears. What is the best first fix?
- [x] Send this user's reads to the primary for a short time after a write
- [ ] Add a second read replica
- [ ] Put a cache in front of the replica
- [ ] Run the read at Serializable isolation on the replica
> The replica is a little behind, so the user must read from a place that already has the change: the primary, or a replica that has replayed the write. A second replica has the same delay. A cache in front makes old data more likely, not less. An isolation level decides what a transaction sees *inside one server*; it can't show a change that hasn't arrived there yet.

Q: Which problem does partitioning a table by month solve best?
- [ ] More writes per second than one server can handle
- [x] Removing old data quickly, and queries that need only recent months
- [ ] Uniqueness of an e-mail address across all rows
- [ ] Too many client connections
> Dropping a partition takes milliseconds, while deleting its rows one by one takes hours and leaves dead rows. Queries with a condition on the month touch few partitions. Connections need a pooler. All partitions are on the same server, so write capacity stays the same; that would be sharding. Uniqueness gets harder, because every unique constraint must contain the partition key.
```

## doc: week2_python/01_gil_threading_multiprocessing.md

```quiz
Q: A CPU-bound pure-Python function is run on 8 threads in standard CPython. What speedup do you expect?
- [x] Roughly none — the GIL lets only one thread execute Python bytecode at a time
- [ ] About 8×
- [ ] About 4×, because of hyper-threading
- [ ] It depends on the number of asyncio tasks
> In the default build only one thread runs Python bytecode at a time, so eight threads take turns and even lose a little time by switching. 8× is what eight *processes* could approach. Hyper-threading is about how a core shares its units; it doesn't remove the lock. Asyncio tasks run in one thread and don't speed up computation either. In the free-threaded build the answer would be different.

Q: Why do threads still help for I/O-bound work under the GIL?
- [ ] The GIL is disabled for network sockets
- [x] Blocking I/O calls release the GIL, so other threads run while one waits
- [ ] Threads run in separate interpreters
- [ ] The OS schedules I/O threads on the GPU
> CPython releases the GIL before a blocking system call and takes it back afterwards, so other threads work during the wait. The GIL isn't switched off for sockets: the thread needs it again to build the result object. Threads share one interpreter; separate ones are the subinterpreters. The GPU has nothing to do with operating-system threads.

Q: Since Python 3.14, what is the default multiprocessing start method on Linux?
- [ ] fork
- [ ] spawn
- [x] forkserver
- [ ] thread
> A child made by `fork` gets a copy of the memory but only one thread. A lock that another thread held stays locked for ever. So Linux changed from `fork` to `forkserver`, which forks from a clean helper process. `spawn` starts a completely new interpreter and has been the default on macOS and Windows for a long time. `thread` isn't a start method at all.

Q: Pool.imap is called with the default chunksize on a million cheap tasks. What's the likely problem?
- [ ] It deadlocks
- [x] chunksize defaults to 1, so per-item pickling and IPC overhead dominate
- [ ] It runs everything in the parent process
- [ ] It returns results out of order
> `imap` sends one item per message by default, so a cheap task costs less than its transport. In the Fractales benchmark larger chunks were about 66× faster. It doesn't deadlock; it's only slow. The work does run in the worker processes. The results come back in order; the variant that returns them as they finish is `imap_unordered`.

Q: What is the status of free-threaded ("no-GIL") CPython in 3.14?
- [ ] Removed after the 3.13 experiment
- [x] Officially supported as a separate build, not the default
- [ ] The default build
- [ ] Only available on Windows
> It began as an experiment in 3.13 (PEP 703) and has been officially supported since 3.14 (PEP 779), as a separate build. It wasn't removed. The default build still has the GIL, because the free-threaded one is a little slower with one thread and extensions must be adapted. It exists for all major platforms, not only for Windows.
```

## doc: week2_python/02_asyncio.md

```quiz
Q: A coroutine calls time.sleep(2). What happens to other tasks on the same event loop?
- [ ] They keep running — sleep is cooperative
- [x] They are all blocked for 2 seconds
- [ ] They are cancelled
- [ ] asyncio raises RuntimeError
> `time.sleep` blocks the thread, and the event loop runs in that thread, so nothing else can continue. Use `await asyncio.sleep(2)`, or `asyncio.to_thread` for a blocking library. A cooperative sleep is only the asyncio version, because it has an `await` where the loop can switch. Tasks aren't cancelled, they're only late. asyncio raises no error; at most its debug mode logs a slow step.

Q: In an asyncio.TaskGroup, one task raises an exception. What happens to the others?
- [ ] They continue and the exception is logged
- [x] The remaining tasks are cancelled and the errors are raised together as an ExceptionGroup
- [ ] The event loop stops
- [ ] Only the failing task is retried
> A TaskGroup (3.11+) keeps tasks together: the first failure cancels the others, and all errors arrive in one `ExceptionGroup`, which `except*` handles. Siblings that continue are the behaviour of `asyncio.gather`. The event loop doesn't stop, only the block ends. Nothing in asyncio retries by itself; you write that.

Q: How do you call a blocking library function from async code without stalling the loop?
- [ ] Wrap it in async def
- [x] await asyncio.to_thread(func, *args)
- [ ] Call it inside asyncio.gather
- [ ] Use asyncio.run(func())
> `to_thread` runs the function in a worker thread, and the loop stays free while you await the result. Putting the call into an `async def` changes nothing, because there's no `await` inside where the loop could switch. `gather` needs awaitables, and a normal call blocks before `gather` even starts. `asyncio.run` refuses to start inside a running loop.
```

## doc: week2_python/03_decorators_exceptions.md

```quiz
Q: Why use functools.wraps inside a decorator?
- [ ] It makes the wrapper run faster
- [x] It copies the wrapped function's metadata (__name__, __doc__, __qualname__…) and sets __wrapped__
- [ ] It enables the decorator to take arguments
- [ ] It caches results
> Without `wraps`, logs, `help()` and `inspect.signature` show the wrapper, and frameworks that use the function's name can break. It costs a little time at definition and makes no call faster. Arguments for a decorator need one more level of functions, not `wraps`. Caching is `functools.cache` or `lru_cache`.

Q: What does "raise NewError(...) from err" do?
- [ ] Suppresses err
- [x] Sets __cause__ so the traceback shows err as the direct cause
- [ ] Re-raises err with a new message
- [ ] Converts err into a warning
> The traceback then shows both errors, connected by "The above exception was the direct cause…". Hiding the original is `from None`. The old exception isn't raised again: the caller receives a `NewError`. Warnings are a different mechanism, in the module `warnings`.

Q: What does `[f() for f in [lambda: i for i in range(3)]]` return?
- [ ] `[0, 0, 0]`
- [ ] It raises `NameError`
- [ ] `[0, 1, 2]`
- [x] `[2, 2, 2]`
> A closure keeps the *variable*, not its value at that moment. When the functions run, the loop is over and `i` is 2. `[0, 1, 2]` is what you get with `lambda i=i: i`, because a default value is evaluated when the function is defined. Zeros would mean that the first value was frozen, and nothing does that. There's no `NameError`, because the closure keeps `i` alive after the loop.
```

## doc: week2_python/04_oop_mro.md

```quiz
Q: class A; class B(A); class C(A); class D(B, C). What is D.__mro__?
- [ ] D, B, A, C, object
- [x] D, B, C, A, object
- [ ] D, C, B, A, object
- [ ] D, A, B, C, object
> C3 puts a class before its parents and keeps the order of the bases (B before C), so A comes after both. `D, B, A, C` puts A before its subclass C, which C3 never does; it's the simple depth-first order. `D, C, B, A` reverses the bases as you wrote them. `D, A, B, C` puts the parent before its children.

Q: In that diamond, B.__init__ calls super().__init__(). Which class's __init__ runs next when constructing D?
- [ ] A
- [x] C
- [ ] object
- [ ] D
> `super()` continues in the MRO of the *object's* class, D, B, C, A, object, so C follows B. A would be next only for a pure B object. `object` is the end of the list. D is where the construction started, and the list never goes back.

Q: A class defines `__eq__` but not `__hash__`. What happens when you put an instance into a set?
- [ ] It works and compares by identity
- [ ] It works and compares by value
- [x] It raises `TypeError: unhashable type`
- [ ] The set stores a copy of the instance
> Defining `__eq__` sets `__hash__` to `None`, because equal objects must have equal hashes and Python can't guess how to compute them. Identity comparison is the behaviour of a class that defines *neither* method. Comparing by value needs a matching `__hash__`, for example from `@dataclass(frozen=True)`. A set never copies its elements; it stores references.
```

## doc: week2_python/05_internals_memory.md

```quiz
Q: Two objects reference each other and nothing else references them. How does CPython free them?
- [ ] Reference counting frees them immediately
- [x] The cyclic garbage collector detects the unreachable cycle and frees it
- [ ] They are never freed
- [ ] Only when the interpreter exits
> Inside a cycle the counts never reach zero, so a second mechanism, the cyclic collector, looks for groups that nobody outside references. Reference counting alone can't free them, neither at once nor later. They aren't lost either: the collector runs automatically when enough new container objects exist, long before the program ends.

Q: What does `del x` actually do?
- [ ] Frees the object immediately
- [x] Removes the name binding and decrements the object's reference count; the object is freed only if the count reaches zero
- [ ] Triggers a full garbage collection
- [ ] Marks the object for the cycle collector
> `del x` removes the *name*. The object is freed only if that was the last reference. It isn't always freed at once, because other names or containers may still refer to it. No collection is started; that would be `gc.collect()`. And objects aren't marked for the collector: it finds unreachable cycles by itself.

Q: Your service released many objects, but the memory shown by the operating system (RSS) stays high. What is the most likely harmless reason?
- [ ] The garbage collector is switched off by default
- [x] Freed small objects leave gaps in arenas that still contain living objects
- [ ] `del` only marks objects, and Python frees them at exit
- [ ] Python copies each object into a second generation
> The allocator for small objects takes memory in arenas of 1 MiB and returns one only when it's completely empty. A few survivors keep it. The collector is on by default. `del` removes a name, and an object whose count reaches zero is freed at once, not at exit. Generations are lists for the collector; moving to an older one copies nothing.
```

## doc: week4_architecture/02_pubsub_messaging.md

```quiz
Q: A service writes to its database and then publishes an event to a broker. A crash between the two loses the event. What pattern fixes this?
- [ ] Two-phase commit between the database and the broker
- [x] Transactional outbox: write the event to an outbox table in the same transaction, relay it afterwards
- [ ] Publish first, then write
- [ ] Increase the broker's retention
> The event is stored in the same transaction as the change, so both exist or neither does, and a relay publishes it afterwards, perhaps twice. Two-phase commit needs a broker that takes part in it, which most don't, and it blocks when the coordinator fails. Publishing first only turns the problem round: you announce something that may never be saved. Longer retention doesn't help, because the event never reached the broker.

Q: The broker guarantees at-least-once delivery. What must consumers do?
- [ ] Nothing — the broker deduplicates
- [x] Be idempotent, e.g. record processed event IDs in the same transaction as the effect
- [ ] Use QoS 2
- [ ] Process messages in a single thread
> Duplicates will come, for example when an acknowledgement is lost. If the event ID is saved in the same transaction as the effect, the second copy does nothing. The broker can't recognise that *your* work was already done. QoS 2 is an MQTT setting for one hop to or from the broker. A single thread changes the order of work, but still processes a repeated message twice.

Q: What's the key difference between RabbitMQ and Kafka?
- [ ] Kafka doesn't persist messages
- [x] RabbitMQ is a broker that routes and deletes messages once acknowledged; Kafka is a replayable log where consumers track their own offsets
- [ ] RabbitMQ can't do pub/sub
- [ ] Kafka can't guarantee ordering
> RabbitMQ distributes work: route, deliver, delete after the ack. Kafka keeps a log, so new consumers can read old events. Kafka does write messages to disk; that's its core idea. RabbitMQ can do pub/sub with a fanout exchange. And Kafka guarantees order, but only inside one partition.
```

## doc: week5_architecture/02_ddd_tactical.md

```quiz
Q: What is an aggregate primarily?
- [ ] A database view joining several tables
- [x] A consistency boundary: a cluster of objects changed together in one transaction, accessed through its root
- [ ] A class with many attributes
- [ ] A microservice
> The root checks the rules that must hold at every commit, so everything inside changes in one transaction. A database view joins data for reading and protects no rule. The number of attributes doesn't matter; an aggregate can be a single small object. A microservice is a unit of deployment and usually contains several aggregates.

Q: Should a Payment aggregate hold a reference to the full Merchant aggregate?
- [ ] Yes, so it can validate merchant limits directly
- [x] No — reference the merchant by ID; cross-aggregate rules are handled by a domain service or eventually
- [ ] Yes, if they're in the same database
- [ ] Only if Merchant is immutable
> An ID keeps the aggregate small and the transaction boundary visible. Checking limits directly would load and lock the merchant for every payment. Being in the same database makes the reference *possible*, but the contention stays. Immutability doesn't solve it either, because a real merchant changes, and you'd work with an old copy.

Q: Why should a value object such as `Money` be immutable?
- [ ] Because a database can only store immutable objects
- [ ] Because Python can't compare mutable objects
- [ ] Because immutable objects use no memory
- [x] Because several holders can share it, and a change by one would silently change it for all
> Two payments may refer to the same `Money`. If one changes the amount, the other changes too, and no rule was checked. Python compares mutable objects without any problem, for example lists. Immutable objects need memory as well. The database stores values in columns and knows nothing about Python objects.
```

## doc: week5_architecture/03_hexagonal_clean_onion.md

```quiz
Q: In hexagonal architecture, who defines a driven port such as PaymentRepository?
- [x] The application/domain core, describing what it needs
- [ ] The database adapter
- [ ] The web framework
- [ ] The infrastructure team
> The inside says what it needs, and an adapter fulfils it; so the dependency points inward. If the database adapter owned the interface, the core would have to import from the outside. The web framework belongs to the driving side and doesn't know about storage. A team isn't part of the dependency graph: the question is which *module* contains the interface.

Q: Which statement best describes the dependency rule?
- [ ] Outer layers must never call inner layers
- [x] Source-code dependencies point inward; the domain imports nothing from frameworks or infrastructure
- [ ] Every layer depends on the database
- [ ] Inner layers call adapters directly
> A tool such as `import-linter` can check this in CI. Outer layers *do* call inner ones: an HTTP adapter calls the application, and that direction is allowed. Layers that depend on the database are what the rule wants to prevent. Inner code calls an adapter only through a port, so it never imports one directly.

Q: An internal tool has twelve tables, simple forms and almost no business rules. Which architecture do you recommend?
- [ ] One microservice per table
- [ ] Clean Architecture with all rings, so that it can grow
- [x] Django with its models and admin, without extra layers
- [ ] Hexagonal, because it's always the best practice
> Ports and adapters cost mapping code on every change. They pay when there are real rules to protect, several ways into the application or unstable external systems. "Always" ignores that price. A service per table multiplies the operational work and creates chains of calls. Building for possible growth means paying now for something that may never come; you can add one boundary when a rule appears.
```

## doc: tooling/01_tcp_udp_quic.md

```quiz
Q: Which side of a TCP connection enters TIME_WAIT?
- [x] The side that closes first (the active closer)
- [ ] The server, always
- [ ] The client, always
- [ ] Both sides
> The side that closes first waits, on Linux for 60 seconds, so that late packets of the old connection can't disturb a new one. That's often the client, but not always: a server that closes idle connections has it too. The other side goes through CLOSE_WAIT and LAST_ACK. Both sides have it only in the rare case that they close at the same moment.

Q: Thousands of sockets sit in CLOSE_WAIT on your service. What does that mean?
- [ ] The network is dropping FIN packets
- [x] The peer closed, but your application never called close() — a resource leak in your code
- [ ] Normal behaviour under load
- [ ] The kernel's TIME_WAIT table is full
> The kernel received the other side's FIN and now waits for *your* program to close the socket. If the number grows, there's a code path without `close()`. Lost FIN packets would leave the socket in ESTABLISHED, because nobody told it. A few sockets for a moment are normal, thousands aren't. A full TIME_WAIT table is a different state on the side that closed first.

Q: Why does HTTP/3 run over QUIC instead of TCP?
- [ ] UDP is always faster than TCP
- [x] QUIC's independent streams avoid TCP-level head-of-line blocking, and it combines transport and TLS handshakes
- [ ] TCP can't carry encrypted traffic
- [ ] Browsers dropped TCP support
> In QUIC a lost packet stops only its own stream, and transport and TLS share one handshake. UDP itself isn't faster; it only leaves the rules to the program above it. TCP carries encrypted traffic every day: HTTPS over HTTP/1.1 and HTTP/2. Browsers still use TCP and fall back to it when UDP is blocked.
```

## doc: tooling/02_http.md

```quiz
Q: Which HTTP method is NOT idempotent by definition?
- [ ] PUT
- [ ] DELETE
- [x] POST
- [ ] GET
> Repeating a POST may create a second resource, so payment APIs add an `Idempotency-Key`. PUT replaces the resource with the same content, so twice is the same as once. After DELETE it's gone, however often you ask. GET only reads. PATCH isn't guaranteed to be idempotent either.

Q: Which Cache-Control directive prevents a response from being stored at all?
- [ ] no-cache
- [x] no-store
- [ ] private
- [ ] max-age=0
> `no-store` forbids any copy, which is right for sensitive data. `no-cache` allows storing and only requires asking the server before reuse, despite its name. `private` keeps the response out of shared caches, but the browser may store it. `max-age=0` makes the copy old at once, but it's still stored.

Q: A client updates a resource with If-Match: "etag-v7" and gets 412. What happened?
- [ ] The server doesn't support ETags
- [x] The resource changed since the client read version v7 — optimistic concurrency rejected a lost update
- [ ] The request body was malformed
- [ ] The client isn't authenticated
> The server compares the tag with the current version and answers 412 Precondition Failed when they differ, so nobody's change is overwritten. A server without ETag support would ignore the header and simply write. A malformed body gives 400 or 422. A missing login gives 401.
```

## doc: tooling/05_mqtt.md

```quiz
Q: A publisher sends at QoS 2; a subscriber subscribed at QoS 0. What guarantee does the subscriber get?
- [x] QoS 0 — at most once
- [ ] QoS 2 — exactly once
- [ ] QoS 1 — at least once
- [ ] The broker rejects the subscription
> The subscriber gets the lower of the two levels, here QoS 0. QoS 2 would need both sides at 2. QoS 1 isn't an average; it doesn't occur in this combination at all. The broker doesn't reject the subscription, because every combination is allowed.

Q: When does the broker publish a client's Last Will and Testament?
- [ ] On every clean DISCONNECT
- [x] When the client disconnects ungracefully — e.g. its keepalive lapses or the network drops
- [ ] When the client subscribes
- [ ] Only when the will is marked retained
> The will is the message for the case that the client can't speak any more: a lost network, an empty battery, a missed keepalive. A clean DISCONNECT deletes it. Subscribing has nothing to do with it; the will is given to the broker in CONNECT. Retained only decides whether the published will is also kept for later subscribers.

Q: Which QoS levels does AWS IoT Core support?
- [ ] 0, 1 and 2
- [x] 0 and 1 only
- [ ] 1 and 2 only
- [ ] Only 1
> AWS IoT Core supports QoS 0 and 1. That's why the usual design is QoS 1 plus an idempotent consumer. The full set 0, 1 and 2 is what the MQTT standard defines, and other brokers offer it. QoS 0 is supported, so the answers without it are wrong too.

Q: A dashboard subscribes to a device's status topic and immediately receives "online" from hours ago. Why?
- [ ] The broker replays the topic's full history
- [x] The last status was published with the retain flag; the broker keeps one retained message per topic
- [ ] The subscription used QoS 2
- [ ] Persistent sessions replay everything
> The broker keeps one retained message per topic and hands it to every new subscriber. Set a retained Last Will as well, so the status changes to offline when the device disappears. MQTT keeps no history, so nothing is replayed. QoS 2 concerns duplicates, not old values. A persistent session stores messages for a client that subscribed *before*, and a new dashboard has no session.
```

## doc: tooling/10_observability.md

```quiz
Q: An SLO of 99.9% over 30 days allows roughly how much total failure time?
- [ ] 4.3 minutes
- [x] 43 minutes
- [ ] 4.3 hours
- [ ] 7.2 hours
> 0.1 % of 30 days is 0.001 × 43,200 minutes = 43.2 minutes. 4.3 minutes is the budget of 99.99 %. 7.2 hours is the budget of 99 %. 4.3 hours is a slip of the decimal point and belongs to no usual target.

Q: Why shouldn't you put user IDs or payment IDs into Prometheus metric labels?
- [ ] Labels can't contain UUIDs
- [x] Every unique label combination is a new time series — high cardinality explodes memory and cost
- [ ] It breaks histograms
- [ ] Prometheus requires numeric labels
> Every different value creates its own time series, so a million users are a million series in memory. Put IDs into traces and logs. A label may contain any text, also a UUID, so Prometheus doesn't stop you. Histograms still work, but they multiply the problem, because every bucket is a series. Labels are always strings, never numbers.

Q: Why do mature teams alert on SLO burn rate rather than on CPU usage?
- [ ] CPU metrics are unreliable in containers
- [x] Burn rate measures user-visible harm against the budget; CPU is a cause that may not affect users at all
- [ ] Burn-rate alerts fire less often by design
- [ ] CPU can't be graphed in Grafana
> Burn rate says how quickly users are being hurt, compared with what you allowed. A machine at 95 % CPU may serve everybody well. CPU metrics are reliable enough in containers, just not the right question for a page. Fewer alerts are a frequent result, not the purpose: a serious problem should page at once. Grafana can of course draw CPU usage.
```

## doc: tooling/11_scalability.md

```quiz
Q: A hot cache key expires and 5,000 requests hit the database at once. What is this, and one fix?
- [ ] Cache penetration; use a Bloom filter
- [x] Cache stampede; let one request recompute while others wait (request coalescing / lock) or refresh early
- [ ] Cache avalanche; use a CDN
- [ ] Thundering herd; add read replicas only
> One popular key expires, and all requests recompute it together. Let one compute while the others wait, or refresh early. *Penetration* means requests for keys that don't exist at all. *Avalanche* means many different keys expiring at the same time, which random expiry times solve. "Thundering herd" is a general name for this effect, but replicas only move the load instead of removing the cause.

Q: A token bucket has capacity 100 and refills 10 tokens/second. What does it allow?
- [ ] Exactly 10 requests every second, no bursts
- [x] Bursts of up to 100 requests, then a sustained 10 requests/second
- [ ] 100 requests per second sustained
- [ ] 1,000 requests per minute evenly spaced
> The capacity limits the burst, and the refill rate limits the long-run average. "Exactly 10 every second, no bursts" describes a leaky bucket that works as a queue. 100 per second can't be sustained, because only 10 tokens arrive each second. 1,000 per minute is more than the average allows, 600 plus one burst, and nothing forces even spacing.

Q: Why add jitter to retry backoff?
- [ ] It makes retries faster
- [x] It spreads retries so clients that failed together don't retry together and re-overload the recovering service
- [ ] It's required by HTTP
- [ ] It reduces the number of retries
> Clients that failed together would otherwise come back together, exactly when the service recovers. Jitter doesn't make a single retry faster; on average it's just at a random time. HTTP doesn't require it. And the number of retries is set by a separate limit.
```

## doc: week3_infra/01_docker.md

```quiz
Q: Why copy requirements.txt and install dependencies before copying the application source in a Dockerfile?
- [ ] Docker requires that order
- [x] So the dependency layer stays cached when only source code changes
- [ ] It makes the image smaller
- [ ] It avoids running as root
> Layers are cached from top to bottom, and a change invalidates everything after it. Source code changes often, dependencies rarely. Docker accepts any order, so nothing is required. The image has the same content and size either way. Which user runs the process is decided by `USER`.

Q: Your container ignores SIGTERM and is killed after the grace period. A common cause?
- [ ] The image is too large
- [x] The app runs as a child of a shell (shell-form CMD), so PID 1 is the shell and doesn't forward signals
- [ ] The container has no network
- [ ] SIGTERM is disabled in Docker
> With the shell form, a shell is process 1 and doesn't pass the signal on. Use the exec form (a JSON array), and make sure that your program handles SIGTERM. Image size only affects the start. Signals come from the kernel, so no network is needed. Docker sends SIGTERM by default with `docker stop`, so it isn't disabled.

Q: Two containers on the same user-defined network must talk to each other. What do you need?
- [x] Nothing more: they reach each other by container or service name
- [ ] `--network host` on both containers
- [ ] `-p` on both containers
- [ ] The IP address of each container in an environment variable
> Docker runs a DNS server for user-defined networks, so `postgres://db:5432` works. `-p` publishes a port on the *host*, for access from outside, and exposes the database without need. An IP address changes when a container is recreated. Host networking removes the network isolation and isn't needed for this.
```

## doc: week1_databases/05_schema_triggers_sp.md

```quiz
Q: An `orders` table contains `customer_id` and `customer_city`. The city depends only on the customer. Which rule is broken?
- [ ] First normal form
- [ ] Second normal form
- [x] Third normal form
- [ ] None: the copy makes reads faster
> `customer_city` depends on `customer_id`, which isn't the key of `orders`: a dependency between non-key columns. If the customer moves, some rows will be wrong. First normal form forbids several values in one column. Second is about a dependency on *part* of a composite key, and here the key is a single column. A copy can be a deliberate decision, but then you need a mechanism that keeps it equal.

Q: Which job is a database trigger a GOOD tool for?
- [x] Writing an audit row for every change, whoever makes it
- [ ] Implementing the checkout workflow
- [ ] Sending an e-mail when an order is placed
- [ ] Calling the payment provider after an insert
> The trigger runs in the same transaction for every writer, also for a manual `UPDATE`, which is what an audit needs. An e-mail can't be taken back if the transaction rolls back. A call to a provider would hold locks while it waits. A workflow in triggers is invisible in the application code and hard to test.

Q: Two requests check "is this e-mail free?" at the same time and then insert. How do you prevent a duplicate?
- [ ] Check twice before the insert
- [ ] Add an ordinary index on the e-mail column
- [ ] Use a longer transaction
- [x] Add a `UNIQUE` constraint and handle the error 23505
> Between a check and an insert there's always a gap, and the other request fits into it. Only the unique index decides atomically: the second insert waits and then fails with 23505. Checking twice makes the gap smaller, not zero. An ordinary index makes the search fast and allows duplicates. A longer transaction doesn't help at Read Committed, because neither request sees the other's uncommitted row.
```

## doc: week1_databases/07_nosql_and_orm.md

```quiz
Q: In DynamoDB, a query without the partition key becomes a…
- [ ] fast lookup in the sort key
- [x] scan that reads the whole table
- [ ] join with the primary index
- [ ] syntax error
> The partition key says on which partition the data lies. Without it, every partition must be read, and you pay for each item. The sort key only orders items *inside* one partition, so it can't be used alone. DynamoDB has no joins. The `Query` operation itself refuses to run without the partition key, so the code ends up using `Scan`, which gives no error: it works in the test with 100 items and gets slow and expensive in production. A secondary index with another partition key is the usual repair.

Q: A page shows 50 orders with the customer's name and runs 51 SQL queries. What is it, and what is the fix in Django?
- [ ] A missing index; add one on `customer_id`
- [x] The N+1 problem; use `select_related("customer")`
- [ ] A cache miss; use Redis
- [ ] A deadlock; use `select_for_update`
> One query loads the list, and one more runs for each order when the template reads `order.customer`. `select_related` loads both with a JOIN. A deadlock would raise an error, not extra queries. An index makes each of the 50 queries faster, but there are still 50 round trips. A cache hides the problem and adds the question of old data.

Q: When is a document database a better choice than PostgreSQL?
- [ ] When the data has relations in many directions
- [ ] Whenever the schema isn't final yet
- [x] When each request reads or writes one self-contained document, and the volume is above what one server handles
- [ ] When you need transactions over many entities
> The strength is loading one complete aggregate by its key, spread over many machines. Many relations need joins, which is the relational strength. An unfinished schema alone isn't a reason: PostgreSQL has migrations and `jsonb`, and in a document store the schema only moves into your code. Transactions over many entities are what a relational database does best.
```

## doc: week2_python/06_coding_drills.md

```quiz
Q: The interviewer has just read the problem to you. What do you do first?
- [ ] Write the tests
- [ ] Name the time complexity
- [ ] Write the fastest solution you know
- [x] Repeat it in your own words and ask about limits and edge cases
> A misunderstood problem costs the whole round, and one minute of questions prevents it. The answers also tell you which complexity is good enough. Starting to type hides your thinking and may solve the wrong task. Tests are important, but you can't write them before you know the expected results. The complexity belongs to a *solution*, and there isn't one yet.

Q: You are stuck for a minute. What helps you most in the assessment?
- [x] Saying what you've tried, why it fails, and trying a small example aloud
- [ ] Asking for another problem
- [ ] Silence, so that you can concentrate
- [ ] Starting again from zero
> The interviewer can only judge what they hear, and can only help if they know where you are. A small example often shows the pattern. Silence looks the same as knowing nothing. Starting again throws away the parts that were right. Another problem ends the evidence for this one.

Q: Your palindrome check compares `s == s[::-1]`. The interviewer asks for O(1) extra memory. What do you use?
- [ ] Recursion on `s[1:-1]`
- [x] Two indices that move from both ends towards the middle
- [ ] `reversed(s)` turned into a list
- [ ] A set of the characters
> Two indices need no copy, whatever the length. `s[::-1]` creates a second string of the same size, and a list from `reversed` does the same. A set loses the order and the counts, so "ab" and "ba" look equal. Recursion with slices copies on every level and also uses the call stack.
```

## doc: week3_infra/02_aws.md

```quiz
Q: Three services must each react to every "payment captured" event, and one of them is often down. Which design fits?
- [ ] An SNS topic that calls the three services directly by HTTP
- [ ] One SQS queue that all three read
- [x] An SNS topic with one SQS queue per service
- [ ] Three synchronous calls from the payment service
> SNS copies the event, and each queue keeps it until its service is back. With one shared queue the services compete, so each event reaches only one of them. Synchronous calls make the payment wait for, and fail with, every service. SNS over HTTP retries only for a limited time, so a long outage loses events unless you add a queue anyway.

Q: A Lambda function that writes to RDS works in tests. Under load the database refuses connections. Why?
- [x] Each concurrent environment opens its own connection; use RDS Proxy and limit the concurrency
- [ ] RDS allows only one connection per account
- [ ] Lambda has no network access to RDS
- [ ] The function runs out of memory
> One environment handles one event at a time, so 500 parallel events mean 500 environments and 500 connections. RDS Proxy shares a small number of them. Network access is there, because the tests work. Too little memory would end the function with an error of its own, not a refusal by the database. RDS allows many connections, limited by the size of the instance.

Q: What is the difference between RDS Multi-AZ and a read replica?
- [ ] Multi-AZ is for reads; a replica is for failover only
- [ ] Multi-AZ copies the data to another region
- [ ] None; both are names for replication
- [x] Multi-AZ is for availability (failover); a read replica is for more read capacity
> In the classic Multi-AZ instance, a synchronous standby takes over when the primary fails, and you can't read from it. A read replica is asynchronous and answers queries. The two are not the same thing, and swapping the purposes is the classic mistake. An AZ (Availability Zone) is a separate data centre in the *same* region; another region needs a cross-region replica.
```

## doc: week3_infra/03_iac.md

```quiz
Q: Why does Terraform need state?
- [ ] To speed up `terraform fmt`
- [ ] To keep the cloud password
- [ ] To store a backup of the configuration
- [x] To map each resource in the code to the real object in the cloud
> Without the mapping, Terraform can't know whether a resource must be created, changed or deleted. The configuration is saved in Git, not in the state. Formatting only reads text files. The state may *contain* secrets as a side effect, which is a reason to protect it and not its purpose.

Q: Three queues are created with `count` from a list. You delete the first name in the list. What does the plan show?
- [ ] An error, because `count` can't shrink
- [x] The queues after it get new positions, so they are replaced, and the last one is destroyed
- [ ] One queue is destroyed
- [ ] Nothing, because the list is only an input
> `count` identifies resources by position: `queue[0]`, `queue[1]`, `queue[2]`. All names move up by one, and Terraform sees different names at the old positions. "One is destroyed" is what you *want*, and `for_each` gives you that, because it identifies by name. A changed input changes the plan. And `count` can shrink; it only does it badly.

Q: Someone changed a security group by hand in the AWS console. What happens at the next `terraform plan`?
- [ ] Terraform doesn't notice
- [ ] Terraform changes the code to match
- [x] The plan shows a change that would restore what the code says
- [ ] The state file is locked forever
> This is *drift*. `plan` reads the real resources and compares them with code and state. You then decide: apply, so that the code wins, or write the manual change into the code. Terraform does notice, because it refreshes the state. It never edits your code. A lock exists only while a command is running and has nothing to do with drift.
```

## doc: week3_infra/04_cicd.md

```quiz
Q: Why must a database change be backward compatible during a rolling deployment?
- [x] Because old and new versions of the code run at the same time against one schema
- [ ] Because PostgreSQL can't drop columns
- [ ] Because CI would fail otherwise
- [ ] Because migrations can't run during the day
> For some minutes half of the instances are old. If you rename a column at once, those instances fail. So you expand (add), move the data, and contract (remove) later. The time of day doesn't matter for this. PostgreSQL drops columns quickly. And CI usually tests one version alone, so it stays green, which is exactly why the mistake reaches production.

Q: Your branch is shared with two colleagues, and `main` has moved on. How do you bring the changes in?
- [x] `git merge main`
- [ ] Delete the branch and start again
- [ ] `git reset --hard main`
- [ ] `git rebase main`, then force-push
> A merge adds one commit and changes no existing one, so nobody else has a problem. A rebase creates new commits with new hashes; your colleagues still have the old ones, and their next pull creates duplicates. Starting again loses work without need. `reset --hard main` moves the branch to `main` and throws your commits off it.

Q: What is the difference between continuous delivery and continuous deployment?
- [ ] Deployment needs Kubernetes
- [x] In delivery a person decides when a green build goes live; in deployment it goes live automatically
- [ ] Delivery is for libraries, deployment for services
- [ ] They are two names for the same thing
> Both require that every green build is ready for production. The only difference is the button. It doesn't depend on the kind of software, although the abbreviation "CD" is used for both, which causes the confusion. And no particular platform is needed: a script on one server can do either.
```

## doc: week3_infra/05_unix.md

```quiz
Q: A process ended with exit code 137 and left no traceback. What happened?
- [ ] A Python exception that nobody caught
- [ ] It ended normally
- [x] It was killed with SIGKILL, often by the kernel because memory ran out
- [ ] A segmentation fault
> Codes above 128 mean 128 + signal number, and 137 − 128 = 9, which is SIGKILL. A program can't react to it, so there's no message; look for the OOM killer in the kernel log. An uncaught Python exception gives code 1 and a traceback. A normal end is 0. A segmentation fault is signal 11, so 139.

Q: `df` says the disk is full, but `du` finds only half of the data. What is a likely reason?
- [ ] `du` counts every file twice
- [ ] The files are compressed
- [ ] The disk is mounted read-only
- [x] A deleted file is still open in a running process
> The space is released only when the last process closes the file, often a deleted log file. `du` walks through directories and can't see it; `lsof +L1` lists such files. Counting twice would make `du` *larger*. Compression changes the numbers for both in the same direction. A read-only mount prevents writing but doesn't use space.

Q: What does `set -o pipefail` change in a shell script?
- [ ] It treats undefined variables as errors
- [ ] It stops the script at the first error
- [x] A pipeline fails if any command in it fails, not only the last one
- [ ] It prints each command before running it
> Normally `pg_dump … | gzip > backup.gz` succeeds when `gzip` does, even if the dump failed, and you have an empty backup. Stopping at errors is `set -e`, and you usually want both. Printing commands is `set -x`. Undefined variables are `set -u`.
```

## doc: week3_infra/06_networks.md

```quiz
Q: How many addresses are in the network `10.0.4.0/22`?
- [ ] 256
- [ ] 512
- [x] 1,024
- [ ] 4,096
> 32 − 22 = 10 bits are free, and 2¹⁰ = 1,024. 256 is a `/24` and 512 a `/23`: each bit less in the prefix doubles the network. 4,096 is a `/20`. In a real AWS subnet, five addresses are reserved, so a few less are usable.

Q: The database is down for 30 seconds. The liveness probe of your application checks the database. What happens?
- [ ] The database is restarted
- [ ] The load balancer waits until it's back
- [ ] Nothing; liveness only affects traffic
- [x] All instances are restarted, and the outage gets worse
> A failed liveness probe means "restart me". Restarting doesn't repair the database, and afterwards all instances connect at once. Traffic is controlled by *readiness*, which is the other probe. A probe concerns only your own container, never the database. The load balancer doesn't wait; it sends requests to whatever is ready.

Q: The error is "connection refused". What do you know?
- [x] A machine answered, but no program is listening on that port
- [ ] The name could not be resolved
- [ ] A firewall silently dropped the packets
- [ ] The server is overloaded
> The other side sent a RST packet, so the way there works. Check whether the program is running, on which port and on which address. A DNS problem gives "name or service not known". A firewall that drops packets gives a *timeout*, because no answer comes. An overloaded server usually shows slow answers, timeouts or 503.
```

## doc: week4_architecture/01_patterns_solid.md

```quiz
Q: `Square` inherits from `Rectangle`, and setting the width also changes the height. Which principle is broken?
- [ ] Open/closed
- [x] Liskov substitution
- [ ] Dependency inversion
- [ ] Single responsibility
> Code that works with a `Rectangle` expects that width and height are independent. `Square` breaks that promise, so it can't replace its base type. The class still has one reason to change. Open/closed is about adding behaviour without editing existing code. Dependency inversion is about who owns an interface. A mathematical "is a" isn't enough: the *behaviour* must fit.

Q: What does dependency inversion require?
- [ ] That every class has an interface
- [x] That the business code owns the interface, and the technical code implements it
- [ ] That the database layer calls the business layer
- [ ] A dependency injection framework
> "Inversion" means that the arrow in the source code points from the technical detail to the core. A framework is optional; passing an object to a constructor is enough. An interface for every class only adds indirection; you need one where the core meets something outside. And at run time the core still calls the database code, only through its own interface.

Q: You wrap a payment SDK so that your code sees only `charge(amount)`. Which pattern is it if the SDK's method has a different name, units and errors?
- [ ] Decorator
- [ ] Proxy
- [ ] Observer
- [x] Adapter
> An Adapter converts one interface into another, including the meaning: units and errors. A Decorator keeps the interface and adds behaviour, such as logging. A Proxy also keeps the interface and controls access, for example with a cache or a permission check. An Observer informs others about an event.
```

## doc: week4_architecture/03_testing.md

```quiz
Q: Line coverage is 95 %. What does it prove?
- [x] 95 % of the lines were executed during the tests, no more
- [ ] The code is safe to deploy
- [ ] 95 % of the bugs are found
- [ ] 95 % of the results are checked
> A test without any assertion also produces coverage. The number finds code that was *never* run, and that's its use. It counts lines, not bugs. It doesn't know whether a result was compared with anything; mutation testing asks that question. And safety needs more, such as integration tests and a rollback.

Q: What is a fake?
- [ ] An object that is passed but never used
- [x] A working, simpler implementation, such as a repository that stores data in a dictionary
- [ ] An object that returns prepared answers
- [ ] An object that checks which calls it received
> A fake has real behaviour: what you save, you can load again. Prepared answers are a *stub*. Checking the calls is a *mock*. An object that only fills a parameter is a *dummy*. The difference matters, because a test with a fake checks the result, while a test with a mock is tied to the way the code reaches it.

Q: A test fails about once in twenty runs. What is the right reaction?
- [ ] Ignore it: 95 % is good enough
- [ ] Run it again until it's green
- [x] Take it out of the blocking pipeline, find the cause, then repair or delete it
- [ ] Raise the timeout
> Some flaky tests show a real race in the product, so the cause is worth finding. Running again teaches everybody to ignore red builds. A longer timeout hides waiting problems and makes all runs slower. With 100 such tests, almost no run would be green: 0.95¹⁰⁰ is about 0.6 %.
```

## doc: week4_architecture/04_sdlc_methodologies.md

```quiz
Q: What does a limit on work in progress achieve?
- [x] Items are finished sooner, because fewer are open at the same time
- [ ] Estimates become more exact
- [ ] The team needs no priorities
- [ ] Everybody is always busy
> Little's law: average time per item = items in progress ÷ items finished per week. With 12 open and 4 finished per week an item takes 3 weeks; with 6 open, 1.5. Keeping everybody busy is the opposite goal and fills the queues. Estimates don't change. Priorities become *more* important, because a free place must be filled with the right thing.

Q: When is Waterfall a reasonable choice?
- [ ] When the team is inexperienced
- [ ] When the deadline is short
- [ ] Never
- [x] When requirements are really stable and changes are very expensive, as with ordered hardware or a fixed contract
> If the later steps can't be repeated cheaply, planning first is rational. "Never" is the answer that interviewers use to find people who only repeat slogans. An inexperienced team needs *earlier* feedback, not later. With a short deadline, delivering in small pieces is safer, because you have something usable when time runs out.

Q: An incident is running. What comes first?
- [ ] Finding the root cause
- [ ] Writing the postmortem
- [x] Reducing the damage, for example with a rollback
- [ ] Finding out who deployed the change
> Users need the service back; the cause can be found afterwards from logs and traces. A root-cause search can take hours. The postmortem comes when it's over, and it's *blameless*: it asks which condition allowed the error. Who deployed matters only as information about *what* changed.
```

## doc: week4_architecture/05_leadership_star.md

```quiz
Q: Which part of a STAR answer should take the most time?
- [x] Action
- [ ] Result
- [ ] Situation
- [ ] Task
> The interviewer wants to know what *you* did and why, so more than half of the time goes there. Situation and task only need enough words to understand the problem; a long introduction is the most common mistake. The result is short but mustn't be missing: one number, or an honest before/after.

Q: "Tell me about a mistake." Which answer is strongest?
- [ ] "I'm too much of a perfectionist."
- [ ] "A colleague deployed the wrong version."
- [ ] "I can't think of one."
- [x] A real error of yours, its cost, how quickly you told others, and the check that prevents it now
> They test honesty and whether you turn errors into protection. The perfectionist is a hidden boast, and interviewers hear it every week. A colleague's mistake avoids the question and shows how you'd speak about them. "None" means either little experience or little self-observation.

Q: You have no number for the result of a story. What do you say?
- [ ] "It was a big success."
- [x] A comparison before/after or an estimate, and you say that it's an estimate
- [ ] A plausible number, because nobody can check it
- [ ] Nothing; you leave the result out
> "Roughly half, as I remember it" is honest and still concrete. An invented number breaks at the first follow-up ("How did you measure that?") and damages every other answer. Without a result the story has no end. "A big success" is a judgement, not a fact.
```

## doc: week5_architecture/01_ddd_strategic.md

```quiz
Q: Why can one shared `Customer` model for the whole company be a problem?
- [x] Because each area means something different by "customer", and every change needs all teams
- [ ] Because it uses too much memory
- [ ] Because DDD forbids shared tables of any kind
- [ ] Because databases can't store it
> Support, billing and risk need different fields and rules. A shared class collects all of them and serves none well. The database has no difficulty with 60 columns. Memory isn't the cost; coordination is. DDD isn't a list of bans: a small *shared kernel* is allowed if both teams really own it together.

Q: A vendor's API uses strange codes, and you can't change it. How do you protect your model?
- [ ] Use the vendor's classes everywhere, to stay consistent
- [ ] Ask the vendor to change it and wait
- [x] Build an anticorruption layer that translates at the border
- [ ] Copy the vendor's database
> One place knows the vendor's words, and the rest of the code uses yours. Taking over the vendor's model is called *conformist*; it's cheap, and only good if that model is good. Waiting gives your plan to somebody else. A copy of the database brings the same strange codes, without the vendor's logic.

Q: Which part of the business deserves your best engineers and careful modelling?
- [ ] All parts equally
- [ ] The generic part, such as login
- [ ] The supporting part, such as internal reports
- [x] The core part, for which customers choose you
> Modelling is expensive, so it goes where it makes a difference. Login is solved everywhere; buy it. Reports are needed but don't distinguish you; build them plainly. Treating everything equally means that the core gets too little and the rest too much.
```

## doc: week5_architecture/04_solid_deep.md

```quiz
Q: In SOLID, what does "one responsibility" mean?
- [ ] One table per class
- [x] One group of people whose requests change the class
- [ ] One method per class
- [ ] One class per file
> If accounting and marketing both ask for changes in the same class, a change for one can break the other. The number of methods doesn't matter: a class can have ten that serve one purpose. Files and tables are matters of storage, not of reasons to change.

Q: A `Printer` interface has `print`, `scan` and `fax`. A simple printer raises `NotImplementedError` for two of them. What do you do?
- [x] Split it into small interfaces, one for each need
- [ ] Return `None` instead of raising
- [ ] Remove the simple printer
- [ ] Catch the error in all callers
> The interface promises more than some classes can do, and callers that only print should depend only on printing. Catching errors spreads the problem over all callers. Returning `None` is worse: the caller believes that the page was scanned. Removing a legitimate implementation changes reality to fit the design.

Q: When does applying the open/closed principle go too far?
- [ ] When tests exist for each variant
- [x] When you build extension points for variants that nobody has asked for
- [ ] When you use a dictionary of handlers
- [ ] When a class has more than one method
> Every extension point costs reading time, and a wrong guess about the future must be removed later. Wait for the second or third real variant. A dictionary of handlers is the cheap, normal way to do it in Python. The number of methods has nothing to do with it. Tests for each variant are good in any case.
```

## doc: week5_architecture/05_design_patterns.md

```quiz
Q: What is usually the best Singleton in Python?
- [ ] A metaclass
- [ ] A global variable that every function changes
- [x] An object created once, at module level or at start-up, and passed to those who need it
- [ ] A class with an overridden `__new__`
> A module is executed once per process, so the object exists once, and passing it in keeps tests simple. `__new__` and metaclasses work, but they hide a global state behind something that looks like a normal constructor. A global that everybody changes is the problem that people blame Singletons for.

Q: A circuit breaker is open. What does it do with the next call?
- [ ] It waits until the service is back
- [ ] It retries three times
- [ ] It sends the call to a queue
- [x] It fails at once, without calling the broken service
> Failing at once frees your threads and gives the other service time to recover. After a pause it lets a test call through (*half-open*). Waiting would keep threads and connections busy, which is how one slow service stops another. Retries are a different pattern, and they add load. A queue is a design decision, not something that a breaker does.

Q: You put `Retry` around `Metrics` around the HTTP client. What do the metrics count?
- [ ] Business operations, one per call
- [x] Attempts, because each retry passes through the metrics again
- [ ] Only failures
- [ ] Nothing, because decorators can't be combined
> The outer object is called first. `Retry` calls its inner object several times, so `Metrics` sees every attempt. To count operations, put `Metrics` outside. It counts successes and failures alike, depending on how you write it. And stacking is the purpose of the Decorator pattern: all share one interface.
```

## doc: week5_architecture/06_architecture_practices.md

```quiz
Q: What is the most valuable part of an architecture decision record a year later?
- [ ] The author's name
- [ ] The diagram
- [x] The alternatives, the reasons against them, and the disadvantages you accepted
- [ ] The date of the meeting
> The code shows *what* was chosen. Only the record shows why the other options lost, so you can see whether the reason is still true. The author may have left. A diagram becomes old and shows the result, not the reason. The date helps a little, but decides nothing.

Q: What is a fitness function in architecture?
- [x] An automatic check that a property of the architecture still holds
- [ ] A performance test before the release
- [ ] A yearly review by architects
- [ ] A score for the quality of a team
> Example: a CI job that fails if `domain` imports `infrastructure`. Rules that nobody checks disappear within months. A performance test *can* be one, if it runs regularly against a fixed limit, but that's one example and not the definition. A yearly review is manual and late. People aren't the object of the check.

Q: Which decision deserves the most time before you make it?
- [ ] The library for command-line options
- [ ] The colour of the admin page
- [ ] The name of an internal module
- [x] The format of events that other companies will consume
> A public contract is a one-way door: once others depend on it, you can't change it alone. The other three are two-way doors; you can change them in an afternoon, so decide quickly and learn. Asking "how expensive is it to undo this?" tells you how much discussion a decision deserves.
```

## doc: week5_architecture/07_refactoring_project.md

```quiz
Q: You must refactor payment code without tests. What is the first step?
- [ ] Rewrite it in a new repository
- [ ] Introduce the new folder structure
- [x] Write characterization tests that record what the code does today
- [ ] Correct all bugs that you see
> You can only claim "the behaviour is the same" if something checks it. Characterization tests record the current results, even the strange ones. Moving files first means moving without a net. Correcting bugs at the same time mixes two kinds of change, so nobody can review either. A rewrite loses the rules that exist only in the old code.

Q: Why does the refactored project use an in-memory repository in its business tests?
- [ ] Because mocks aren't allowed in Python
- [ ] Because the real database is too expensive
- [ ] Because it proves that the SQL is right
- [x] Because the rules can then be tested in milliseconds, without I/O
> The question of a business test is "can I capture more than was authorized?", and a dictionary is enough storage for that. Cost isn't the reason; speed and simplicity are. SQL is *not* tested this way, so the real repository needs its own integration tests. Mocks are allowed, but they check calls instead of results.

Q: How do you deliver a large refactoring?
- [x] In small commits, each with green tests, together with the normal work
- [ ] One pull request at the end, so that people review it once
- [ ] Outside working hours
- [ ] Only after all features are finished
> Each step can be reviewed, released and taken back. One pull request with 5,000 lines gets no real review and conflicts with everybody's work. Unpaid work at night hides the cost from the people who decide. "After the features" never comes.
```

## doc: week6_algorithms/01_complexity_arrays_strings.md

```quiz
Q: What is the cost of this loop: `for x in a: if x in b: …`, where `a` and `b` are lists of length n?
- [ ] O(n log n)
- [x] O(n²)
- [ ] O(2ⁿ)
- [ ] O(n)
> `x in b` walks through the list, so it's a hidden inner loop: n × n. With `b` as a set, each test is O(1) on average and the whole loop O(n). O(n log n) would need a sorted `b` and binary search. O(2ⁿ) belongs to trying all subsets.

Q: "How many subarrays sum to k?", and the numbers can be negative. Why doesn't a sliding window work?
- [x] Because with negative numbers a longer window can have a smaller sum, so you don't know which edge to move
- [ ] Because a window can only find a maximum
- [ ] Because the sum may overflow
- [ ] Because the array isn't sorted
> The window needs a rule such as "longer means larger". Without it, use prefix sums with a hash map, which is O(n). Sorting isn't a condition for windows, and it would destroy the order that makes a subarray. Windows can count too, when the rule holds. Python integers don't overflow.

Q: `list.append` sometimes copies the whole list. Why is it still called O(1)?
- [ ] Because O(1) means "usually fast"
- [x] Because the copies become rarer as the list grows, so the average cost per append is constant
- [ ] Because copying is free in C
- [ ] Because Python uses linked lists
> That's *amortized* cost: the capacity grows by a factor, and the expensive step is spread over the many cheap ones before it. Copying in C is fast but still proportional to the length. A Python list is an array of pointers, not a linked list. And O(1) is a statement about growth, not about luck.
```

## doc: week6_algorithms/02_hashmaps_heaps_stacks.md

```quiz
Q: You need the 10 largest of 100 million numbers from a stream. What do you use?
- [ ] Sort all of them
- [ ] A max-heap with all numbers
- [x] A min-heap with at most 10 numbers
- [ ] A dictionary with counts
> The smallest of the current top 10 is at the front, and each new number competes only with it: O(n log 10) time and memory for 10 numbers. Sorting needs all of them in memory, O(n log n). A max-heap with everything has the same memory problem. Counting answers "most frequent", which is another question.

Q: Why must keys of a dictionary not change after insertion?
- [ ] The dictionary is sorted by key
- [ ] Changing them would raise an exception in every case
- [ ] Python would copy them each time
- [x] The position depends on the hash, so a changed key would be searched in the wrong place
> The entry stays at the place of the old hash, and the lookup goes to the new one: the entry is there and can't be found. Python stores a reference, no copy. Dictionaries keep the order of insertion, not a sorted one. For your own classes no exception warns you; built-in lists are refused at the start, because they aren't hashable.

Q: "For each day, how many days until a warmer one?" Which structure gives O(n)?
- [x] A monotonic stack of indices
- [ ] A queue
- [ ] A heap
- [ ] A sorted list
> The stack holds the days that still wait for a warmer one. A new day answers all colder days on top and is then pushed; each index goes in and out once. A queue would give you the *oldest* waiting day, not the most recent. A heap or a sorted list costs a logarithm (or more) per step and loses the position logic.
```

## doc: week6_algorithms/03_linkedlists_trees.md

```quiz
Q: Why does an LRU cache use a *doubly* linked list?
- [ ] Because `OrderedDict` requires it
- [ ] To search from both ends
- [x] To remove a node in O(1), which needs the previous node
- [ ] To save memory
> When an entry is used, its node must leave the middle of the list, and the neighbours must be connected. With a single link you'd have to search for the previous node, O(n). Searching isn't done in the list at all; the dictionary does that. Two links need *more* memory. `OrderedDict` is a finished solution, not a condition.

Q: To check whether a tree is a binary search tree, you compare each node only with its two children. What is wrong?
- [ ] Nothing
- [ ] It's too slow
- [ ] It fails for trees with one node
- [x] A deeper node can break the rule for an ancestor without being noticed
> The rule concerns *whole subtrees*: everything on the left must be smaller. A 12 under the left child of a 10 passes the local check and is still wrong. Pass a permitted range downwards, or check that the in-order traversal is strictly increasing. The speed is fine, O(n). One node is a valid tree and passes.

Q: Two pointers move through a linked list at speed 1 and 2. What does it mean when they meet?
- [ ] They're in the middle
- [x] The list contains a cycle
- [ ] The list is sorted
- [ ] The list has an even length
> In a cycle, the distance between them shrinks by one per round, so they must meet. Without a cycle the fast one reaches the end. When it does, the slow one is at the middle, which is another use of the same technique. Length and order of the values don't make them meet.
```

## doc: week6_algorithms/04_graphs.md

```quiz
Q: Why does BFS find the shortest path when all edges cost the same?
- [ ] Because it visits every path
- [ ] Because it's recursive
- [x] Because it visits all nodes at distance 1, then 2, and so on
- [ ] Because it sorts the edges
> The queue gives out the oldest node first, so the first arrival has the fewest steps. Recursion belongs to DFS, which can arrive by a long way first. Edges aren't sorted. And BFS doesn't look at every path; it visits each node once, which is why it's O(V + E).

Q: Kahn's algorithm returns 7 of 10 nodes. What do you know?
- [x] There is a cycle, and the missing nodes are on it or behind it
- [ ] Three nodes have no edges
- [ ] The graph isn't connected
- [ ] The algorithm needs another start node
> A node in a cycle always waits for another one, so its number of open prerequisites never becomes zero. Nodes that depend on the cycle wait too. A node without edges has zero prerequisites and is returned first. A graph in several parts is no problem either. There's no single start node: all nodes with zero start.

Q: Some roads give you money back (negative cost). Which algorithm finds the cheapest path?
- [ ] Topological sort by Kahn
- [ ] BFS
- [ ] Dijkstra
- [x] Bellman-Ford
> Dijkstra declares a distance final when the node is popped, and a later negative edge could still improve it. Bellman-Ford repeats all edges V − 1 times and also detects cycles that get cheaper for ever. BFS ignores costs completely. Kahn's algorithm orders tasks and works only without cycles, which roads have.
```

## doc: week6_algorithms/05_recursion_dp_greedy.md

```quiz
Q: The coins are {1, 3, 4} and the amount is 6. What does the greedy method "always take the largest" return?
- [ ] 2 coins, the optimum
- [x] 3 coins, although 2 are enough
- [ ] No solution
- [ ] 6 coins
> Greedy takes 4 + 1 + 1, but 3 + 3 is better. For {1, 5, 10, 25} it works, for this set it doesn't, so greedy needs a proof. Otherwise use dynamic programming. A solution always exists here, because there's a coin of 1. Six coins would be the *worst* solution.

Q: All your results in a backtracking solution are empty lists. What is the usual bug?
- [x] You stored `path` itself instead of a copy such as `path[:]`
- [ ] The base case is missing
- [ ] The recursion is too deep
- [ ] The input is empty
> All results refer to the same list, and at the end every step has been undone, so it's empty. A missing base case gives an endless recursion and a `RecursionError`. Too deep gives the same error. With an empty input you'd get one empty result, not many.

Q: When is a problem suited to dynamic programming?
- [ ] When every choice is independent
- [ ] When it can be written recursively
- [x] When the same smaller problems appear again and again, and their best answers can be combined
- [ ] When the input is sorted
> The repeated subproblems are what a cache can save. Sorted input suggests binary search or two pointers. Independent choices need no DP: take the best each time. Recursion alone isn't enough: merge sort is recursive, but its parts never repeat, so a cache gains nothing.
```

## doc: week6_algorithms/06_python_idioms_drills.md

```quiz
Q: What does `result = numbers.sort()` put into `result`?
- [ ] The sorted list
- [x] `None`
- [ ] The original order
- [ ] An iterator
> `list.sort()` changes the list itself and returns `None`, as a reminder that it modifies. `sorted(numbers)` returns a new list. The original order is gone after the call, so keep a copy if you need it. A lazy version doesn't exist, because sorting must see all elements first.

Q: Sort by points descending, then by name ascending. Which key works in one call?
- [ ] `key=lambda p: (p.points, p.name), reverse=True`
- [x] `key=lambda p: (-p.points, p.name)`
- [ ] `key=lambda p: p.points and p.name`
- [ ] `key=lambda p: (p.name, -p.points)`
> The minus turns the number round, and the name stays ascending. `reverse=True` turns *both* round, so the names come out descending. `points and name` returns the name whenever the points aren't zero, so the points are ignored. The last one sorts by name first.

Q: You need the median of one unsorted list, once. Which method is O(n) on average?
- [ ] A `Counter`
- [ ] Sort and take the middle
- [ ] A heap with all elements, popped half-way
- [x] Quickselect
> Quickselect divides around a random pivot and continues only in the part that contains the position: n + n/2 + n/4 + … is O(n). Sorting costs O(n log n), and for small lists it's still the sensible choice in Python. Popping half of a heap is also O(n log n). A `Counter` counts equal values and knows no order.
```

## doc: week7_security_design/01_owasp_web_security.md

```quiz
Q: `GET /invoices/1002` returns another customer's invoice to a logged-in user. What is missing?
- [ ] Authentication
- [ ] Encryption
- [x] A check that this object belongs to this user
- [ ] Input validation
> The user *is* authenticated; authorization for the object is missing (IDOR or BOLA). Put the owner or tenant into every query. TLS protects the way, not the decision about who may read. `1002` is a perfectly valid number, so validation of the format finds nothing.

Q: Why are bound parameters safer than escaping quotes?
- [x] The value is sent separately and is never parsed as SQL
- [ ] They encrypt the value
- [ ] They remove dangerous words such as DROP
- [ ] They're shorter to write
> With parameters the database has already understood the command when the value arrives. (psycopg2 is an exception: it quotes the values itself, on the client side.) Escaping must know every special case of every context and fails if one is forgotten. Nothing is encrypted. And nothing is removed: the text "DROP" is stored as harmless text, which is correct, because it could be somebody's comment.

Q: Your service sends webhooks to URLs that customers enter. Which risk is specific to this?
- [ ] XSS in the customer's browser
- [ ] CSRF against your admin page
- [ ] SQL injection in the URL column
- [x] SSRF: the URL points to an internal address, such as the cloud metadata service
> Your server stands inside the network and can reach what the customer can't. Check every resolved IP address, connect to that same address, and refuse redirects. XSS and CSRF happen in browsers, and no browser takes part here. SQL injection is prevented by bound parameters and is a risk of *every* field, not of this feature.
```

## doc: week7_security_design/02_authn_authz.md

```quiz
Q: Why is SHA-256 a bad choice for storing passwords, even with a salt?
- [ ] It can be decrypted
- [ ] It produces the same output for different passwords
- [x] It's fast, so an attacker can try billions of guesses per second
- [ ] It's no longer allowed for any purpose
> Password hashes must be slow and use much memory, like Argon2id. The salt stops ready-made tables and makes each user a separate target, but it doesn't slow down a single guess. A hash can't be decrypted. Known collisions don't exist for SHA-256. For signatures and checksums it's still the normal choice.

Q: What can everybody do who intercepts a normal signed JWT?
- [x] Read its content
- [ ] Extend its expiry time
- [ ] Compute the signing key
- [ ] Change the role inside
> The payload is only base64-encoded, so never put a secret into it. Changing the role or the expiry time breaks the signature, and a server that verifies correctly refuses it. The key can't be calculated from a token if it's strong. (Whoever has the token can also *use* it until it expires, which is why it travels only over TLS.)

Q: What does PKCE protect against?
- [ ] A stolen refresh token
- [x] Somebody who intercepts the authorization code and tries to exchange it
- [ ] Weak passwords
- [ ] Phishing pages
> The client sends the hash of a one-time secret at the start and must show the secret when it exchanges the code. A thief has only the code. Password strength is a matter for the login page. Phishing-resistant login needs passkeys. For stolen refresh tokens there is rotation with reuse detection.
```

## doc: week7_security_design/03_secrets_crypto_cloud.md

```quiz
Q: A database password was pushed to a public repository ten minutes ago. What is the first action?
- [ ] Make the repository private
- [ ] Tell the developer to be careful
- [ ] Delete the commit and force-push
- [x] Change the password
> Assume that somebody has it already: bots search public repositories all the time. Deleting the commit or hiding the repository doesn't take the copies back, so both come later. A warning changes no password. After the rotation, check the logs for use, then add a scanner to CI.

Q: What is stored next to the data in envelope encryption?
- [ ] The plaintext data key
- [x] The data key, encrypted with the master key
- [ ] Nothing; the key is calculated from the data
- [ ] The master key
> To read the data, you ask the key service to decrypt the small data key, and then you decrypt the data locally. The master key never leaves the service. A plaintext data key beside the data would be like a key in the lock. A key that anyone can calculate from the data protects nothing.

Q: What is the difference between an HMAC and a digital signature?
- [ ] An HMAC is broken today
- [ ] An HMAC encrypts the message
- [x] An HMAC needs a secret shared by both sides; a signature can be checked by everybody with the public key
- [ ] A signature is only for documents
> With HMAC, both sides could have created the value, so it proves origin only between these two. Only the owner of the private key can sign. Neither of them hides the message. Signatures are used for certificates, tokens and software packages too. HMAC-SHA256 is a current standard and the usual choice for webhooks.
```

## doc: week7_security_design/04_system_design_method.md

```quiz
Q: 10 million requests per day are about how many per second on average?
- [ ] 12
- [x] 120
- [ ] 1,200
- [ ] 12,000
> Divide by 86,400, or by 100,000 in your head: 10,000,000 / 100,000 = 100, more exactly 116. 12 belongs to 1 million per day, 1,200 to 100 million, 12,000 to a billion. Then multiply by 2–5 for the peak.

Q: Each request takes 200 ms, and 300 arrive per second. How many are in progress at the same time?
- [x] 60
- [ ] 300
- [ ] 1,500
- [ ] 6
> Little's law: 300 per second × 0.2 seconds = 60. So you need at least 60 workers or connections, plus a reserve. 300 would be right if each took one second. 1,500 comes from dividing instead of multiplying (300 / 0.2). 6 is an error by a factor of ten.

Q: What do you do in the first five minutes of a design interview?
- [ ] Draw load balancer, service and database
- [ ] Choose between SQL and NoSQL
- [ ] Explain the CAP theorem
- [x] Agree on the main features, the numbers, and what must never happen
> Every later decision needs a requirement behind it. A drawing before the questions is the most common reason for failing. The database follows from the access patterns, which you don't know yet. Theory without a use in this design costs time and answers nothing.
```

## doc: week7_security_design/05_system_design_drills.md

```quiz
Q: The call to the card acquirer times out. What is the state of the payment?
- [ ] Declined
- [ ] Approved
- [x] Unknown, until a query or a reversal settles it
- [ ] Created, so you can send it again
> The acquirer may have approved it and only the answer got lost. "Declined" makes the customer pay again, and the amount may be reserved twice. "Approved" gives goods away without a payment. Sending it again as a new request risks a second authorization. So you ask by your own reference, or send a reversal and repeat that until it's confirmed.

Q: Ten scheduler nodes read due jobs from one table. How do you avoid that two take the same job?
- [x] `SELECT … FOR UPDATE SKIP LOCKED`, and move the next run time in the same transaction
- [ ] Give each node its own table
- [ ] Let them both run it; that's harmless
- [ ] Elect one leader that does all the work
> Each node locks its rows, and the others skip them. A leader works too, but then nine nodes are idle and you need an election. Separate tables must be divided again whenever a node joins or fails. Running twice is harmless only if the job is idempotent, and the scheduler can't assume that.

Q: A webhook handler should answer 200 quickly. What must happen before the answer?
- [ ] All business logic
- [ ] Nothing; answer at once
- [ ] An e-mail to the operator
- [x] The signature is checked and the raw event is stored durably
> After a 200 the provider won't send the event again, so it must be safe. Business logic can be slow; a timeout makes the provider repeat the call and creates duplicates. Answering before storing loses the event if the process dies. Operators need alerts for failures, not for each event.
```

## doc: week7_security_design/06_staff_engineer.md

```quiz
Q: Which sentence shows a staff-level result?
- [ ] "I reviewed 200 pull requests."
- [x] "I wrote the retry policy down, and three teams now use it without me."
- [ ] "I know Kubernetes very well."
- [ ] "I rewrote the service in three weeks."
> The scope is larger than your own code, and the effect continues without you. A fast rewrite is good work inside one service. A number of reviews counts effort, not a change. Knowledge is a condition, not a result. Say such a sentence only if it's true; the follow-up is "which teams?".

Q: You present to a director who has three minutes. What comes first?
- [ ] The technical comparison of five options
- [ ] Your open questions
- [x] The recommendation, with cost and risk
- [ ] The history of the system
> Directors decide about money, time and risk, so begin with the conclusion and offer one alternative. The history is for engineers who want to know why. Five options pass your work on to them. Open questions belong in the discussion, after they know what you propose.

Q: The team decides against your proposal. What do you do?
- [x] State your concern clearly once, then support the decision visibly
- [ ] Build it anyway in your free time
- [ ] Say "I told you so" when it fails
- [ ] Escalate until it's accepted
> This is "disagree and commit". The team can only learn whether the decision is good if everybody really carries it out. Working around it destroys trust. Being right afterwards helps nobody; say beforehand which signal would show a problem. Escalation is for real danger, not for every disagreement.
```

## doc: tooling/03_tls.md

```quiz
Q: What does the certificate prove in a TLS handshake?
- [ ] That the company is honest
- [ ] That the server is free of malware
- [ ] That the connection is fast
- [x] That a trusted authority connects this host name with this public key
> The server then signs the handshake, which shows that it also owns the matching private key. A phishing page can have a perfectly valid certificate for *its own* name, so neither honesty nor clean software is proved. Speed depends on the network and the number of round trips.

Q: An attacker records traffic today and steals the server's private key next year. What protects the old recordings?
- [ ] HSTS
- [ ] The length of the certificate chain
- [x] Forward secrecy: each session used temporary keys that no longer exist
- [ ] The expiry date of the certificate
> In TLS 1.3 the private key only signs; the session keys come from temporary values on both sides. The chain says who trusts whom. An expired certificate changes nothing about recorded data. HSTS makes the browser use HTTPS in future and doesn't touch the past.

Q: A Python client reports "unable to get local issuer certificate", but the browser works. What is a common cause?
- [x] The server doesn't send the intermediate certificate
- [ ] The server uses TLS 1.3
- [ ] The DNS name is wrong
- [ ] The certificate has expired
> Browsers can often find or remember a missing intermediate; Python's `ssl` can't build the chain. Repair the server, never use `verify=False`. An expired certificate fails in the browser too, with another message. Python has supported TLS 1.3 for years. A wrong name gives "hostname mismatch".
```

## doc: tooling/04_websockets.md

```quiz
Q: A dashboard only *receives* updates. Which technique do you consider first?
- [ ] gRPC streaming
- [ ] A new TCP protocol
- [ ] WebSocket
- [x] Server-sent events
> SSE is one long HTTP response: it works with normal servers and proxies, and the browser reconnects by itself. A WebSocket also allows sending, which isn't needed, and you'd write reconnection and resume yourself. gRPC streaming isn't available to browsers directly. An own protocol needs a client that browsers don't have.

Q: The chat works with one server. With two servers, half of the messages don't arrive. Why?
- [ ] The browser allows only one connection
- [x] The receiver's socket is on the other server, so you need a shared channel such as Redis Pub/Sub
- [ ] WebSockets can't pass a load balancer
- [ ] The messages are too large
> A socket exists in one process. Each server must publish a message for all, and deliver to its own sockets. Load balancers can carry WebSockets if they're configured for the upgrade. Large messages would also fail with one server. Browsers permit many connections.

Q: Why send a ping every 30 seconds on an idle WebSocket?
- [ ] To renew the encryption
- [ ] Because HTTP requires it
- [x] To keep the path open and to notice dead connections
- [ ] To measure the bandwidth
> Load balancers cut idle connections, often after 60 seconds, and a phone that lost its network sends no goodbye. A tiny frame says nothing about bandwidth, only roughly about delay. TLS manages its keys itself. After the upgrade, the connection carries frames and no longer HTTP.
```

## doc: tooling/06_rpc_grpc.md

```quiz
Q: You delete a field from a protobuf message. What do you do with its number?
- [x] Mark it as `reserved`
- [ ] Renumber all fields after it
- [ ] Nothing; numbers have no meaning
- [ ] Use it for the next new field
> On the wire there are only numbers, no names. If an old client sends the old field, a new meaning for that number would read wrong data without an error. Using it again is this mistake. Renumbering changes *all* fields and breaks every client at once. The number isn't decoration; it's the contract.

Q: A gRPC call ends with `DEADLINE_EXCEEDED`. What do you know about the operation on the server?
- [ ] It will be repeated automatically
- [ ] It was rolled back
- [ ] It never started
- [x] Nothing: it may have been completed
> The client stopped waiting; the server may have finished a moment later. So writes need an idempotency key, or a query for the result. gRPC doesn't roll back anything by itself. "Never started" is one possibility among several. A retry happens only if you configure it, and then only idempotent methods should have it.

Q: Three server instances run behind an L4 load balancer, but one gets all gRPC calls of a client. Why?
- [ ] The other two have failed
- [x] The client keeps one HTTP/2 connection, and L4 balances connections, not calls
- [ ] Protobuf stores the address
- [ ] gRPC allows only one server
> All calls are streams in the same connection. Balance per call, with an L7 proxy or in the client. gRPC works with any number of servers. If the others had failed, the health check would show it. Protobuf describes data and knows no addresses.
```

## doc: tooling/07_mvc_django.md

```quiz
Q: When does `Payment.objects.filter(status="paid")` send SQL to the database?
- [x] When you iterate over it, call `len`, `list` or `bool`, or print it
- [ ] At once
- [ ] When the request ends
- [ ] When the model is saved
> A QuerySet only describes a query, so you can add more filters without cost. If it ran at once, every added filter would be one more query. The end of the request plays no role: a QuerySet that nobody reads never runs. Saving a model is a separate statement.

Q: Two requests run `account.balance -= 10; account.save()`. What is the smallest correct repair?
- [ ] Read the account again after saving
- [ ] Call `save()` twice
- [x] `Account.objects.filter(pk=…).update(balance=F("balance") - 10)`
- [ ] Wrap both lines in `transaction.atomic()`
> `F("balance")` leaves the calculation to the database, which does it in one atomic statement. Saving twice writes the same wrong value. `atomic()` alone keeps the statements together, but at Read Committed both requests can still read 100 (add `select_for_update()` and it works). Reading afterwards shows the damage and doesn't prevent it.

Q: Where should an e-mail be sent if the order is created inside `transaction.atomic()`?
- [ ] In the template
- [ ] Inside the block, before the commit
- [ ] In a `post_save` signal
- [x] In a function given to `transaction.on_commit`
> `on_commit` runs only when the order really exists. Inside the block, a rollback afterwards leaves an e-mail about an order that doesn't exist. A `post_save` signal also runs before the commit. A template only creates text. If the e-mail must never be lost, use an outbox.
```

## doc: tooling/08_fastapi_api_design.md

```quiz
Q: A FastAPI endpoint uses a blocking database driver. How should it be declared?
- [ ] `async def`, because FastAPI is async
- [x] `def`, so that it runs in the thread pool
- [ ] As a generator
- [ ] As a background task
> FastAPI runs normal functions in threads (40 per process by default), so the event loop stays free. The same call inside `async def` stops every request of the process. A generator is for streams or dependencies with cleanup. A background task runs *after* the response, so it can't deliver the data for it.

Q: Why is `OFFSET 100000 LIMIT 20` a poor way to page through payments?
- [ ] SQL doesn't allow large offsets
- [ ] It returns too many rows
- [ ] It needs a primary key
- [x] The database reads and throws away 100,000 rows, and new rows shift the pages
> Keyset pagination remembers the last row ("older than this time and ID") and jumps there with the index. Large offsets are legal, only slow. It returns 20 rows, and that's the trap: the result is small and the work isn't. A primary key is no condition for OFFSET; keyset needs a unique order.

Q: A client repeats a POST with the same `Idempotency-Key` but a different amount. What should the API do?
- [x] Refuse it with an error, because the key belongs to another request
- [ ] Change the first payment
- [ ] Execute it as a new payment
- [ ] Return the first response
> The same key promises the same operation. A stored hash (fingerprint) of the first body shows the difference. Executing it breaks the guarantee of the key. Returning the first answer hides a bug in the client, which believes that the new amount was charged. A retry must never modify a finished payment.
```

## doc: tooling/09_monolith_microservices.md

```quiz
Q: Five services must always be deployed together and read the same tables. What is this?
- [ ] A good microservice architecture
- [x] A distributed monolith
- [ ] A modular monolith
- [ ] Event-driven architecture
> It has the costs of both worlds: network errors and operations as with services, and no independence. Good services are released alone and own their data. A modular monolith has *one* deployment and clear borders in the code, which would be the better start here. Nothing in the description mentions events.

Q: What is usually the hardest part of extracting a service?
- [ ] Writing the HTTP endpoints
- [ ] Choosing the language
- [x] Separating the data
- [ ] Setting up the repository
> Joins, foreign keys and shared transactions connect the tables, so you copy, write to both, compare and then switch, step by step. Endpoints and a repository are a day of work. The language can stay the same, and it should, unless there's a strong reason.

Q: What is a good reason to split a service out of a monolith?
- [ ] The code base is old
- [ ] Other companies do it
- [ ] Functions would be easier to call over HTTP
- [x] A part needs its own release rhythm or scaling, and its boundary is stable
> A split costs network errors, tracing, contract tests and one more thing to operate, so it needs a named gain. Old code gets no better by moving it. Fashion isn't a requirement. A function call is simpler, faster and safer than any HTTP call.
```

## doc: tooling/12_git_github_actions.md

```quiz
Q: What is a branch in Git?
- [ ] A folder on the server
- [ ] A copy of all files
- [x] A small file that contains the hash of one commit
- [ ] A list of changes since `main`
> That's why creating one takes no time. The files are in the commits, which all branches share. The difference to `main` is calculated when you ask for it; Git stores snapshots, not changes. And a branch is local until you push it.

Q: You ran `git reset --hard HEAD~3` and need the commits back. What helps?
- [x] `git reflog`, then reset or branch to the old hash
- [ ] `git stash pop`
- [ ] `git revert`
- [ ] Nothing; they're deleted
> The commits still exist, only no branch points to them. The reflog lists where HEAD was, for at least 30 days for such commits. `revert` creates an opposite commit for something that's still in the history. `stash pop` returns changes that you had put aside. Only work that was never committed is really gone.

Q: Why use a commit SHA for a third-party GitHub Action instead of `@v4`?
- [ ] GitHub requires it for private repositories
- [x] A tag can be moved to other code; the hash of a commit can't
- [ ] It's faster
- [ ] Tags are limited to one per repository
> If somebody takes over the action's repository, they can move `v4` to code that reads your secrets. A SHA always means the same content; a bot can propose updates. The speed is the same. Repositories may have any number of tags. And it isn't required, unless your organisation sets such a rule.
```

## doc: tooling/13_toolchain.md

```quiz
Q: Why should an *application* have a lock file?
- [x] So that every machine installs exactly the same versions, including indirect ones
- [ ] So that nobody can update packages
- [ ] So that the code is encrypted
- [ ] So that pip works at all
> Without it, a build next month can get other versions and fail or behave differently. pip installs without a lock file too, only with whatever is newest in the allowed range. Updates remain possible, as a visible change in a pull request. It contains hashes to detect manipulation, but encrypts nothing.

Q: A worker in production hangs. Which tool shows you the current line of every thread without a restart?
- [ ] `cProfile`
- [ ] `pdb`
- [ ] `timeit`
- [x] `py-spy dump`
> `py-spy` reads the memory of a running process from outside. `cProfile` must be active from the start. `pdb` normally needs a breakpoint in the code (attaching to a running process exists only since Python 3.14). `timeit` measures small pieces of code in a new process.

Q: You maintain a *library* on PyPI. How do you declare its dependencies?
- [ ] Not at all; you mention them in the README
- [x] As compatible ranges, such as `httpx>=0.27,<1`
- [ ] With exact versions
- [ ] With the lock file of your machine
> The library is installed together with others, and an exact version would create conflicts with them. A lock file is useful for your own tests, but it isn't part of what users install. If you don't declare them, `import` fails for everybody who didn't read the README.
```

## doc: foundations/01_how_computers_run_programs.md

```quiz
Q: `f.write(data)` has returned without an error, and then the power fails. Is the data on the disk?
- [ ] No, it's only written when the program ends
- [ ] Yes, because `write` waits for the disk
- [x] Not necessarily: it may still be in a buffer or in the kernel's page cache
- [ ] Yes, if the file was small
> `write` hands the data over; the kernel writes it later. `flush()` plus `os.fsync()` asks for real storage, and that's what a database does with its log at each commit. Waiting for the disk on every write would be very slow, so it isn't the default. The size plays no role. The kernel also writes while the program is running, just at a time you don't control.

Q: What do two threads of the same process share?
- [x] The heap and the open files, while each has its own stack
- [ ] Even the stack
- [ ] Nothing; each has its own memory
- [ ] Only global variables
> Sharing makes it easy to pass data and dangerous to change it without a lock. Separate memory is the property of *processes*. Global variables are only one example: any object on the heap is reachable from both threads if they have a reference. Each thread needs its own stack, because each is in the middle of a different chain of calls.

Q: What is a page fault?
- [ ] A damaged area of the disk
- [ ] A page that the browser can't load
- [x] An access to a memory page that isn't mapped right now; often the kernel supplies it and the program continues
- [ ] Always a bug in the program
> The first use of new memory normally causes one, and nobody notices. Only an access that isn't allowed ends in a segmentation fault. Disk errors are reported in other ways. If pages must be fetched from disk all the time, the machine is *thrashing*, and you see it as extreme slowness.
```

## doc: foundations/02_data_representation.md

```quiz
Q: Why is `0.1 + 0.2 == 0.3` false in Python?
- [ ] The `==` operator doesn't work with floats
- [ ] Addition of floats is random
- [ ] Python has a rounding bug
- [x] 0.1, 0.2 and 0.3 have no exact binary fraction, so tiny rounding errors remain
> 0.1 is an endless fraction in base 2, as 1/3 is in base 10. Every language with IEEE 754 doubles behaves the same way, so it isn't a Python bug. `==` compares exactly, which is the reason you see the difference. And the result is the same in each run. For money use integers of the smallest unit or `Decimal`.

Q: A file shows "ZÃ¼rich" instead of "Zürich". What happened?
- [ ] The font has no ü
- [x] UTF-8 bytes were decoded as Latin-1
- [ ] The text was encrypted
- [ ] The file is damaged
> `ü` is two bytes in UTF-8, and Latin-1 reads each byte as one character: Ã and ¼. The bytes are still right, so decoding them as UTF-8 repairs the text. A missing letter in a font would show a box. Encrypted text would be unreadable everywhere, not only at the umlaut.

Q: Which statement about SHA-256 is true?
- [ ] Two different files can't have the same hash
- [x] The same input always gives the same hash, and finding another input with that hash is practically impossible
- [ ] It proves who created the file
- [ ] It encrypts data with a 256-bit key
> There's no key and no way back, so it isn't encryption. Collisions must exist, because endless inputs meet 2²⁵⁶ outputs; they just can't be found. It shows that a file is unchanged only if you trust the hash you compare with. For the origin you need a secret (HMAC) or a signature.
```

## doc: foundations/03_networks_from_scratch.md

```quiz
Q: You send two messages with `sock.sendall()` over TCP. What can the receiver get from one `recv()`?
- [ ] Exactly one message
- [ ] Always both messages
- [x] Any part of the byte stream: half a message, one, or both together
- [ ] An error, because two were sent
> TCP carries a stream of bytes and knows no messages. So you need framing: a length in front, or a separator. "Exactly one" is true for UDP datagrams, and TCP often looks like that in a local test, which hides the bug. Both together happens when the messages are small and quick, but there's no rule.

Q: DNS still sends some users to the old server an hour after you changed the record. The TTL is 300 seconds. Why?
- [x] Some clients keep the old address longer than the TTL, or hold open connections
- [ ] The TTL is measured in minutes
- [ ] The new record is wrong
- [ ] DNS changes need a restart of the server
> The TTL is a hint for caches, not a command. Programs such as connection pools resolve a name once and keep the connection. The unit is seconds, so 300 means five minutes. If the record were wrong, *all* new users would have the problem. For a move, lower the TTL before and keep the old server running for a while.

Q: What does a new HTTPS connection over TCP and TLS 1.3 cost before the first response byte?
- [ ] One round trip
- [ ] Nothing, if the bandwidth is high
- [ ] Ten round trips
- [x] About three round trips: TCP, TLS, and the request itself
> With 90 ms between Europe and the US that's 270 ms, and a reused connection needs only 90. One round trip is the cost *after* the connection exists. Bandwidth says how much arrives per second, not how long the first byte takes. Ten would be the case for no modern protocol; TLS 1.2 adds one.
```

## doc: foundations/04_database_internals.md

```quiz
Q: Why does a commit write to the log and not directly to the table pages?
- [ ] Tables can't be written while they're open
- [ ] To save disk space
- [x] One sequential write is fast, and after a crash the changes can be replayed from it
- [ ] The log is easier to read for people
> The changed pages lie all over the disk and are written later. The log isn't made for people; it's binary. Tables are changed in memory at once and are written in the background. And the log costs *extra* space, because every change is written twice.

Q: A reader and a writer work on the same row in PostgreSQL. What happens?
- [ ] The reader waits until the writer commits
- [ ] The writer waits until the reader has finished
- [ ] The reader gets an error
- [x] The reader sees the old version and doesn't wait
> MVCC keeps the old row version until nobody needs it. So neither blocks the other. Waiting happens between *two writers* of the same row. An error (40001) can come at higher isolation levels, usually for a transaction that writes. The price of the old versions is VACUUM.

Q: What limits VACUUM most often when a table keeps growing?
- [x] A very old open transaction that might still need the old row versions
- [ ] Too much memory
- [ ] The number of columns
- [ ] Too many indexes on other tables
> VACUUM may only remove versions that no snapshot can see. One forgotten transaction with an old snapshot holds them back in the whole database. Indexes on *this* table make vacuuming slower, but others have no influence. More memory helps it. The number of columns is irrelevant.
```

## doc: foundations/05_relational_model_sql.md

```quiz
Q: `SELECT … WHERE id NOT IN (SELECT customer_id FROM orders)` returns nothing, although some customers have no orders. Why?
- [ ] The table `orders` is empty
- [x] One `customer_id` is NULL, so the comparison is never true
- [ ] An index is missing
- [ ] `NOT IN` isn't allowed with a subquery
> "Not equal to NULL" is *unknown*, and `WHERE` keeps only *true*. Use `NOT EXISTS`. The syntax is legal, so there's no error to warn you. With an empty `orders`, all customers would be returned. An index changes the speed and never the result.

Q: What is the difference between `count(*)` and `count(note)`?
- [ ] `count(note)` counts different values
- [ ] `count(*)` is always slower
- [ ] None
- [x] `count(note)` ignores rows in which `note` is NULL
> `count(*)` counts rows. Aggregates on a column skip NULLs. Different values are counted with `count(DISTINCT note)`. And `count(*)` isn't slower; it doesn't even have to look at a column.

Q: `LEFT JOIN orders o … WHERE o.status = 'paid'` loses the customers without orders. Why?
- [ ] The join condition is wrong
- [ ] `status` needs an index
- [x] For them `o.status` is NULL, and the `WHERE` removes those rows
- [ ] `LEFT JOIN` always works like that
> The join does keep them, with NULLs on the right side; the later filter throws them away. Move the condition into `ON`. So the join itself isn't guilty, and its condition is right. An index can't change which rows come back.
```

## doc: foundations/06_distributed_systems.md

```quiz
Q: A request to another service times out. What do you know?
- [x] Only that no answer came in time; the operation may have happened
- [ ] The network is broken
- [ ] The service is down
- [ ] The request wasn't executed
> A slow server, a lost request and a lost *answer* look the same from outside. So a retry must be safe (idempotent). "Down", "not executed" and "network broken" are each possible explanations, and the mistake is to choose one. It's the reason for the state "unknown" in payment systems.

Q: Why does a lock with an expiry time need a fencing token?
- [x] A paused holder can continue after the lock has expired, and its late write must be refused
- [ ] To make the lock faster
- [ ] So that the lock never expires
- [ ] To encrypt the lock's name
> The token is a number that grows with each new holder. The storage refuses a write with a smaller number than the last one. It costs one more check, so it isn't faster. The expiry must stay; without it a crashed holder would block everybody for ever. The name of a lock is no secret.

Q: N = 3 copies, writes wait for W = 2. How many copies must a read ask, so that it surely meets the latest confirmed write?
- [ ] 1
- [x] 2
- [ ] 0
- [ ] 4
> R + W must be larger than N: 2 + 2 > 3. Then the group of the read and the group of the write share at least one copy. With one copy you may hit the one that missed the write. Zero copies return nothing, and four don't exist.
```

## doc: foundations/07_python_execution_model.md

```quiz
Q: `def add(x, items=[]): items.append(x); return items`. What does the second call `add(2)` return after `add(1)`?
- [ ] `[1]`
- [ ] An error
- [ ] `[2]`
- [x] `[1, 2]`
> The default list is created once, when the `def` line runs, and all calls share it. `[2]` is what people expect; you get it with `items=None` and `if items is None: items = []`. `[1]` would mean that the second element isn't added. No error appears, and that makes the bug so common.

Q: `count = 0` at module level, and a function contains `count += 1`. What happens when you call it?
- [ ] A new global is created
- [x] `UnboundLocalError`
- [ ] `SyntaxError`
- [ ] The global becomes 1
> An assignment anywhere in the function makes the name local for the whole function, and it's decided at compile time. Then the function reads a local that has no value yet. With `global count` the global would become 1. No new global is created without that word. The syntax is legal, so the error comes only when it runs.

Q: What does Python pass to a function when you call `f(my_list)`?
- [ ] The memory address as a number
- [ ] A copy of the list
- [x] A new name for the same list object
- [ ] The variable `my_list` itself
> So `items.append(1)` inside is visible outside, and `items = []` inside isn't. A copy would hide both, and passing the variable itself would show both. This is called *call by sharing*. The address is a detail of the implementation; your function receives an object.
```

## doc: python_concurrency.md

```quiz
Q: You must call 200 HTTP APIs, and your library is synchronous. What is the smallest good solution?
- [ ] `asyncio.gather` around the synchronous calls
- [ ] One loop, because the GIL prevents parallel waiting
- [ ] A process pool with 200 processes
- [x] A `ThreadPoolExecutor` with a limited number of threads
> Waiting releases the GIL, so threads work well here. 200 processes would each need start-up time and memory for a job that only waits. `gather` around blocking functions runs them one after another, because nothing gives the control back. The GIL limits computing, not waiting.

Q: Two threads each need locks A and B. How do you prevent a deadlock?
- [ ] Use more threads
- [x] Always take the locks in the same order
- [ ] Take B only on weekdays with little traffic
- [ ] Use `RLock` for both
> A deadlock needs a circle: one holds A and wants B, the other holds B and wants A. One global order makes the circle impossible. An `RLock` lets the *same* thread take a lock twice, which is another problem. More threads increase the risk. Less traffic makes it rarer, so it's only harder to find.

Q: What does `future.result()` do if the function in the pool raised an exception?
- [ ] It returns the exception object
- [ ] It logs the error and returns
- [x] It raises that exception in the thread that calls it
- [ ] It returns `None`
> The error is kept in the future until somebody asks. That also means: if you never call `result()`, you never see the error. It isn't returned as a value; `future.exception()` does that. Nothing is logged by itself, so check all your futures.
```

## doc: python_memory_management.md

```quiz
Q: `sys.getrefcount(x)` traditionally returns one more than you expect. Why?
- [x] The argument of the call is a reference too
- [ ] The garbage collector holds one
- [ ] `x` is part of a cycle
- [ ] Python counts from one
> While the function runs, its parameter refers to the object as well. (Since Python 3.14 the interpreter can skip this for a local variable, so don't rely on the exact number.) The counting itself has no offset. The collector doesn't own references; it only calculates with the counts. A cycle would add references that exist permanently, and they'd be real ones.

Q: What does `__slots__` save?
- [ ] The reference count of each object
- [x] The dictionary of each instance, so many small objects need less memory
- [ ] The time to import the module
- [ ] The memory of the class object
> With fixed attributes, the values lie directly in the object. It pays with many thousands of instances. Importing isn't faster. The class itself gets slightly larger, because it holds a descriptor per slot. Every object keeps its reference count and its type pointer. If a parent or a subclass has no slots, the dictionary is back.

Q: You want a cache that doesn't keep its objects alive. What do you use?
- [ ] A normal dict
- [ ] `functools.cache`
- [x] `weakref.WeakValueDictionary`
- [ ] A global list
> A weak reference doesn't count, so the entry disappears when nobody else uses the object. A normal dict, a `functools.cache` and a list hold strong references, and that's a classic memory leak in a long-running service: the cache only grows.
```

## doc: python_metaclass_and_lazy_evaluation.md

```quiz
Q: You iterate twice over the same generator. What does the second loop do?
- [x] Nothing: the generator is exhausted
- [ ] It waits for new values
- [ ] It starts again from the beginning
- [ ] It raises an error
> A generator is an iterator with one position, and it's at the end. Because there's no error, the bug is silent: the second sum is simply 0. A list, or calling the generator function again, gives you a new start. It can't wait for values either, because its code has finished.

Q: Which tool should register every subclass of a base class automatically, if you want the simplest one?
- [ ] A generator
- [ ] A context manager
- [ ] A metaclass
- [x] `__init_subclass__`
> The method runs once for each new subclass, and any reader understands it in ten seconds. A metaclass can do the same and more, but it's harder to read and can conflict with another metaclass. Generators produce values, and context managers set something up and clean it up; neither has to do with creating classes.

Q: What does a context manager guarantee?
- [ ] That the resource is created only once
- [ ] That no exception is raised in the block
- [x] That the cleanup in `__exit__` runs when the block ends, also after an exception
- [ ] That the block runs in its own thread
> Files, locks and transactions are released on every way out. Exceptions still happen; they're passed on, unless `__exit__` returns a true value. No thread is started. And each `with` calls the function again, so you normally get a new resource each time.
```

## doc: python_typing_modern_features.md

```quiz
Q: A function has the parameter `amount: int`, and you call it with `"5"`. What does Python do at run time?
- [ ] It converts the string to 5
- [x] It runs the function; only a type checker reports the mistake
- [ ] It refuses to import the module
- [ ] It raises a `TypeError` at the call
> Annotations are information for tools such as mypy or pyright, and for libraries that read them. An error comes later, if the code does something that a string can't do. Conversion is what *pydantic* does at the border of your system. The import works, because nothing is checked there.

Q: A class from a library has the right methods but doesn't inherit from your interface. Which kind of interface accepts it?
- [x] A `Protocol`
- [ ] A `TypedDict`
- [ ] A dataclass
- [ ] An abstract base class
> A Protocol looks at the *shape*: right methods with right types are enough. An abstract base class wants inheritance or an explicit registration. A `TypedDict` describes the keys of a dictionary. A dataclass is a way to write classes with fields, not an interface.

Q: What is the difference between `Any` and `object` as a parameter type?
- [ ] None
- [ ] `Any` is stricter
- [ ] `object` accepts only class instances, not numbers
- [x] With `object` you must check the type before you use the value; `Any` switches the checks off
> Both accept every value. After `value: Any`, the checker allows `value.foo()` without knowing whether it exists, and the uncertainty spreads to everything you derive from it. `Any` is therefore the *less* strict one. Numbers are objects too in Python, so `object` accepts them.
```
