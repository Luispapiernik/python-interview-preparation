# Day 3 — Indexes

> Indexes were listed as covered in your interview. Today's goal is to move from "I know what an index is" to "I can tell you which index type, on which columns, in which order, and what it will cost me." Tomorrow's `EXPLAIN ANALYZE` work depends on this.

---

## 1. The mental model

An index is a **separate data structure** that maps column values to row locations, maintained by the database on every write, in exchange for making certain reads dramatically faster.

Every index is a bet: **you pay on every INSERT/UPDATE/DELETE to save on some SELECTs.** If the SELECTs don't come, you've bought a pure liability. This framing — index as trade, not as free speed — is what interviewers want to hear.

Costs of an index, in order of how often they're forgotten:

1. **Write amplification.** Every write to the table updates every index on it.
2. **Storage.** Often 10–30% of table size each; a heavily-indexed table can have more index than data.
3. **Planner confusion.** More options means more chances the planner picks wrong.
4. **Vacuum/maintenance load** in Postgres, since dead index entries accumulate too.

---

## 2. Index types in PostgreSQL

### B-tree (the default; ~95% of what you'll use)

Balanced tree, sorted, O(log n) lookup. Supports `=`, `<`, `>`, `BETWEEN`, `IN`, `IS NULL`, and — critically — `ORDER BY` and range scans, because the data is stored in order.

