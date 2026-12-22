# Day 7 — NoSQL, ORMs, and Query Trade-offs

> Your interviewer noted *"their main experience is with NoSQL"* — as a limitation. Today flips that into an asset: NoSQL depth is only a weakness if you can't articulate **when relational is the right answer instead.** The candidate who can compare both wins over the one who only knows one.

---

## 1. The four NoSQL families

### 1.1 The problem: one business, four shapes of data

Imagine the backend of a payment company. In one minute it does four very different things:

1. For every API request, it looks up a session token. One key in, one small value out, in less than a millisecond.
2. It shows an order page: the order, its lines, the delivery address. These are always read together.
3. It receives a heartbeat from 50,000 card terminals every 10 seconds. That is 5,000 writes per second, never updated, read as "the last hour of terminal X".
4. It asks: "is this new account connected, through any chain of shared cards and devices, to an account we blocked?"

A relational database can do all four. But each one has a shape where a specialised layout does less work. **NoSQL** ("not only SQL") is the umbrella name for databases that give up the general relational model to be good at one of these shapes. The four classic families match the four situations: key-value, document, wide-column and graph.

A few words are used in every description below:

- A **record** (or *item*, or *document*) is one stored thing, the equivalent of a row.
- A **partition** is a subset of the data that lives together on one machine. A **partition key** is the value that decides which subset a record belongs to. Usually the database hashes the key (turns it into a pseudo-random number) and each machine owns a range of hash values.
- A **replica** is a copy of a partition on another machine. Copies exist so that the data survives a failure. A copy that receives changes a little later is said to **lag**, and reading it can return an old value: a **stale read**.
- An **aggregate** is a group of data that is read and written as one unit, such as an order with its lines.

For each family, ask the same five questions: what does a record look like, how is a read served, how do I design for it, what consistency can I ask for, and when is it the wrong tool?

### 1.2 Key-value: Redis

**The model.** A giant dictionary. The database knows the key; in the pure model, the value is an opaque block of bytes that it cannot look inside.

```text
key                              value                                       expires in
session:9f3c…                    {"user_id": 17, "role": "merchant"}        1800 s
rate:merchant:7:2026-11-02T08:15 42                                         60 s
flag:new_checkout                on                                         never
```

The colons in the key have no special meaning. They are a naming convention that keeps different uses apart.

**How a read is served.** Redis keeps the data in memory in a hash table. It hashes the key, goes to one slot and returns the value. There is no query planner and no index to choose. This is the content of a typical session:

```text
SET session:9f3c '{"user_id": 17, "role": "merchant"}' EX 1800     → OK
GET session:9f3c                                                    → {"user_id": 17, "role": "merchant"}
TTL session:9f3c                                                    → 1795
```

`SET … EX 1800` stores the value and gives it a **TTL** (time to live) of 1,800 seconds: after that Redis removes it. `TTL` shows the seconds that remain. Redis is richer than the pure model, because values can also be lists, hashes, sets, sorted sets and streams, with commands that change them atomically. For example, `INCR rate:merchant:7:…` adds 1 to a counter and returns the new number, without a read-then-write race. That one command is the core of many rate limiters.

**How you design for it.** You decide the key so that the reader can build it. If the request carries a session token, the key contains the session token. "Find all sessions of user 17" is not possible unless you maintain a second key, for example a set `user_sessions:17`, and keep it correct yourself.

**Consistency.** On one Redis node, commands run one after another, so each command is atomic. Two weaknesses matter:

- *Durability.* By default memory is saved to disk only from time to time (a **snapshot**, called RDB). An append-only log (AOF) can be enabled, and its usual setting flushes to disk every second. A crash can therefore lose the last moments of writes.
- *Replication is asynchronous.* The primary answers "OK" before the replica has the write. If the primary dies at that moment and the replica takes over, the write is gone. The `WAIT` command can block until some replicas have confirmed. It makes loss less likely, but it does not turn Redis into a consensus system.

**When it is wrong.** As the only home of data you cannot lose or recompute, such as payment state. When you need to search by anything other than the key. When the data is much bigger than the memory you want to pay for.

Other members of the family: Valkey (the open-source fork of Redis), Memcached (a pure cache), and DynamoDB, which stores items by key but can also look at their attributes. §2 treats DynamoDB in depth.

### 1.3 Document: MongoDB

**The model.** A record is a JSON-like tree: fields, nested objects and arrays. Unlike a pure key-value store, the database understands the inside of the value, so it can filter and index nested fields. Documents live in a **collection**, the equivalent of a table.

```json
{
  "_id": "order-1001",
  "merchant_id": 7,
  "status": "paid",
  "customer": {"id": 311, "name": "Ana Keller"},
  "lines": [
    {"sku": "MUG-1", "qty": 2, "unit_minor": 1500},
    {"sku": "TEA-9", "qty": 1, "unit_minor": 1250}
  ],
  "total_minor": 4250
}
```

In a normalized relational schema this is three tables (`orders`, `order_lines`, `customers`) and two joins.

**How a read is served.** The order page is one lookup by `_id`: one index descent and one document. For other questions you create indexes, and they are B-trees as in PostgreSQL:

```text
db.orders.createIndex({ merchant_id: 1, status: 1 })
db.orders.find({ merchant_id: 7, status: "paid" })
db.orders.find({ "lines.sku": "MUG-1" })
```

The `1` means ascending. The first `find` can use the index. The third line looks inside the array: it returns orders where *any* line has that `sku`, but without an index on `lines.sku` MongoDB reads the whole collection. (It calls that a `COLLSCAN`; `find(…).explain("executionStats")` shows it, the way `EXPLAIN ANALYZE` does in PostgreSQL.)

**How you design for it: embed or reference.** This is the central decision.

- **Embed** what is read together, belongs to the parent and has a small natural limit. Order lines are a good example.
- **Reference** (store only an id) what is shared, changes independently or grows without limit. The payments of a merchant do not belong inside the merchant document: the array would grow forever, and a document cannot exceed **16 MB**.

Embedding `customer.name` makes a copy. If Ana changes the name, old orders keep the old one. For an invoice that is correct, because it is a historical fact. For a "current customer" screen it is a bug. You must decide which one you mean.

**Consistency.** A change to one document is atomic, including all its nested parts. That is why the aggregate is a good unit. Changes to several documents need a transaction, which MongoDB has supported since version 4.0 (sharded clusters since 4.2), with extra latency and a default limit of 60 seconds.

Data is copied to a group of nodes called a **replica set**, with one primary that takes the writes. Two settings decide what you can trust:

- **Write concern** is the number of nodes that must confirm a write before you get "OK". The default for most deployments is `majority`, so a confirmed write survives the loss of the primary.
- **Read concern** decides what a read may return. The default, `local`, returns the newest data on that node, even if it could later be rolled back. `majority` returns only data that most nodes have.

**When it is wrong.** When the same entity is needed from many directions, so that you join in application code or copy it everywhere. When reports cut across documents. When the integrity of references matters: MongoDB does not check that `merchant_id: 7` exists.

### 1.4 Wide-column: Cassandra

**The model.** The name misleads people. It is not about storing data by column (that is *columnar*, §1.6). A wide-column table is a set of partitions, and each partition is a **sorted list of rows**. Different rows may fill different columns.

Terminal heartbeats, in CQL (Cassandra Query Language, which looks like SQL):

```sql
CREATE TABLE heartbeats (
  terminal_id text,
  day         date,
  at          timestamp,
  battery     int,
  firmware    text,
  PRIMARY KEY ((terminal_id, day), at)
) WITH CLUSTERING ORDER BY (at DESC);
```

The primary key has two parts:

- `(terminal_id, day)`, in the inner parentheses, is the **partition key**. All heartbeats of one terminal on one day live together.
- `at` is the **clustering column**. It sorts the rows inside the partition, newest first here.

```text
partition ("T-88", 2026-11-02)
    10:00:20   battery=81   firmware=4.2
    10:00:10   battery=81   firmware=4.2
    10:00:00   battery=82   firmware=4.2
partition ("T-88", 2026-11-03)
    00:00:10   battery=67   firmware=4.2
```

Why include the day? Without it, the partition of one terminal grows forever: 8,640 heartbeats a day is 3.2 million rows a year. With it, each partition stops growing after 8,640 rows.

**How a write and a read are served.** Cassandra has no primary node. A hash of the partition key gives a position on a ring, and the next nodes on that ring (three, with the usual **replication factor** of 3) hold the copies. Any node can receive your request and forward it.

A write is appended to a log on disk and put in a sorted structure in memory. Later the memory is written out as an immutable sorted file. No old row is looked up first, which is why writes are so cheap. This is the LSM tree explained in `foundations/04_database_internals.md` §3.8.

A read by partition key goes to the right nodes and reads one contiguous range:

```sql
SELECT at, battery FROM heartbeats
WHERE terminal_id = 'T-88' AND day = '2026-11-02' AND at >= '2026-11-02 09:00+0000';
```

A query without the partition key, such as `WHERE battery < 10`, would have to ask every node. Cassandra refuses it unless you add an index or `ALLOW FILTERING`, two words that mean "I accept a scan".

**How you design for it: one table per query.** If you also need "all terminals with firmware 4.1", you create a second table whose partition key starts with `firmware`, and the application writes each fact to both.

**Consistency.** You choose per request how many replicas must answer. With replication factor 3:

