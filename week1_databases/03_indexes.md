# Day 3 — Indexes

> Indexes were listed as covered in your interview. Today's goal is to move from "I know what an index is" to "I can tell you which index type, on which columns, in which order, and what it will cost me." Tomorrow's `EXPLAIN ANALYZE` work depends on this.

**What you need before you start.** From `foundations/04_database_internals.md` §2 and §3: a table is stored as 8 KB *pages*, pages are cached in memory (*shared buffers*), and a B-tree finds a key by reading one page per level. From `week1_databases/01_acid_and_isolation.md` §5: an `UPDATE` writes a new version of the row instead of changing it in place. This chapter repeats the two or three sentences you need each time.

**Which PostgreSQL version.** The text is written for PostgreSQL 18 and 19 (19 was released on 19 November 2026) and says when an older version behaves differently. The lab in §6 uses the `postgres:18` Docker image. Plans, sizes and times in this chapter are illustrative (§6 says how they were calculated).

---

## 1. The mental model

### 1.1 The problem

A payments API has a `payments` table with 2 million rows. A merchant opens the dashboard and the backend runs:

```sql
SELECT id, amount, status FROM payments WHERE merchant_id = 42;
```

Merchant 42 has 1,400 payments. PostgreSQL stores the rows of a table in the **heap**: a file of 8 KB pages where rows sit in no useful order, roughly wherever there was free space when they were inserted. Nothing in the heap says where merchant 42's rows are. So the database reads every page and checks every row: about 17,000 pages to return 1,400 rows. That is a **sequential scan**. It works, but its cost grows with the size of the table, not with the size of the answer.

### 1.2 What an index is

An index is a **separate data structure** that maps column values to row locations, maintained by the database on every write, in exchange for making certain reads dramatically faster.

Three parts of that sentence matter:

- **Separate.** The index is its own file with its own pages. The table does not change when you add one. Dropping an index loses no data.
- **Maps values to locations.** Each index entry holds the indexed value and a **`ctid`**: the physical address of a row version, written as `(page, slot)`. For example `(1042,17)` means page 1042, slot 17 of that page. You can see it with `SELECT ctid, * FROM payments LIMIT 3;`.
- **Maintained on every write.** An index that is out of date would give wrong answers, so every `INSERT` updates the indexes before the statement finishes.

```text
index on payments (merchant_id)            heap (the table itself)
sorted by value                            no useful order

  41 → (0007,12)                           page 0007: … row, row, row …
  42 → (0003,05)  ───────────────────────► page 0003: … slot 5 = merchant 42 …
  42 → (1042,17)  ───────────────────────► page 1042: … slot 17 = merchant 42 …
  42 → (9811,02)  ───────────────────────► page 9811: … slot 2 = merchant 42 …
  43 → (0003,06)
```

Reading through an index therefore has two costs: finding the entries in the index, which is cheap because they are sorted and next to each other, and visiting the heap pages they point to, which can be expensive because the rows are scattered. Most of this chapter is about that second cost.

### 1.3 Every index is a bet

**You pay on every INSERT/UPDATE/DELETE to save on some SELECTs.** If the SELECTs don't come, you've bought a pure liability. This framing, index as trade and not as free speed, is what interviewers want to hear.

Costs of an index, in order of how often they're forgotten:

1. **Write amplification.** This means that one logical write causes several physical writes. Inserting one row into a table with five indexes modifies one heap page and at least five index pages. Each change is also recorded in the WAL (write-ahead log, the file that makes commits durable), so replicas receive and replay all of it too. An `UPDATE` can avoid part of this cost; §4.8 explains when.
2. **Storage.** Often 10–30% of table size each, and more when the table's rows are narrow. In the lab table of §6 the heap is 131 MB and one index on a single `bigint` column is 43 MB, a third of it. A heavily indexed table can have more index than data. Those pages also compete with table pages for space in memory.
3. **Planner confusion.** The **planner** is the component that picks how to run a query by estimating the cost of each option. More indexes mean more options to compare, so planning takes a little longer, and there are more chances to pick a wrong one from a bad estimate.
4. **Vacuum/maintenance load** in Postgres. Deleted and updated rows leave dead entries in every index, and `VACUUM`, the background cleanup, has to visit every index of the table to remove them.

### 1.4 How do I know what my indexes cost?

Compare sizes first. This query lists your ten largest tables with the size of their indexes:

```sql
SELECT c.oid::regclass                         AS table_name,
       pg_size_pretty(pg_table_size(c.oid))    AS table_size,
       pg_size_pretty(pg_indexes_size(c.oid))  AS index_size
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE c.relkind = 'r'                                   -- ordinary tables only
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY pg_total_relation_size(c.oid) DESC
LIMIT 10;
```

`pg_class` is the system catalog with one row per table or index, `oid` is its internal identifier, and `::regclass` prints that identifier as a name. If `index_size` is larger than `table_size`, some of those indexes probably don't earn their place. §4.11 has the queries that find which ones.

### 1.5 The section in one minute

An index is a separate, sorted structure that maps values to row addresses. Without it, the database reads the whole table; with it, the database reads a few index pages and then the heap pages they point to. Every index is a bet: you pay on each write (extra page changes, extra WAL), in storage and memory, in planning choices and in vacuum work, and you win only if queries use it.

---

## 2. Index types in PostgreSQL

An index type is a data structure, and each structure can answer only some questions. Start from the operator in your `WHERE` clause, not from the column's type.

| The question your query asks | Example | Index type |
|---|---|---|
| Equal, less than, between, sorted by | `created_at >= '2026-01-01'` | **B-tree** (default) |
| Equal only, on very long values | `url = 'https://…'` | **Hash** |
| Does this container hold this element? | `tags @> ARRAY['urgent']` | **GIN** |
| Does this overlap? What is nearest? | `during && '[10:00,11:00)'` | **GiST** |
| Which partition of the space is this in? | `address << '10.0.0.0/8'` | **SP-GiST** |
| Range over a huge table stored in that order | `created_at` on an append-only log | **BRIN** |

You choose the type with `USING`. Without it you get a B-tree.

### 2.1 B-tree (the default; ~95% of what you'll use)

**What it stores.** A balanced tree with the indexed values in sorted order, each with the `ctid` of its row. Supports `=`, `<`, `>`, `BETWEEN`, `IN`, `IS NULL`, and, critically, `ORDER BY` and range scans, because the data is stored in order.

```sql
CREATE INDEX idx_orders_created ON orders (created_at);

-- served: find the first entry of 1 March, then walk forward to the end of the day
SELECT * FROM orders
WHERE created_at >= '2026-03-01' AND created_at < '2026-03-02';
```

**Why it's so cheap:** the tree is made of 8 KB pages. An inner page holds a few hundred keys, so the tree is *wide and shallow*. The arithmetic for an 8-byte key: one entry takes about 20 bytes, so a leaf page (the bottom level) holds about 366 entries, and an inner page about 285.

```text
levels   entries reachable
  1                    366
  2      366 × 285 =   104,310
  3          × 285 =   29,728,350
  4          × 285 =   8,472,579,750
```

So about 3 levels cover millions of rows and 4 levels cover billions. A lookup reads one page per level (3–4 page reads, most of them already cached) and then follows the entry's pointer (the row's `ctid`) to the heap to fetch the row. Leaf pages are linked to their neighbours, so a range scan finds the first key and then walks sideways in order.

**Text and `LIKE`.** `LIKE 'prefix%'` can use a B-tree, because all strings that start with `prefix` are next to each other: it is a range scan. `LIKE '%suffix'` cannot, because the first letters are unknown and there is no place in the sorted order to start. ⚠️ There is a condition that surprises people: a normal index on a text column supports `LIKE 'prefix%'` only when the column sorts by plain byte order (the `C` collation). A **collation** is the set of language rules for ordering text, and rules such as "ignore accents at first" break the simple prefix range. Databases are usually created with a language collation such as `en_US.UTF-8`, and then you need the `text_pattern_ops` operator class from §4.6.

**When it is useless.** Containment questions (is `urgent` in this array?), overlap questions, and text search in the middle of a string. It also rejects very long values: an entry larger than about a third of a page (2,704 bytes) makes the `INSERT` fail with `index row size … exceeds btree version 4 maximum 2704`.

💡 **Repeated values are cheap.** Since PostgreSQL 13 a B-tree stores a repeated value once with a list of row addresses (*deduplication*). In the lab, an index on a column with 2 million different values takes 43 MB; one with few different values takes about 13 MB.

### 2.2 Hash

**What it stores.** A 4-byte hash code of each value, in buckets. A **hash function** turns any value into a fixed-size number; equal values always give the same number. The lookup computes the hash, goes to that bucket and checks the rows it finds.

```sql
CREATE INDEX idx_documents_url ON documents USING HASH (source_url);

SELECT * FROM documents WHERE source_url = 'https://example.com/a/very/long/path';
```

O(1) equality lookup (the cost does not grow with the table), `=` only. No ranges and no sorting, because hashing destroys order. It also can't be unique, can't have several columns and can't answer a query without visiting the table. Since Postgres 10 it's WAL-logged and crash-safe; before that, a crash could leave it corrupted, and that is why old advice says never to use it.

**When it earns its place:** long values with equality lookups only, such as URLs. The hash index stores 4 bytes per value where a B-tree would store the whole URL, and it has no length limit.

**Rarely worth it** otherwise: B-tree handles equality nearly as well and does much more. In an interview, mention you know it exists and that you'd default to B-tree.

### 2.3 GIN — Generalized Inverted Index

**The problem.** A support ticket has `tags = {urgent, refund, vip}`. A B-tree would index the whole array as one value, so it can find tickets whose tags are *exactly* that list, but not tickets that *contain* `refund`.

**What it stores.** The inverse mapping, like the index at the back of a book: for each element, the list of rows that contain it.

```text
rows                                   GIN index on tags
ticket 1  {urgent, refund}             refund → ticket 1, ticket 3
ticket 2  {urgent}                     urgent → ticket 1, ticket 2
ticket 3  {refund, vip}                vip    → ticket 3
```

To find tickets with both `refund` and `vip`, PostgreSQL reads two lists and keeps the rows that are in both. It serves values containing multiple searchable components: arrays, `jsonb`, and full-text `tsvector`.

```sql
CREATE INDEX idx_doc_tags ON documents USING GIN (tags);                 -- arrays
CREATE INDEX idx_doc_data ON documents USING GIN (data jsonb_path_ops);  -- jsonb
CREATE INDEX idx_fts ON articles USING GIN (to_tsvector('english', body)); -- full text
```

