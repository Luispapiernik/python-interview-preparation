# Foundations 4 — Database Internals: How a Database Actually Stores and Protects Data

> Week 1 teaches you to *use* transactions, indexes, and EXPLAIN. This chapter builds the machine underneath so those behaviors are derivable instead of memorized: pages and buffer pools, B-trees from first principles, the WAL, and how MVCC implements isolation. PostgreSQL is the concrete example; other engines make different choices, and the text says so where it matters.
>
> **You should already have** Foundations 1 (memory hierarchy, and the gap between "written" and "durable"), Foundations 2 (bytes, hashing), and enough SQL to read a `SELECT` and a `BEGIN … COMMIT`.
>
> **How to study it.** Two sittings: §1–§4 (pages, B-trees, the WAL — *finding* data and *keeping* it), then §5–§8 (MVCC, isolation, the planner — *seeing* the right data and *planning* the work). Do the labs in §10 against a throwaway PostgreSQL container.

## 1. The problem statement

A database is often introduced through a friendly abstraction:

```sql
INSERT INTO customers (name) VALUES ('Ada');
SELECT * FROM customers WHERE id = 42;
```

The abstraction is useful because application developers should not have to manage disk blocks, crash recovery, or concurrent readers manually. But the abstraction can become dangerous if we forget that those things still have to happen somewhere.

A database must answer several difficult questions:

- Where do the bytes representing a row live?
- How can the database find one row without reading the entire table?
- What happens if the machine loses power halfway through a transaction?
- How can two users read and modify data at the same time without seeing nonsense?
- How does the database decide whether an index lookup is actually cheaper than scanning a table?
- Why can a database be logically correct but still become slow, bloated, or unavailable?

The chapter follows the path of a database operation:

1. A query asks for data.
2. The database locates the relevant pages, ideally through an index.
3. Pages are obtained from the buffer pool or read from storage.
4. MVCC determines which row versions the transaction is allowed to see.
5. The query planner and executor determine how the work is performed.
6. If the transaction modifies data, WAL records protect the change against crashes.
7. Background processes eventually flush pages, checkpoint, vacuum obsolete versions, and maintain the storage structures.

The sections are related. Pages explain why indexes matter. WAL explains how dirty pages can be written later without sacrificing durability. MVCC explains how readers can keep seeing a stable view while writers create new versions. The planner estimates the cost of moving through all these structures.

### 1.1 What is a database trying to guarantee?

A database promises four things:

1. **Durability** — once a transaction is acknowledged as committed, its effects should survive a crash, subject to the database's configured durability guarantees.
2. **Consistency** — declared rules and application invariants should remain true when a transaction commits.
3. **Concurrency** — many clients should be able to read and write without corrupting one another's work or unnecessarily blocking each other.
4. **Queryability** — the system should locate and combine the required data without repeatedly scanning everything.

These requirements are not independent. A design that makes writes extremely cheap may make reads more expensive. A design that gives every reader a perfectly stable view may need to retain old data versions longer. A design that acknowledges a write before it is physically durable may reduce latency but accept a small data-loss window.

The important engineering habit is to ask: **which guarantee is this mechanism providing, and what does it cost?**

### 1.2 The three hostilities of the hardware

And it has to keep those promises on hardware that fights back, in three ways.

#### RAM is fast but volatile

RAM is excellent for caching pages and holding intermediate computation. But ordinary RAM loses its contents when power is lost. Therefore, a database cannot say that a transaction is durable merely because the updated row is currently present in memory.

#### Persistent storage is durable but slower and block-oriented

An SSD is much slower than RAM for an individual access. It also works most efficiently when the operating system and device transfer blocks rather than arbitrary individual bytes. The exact latency varies enormously with hardware, queue depth, access pattern, filesystem, virtualization, and caching. A figure such as roughly 100 microseconds is only an illustrative order of magnitude, not a promise.

The practical consequence is that databases organize data into pages and try to avoid unnecessary storage reads and writes.

#### The operating system and storage stack complicate durability

A successful write call does not necessarily mean that the bytes have reached non-volatile media. Data may still be in an operating-system page cache or a device cache. A database therefore needs explicit durability mechanisms, such as flushing the relevant log data and relying on correctly implemented storage barriers and flush operations.

This is why `fsync` and related mechanisms matter. They ask the operating system to make prior writes durable according to the platform's guarantees. They are not magic: broken hardware, misconfigured virtualized storage, or devices that misreport flush completion can still undermine durability.

### 1.3 Map requirements to mechanisms

| Requirement | Main mechanisms in this chapter | What they accomplish |
|---|---|---|
| Durability | WAL, commit records, flushes, checkpoints, recovery | Reconstruct committed changes after a crash |
| Consistency | Constraints, transactions, isolation, application invariants | Prevent invalid committed states |
| Concurrency | MVCC, row locks, snapshots, deadlock detection | Coordinate simultaneous readers and writers |
| Queryability | Pages, buffer pool, indexes, statistics, query planner | Reduce the amount of data that must be visited |

No one mechanism solves everything. An index does not make a transaction durable. WAL does not decide whether a business rule is valid. MVCC does not eliminate all locks. A query planner does not create missing indexes or correct inaccurate data statistics by itself.

#### A useful mental model

Think of a database as coordinating three kinds of work:

- **Finding data:** pages, buffer pool, indexes, scans, joins.
- **Deciding which data is valid to see:** transactions, snapshots, MVCC, locks.
- **Making changes survive failure:** WAL, flushes, checkpoints, recovery.

Most database performance and correctness problems can be traced to one or more of these areas.

### 1.4 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

A database is a program that keeps structured data **durable** (survives crashes), **consistent** (invariants hold), **concurrent** (many writers at once), and **queryable** (find things without scanning everything) — on hardware that fights back: RAM is fast but volatile, disks are durable but slow (SSD ~100 μs, and only in page-sized units), and the OS lies about when writes are durable (Foundations 1 §6). Every structure in this chapter is one of those four requirements meeting one of those three hostilities.

---

## 2. Pages and the buffer pool

### 2.1 Why does a database use pages instead of reading one row at a time?

Imagine a table containing ten million customer records. A row might be only a few hundred bytes. It may seem natural to ask the disk for exactly the bytes belonging to one row.

Physical storage does not work like an infinitely precise, equally fast byte-addressable RAM. Storage devices and operating systems transfer data in blocks. Reading a small region often means reading a larger region around it. Furthermore, nearby data is likely to be useful soon, so grouping data improves locality.

A database therefore organizes table and index data into fixed-size or otherwise structured **pages**. In PostgreSQL, the standard database block size is commonly 8 KB, although this is a build-time property and should not be treated as universal across database systems.

A page is the unit that the database manages for many storage operations. It normally contains:

- A page header with metadata.
- A directory or set of item pointers describing where tuples or index entries are located.
- The actual row versions or index entries.
- Free space available for future changes.

The exact internal layout differs between heap pages, B-tree pages, and other page types.

Conceptually, a heap page might look like this:

```text
+--------------------------------------------------+
| Page header                                      |
+--------------------------------------------------+
| Item pointer 1 -> location of tuple version A    |
| Item pointer 2 -> location of tuple version B    |
| Item pointer 3 -> location of tuple version C    |
+--------------------------------------------------+
|                                                  |
| Tuple data grows from one side of the page       |
|                                                  |
| Free space                                       |
|                                                  |
+--------------------------------------------------+
```

This is a conceptual diagram, not a byte-accurate PostgreSQL page specification. The key idea is that a page contains multiple records and metadata that lets the database locate them.

### 2.2 Heap files: where table rows live

In PostgreSQL, an ordinary table is commonly stored as a **heap**. Here, “heap” does not mean the heap data structure used in algorithms. It means that rows are stored in pages without the table itself being globally sorted by a particular indexed column.

A row's physical location can be described by a tuple identifier (often called a TID or CTID in PostgreSQL), conceptually identifying a page and an item position within that page.

This distinction matters:

- A table's logical identity is usually represented by a primary key or another key.
- Its physical location is an implementation detail.
- Updates can create a new row version and may change where a version is stored.
- An index helps map a key to a physical row location.

Do not use a physical tuple location as a durable application identifier. It is not a substitute for a primary key.

### 2.3 The buffer pool: a database-managed cache

Reading from storage repeatedly would be expensive. The database therefore keeps recently used pages in RAM in a **buffer pool** (PostgreSQL terminology commonly refers to shared buffers).

A simplified read path is:

```text
SQL query
   |
   v
Need a particular table/index page
   |
   v
Is the page already in the buffer pool?
   |                         |
  yes                        no
   |                         |
   v                         v
Use cached page          Read page from storage
   |                         |
   +------------+------------+
                |
                v
          Continue query
```

A **buffer hit** means the required page was already cached. A **buffer read** means the database had to obtain the page from storage. In PostgreSQL's `EXPLAIN (ANALYZE, BUFFERS)`, the buffer counters help reveal how much page activity a plan caused.

A buffer hit is not literally a fixed 100-nanosecond operation, and a buffer read is not always a fixed 100-microsecond operation. Those are illustrative comparisons. Real costs depend on CPU cache behavior, memory pressure, storage, virtualization, concurrency, and whether the operating system or device has additional caches.