| Level | Replicas that must answer | Meaning |
|---|---|---|
| `ONE` | 1 | Fastest; can return stale data |
| `QUORUM` | 2 | A majority |
| `ALL` | 3 | One dead node blocks the request |

If you write to W replicas and read from R, and `R + W > 3`, the two sets must share at least one replica, so the read meets the newest confirmed write. `QUORUM` for both gives 2 + 2 = 4 > 3.

Concurrent writes to the same column are resolved by **last write wins**: the higher timestamp stays and the other disappears without an error. A counter or a balance written as "read 100, write 70" is therefore unsafe. A **lightweight transaction** (`INSERT … IF NOT EXISTS`, `UPDATE … IF status = 'new'`) uses a consensus protocol to check and write atomically within one partition, but costs several extra network round trips. (Cassandra 6, a pre-release in 2026, adds transactions over several partitions.)

**When it is wrong.** Unknown or changing queries, joins, aggregations over everything, and data that is often deleted. A delete writes a marker called a **tombstone**, and reads must step over the markers until they are cleaned up. It is also wrong when the write volume fits on one PostgreSQL server, because you then operate a cluster for nothing.

### 1.5 Graph: Neo4j

**The model.** **Nodes** (things) and **relationships**, also called edges (named, directed connections). Both can have properties. The connection is stored as a real record, not computed by comparing keys.

```text
(Account A) ──USED──> (Device d1) <──USED── (Account B) ──USED──> (Device d2) <──USED── (Account C: blocked)
```

**How a read is served.** The database finds a starting node with an index and then follows stored references from node to node. The cost depends on how many edges you touch, not on the total size of the graph. The query language is Cypher, in which you draw the pattern:

```text
MATCH (a:Account {id: "A"})-[:USED*1..6]-(other:Account {blocked: true})
RETURN DISTINCT other.id
```

`(…)` is a node, `-[…]-` is a relationship in either direction, and `*1..6` means "between one and six steps". For the picture above it returns `C`, which is four steps away.

SQL can do the same with a recursive query. This one is runnable, on a table `used(account, device)` that holds the four `USED` links above:

```sql
WITH RECURSIVE ring AS (
  SELECT 'A' AS account
  UNION
  SELECT b.account
  FROM ring r
  JOIN used a ON a.account = r.account
  JOIN used b ON b.device = a.device
)
SELECT account FROM ring ORDER BY account;
```

```text
A
B
C
```

It starts with account A, then repeatedly adds every account that shares a device with one already found, until nothing new appears. `UNION` removes duplicates, which also stops the loop. (`week1_databases/08_sql_you_write.md` §5 teaches recursive queries step by step.) For two or three hops on moderate data this is good enough, and you avoid a new database. A graph store wins when traversals are deep, varied and the heart of the product.

**Consistency.** Neo4j has ACID transactions on its primary. Copies used to spread reads can lag. The hard part is distribution: cutting a highly connected graph across machines means that a traversal keeps jumping over the network.

**When it is wrong.** For ordinary records, lists and totals. "Our data has relationships" is not a reason: every relational schema has relationships.

### 1.6 Neighbours worth naming

These are not in the four families, but interviewers mention them together.

| Kind | Examples | The idea in one sentence |
|---|---|---|
| **Search** | Elasticsearch, OpenSearch | An **inverted index** maps each word to the documents that contain it, and results are ranked by relevance |
| **Time-series** | TimescaleDB, InfluxDB | Data is cut into time blocks, so "the last hour" touches few blocks and old blocks are compressed or dropped whole |
| **Columnar / OLAP** | ClickHouse, Redshift, BigQuery | Values of one *column* are stored together, so a total over one column of a billion rows does not read the other columns |
| **Vector** | pgvector (a PostgreSQL extension), Qdrant | Finds the records whose embedding (a list of numbers that represents meaning) is closest to a given one |

**OLAP** (online analytical processing) means few, large, read-heavy queries, such as "volume per country per month". **OLTP** (online transaction processing) means many small reads and writes, such as "capture this payment". A row store suits OLTP because one record is in one place. A column store suits OLAP because each query needs few columns of many rows.

A search or analytical store is usually a **derived copy**: the truth stays in the main database, and the copy can be rebuilt.

### 1.7 The section in one minute

| Family | Model | Examples | Fits | Wrong for |
|---|---|---|---|---|
| **Key-value** | Value by key | Redis, DynamoDB, Riak | Sessions, caches, feature flags, counters | Searching by anything but the key |
| **Document** | Nested JSON-like, queryable | MongoDB, Couchbase, DynamoDB | Varied schema, aggregate-oriented reads | Entities shared from many directions |
| **Wide-column** | Partition key + sorted rows | Cassandra, HBase, Bigtable | Massive write throughput, time-series | New or ad-hoc queries, many deletes |
| **Graph** | Nodes + edges as first-class | Neo4j, Neptune | Deep relationship traversal | Lists, totals, plain records |

Adjacent stores: **search** (Elasticsearch, OpenSearch), **time-series** (TimescaleDB, InfluxDB), **columnar/OLAP** (ClickHouse, Redshift, BigQuery), **vector** (pgvector). DynamoDB appears twice because it stores items by key and also understands their attributes.

---

## 2. The real difference — it isn't "schema vs schemaless"

### 2.1 The schema did not disappear, it moved

**"NoSQL is schemaless" is false, and correcting it is a strong move.** Every program that reads `payment["amount_minor"]` assumes that this field exists and is a number. That assumption is a schema. The only question is who checks it, and when.

- **Schema-on-write:** the relational database checks each row when it is written. A bad row never gets in.
- **Schema-on-read:** the database stores what it receives. Your code finds the problem when it reads.

Here is the failure that follows. An old release stored `amount` as a decimal. A new release stores `amount_minor` as an integer number of cents. Nobody converted the old documents:

```python
import json

STORED = [
    '{"id": 1, "amount_minor": 4250, "currency": "CHF"}',   # written by today's code
    '{"id": 2, "amount": 42.5}',                            # written by the old release
]


def total_minor(rows: list[str]) -> int:
    total = 0
    for raw in rows:
        payment = json.loads(raw)
        total += payment["amount_minor"]
    return total


try:
    print(total_minor(STORED))
except KeyError as exc:
    print("KeyError:", exc)
```

```text
KeyError: 'amount_minor'
```

The write was wrong months ago; the error appears today, in a different program. In PostgreSQL, the migration `ALTER TABLE … ADD COLUMN amount_minor bigint NOT NULL` would have failed on a table with existing rows, and forced the team to decide about them on the day of the change.

How teams live with schema-on-read:

- Validate at the edge of the application, for example with a Pydantic model on every read and write.
- Put a `schema_version` field in every record, and keep code that upgrades version 1 to version 2 while reading.
- Run a **backfill**: a job that rewrites old records into the new form.
- Use the database's own checks where they exist. MongoDB can enforce a JSON Schema on a collection (`$jsonSchema` validator).

### 2.2 The honest distinctions

| Dimension | Relational | NoSQL (typical) |
|---|---|---|
| **Schema enforcement** | On write, by the DB | On read, by your app (*schema-on-read*) |
| **Modelling driver** | Normalize by entity; joins at query time | **Model by access pattern**; denormalize |
| **Query flexibility** | Ad-hoc queries; the planner figures it out | Efficient only for anticipated patterns |
| **Transactions** | ACID, multi-row, mature | Often single-item; multi-item added later and constrained |
| **Scaling** | Vertical first; sharding is an extra project | Horizontal by design |
| **Joins** | Engine's job | Yours, in the application (or done once, at write time) |

The rows are connected. To spread data over many machines, the database wants each request to touch *one* partition. A join or a transaction across partitions needs several machines to cooperate, which is slow and can fail halfway. So these databases limit joins and transactions. Without joins, everything a screen needs must already be stored together. And to store it together, you must know the screen in advance. Horizontal scaling is the cause; the rest follows.

An **access pattern** is one precise question the application asks, with its input and its order: "given a merchant id, the 20 newest payments". To **denormalize** is to store a fact in more than one place, so that a read needs no join.

### 2.3 The one sentence that captures it

> **"In relational you model the data and derive queries from it. In DynamoDB or Cassandra you model the queries and derive the data layout from them. That's why adding a new access pattern to a relational schema is usually a new index, and in DynamoDB it can be a new GSI, a table redesign, or a backfill."**

(A GSI is a second copy of the table with a different key. §2.6 explains it.) The next sections prove the sentence with one example.

### 2.4 DynamoDB from zero: keys, Query and Scan

DynamoDB is the managed key-value and document database of AWS: there is no server to operate, and you pay for storage and for requests. It is the best system to practise on, because its rules are strict and few.

A **table** contains **items**. An item is a set of named **attributes**. Only the key attributes are mandatory. The **primary key** has one or two parts:

- The **partition key** (PK). DynamoDB hashes it to choose the physical partition.
- The **sort key** (SK), optional. Items with the same partition key are stored together, ordered by the sort key. Together the two must be unique.

There are three ways to read:

| Operation | You give | It reads |
|---|---|---|
| `GetItem` | The complete primary key | One item |
| `Query` | One partition key, and optionally a condition on the sort key (`=`, `<`, `between`, `begins_with`) | A contiguous range of one partition key |
| `Scan` | Nothing | **The whole table**, page by page |

A filter can be added to `Query` and `Scan`, but it is applied **after** the items have been read, and you pay for what was read. This toy version makes the difference countable:

