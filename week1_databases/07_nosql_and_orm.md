# Day 7 — NoSQL, ORMs, and Query Trade-offs

> Your interviewer noted *"their main experience is with NoSQL"* — as a limitation. Today flips that into an asset: NoSQL depth is only a weakness if you can't articulate **when relational is the right answer instead.** The candidate who can compare both wins over the one who only knows one.

---

## 1. The four NoSQL families

| Family | Model | Examples | Fits |
|---|---|---|---|
| **Key-value** | Opaque blob by key | Redis, DynamoDB, Riak | Sessions, caches, feature flags |
| **Document** | Nested JSON-like, queryable | MongoDB, Couchbase, DynamoDB | Varied schema, aggregate-oriented reads |
| **Wide-column** | Row key + dynamic columns, sorted | Cassandra, HBase, Bigtable | Massive write throughput, time-series |
| **Graph** | Nodes + edges as first-class | Neo4j, Neptune | Deep relationship traversal |

Plus adjacent stores worth naming: **search** (Elasticsearch, OpenSearch), **time-series** (TimescaleDB, InfluxDB), **columnar/OLAP** (ClickHouse, Redshift, BigQuery).

---

## 2. The real difference — it isn't "schema vs schemaless"

**"NoSQL is schemaless" is false, and correcting it is a strong move.** The schema always exists — it moved from the database into your application code. Instead of the database rejecting a bad write, your code hits `KeyError` in production six months later on rows written by an old deployment.

The honest distinctions:

| Dimension | Relational | NoSQL (typical) |
|---|---|---|
| **Schema enforcement** | On write, by the DB | On read, by your app (*schema-on-read*) |
| **Modelling driver** | Normalize by entity; joins at query time | **Model by access pattern**; denormalize |
| **Query flexibility** | Ad-hoc queries; the planner figures it out | Efficient only for anticipated patterns |
| **Transactions** | ACID, multi-row, mature | Often single-item; multi-item added later and constrained |
| **Scaling** | Vertical first; sharding is bolted on | Horizontal by design |
| **Joins** | Engine's job | Yours, in the application |

### The one sentence that captures it

> **"In relational you model the data and derive queries from it. In DynamoDB or Cassandra you model the queries and derive the data layout from them. That's why adding a new access pattern to a relational schema is usually a new index, and in DynamoDB it can be a new GSI, a table redesign, or a backfill."**

### DynamoDB specifics (you have AWS experience — use it)

- **Partition key** determines which physical partition; **sort key** orders items within it. Together they form the primary key.
- Query efficiently only by partition key (+ optional sort key range). Anything else is a **Scan**, which reads the whole table.
- **GSI** — different partition key, eventually consistent, own capacity. **LSI** — same partition key, different sort key, must be created at table creation.
- **Single-table design** — overloading one table with multiple entity types via composite keys (`PK=USER#123`, `SK=ORDER#456`). Powerful, and notoriously hard to evolve.
- **Hot partitions** — a partition key with skewed traffic throttles. Fix: add a random suffix (write sharding).
- Item size limit **400 KB**; transactions limited to **100 items**.

---

## 3. When to choose which — the decision framework

**Choose relational when:**

- Data is genuinely relational — many-to-many, entities referenced from several places
- You need multi-row ACID transactions (money, inventory, bookings)
- Query patterns will evolve and you can't enumerate them upfront
- Reporting and ad-hoc analytics matter
- Integrity must be enforced centrally, across multiple writers

**Choose NoSQL when:**

- Access patterns are few, known, and stable
- Scale genuinely exceeds one node's write capacity
- The data is naturally an aggregate — a document read and written as a unit
- Schema varies legitimately per record (heterogeneous event payloads)
- Single-digit-millisecond latency at scale is the requirement

> 🎯 **The answer that shows judgement:** "My default is Postgres, and I think that's the right default in 2026 — it does JSONB, full-text search, geospatial via PostGIS, time-series via Timescale, and it'll handle far more scale than people expect. I'd move to a specialised store when I have a *specific* reason: DynamoDB when I need guaranteed single-digit-ms at unpredictable scale with known access patterns, Cassandra for write-heavy time-series, Elasticsearch for real relevance-ranked search. What I try to avoid is picking a distributed database for a problem that fits on one machine, because you pay the complexity immediately and get the scale benefit hypothetically."

**And the hybrid, which is what real systems look like:**

> "In practice it's rarely either/or. At Bold, transactional payment state belongs in a relational store with real ACID guarantees, because a lost or duplicated state transition is money. But the event stream around it — webhook deliveries, audit trail, IoT telemetry from the terminals — is append-only, high-volume, and read by known patterns. That's a different storage decision, and using one engine for both would compromise one of them."

### Postgres as a NoSQL store

Worth knowing because it collapses a lot of "we need MongoDB" arguments:

```sql
CREATE TABLE docs (id bigserial PRIMARY KEY, data jsonb);
CREATE INDEX idx_data ON docs USING GIN (data jsonb_path_ops);

SELECT * FROM docs WHERE data @> '{"status": "active"}';        -- containment
SELECT data->>'name' FROM docs WHERE data->'meta'->>'tier' = 'gold';
SELECT * FROM docs WHERE data @? '$.items[*] ? (@.price > 100)'; -- JSONPath
```

**`jsonb` vs `json`:** `json` stores the raw text (preserves whitespace and key order, no indexing); `jsonb` stores a parsed binary form (indexable, deduplicates keys, slightly slower to write). **Use `jsonb` essentially always.**