### 2.4 Dirty pages and delayed writes

When a transaction modifies a row, the database often changes the relevant page in memory first. That page becomes **dirty**: its in-memory contents differ from the version currently stored on disk.

The database does not need to synchronously write the entire data page for every transaction commit. It can flush dirty pages later. This is a major performance advantage, but it creates a critical question:

> If the database acknowledges a commit before the modified data page reaches storage, how can it guarantee that the committed change survives a crash?

The answer is the write-ahead log, covered in §4.

The buffer pool therefore has two related responsibilities:

- Cache clean pages so future reads can avoid storage access.
- Hold dirty pages until they can be safely written to the data files.

Background writers and checkpoints help control how dirty pages are flushed. The WAL makes delayed data-page writes safe.

### 2.5 Why page counts matter more than row counts

A query that returns 100 rows is not automatically cheap. Those rows might be scattered across 100 different pages. Another query might return 1,000 rows that are packed into a small number of adjacent pages.

The database's work is often better understood in terms of:

- How many index pages it visits.
- How many table/heap pages it visits.
- Whether those pages are already cached.
- Whether access is sequential or random.
- How much CPU work it performs after loading the pages.

This explains why `EXPLAIN (ANALYZE, BUFFERS)` is so useful: it helps connect a SQL query to the physical page activity that it caused.

#### Example: two queries with the same number of returned rows

Suppose a table contains a million rows.

- Query A returns 500 adjacent rows that happen to occupy 8 heap pages.
- Query B returns 500 rows distributed across 500 different heap pages.

Both return 500 logical rows, but Query B may require far more page accesses. If those accesses are random and not cached, Query B can be substantially more expensive.

The database does not simply optimize for the number of rows returned. It optimizes for estimated execution cost, of which page access is a major component.

### 2.6 The working set and database capacity

The **working set** is the set of pages a workload repeatedly needs over a relevant period.

If the hot working set fits in RAM, frequently used pages can remain cached. If it does not, the database repeatedly evicts pages that it soon needs again. This can create cache churn and a pattern similar to the memory thrashing discussed in earlier foundations.

This is why “Does the working set fit in memory?” is often a more useful capacity question than “How large is the database?”

A 2 TB database may have a 20 GB hot working set. A much smaller database may have a workload that touches nearly every page continuously. Their memory requirements are not determined by database size alone.

#### When this knowledge is useful

- Investigating why a query becomes slower after the database grows.
- Understanding why a warm-cache benchmark differs from a cold-cache benchmark.
- Interpreting buffer hit/read counters.
- Reasoning about memory sizing and cache pressure.
- Understanding why a query returning few rows can still perform many reads.

### 2.7 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

Databases read and write disks in **pages** (Postgres: 8 KB) — never single rows — because storage devices transfer in blocks and the memory hierarchy rewards locality. A table is a file of pages ("heap file" in Postgres), each page holding row versions plus a small directory.

The **buffer pool** is the database's own cache of pages in RAM. Every read goes through it (hit = ~100 ns, miss = a disk read); every write dirties a page in it, flushed to disk later. Two consequences you'll use constantly in Week 1:

- **The cost of a query is roughly the number of pages it touches.** `EXPLAIN (BUFFERS)` shows hit vs read counts; an index's entire value proposition is touching fewer pages.
- **"The working set fits in RAM" is the single most important capacity question** for a database — it's Foundations 1's thrashing story at the storage layer.

---

## 3. B-trees, from first principles

### 3.1 The problem: find one record among a billion

Suppose a table has one billion customer records and you need the customer with ID `847201`.

A full table scan may have to inspect a huge amount of data. If the database has no useful index, this may be unavoidable.

A sorted array suggests binary search. Binary search is efficient in terms of comparisons:

`O(log₂ n)`

For one billion entries:

`log₂(1,000,000,000) ≈ 30`

Thirty comparisons sounds small. But a database index is not searching an array already loaded into RAM. If each step requires a random page read, roughly 30 storage page accesses can still be expensive.

The database needs a structure that reduces the number of page reads, not merely the number of comparisons.

### 3.2 The key idea: make the tree wide, not tall

A binary search tree has a branching factor of approximately two. A disk-oriented tree can store many sorted keys in one page and use each key to direct the search to one of many child pages.

This is the intuition behind a **B-tree family** index.

A node might contain hundreds of separator keys and child pointers. If a node has a fan-out of 500, each level can direct the search into one of roughly 500 regions.

A rough illustration:

```text
                         [root page]
                     /    |    |    \
                    /     |    |     \
             [child]  [child] ... [child]
               /         |             \
          [leaf]      [leaf]          [leaf]
```

The tree is wide, so it remains shallow. With fan-out around 500:

- One level can address about 500 child regions.
- Two levels can address about 250,000 regions.
- Three levels can address about 125 million regions.
- Four levels can address about 62.5 billion regions.

These are rough capacity illustrations, not exact PostgreSQL sizing calculations. Real fan-out depends on key width, page overhead, fill factor, tuple metadata, and the number of entries that fit in each page.

The important point is that a billion keys can be reached with only a few tree levels. The root and upper levels are frequently accessed and are therefore likely to remain cached. A lookup may need only one or a small number of actual storage reads when the upper levels are in memory.

### 3.3 Why is the tree balanced?

If one branch were much deeper than another, some lookups would be much more expensive than others. B-tree algorithms maintain balance as keys are inserted and removed.

When a page becomes too full to accept another entry, the database can **split** it:

1. Entries are divided between two pages.
2. A separator key is inserted into the parent.
3. If the parent is full, it may split too.
4. If the root splits, a new root can be created and the tree grows one level taller.

The tree remains balanced: leaf pages are kept at the same depth.

This is the core maintenance cost behind the index. The database must keep the structure ordered and balanced while rows are inserted, updated, and deleted.

#### B-tree versus B+ tree terminology

Database documentation and engineering discussions sometimes use “B-tree” as a broad term for this family of balanced, page-oriented search trees. Many database implementations, including PostgreSQL's standard B-tree index, have a B+ tree-like organization in which internal pages guide the search and leaf pages contain the index entries used to find table rows. The conceptual lesson remains the same: high fan-out keeps the structure shallow, and sorted leaves support ordered traversal.

### 3.4 Why range scans work well

A B-tree does more than find one exact key. Its entries are ordered.

For a query such as:

```sql
SELECT *
FROM orders
WHERE created_at >= TIMESTAMP '2026-01-01'
  AND created_at <  TIMESTAMP '2026-02-01'
ORDER BY created_at;
```

The database can:

1. Navigate down the tree to the first key in the requested range.
2. Read successive leaf entries in key order.
3. Stop when it reaches the end of the range.

Many B-tree implementations link or otherwise efficiently navigate neighboring leaf pages. The database does not need to restart from the root for every matching key.

You will hear that range scans are "free" on a B-tree. That is shorthand for "no extra lookups": a range scan still costs a tree descent plus the work of reading matching index entries and, often, fetching table pages. Its approximate shape is often described as:

`O(log n + k)`

where `k` is the number of entries in the range. If the range returns most of the table, a sequential scan may be cheaper.

### 3.5 Composite indexes and the left-prefix rule

Consider an index on:

```sql
CREATE INDEX idx_orders_customer_status_created
ON orders (customer_id, status, created_at);
```

The index is ordered lexicographically:

1. First by `customer_id`.
2. Within each customer, by `status`.
3. Within each customer/status group, by `created_at`.

A simplified ordering might look like:

```text
(customer=10, status='closed', date=Jan 03)
(customer=10, status='open',   date=Jan 02)
(customer=10, status='open',   date=Jan 11)
(customer=11, status='closed', date=Jan 07)
(customer=11, status='open',   date=Jan 01)
(customer=11, status='open',   date=Jan 18)
```

This order explains the **left-prefix rule**.

The index naturally supports searches beginning with the first column:

```sql
WHERE customer_id = 10
```

It can also support a prefix of the index:

```sql
WHERE customer_id = 10 AND status = 'open'
```

And all three columns:

```sql
WHERE customer_id = 10
  AND status = 'open'
  AND created_at >= TIMESTAMP '2026-01-01'
```

But a condition on `status` alone is not a contiguous region of the index. The `'open'` entries are scattered among customer groups. (PostgreSQL 18 added *skip scan*, which can probe the index once per distinct leading value — useful when the leading column has few values.) Still, the index's natural ordering does not make `status`-only lookup equivalent to a direct left-prefix lookup.

#### Equality columns before a range column

Suppose the workload is:

```sql
SELECT *
FROM orders
WHERE customer_id = 10
  AND status = 'open'
  AND created_at >= TIMESTAMP '2026-01-01';
```

An index ordered as `(customer_id, status, created_at)` is a natural fit:

- The first two conditions narrow the search to one customer/status group.
- The date range then identifies a contiguous section inside that group.

A range condition on an earlier index column can make later columns less useful for narrowing the scan, because after the range begins the later keys are ordered only within each value of that earlier column.

This is the intuition behind the common design heuristic:

> Put columns commonly constrained by equality before the first range-constrained column, then consider ordering and selectivity.

This is a heuristic, not a universal recipe. Real index design must consider the actual query workload, sort direction, null ordering, partial indexes, included columns, data distribution, and the database's planner.