```python
from bisect import insort
from collections import defaultdict

Item = dict[str, str | int]


class ToyTable:
    """Items grouped by partition key and kept sorted by sort key."""

    def __init__(self) -> None:
        self.partitions: dict[str, list[tuple[str, Item]]] = defaultdict(list)

    def put(self, pk: str, sk: str, **attributes: str | int) -> None:
        rows = self.partitions[pk]
        rows[:] = [row for row in rows if row[0] != sk]      # same full key = replace
        insort(rows, (sk, dict(attributes)), key=lambda row: row[0])

    def query(self, pk: str, sk_prefix: str = "") -> tuple[list[str], int]:
        """One partition, one contiguous range of sort keys."""
        hits = [sk for sk, _ in self.partitions[pk] if sk.startswith(sk_prefix)]
        return hits, len(hits)                               # items read = items returned

    def scan(self, **filters: str | int) -> tuple[list[str], int]:
        """Every item of every partition; the filter runs after the read."""
        read, hits = 0, []
        for pk, rows in self.partitions.items():
            for sk, item in rows:
                read += 1
                if all(item.get(k) == v for k, v in filters.items()):
                    hits.append(f"{pk} / {sk}")
        return hits, read


table = ToyTable()
for m in range(1, 101):                                      # 100 merchants
    table.put(f"MERCHANT#{m}", "PROFILE", name=f"Shop {m}")
    for day in range(1, 21):                                 # 20 payments each
        status = "declined" if (m, day) == (7, 5) else "captured"
        table.put(f"MERCHANT#{m}", f"PAYMENT#2026-11-{day:02d}#p{m}-{day}", status=status)

print(table.query("MERCHANT#7", "PAYMENT#2026-11-0")[1], "items read by the query")
print(table.query("MERCHANT#7", "PAYMENT#2026-11-05"))
print(table.scan(status="declined"))
```

```text
9 items read by the query
(['PAYMENT#2026-11-05#p7-5'], 1)
(['MERCHANT#7 / PAYMENT#2026-11-05#p7-5'], 2100)
```

- The first query asks for the payments of merchant 7 on 1–9 November. It reads 9 items and returns 9. (The toy checks prefixes one by one; the real database jumps to the start of the range because the items are sorted.)
- The scan returns **one** item, but it read all 2,100. With 200 million items it would read 200 million, to return the same one.

### 2.5 Access-pattern-first design, worked through

**Step 1: write the questions before the tables.** For the payments API:

| # | Access pattern | Input | Order |
|---|---|---|---|
| 1 | Show a merchant's profile | merchant id | – |
| 2 | Newest payments of a merchant, page by page | merchant id | newest first |
| 3 | A payment with all its refunds | payment id | by time |

**Step 2: choose keys so that each question is one `Query` or `GetItem`.** A common technique is **single-table design**: several entity types share one table, and generic key attributes named `PK` and `SK` receive values with a type prefix.

```text
PK             SK                              other attributes
MERCHANT#7     PROFILE                         name="Bern Books", country="CH"
MERCHANT#7     PAYMENT#2026-11-02T08:15#p-501  amount_minor=4250, status="captured"
MERCHANT#7     PAYMENT#2026-11-03T10:00#p-502  amount_minor=9900, status="captured"
PAYMENT#p-502  DETAILS                         merchant_id=7, amount_minor=9900
PAYMENT#p-502  REFUND#2026-11-04T09:00#r-1     amount_minor=2000
PAYMENT#p-502  REFUND#2026-11-05T14:30#r-2     amount_minor=1000
```

- Pattern 1: `GetItem(PK=MERCHANT#7, SK=PROFILE)`.
- Pattern 2: `Query(PK=MERCHANT#7, SK begins_with PAYMENT#)`, read backwards. The time is written year first, so alphabetical order is time order.
- Pattern 3: `Query(PK=PAYMENT#p-502)`. One request returns the payment and its refunds, which in SQL would be a join. The join was done in advance, by storing the rows side by side.

The price is visible: payment `p-502` is stored twice. The writer must keep both copies equal, usually with a transaction (§2.7).

**Step 3: write the request.** With boto3, the AWS library for Python (you need an AWS account or DynamoDB Local, the version AWS offers to run on your machine):

```python
import boto3
from boto3.dynamodb.conditions import Key

table = boto3.resource("dynamodb").Table("payments")

page = table.query(
    KeyConditionExpression=Key("PK").eq("MERCHANT#7") & Key("SK").begins_with("PAYMENT#"),
    ScanIndexForward=False,        # descending sort key: newest first
    Limit=20,
)
payments = page["Items"]
next_key = page.get("LastEvaluatedKey")   # pass it as ExclusiveStartKey to get the next page
```

`LastEvaluatedKey` is the key where reading stopped. Sending it back continues from there without re-reading earlier items. A page also ends after 1 MB of data, so a missing `LastEvaluatedKey`, not a short page, is the sign that you reached the end.

**Step 4: a new question arrives.** The product team wants "all *disputed* payments of all merchants, newest first". No key starts with the status.

- In PostgreSQL: `CREATE INDEX CONCURRENTLY ON payments (status, created_at)`, and write the query. (`CONCURRENTLY` builds the index without blocking writes.)
- In DynamoDB: a new index whose partition key is an attribute that *old items may not have*. If they do not, a backfill must rewrite them. And if one status holds millions of items, that one partition key becomes hot (§2.8).

This is the sentence of §2.3 in practice. Single-table design is powerful, and it is notoriously hard to change later for the same reason.

### 2.6 Secondary indexes: GSI and LSI

A **secondary index** is a copy of the items, organised under another key and maintained by DynamoDB. You query it like a table.

| | GSI (global secondary index) | LSI (local secondary index) |
|---|---|---|
| **Partition key** | Any attribute | The same as the table |
| **Sort key** | Any attribute | A different one |
| **When created** | Any time; DynamoDB fills it from existing items | Only when the table is created |
| **Reads** | Eventually consistent only | Eventual or strong |
| **Capacity** | Its own | Shared with the table |
| **Extra limit** | 20 per table by default | 5 per table, and at most 10 GB per partition-key value (table and LSIs together) |

"Global" means that the index spans all partitions; "local" means that it reorders the items inside each partition key.

Three consequences:

- After you write an item, a GSI query may not see it for a moment. Do not use a GSI to check "did I just create this?".
- An item without the index's key attributes does not appear in the index. This is useful: write a `disputed_at` attribute only on disputed payments, and the index contains only them. It is called a **sparse index**.
- If a GSI with provisioned capacity cannot keep up, writes to the *table* are throttled (rejected for the moment), because the copy must not fall behind without limit.

Since November 2025 a GSI key can combine up to four attributes for the partition part and four for the sort part. Before that, you had to concatenate them into one string, such as `CH#captured`. You will still see such strings in most existing tables.

### 2.7 Consistency, conditions, transactions and cost

**Reads.** DynamoDB keeps each partition on three storage nodes in different data centres (*availability zones*). A write is confirmed when a majority has it. A default read asks one copy and may be stale for a short time. `ConsistentRead=True` returns the newest confirmed value. It costs twice as much and works on the table and on LSIs, not on GSIs.

**Cost, with numbers.** Work is measured in units:

- 1 **read unit** = one strongly consistent read of up to 4 KB. An eventually consistent read costs half. A transactional read costs double.
- 1 **write unit** = one write of up to 1 KB. A transactional write costs double.

A page of 20 payments of 500 bytes each is 10,000 bytes. That rounds up to three blocks of 4 KB: 3 units strongly consistent, 1.5 eventually consistent. A scan of 200 million such items reads about 100 GB: roughly 12 million units each time it runs.

**Conditional writes** are the tool against races. The condition is checked and the write applied as one atomic step:

```python
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError

table = boto3.resource("dynamodb").Table("payments")


def create_once(payment_id: str, amount_minor: int) -> bool:
    """Return True if we created the payment, False if it already existed."""
    try:
        table.put_item(
            Item={"PK": f"PAYMENT#{payment_id}", "SK": "DETAILS", "amount_minor": Decimal(amount_minor)},
            ConditionExpression="attribute_not_exists(PK)",
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return False
        raise
    return True
```

Without the condition, `put_item` silently replaces the existing item. With it, only one of two concurrent requests succeeds. It is the DynamoDB form of a unique constraint. (Numbers come back from boto3 as `Decimal`; plain Python `float` values are refused, which is good news for money.)

**Transactions.** `TransactWriteItems` groups up to **100 items**, 4 MB in total, in one all-or-nothing operation, also across tables in the same region. You send all the actions at once. You cannot open a transaction, read, think in Python and then write, as with SQL.

**Item size:** at most **400 KB**, including attribute names. Put large payloads in S3 (AWS file storage) and store the reference.

**Several regions.** A *global table* is copied between AWS regions. In its default mode, copying is asynchronous and concurrent writes to one item are resolved by last writer wins, so avoid updating the same balance in two regions.

### 2.8 Hot partitions

One physical partition serves at most about **3,000 read units and 1,000 write units per second**. Total capacity grows by adding partitions, but one partition key value cannot use capacity from others in an unlimited way.