**The query for each one.** The index is used only with the operators it knows:

```sql
-- arrays: @> means "contains", && means "has at least one element in common"
SELECT * FROM documents WHERE tags @> ARRAY['refund', 'vip'];
SELECT * FROM documents WHERE tags && ARRAY['refund', 'vip'];

-- jsonb: the document contains this key with this value
SELECT * FROM documents WHERE data @> '{"country": "CH"}';

-- full text: a tsvector is a list of normalised words, @@ means "matches"
SELECT * FROM articles
WHERE to_tsvector('english', body) @@ to_tsquery('english', 'refund & delay');
```

In the last query `to_tsvector('english', 'Refunds were delayed')` produces the word stems `refund` and `delay`, so a search for "refund" also finds "refunds". The query must repeat the same expression as the index, including the `'english'` argument.

⚠️ **Two queries that look right and don't use the index:**

- `WHERE 'refund' = ANY(tags)`. It gives the same result as `tags @> ARRAY['refund']`, but `= ANY` on the column is not a GIN operator. Rewrite it with `@>`.
- `WHERE data->>'country' = 'CH'`. The operator `->>` extracts the value as text, and then you compare text. Either write `data @> '{"country": "CH"}'` or build a B-tree on the expression: `CREATE INDEX ON documents ((data->>'country'));`.

**`jsonb_path_ops`** is an *operator class*: a named variant of the index that changes what is stored (§4.6). The default class for `jsonb` stores every key and every value separately and also supports `?` ("does this key exist?"). `jsonb_path_ops` stores one hash per path and value, for example one hash for "country = CH". It is smaller and faster, and it supports the containment operator `@>` and the JSON-path operators `@?` and `@@`, but not the key-exists operators.

**The cost.** Fast reads, **slow writes and large size**: one new row with 30 words means up to 30 index entries. To soften that, new entries go first to an unsorted *pending list* that is merged into the index later, by vacuum or when the list reaches 4 MB (`gin_pending_list_limit`). Until then each search must also read the pending list, so an occasional slow insert or slow search on a GIN-indexed table often has this cause.

**When it is useless.** Sorting (`ORDER BY`), ranges, and equality on ordinary single-value columns.

### 2.4 GIN with trigrams — searching the middle of a string

`WHERE name ILIKE '%papier%'` starts with a wildcard, so a B-tree can't help. The extension `pg_trgm` splits text into **trigrams**, groups of three characters: `papier` gives `pap`, `api`, `pie`, `ier` (plus some with leading and trailing spaces). A GIN index over the trigrams finds the rows that contain all of them, and PostgreSQL then checks the real string on those few rows.

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_customers_name_trgm ON customers USING GIN (name gin_trgm_ops);

SELECT * FROM customers WHERE name ILIKE '%papier%';
```

An **extension** is an add-on installed per database; `pg_trgm` ships with PostgreSQL. `gin_trgm_ops` is the operator class that tells GIN to split the text into trigrams. It is useless for search terms shorter than three characters, because `'%ab%'` contains no complete trigram.

### 2.5 GiST — Generalized Search Tree

**What it stores.** A balanced tree like a B-tree, but an inner entry holds a *summary* that covers everything below it, for example "all time ranges below here lie between 08:00 and 12:00" or "all points below here lie in this rectangle". The search goes down only into branches whose summary could contain a match. Summaries may overlap, so it sometimes follows several branches.

It is the framework for geometric, range, and nearest-neighbour queries. PostGIS, the extension for geographic data, is built on it.

```sql
-- Which bookings overlap 10:00–11:00?   && means "overlaps"
CREATE INDEX idx_bookings_during ON bookings USING GIST (during);
SELECT * FROM bookings
WHERE during && tstzrange('2026-03-01 10:00+01', '2026-03-01 11:00+01');

-- The 5 depots nearest to a point.      <-> means "distance to"
CREATE INDEX idx_depots_location ON depots USING GIST (location);
SELECT id, name FROM depots ORDER BY location <-> point(7.44, 46.95) LIMIT 5;   -- flat distance; use PostGIS for metres
```

`tstzrange(a, b)` builds a range of timestamps that includes the start and excludes the end, so a booking that ends at 11:00 does not overlap one that starts at 11:00. The second query reads the index in order of distance and stops after five rows. A B-tree can't do that, because distance depends on the point you ask about.

It also powers **exclusion constraints**, which are genuinely useful and rarely known. A unique constraint says "no two rows with an *equal* value". An exclusion constraint generalises it: no two rows for which *all* these operators are true.

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;   -- lets GiST handle "=" on ordinary types

CREATE TABLE bookings (
    id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id  int NOT NULL,
    during   tstzrange NOT NULL
);

-- Prevent overlapping bookings for the same room — enforced by the database
ALTER TABLE bookings ADD CONSTRAINT no_overlap
  EXCLUDE USING GIST (room_id WITH =, during WITH &&);
```

Read it as: reject a row if another row has the same `room_id` **and** an overlapping `during`.

```sql
INSERT INTO bookings (room_id, during) VALUES (1, '[2026-03-01 10:00+01, 2026-03-01 11:00+01)');
INSERT INTO bookings (room_id, during) VALUES (1, '[2026-03-01 10:30+01, 2026-03-01 11:30+01)');
-- ERROR:  conflicting key value violates exclusion constraint "no_overlap"   (SQLSTATE 23P01)
```

⚠️ Without the `btree_gist` extension, the `ALTER TABLE` fails with `data type integer has no default operator class for access method "gist"`: GiST by itself doesn't know how to compare plain integers.

That's a nice thing to drop into a conversation: it's a database-level invariant that most people implement (badly) in application code. The application version is "`SELECT` to check for an overlap, then `INSERT`". Two concurrent requests can both see a free room and both insert. PostgreSQL 18 added a shorter form for the same idea: `PRIMARY KEY (room_id, during WITHOUT OVERLAPS)`, which also builds a GiST index and also needs `btree_gist`.

**When it is useless.** Plain equality and sorting on ordinary columns: a B-tree is smaller and faster there.

### 2.6 SP-GiST — space-partitioned trees

**What it stores.** An unbalanced tree that splits the space into partitions that never overlap, for example a map divided into four quadrants, each divided into four again. It suits data that falls into natural nested groups: points, network addresses, text prefixes.

```sql
CREATE INDEX idx_logins_ip ON logins USING SPGIST (ip_address);   -- column of type inet
SELECT * FROM logins WHERE ip_address << '10.0.0.0/8';             -- "is inside this network"
```

You will rarely choose it. One sentence is enough in an interview: "SP-GiST is the variant for data that partitions without overlap, like points or IP ranges."

### 2.7 BRIN — Block Range Index

**The problem.** An `events` table receives half a million rows a day, always at the end. After a year a B-tree on `created_at` is about 4 GB, and every insert pays for it.

**What it stores.** For each group of 128 consecutive heap pages (1 MB), only the minimum and maximum value found there.

```text
pages     0–127   created_at from 2026-01-01 00:00 to 2026-01-01 00:41
pages   128–255   created_at from 2026-01-01 00:41 to 2026-01-01 01:22
pages   256–383   created_at from 2026-01-01 01:22 to 2026-01-01 02:03
```

For `created_at >= '2026-01-01 01:00' AND created_at < '2026-01-01 01:15'` PostgreSQL reads this small list, sees that only pages 128–255 can contain matches, reads those 128 pages and checks every row in them. It skips the rest of the table.

```sql
CREATE INDEX idx_events_time ON events USING BRIN (created_at);

-- smaller groups: a larger index that skips more precisely
CREATE INDEX idx_events_time_32 ON events USING BRIN (created_at) WITH (pages_per_range = 32);
```

**Tiny** (kilobytes for a table where a B-tree would be hundreds of megabytes) but it only works when physical row order correlates with the column value. The classic case is an append-only time-series table indexed on `created_at`. Huge win on large append-only tables. Useless if rows are inserted out of order: every group then has a minimum near the start of the year and a maximum near the end, so no group can be skipped and you read the whole table anyway.

**How do I know if the order is good enough?** `ANALYZE` measures it:

```sql
SELECT attname, correlation FROM pg_stats
WHERE tablename = 'events' AND attname = 'created_at';
```

`correlation` runs from −1 to 1. Close to 1 or −1 means the rows are stored in that order, and BRIN will work. Close to 0 means random order.

**Two operational details.** BRIN is no use for finding one row by id: it always reads at least a whole group. And new groups at the end of the table are summarised by vacuum; until then every query must read them. `WITH (autosummarize = on)` asks for that work as soon as a group fills up.

### 2.8 The section in one minute

| Type | Stores | Serves | Useless when |
|---|---|---|---|
| **B-tree** | Values in sorted order | `=`, ranges, `IN`, `ORDER BY`, `LIKE 'x%'` | Containment, overlap, `LIKE '%x'` |
| **Hash** | 4-byte hash per value | `=` on long values | Anything except `=` |
| **GIN** | For each element, the rows that contain it | Arrays, `jsonb`, full text, trigrams | Sorting, ranges, write-heavy columns |
| **GiST** | Tree of covering summaries | Overlap, nearest, exclusion constraints | Plain equality and sorting |
| **SP-GiST** | Non-overlapping partitions of a space | Points, networks, prefixes | Ordinary columns |
| **BRIN** | Minimum and maximum per 1 MB of table | Ranges on huge tables stored in order | Rows stored in random order, single-row lookups |

---

## 3. Composite indexes and the left-prefix rule

This is the most commonly-asked index question after "what is an index."

### 3.1 The problem: one index per column is not enough

A shop has an `orders` table with 2 million rows and 50 tenants (client companies). A screen shows the pending orders of one tenant:

```sql
SELECT * FROM orders WHERE tenant_id = 7 AND status = 'pending';
```

Tenant 7 has 40,000 orders. Of those, 800 are pending. An index on `tenant_id` alone finds 40,000 entries, and the database must then visit the heap for each of them to look at `status`. It reads 40,000 rows to return 800.

A **composite index** (also called a multicolumn index) stores several columns in one entry, so both conditions can be answered inside the index:

```sql
CREATE INDEX idx_t_s ON orders (tenant_id, status);
```

The entries are sorted by `tenant_id` first. Entries with the same `tenant_id` are sorted by `status`. So the 800 entries for `(7, pending)` sit next to each other, and the database reads only those.

```text
…
(7, cancelled)
(7, paid)
(7, paid)
(7, pending)   ◄─ start here
(7, pending)
(7, pending)   ◄─ stop after the last one
(7, shipped)
(8, cancelled)
(8, pending)   ◄─ pending too, but far from the others
…
```