### 3.6 Why every index has a write cost

An index is an additional data structure that must remain consistent with the table.

When a row is inserted, the database may need to add an entry to every applicable index. When an indexed column changes, the database may need to remove or invalidate the old entry and add a new one. Deletes also affect index visibility and later cleanup.

Consequences include:

- More storage consumption.
- More WAL generation.
- More page modifications and cache pressure.
- More work during inserts and updates.
- More maintenance and vacuum work.
- Potentially more contention on heavily modified index pages.

An index is therefore not “free insurance.” It is a workload trade-off: faster reads for certain access patterns in exchange for write and storage costs.

This is why creating an index for every column is usually a poor strategy.

### 3.7 Other index types: different structures for different questions

A B-tree is the default because ordered keys support many common operations: equality, ranges, ordering, and prefix searches. But not all data queries are naturally ordered-key lookups.

#### Hash indexes

A hash index maps a key through a hash function to a location. Its natural use is equality lookup:

```sql
WHERE account_id = 42
```

It does not provide the same ordered traversal for ranges such as `account_id BETWEEN 10 AND 20`.

#### GIN indexes

A Generalized Inverted Index is useful when one row contains multiple searchable elements, such as array elements, JSONB keys/values, or text-search tokens.

For example, if a JSON document contains a set of tags and you want to find documents containing a particular tag, a GIN index may fit the query shape better than a B-tree.

#### BRIN indexes

A Block Range Index summarizes values across ranges of table blocks. It is useful for very large tables where physical row order correlates with the indexed value—for example, append-heavy event data where newer timestamps tend to be stored in later pages.

BRIN indexes are often much smaller than B-tree indexes, but they are less precise: they identify block ranges that may contain matching rows, after which the database rechecks rows.

#### The general lesson

Choose an index based on the shape of the question, not merely on the data type of a column.

- Need ordered equality/range access? B-tree is a strong default.
- Need membership or containment inside composite values? Consider GIN or another specialized index.
- Need a compact summary over naturally ordered huge tables? Consider BRIN.
- Need equality-only access with a suitable workload? A hash index may be relevant.

The database's supported index types and exact behavior vary by engine and version.

### 3.8 LSM trees: why would a database choose something other than a B-tree?

B-trees are excellent general-purpose structures, but they require the engine to maintain ordered pages as writes arrive. Under workloads with very high write rates, random page updates can become expensive.

Some storage engines choose a different architecture: the **Log-Structured Merge tree**, or LSM tree.

Examples of systems and engines that use LSM-family designs include RocksDB, LevelDB, and storage layers used by Cassandra. The exact architecture differs among products.

### 3.9 LSM trees: the basic write path

A simplified LSM write path is:

1. A new key/value update is appended to a write-ahead or commit log.
2. The update is placed in an in-memory sorted structure, often called a memtable.
3. When the memtable reaches a threshold, it is flushed to disk as an immutable sorted file, often called an SSTable.
4. More writes create more sorted files.
5. Background **compaction** merges files, resolves obsolete versions, and controls the number and size of files.

```text
Incoming writes
      |
      v
 Append log + in-memory sorted memtable
      |
      | memtable fills
      v
 Immutable sorted file on disk
      |
      | more flushes
      v
 Several sorted files
      |
      | background compaction
      v
 Fewer, larger, reorganized sorted files
```

The main advantage is that writes can often be handled as sequential appends and in-memory updates rather than repeatedly modifying arbitrary on-disk tree pages.

### 3.10 LSM trees: why reads can become more complicated

A key may exist in the memtable and in one or more immutable files. A read may need to consult several places to determine the newest visible value.

A **Bloom filter** can help answer a useful question:

> Is this key definitely not in this file, or might it be present?

A Bloom filter can produce false positives (it may say “possibly present” when the key is absent), but a correctly configured Bloom filter does not produce false negatives. It can therefore avoid unnecessary file lookups.

Compaction also reduces read amplification by merging files and removing obsolete entries, but it consumes background I/O and CPU.

### 3.11 B-tree or LSM: the trade-off

| B-tree-oriented design | LSM-oriented design |
|---|---|
| Maintains ordered tree pages during updates | Buffers writes and flushes sorted immutable files |
| Often provides predictable read paths | Reads may consult multiple levels/files |
| Strong general-purpose point and range lookup | Often attractive for write-heavy workloads |
| Page splits and random page modifications can matter | Compaction creates background write amplification |
| Index maintenance is immediate in the tree | Some maintenance is deferred into compaction |

LSM trees are not simply “faster” than B-trees. They shift costs. They can improve write throughput for certain workloads while making reads, compaction, space usage, and latency behavior more complex.

A senior-level design answer should connect the structure to the workload:

- High write volume and append-heavy patterns may favor LSM designs.
- Read-heavy, ordered access patterns may favor B-tree designs.
- The actual decision depends on read/write ratio, latency objectives, data size, compaction behavior, consistency needs, and operational constraints.

### 3.12 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

You need to find one row among a billion without reading a billion. Sorted data + binary search gives O(log₂ n) ≈ 30 *disk reads* — still too many. The fix: make the tree **wide instead of tall**.

A **B-tree** stores hundreds of sorted keys per node, sized so one node = one page. With fan-out ~500, a billion keys need height **3–4** — three or four page reads to find anything, and the top levels live permanently in the buffer pool, so often it's one actual disk read. Nodes split when full (growing the tree upward), keeping it always balanced. That is the entire trick; everything else is bookkeeping.