---

## 4. ORMs — plain SQL vs generated queries

Listed explicitly on your interview record. You've used Tortoise ORM; SQLAlchemy is the one they'll most likely probe.

### What ORMs give you
Mapping between rows and objects · migrations · connection/session management · portability · injection safety by default · composable query building.

### What they cost you

**1. The N+1 query problem** — by far the most common ORM failure:

```python
from sqlalchemy import select
from sqlalchemy.orm import joinedload, selectinload

# 1 query for the orders, then N queries for the customers. 1001 round trips.
for order in session.scalars(select(Order)):
    print(order.customer.name)            # each attribute access lazily runs SELECT … FROM customers

# Fixed — 1 query (JOIN) or 2 (separate IN query)
session.scalars(select(Order).options(joinedload(Order.customer))).all()       # LEFT OUTER JOIN
session.scalars(select(Merchant).options(selectinload(Merchant.payments))).all()  # 2nd query: WHERE merchant_id IN (…)
```

(SQLAlchemy 2.0 style: `select()` + `session.scalars()`/`session.execute()`. The older `session.query()` still works but is legacy — use 2.0 style in new code and interviews.)

`joinedload` — one query with a JOIN. Best for many-to-one.
`selectinload` — a second query with `WHERE id IN (...)`. **Best for one-to-many**, because a JOIN would multiply the parent rows.

> **The detection method matters more than the fix.** "I turn on `echo=True` or use `sqlalchemy.log` in tests, and I assert on query counts in integration tests so an N+1 fails CI rather than being discovered in production."

**2. Leaky abstraction.** The ORM lets you write code that looks cheap and generates something expensive. You still have to read the SQL.

**3. Poor fit for complex analytics.** Window functions, recursive CTEs, `LATERAL` — the ORM's expression language becomes harder to read than the SQL it produces.

**4. Bulk operations.** Loading 100,000 objects to update a field is enormously slower than one `UPDATE`. Use `session.execute(update(Order).where(...).values(...))`.

**5. Lazy loading outside a session.** Detached instance errors — a classic bug in web frameworks and async code.

**6. The Session is not just a connection — know what it does for you.** Two patterns from *Patterns of Enterprise Application Architecture* are inside every SQLAlchemy `Session` (and Django's ORM, partly):

- **Unit of Work** — the session tracks every object you add or modify and writes all the changes in one go at **flush** (before a query that needs them, or at commit). You don't call `save()` per object; the session works out the INSERT/UPDATE order from the relationships.
- **Identity Map** — within one session, a given primary key maps to exactly one Python object. Load payment 42 twice and you get the *same* object, not two copies that could disagree.

Consequences people trip over: changes are invisible to *other* connections until commit; after `commit()` objects are **expired** by default (`expire_on_commit=True`), so the next attribute access reloads from the DB — or raises in async code; and a session that lives too long (a module-level global) accumulates stale objects. The idiom is one session per unit of work — per request or per job:

```python
with Session(engine) as session, session.begin():   # commits on success, rolls back on exception
    payment = session.get(Payment, payment_id)
    payment.capture(amount)                          # domain method changes state
# flush + COMMIT happen here
```

That is also the shape of the **Unit of Work port** in hexagonal architecture (Week 5): the use case opens it, the domain changes objects, the UoW commits them atomically.

### The position to take

> "I use an ORM for the 90% that's CRUD, because it gives me migrations, session handling, and parameterised queries for free — and hand-written SQL for the 10% that's genuinely complex. SQLAlchemy is good at this specifically because Core and ORM are separable, so I can drop to `text()` or the expression language without abandoning the tooling.
>
> The rule I enforce is: **you must be able to see the SQL your ORM generates.** If a developer can't answer 'what query does this line run,' that's the actual risk — not the ORM itself. So `echo` in dev, query-count assertions in tests, and `pg_stat_statements` in production to catch what slipped through."

### Async ORMs (relevant — your interviewer probed AsyncIO)

Tortoise is async-native. SQLAlchemy 2.0 has `AsyncSession` over asyncpg. **The critical gotcha:** lazy loading cannot work in async, because the implicit I/O would need to happen inside attribute access, which can't `await`. You must eager-load explicitly, or use `AsyncAttrs` with `await obj.awaitable_attrs.customer`. Expect this to come up if they connect the ORM and asyncio threads.

---

## 5. Two SQL patterns every ORM user needs

```sql
-- Upsert: insert or update in one atomic statement
INSERT INTO inventory (sku, qty) VALUES ('A1', 5)
ON CONFLICT (sku) DO UPDATE SET qty = inventory.qty + EXCLUDED.qty;

-- Idempotency: insert-if-absent, no error (the Headcount365 pattern)
INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id;
-- a row back → first time, do the work; no row → duplicate, skip
```

Both are race-free because the **unique index** arbitrates between concurrent inserts (Day 3) — unlike "SELECT to check, then INSERT", which two requests can pass at the same time. SQLAlchemy exposes them as `sqlalchemy.dialects.postgresql.insert(...).on_conflict_do_update(...)`.

Window functions, CTEs, top-N per group and the rest of the SQL you'll be asked to write live are tomorrow's session (`08_sql_you_write.md`). Job queues with `FOR UPDATE SKIP LOCKED` are in Day 1, §5.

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

**Tomorrow: the SQL you write live — then the Week 1 practice day and exam.**