The last line shows the limit of the idea. "All pending orders of every tenant" are *not* next to each other. They are in 50 separate groups, one per tenant.

### 3.2 The left-prefix rule

```sql
CREATE INDEX idx_abc ON t (a, b, c);
```

A B-tree can jump to a position in its sorted order and walk from there. Jumping is called a **seek**. Checking each entry during the walk and discarding some is called **filtering**. A seek is cheap because it skips everything outside the range. Filtering is not free, because the entry has already been read.

The **left-prefix rule** says which conditions can seek: those on the first column, then the second, and so on, without a gap. The first columns of an index are its *left prefix*.

| Query predicate | Usable? |
|---|---|
| `WHERE a = 1` | ✅ Seeks on `a` |
| `WHERE a = 1 AND b = 2` | ✅ Seeks on both |
| `WHERE a = 1 AND b = 2 AND c = 3` | ✅ Seeks on all three |
| `WHERE b = 2` | ❌ No leading column, so nowhere to start (one exception: skip scan, §3.4) |
| `WHERE b = 2 AND c = 3` | ❌ Same reason |
| `WHERE a = 1 AND c = 3` | ⚠️ Partially: seeks on `a`, then checks `c` on each index entry under `a = 1` |
| `WHERE a > 1 AND b = 2` | ⚠️ Partially: seeks to the start of the `a` range and walks it; `b` is checked on every entry but can't narrow the walk |

The order in which you write the conditions in SQL makes no difference. `WHERE b = 2 AND a = 1` is the same query. Only the order of columns in the index counts.

**Think of it as a phone book sorted by (last name, first name).** You can find everyone named "Papiernik," and "Papiernik, Luis." You cannot efficiently find everyone named "Luis": they are spread over the whole book.

**You can count the work.** A sorted Python list behaves like the leaf level of a B-tree. This script builds 10,000 entries (10 values of `a`, 10 of `b`, 100 of `c`) and counts how many entries each query must look at:

```python
from bisect import bisect_left, bisect_right
from collections.abc import Callable
from itertools import product

# 10 values of a, 10 of b, 100 of c: 10,000 entries, kept in sorted order.
index: list[tuple[int, int, int]] = sorted(product(range(10), range(10), range(100)))
INF = float("inf")


def scan(low: tuple[float, ...], high: tuple[float, ...], keep: Callable[[int, int, int], bool]) -> str:
    """Seek to `low`, walk to `high`, test every entry on the way with `keep`."""
    start, stop = bisect_left(index, low), bisect_right(index, high)
    visited = index[start:stop]
    returned = sum(1 for a, b, c in visited if keep(a, b, c))
    return f"visited {len(visited):>6,}   returned {returned:>5,}"


print("a = 1                     ", scan((1,), (1, INF), lambda a, b, c: True))
print("a = 1 AND b = 2           ", scan((1, 2), (1, 2, INF), lambda a, b, c: True))
print("a = 1 AND b = 2 AND c > 5 ", scan((1, 2, 6), (1, 2, INF), lambda a, b, c: True))
print("a = 1 AND c = 3           ", scan((1,), (1, INF), lambda a, b, c: c == 3))
print("a > 1 AND b = 2           ", scan((2,), (INF,), lambda a, b, c: b == 2))
print("b = 2                     ", scan((-INF,), (INF,), lambda a, b, c: b == 2))
```

```text
a = 1                      visited  1,000   returned 1,000
a = 1 AND b = 2            visited    100   returned   100
a = 1 AND b = 2 AND c > 5  visited     94   returned    94
a = 1 AND c = 3            visited  1,000   returned    10
a > 1 AND b = 2            visited  8,000   returned   800
b = 2                      visited 10,000   returned 1,000
```

`bisect_left` is the seek: a binary search for the first position. The slice is the walk. The `keep` function is the filter. When *visited* equals *returned*, every entry read was useful. In the last three lines the gap between the two numbers is wasted work.

### 3.3 Column ordering rule

Put **equality predicates first, range predicates last.** Once you hit a range condition, subsequent columns can no longer be used for seeking, only for filtering.

```sql
-- Query: WHERE tenant_id = ? AND status = ? AND created_at > ?
CREATE INDEX ok  ON orders (tenant_id, status, created_at);  -- ✅ two equalities, then range
CREATE INDEX bad ON orders (created_at, tenant_id, status);  -- ❌ range first kills the rest
```

**Why.** After you fix `tenant_id = 7` and `status = 'pending'`, the remaining entries are sorted by `created_at`, so "after 1 March" is one continuous block. With `bad`, "after 1 March" is a continuous block too, but inside it the tenants are mixed: every timestamp has a different tenant. The database walks all orders of all tenants since 1 March. The script above shows the same effect: `a > 1 AND b = 2` visited 8,000 entries to return 800.

**If there are several equality columns, which one goes first?** For this one query it makes no difference: both orders lead to the same block. An old rule says "most selective column first" (the one with the most distinct values). It is not a good rule. What decides is **which other queries can share the index**. With `(tenant_id, status)`, the query "all orders of tenant 7" can use it too. With `(status, tenant_id)`, the query "all pending orders" can. Pick the order that serves more of your real queries.

**What about `IN`?** `status IN ('pending', 'paid')` counts as equality. The database does one seek per value. But the results of several seeks are not in one global order by the next column, so an `IN` can bring back a sort step for `ORDER BY`.

### 3.4 Skip scan: the exception since PostgreSQL 18

`WHERE b = 2` has no left prefix. If `a` has only a few distinct values, there is a trick: seek to `(1, 2)`, read that block, seek to `(2, 2)`, read that block, and so on. One seek per value of `a`. This is a **skip scan**, and PostgreSQL 18 added it for B-tree indexes.

- `(tenant_id, status)` with 50 tenants and `WHERE status = 'pending'`: about 50 seeks. Worth it.
- `(customer_id, created_at)` with 100,000 customers and `WHERE created_at > …`: about 100,000 seeks, more than the index has pages. Reading the whole index or the whole table is cheaper, so the trick gains nothing.

The planner decides this from its statistics about the number of distinct values. In a plan, the line `Index Searches: 51` shows how many seeks were made. The same trick helps with a range on the first column: for `a BETWEEN 1 AND 3 AND b = 2`, PostgreSQL 18 can do three seeks, one per value of `a`, so the ⚠️ lines of the table above are a little less bad than they look. Up to version 17 there is no skip scan: at best, PostgreSQL reads the *whole* index from start to end and filters, which can still be cheaper than reading a wide table.

💡 In an interview, state the classic rule first, then the exception: "The leading column is required. Since PostgreSQL 18 a skip scan can work around that when the leading column has few distinct values, but I wouldn't design for it."

### 3.5 An index can also do the sorting

```sql
-- "last 20 payments of a merchant" — the most common dashboard query in any payments product
SELECT id, amount, status FROM payments
WHERE merchant_id = 42 ORDER BY created_at DESC LIMIT 20;

CREATE INDEX ON payments (merchant_id, created_at);
```

With `(merchant_id, created_at)`, all entries for merchant 42 sit next to each other **already sorted by time**. Postgres seeks to the end of that block, reads 20 entries backwards (B-trees scan in both directions, so `DESC` is free) and stops. There is no sort step, no matter whether the merchant has 50 payments or 5 million.

Compare the three possible indexes for a merchant with 1 million payments:

| Index | What happens | Rows read |
|---|---|---|
| `(merchant_id)` | Fetch *all* of the merchant's rows, sort them, keep 20 | 1,000,000 |
| `(created_at, merchant_id)` | Walk the whole time range backwards looking for merchant 42, until 20 are found | Depends on how rare the merchant is; the whole index for an inactive one |
| `(merchant_id, created_at)` | Seek, read 20 entries, stop | 20 |

Same columns, very different plans.

**When does the direction (`ASC`/`DESC`) in the index matter?** Only when the `ORDER BY` mixes directions. `ORDER BY created_at DESC, id DESC` is the exact reverse of an ascending index, so a plain index works. `ORDER BY priority DESC, created_at ASC` is neither the index order nor its reverse. For that you need `CREATE INDEX ON jobs (priority DESC, created_at ASC)`.

⚠️ `OFFSET` removes the benefit. `LIMIT 20 OFFSET 100000` must read and throw away 100,000 entries before it returns 20. The alternative is **keyset pagination**: remember the last row of the previous page and ask for the rows after it.

```sql
SELECT id, amount, status, created_at FROM payments
WHERE merchant_id = 42
  AND (created_at, id) < ('2026-03-01 10:15:00+01', 981234)   -- last row of the previous page
ORDER BY created_at DESC, id DESC
LIMIT 20;
-- index: (merchant_id, created_at, id)
```

`(created_at, id) < (x, y)` is a *row comparison*: it compares `created_at` first and uses `id` only to break ties. Every page costs one seek plus 20 entries, page 5,000 included.

### 3.6 Unique indexes are constraints

A **unique index** refuses two rows with the same key. `CREATE UNIQUE INDEX … ON idempotency_keys (merchant_id, key)` (or a `UNIQUE` constraint, which creates one) is how the database, not your code, guarantees one row per key.

An **idempotency key** is an identifier that the client sends with a request, so that a repeated request is recognised and not executed twice. The check "`SELECT` to see if the key exists, then `INSERT`" has a race: two requests can both see nothing and both insert. The unique index has no such gap:

```text
time   transaction A                          transaction B
 1     BEGIN
 2     INSERT (42, 'k-1')   → ok
 3                                            BEGIN
 4                                            INSERT (42, 'k-1')   → waits for A
 5     COMMIT
 6                                            ERROR 23505 unique_violation
```

B must wait at step 4, because the result depends on A. If A commits, B fails with SQLSTATE `23505` (`unique_violation`). If A rolls back, B's insert succeeds. That's the foundation of idempotency keys.

If a duplicate is a normal event and not an error, say so in the statement:

```sql
INSERT INTO idempotency_keys (merchant_id, key) VALUES (42, 'k-1')
ON CONFLICT (merchant_id, key) DO NOTHING
RETURNING key;
```

It returns one row if you inserted the key, and no rows if somebody else already had. B still waits for A in the timeline above, but gets zero rows instead of an error.

⚠️ Two `NULL` values are *not* equal for a unique index, so a nullable column allows many rows with `NULL`. Since PostgreSQL 15 you can write `CREATE UNIQUE INDEX … NULLS NOT DISTINCT` to allow only one.

### 3.7 The section in one minute