Properties that follow (these become Week 1's index rules):

- **Range scans are nearly free**: leaves are in key order (and linked), so `BETWEEN`, `ORDER BY key`, and prefix queries walk leaves sequentially.
- **The left-prefix rule**: a composite index on `(a, b, c)` is sorted by a, then b, then c — usable for conditions on `a`, `a,b`, `a,b,c`, but not `b` alone (the b's are scattered across all a's). Equality columns first, the range column last: a range on `a` leaves the b-order useless below it.
- **Every index taxes every write**: INSERT/UPDATE/DELETE must maintain each B-tree. Indexes are bought with write throughput and storage.
- Other index types answer other shapes (hash: equality only; GIN: contains/membership over arrays and JSON; BRIN: huge naturally-ordered tables) — the B-tree is the default because *sorted order* answers the most question shapes.

**LSM trees** — the other storage-engine family (Cassandra, RocksDB, LevelDB): writes append to a memtable flushed as sorted immutable files, compacted in the background; reads may consult several files (Bloom filters keep this cheap). Trade: much faster writes, slower/more-variable reads — the standard "write-optimized vs read-optimized" storage answer, worth one fluent paragraph in any design interview.

---

## 4. The WAL: durability and atomicity

### 4.1 The problem: a commit cannot wait for every data page

Return to the dirty-page problem (§2.4). Suppose a transaction changes a row. The database updates a page in RAM. If it had to synchronously write every changed table and index page to durable storage before acknowledging every commit, transaction latency could become very high. A single transaction may affect multiple pages scattered across different files.

The database needs a cheaper way to make the change recoverable.

The **write-ahead log (WAL)** is the central answer.

### 4.2 The write-ahead rule

The essential rule is:

> Before a modified data page is allowed to reach durable storage, the log records needed to redo that modification must already have reached durable storage.

For a normal synchronous commit, the database also ensures that the transaction's commit record is durable before reporting successful commit to the client.

This is the key distinction:

- The database does not need to flush every modified table page before acknowledging the transaction.
- It does need to make the relevant WAL durable according to the configured commit policy.

WAL is append-oriented. Sequential writes are generally much more efficient than forcing many scattered data-page writes at commit time.

### 4.3 A simplified transaction timeline

Imagine a transaction that transfers 100 units from account A to account B.

```text
1. Read account A and account B pages
2. Create/update row versions in database buffers
3. Generate WAL records describing the changes
4. Generate a commit record
5. Flush the required WAL through the commit record
6. Acknowledge COMMIT to the client
7. Data pages are written to their table/index files later
```

The exact internal order and grouping are more detailed than this conceptual sequence. Databases can group multiple transactions' log flushes together (group commit), and some WAL records may be generated as changes are made. The durable commit point is the important boundary.

### 4.4 What happens if the database crashes?

Consider several possible crash moments.

#### Crash before the transaction's commit record is durable

After restart, recovery cannot treat the transaction as committed. Any physical changes that made it into data pages must not become logically visible as a committed transaction. PostgreSQL's transaction-status and MVCC mechanisms help establish that visibility.

#### Crash after the commit record is durable, but before data pages are flushed

This is the case WAL is designed to handle.

The database restarts and performs crash recovery. It reads WAL records and **replays** the necessary changes to bring data pages forward to a state consistent with the durable log. The transaction remains committed even if its data pages had not reached their final locations before the crash.

#### Crash after both WAL and data pages are durable

Recovery still runs as needed, but the relevant data changes may already be present. WAL records include information that allows recovery to determine and safely redo operations.

### 4.5 Redo, not necessarily undo

It is tempting to imagine that recovery always reverses every incomplete transaction. That is not the right mental model for PostgreSQL.

PostgreSQL uses WAL for **redo**: replay logged changes to restore database pages to a state consistent with the log. It does not generally maintain a traditional undo log that reverses every physical change made by an aborted transaction.

With MVCC, an aborted transaction's row versions are not visible to other transactions. They can remain physically present for a while and are later reclaimed by vacuum.

This distinction explains why rollback can be relatively cheap in PostgreSQL compared with an engine that must physically undo every modified record. But calling rollback strictly O(1) is shorthand, not a mathematical guarantee for every transaction size and every side effect. The engine still has transaction bookkeeping, locks to release, subtransaction considerations, and eventual cleanup.

### 4.6 Checkpoints: limiting recovery work

If the database had to replay the entire WAL history from the beginning after every crash, recovery would become increasingly expensive.

A **checkpoint** establishes a recovery point. During checkpoint processing, the database ensures that dirty buffers from the relevant earlier period have been written out and that the checkpoint information is safely recorded. This allows recovery to begin from a more recent position in the WAL rather than replaying the complete history of the database.

A useful conceptual description is:

> A checkpoint is a coordinated point at which the database has made the necessary earlier data-page state durable and recorded where recovery can safely begin.

The shorthand “everything before here is on disk” is useful but should not be interpreted as “every transaction before the checkpoint was written as one atomic table-file operation.” Checkpoints involve WAL positions, dirty-page flushing, ordering, and recovery metadata.

Checkpoints are important for two reasons:

- **Recovery time:** more frequent checkpoints can reduce how much WAL must be replayed after a crash.
- **I/O behavior:** aggressive checkpointing can create bursts of data-page writes; too much checkpoint pressure can hurt latency and throughput.

The database balances recovery objectives against write behavior.

### 4.7 Replication and WAL

In PostgreSQL physical replication, a standby can receive WAL generated by the primary and replay it to maintain a physical copy of the database.

Conceptually:

```text
Primary database
      |
      | WAL stream
      v
Standby receives WAL
      |
      v
Standby replays WAL
      |
      v
Standby data files advance toward primary state
```

This gives a useful interpretation of **replication lag**: the standby may have received or replayed WAL only up to a point behind the primary.

A precision worth keeping in mind:

- Physical replication replays WAL at the storage/physical level.
- Logical replication communicates logical row changes through a different mechanism and has different capabilities and limitations.
- Synchronous and asynchronous replication have different acknowledgement and data-loss characteristics.

So “replication is WAL shipping” is a good description of PostgreSQL physical replication, not a universal definition of all database replication.

### 4.8 `synchronous_commit = off`: trading durability latency for a loss window

In PostgreSQL, `synchronous_commit` controls whether a transaction waits for its commit WAL record to be flushed locally before reporting success, with additional behavior depending on replication configuration.

With `synchronous_commit = off`, PostgreSQL may acknowledge a transaction before its commit record has been flushed to durable storage. A crash can therefore lose some recently acknowledged transactions.

This setting does **not** mean the database knowingly accepts arbitrary corruption or that the database stops using WAL. It changes the durability timing guarantee. The database can recover to a consistent state, but the most recent acknowledged commits may be absent.

The engineering question is not “Is this setting good or bad?” It is:

- Is losing a small amount of recently acknowledged data acceptable?
- What is the business impact of that loss?
- Is the latency improvement meaningful for this workload?
- Are replication and failover guarantees understood?

For financial ledgers, orders, or other critical records, weakening commit durability may be unacceptable. For some telemetry or cache-like workloads, it may be a deliberate trade-off.

### 4.9 WAL is not the same thing as a backup

WAL enables crash recovery and can support point-in-time recovery when combined with a base backup and retained WAL. But a WAL stream alone is not a complete backup strategy.

A production recovery strategy should distinguish:

- Crash recovery after an unexpected process or machine failure.
- Replication for availability and read scaling.
- Backups for restoring after deletion, corruption, operator error, or larger failures.
- Point-in-time recovery for restoring to a chosen moment.

Replication can faithfully copy an accidental deletion. Backups and point-in-time recovery address a different problem.

### 4.10 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

The **write-ahead log** is an append-only file with one rule: **the log record of a change reaches durable storage (fsync) before the commit is acknowledged.** Sequential appends are the fastest thing a disk does, so this makes commits both durable and fast; the actual data pages are updated lazily in the buffer pool and flushed whenever convenient.

Crash recovery follows immediately: on restart, replay the log forward from the last **checkpoint** (a periodic "everything before here is on disk" mark), redoing committed work; transactions with no commit record are simply never made visible. **Atomicity and durability are both corollaries of the log.** So is **replication**: ship the same WAL stream to replicas and replay it there — physical replication *is* WAL shipping, and replication lag is replay lag. When Week 1 says "rollback is O(1) in Postgres," this is why (shorthand — there is still bookkeeping and later cleanup): aborting just marks the transaction dead; its row versions are ignored by visibility rules (§5) and cleaned later.

`synchronous_commit = off` trades the fsync-before-ack rule for latency — a crash can lose the last few commits but never corrupts consistency. Knowing that knob exists, and what it does and doesn't risk, is a senior flourish.

---

## 5. MVCC: isolation without readers blocking writers

### 5.1 The naive approach: lock everything

Suppose a web application has many users reading account balances while background workers update transactions.

A simple concurrency strategy would be:

- A reader locks the row while reading it.
- A writer must wait until the reader finishes.
- A writer locks the row while changing it.
- Other readers and writers wait while the lock is held.

This can preserve correctness, but heavy locking can reduce throughput and create long waits. A reporting query that reads a large set of rows could interfere with ordinary application writes.

Relational databases therefore use **multi-version concurrency control (MVCC)** to let readers observe a consistent version of the data without requiring every read to block every write.

### 5.2 The central idea: keep multiple versions

Instead of overwriting a row in place in the logical sense, an MVCC database can create a new version when a transaction updates it.

Imagine this row:

```text
account_id = 42, balance = 100
```

Transaction T1 updates the balance to 80. Conceptually, the database can retain:

```text
Old version: balance = 100
New version: balance = 80
```

A reader whose snapshot predates T1's commit can continue to see 100. A reader whose snapshot includes T1's commit can see 80.

The database is not maintaining one universally visible value at every instant. It is maintaining versions and deciding which version is visible to each transaction.

This is the key to understanding MVCC:

> A read is not simply “give me the latest bytes.” It is “give me the version that is visible in my transaction's snapshot.”

### 5.3 PostgreSQL's `xmin` and `xmax`

PostgreSQL row versions (tuples) contain transaction metadata. Two important fields are:

- `xmin`: the transaction ID associated with the transaction that inserted this tuple version.
- `xmax`: the transaction ID associated with the transaction that deleted or superseded this tuple version, when applicable.

A simplified conceptual example:

```text
Tuple version A
  balance = 100
  xmin = transaction 100
  xmax = transaction 150

Tuple version B
  balance = 80
  xmin = transaction 150
  xmax = not deleted yet
```

Transaction 150 created the new version and marked the old version as no longer current for snapshots that can see the update.

This is a conceptual explanation, not a complete visibility algorithm. PostgreSQL also tracks transaction status, snapshots, in-progress transactions, subtransactions, hint bits, and other details. Transaction IDs are finite-width values and wraparound management is part of PostgreSQL maintenance.

### 5.4 What is a snapshot?

A snapshot represents the transaction's view of transaction activity at a particular point.

It is not merely a timestamp. In PostgreSQL, a snapshot includes information that allows the engine to determine which transactions were already completed, which were still in progress, and which transaction IDs are outside the visible range.

A simplified way to reason about it is:

- A row version created by a transaction committed before the snapshot can be visible.
- A row version created by a transaction that was still in progress when the snapshot was taken is not visible to that snapshot.
- A row version deleted by a transaction committed before the snapshot may be invisible.
- If the deleting transaction was not committed as of the snapshot, the old version may remain visible.

The exact rules are more nuanced, but this model is enough to understand why different transactions can see different versions of the same logical row.

### 5.5 Why readers and writers often do not block each other

A normal MVCC read can inspect an older committed row version while a writer creates a newer version. The reader does not need to wait for the writer to finish just to read a consistent older state.

Similarly, a writer can often create a new version without waiting for every ordinary reader to finish.

This is the sense in which people say:

- Readers do not block writers.
- Writers do not block readers.

Treat this as the central MVCC benefit, not as an absolute rule that PostgreSQL never blocks a read and write against each other. DDL, explicit locks, row-locking reads, conflicting writes, vacuum interactions, and other lock modes can still block. MVCC greatly reduces read/write blocking; it does not eliminate locking.

### 5.6 UPDATE as a new version

In PostgreSQL, an `UPDATE` generally creates a new tuple version and marks the previous version as obsolete for future snapshots. It is useful to think of an update as:

1. The old version becomes logically deleted by the updating transaction.
2. A new version is inserted by that transaction.
3. Snapshots decide which version they can see.
4. Old versions remain physically present until they are safe to reclaim.

This explains why a table can occupy more physical space than the number of currently visible logical rows would suggest.

### 5.7 Vacuum: reclaiming versions that no snapshot needs

Old row versions cannot be removed immediately if some active transaction might still need to see them.

**VACUUM** is responsible for reclaiming or marking space reusable when obsolete tuple versions are no longer needed by any relevant transaction snapshot. PostgreSQL's autovacuum processes also help maintain statistics and prevent transaction ID wraparound problems.

Vacuum is not simply “delete old rows from the file.” In many cases, it makes space reusable inside the relation rather than immediately shrinking the operating-system file. Physical file truncation is a separate and more constrained operation.

Vacuum also interacts with indexes and visibility information. The details vary depending on table activity and PostgreSQL version.

### 5.8 Why long-running transactions cause bloat

Suppose a transaction starts and obtains a snapshot. It then remains open for an hour while other transactions continuously update rows.

Those other transactions create new row versions and make old versions obsolete. But the long-running transaction may still need to see the older versions because its snapshot predates the updates.

Vacuum cannot safely reclaim versions that might still be visible to an active snapshot.

Consequences can include:

- Dead tuples accumulating.
- Tables and indexes growing.
- More pages needing to be read.
- Increased I/O and cache pressure.
- More vacuum work later.
- In severe cases, transaction ID wraparound risk if old transaction horizons are retained too long.

This is why long-lived transactions are an operational concern, even if they are not actively executing SQL most of the time.

Not every open transaction holds vacuum back. What counts is whether it still has a snapshot or a transaction ID:

- A Repeatable Read or Serializable transaction keeps its first snapshot until it ends, so it does (§5.10).
- A transaction that has written something has a transaction ID that is still in progress, so it does too.
- A long query does, at any isolation level, while it runs.
- An idle Read Committed transaction that has only read does **not**: each statement takes a new snapshot, and the last one is already gone (§5.9). It still holds locks on the tables it read, so it can block an `ALTER TABLE`.

#### Practical application rule

Do not keep a database transaction open while waiting for a user to fill out a form, while making a slow external HTTP request, or while doing lengthy CPU work unless there is a compelling reason and the consequences are understood.

Keep transactions focused on the database consistency boundary. Perform unrelated work outside the transaction where possible.

Isolation levels are easier to understand when you ask one question:

> When does a transaction get its snapshot, and what extra coordination does the database use beyond that snapshot?

### 5.9 Read Committed: a new snapshot for each statement

In PostgreSQL's default isolation level, **Read Committed**, each SQL statement obtains a new snapshot.

Imagine:

```sql
BEGIN;

SELECT balance FROM accounts WHERE id = 42;
-- returns 100

-- Another transaction updates the balance to 80 and commits.

SELECT balance FROM accounts WHERE id = 42;
-- can now return 80

COMMIT;
```

The two SELECT statements are in the same transaction, but they can see different committed states because each statement gets a new snapshot.

This permits **non-repeatable reads**: the same row read twice can have a different value.

Read Committed is useful and often appropriate for ordinary application requests. But it is not equivalent to “the whole transaction sees one frozen database state.”

### 5.10 Repeatable Read: one snapshot for the transaction

In PostgreSQL's **Repeatable Read**, the transaction uses a stable snapshot established at the start of its first non-transaction-control statement (the exact timing details depend on transaction handling).

The same row read again in the transaction remains consistent with that snapshot, even if another transaction commits an update in the meantime.

PostgreSQL's Repeatable Read provides snapshot isolation. It prevents non-repeatable reads and, unlike the minimum SQL-standard guarantee, also prevents phantom reads in the usual sense because the transaction continues to read from the same snapshot.

However, snapshot isolation is not identical to full serializability. Some concurrent transactions can each make decisions based on a consistent snapshot and still jointly violate a business invariant. This is the write-skew problem discussed next.

Concurrent attempts to update the same row can also result in serialization-style failures under PostgreSQL Repeatable Read. Applications must be prepared to retry appropriate transaction failures.

### 5.11 Write skew: the anomaly snapshots alone can permit

Consider a hospital rule:

> At least one doctor must remain on call.

There are two doctors, Alice and Bob. Both are currently on call.

Two transactions begin at roughly the same time:

- T1 reads that Alice and Bob are both on call. It decides Alice can go off call.
- T2 reads that Alice and Bob are both on call. It decides Bob can go off call.
- T1 updates Alice to off call and commits.
- T2 updates Bob to off call and commits.

Each transaction updated a different row. They did not necessarily conflict on a row-level write lock. Each transaction's snapshot was internally consistent. But together they violate the invariant: nobody is on call.

This is **write skew**.

The critical lesson is:

> A stable snapshot does not automatically guarantee that a multi-row business invariant remains true under concurrent transactions.

Possible ways to prevent it include:

- Use Serializable isolation and retry serialization failures.
- Lock the relevant rows or a coordination row before making the decision.
- Redesign the invariant so it is enforced by a database constraint where possible.
- Use an explicit serialization mechanism in the application.

The best solution depends on the invariant and workload.

### 5.12 Serializable: make concurrent outcomes equivalent to some serial order

**Serializable** is the strongest standard isolation level. The goal is for the result of concurrent transactions to be equivalent to an execution in which those transactions ran one after another in some order.

PostgreSQL implements Serializable Snapshot Isolation (SSI). It does not simply lock every row read by every transaction. Instead, it tracks relevant read/write dependencies and detects dangerous dependency structures that could permit a non-serializable outcome.

When PostgreSQL determines that allowing all involved transactions to commit could violate serializability, it aborts one transaction. The application must retry the transaction when the error is retryable.

A useful one-line model is "snapshot isolation plus dependency tracking". The implementation does not wait to detect every possible cycle after the fact; it uses dependency tracking and conservative detection of dangerous structures.

#### The application consequence: retries are part of the design

If an application uses Serializable transactions, it must be prepared for serialization failures. The correct response is generally to retry the **entire transaction**, not merely the final SQL statement, because the transaction's decisions were made from a snapshot that may no longer be valid.

A retry should be bounded and should use sensible backoff under contention. The transaction should not perform irreversible external side effects before it knows the database transaction has committed.

### 5.13 Comparing the isolation levels

| Isolation level in PostgreSQL | Snapshot behavior | Important behavior |
|---|---|---|
| Read Committed | New snapshot per statement | A later statement can see newly committed data |
| Repeatable Read | Stable snapshot per transaction | Stable reads; snapshot-isolation anomalies such as write skew remain possible |
| Serializable | Stable snapshot plus SSI dependency tracking | Prevents non-serializable outcomes by aborting transactions that could create them |

The names can be confusing because SQL standards and database implementations differ. Always learn the behavior of the actual engine you operate.

### 5.14 MVCC does not eliminate write conflicts

If two transactions try to update the same row, the database must coordinate them. Otherwise, one update could silently overwrite the other in an unsafe way.

PostgreSQL uses row-level locking for conflicting writes. One transaction may wait for the other to commit or abort, then re-evaluate whether it can proceed.

Explicit locking reads such as:

```sql
SELECT *
FROM inventory
WHERE product_id = 42
FOR UPDATE;
```

allow an application to lock rows before making a decision that depends on them.

This can be useful for inventory reservation or other read-modify-write workflows, but it must be used carefully. Locking too many rows or holding locks for too long can reduce throughput and increase deadlock risk.

### 5.15 What is a deadlock?

A deadlock occurs when transactions wait on one another in a cycle.

Example:

```text
Transaction A holds lock on row 1
Transaction B holds lock on row 2

Transaction A requests row 2 and waits for B
Transaction B requests row 1 and waits for A

A waits for B, and B waits for A
```

Neither transaction can proceed. The database detects the cycle and aborts one transaction as the deadlock victim, allowing the other to continue.

### 5.16 How to reduce deadlocks

A common prevention strategy is to acquire locks in a consistent order.

If every transaction that needs rows 1 and 2 always locks row 1 before row 2, the particular cycle above becomes much less likely.

Other practices:

- Keep transactions short.
- Avoid waiting for external services while holding locks.
- Update rows in a consistent order across code paths.
- Lock only the rows that need coordination.
- Handle deadlock errors by retrying the whole transaction when safe.
- Investigate deadlock logs rather than assuming the database is malfunctioning.

MVCC reduces unnecessary blocking between readers and writers, but correct concurrent updates still require coordination.

### 5.17 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

The naive concurrency answer — lock everything you read or write — collapses under load. **MVCC (multi-version concurrency control)** is the answer relational databases converged on: **writers create new row versions instead of overwriting; readers read the versions visible to their snapshot.** Plain reads never block writers, and writers never block plain reads.

Mechanics in Postgres, concretely: every row version carries the creating transaction's id (xmin) and, once deleted/updated, the deleting one's (xmax). A **snapshot** is "which transaction ids were committed as of my start." Visibility check: a version is visible if its creator committed before my snapshot and its deleter (if any) did not. An UPDATE is a delete-marking plus an insert of a new version. Dead versions accumulate — **vacuum** reclaims them; a long-running transaction pins old versions alive (its snapshot might need them), which is why "long transactions bloat the database" is a real operational rule.

Now Week 1's isolation levels become *derivable*:

- **Read Committed** = new snapshot per statement → two identical SELECTs in one transaction can disagree (non-repeatable reads allowed).
- **Repeatable Read** = one snapshot per transaction → stable reads; in Postgres this is full snapshot isolation (phantoms excluded too, beyond the SQL standard). Concurrent writes to the same row surface as serialization errors you must retry.
- **Serializable** = snapshot isolation + tracking of read/write dependencies among transactions (SSI), aborting one when a dependency cycle could make the outcome non-serial — catching **write skew**, the anomaly snapshots alone permit (two transactions each read a condition, both act, jointly violating it: the two-doctors-on-call story).
- Writes still take **row locks** — two transactions updating the same row serialize; that plus foreign keys and explicit `SELECT FOR UPDATE` is where **deadlocks** (Foundations 1 §5, same cycle, database costume) come from, resolved by detection and victim abort.

---

## 6. Query execution: from SQL to a plan

### 6.1 SQL describes what, not exactly how

Consider:

```sql
SELECT c.name, o.total
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'CO'
  AND o.created_at >= DATE '2026-01-01';
```

The SQL describes the desired result. It does not tell the database:

- Which table to scan first.
- Whether to use an index.
- Which join algorithm to choose.
- Whether to sort before or after joining.
- Whether to use a sequential scan, index scan, or bitmap scan.

The database's **planner/optimizer** chooses an execution strategy based on the query, available indexes, statistics, configuration, and cost estimates.

The **executor** then runs the selected plan.

### 6.2 The main stages

A simplified query pipeline looks like:

```text
SQL text
   |
   v
Parse and validate
   |
   v
Rewrite / normalize query
   |
   v
Planner and optimizer
   |  - enumerate possible access paths
   |  - consider join strategies and join order
   |  - estimate row counts and costs
   v
Execution plan
   |
   v
Executor reads pages, applies predicates, joins, sorts, aggregates
   |
   v
Result rows
```

The actual PostgreSQL pipeline contains additional details, but this model explains the core responsibility of the planner.

### 6.3 Scan choices

#### Sequential scan

A sequential scan visits table pages in physical order and checks rows against the query predicate.

It can be efficient when:

- The table is small.
- The query returns a large fraction of the table.
- The table pages are already cached.
- Sequential I/O is cheaper than many scattered random reads.

A sequential scan is not automatically a bad plan. It may be the cheapest plan.

#### Index scan

An index scan uses an index to locate matching entries and then may fetch corresponding table/heap pages.

It can be efficient when:

- The predicate is selective.
- The index matches the query's conditions.
- The matching heap rows are not too scattered.
- The index and relevant heap pages are cached or storage access is affordable.

#### Index-only scan

An index-only scan can return the needed values from the index without fetching the heap for every row, when the index contains all required columns and PostgreSQL's visibility information allows it to avoid heap visibility checks for those pages.

It is not guaranteed merely because all selected columns appear in the index. PostgreSQL's visibility map and table maintenance state matter.

#### Bitmap scans

A bitmap index scan can collect matching tuple locations from one or more indexes, combine them, and visit heap pages in a more page-oriented order. This can be useful when a query matches more rows than is ideal for a simple index scan but fewer than a full sequential scan.

### 6.4 Join algorithms

The planner also chooses how to combine tables.

#### Nested loop join

For each row from an outer input, look up matching rows in an inner input.

This can be excellent when the outer side is small and the inner side has a useful index.

It can become disastrous when the outer side is much larger than estimated and the inner lookup repeats millions of times.

#### Hash join

Build a hash table from one input using the join key, then scan the other input and probe the hash table.

Hash joins are often effective for equality joins when a suitable input can be held in memory. Large hash operations may spill to disk, which changes their cost.

#### Merge join

Read two inputs in join-key order and advance through them together. It is attractive when inputs are already sorted or can be sorted efficiently, particularly for large joins.

No join algorithm is universally best. The best choice depends on row counts, ordering, indexes, memory, data distribution, and the cost of producing each input.

### 6.5 Statistics: the planner's model of the data

The planner does not execute every possible plan to see which is fastest. It estimates costs using statistics.

Statistics may include:

- Approximate row counts.
- Number of distinct values.
- Most common values.
- Histograms and distribution information.
- Correlation between logical values and physical row order.

PostgreSQL's `ANALYZE` command collects statistics used by the planner. Autovacuum can trigger analyze operations as data changes, subject to thresholds and configuration.

The planner's decision is only as good as its model. If the data distribution has changed significantly or the statistics do not capture an important correlation, estimated row counts can be wrong.

### 6.6 `EXPLAIN` and `EXPLAIN ANALYZE`

`EXPLAIN` shows the plan the database expects to execute and its estimates.

`EXPLAIN ANALYZE` actually runs the query and reports observed execution details, including actual row counts and timing. It can also be combined with `BUFFERS` to show buffer activity.

Example:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM orders
WHERE customer_id = 42;
```

When reading the output, compare:

- Estimated rows versus actual rows.
- Estimated cost versus actual execution time (they are different kinds of measurements; cost is not milliseconds).
- Loops, especially in nested loop plans.
- Shared buffer hits and reads.
- Rows removed by filters.
- Sort or hash operations that spill to disk.

#### Why estimated versus actual rows matters

Suppose the planner estimates that a predicate returns 10 rows, but it actually returns 500,000.

The planner may choose a nested loop because it expects only a few outer rows. At runtime, the nested loop repeats its inner operation hundreds of thousands of times.

The algorithm itself may be perfectly reasonable for the estimated workload. The planner simply had a bad estimate.

A large estimate/actual mismatch is therefore a clue to investigate:

- Stale statistics.
- Skewed data distributions.
- Correlated columns that are not represented well by ordinary statistics.
- Expressions or predicates the planner estimates poorly.
- Parameter-sensitive behavior.

### 6.7 Why the planner may correctly prefer a sequential scan

A rule of thumb: an index lookup costs a few index-page reads plus a heap fetch — call it four page reads per row found — while a sequential scan streams through the table's pages.

Do not treat that number as a universal constant. The actual cost of an index lookup varies with tree height, cache state, row clustering, visibility, index-only opportunities, bitmap scans, and storage behavior.

The deeper principle is:

- An index can make it cheap to identify a small set of rows.
- Fetching many scattered heap rows can be more expensive than reading the table sequentially.
- As the fraction of the table returned increases, a sequential scan becomes more attractive.

For example, if a query needs 70% of a table, using an index to locate those rows and then fetching most table pages randomly may be more expensive than simply reading the table once.

Therefore:

> “Why isn't PostgreSQL using my index?” is not always a sign that something is wrong. The planner may have correctly estimated that the index path costs more.

**The practical procedure** — what to do, step by step, when a real query is slow — is in `week1_databases/04_explain_analyze.md` §5.

### 6.8 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

SQL is declarative — you state *what*, the database chooses *how*. The **planner/optimizer** parses the query, enumerates strategies (scan choices: sequential vs index; join algorithms: nested loop, hash join, merge join; orders of joining), prices each using **statistics** about your data (row counts, value distributions collected by ANALYZE), and executes the cheapest plan.

Everything Week 1 teaches about `EXPLAIN ANALYZE` is auditing this process: **estimated vs actual rows** is the planner's model vs reality (a large mismatch means the stats misled it — every downstream choice was priced wrong); seq scan on a huge table with a selective filter means it couldn't use an index (wrong columns, wrong expression, or its estimates said "not selective enough"); a nested loop exploding means the inner side ran far more than priced. **You fix plans by fixing what the planner believes** (ANALYZE, better indexes, rewritten predicates), not by wishing for a different join type.

One derivable rule to carry: an index lookup costs ~4 page reads *per row found* (tree walk + heap fetch); a sequential scan costs pages-in-table but streams. So for queries returning a large fraction of the table, **the seq scan is genuinely cheaper** — "why isn't it using my index" often has the answer "because it's right."

---

## 7. What "NoSQL" changes, seen from the internals

### 7.1 NoSQL is not one architecture

“NoSQL” is a broad label covering key-value stores, document databases, wide-column stores, graph databases, and other systems. They do not all have the same transaction, indexing, replication, or storage behavior.

A pattern common to many of them:

- Data is accessed primarily by key or a predefined partition key.
- Joins are limited or not central to the model.
- Data is often denormalized to match access patterns.
- Partitioning and horizontal distribution are fundamental design concerns.
- Some engines use LSM-tree storage to support write-heavy workloads.

These are common tendencies, not universal rules. Some document databases support multi-document transactions; some distributed SQL systems provide relational semantics; and many NoSQL products support secondary indexes or richer query capabilities.

### 7.2 Why denormalization appears

In a relational design, an order might refer to a customer by foreign key. A query can join the order to the customer table when it needs customer details.

In a document-oriented design, the application might embed a copy of selected customer details in the order document so the common “load order” operation can be served with one key-based read.

This can improve read locality and reduce cross-partition coordination. But it introduces a consistency question:

- If the customer's address changes, which order documents need updating?
- Is the copied value a historical snapshot or current data?
- Can two copies disagree?

Denormalization moves complexity from query time into write logic and data lifecycle management.

### 7.3 What you may gain and what you may give up

Potential gains:

- A data model that matches a specific access pattern.
- Horizontal partitioning designed into the system.
- High write throughput for appropriate workloads.
- Reduced need for joins across entities.
- Operational scaling characteristics suited to large distributed datasets.

Potential costs:

- More complicated cross-entity consistency.
- Duplicated data and update propagation.
- More limited ad hoc querying or joins in some systems.
- Partition-key design becoming a major architectural decision.
- Different transaction guarantees and operational failure modes.

A strong design principle is:

> Start with the simplest data model that meets the product's correctness and performance needs. Choose a specialized NoSQL system when a demonstrated access pattern or scale requirement justifies its trade-offs—not because “NoSQL scales” is a slogan.

For many business applications, a relational database remains an excellent core because constraints, joins, transactions, and mature query tooling simplify correctness. Specialized stores can complement it when a concrete workload needs them.

### 7.4 The section in one minute

> 📌 This is the compressed version — the form you will use in an interview. Every phrase in it was explained above; if one doesn't unpack for you, go back to it.

With this chapter absorbed, the NoSQL trade-offs of Week 1 become mechanical rather than ideological. A key-value or document store *typically* (products differ — check the one you use): drops cross-entity transactions (no multi-aggregate WAL coordination), drops joins (no planner; access is by key, denormalize instead), partitions by key from day one (Foundations 6 takes over from here), and often chooses LSM storage (write-optimized). What you gain is horizontal scale and model fit for a *specific* access pattern; what you lose is exactly the machinery of §4–§6 — which is why the standard senior answer is "relational until an access pattern demonstrably demands otherwise, and keep the money in the relational core."

---

## 8. Putting it together: one application request

Let's follow a realistic backend operation: a user places an order.

The application must:

1. Verify that the customer exists.
2. Check inventory.
3. Create an order.
4. Reserve or decrement inventory.
5. Commit the changes atomically.

A simplified SQL transaction might be:

```sql
BEGIN;

SELECT available_quantity
FROM inventory
WHERE product_id = 42
FOR UPDATE;

-- Application verifies that enough quantity is available.

UPDATE inventory
SET available_quantity = available_quantity - 1
WHERE product_id = 42;

INSERT INTO orders (customer_id, product_id, quantity, status)
VALUES (7, 42, 1, 'created');

COMMIT;
```

Now connect the internals.

#### Finding the rows

The planner chooses access paths. Indexes may help locate the inventory row and customer/order records. Index pages and heap pages are obtained through the buffer pool.

#### Seeing the correct versions

MVCC determines which versions are visible to this transaction. The `FOR UPDATE` clause requests a row lock so competing transactions cannot simultaneously make conflicting inventory decisions without coordination.

#### Protecting the update

The update creates new row versions and generates WAL records. Index entries may also need maintenance. The affected pages become dirty in memory.

#### Committing

The database writes a commit record and, under the configured synchronous durability policy, flushes the required WAL before acknowledging the commit.

#### After commit

The data pages may be flushed later. A crash can be recovered using WAL. Old row versions are eventually reclaimed by vacuum. Replicas may receive and replay WAL depending on the replication configuration.

#### A crucial application-level warning

Do not call an external payment provider inside a long-running database transaction unless you have designed carefully for the consequences. The external provider does not participate in the PostgreSQL transaction. If the payment succeeds but the database transaction later rolls back, the two systems disagree.

A robust architecture often uses an explicit workflow such as an outbox, idempotency keys, and compensating actions. The database transaction can atomically persist the order state and an outbox event; a worker publishes the event after commit. That is a higher-level distributed-systems concern, but it follows directly from understanding what a database transaction can and cannot make atomic.

**Two more places this goes.** The table that maps production symptoms (growing disk, lagging standby, commit spikes…) to the internals behind them is in `week1_databases/06_scaling.md` §7. What a database transaction *can't* make atomic — a payment provider, a broker, an email — is `foundations/06_distributed_systems.md` §4 and `week4_architecture/02_pubsub_messaging.md` §3.

### 8.1 Two habits this chapter should leave in your code

**Keep transaction boundaries narrow.** A transaction contains the database operations that must succeed or fail together, and nothing else: no HTTP calls, no waiting for a user, no file uploads, no long CPU work, no sleeping on a queue. A long transaction holds locks *and* pins old row versions (§5.8).

**Make retries explicit.** Deadlocks and serialization failures are normal outcomes of concurrent execution, not signs of a broken database. Retry the *whole* transaction, a bounded number of times, with jittered backoff — and never send an email, charge a card or publish an irreversible message before you know the commit succeeded.

---

## 9. Common misconceptions

**❌ “An index makes every query faster.”** An index speeds up certain access patterns. It adds storage and write-maintenance costs. If a query returns a large fraction of a table, a sequential scan may be cheaper.

**❌ “A buffer hit means the query is free.”** A buffer hit avoids a storage read, but the database still performs CPU work, visibility checks, predicate evaluation, tuple processing, and possibly memory copying.

**❌ “Commit means every table page was written to disk.”** With WAL, a transaction can be durably committed while some changed data pages remain dirty in memory. The durable log allows recovery to redo the changes.

**❌ “MVCC means there are no locks.”** MVCC reduces read/write blocking. Conflicting writes, explicit locking reads, DDL, and other operations still use locks.

**❌ “Repeatable Read means Serializable.”** In PostgreSQL, Repeatable Read is snapshot isolation. It can still permit write skew. Serializable adds dependency tracking and may abort transactions to prevent non-serializable outcomes.

**❌ “Vacuum shrinks the database file immediately.”** Vacuum primarily makes obsolete space reusable within the relation. Returning disk space to the operating system is more constrained and is not the normal result of every vacuum run.

**❌ “Replication is a backup.”** Replication copies changes, including accidental or malicious changes. Backups and point-in-time recovery protect against a different class of failures.

**❌ “If the planner did not use my index, the planner is broken.”** The index path may genuinely cost more. Inspect the plan, actual row counts, buffers, and data distribution before changing the schema or forcing a plan.

**❌ “NoSQL means no transactions.”** NoSQL systems vary. Some support transactions, sometimes with scope or performance trade-offs. Evaluate the guarantees of the specific product.

---

## 10. Labs

These experiments are intended for a local PostgreSQL instance. Use a disposable database. `EXPLAIN ANALYZE` executes the query, so do not casually run it against production statements that modify data.

```bash
docker run --name pg-lab -e POSTGRES_PASSWORD=lab -p 5432:5432 -d postgres:18
docker exec -it pg-lab psql -U postgres
```

### 10.1 see the difference between a sequential scan and an index scan

Create a dataset:

```sql
CREATE TABLE events (
    id BIGSERIAL PRIMARY KEY,
    tenant_id INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    payload TEXT NOT NULL
);

INSERT INTO events (tenant_id, created_at, payload)
SELECT
    (random() * 1000)::int,
    now() - (random() * interval '365 days'),
    repeat('x', 100)
FROM generate_series(1, 500000);

ANALYZE events;
```

Inspect a selective query:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM events
WHERE tenant_id = 42;
```

Now create an index and run it again:

```sql
CREATE INDEX idx_events_tenant_id ON events (tenant_id);
ANALYZE events;

EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM events
WHERE tenant_id = 42;
```

Questions:

- Did the plan change?
- How many rows did the planner estimate and how many did it actually return?
- How many shared buffers were hit or read?
- Does the index make a difference for this selectivity?

Now query a much larger fraction of the table, for example:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM events
WHERE tenant_id < 800;
```

The planner may prefer a sequential scan. That can be correct.

### 10.2 composite-index ordering

Create an orders-like table:

```sql
CREATE TABLE demo_orders (
    id BIGSERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

INSERT INTO demo_orders (customer_id, status, created_at)
SELECT
    (random() * 10000)::int,
    CASE WHEN random() < 0.7 THEN 'open' ELSE 'closed' END,
    now() - (random() * interval '730 days')
FROM generate_series(1, 1000000);

CREATE INDEX idx_demo_orders_customer_status_date
ON demo_orders (customer_id, status, created_at);

ANALYZE demo_orders;
```

Compare:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM demo_orders
WHERE customer_id = 100 AND status = 'open';

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM demo_orders
WHERE status = 'open';

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM demo_orders
WHERE customer_id = 100
  AND status = 'open'
  AND created_at >= now() - interval '30 days';
```

Observe how the leading index columns affect the available access path. Do not assume that the planner must choose the index in every case; compare estimates and actual work.

**The concurrency experiments** — Read Committed vs Repeatable Read, write skew, a deadlock, and a long transaction that stops VACUUM — need two sessions side by side. They are scripted step by step in `week1_databases/01_acid_and_isolation.md` §6. Do them right after §5 of this chapter if you want to see it move.

---

## 11. The whole chapter on one page

You should now be able to connect the major database mechanisms into one coherent system.

### Storage and access

- Tables and indexes are made of pages.
- The buffer pool caches pages in RAM.
- Queries are expensive when they touch too many pages, especially through scattered storage access.
- B-tree-family indexes reduce the number of pages needed for ordered lookups.
- LSM trees move more work into sorted flushes and compaction to optimize certain write-heavy workloads.

### Correctness and concurrency

- MVCC maintains multiple row versions.
- Snapshots determine which versions a transaction can see.
- Isolation levels define how snapshots and dependency tracking behave.
- Locks coordinate conflicting writes and explicit critical sections.
- Vacuum reclaims obsolete versions once no active snapshot needs them.

### Durability and recovery

- WAL records changes before the corresponding data pages are allowed to become durable.
- A durable commit record lets the database acknowledge a transaction without synchronously flushing every modified table page.
- Crash recovery replays WAL.
- Checkpoints limit recovery work by establishing a safe recovery position after the necessary page flushing.
- Physical replication can ship and replay WAL, but replication is not a substitute for backups.

### Query planning

- SQL says what result is wanted.
- The planner chooses how to obtain it.
- Statistics influence its estimates.
- `EXPLAIN (ANALYZE, BUFFERS)` lets you compare estimates with reality and inspect page activity.
- The best plan depends on the actual data distribution and query shape, not on a universal preference for indexes or a particular join algorithm.

The most important shift in thinking is this:

> A database is not a passive collection of rows. It is a storage engine, cache manager, indexing system, concurrency-control mechanism, recovery system, and query execution engine working together. When you understand those mechanisms, many “database rules” stop looking arbitrary. You can derive them, predict their trade-offs, and diagnose failures from first principles.

---

## 12. Self-check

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

<details markdown="1"><summary><strong>35 quick questions for a second pass</strong></summary>

Try to answer these without looking at the chapter. If you cannot explain the mechanism and its consequence, revisit the relevant section.

1. State the four database requirements and the three hardware/storage hostilities. Give one mechanism that addresses each requirement.
2. Why does a database store data in pages rather than reading individual rows from storage?
3. What is a heap page? Why is a physical tuple location not a durable application identifier?
4. What is the buffer pool? Explain buffer hits, reads, and dirty pages.
5. Why can two queries returning the same number of rows have very different costs?
6. What does it mean for a database's working set to fit in RAM?
7. Why is a binary search tree not ideal for storage-backed indexing?
8. Explain how a high-fan-out B-tree reduces page reads.
9. Why do B-tree splits happen, and how does the tree remain balanced?
10. Why do sorted leaves make range scans possible? Why are range scans not literally free?
11. Derive the left-prefix rule for an index on `(a, b, c)`.
12. Why are equality conditions commonly placed before a range condition in a composite index?
13. Explain why every additional index adds write cost.
14. When might a sequential scan be cheaper than an index scan?
15. Compare B-tree and LSM storage engines. Where does each put its maintenance cost?
16. What is a Bloom filter, and why is a false positive acceptable?
17. State the WAL rule precisely.
18. Why can a database acknowledge a commit before flushing all modified table pages?
19. What does crash recovery redo, and how does MVCC help with aborted transactions?
20. What is a checkpoint, and how is it different from a transaction commit?
21. What does `synchronous_commit = off` trade away?
22. How does physical replication use WAL? Why is replication not a backup?
23. Explain MVCC using row versions, `xmin`, `xmax`, and snapshots.
24. Why do long-running transactions interfere with vacuum?
25. Derive the difference between Read Committed and Repeatable Read from snapshot timing.
26. What is write skew? Why can snapshot isolation permit it?
27. What additional mechanism does PostgreSQL Serializable use?
28. Why must an application retry the whole transaction after a serialization failure?
29. Why do row locks and deadlocks still exist under MVCC?
30. What is the difference between a nested loop, hash join, and merge join?
31. Why do planner statistics matter?
32. What should you inspect first when estimated rows differ significantly from actual rows?
33. Why might an index-only scan still need heap visibility checks?
34. Explain the difference between a database's crash recovery, replication, backup, and point-in-time recovery.
35. Why should a backend avoid holding a database transaction open while waiting for an external API?

</details>

### 12.1 Interview practice — answer aloud, then open

<details markdown="1"><summary><strong>Why does a database use pages and a buffer pool?</strong></summary>

> Storage is block-oriented and much slower than RAM. The database organizes table and index data into pages so it can transfer and cache useful groups of records. The buffer pool keeps frequently used pages in memory. Reads can be buffer hits or require storage reads, and writes dirty pages that can be flushed later. WAL makes delayed data-page writes safe. Query cost is therefore strongly related to the number and pattern of pages touched, not merely the number of rows returned.

</details>

<details markdown="1"><summary><strong>Why are B-trees effective for databases?</strong></summary>

> A binary search tree is too tall for storage because each level could require another page read. A B-tree-family index stores many sorted keys per page, giving it a high fan-out and small height. Upper levels are frequently cached, so a lookup can require very few storage reads. Sorted leaves support range scans and ordered results. The trade-off is that inserts and updates must maintain the tree, so every index adds write and storage cost.

</details>

<details markdown="1"><summary><strong>Explain the left-prefix rule.</strong></summary>

> A composite index is lexicographically ordered by its columns. For an index on `(a, b, c)`, all entries with a particular `a` are grouped together, and within that group entries are ordered by `b`, then `c`. A predicate on `a` or on `(a,b)` can navigate a contiguous region. A predicate on `b` alone is not generally one contiguous region because the same `b` value can appear under many different `a` values. Equality predicates on leading columns followed by a range on a later column are a common effective pattern.

</details>

<details markdown="1"><summary><strong>Why does WAL allow the database to acknowledge a commit before writing table pages?</strong></summary>

> WAL obeys write-ahead ordering: the log describing a page modification must be durable before the modified page is allowed to become durable. For a synchronous commit, the commit record is flushed before success is acknowledged. If a crash occurs before the table page is written, recovery replays WAL and reconstructs the committed change. This replaces many scattered synchronous data-page writes with append-oriented log writes at commit time.

</details>

<details markdown="1"><summary><strong>What is the difference between a checkpoint and a commit?</strong></summary>

> A commit establishes that a particular transaction is committed and, under the configured policy, makes its commit record durable before acknowledging success. A checkpoint is a database-wide recovery coordination point that flushes the necessary dirty pages and records a safe recovery position, limiting how far back crash recovery needs to replay WAL. A transaction can commit long before a later checkpoint writes all its data pages.

</details>

<details markdown="1"><summary><strong>Explain MVCC.</strong></summary>

> MVCC keeps multiple row versions. A transaction reads the versions visible to its snapshot rather than blindly reading the latest physical value. In PostgreSQL, tuple metadata such as `xmin` and `xmax`, transaction status, and snapshot information help determine visibility. An update creates a new version and makes the previous one obsolete for newer snapshots. This allows ordinary readers and writers to proceed with less blocking. Old versions remain until no active snapshot needs them, then vacuum can reclaim them.

</details>

<details markdown="1"><summary><strong>Why can a long-running transaction cause bloat?</strong></summary>

> The transaction's old snapshot may still need row versions that newer transactions have superseded. Vacuum cannot reclaim versions that could still be visible to that snapshot. If the transaction stays open while the table changes, obsolete versions accumulate and consume table/index space. This is one reason to keep application transactions short and avoid idle-in-transaction sessions.

</details>

<details markdown="1"><summary><strong>Does Repeatable Read prevent every concurrency anomaly?</strong></summary>

> No. In PostgreSQL, Repeatable Read provides snapshot isolation: a transaction sees a stable snapshot, but two transactions can make decisions based on the same state and update different rows in a way that jointly violates an invariant. That is write skew. Serializable adds SSI dependency tracking and aborts transactions when needed to ensure the outcome is equivalent to some serial order. The application must retry serialization failures.

</details>

<details markdown="1"><summary><strong>If MVCC avoids read/write blocking, why do deadlocks still happen?</strong></summary>

> MVCC reduces the need for readers to block writers, but conflicting writes still require coordination. Explicit locking reads and other lock modes also exist. Two transactions can acquire locks in opposite orders and form a wait cycle. PostgreSQL detects the deadlock and aborts one transaction. Consistent lock ordering and short transactions reduce the risk.

</details>

<details markdown="1"><summary><strong>Why might PostgreSQL choose a sequential scan even when an index exists?</strong></summary>

> An index is useful when it helps avoid touching many pages. If the query returns a large fraction of the table, an index scan may require many scattered heap fetches, while a sequential scan reads the table efficiently in order. The planner compares estimated costs using statistics. I would inspect `EXPLAIN (ANALYZE, BUFFERS)`, compare estimated and actual rows, and check selectivity and page activity before assuming the planner is wrong.

</details>

<details markdown="1"><summary><strong>B-tree versus LSM tree?</strong></summary>

> A B-tree maintains an ordered page structure as writes occur, giving efficient point and range reads with a relatively direct lookup path. An LSM tree buffers writes in memory and flushes sorted immutable files, then merges them through compaction. That can improve write throughput for some workloads, but reads may need to consult multiple files and compaction creates background I/O and write amplification. The choice depends on the workload's read/write mix and latency requirements.

</details>

### 12.2 The interview answer

**Q: "How does a relational database guarantee ACID?"** *(now answerable from mechanism, not acronym)*
→ "Durability and atomicity come from the write-ahead log: every change is logged and fsynced before commit acknowledges, so recovery replays committed work and uncommitted work is never made visible — rollback is just marking the transaction dead. Isolation comes from MVCC: writers create new row versions, readers read a snapshot's worth of versions, so reads and writes don't block each other; the isolation level is really the snapshot policy — per statement for Read Committed, per transaction for Repeatable Read, plus dependency tracking for Serializable, which is what catches write skew. Consistency is the contract half: the engine enforces the invariants you declared — constraints, foreign keys — at commit. And the operational corollaries follow: retry serialization failures, keep transactions short so vacuum can reclaim versions, and treat the buffer pool's hit rate as the database's vital sign."