Suppose all payments of the day use `PK=DAY#2026-11-27`, and Black Friday brings 5,000 payments of 1 KB per second. All of them go to the same key. The limit is about 1,000, so most requests are rejected with a throttling error while the rest of the table is idle. That is a **hot partition**. DynamoDB moves capacity towards busy partitions and can split them (*adaptive capacity*), but it cannot rescue a single key whose sort key always grows.

**How you notice:** throttled requests in the CloudWatch metrics (the AWS monitoring service) although consumed capacity is far below what the table allows. CloudWatch Contributor Insights can show the most used keys.

**Mitigations:**

1. Choose a key with many values and even traffic: `MERCHANT#7`, not `DAY#…` or `STATUS#captured`.
2. **Write sharding:** add a suffix, so that one logical key becomes several. With 10 suffixes, 5,000 writes per second become about 500 per key. The price is paid by the reader: "all payments of the day" is now 10 queries whose results you merge.
3. Put a cache in front, if the heat comes from reads of the same item.

The suffix can be random. Calculating it from the payment id is better, because you can then find a known payment without asking all ten keys:

```python
from hashlib import sha256


def day_key(day: str, payment_id: str, shards: int = 10) -> str:
    digest = sha256(payment_id.encode()).digest()
    return f"DAY#{day}#{int.from_bytes(digest[:8], 'big') % shards}"


print(day_key("2026-11-27", "p-501"))
print(day_key("2026-11-27", "p-501"))
```

The two calls print the same key, and different payments spread over the suffixes 0 to 9.

### 2.9 When DynamoDB is the wrong choice

- The questions are not known yet, or product people invent new filters every week.
- You need reports. The usual answer is to export the data to an analytical store.
- Transactions need to read, decide and write over many entities.
- Your team wants to leave AWS or run the exact same database everywhere.

### 2.10 The section in one minute

- The schema always exists. NoSQL moves the check from the database (on write) to your code (on read).
- **Partition key** chooses the partition; **sort key** orders items inside it. Together they are the primary key.
- Efficient reads need the partition key, plus optionally a sort key range. Anything else is a **Scan** of the whole table.
- **GSI**: different partition key, eventually consistent, own capacity, can be added later. **LSI**: same partition key, different sort key, only at table creation.
- **Single-table design** overloads one table with several entity types (`PK=USER#123`, `SK=ORDER#456`). Powerful, and hard to evolve.
- **Hot partition**: skewed traffic on one key is throttled. Fix the key, or add a suffix and merge on read.
- Limits: item **400 KB**; transaction **100 items**; one partition about 3,000 read and 1,000 write units per second.

---

## 3. When to choose which — the decision framework

### 3.1 The questions, in the order that decides

A team says: "we expect growth, so let's start on Cassandra." That is a conclusion without questions. Ask these, in this order:

1. **What must never be wrong?** Money, stock and bookings need multi-row transactions and constraints. This often ends the discussion.
2. **Do we know every query?** If the list is short and stable, access-pattern design is possible. If not, you need a query planner and joins.
3. **Does it fit on one machine?** Calculate; don't guess (§3.2).
4. **What is the shape of one read?** One aggregate, one time range, a ranked text search, a total over a billion rows?
5. **Who will operate it?** Each extra database needs backups, monitoring, upgrades, access control and someone who can repair it at night.

### 3.2 "Does it fit on one machine?" is arithmetic

Take a payment company with 2 million payments per day.

```text
average writes   2,000,000 / 86,400 s            ≈ 23 per second
peak (×10)                                       ≈ 230 per second
storage          2,000,000 × 1 KB × 365          ≈ 730 GB per year, before indexes
```

A well-configured PostgreSQL server typically handles thousands of small write transactions per second. The exact number depends on disk, indexes and transaction design, so measure yours. But 230 is not near the limit. Storage is the larger topic here, and partitioning by month handles it (`week1_databases/06_scaling.md` §4).

Compare the terminal heartbeats from §1.1: 5,000 writes per second, all day, is 432 million rows per day. That deserves a different decision.

### 3.3 Choose relational when

- **Data is genuinely relational:** many-to-many, or entities referenced from several places. Each fact is stored once and joined.
- **You need multi-row ACID transactions** (money, inventory, bookings). Debit and credit happen together or not at all.
- **Query patterns will evolve** and you can't enumerate them upfront. A new question costs an index.
- **Reporting and ad-hoc analytics matter.** Anyone who knows SQL can ask.
- **Integrity must be enforced centrally, across multiple writers.** The API, the nightly job and the person with a SQL console all meet the same constraints.

### 3.4 Choose NoSQL when

- **Access patterns are few, known and stable.**
- **Scale genuinely exceeds one node's write capacity.** Read load alone is not enough: replicas and caches solve that on a relational system.
- **The data is naturally an aggregate:** a document read and written as a unit.
- **Schema varies legitimately per record,** such as event payloads from twenty different providers. (Also consider one `jsonb` column, §3.7.)
- **Single-digit-millisecond latency at large scale is the requirement,** and the requests are simple.

### 3.5 🎯 The answer that shows judgement

> "My default is Postgres, and I think that's the right default in 2026 — it does JSONB, full-text search, geospatial via PostGIS, time-series via Timescale, and it'll handle far more scale than people expect. I'd move to a specialised store when I have a *specific* reason: DynamoDB when I need consistent single-digit-millisecond latency at unpredictable scale with known access patterns, Cassandra for write-heavy time-series, Elasticsearch for real relevance-ranked search. What I try to avoid is picking a distributed database for a problem that fits on one machine, because you pay the complexity immediately and get the scale benefit hypothetically."

The names in that answer, so that a follow-up question does not surprise you:

- **JSONB** is PostgreSQL's binary JSON column type (§3.7).
- **Full-text search** in PostgreSQL splits text into normalized words (`tsvector`) and searches them through a GIN index. It is good for a search box; Elasticsearch gives finer relevance ranking, typo tolerance and facets.
- **PostGIS** is an extension with geographic types and indexes: "terminals within 2 km".
- **TimescaleDB** is an extension that partitions a table by time automatically and compresses old parts.

### 3.6 The hybrid, which is what real systems look like

> "In practice it's rarely either/or. At Bold, transactional payment state belongs in a relational store with real ACID guarantees, because a lost or duplicated state transition is money. But the event stream around it — webhook deliveries, audit trail, IoT telemetry from the terminals — is append-only, high-volume, and read by known patterns. That's a different storage decision, and using one engine for both would compromise one of them."

As a picture:

```text
API ──> PostgreSQL (truth: payments, ledger)
              │  outbox table
              └──> relay ──> queue ──┬──> OpenSearch   (search screen, derived)
                                     └──> ClickHouse   (reports, derived)
terminals ──> stream ──> Cassandra / TimescaleDB       (telemetry, known patterns)
Redis: sessions and cache, can be lost
```

| Store | Why this one | What if it is lost or late? |
|---|---|---|
| PostgreSQL | Transactions and constraints for money | Unacceptable: replicas and backups |
| Telemetry store | Append-only, thousands of writes per second, read by terminal and time | A gap in a chart |
| OpenSearch | Text search with ranking | Rebuild it from PostgreSQL |
| Redis | Sub-millisecond lookups | Users log in again; the cache refills |

**The follow-up question is always: how do they stay in sync?** The naive code writes to PostgreSQL and then to OpenSearch. If the process dies between the two, they disagree forever. This is the **dual-write problem**: there is no common transaction. The usual fix is the **outbox pattern**. In the *same* PostgreSQL transaction you change the payment and insert a row into an `outbox` table. A separate process reads the outbox and publishes each event, retrying until it succeeds. Consumers must be **idempotent**, meaning that processing the same event twice has the effect of once (§5 shows how). `foundations/06_distributed_systems.md` §5 has the full treatment.

### 3.7 Postgres as a NoSQL store

Worth knowing because it collapses a lot of "we need MongoDB" arguments. A `jsonb` column holds a document, and an index can search inside it.

```sql
CREATE TABLE docs (id bigserial PRIMARY KEY, data jsonb);

INSERT INTO docs (data) VALUES
  ('{"name": "Ana",  "status": "active",  "meta": {"tier": "gold"},   "items": [{"sku": "MUG", "price": 150}]}'),
  ('{"name": "Beat", "status": "blocked", "meta": {"tier": "silver"}, "items": [{"sku": "TEA", "price": 20}]}');

CREATE INDEX idx_data ON docs USING GIN (data jsonb_path_ops);
```

`bigserial` is an automatically increasing 64-bit id. A **GIN** index (generalized inverted index) stores, for each piece inside the document, the list of rows that contain it. `jsonb_path_ops` is a variant that is smaller and faster but supports only containment and JSONPath searches.

| Query | Operator | Returns |
|---|---|---|
| `SELECT data->>'name' FROM docs WHERE data @> '{"status": "active"}';` | `@>` "contains this fragment"; can use the GIN index | `Ana` |
| `SELECT data->>'name' FROM docs WHERE data->'meta'->>'tier' = 'gold';` | `->` gets a value as JSON, `->>` as text; **cannot** use this GIN index | `Ana` |
| `SELECT data->>'name' FROM docs WHERE data @? '$.items[*] ? (@.price > 100)';` | `@?` "does this JSONPath find anything?" | `Ana` |

Read the JSONPath as: from the root (`$`), take every element of `items`, and keep those where the price of the current element (`@`) is above 100. The GIN index has limited use here, because it stores equal values, not ranges.