A composite index is sorted by its first column, then the second, and so on. Conditions can seek only on a left prefix without gaps. Everything else filters. Put equality columns first, then the range or sort column: `(merchant_id, created_at)` finds the merchant and delivers the rows already sorted, so `LIMIT 20` reads 20 entries. Among equality columns, choose the order that lets more queries share the index. PostgreSQL 18's skip scan can use an index without its first column when that column has few distinct values. A unique index makes concurrent duplicates impossible: the second insert waits, then fails with `23505`.

---

## 4. Specialised techniques worth knowing

### 4.1 Partial index — index only the rows you query

**The problem.** A worker process polls for jobs: "give me the ten oldest pending orders". The table has 2 million rows and 2% of them are pending. A normal index on `created_at` holds all 2 million entries, and the worker walks over thousands of finished orders to find pending ones.

A **partial index** has a `WHERE` clause. Only rows that satisfy it get an entry:

```sql
-- 98% of rows are finished; the worker only ever asks for the pending ones
CREATE INDEX idx_pending ON orders (created_at) WHERE status = 'pending';

SELECT id FROM orders
WHERE status = 'pending'
ORDER BY created_at
LIMIT 10;
```

The index contains only pending orders, already sorted by time, so the query reads the first ten entries. It is dramatically smaller: in the lab table 40,000 entries and about 0.9 MB, against 43 MB for the full index. It is also cheaper to maintain, because inserting a row that is not pending doesn't touch it. When an order changes from `pending` to `paid`, its new row version gets no entry in this index.

**Where it fits:**

- Job queues: `WHERE status = 'pending'`.
- Soft delete, where rows are marked and not removed: `WHERE deleted_at IS NULL`.
- **Uniqueness with a condition**, which a normal `UNIQUE` constraint can't express: "a customer has at most one active subscription".

```sql
CREATE UNIQUE INDEX one_active_subscription
ON subscriptions (customer_id) WHERE status = 'active';
```

⚠️ **The query must contain the condition.** PostgreSQL uses the index only if it can prove, while planning, that every row the query wants is in the index. `WHERE status = 'pending' AND …` works. `WHERE created_at < now()` alone doesn't, even if you know that all old orders are pending. A prepared statement with `WHERE status = $1` can't use it either when the plan is made without knowing the value (a *generic plan*, `week1_databases/04_explain_analyze.md` §4). For partial indexes, write the constant in the SQL text.

### 4.2 Covering index — answer entirely from the index

**The problem.** An index scan reads the entry and then the heap page of the row. For a query that returns 40,000 rows, the index part is about 150 pages, and the heap part can be more than 15,000 pages. If everything the query needs were in the index, the second part would disappear.

An index that contains all the columns a query needs is a **covering index** for that query. `INCLUDE` adds columns to the entries only for this purpose:

```sql
CREATE INDEX idx_cover ON orders (customer_id) INCLUDE (total, status);

SELECT total, status FROM orders WHERE customer_id = 42;
```

The query only needs `customer_id`, `total` and `status`, so Postgres can serve it from the index alone. The plan shows an **Index Only Scan**. "Needs" means *every* column in the statement: in `SELECT`, `WHERE`, `ORDER BY` and joins. One extra column, or `SELECT *`, and it becomes a normal index scan again. ORMs select all columns by default, so you must ask for specific ones.

**`INCLUDE` or one more key column?**

| | Key column `(customer_id, total)` | Included column `(customer_id) INCLUDE (total)` |
|---|---|---|
| Can seek and sort by `total` | Yes | No |
| Stored in the upper levels of the tree | Yes | No, only in the leaves |
| Part of a `UNIQUE` rule | Yes: the *pair* is unique | No: `UNIQUE (customer_id) INCLUDE (total)` still means one row per customer |
| Data type needs a sort order | Yes | No |

So: a column you filter or sort by goes in the key; a column you only return goes in `INCLUDE`.

**The cost.** You store the column twice, and the index grows. In the lab, `(tenant_id) INCLUDE (total)` takes 60 MB; `(tenant_id, status)` takes 13 MB. Part of the difference is that indexes with `INCLUDE` columns never use the deduplication from §2.1. And each update of `total` must now write to the index. Include one or two narrow columns for a hot query, not half the table.

### 4.3 The visibility map: why an index-only scan may still read the table

> **Postgres caveat that impresses:** an Index Only Scan still has to check the **visibility map** to confirm rows are visible to your snapshot. If the table hasn't been vacuumed recently, you get heap fetches anyway. So "Index Only Scan with high `Heap Fetches`" in a plan means *run `VACUUM`*.

Here is the mechanism behind that sentence.

**The problem.** PostgreSQL keeps several versions of a row. This is MVCC (multi-version concurrency control): an `UPDATE` writes a new version, and each transaction sees the versions that belong to its **snapshot**, its view of which transactions had committed. The information about which transaction created or deleted a version is stored *in the heap*, not in the index. So an index entry says "there is a version with this value at `(1042,17)`", but not whether *you* may see it. To find out, PostgreSQL would have to visit the heap, which is what we wanted to avoid.

**The solution.** Each table has a small extra file, the **visibility map**, with two bits for every heap page. One of them, *all-visible*, means: "every row on this page is visible to every transaction". One 8 KB page of the map covers about 32,000 heap pages (about 255 MB of table), so it is practically always in memory.

```text
index entry (tenant 7, total 81.20) → (1042,17)
                    │
                    ▼
visibility map: is page 1042 all-visible?
        yes ──► return the value from the index entry. No heap access.
        no  ──► read page 1042, check the row version.  This is one "heap fetch".
```

**Who sets and clears the bit?** `VACUUM` sets it, after it has checked that a page has no dead or too-recent versions. Any `INSERT`, `UPDATE` or `DELETE` on the page clears it. (Since PostgreSQL 19 a normal table scan can also set it.) So the map gets worse with every write and is repaired at each vacuum.

**What you see.** The plan prints `Heap Fetches: 0` in the good case and something like `Heap Fetches: 38211` in the bad one.

**What to do about it.** Run `VACUUM orders;` once and look again. If the number returns quickly, let the automatic vacuum run more often on that table. **Autovacuum** is the background process that vacuums a table when enough of it has changed. By default that is after 50 rows + 20% of the table: 400,050 changed rows in a table of 2 million.

```sql
ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.02);   -- 2% instead of 20%
```

If `Heap Fetches` stays high directly after a vacuum, look for an old open transaction: vacuum can't mark a page all-visible while some snapshot still needs an older version. And if the table is updated all the time, an index-only scan is the wrong goal for it.

### 4.4 Expression index

**The problem.** Users type their e-mail with different capital letters. The query `WHERE lower(email) = 'a@b.com'` can't use an index on `email`: that index is sorted by the original text, and `Zoe@b.com` and `zoe@b.com` are in different places.

An **expression index** stores the *result* of an expression:

```sql
CREATE INDEX idx_lower_email ON users (lower(email));
-- Only used if the query matches the expression exactly:
SELECT * FROM users WHERE lower(email) = 'a@b.com';   -- ✅
SELECT * FROM users WHERE email = 'a@b.com';          -- ❌ different expression
```

The function runs once per write, not once per row at read time. With `CREATE UNIQUE INDEX … (lower(email))` the database also refuses a second account that differs only in capital letters.

**Three rules:**

1. **The query must use the same expression.** `upper(email)` doesn't match.
2. **The expression must be immutable**: the same input always gives the same output. `date(created_at)` on a `timestamptz` column is refused with `functions in index expression must be marked IMMUTABLE`, because the date depends on the session's time zone. Name the zone and it works: `((created_at AT TIME ZONE 'Europe/Zurich')::date)`. Any expression that is not a plain function call needs its own pair of parentheses, so you see two.
3. **Run `ANALYZE users;` after creating it.** PostgreSQL collects statistics about the expression's values only then. Before that the planner guesses.

Often you don't need one: a date filter is better written as a range on the plain column (§5, item 3).

### 4.5 Combining several indexes: the bitmap

**The problem.** A search form lets the user combine filters freely: status, country, amount, date. You can't create a composite index for every combination.

PostgreSQL can use several single-column indexes for one query. It scans each index, but it doesn't visit the heap yet. It notes the matching row addresses in a **bitmap**, an in-memory map of "which rows on which pages match". Then it combines the maps and visits the heap pages in physical order, each page once.

```text
index on status   → matches on pages {3, 9, 14, 20}
index on country  → matches on pages {2, 9, 20, 31}
                          AND  →  pages {9, 20}   → read only these
```

In a plan this appears as `BitmapAnd` (or `BitmapOr` for `OR` conditions) with one `Bitmap Index Scan` per index.

**Is it as good as a composite index?** No. For `tenant_id = 7 AND status = 'pending'` it reads all 40,000 entries of tenant 7 and all 40,000 pending entries to find the 800 in both. The composite index reads 800. A bitmap also has no order, so `ORDER BY … LIMIT 20` can't stop early. Use single-column indexes for unpredictable filter combinations, and a composite index for the known, frequent query.

### 4.6 Operator classes: telling the index how to compare

An **operator class** is the set of comparison rules an index uses for a column. Every type has a default, which is why you rarely see one. You write it after the column name when you need a different rule. Two were used in §2: `jsonb_path_ops` and `gin_trgm_ops`. The third one worth knowing is for `LIKE`:

```sql
CREATE INDEX idx_customers_name_prefix ON customers (name text_pattern_ops);

SELECT * FROM customers WHERE name LIKE 'Papi%';   -- now a range scan
```

`text_pattern_ops` compares text byte by byte, instead of using the language rules of the database's collation. In byte order, all names starting with `Papi` are together: PostgreSQL turns the condition into the range from `'Papi'` up to, but not including, `'Papj'`. The plan's `Index Cond` shows it as `(name ~>=~ 'Papi') AND (name ~<~ 'Papj')`; the operators with `~` are the byte-by-byte versions of `>=` and `<`.

The price: this index serves `=` and `LIKE 'x%'`, but not `<`, `>` or `ORDER BY name`, because those follow the language order. If you need both, you need two indexes. To check whether you are affected, run `SHOW lc_collate;` (PostgreSQL 15 and older) or `SELECT datcollate FROM pg_database WHERE datname = current_database();`. If the collation is `C`, a normal index already supports `LIKE 'x%'`.

### 4.7 `CREATE INDEX CONCURRENTLY`

**The problem.** A plain `CREATE INDEX` takes a `SHARE` lock on the table: reads continue, but **every INSERT, UPDATE and DELETE waits for the whole build**. On a large production table that's minutes of blocked writes. The API's requests pile up, the connection pool runs out, and you have an outage.

```sql
CREATE INDEX CONCURRENTLY idx_name ON t (col);
```