**Why it's so cheap:** the tree is made of 8 KB pages. An inner page holds a few hundred keys, so the tree is *wide and shallow*: about 3 levels cover millions of rows and 4 levels cover billions. A lookup reads one page per level — 3–4 page reads, most of them already cached — and then follows the entry's pointer (the row's `ctid`) to the table ("the heap") to fetch the row. Leaf pages are linked to their neighbours, so a range scan finds the first key and then walks sideways in order.

```sql
CREATE INDEX idx_orders_created ON orders (created_at);
```

`LIKE 'prefix%'` can use a B-tree (it's a range scan). `LIKE '%suffix'` cannot — there's no way to seek to an unknown prefix.

### Hash

O(1) equality lookup, `=` only. No ranges, no sorting. Since Postgres 10 it's WAL-logged and crash-safe. **Rarely worth it** — B-tree handles equality nearly as well and does much more. Mention you know it exists and that you'd default to B-tree.

### GIN — Generalized Inverted Index

For values containing multiple searchable components: arrays, `jsonb`, full-text `tsvector`.

```sql
CREATE INDEX idx_doc_tags ON documents USING GIN (tags);          -- array containment
CREATE INDEX idx_doc_data ON documents USING GIN (data jsonb_path_ops);  -- jsonb @>
CREATE INDEX idx_fts ON articles USING GIN (to_tsvector('english', body));
```

Fast reads, **slow writes and large size**. `jsonb_path_ops` is smaller and faster than the default operator class but only supports the `@>` containment operator.

### GiST — Generalized Search Tree

Framework for geometric, range, and nearest-neighbour queries. PostGIS is built on it. Also powers **exclusion constraints**, which are genuinely useful and rarely known:

```sql
-- Prevent overlapping bookings for the same room — enforced by the database
ALTER TABLE bookings ADD CONSTRAINT no_overlap
  EXCLUDE USING GIST (room_id WITH =, during WITH &&);
```

That's a nice thing to drop into a conversation — it's a database-level invariant that most people implement (badly) in application code.

### BRIN — Block Range Index

Stores min/max per block range. **Tiny** (kilobytes for a table where a B-tree would be gigabytes) but only works when physical row order correlates with the column value — classic case: an append-only time-series table indexed on `created_at`.

```sql
CREATE INDEX idx_events_time ON events USING BRIN (created_at);
```

Huge win on large append-only tables. Useless if rows are inserted out of order.

---

## 3. Composite indexes and the left-prefix rule

This is the most commonly-asked index question after "what is an index."

```sql
CREATE INDEX idx_abc ON t (a, b, c);
```

This index can serve:

| Query predicate | Usable? |
|---|---|
| `WHERE a = 1` | ✅ |
| `WHERE a = 1 AND b = 2` | ✅ |
| `WHERE a = 1 AND b = 2 AND c = 3` | ✅ |
| `WHERE b = 2` | ❌ — no leading column (Postgres 18's **skip scan** can still use the index when `a` has only a few distinct values — it probes once per value of `a`; don't count on it for a high-cardinality leading column) |
| `WHERE b = 2 AND c = 3` | ❌ |
| `WHERE a = 1 AND c = 3` | ⚠️ Partially — seeks on `a`, then checks `c` on each index entry under `a = 1` |
| `WHERE a > 1 AND b = 2` | ⚠️ Partially — seeks to the start of the `a` range and walks it; `b` is checked on every entry but can't narrow the walk |

**Think of it as a phone book sorted by (last name, first name).** You can find everyone named "Papiernik," and "Papiernik, Luis." You cannot efficiently find everyone named "Luis."

### Column ordering rule

Put **equality predicates first, range predicates last.** Once you hit a range condition, subsequent columns can no longer be used for seeking — only for filtering.

```sql
-- Query: WHERE tenant_id = ? AND status = ? AND created_at > ?
CREATE INDEX ok  ON orders (tenant_id, status, created_at);  -- ✅ two equalities, then range
CREATE INDEX bad ON orders (created_at, tenant_id, status);  -- ❌ range first kills the rest
```

### An index can also do the sorting

```sql
-- "last 20 payments of a merchant" — the most common dashboard query in any payments product
SELECT id, amount, status FROM payments
WHERE merchant_id = 42 ORDER BY created_at DESC LIMIT 20;

CREATE INDEX ON payments (merchant_id, created_at);
```

With `(merchant_id, created_at)`, all entries for merchant 42 sit next to each other **already sorted by time**. Postgres seeks to the end of that block, reads 20 entries backwards (B-trees scan in both directions, so `DESC` is free) and stops — no sort step, no matter whether the merchant has 50 payments or 5 million. With only `(merchant_id)` it must fetch *all* of the merchant's rows and sort them; with `(created_at, merchant_id)` it walks the whole time range looking for merchant 42. Same columns, very different plans.

### Unique indexes are constraints

`CREATE UNIQUE INDEX … ON idempotency_keys (merchant_id, key)` (or a `UNIQUE` constraint, which creates one) is how the database — not your code — guarantees one row per key. Concurrent inserts of the same key: the second one *waits* for the first transaction, then fails with `23505 unique_violation` if the first committed. That's the foundation of idempotency keys.

---

## 4. Specialised techniques worth knowing

### Partial index — index only the rows you query

```sql
-- 99% of rows are 'completed'; you only ever query the pending ones
CREATE INDEX idx_pending ON orders (created_at) WHERE status = 'pending';
```

Dramatically smaller and cheaper to maintain. Excellent for soft-delete (`WHERE deleted_at IS NULL`) and job-queue tables.

### Covering index — answer entirely from the index

```sql
CREATE INDEX idx_cover ON orders (customer_id) INCLUDE (total, status);
```

If the query only needs `customer_id`, `total`, `status`, Postgres can serve it from the index alone — an **Index Only Scan**, no heap access.

> **Postgres caveat that impresses:** an Index Only Scan still has to check the **visibility map** to confirm rows are visible to your snapshot (MVCC means the index doesn't know about transaction visibility). If the table hasn't been vacuumed recently, the visibility map is stale and you get heap fetches anyway. So "Index Only Scan with high `Heap Fetches`" in a plan means *run `VACUUM`*.

### Expression index

```sql
CREATE INDEX idx_lower_email ON users (lower(email));
-- Only used if the query matches the expression exactly:
SELECT * FROM users WHERE lower(email) = 'a@b.com';   -- ✅
SELECT * FROM users WHERE email = 'a@b.com';          -- ❌ different expression
```

### `CREATE INDEX CONCURRENTLY`

A plain `CREATE INDEX` takes a `SHARE` lock on the table: reads continue, but **every INSERT, UPDATE and DELETE waits for the whole build**. On a large production table that's minutes of blocked writes — an outage.

```sql
CREATE INDEX CONCURRENTLY idx_name ON t (col);
```

Doesn't block writes; takes roughly twice as long; **can fail and leave an `INVALID` index behind**, which you must drop and retry. Knowing this is a strong production-experience signal — it's the kind of thing you only learn by having caused an incident.

```sql
-- Find invalid indexes left by failed concurrent builds
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
```

### What an UPDATE costs the indexes — HOT updates and fillfactor

Because an UPDATE writes a new row version (Day 1, §5), every index normally gets a new entry pointing at it — an update to one column can write to five indexes. Postgres avoids this with **HOT (heap-only tuple) updates**: if **no indexed column changed** and there's **free space on the same page**, the new version goes on that page and the indexes aren't touched. Two practical consequences:

- Indexing a column that changes constantly (`updated_at`, `status` on a hot table) disables HOT for those updates and multiplies write cost.
- On update-heavy tables, `ALTER TABLE … SET (fillfactor = 90)` leaves 10 % of each page free so HOT updates have room. Check the effect in `pg_stat_user_tables.n_tup_hot_upd` vs `n_tup_upd`.

### Foreign keys are not indexed for you

Postgres indexes the referenced side (it's a primary key) but **not the referencing column**. `DELETE FROM merchants WHERE id = 42` must check `payments.merchant_id` for children — without an index on it, that's a sequential scan of `payments` per deleted merchant, under lock. Index your foreign-key columns unless you've decided not to.

### Index the endpoint, not the model

"Every foreign key and every filter field gets an index" is a guess. Start from the queries your endpoints really run:

- Which columns do they filter on, and in which combinations?
- Which column do they sort by, and with what `LIMIT`?
- What fraction of the table comes back? (If it's a large part of it, the index won't help.)
- Is the table read-heavy or write-heavy? Every index is paid for on every write.

`GET /customers/{id}/orders?status=open&sort=-created_at` asks for one index: `(customer_id, status, created_at DESC)`. Three single-column indexes on the same fields would cost more on every write and answer it worse. Later, check `pg_stat_user_indexes` for indexes with `idx_scan = 0` and drop the ones that aren't there to enforce a constraint.

---

## 5. Why an index isn't used (the diagnostic list)

Have this ready — it's a common "debug this with me" question.

1. **Low selectivity.** If the predicate matches >5–10% of the table, a sequential scan is genuinely faster. Random I/O per row costs more than streaming. **The planner is usually right; check before you argue with it.**
2. **Type mismatch.** `WHERE varchar_col = 123` may force a cast that defeats the index.
3. **Function on the indexed column.** `WHERE date(created_at) = '2026-01-01'` cannot use an index on `created_at`. Rewrite as a range: `created_at >= '2026-01-01' AND created_at < '2026-01-02'`.
4. **Leading wildcard.** `LIKE '%foo'` — needs a trigram index (`pg_trgm`) instead.
5. **Stale statistics.** The planner is estimating from `pg_statistic`; if it's out of date it estimates wrong. `ANALYZE tablename;`
6. **Small table.** Under a few hundred rows, a seq scan wins and the planner knows it.
7. **`OR` across columns.** Sometimes better rewritten as `UNION` of two indexed queries.
8. **Not the left prefix** of a composite index.

---

## 6. Lab

```sql
CREATE TABLE orders (
  id bigserial PRIMARY KEY,
  tenant_id int,
  customer_id int,
  status text,
  total numeric,
  created_at timestamptz
);

INSERT INTO orders (tenant_id, customer_id, status, total, created_at)
SELECT (random()*50)::int,
       (random()*100000)::int,
       (ARRAY['pending','paid','shipped','cancelled'])[1 + (random()*3)::int],
       (random()*1000)::numeric(10,2),
       now() - (random()*365 || ' days')::interval
FROM generate_series(1, 2000000);

ANALYZE orders;
```

Now measure. Run each with `EXPLAIN (ANALYZE, BUFFERS)` and record the timing:

```sql
-- 1. No index: expect Seq Scan
SELECT * FROM orders WHERE tenant_id = 7 AND status = 'pending';

-- 2. Add the right index, re-run
CREATE INDEX idx_t_s ON orders (tenant_id, status);

-- 3. Prove the left-prefix rule — this should NOT use idx_t_s
SELECT * FROM orders WHERE status = 'pending';

-- 4. Partial index: compare size against the full index
CREATE INDEX idx_partial ON orders (created_at) WHERE status = 'pending';
SELECT pg_size_pretty(pg_relation_size('idx_t_s')),
       pg_size_pretty(pg_relation_size('idx_partial'));

-- 5. Covering index → Index Only Scan
CREATE INDEX idx_cov ON orders (tenant_id) INCLUDE (total);
SELECT tenant_id, total FROM orders WHERE tenant_id = 7;

-- 6. Kill an index with a function, then fix it
SELECT * FROM orders WHERE date(created_at) = '2026-01-15';           -- seq scan
SELECT * FROM orders WHERE created_at >= '2026-01-15'
                       AND created_at <  '2026-01-16';                 -- index scan
```

**Useful housekeeping queries — worth memorising one of these:**

```sql
-- Unused indexes: pure write cost, zero read benefit. Drop candidates.
SELECT schemaname, relname, indexrelname, idx_scan,
       pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes
WHERE idx_scan = 0 AND indexrelname NOT LIKE '%_pkey'
ORDER BY pg_relation_size(indexrelid) DESC;

-- Table vs index size
SELECT relname,
       pg_size_pretty(pg_table_size(oid)) AS table_size,
       pg_size_pretty(pg_indexes_size(oid)) AS index_size
FROM pg_class WHERE relkind = 'r' ORDER BY pg_total_relation_size(oid) DESC LIMIT 10;
```

---

## 7. 🎯 Interview answers

**Q: "How do you decide what to index?"**

> "I start from the queries, not the schema. I pull the slowest and most frequent statements from `pg_stat_statements`, then run `EXPLAIN ANALYZE` on them to see where the time actually goes — often it isn't where you'd guess.
>
> For a candidate index, the rules I apply are: equality columns before range columns, because once you hit a range the following columns can't be used for seeking. Consider a partial index if the query always carries a filter that excludes most rows — a soft-delete or a job-queue status is the classic case, and the size difference can be an order of magnitude. Consider `INCLUDE` columns if I can turn it into an index-only scan.
>
> Then I check what it costs: every index is paid for on every write, so I audit `pg_stat_user_indexes` for `idx_scan = 0` and drop indexes nobody uses. And on a production table I always build with `CREATE INDEX CONCURRENTLY`, because a plain `CREATE INDEX` blocks writes for the whole build."

**Q: "You have an index on (a, b, c). Which queries use it?"** → Left-prefix rule, §3. Draw the phone book analogy.

**Q: "A query is slow and the index isn't being used. Walk me through it."** → §5, in order. Start by checking selectivity and statistics before assuming the planner is wrong.

---

## 8. Self-check

1. What does an index cost you, in four distinct ways?
2. Index on `(a, b, c)` — will `WHERE b = 1 AND c = 2` use it? Why not?
3. Why do equality columns go before range columns?
4. When is BRIN better than B-tree, and when is it useless?
5. What is an Index Only Scan, and why might it still touch the heap?
6. Why does `WHERE date(created_at) = X` defeat an index on `created_at`? Rewrite it.
7. What's the risk of a plain `CREATE INDEX` on a busy production table?
8. Name three reasons the planner correctly ignores an index.
9. Why does `(merchant_id, created_at)` make `… WHERE merchant_id = ? ORDER BY created_at DESC LIMIT 20` fast regardless of how many payments the merchant has?
10. What is a HOT update, and how can adding an index make updates slower?
11. What happens when two transactions insert the same key into a unique index at the same time?

**Tomorrow: `EXPLAIN ANALYZE` — the interviewer named this one by name.**