The second query is a common surprise in production: the GIN index exists, yet the plan shows a sequential scan. Either write it as containment, `data @> '{"meta": {"tier": "gold"}}'`, or create a B-tree index on the expression: `CREATE INDEX ON docs ((data->'meta'->>'tier'))`.

**`jsonb` vs `json`:** `json` stores the raw text. It preserves whitespace, key order and duplicate keys, must be parsed again on every access, and cannot be indexed with GIN directly. `jsonb` stores a parsed binary form: indexable, keeps only the last of duplicate keys, slightly slower to write. **Use `jsonb` essentially always.** The exception is when you must return exactly the bytes you received, for example to verify a signature later; then store `text` or `bytea`.

**The limits of the trick.** Updating one field of a document writes a new version of the whole row, so large documents that change often are expensive. The planner also has poorer statistics about values inside JSON than about real columns. A good rule: fields that you filter, join or constrain become columns; the variable rest stays in `jsonb`.

### 3.8 The section in one minute

Relational is the default, because it keeps future questions cheap and wrong data out. Move a workload to a specialised store when you can name the reason with a number: writes per second above one node, a latency target with fixed simple requests, relevance ranking, or analytical scans. Real systems combine a relational core with derived stores, connected by an outbox. And PostgreSQL's `jsonb` with a GIN index covers many "flexible schema" needs without a second database.

---

## 4. ORMs — plain SQL vs generated queries

This topic was listed explicitly on your interview record. You've used Tortoise ORM; SQLAlchemy is the one they'll most likely probe.

### 4.1 The problem: rows are not objects

Without an ORM, reading a payment looks like this:

```python
row = cursor.execute("SELECT id, status, amount_minor FROM payments WHERE id = %s", (42,)).fetchone()
payment = Payment(id=row[0], status=row[1], amount_minor=row[2])
```

Multiply it by 60 tables and by insert, update and delete, and you maintain thousands of lines that only copy values between tuples and objects. An **ORM** (object-relational mapper) generates this copying from a description of your classes. It also generates the SQL. That second part is the source of both the comfort and the trouble.

All the SQLAlchemy examples in this section use the two classes below. The database is SQLite in memory, so you need nothing except the library. Create a project with `uv init orm-lab && cd orm-lab && uv add sqlalchemy`, and save this as `models.py`:

```python
from typing import Any

from sqlalchemy import ForeignKey, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Merchant(Base):
    __tablename__ = "merchants"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    payments: Mapped[list["Payment"]] = relationship(back_populates="merchant")


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    merchant_id: Mapped[int] = mapped_column(ForeignKey("merchants.id"), index=True)
    amount_minor: Mapped[int]
    status: Mapped[str] = mapped_column(default="authorized")
    merchant: Mapped[Merchant] = relationship(back_populates="payments")


engine = create_engine("sqlite://")          # add echo=True to print every statement
statements: list[str] = []                   # every SQL statement that was sent


@event.listens_for(engine, "before_cursor_execute")
def record(conn: Any, cursor: Any, statement: str, parameters: Any, context: Any, executemany: bool) -> None:
    statements.append(statement)


Base.metadata.create_all(engine)
with Session(engine) as session, session.begin():
    for n in range(1, 4):                    # 3 merchants with 2 payments each
        session.add(Merchant(name=f"Shop {n}", payments=[Payment(amount_minor=1000 * n), Payment(amount_minor=500)]))
statements.clear()
```

- `Mapped[int]` declares a column and its Python type. `mapped_column(...)` adds details such as the key.
- `relationship()` creates no column. It says: "`payment.merchant` is the object on the other side of the foreign key". `back_populates` keeps the two sides equal in memory.
- The **engine** owns the connection pool. The `event` hook is called before each statement; here it records the text, so that we can count.
- `create_all` creates the tables. In a real project a **migration tool** (Alembic for SQLAlchemy, built into Django) does this in versioned steps.

### 4.2 What ORMs give you

- **Mapping** between rows and objects.
- **Migrations:** versioned scripts that change the schema, generated from the difference between models and database, and then reviewed by you.
- **Connection and session management.**
- **Portability** between databases, for ordinary queries.
- **Injection safety by default:** values are sent as parameters, separate from the SQL text. An attacker's `' OR 1=1 --` stays a harmless string.
- **Composable queries:** a query is an object, so a filter can be added conditionally without gluing strings together.

### 4.3 The session, built by hand

The **Session** is not just a connection. Know what it does for you. Two patterns from the book *Patterns of Enterprise Application Architecture* are inside every SQLAlchemy `Session`:

- **Identity Map:** within one session, a given primary key maps to exactly one Python object. Load payment 42 twice and you get the *same* object, not two copies that could disagree.
- **Unit of Work:** the session tracks every object you add or modify, and writes all the changes in one go. You don't call `save()` per object.

Both fit in a small program that uses only the standard library:

```python
import sqlite3
from dataclasses import dataclass


@dataclass
class Payment:
    id: int
    status: str
    amount_minor: int


class MiniSession:
    def __init__(self, conn: sqlite3.Connection) -> None:
        self.conn = conn
        self.identity_map: dict[int, Payment] = {}
        self.clean: dict[int, tuple[str, int]] = {}      # values as last seen in the database
        self.new: list[Payment] = []

    def run(self, sql: str, args: tuple[object, ...]) -> sqlite3.Cursor:
        print("   SQL:", sql, args)
        return self.conn.execute(sql, args)

    def get(self, payment_id: int) -> Payment:
        if payment_id in self.identity_map:              # identity map: no second query
            return self.identity_map[payment_id]
        row = self.run("SELECT id, status, amount_minor FROM payments WHERE id = ?", (payment_id,)).fetchone()
        payment = Payment(*row)
        self.identity_map[payment.id] = payment
        self.clean[payment.id] = (payment.status, payment.amount_minor)
        return payment

    def add(self, payment: Payment) -> None:
        self.new.append(payment)                         # remembered, not written

    def flush(self) -> None:                             # unit of work: write all the differences
        for p in self.new:
            self.run("INSERT INTO payments VALUES (?, ?, ?)", (p.id, p.status, p.amount_minor))
            self.identity_map[p.id] = p
            self.clean[p.id] = (p.status, p.amount_minor)
        self.new.clear()
        for p in self.identity_map.values():
            if (p.status, p.amount_minor) != self.clean[p.id]:
                self.run("UPDATE payments SET status = ?, amount_minor = ? WHERE id = ?",
                         (p.status, p.amount_minor, p.id))
                self.clean[p.id] = (p.status, p.amount_minor)

    def commit(self) -> None:
        self.flush()
        self.conn.commit()
        print("   COMMIT")


conn = sqlite3.connect(":memory:")
conn.execute("CREATE TABLE payments (id INTEGER PRIMARY KEY, status TEXT, amount_minor INTEGER)")
conn.execute("INSERT INTO payments VALUES (42, 'authorized', 4250)")

session = MiniSession(conn)
print("1. load payment 42 twice")
first = session.get(42)
second = session.get(42)
print("   same object:", first is second)

print("2. change it twice, add a new one: no SQL yet")
first.status = "capturing"
first.status = "captured"
session.add(Payment(43, "authorized", 1200))

print("3. commit")
session.commit()
```

```text
1. load payment 42 twice
   SQL: SELECT id, status, amount_minor FROM payments WHERE id = ? (42,)
   same object: True
2. change it twice, add a new one: no SQL yet
3. commit
   SQL: INSERT INTO payments VALUES (?, ?, ?) (43, 'authorized', 1200)
   SQL: UPDATE payments SET status = ?, amount_minor = ? WHERE id = ? ('captured', 4250, 42)
   COMMIT
```

- Step 1: two `get` calls, one `SELECT`. The second answer came from the dictionary.
- Step 2: three changes in Python, no SQL. The database knows nothing yet.
- Step 3: the session compares each object with the values it loaded. Payment 42 changed twice but needs one `UPDATE`.

SQLAlchemy does the same with more care. It updates only the changed columns, and it calculates the order from the relationships: a merchant is inserted before its payments, because the foreign key requires it.

### 4.4 Flush, commit, expire: the life of an object

Three verbs are often confused:

| Verb | What happens | Who can see the change |
|---|---|---|
| `session.flush()` | Pending changes are sent as SQL; the transaction stays open | Only this transaction |
| `session.commit()` | Flush, then `COMMIT` | Everybody |
| `session.rollback()` | `ROLLBACK`; objects are reset to the database state when next used | Nobody |

**Autoflush:** before the session runs a query, it flushes, so that the query sees your own changes. This is why an `INSERT` can appear in the log "too early", and why a constraint error can be raised by an innocent-looking `SELECT`.

**Expiry:** after `commit()`, objects are **expired** by default (`expire_on_commit=True`): their values are forgotten. The reason is honesty: the transaction is over, and other transactions may change the row. The next attribute access reloads it with a new `SELECT`. Three consequences follow:

- You see an extra query after each commit, for example when you build the response from the object.
- If the session is already closed, the reload is impossible and you get `DetachedInstanceError`. A **detached** object is one that no longer belongs to a session.
- In async code, the reload fails even with an open session (§4.12).

With `Session(engine, expire_on_commit=False)`, objects keep their last known values. You accept that they may be old. This is common in web APIs, where the object only has to survive until the response is built.

The standard form for a unit of work is:

```python
with Session(engine) as session, session.begin():   # commits on success, rolls back on exception
    payment = session.get(Payment, payment_id)
    payment.capture(amount)                          # domain method changes state