This form doesn't block writes. It takes a weaker lock (`SHARE UPDATE EXCLUSIVE`), which conflicts only with other schema changes and with vacuum on the same table. The price is more total work, a longer build (count on two to three times as long), and a special failure mode.

**How it works.** Rows keep changing during the build, so one pass over the table can't be enough:

```text
step 1   register the index in the catalog, marked INVALID
         └─ wait until every transaction that was already writing to the table has finished
step 2   first scan: build the index from a snapshot
         └─ from here on, all writers also maintain the new index
         └─ wait again for older writers
step 3   second scan: add the rows that the first scan missed
         └─ wait for every transaction whose snapshot is older than this scan
step 4   mark the index VALID: queries may use it
```

The waits explain a common surprise: the command hangs for an hour although the table is small. One transaction that somebody left open is enough. Find it with the first query below, and watch the build with the second:

```sql
-- The oldest open transactions
SELECT pid, state, now() - xact_start AS open_for, left(query, 60) AS query
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
ORDER BY xact_start
LIMIT 5;

-- Progress of running index builds
SELECT pid, index_relid::regclass AS index_name, phase, blocks_done, blocks_total, current_locker_pid
FROM pg_stat_progress_create_index;
```

`phase` says which step is running (for example `building index: scanning table` or `waiting for old snapshots`). `current_locker_pid` is the process it is waiting for.

**When it fails.** It **can fail and leave an `INVALID` index behind**, which you must drop and retry. Typical causes: a duplicate value during a unique build, a deadlock, a cancelled statement (you pressed Ctrl-C, or `statement_timeout` ended it), a full disk. PostgreSQL can't roll the build back as one unit, because it ran in several transactions.

An `INVALID` index is never used by queries, but it can still be maintained on every write: you pay and get nothing. A broken *unique* index may even keep rejecting duplicates. Knowing this is a strong production-experience signal.

```sql
-- Find invalid indexes left by failed concurrent builds
SELECT indexrelid::regclass AS index_name, indrelid::regclass AS table_name
FROM pg_index WHERE NOT indisvalid;
```

The complete recovery:

1. Check that no build is still running: the progress query above must return no rows. An index is also `INVALID` *during* a normal build.
2. Find out why it failed. For a unique index, look for the duplicates: `SELECT col, count(*) FROM t GROUP BY col HAVING count(*) > 1;`.
3. Drop the remains without blocking writes: `DROP INDEX CONCURRENTLY idx_name;`.
4. Fix the cause and run `CREATE INDEX CONCURRENTLY` again.
5. Run the "find invalid indexes" query once more. It must return no rows.

⚠️ **`IF NOT EXISTS` hides the problem.** `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_name …` checks only the *name*. If an invalid `idx_name` exists, the command prints a notice, does nothing and reports success. Your migration is green and the index doesn't work.

**In migrations.** The command can't run inside a transaction block (`ERROR: CREATE INDEX CONCURRENTLY cannot run inside a transaction block`), and migration tools open a transaction by default. In Alembic, the migration tool of SQLAlchemy, leave it explicitly:

```python
from alembic import op


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("SET statement_timeout = 0")  # a timeout would leave an INVALID index
        op.create_index(
            "idx_orders_tenant_status",
            "orders",
            ["tenant_id", "status"],
            postgresql_concurrently=True,
        )
```

`autocommit_block()` commits the current transaction and runs the statements inside without one. In Django, use the operation `AddIndexConcurrently` from `django.contrib.postgres.operations` in a migration class with `atomic = False`. Put the index in its own migration, so that a failure doesn't leave other changes half done.

**When a plain `CREATE INDEX` is fine:** a new or empty table, a small table (well under a second to build), or a maintenance window. It is faster, and it can be rolled back. Even then set `lock_timeout` first (`SET lock_timeout = '2s';`): the command must wait for running writers, and while it waits in the queue, all *new* writers wait behind it.

**Rebuilding.** `REINDEX INDEX CONCURRENTLY idx_name;` builds a fresh copy and swaps it in, with the same steps and the same failure mode. A failed one leaves an invalid index whose name ends in `_ccnew` (drop it and retry) or `_ccold` (the old copy, which only needs to be dropped).

### 4.8 What an UPDATE costs the indexes — HOT updates and fillfactor

**The problem.** An UPDATE writes a new row version at a new address (Day 1, §5). Every index points to addresses. So by default *every* index of the table gets a new entry, even if you changed a column that no index contains. With five indexes, `UPDATE payments SET note = 'x' WHERE id = 1` writes one heap page and five index pages.

**The optimisation.** Postgres avoids this with **HOT (heap-only tuple) updates**. A *tuple* is one row version. The update is HOT if both conditions hold:

1. **No indexed column changed.** "Indexed" includes columns in `INCLUDE`, in an expression, and in the `WHERE` of a partial index. (BRIN indexes don't count since PostgreSQL 16.)
2. **There is free space on the same page** for the new version.

Then the new version goes on the same page and the indexes aren't touched. The old version points to the new one, and a reader that arrives through the index follows that pointer:

```text
normal update                              HOT update

index ──► page 10, slot 3 (old)            index ──► page 10, slot 3 (old)
index ──► page 88, slot 1 (new)                               │ same page
          one new entry in EVERY index                        ▼
                                                     page 10, slot 9 (new)
                                                     no index is written
```

A second benefit: old versions in such a chain can be cleaned up by any query that reads the page. They don't have to wait for vacuum.

**Two practical consequences:**

- **Indexing a column that changes constantly** (`updated_at`, `status` on a hot table) disables HOT for those updates and multiplies the write cost. This is how adding *one* index can slow down updates that never use it: before, zero indexes were written; after, all of them are.
- **On update-heavy tables, leave room.** `ALTER TABLE … SET (fillfactor = 90)` tells PostgreSQL to fill pages only to 90% on insert, so that 10% stays free for new versions. It affects only pages filled from now on. For existing pages the table must be rewritten: `VACUUM FULL` does it but blocks all access; PostgreSQL 19's `REPACK (CONCURRENTLY)` does it without blocking reads and writes.

**How do I know?** PostgreSQL counts both kinds:

```sql
SELECT relname, n_tup_upd, n_tup_hot_upd,
       round(100.0 * n_tup_hot_upd / nullif(n_tup_upd, 0), 1) AS hot_percent
FROM pg_stat_user_tables
ORDER BY n_tup_upd DESC
LIMIT 10;
```

`n_tup_upd` is the number of updated rows since the statistics were last reset, and `n_tup_hot_upd` how many of them were HOT. A table with many updates and a `hot_percent` near zero deserves a question: which index contains the column that changes, and do we need it? If no indexed column changes, the pages are full: lower the fillfactor.

### 4.9 Foreign keys are not indexed for you

Postgres indexes the referenced side (it's a primary key or unique) but **not the referencing column**. With `payments.merchant_id REFERENCES merchants(id)`, there is an index on `merchants.id` and none on `payments.merchant_id`.

`DELETE FROM merchants WHERE id = 42` must check that no payment still refers to merchant 42 (or must delete those payments, with `ON DELETE CASCADE`). Without an index on `payments.merchant_id`, that check is a sequential scan of `payments` for *each* deleted merchant, while the transaction holds its lock on the merchant row. Deleting 1,000 merchants means 1,000 full scans. The same happens if you update the referenced key.

The check runs in an internal trigger, so the scan is not visible as a node in the plan. What you see is a slow trigger at the end of `EXPLAIN ANALYZE`:

```text
Trigger for constraint payments_merchant_id_fkey: time=182.410 calls=1
```

This query lists the foreign keys that have no usable index:

```sql
SELECT c.conrelid::regclass AS table_name,
       c.conname            AS foreign_key,
       (SELECT string_agg(a.attname, ', ' ORDER BY k.ord)
        FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute AS a
          ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS columns
FROM pg_constraint AS c
WHERE c.contype = 'f'
  AND NOT EXISTS (
      SELECT 1
      FROM pg_index AS i
      WHERE i.indrelid = c.conrelid
        AND i.indisvalid
        AND i.indpred IS NULL                      -- a partial index doesn't cover all rows
        AND i.indnkeyatts >= cardinality(c.conkey)
        AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
  )
ORDER BY 1, 2;
```

`pg_constraint` has one row per constraint, and `contype = 'f'` selects foreign keys. `conkey` is the list of column numbers of the foreign key, and `indkey` the list of column numbers of an index (counted from position 0). The last condition says: the first columns of the index are exactly the foreign-key columns, in any order.

Index your foreign-key columns unless you've decided not to. A good reason not to: the parent rows are never deleted, and you never look up children by parent. An example is `orders.currency_code` pointing to a table of currencies.

### 4.10 Index the endpoint, not the model

"Every foreign key and every filter field gets an index" is a guess. Start from the queries your endpoints really run:

- Which columns do they filter on, and in which combinations?
- Which column do they sort by, and with what `LIMIT`?
- What fraction of the table comes back? (If it's a large part of it, the index won't help.)
- Is the table read-heavy or write-heavy? Every index is paid for on every write.

`GET /customers/{id}/orders?status=open&sort=-created_at` asks for one index: `(customer_id, status, created_at)`. The two equality columns come first and the sort column last, read backwards for "newest first". Three single-column indexes on the same fields would cost more on every write and answer it worse: they can be combined with a bitmap (§4.5), but the result must still be sorted.

If the same endpoint also works *without* the status filter, `(customer_id, status, created_at)` finds the customer's orders but must sort them. Then compare the two calls by frequency. If a customer has 20 orders, sorting them costs nothing and one index is enough.

### 4.11 Auditing: unused, duplicate and bloated indexes

Indexes accumulate. Every slow query adds one, and nobody removes them. These queries find the candidates. Run them on the production database, because only there the usage counters mean something.

**1. Unused indexes.** Pure write cost, zero read benefit:

```sql
SELECT s.schemaname, s.relname AS table_name, s.indexrelname AS index_name,
       s.idx_scan, s.last_idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) AS size
FROM pg_stat_user_indexes AS s
JOIN pg_index AS i ON i.indexrelid = s.indexrelid
WHERE s.idx_scan = 0
  AND NOT i.indisunique                                     -- unique indexes enforce a rule
  AND NOT EXISTS (SELECT 1 FROM pg_constraint AS c
                  WHERE c.conindid = s.indexrelid)          -- nor any that backs a constraint
ORDER BY pg_relation_size(s.indexrelid) DESC;
```

`pg_stat_user_indexes` counts how often each index was used. `idx_scan` is the number of scans started on it, and `last_idx_scan` (PostgreSQL 16+) the time of the last one. An index with 3 scans, the last one eight months ago, is also a candidate, so look at small numbers too.

⚠️ Before you believe a zero, check three things:

- **Since when?** `SELECT stats_reset FROM pg_stat_database WHERE datname = current_database();` shows when counting started (empty means it was never reset). A zero after two days proves nothing; a monthly report needs more than a month.
- **On which server?** Every replica has its own counters. An index with zero scans on the primary may serve all the reporting queries on the replica.
- **Does it do something besides scans?** A unique index enforces a rule. An index on a foreign-key column protects rare deletes (§4.9).

**2. Exact duplicates.** The same definition under two names, usually from two migrations:

```sql
SELECT i.indrelid::regclass AS table_name,
       array_agg(i.indexrelid::regclass ORDER BY i.indexrelid) AS same_indexes,
       pg_size_pretty(sum(pg_relation_size(i.indexrelid))) AS total_size
FROM pg_index AS i
JOIN pg_stat_user_tables AS t ON t.relid = i.indrelid        -- your tables, not the catalogs
GROUP BY i.indrelid, i.indnkeyatts, i.indkey::text, i.indclass::text,
         i.indcollation::text, i.indoption::text,
         coalesce(pg_get_expr(i.indexprs, i.indrelid), ''),
         coalesce(pg_get_expr(i.indpred, i.indrelid), '')
HAVING count(*) > 1;
```

`pg_index` describes every index. Two indexes are the same if they have the same columns in the same order (`indkey`), the same number of key columns without the included ones (`indnkeyatts`), operator classes (`indclass`), collations, sort directions (`indoption`), expressions (`indexprs`) and partial condition (`indpred`). If one of a pair is unique, keep that one.

**3. Redundant prefixes.** `(tenant_id)` is usually unnecessary if `(tenant_id, status)` exists, because of the left-prefix rule:

```sql
SELECT a.indrelid::regclass   AS table_name,
       a.indexrelid::regclass AS redundant_index,
       b.indexrelid::regclass AS covered_by,
       pg_size_pretty(pg_relation_size(a.indexrelid)) AS size
FROM pg_index AS a
JOIN pg_index AS b
  ON b.indrelid = a.indrelid
 AND b.indnkeyatts >= a.indnkeyatts
 AND b.indnatts > a.indnatts                           -- b has more columns, key or included
 AND (b.indkey::int2[])[0:a.indnkeyatts - 1]    = (a.indkey::int2[])[0:a.indnkeyatts - 1]
 AND (b.indclass::oid[])[0:a.indnkeyatts - 1]   = (a.indclass::oid[])[0:a.indnkeyatts - 1]
 AND (b.indoption::int2[])[0:a.indnkeyatts - 1] = (a.indoption::int2[])[0:a.indnkeyatts - 1]
JOIN pg_stat_user_tables AS t ON t.relid = a.indrelid
WHERE NOT a.indisunique
  AND a.indnatts = a.indnkeyatts                       -- a has no INCLUDE columns
  AND a.indpred  IS NULL AND b.indpred  IS NULL        -- neither is partial
  AND a.indexprs IS NULL AND b.indexprs IS NULL        -- neither has expressions
  AND a.indisvalid AND b.indisvalid
ORDER BY pg_relation_size(a.indexrelid) DESC;
```

Read it as: the first key columns of `b` are exactly the columns of `a`, and `b` has something more (`indnatts` counts all columns, `indnkeyatts` only the key columns). Think before dropping: the shorter index is smaller, and if it serves a very hot query, more of it stays in memory. In most systems the saved write cost is worth more.

**4. Bloat.** After many updates and deletes, index pages are half empty. The index is larger than necessary and each scan reads more pages. The extension `pgstattuple` measures it (it reads the whole index, so run it at a quiet time):

```sql
CREATE EXTENSION IF NOT EXISTS pgstattuple;
SELECT avg_leaf_density, leaf_fragmentation FROM pgstatindex('idx_t_s');
```

`avg_leaf_density` is how full the leaf pages are, in percent. A fresh B-tree has about 90. Below about 50, `REINDEX INDEX CONCURRENTLY` roughly halves its size.

**Dropping safely.** Save the definition first with `SELECT pg_get_indexdef('idx_name'::regclass);`, so that you can recreate it. Then `DROP INDEX CONCURRENTLY idx_name;`, one index at a time, and watch the latency of the endpoints on that table for a few days.

### 4.12 The section in one minute

- **Partial index** (`WHERE status = 'pending'`): small and cheap; the query must contain the condition.
- **Covering index** (`INCLUDE`): makes an Index Only Scan possible. It stays heap-free only while the visibility map is fresh, so `Heap Fetches` high means vacuum.
- **Expression index** (`lower(email)`): the query must repeat the expression; run `ANALYZE` afterwards.
- **Several single-column indexes** can be combined with a bitmap, but a composite index is better for a known query.
- **`CREATE INDEX CONCURRENTLY`** doesn't block writes, can't run in a transaction, waits for old transactions, and leaves an `INVALID` index when it fails: drop it concurrently and retry.
- **HOT update**: no indexed column changed and room on the page → no index is written. One index on a frequently changed column destroys this.
- **Foreign keys** are not indexed on the referencing side.
- **Audit** for zero scans, duplicates and redundant prefixes, after checking the reset time and the replicas.

---

## 5. Why an index isn't used (the diagnostic list)

Have this ready — it's a common "debug this with me" question.

### 5.1 First question: can't it, or doesn't it want to?

There are two very different reasons for a sequential scan on an indexed column:

- **It can't.** The index doesn't match the query: a function on the column, a wildcard at the start, the wrong first column. You must change the query or the index.
- **It doesn't want to.** The index matches, but the planner estimates that another plan is cheaper. Often it is right. If it is wrong, its estimate is wrong, and you must find out why.

One experiment separates the two cases. Do it in your own session, never as a permanent setting:

```sql
BEGIN;
SET LOCAL enable_seqscan = off;      -- valid until the end of this transaction only
EXPLAIN SELECT * FROM orders WHERE status = 'shipped';
ROLLBACK;
```

`enable_seqscan = off` tells the planner to avoid sequential scans if any alternative exists.

- **The plan still shows `Seq Scan`:** there is no alternative. It *can't* use the index.
- **The plan now uses the index:** it could all along, but estimated a higher cost. Compare the two plans with `EXPLAIN ANALYZE`. If the index plan is really faster, look at the row estimates (items 1 and 5 below).

### 5.2 The list

1. **Low selectivity.** The predicate matches a large part of the table, so reading everything is genuinely cheaper. §5.3 has the arithmetic. **The planner is usually right; check before you argue with it.**
2. **Type mismatch.** The column is converted before the comparison, and the index holds the unconverted values. In PostgreSQL the typical case is an integer column compared with a `numeric` or floating-point value: `WHERE id = 123.0` becomes `(id)::numeric = 123.0`. In Python it happens when you pass a `Decimal` or a `float` for an integer column. The plan shows the cast on the column in the `Filter` line. Fix the type of the parameter. (Comparing a `varchar` column with a number doesn't convert silently in PostgreSQL. It is an error: `operator does not exist: character varying = integer`. MySQL does convert, and there it is a classic cause.)
3. **Function on the indexed column.** `WHERE date(created_at) = '2026-01-01'` cannot use an index on `created_at`, because the index is sorted by the timestamp and the database can't look inside the function. Rewrite as a range: `created_at >= '2026-01-01' AND created_at < '2026-01-02'`. Arithmetic counts too: write `created_at > now() - interval '7 days'`, not `created_at + interval '7 days' > now()`. If you can't rewrite it, build an expression index (§4.4).
4. **Leading wildcard.** `LIKE '%foo'` needs a trigram index (`pg_trgm`, §2.4) instead. `LIKE 'foo%'` can still fail because of the collation (§4.6).
5. **Stale statistics.** The planner estimates from a summary of each column, which `ANALYZE` calculated from a sample of the table and stored in `pg_statistic`. If the table changed a lot since then, the estimate is wrong. Refresh it with `ANALYZE tablename;`. Typical moment: directly after a bulk load, before autovacuum has reacted.
6. **Small table.** If the whole table is a few pages, a seq scan reads those pages and is finished; an index adds pages. The planner knows it. ⚠️ This is why testing plans on a development database with 100 rows is useless.
7. **`OR` across columns.** `WHERE customer_id = 42 OR status = 'pending'` needs an index for *both* sides. With both, PostgreSQL combines them with a `BitmapOr`. With only one, it must read the whole table anyway to check the other side. If the two sides belong to different tables of a join, it can't combine them; rewrite the query as a `UNION` of two indexed queries (`UNION` also removes the rows found twice).
8. **Not the left prefix** of a composite index (§3.2).
9. **The index is `INVALID`** after a failed concurrent build (§4.7), **or partial**, and the query doesn't contain its condition (§4.1).
10. **`<>` and `NOT IN`.** A B-tree can't seek to "everything except". If the wanted rows are few, a partial index helps: `WHERE status <> 'shipped'`.

### 5.3 The arithmetic of selectivity

**Selectivity** is the fraction of the rows that a condition keeps. "Low selectivity" in the list means the condition keeps many rows. You will often hear "above 5–10% of the table a sequential scan wins". It is a useful order of magnitude, but there is no fixed number. Here is where it comes from.

The planner gives each operation a cost. With default settings a page read in sequence costs 1, a page read at a random position costs 4 (`random_page_cost`), and processing a row costs about 0.01. The lab table of §6 has 2 million rows in 16,820 pages, so a sequential scan with one condition costs 41,820 whatever the condition is.

A plain **index scan** jumps to a random heap page for almost each row, so it costs about 4 per row. A **bitmap scan** first collects the addresses and then reads the pages in physical order, each page once (§4.5). These are the planner's estimates for rows scattered randomly over the table:

| Rows wanted | Fraction | Index scan | Bitmap scan | Seq scan | Winner |
|---|---|---|---|---|---|
| 2,000 | 0.1% | 7,595 | 5,703 | 41,820 | Bitmap |
| 10,000 | 0.5% | 31,047 | 15,418 | 41,820 | Bitmap |
| 20,000 | 1% | 50,590 | 18,151 | 41,820 | Bitmap |
| 400,000 | 20% | 75,640 | 26,280 | 41,820 | Bitmap |
| 1,700,000 | 85% | 102,810 | 57,025 | 41,820 | **Seq scan** |

Three things to learn from it:

- The plain index scan loses already below 1%, because 119 rows share one page. 15,000 random rows touch more than half of all the pages.
- The bitmap scan moves the border very far, in this table to about half. That is why it is such a common node in real plans.
- If the rows are *stored* in index order (`correlation` near 1, §2.7), the wanted rows sit on neighbouring pages, and the plain index scan stays cheap for large ranges too.

⚠️ `random_page_cost = 4` dates from spinning disks. On SSDs a random read costs little more than a sequential one, and many teams set it to about 1.1. With the default on fast storage, the planner avoids index scans that would be faster in reality. It is a legitimate setting to change, unlike `enable_seqscan`.

### 5.4 The section in one minute

First decide whether the planner *can't* use the index or *doesn't want to*: `SET LOCAL enable_seqscan = off` in a transaction tells you. It can't when the column is wrapped in a function or cast, the pattern starts with a wildcard, the left prefix is missing, or the index is partial or invalid. It doesn't want to when too many rows match, the table is small, or its statistics are stale. Check selectivity and statistics before you blame the planner.

---

## 6. Lab

**Goal.** See with your own measurements what each kind of index changes: pages read, time, and size on disk.

**You need** Docker. Everything runs in one container.

⚠️ **About the outputs below.** They are illustrative: costs and page counts are calculated with PostgreSQL's formulas for this table; times are typical of a laptop. Your numbers will differ by some percent, your times perhaps by a factor of three. Node types and orders of magnitude should match.

### 6.1 Setup

**Step 1. Start PostgreSQL 18:**

```bash
docker run -d --name pg-plans --shm-size=1g \
  -e POSTGRES_USER=lab -e POSTGRES_PASSWORD=lab -e POSTGRES_DB=lab \
  -p 5445:5432 postgres:18 \
  -c shared_buffers=1GB -c shared_preload_libraries=pg_stat_statements
```

- `-d` runs the container in the background, and `--name` gives it a name for later commands. It is a new container, separate from `pg-lab` of Day 1, because it has a different user and different server settings.
- `--shm-size=1g` enlarges the container's shared memory. PostgreSQL's parallel workers use it, and Docker's default of 64 MB is too small for large joins.
- `-e` sets the user, password and database that the image creates.
- `-p 5445:5432` makes the server available on port 5445 of your machine, so that it doesn't collide with a PostgreSQL you already run.
- Everything after the image name is passed to the server. `shared_buffers=1GB` is its page cache: large enough for the whole lab, so you measure page *accesses* and not your disk. `pg_stat_statements` is needed tomorrow.

**Step 2. Open a SQL shell in the container:**

```bash
docker exec -it pg-plans psql -U lab lab
```

If it answers `the database system is starting up`, wait five seconds and repeat. You leave the shell with `\q`. To start again from zero: `docker rm -f -v pg-plans`, then step 1.

**Step 3. Create the table and 2 million rows.** Paste this into `psql`:

```sql
SET timezone = 'UTC';
SET max_parallel_workers_per_gather = 0;   -- one process, so the plans are easier to read
SELECT setseed(0.42);                      -- the same "random" data at every run

CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   int NOT NULL,
  customer_id int NOT NULL,
  status      text NOT NULL,
  total       numeric(10,2) NOT NULL,
  created_at  timestamptz NOT NULL
);

INSERT INTO orders (tenant_id, customer_id, status, total, created_at)
SELECT 1 + floor(random() * 50)::int,
       1 + floor(random() * 100000)::int,
       CASE WHEN r < 0.02 THEN 'pending'
            WHEN r < 0.10 THEN 'paid'
            WHEN r < 0.15 THEN 'cancelled'
            ELSE 'shipped' END,
       (random() * 1000)::numeric(10,2),
       timestamptz '2026-12-01' - random() * interval '365 days'
FROM (SELECT random() AS r FROM generate_series(1, 2000000)) AS s;

VACUUM (ANALYZE) orders;
```

`generate_series(1, 2000000)` produces 2 million rows, and each `random()` a number from 0 up to 1. The `CASE` turns one random number into a status with a realistic distribution: 2% pending, 8% paid, 5% cancelled, 85% shipped. There are 50 tenants with about 40,000 orders each, 100,000 customers with about 20 orders each, and dates spread over the year before 1 December 2026. `VACUUM (ANALYZE)` sets the visibility map (§4.3) and collects the statistics. The insert takes roughly 10 to 30 seconds.

If you reconnect later, repeat the two `SET` lines: they are valid only for one session.

**Step 4. Check:**

```sql
SELECT count(*) AS rows, pg_size_pretty(pg_table_size('orders')) AS table_size FROM orders;
```

```text
  rows   | table_size
---------+------------
 2000000 | 131 MB
```

**How to read the plans.** Put `EXPLAIN (ANALYZE, BUFFERS)` before a query: PostgreSQL runs it and prints the plan instead of the rows. Tomorrow's chapter explains every field. Today four are enough: the **node name** (`Seq Scan`, `Index Scan`, …), `actual … rows=` (rows returned), `Buffers: shared hit=` (8 KB pages accessed in memory; `read=` are pages that were not in PostgreSQL's cache), and `Execution Time`. Run each query twice and note the second time.

### 6.2 Experiment 1: no index

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE tenant_id = 7 AND status = 'pending';
```

```text
 Seq Scan on orders  (cost=0.00..46820.00 rows=797 width=38) (actual time=0.310..148.220 rows=795.00 loops=1)
   Filter: ((tenant_id = 7) AND (status = 'pending'::text))
   Rows Removed by Filter: 1999205
   Buffers: shared hit=16820
 Planning Time: 0.110 ms
 Execution Time: 148.300 ms
```

**Conclude:** 16,820 pages (131 MB) were read to return 795 rows. `Rows Removed by Filter` is the wasted work.

### 6.3 Experiment 2: the right composite index

```sql
CREATE INDEX idx_t_s ON orders (tenant_id, status);

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE tenant_id = 7 AND status = 'pending';
```

```text
 Bitmap Heap Scan on orders  (cost=12.60..2637.61 rows=797 width=38) (actual time=0.190..1.050 rows=795.00 loops=1)
   Recheck Cond: ((tenant_id = 7) AND (status = 'pending'::text))
   Heap Blocks: exact=777
   Buffers: shared hit=781
   ->  Bitmap Index Scan on idx_t_s  (cost=0.00..12.40 rows=797 width=0) (actual time=0.095..0.095 rows=795.00 loops=1)
         Index Cond: ((tenant_id = 7) AND (status = 'pending'::text))
         Index Searches: 1
         Buffers: shared hit=4
 Execution Time: 1.110 ms
```

**Conclude:** 781 pages instead of 16,820, and about 1 ms instead of about 150 ms. Only 4 of those pages belong to the index. The other 777 are heap pages: 795 scattered rows live on 777 different pages. That is the "second cost" of §1.2.

### 6.4 Experiment 3: the left-prefix rule, and its exception

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE status = 'pending';
```

The leading column `tenant_id` is missing. On PostgreSQL 18 and 19 you will probably see `idx_t_s` in use:

```text
 Bitmap Heap Scan on orders  (cost=531.38..17851.38 rows=40000 width=38) (actual time=6.900..44.100 rows=39962.00 loops=1)
   Recheck Cond: (status = 'pending'::text)
   Heap Blocks: exact=15260
   Buffers: shared hit=15425
   ->  Bitmap Index Scan on idx_t_s  (cost=0.00..521.38 rows=40000 width=0) (actual time=4.300..4.300 rows=39962.00 loops=1)
         Index Cond: (status = 'pending'::text)
         Index Searches: 51
         Buffers: shared hit=165
 Execution Time: 46.200 ms
```

`Index Searches: 51` is the skip scan of §3.4: about one seek per tenant. Now try a leading column with many distinct values:

```sql
CREATE INDEX idx_c_created ON orders (customer_id, created_at);

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE created_at >= '2026-01-15' AND created_at < '2026-01-16';
```

**What you should see:** either a `Seq Scan` with 16,820 buffers, or a scan of `idx_c_created` that reads most of the index's 7,690 pages, because the wanted day is spread over the 100,000 customers. Neither is good. Experiment 6 gives this query the right index; compare the buffer counts then.

**Conclude:** without the leading column, an index helps only if that column has few distinct values.

### 6.5 Experiment 4: a partial index

```sql
CREATE INDEX idx_partial ON orders (created_at) WHERE status = 'pending';

SELECT pg_size_pretty(pg_relation_size('idx_t_s'))     AS full_index,
       pg_size_pretty(pg_relation_size('idx_partial')) AS partial_index;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id FROM orders WHERE status = 'pending' ORDER BY created_at LIMIT 10;
```

```text
 full_index | partial_index
------------+---------------
 13 MB      | 896 kB

 Limit  (cost=0.29..17.37 rows=10 width=16) (actual time=0.020..0.034 rows=10.00 loops=1)
   Buffers: shared hit=12
   ->  Index Scan using idx_partial on orders  (cost=0.29..68328.29 rows=40000 width=16) (actual time=0.019..0.031 rows=10.00 loops=1)
         Index Searches: 1
         Buffers: shared hit=12
 Execution Time: 0.050 ms
```

**Conclude:** 12 pages. There is no `Sort` node, because the index delivers the rows in time order, and no `Filter` line, because every entry of the index is pending. The scan stops after 10 of 40,000 rows.

### 6.6 Experiment 5: a covering index and the visibility map

```sql
CREATE INDEX idx_cov ON orders (tenant_id) INCLUDE (total);

EXPLAIN (ANALYZE, BUFFERS) SELECT tenant_id, total FROM orders WHERE tenant_id = 8;
```

```text
 Index Only Scan using idx_cov on orders  (cost=0.43..1316.43 rows=40000 width=10) (actual time=0.030..4.900 rows=39940.00 loops=1)
   Index Cond: (tenant_id = 8)
   Heap Fetches: 0
   Index Searches: 1
   Buffers: shared hit=157
 Execution Time: 6.300 ms
```

39,940 rows from 157 pages. Now make the visibility map stale, without changing how many rows the query returns:

```sql
UPDATE orders SET total = total + 1 WHERE tenant_id = 8;

EXPLAIN (ANALYZE, BUFFERS) SELECT tenant_id, total FROM orders WHERE tenant_id = 8;
```

The node is still `Index Only Scan`, but `Heap Fetches` is now between 40,000 and 80,000, because the index still has the entries of the old row versions too. The buffers rise from 157 to about 16,000. (We use tenant 8 because the `UPDATE` writes all its rows again at the end of the table. Tomorrow's lab needs tenant 7 still scattered.) Autovacuum won't repair this for you: 39,940 changed rows are fewer than its default limit of 400,050 for this table (§4.3). Repair it yourself:

```sql
VACUUM orders;
EXPLAIN (ANALYZE, BUFFERS) SELECT tenant_id, total FROM orders WHERE tenant_id = 8;   -- Heap Fetches: 0
```

**Conclude:** the name `Index Only Scan` is not a guarantee. Read the `Heap Fetches` line.

### 6.7 Experiment 6: defeat an index with a function, then fix it

```sql
CREATE INDEX idx_created ON orders (created_at);

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE date(created_at) = '2026-01-15';

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE created_at >= '2026-01-15' AND created_at < '2026-01-16';
```

```text
 Seq Scan on orders  (cost=0.00..46820.00 rows=10000 width=38) (actual time=0.150..205.000 rows=5479.00 loops=1)
   Filter: (date(created_at) = '2026-01-15'::date)
   Rows Removed by Filter: 1994521
 Execution Time: 205.300 ms

 Bitmap Heap Scan on orders  (cost=120.59..11568.80 rows=5479 width=38) (actual time=1.400..6.100 rows=5479.00 loops=1)
   Recheck Cond: ((created_at >= '2026-01-15 00:00:00+00'::timestamp with time zone) AND (created_at < '2026-01-16 00:00:00+00'::timestamp with time zone))
   Heap Blocks: exact=4676
   ->  Bitmap Index Scan on idx_created  (cost=0.00..119.22 rows=5479 width=0) (actual time=0.700..0.700 rows=5479.00 loops=1)
 Execution Time: 6.400 ms
```

**Conclude:** the same rows, about 30 times faster. Look at the estimate of the first plan too: `rows=10000`. The planner knows nothing about the values of `date(created_at)`, so it assumes 0.5% of the table. A function hides the column from the index *and* from the statistics.

### 6.8 Experiment 7: audit your own table

You now have five indexes on `orders` besides the primary key. Run the size query of §1.4 and the first three audit queries of §4.11.

**What you should see:** the indexes together are clearly larger than the table (about 220 MB against about 135 MB). `idx_scan` is above zero for the indexes the experiments used. The exact-duplicate and redundant-prefix queries return no rows. Add a redundant index and run the prefix query again:

```sql
CREATE INDEX idx_t ON orders (tenant_id);   -- redundant: idx_t_s starts with tenant_id
```

It must now report `idx_t` twice: covered by `idx_t_s` and by `idx_cov`.

### 6.9 Clean up, but keep the table

Tomorrow's lab uses the same table without the extra indexes:

```sql
DROP INDEX idx_t_s, idx_c_created, idx_partial, idx_cov, idx_created, idx_t;
```

`docker stop pg-plans` stops the server and keeps the data. `docker start pg-plans` brings it back.

**Two exercises without instructions.** Write down your prediction before you run `EXPLAIN`.

1. Which index makes `SELECT * FROM orders WHERE customer_id = 500 AND status = 'paid' ORDER BY created_at DESC LIMIT 5` read the fewest pages?
2. Create a BRIN index on `created_at`. Does the one-day query of experiment 6 use it, and why?

<details markdown="1">
<summary><strong>Solutions</strong></summary>

**1.** `CREATE INDEX ON orders (customer_id, status, created_at);`: two equality columns, then the sort column. The plan is a `Limit` over an `Index Scan Backward` without a `Sort`. A customer has about 20 orders and 8% are paid, so it returns only one or two rows. With so few orders per customer, `(customer_id)` alone is almost as good: it reads about 20 rows and filters them. This is the case where the simpler index, which more queries can share, is the better choice.

**2.** `CREATE INDEX idx_brin ON orders USING BRIN (created_at);`. It is tiny (some tens of kB) and useless here. The dates were generated randomly, so every group of 128 pages contains dates from the whole year, and no group can be skipped. `SELECT correlation FROM pg_stats WHERE tablename = 'orders' AND attname = 'created_at';` returns a value close to 0. To see BRIN work, create a sorted copy: `CREATE TABLE orders_sorted AS SELECT * FROM orders ORDER BY created_at;`, then `ANALYZE orders_sorted;`, and build the BRIN index there. The one-day query then reads a few hundred pages. Drop both when you are finished.

</details>

---

## 7. 🎯 Interview answers

**Q: "How do you decide what to index?"**

> "I start from the queries, not the schema. I pull the slowest and most frequent statements from `pg_stat_statements`, then run `EXPLAIN ANALYZE` on them to see where the time actually goes — often it isn't where you'd guess.
>
> For a candidate index, the rules I apply are: equality columns before range columns, because once you hit a range the following columns can't be used for seeking. Consider a partial index if the query always carries a filter that excludes most rows — a soft-delete or a job-queue status is the classic case, and the size difference can be an order of magnitude. Consider `INCLUDE` columns if I can turn it into an index-only scan.
>
> Then I check what it costs: every index is paid for on every write, so I audit `pg_stat_user_indexes` for `idx_scan = 0` and drop indexes nobody uses. And on a production table I always build with `CREATE INDEX CONCURRENTLY`, because a plain `CREATE INDEX` blocks writes for the whole build."

(`pg_stat_statements` is an extension that counts calls and time per query. `week1_databases/04_explain_analyze.md` §6 explains it.)

**Follow-up: "What do you check before you drop an index with zero scans?"**

> "How long the statistics have been counting, whether a replica uses it — each server has its own counters — and whether it enforces uniqueness or supports a foreign key. Then I save its definition and drop it concurrently."

**Q: "You have an index on (a, b, c). Which queries use it?"**

> "Those that fix a left prefix: `a`, `a` and `b`, or all three. It works like a phone book sorted by last name and then first name: I can find a last name, but not everybody with one first name. With `a` and `c`, it seeks on `a` and filters on `c`. With a range on `a`, `b` no longer narrows the scan. Since PostgreSQL 18 there is a skip scan that can work without `a` when it has few distinct values, but I wouldn't design for it."

**Q: "A query is slow and the index isn't being used. Walk me through it."**

> "First I separate 'can't' from 'doesn't want to'. I look at the plan and, in a test session, switch off sequential scans. If it still doesn't use the index, the index doesn't match: a function or a cast on the column, a leading wildcard, or the wrong first column. If it does use it now, the planner estimated that the scan is cheaper. Then I compare estimated and actual rows. If the query returns a big part of the table, the planner is right. If the estimate is wrong, I run `ANALYZE` or improve the statistics."

**Q: "You added an index and writes became slower than expected. Why?"**

> "Every insert has one more index to maintain. But for updates there is a bigger effect in PostgreSQL. If no indexed column changes and the page has room, an update is heap-only and touches no index at all. If my new index contains a column that changes often, like a status or `updated_at`, those updates stop being heap-only, and now each one writes to every index of the table. I'd compare `n_tup_hot_upd` with `n_tup_upd` before and after."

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
12. `CREATE INDEX CONCURRENTLY` failed during a deployment. What is left behind, how do you find it, and what do you do?
13. When do you put a column in `INCLUDE` instead of the index key?
14. An index has `idx_scan = 0`. What do you check before dropping it?
15. Deleting one row from `merchants` takes 200 ms, and the plan shows a fast index scan. Where is the time?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Write amplification (each insert, and each non-HOT update, writes to every index and to the WAL), storage and the memory its pages occupy, more plans for the planner to compare and possibly get wrong, and more work for vacuum. (§1.3)

**2.** Not efficiently. The entries are sorted by `a` first, so the rows with `b = 1` are spread over the whole index and there is no place to seek to. Exception: since PostgreSQL 18 a skip scan can do one seek per value of `a`, which pays off when `a` has few distinct values. (§3.2, §3.4)

**3.** After an equality, the remaining entries are still sorted by the next column, so the next condition can narrow the block further. After a range, they are a mix of many values, each with its own small sorted group, so later columns can only be checked entry by entry. (§3.3)

**4.** BRIN is better on a very large table whose rows are stored in the order of the column, for example an append-only log by `created_at`: it is thousands of times smaller and almost free on writes. It is useless when the physical order is random (`correlation` near 0), because every group of pages then covers the whole range, and for fetching single rows. (§2.7)

**5.** A scan that returns the values from the index entries without reading the table. The index doesn't know whether a row version is visible to your snapshot, so PostgreSQL checks the visibility map. For a page not marked all-visible, it must read the heap page. The plan counts these as `Heap Fetches`, and `VACUUM` brings them down. (§4.3)

**6.** The index is sorted by the timestamp, not by the result of the function, so there is nothing to seek to. `WHERE created_at >= X AND created_at < X + interval '1 day'`, with X as a timestamp in the right time zone. (§5.2)

**7.** It takes a `SHARE` lock: reads continue, but all inserts, updates and deletes wait until the build has finished. On a large table that is minutes of blocked writes. While it waits for its own lock, new writers already queue behind it. Use `CREATE INDEX CONCURRENTLY`. (§4.7)

**8.** The condition matches a large part of the table; the table is so small that reading it is cheaper; the rows are scattered so widely that random heap reads cost more than one sequential pass. (§5.3)

**9.** All entries of the merchant are together, sorted by time. The database seeks to the end of that block, reads 20 entries backwards and stops. It neither sorts nor reads the other rows, so the total number doesn't matter. (§3.5)

**10.** An update where no indexed column changed and the new version fits on the same page. The indexes are not touched. If you add an index on a column that the updates change, they are no longer HOT: each one now writes an entry into *every* index of the table. (§4.8)

**11.** The second waits until the first transaction ends. If the first commits, the second gets `23505 unique_violation` (or zero rows with `ON CONFLICT DO NOTHING`). If the first rolls back, the second succeeds. (§3.6)

**12.** An index marked `INVALID`. Queries don't use it, but writes may still maintain it. Find it with `SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;`, check that no build is running, find the cause (duplicates, timeout, deadlock), run `DROP INDEX CONCURRENTLY`, then build again. `IF NOT EXISTS` would skip the rebuild, because the name already exists. (§4.7)

**13.** When the query only returns the column and never filters or sorts by it, and you want an index-only scan. Also when a unique index must carry an extra column without making it part of the unique rule. (§4.2)

**14.** Since when the statistics count (`stats_reset`), whether a replica uses it, whether it enforces a unique constraint, and whether it supports a foreign key with rare deletes. Then save the definition and drop it concurrently. (§4.11)

**15.** In the foreign-key check. PostgreSQL must verify that no child row refers to the merchant, and without an index on the referencing column that is a sequential scan of the child table. It is visible in `EXPLAIN ANALYZE` as `Trigger for constraint …: time=…`. Index the foreign-key column. (§4.9)

</details>

**Tomorrow: `EXPLAIN ANALYZE` — the interviewer named this one by name.**