# flush + COMMIT happen here
```

(`capture` stands for a method of your own class that checks the rules and changes `status`.) `session.begin()` opens the transaction. Leaving the block normally commits; an exception rolls back. That is also the shape of the **Unit of Work port** in hexagonal architecture (Week 5): the use case opens it, the domain changes objects, the UoW commits them atomically.

### 4.5 The N+1 query problem, seen and fixed

This is by far the most common ORM failure. The code is innocent. Save it as `n_plus_one.py` next to `models.py`:

```python
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from models import Merchant, Payment, engine, statements


def show(label: str) -> None:
    print(f"{label}: {len(statements)} queries")
    statements.clear()


with Session(engine) as session:
    for merchant in session.scalars(select(Merchant)).all():
        _ = [p.amount_minor for p in merchant.payments]      # lazy load: one SELECT per merchant
show("lazy")

with Session(engine) as session:
    query = select(Merchant).options(selectinload(Merchant.payments))
    for merchant in session.scalars(query).all():
        _ = [p.amount_minor for p in merchant.payments]      # already in memory
show("selectinload")

with Session(engine) as session:
    payments = session.scalars(select(Payment).options(joinedload(Payment.merchant))).all()
    _ = [p.merchant.name for p in payments]
show("joinedload")
```

Expected output of `uv run n_plus_one.py`:

```text
lazy: 4 queries
selectinload: 2 queries
joinedload: 1 queries
```

**What happened in the first block.** `merchant.payments` is not data. It is a hook that runs a query on first access. This is **lazy loading**. One query fetched the merchants, then each merchant ran its own. That is 1 + N, with N = 3. The SQL (column lists shortened):

```sql
SELECT id, name FROM merchants;
SELECT … FROM payments WHERE merchant_id = 1;
SELECT … FROM payments WHERE merchant_id = 2;
SELECT … FROM payments WHERE merchant_id = 3;
```

**Why it hurts.** Each query is fast; the round trips add up. With 1,000 merchants and 1 ms per round trip, the page waits a full second for the network. No single query is slow, so a slow-query log shows nothing. On your laptop, with 3 rows and a local database, you don't notice.

⚠️ In the other direction, from many payments to their merchant, the identity map changes the count. A merchant that is already loaded costs no query. So 500 payments of 20 merchants cost up to 1 + 20 queries, not 501. The worst case, 501, needs a different merchant for each payment. Measure before you state a number.

**The two fixes**, both called **eager loading**:

```sql
-- selectinload(Merchant.payments): two queries, the second with all ids at once
SELECT id, name FROM merchants;
SELECT … FROM payments WHERE merchant_id IN (1, 2, 3);

-- joinedload(Payment.merchant): one query with a join
SELECT … FROM payments LEFT OUTER JOIN merchants ON merchants.id = payments.merchant_id;
```

| | `joinedload` | `selectinload` |
|---|---|---|
| Queries | 1 | 1 per relationship (large key lists are split into batches of 500) |
| Best for | **Many-to-one:** each payment has one merchant, so the join adds columns but no rows | **One-to-many:** the parent rows are not repeated |
| Danger | On a collection, the parent is repeated once per child | One more round trip |

Why not a join for collections? With 100 merchants and 50 payments each, a join returns 5,000 rows, and each merchant's columns travel 50 times. If you join a *second* collection with 20 rows, each merchant produces 50 × 20 = 1,000 rows. `selectinload` returns 100 + 5,000 + 2,000 rows instead of 100,000. For this reason SQLAlchemy requires `session.scalars(query).unique()` when you use `joinedload` on a collection: you must say that the repeated parents should be removed.

This is the SQLAlchemy 2.0 style: `select()` with `session.scalars()` (objects) or `session.execute()` (rows). The older `session.query()` still works but is legacy. Use the 2.0 style in new code and in interviews.

### 4.6 Detecting N+1 before your users do

> **The detection method matters more than the fix.** "I turn on `echo=True` in development, and I assert on query counts in integration tests, so an N+1 fails CI rather than being discovered in production."

- **`create_engine(url, echo=True)`** prints every statement. The same can be done through logging: set the logger `sqlalchemy.engine` to `INFO`. A repeated statement that differs only in the parameter is the signature of N+1.
- **A test with a query count.** It reuses the `statements` list from §4.1. The important detail is to load *several* parents: with one parent, lazy loading also takes 2 queries and the test proves nothing.

    `assert len(statements) <= 2, statements`

- **`raiseload`** forbids lazy loading for a query: `select(Merchant).options(raiseload("*"))` makes an access to an unloaded relationship raise an error. You find the problem at the exact line.
- **In production**, `pg_stat_statements` is a PostgreSQL extension that counts executions and time per normalized query. An N+1 shows as a tiny query with a huge number of `calls`. Tracing tools show the same as a staircase of identical spans inside one request.

`practice/U01_databases.md` D1.8 is the full drill on a real PostgreSQL database.

### 4.7 The same ideas in Django

Django's ORM is a different design. There is **no session, no identity map and no unit of work**. The object itself knows how to save.

```python
from django.db import models


class Merchant(models.Model):
    name = models.TextField()


class Payment(models.Model):
    merchant = models.ForeignKey(Merchant, on_delete=models.PROTECT, related_name="payments")
    amount_minor = models.BigIntegerField()
    status = models.CharField(max_length=20, default="authorized")
```

A **QuerySet** such as `Payment.objects.filter(status="captured")` is a description of a query. It runs only when you iterate over it, take its `len()`, or otherwise need the rows. `print(queryset.query)` shows the SQL approximately.

| Topic | SQLAlchemy | Django |
|---|---|---|
| Write a change | Change the object; the session flushes | `payment.save()` runs SQL immediately |
| Load the same row twice | One object | Two independent objects that can disagree |
| Columns written | Only the changed ones | **All**, unless you use `save(update_fields=["status"])` |
| Transaction | Opened at first use, ended by `commit()` | Autocommit per statement; group with `transaction.atomic()` |
| Many-to-one, eager | `joinedload` | `select_related("merchant")` → a join |
| One-to-many, eager | `selectinload` | `prefetch_related("payments")` → a second query with `IN` |
| Count queries in a test | Event hook | `with self.assertNumQueries(2):` |

The "all columns" row causes real bugs. Request A loads a payment and changes the status. Request B loads the same payment and changes a note. Both call `save()`, and the second one writes back its *old* copy of the other's field. Use `update_fields`, or let the database do the arithmetic with `F()`:

```python
from django.db.models import F

Account.objects.filter(id=7, balance__gte=30).update(balance=F("balance") - 30)
```

```sql
UPDATE account SET balance = balance - 30 WHERE id = 7 AND balance >= 30;
```

`F("balance")` means "the current value of this column in the database", not a value in Python. `update()` returns the number of rows changed: 0 means that the balance was too low.

**New in Django 6.1 (August 2026): fetch modes.** They decide what happens when code touches a relation that was not loaded:

- `models.FETCH_ONE`: one query for this object. This is the default and the old behaviour, so N+1 is still possible.
- `models.FETCH_PEERS`: one query that loads the relation for all objects from the same QuerySet. Most N+1 problems become 2 queries.
- `models.FETCH_RAISE`: raises `FieldFetchBlocked`, like `raiseload`.

Usage: `Payment.objects.fetch_mode(models.FETCH_PEERS)`. They cover foreign keys, one-to-one relations and deferred fields. They do not cover collections such as `merchant.payments.all()`, which still need `prefetch_related`.

### 4.8 Session scope: one session per unit of work

How long should a session live? One request, or one background job. The two wrong answers explain why.

**A global session** (created at import, shared by all requests):

- The session is not thread-safe. Two threads mix their changes, and one commits the half-finished work of the other.
- The identity map serves values from an old read, until something expires them.
- After a database error the transaction is broken. Every later request fails with `PendingRollbackError` until somebody calls `rollback()`.

**A session per function call.** Two steps of one use case run in two transactions, so the first can commit while the second fails.

In FastAPI, a dependency gives each request its own session:

```python
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from sqlalchemy.orm import Session, sessionmaker

from models import Payment, engine

app = FastAPI()
SessionFactory = sessionmaker(engine, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    with SessionFactory() as session:      # closed after the request; an open transaction is rolled back
        yield session


@app.post("/payments/{payment_id}/capture")
def capture(payment_id: int, session: Annotated[Session, Depends(get_session)]) -> dict[str, str]:
    with session.begin():                  # the transaction is visible in the use case
        payment = session.get(Payment, payment_id)
        if payment is None:
            raise HTTPException(status_code=404)
        payment.status = "captured"
    return {"status": payment.status}      # already committed
```

(To run it, change the engine in `models.py` to `sqlite:///lab.db`, a file. An in-memory SQLite database exists only for the thread that created it, and FastAPI runs handlers like this one in several threads.)

`sessionmaker` is a factory with fixed settings. The commit is inside the handler and not in the dependency, so that a failing commit still becomes an error response, and the client never sees "captured" before it is true. Closing the session returns the connection to the pool.

⚠️ Do not call another service while the transaction is open. The connection and the row locks stay occupied while you wait for the network, and ten slow calls can empty the pool (`week1_databases/06_scaling.md` §2).

### 4.9 Bulk operations

You must mark 100,000 old payments as `expired`. The object way loads 100,000 rows, builds 100,000 Python objects and sends 100,000 row updates (the driver may group them, but the database still executes each one). One statement does the same:

```python
from sqlalchemy import insert, update

result = session.execute(
    update(Payment).where(Payment.status == "authorized", Payment.id <= 100_000).values(status="expired")
)
print(result.rowcount)                     # number of rows changed

session.execute(insert(Payment), [         # many rows, few round trips
    {"merchant_id": 1, "amount_minor": 1200},
    {"merchant_id": 2, "amount_minor": 900},
])
session.commit()
```

| Task | SQLAlchemy | Django |
|---|---|---|
| Same change on many rows | `update(Model).where(…).values(…)` | `qs.update(…)` |
| Insert many rows | `session.execute(insert(Model), list_of_dicts)` | `Model.objects.bulk_create(objs, batch_size=1000)` |
| Different change per row | `session.execute(update(Model), list_of_dicts_with_id)` | `Model.objects.bulk_update(objs, ["status"])` |
| Millions of rows | PostgreSQL `COPY` through the driver | The same |

What you lose: these statements bypass your objects. Domain methods do not run, and in Django `save()` and the `pre_save`/`post_save` signals are not called. One huge `UPDATE` also keeps its row locks until commit and creates many dead row versions, so split it into batches of some thousands with a commit after each.

### 4.10 Locking through the ORM

Two requests capture the same payment at the same moment. Both read `authorized`, both call the card network, both write `captured`. The customer pays twice, and no error is raised. This is the read-compute-write race of `week1_databases/01_acid_and_isolation.md` §5. There are two families of fixes.

**Pessimistic: lock the row before deciding.**

```python
from sqlalchemy import select

with Session(engine) as session, session.begin():
    payment = session.scalars(select(Payment).where(Payment.id == 42).with_for_update()).one()
    if payment.status == "authorized":
        payment.status = "capturing"
```

`with_for_update()` adds `FOR UPDATE` to the `SELECT`. A second transaction waits at its own `SELECT` until the first commits, and then reads `capturing`. (SQLite has no row locks and ignores the option; use PostgreSQL to see the wait.) The slow call to the card network happens after this short transaction, and a second transaction stores the result.

⚠️ If the session had loaded payment 42 *before*, the identity map keeps the old attribute values even though the locking `SELECT` returned new ones. Lock on the first read, or use `session.refresh(payment, with_for_update=True)`, which overwrites the values.

In Django: `Payment.objects.select_for_update().get(id=42)`, inside `transaction.atomic()`. Outside a transaction Django raises an error, because the lock would be released immediately.

**Optimistic: detect that somebody else was faster.** Add a version number and let the ORM check it:

```python
class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    status: Mapped[str]
    version: Mapped[int] = mapped_column()
    __mapper_args__ = {"version_id_col": version}
```

Each flush now runs:

```sql
UPDATE payments SET status = 'captured', version = 4 WHERE id = 42 AND version = 3;
```

If another transaction already wrote version 4, this statement changes 0 rows, and SQLAlchemy raises `StaleDataError`. You reload and try again, or answer HTTP 409 (conflict). No lock is held while a human edits a form.

Choose pessimistic when conflicts are frequent and the work is short. Choose optimistic when conflicts are rare or the time between read and write is long.

### 4.11 What they cost you

1. **The N+1 query problem** (§4.5).
2. **Leaky abstraction.** The ORM lets you write code that looks cheap and generates something expensive. An example is `len(merchant.payments)`, which loads every payment to count them, where `SELECT count(*)` returns one number. You still have to read the SQL.
3. **Poor fit for complex analytics.** With window functions, recursive CTEs and `LATERAL`, the expression language becomes harder to read than the SQL it produces. For those, write the SQL yourself (example below).
4. **Bulk operations** done object by object (§4.9).
5. **Lazy loading outside a session** gives `DetachedInstanceError`. The typical case is a template or serializer that touches `payment.merchant` after the session is closed. Load what the response needs before you leave the session.
6. **The hidden state of the session** (§4.4, §4.8): changes are invisible to other connections until commit, objects expire after commit, and a long-lived session accumulates stale objects.

The way down to SQL for point 3:

```python
from sqlalchemy import text

rows = session.execute(
    text("SELECT merchant_id, sum(amount_minor) AS volume FROM payments WHERE status = :status GROUP BY merchant_id"),
    {"status": "captured"},
).all()
for row in rows:
    print(row.merchant_id, row.volume)
```

`text()` sends your SQL as written, in the same session and transaction. `:status` is a bound parameter. Never build the string with an f-string: that brings SQL injection back.

### 4.12 Async ORMs (relevant — your interviewer probed AsyncIO)

In `asyncio`, one thread serves many requests. A coroutine must say `await` where it waits for the network, so that others can run. Now look at `payment.merchant`. It is a plain attribute access, and there is no place to write `await`. If it had to run a query, it would either block the whole thread or fail. **Therefore implicit lazy loading cannot work in async code.** SQLAlchemy fails: it raises `MissingGreenlet`. ("Greenlet" is the small library that lets SQLAlchemy run its synchronous core inside async code. The message means: "I/O was attempted at a place where I cannot await".)

```python
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.orm import selectinload

from models import Merchant

engine = create_async_engine("postgresql+asyncpg://app:secret@localhost/shop")
SessionFactory = async_sessionmaker(engine, expire_on_commit=False)


async def merchants_with_payments() -> list[Merchant]:
    async with SessionFactory() as session:
        result = await session.scalars(select(Merchant).options(selectinload(Merchant.payments)))
        return list(result)
```

- `postgresql+asyncpg` selects asyncpg, an async PostgreSQL driver. Install with `uv add "sqlalchemy[asyncio]" asyncpg`. The `asyncio` extra brings greenlet, which SQLAlchemy 2.1 no longer installs by default.
- `selectinload` loads everything before the session closes.
- `expire_on_commit=False` matters even more here: an expired attribute would need hidden I/O.
- For an occasional relationship, inherit from `AsyncAttrs` (`class Base(AsyncAttrs, DeclarativeBase)`) and write `await merchant.awaitable_attrs.payments`. The I/O is then visible.
- One `AsyncSession` per task. Don't share one between coroutines started with `asyncio.gather`: it holds one connection with one conversation at a time.

**Tortoise** is async-native, so a relation is awaited or prefetched explicitly: `await Merchant.all().prefetch_related("payments")`. The N+1 problem still exists there, in the form of `await` inside a loop. **Django** offers async query methods (`await Payment.objects.aget(id=42)`, `async for`), and touching an unloaded relation in async code raises `SynchronousOnlyOperation`.

Expect this to come up if they connect the ORM and asyncio threads.

### 4.13 🎯 The position to take

> "I use an ORM for the 90% that's CRUD, because it gives me migrations, session handling, and parameterised queries for free — and hand-written SQL for the 10% that's genuinely complex. SQLAlchemy is good at this specifically because Core and ORM are separable, so I can drop to `text()` or the expression language without abandoning the tooling.
>
> The rule I enforce is: **you must be able to see the SQL your ORM generates.** If a developer can't answer 'what query does this line run,' that's the actual risk — not the ORM itself. So `echo` in dev, query-count assertions in tests, and `pg_stat_statements` in production to catch what slipped through."

(**CRUD** means create, read, update, delete: the simple operations on single records. **Core** is the lower layer of SQLAlchemy, which builds SQL from tables and expressions without objects or a session. The ORM is built on top of it. The 90/10 split is a way of speaking, not a measurement.)

### 4.14 The section in one minute

- The session is a **unit of work** (collects changes, writes them at flush) and an **identity map** (one object per primary key).
- Flush sends SQL; commit makes it permanent and expires the objects.
- **N+1:** lazy loading in a loop. `joinedload` for many-to-one, `selectinload` for one-to-many. Prove it with a query count in a test.
- Django has no session: `save()` writes immediately and writes all columns; `select_related` = join, `prefetch_related` = second query.
- One session per request or job; one `AsyncSession` per task. No network calls inside the transaction.
- Many rows: one `UPDATE`, not many objects.
- Races: `with_for_update()` when conflicts are frequent, a version column when they are rare.
- Async: no implicit lazy loading, so load eagerly.

---

## 5. Two SQL patterns every ORM user needs

### 5.1 The race that "check, then insert" cannot win

A payment provider sends the same webhook twice, a few milliseconds apart. (Providers do this on purpose: if they are not sure that you received it, they send it again.) The handler checks before it inserts:

```text
time   Request A                                     Request B
 1     SELECT … WHERE event_id = 'evt_1' → no row
 2                                                   SELECT … WHERE event_id = 'evt_1' → no row
 3     INSERT 'evt_1', credit the merchant
 4                                                   INSERT 'evt_1', credit the merchant again
```

Both checks were correct at the time they ran, and the merchant was credited twice. A transaction does not help at the default isolation level: B cannot see A's uncommitted row, and a `SELECT` that found nothing has no row to lock.

The solution is to let one object decide who was first: the **unique index**. Two entries with the same value cannot exist, and the index is checked as part of the insert itself. If a second insert arrives while the first is not yet committed, PostgreSQL makes it **wait** for the result. If the first commits, the second has a conflict. If the first rolls back, the second succeeds.

Without further instructions, the conflict is an error (`unique_violation`, SQLSTATE `23505`). `ON CONFLICT` says what to do instead.

### 5.2 Upsert: insert or update in one atomic statement

```sql
CREATE TABLE inventory (sku text PRIMARY KEY, qty integer NOT NULL);

INSERT INTO inventory (sku, qty) VALUES ('A1', 5)
ON CONFLICT (sku) DO UPDATE SET qty = inventory.qty + EXCLUDED.qty
RETURNING sku, qty;
```

Run the `INSERT` twice. The first returns `A1 | 5`, the second `A1 | 10`.

- `ON CONFLICT (sku)` names the column whose unique index may be violated. Without a unique constraint or index on it, PostgreSQL rejects the statement.
- `inventory.qty` is the value already in the table. `EXCLUDED.qty` is the value you tried to insert. "Excluded" is the name of the row that was refused.
- `RETURNING` gives back columns of the inserted or updated row, so you don't need another `SELECT`.

⚠️ This upsert *adds*. If a network timeout makes the client repeat it, the stock is increased twice. An upsert that *sets* a value (`SET qty = EXCLUDED.qty`) can be repeated without harm. To make an adding operation safe to repeat, you need the next pattern.

### 5.3 Idempotency: insert if absent, no error (the Headcount365 pattern)

```sql
CREATE TABLE processed_events (event_id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now());

INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id;
-- a row back → first time, do the work; no row → duplicate, skip
```

`$1` is the parameter, the event id. The first call returns one row. Every later call with the same id returns none: nothing was inserted, so there is nothing to return.

The marker and the work must be in the **same transaction**. In Python, with psycopg (the PostgreSQL driver):

```python
import psycopg


def handle_event(conn: psycopg.Connection, event_id: str, merchant_id: int, amount_minor: int) -> bool:
    """Return True if the event was applied, False if it was a duplicate."""
    with conn.transaction():
        first_time = conn.execute(
            "INSERT INTO processed_events (event_id) VALUES (%s) ON CONFLICT DO NOTHING RETURNING event_id",
            (event_id,),
        ).fetchone()
        if first_time is None:
            return False
        conn.execute(
            "UPDATE balances SET amount_minor = amount_minor + %s WHERE merchant_id = %s",
            (amount_minor, merchant_id),
        )
    return True
```

If the process dies after the first statement, both are rolled back, and the provider's next attempt does the work. If you committed the marker first, a crash would leave the event marked as done but never applied. If the work is outside the database, such as an email or a call to another API, this transaction cannot cover it. Then you need the outbox (§3.6) or an idempotency key that the other side understands.

### 5.4 From the ORM

```python
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Inventory


def receive_stock(session: Session, sku: str, qty: int) -> int:
    statement = insert(Inventory).values(sku=sku, qty=qty)
    statement = statement.on_conflict_do_update(
        index_elements=[Inventory.sku],
        set_={"qty": Inventory.qty + statement.excluded.qty},
    ).returning(Inventory.qty)
    return session.execute(statement).scalar_one()
```

(`app.models.Inventory` stands for a mapped class with `sku` as primary key and `qty`.) The import comes from the PostgreSQL dialect, because `ON CONFLICT` is not standard SQL. In Django the equivalent is `bulk_create(objs, update_conflicts=True, unique_fields=["sku"], update_fields=["qty"])`, which sets values but does not add them. Django's `get_or_create` is only safe if a unique constraint exists on the lookup fields.

The standard SQL command `MERGE` (PostgreSQL 15 and later) also combines insert and update. It is made for loading one table into another. Two concurrent `MERGE` statements can still end in a unique violation, so for a single row under concurrency use `ON CONFLICT`.

### 5.5 The section in one minute

Both patterns are race-free because the **unique index** arbitrates between concurrent inserts (Day 3) — unlike "SELECT to check, then INSERT", which two requests can pass at the same time. Upsert: `ON CONFLICT (key) DO UPDATE` with `EXCLUDED` for the new values. Idempotency: `ON CONFLICT DO NOTHING RETURNING`, with the marker and the work in one transaction. SQLAlchemy exposes them as `sqlalchemy.dialects.postgresql.insert(...).on_conflict_do_update(...)`.

Window functions, CTEs, top-N per group and the rest of the SQL you'll be asked to write live are tomorrow's session (`week1_databases/08_sql_you_write.md`). Job queues with `FOR UPDATE SKIP LOCKED` are in `week1_databases/01_acid_and_isolation.md` §5.

---

## 6. Self-check

1. Why is "NoSQL is schemaless" misleading?
2. State the modelling difference between relational and DynamoDB in one sentence.
3. GSI vs LSI — three differences.
4. What's a hot partition and how do you mitigate it?
5. `json` vs `jsonb` — which and why?
6. What's the N+1 problem, how do you detect it, and when do you use `joinedload` vs `selectinload`?
7. Why can't lazy loading work with an async ORM?
8. Give a concrete hybrid architecture and justify each store.
9. What do the Unit of Work and the Identity Map do inside an ORM session, and what does `expire_on_commit` change?
10. Why is `INSERT … ON CONFLICT DO NOTHING` safe under concurrency when "SELECT, then INSERT if missing" is not?
11. In Cassandra with replication factor 3, why do `QUORUM` writes and `QUORUM` reads see the newest confirmed value, while `ONE` and `ONE` may not?
12. A DynamoDB `Scan` with a filter returns one item. What did you pay for?
13. Two Django requests call `save()` on different fields of the same row and one change is lost. Why, and what are two fixes?
14. Pessimistic or optimistic locking: what SQL does each produce, and when do you choose which?
15. You write to PostgreSQL and then to OpenSearch. What can go wrong, and what is the standard fix?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** The schema still exists: every program that reads a field assumes its name and type. It is checked by the application on read instead of by the database on write. So a bad or old record is accepted silently and fails later, in another program. You manage it with validation at the edge, a version field and backfills.

**2.** In relational you model the data and derive queries from it; in DynamoDB you list the queries first and derive keys and item layout from them, so a new access pattern may need a new index or a backfill.

**3.** A GSI can have a different partition key; an LSI keeps the table's partition key and changes only the sort key. A GSI can be added at any time; an LSI only at table creation. A GSI is always eventually consistent; an LSI also allows strong reads. Further: a GSI has its own capacity, and an LSI limits each partition-key value to 10 GB.

**4.** One partition key value receives more traffic than one partition can serve (about 3,000 read or 1,000 write units per second), so requests are throttled while the rest of the table is idle. Choose a key with many evenly used values, add a calculated suffix and merge on read, or cache a hot item.

**5.** `jsonb`, nearly always. It is stored parsed, so it can be indexed with GIN and read without parsing. `json` keeps the exact text (whitespace, order, duplicate keys) and is parsed at each access. If you need the exact bytes, for example for a signature, store `text` or `bytea`.

**6.** One query loads N parents, and then lazy loading runs one more query per parent. Detect it with `echo=True`, a query-count assertion in tests with several parents, `raiseload`, and in production `pg_stat_statements` (a tiny query with a huge number of calls). `joinedload` for many-to-one, because the join adds no rows. `selectinload` for collections, because a join would repeat each parent once per child.

**7.** Lazy loading runs a query inside an attribute access. Async I/O needs an `await`, and an attribute access has no place for it. SQLAlchemy raises `MissingGreenlet`. Load eagerly, or use `await obj.awaitable_attrs.name`.

**8.** For example: PostgreSQL for payments and ledger (transactions, constraints); a time-series or wide-column store for terminal telemetry (append-only, high volume, read by terminal and time); OpenSearch for the search screen (relevance, derived from PostgreSQL); Redis for sessions and cache (sub-millisecond, can be lost). Derived stores are filled through an outbox, and can be rebuilt.

**9.** The Unit of Work collects new and changed objects and writes the differences at flush, in an order that respects foreign keys. The Identity Map guarantees one Python object per primary key within a session. With `expire_on_commit=True` (the default), objects forget their values at commit and reload on next access. That costs a query, and fails if the session is closed or async. With `False` they keep values that may be old.

**10.** Two requests can both run the `SELECT` before either inserts, and both continue. `ON CONFLICT` relies on the unique index: the check is part of the insert, and a second insert of the same key waits for the first transaction and then does nothing. Exactly one request gets a row back from `RETURNING`.

**11.** Quorum is 2 of 3. A write reached at least 2 replicas and a read asks 2, so at least one replica is in both groups (2 + 2 > 3), and its newer timestamp wins. With `ONE` and `ONE`, 1 + 1 is not greater than 3: the read may ask a replica that the write has not reached yet.

**12.** For every item in the table (or in the pages scanned). The filter is applied after the read, so it reduces the network traffic, not the cost.

**13.** `save()` writes all columns, including the old value of the field that the other request has changed. Fixes: `save(update_fields=["status"])`, or an atomic `QuerySet.update()` with `F()`. If the new value depends on the old one, lock with `select_for_update()` or check a version.

**14.** Pessimistic: `SELECT … FOR UPDATE`; others wait. Use it when conflicts are frequent and the transaction is short. Optimistic: `UPDATE … SET version = 4 WHERE id = … AND version = 3`; 0 rows changed means a conflict, and you retry or return 409. Use it when conflicts are rare or a human thinks between read and write.

**15.** A crash between the two writes leaves them different, because no transaction covers both. Write an event into an outbox table in the same PostgreSQL transaction, let a relay publish it with retries, and make the consumer idempotent.

</details>

**Tomorrow: the SQL you write live — then the Week 1 practice day and exam.**
