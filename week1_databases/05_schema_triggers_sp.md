# Day 5 — Normalization, Constraints, Triggers, Stored Procedures

> **Triggers were marked with a red ✗ on your scorecard** — the only outright failure marked in the checklist row. Normalization, FK, and SP were marked as covered. Today closes the red item and solidifies the rest.

**What this chapter gives you.** One question runs through all of it: *who guarantees that the data is correct?* The answer comes in four layers, from the cheapest to the most powerful:

1. **The shape of the tables** (§1, §2). A good shape makes some wrong states impossible to write down.
2. **Constraints** (§3, §3b). Rules you declare and the database checks on every write.
3. **Triggers** (§4). Code the database runs on every write, for rules a constraint can't express.
4. **Functions and procedures** (§5). Code you call explicitly, next to the data.

All SQL here is PostgreSQL. Everything runs on version 15 or later unless a line says otherwise; the current release is PostgreSQL 19 (November 2026). The outputs shown are the expected output of `psql`, the PostgreSQL command-line client. Column widths and timestamps will differ on your machine.

To try the examples, start the container of §7. The sections reuse table names such as `customers` and `orders`, so give each section its own schema (a namespace for tables) before you paste its code: `CREATE SCHEMA s3; SET search_path = s3, public;`.

---

## 1. Normalization — the forms that matter

### 1.1 The problem: one fact, many copies

A spare-parts shop starts with a spreadsheet and imports it as one table. The key is the order number.

| order_no | ordered_at | customer_email | customer_name | customer_city | items |
|---|---|---|---|---|---|
| 100 | 2026-03-01 | ops@acme.example | Acme | Bogotá | P31 Pump ×2 at 90.00, D45 Detector ×5 at 40.00 |
| 101 | 2026-03-02 | ops@acme.example | Acme | Bogotá | D45 Detector ×1 at 40.00 |
| 102 | 2026-03-02 | lab@alpine.example | Alpine | Bern | P31 Pump ×1 at 95.00 |

Four things go wrong, and each has a name.

- **Update anomaly.** Acme moves to Medellín. Two rows must change. If a bug or a crash changes only one, the database says Acme is in two cities, and nothing in it tells you which is true.
- **Insertion anomaly.** You want to add a new product to the catalogue. There is no place for it until somebody orders it.
- **Deletion anomaly.** You delete order 102. Alpine's name and city disappear with it.
- **Unqueryable values.** "How many detectors did we sell?" needs text parsing, because the answer is hidden inside a string.

The first three come from **redundancy**: the same fact is stored in several rows. **Normalization** is the method that removes it. You split the table until **each fact is stored exactly once**, in a way that lets you rebuild the original rows with joins.

### 1.2 The tool: functional dependencies

To split a table correctly you need to know which column decides which. A **functional dependency**, written `X → Y`, says: *if two rows have the same X, they must have the same Y*. In the shop:

```text
order_no          → ordered_at, customer_email
customer_email    → customer_name, customer_city
sku               → product_name
(order_no, sku)   → quantity, unit_price
```

A **SKU** (stock keeping unit) is the shop's code for one product, such as `P31`.

Three rules about dependencies save you from wrong designs:

- **They come from the business, not from the data.** In the three rows above, city determines customer. That is a coincidence of a small sample. Ask the domain expert: "can two customers be in the same city?"
- **The left side is called the determinant.** Normalization is mostly the question "is this determinant a key?"
- **Look at the price.** `unit_price` depends on `(order_no, sku)`, not on `sku`. The pump was sold at 90.00 in order 100 and at 95.00 in order 102. The price *at the time of sale* is a fact about the order line.

A **candidate key** is a minimal set of columns that identifies a row. A table can have several; you choose one as the **primary key**. A column that belongs to some candidate key is called a **prime** column. We need that word once, in §1.6.

### 1.3 1NF — atomic values

**First normal form:** each column holds a single value, there are no repeating groups, and each row is unique.

❌ `phone_numbers = "555-1234, 555-5678"`
✅ A `phones` table with one row per number.

"Single value" means *single for your use of it*. A full address in one text column is fine if you only print it. It is not atomic if you filter by postal code.

Step one on our table: one row per order line. The key becomes `(order_no, sku)`.

| order_no | sku | ordered_at | customer_email | customer_name | customer_city | product_name | quantity | unit_price |
|---|---|---|---|---|---|---|---|---|
| 100 | P31 | 2026-03-01 | ops@acme.example | Acme | Bogotá | Pump | 2 | 90.00 |
| 100 | D45 | 2026-03-01 | ops@acme.example | Acme | Bogotá | Detector | 5 | 40.00 |
| 101 | D45 | 2026-03-02 | ops@acme.example | Acme | Bogotá | Detector | 1 | 40.00 |
| 102 | P31 | 2026-03-02 | lab@alpine.example | Alpine | Bern | Pump | 1 | 95.00 |

We can now sum quantities. But the redundancy got *worse*: Acme's city is stored three times. 1NF makes data queryable. The next forms remove the copies.

> **Nuance worth raising:** Postgres arrays and `jsonb` technically violate 1NF. That's often a deliberate, correct choice. Say so — it shows you treat normalization as a tool rather than a religion.

When is it correct? When the application always reads and writes the list as a whole, and no other table must refer to its elements: tags on an article, the raw body of a webhook. When it is wrong: `order.product_ids int[]`. A foreign key can't point from an array element to `products`, so the database can't stop an order from containing product 999.

### 1.4 2NF — no partial dependencies

**Second normal form:** 1NF, and every non-key column depends on the *whole* of each candidate key, never on part of one.

So it only has work to do when a table has a **composite** key, that is, a key of two or more columns. If every candidate key is a single column, "part of the key" doesn't exist and a 1NF table is already in 2NF. A warning about surrogate keys: adding `id bigint PRIMARY KEY` to `order_items` does not cure a partial dependency. `(order_id, product_id)` is still a candidate key, and the redundancy is still there.

❌ `order_items (order_id, product_id, quantity, product_name)` — `product_name` depends only on `product_id`.
✅ Move `product_name` to `products`.

In our table the key is `(order_no, sku)`. Compare it with the dependency list:

| Column | Depends on | Whole key? |
|---|---|---|
| quantity, unit_price | (order_no, sku) | ✅ stays |
| product_name | sku only | ❌ partial, move out |
| ordered_at, customer_email, customer_name, customer_city | order_no only | ❌ partial, move out |

Each partial determinant becomes the key of its own table. Step two gives three tables:

**products**

| sku | product_name |
|---|---|
| P31 | Pump |
| D45 | Detector |

**orders**

| order_no | ordered_at | customer_email | customer_name | customer_city |
|---|---|---|---|---|
| 100 | 2026-03-01 | ops@acme.example | Acme | Bogotá |
| 101 | 2026-03-02 | ops@acme.example | Acme | Bogotá |
| 102 | 2026-03-02 | lab@alpine.example | Alpine | Bern |

**order_items**

| order_no | sku | quantity | unit_price |
|---|---|---|---|
| 100 | P31 | 2 | 90.00 |
| 100 | D45 | 5 | 40.00 |
| 101 | D45 | 1 | 40.00 |
| 102 | P31 | 1 | 95.00 |

Products can now exist without orders, so the insertion anomaly is gone. But Acme's city is still stored twice, in `orders`.

### 1.5 3NF — no transitive dependencies

**Third normal form:** 2NF, and no non-key column depends on another non-key column.

❌ `employees (id, name, dept_id, dept_name)` — `dept_name` depends on `dept_id`, not on `id`.
✅ Move `dept_name` to `departments`.

It is called *transitive* because the dependency passes through a middle column:

```text
order_no → customer_email → customer_city
           (not a key of orders)
```

Step three moves the customer's own facts to a `customers` table. This is the final design, with types and constraints:

```sql
CREATE TABLE customers (
  email text PRIMARY KEY,
  name  text NOT NULL,
  city  text NOT NULL
);

CREATE TABLE products (
  sku  text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE orders (
  order_no       bigint PRIMARY KEY,
  ordered_at     date NOT NULL,
  customer_email text NOT NULL REFERENCES customers (email)
);

CREATE TABLE order_items (
  order_no   bigint NOT NULL REFERENCES orders (order_no),
  sku        text   NOT NULL REFERENCES products (sku),
  quantity   int    NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (order_no, sku)
);
```

`REFERENCES` declares a foreign key: the value must exist in the other table (§3). `CHECK` is a condition every row must meet.

Go back to the anomalies. Acme moves: one row changes in `customers`. A new product: one row in `products`. Order 102 is deleted: Alpine stays. And nothing was lost, because this query gives back the four rows of step one:

```sql
SELECT i.order_no, i.sku, o.ordered_at, c.email, c.name, c.city,
       p.name AS product_name, i.quantity, i.unit_price
FROM order_items i
JOIN orders    o ON o.order_no = i.order_no
JOIN customers c ON c.email    = o.customer_email
JOIN products  p ON p.sku      = i.sku;
```

A split with that property is called a **lossless decomposition**. It holds when the column you join on is a key of one of the two sides. A split on something that isn't a key goes wrong: cut step one into `(order_no, customer_city)` and `(customer_city, sku)`, join them on city, and you get five rows instead of four. The extra one says order 101 contained a pump.

**Doing the split on existing data.** `INSERT INTO customers SELECT DISTINCT customer_email, customer_name, customer_city FROM old_table;` creates one row per customer. If it fails with `duplicate key value violates unique constraint "customers_pkey"`, the old table already contradicts itself: the same email has two cities. Find the conflicts before you decide which value is right:

```sql
SELECT customer_email, array_agg(DISTINCT customer_city)
FROM old_table
GROUP BY customer_email
HAVING count(DISTINCT customer_city) > 1;
```

`array_agg` collects the different cities into one array, and `HAVING` keeps only the customers with more than one.

**Mnemonic:** *"Every non-key attribute must depend on the key, the whole key, and nothing but the key — so help me Codd."* "The key" is 1NF, "the whole key" is 2NF, "nothing but the key" is 3NF. Edgar Codd invented the relational model.

### 1.6 BCNF — the strict version of 3NF

**Boyce–Codd normal form:** in every dependency `X → Y` (where Y is not already part of X), the determinant X must be a key, or contain one.

3NF has a small exception: it accepts `X → Y` when Y is a *prime* column (part of some candidate key). BCNF removes the exception. The difference appears only when candidate keys overlap.

A payment company assigns account managers to merchants, with two rules:

- For each product, a merchant has one manager: `(merchant, product) → manager`.
- Each manager handles only one product: `manager → product`.

| merchant | product | manager |
|---|---|---|
| Acme | terminals | Rosa |
| Alpine | terminals | Rosa |
| Acme | e-commerce | Tim |

The candidate keys are `(merchant, product)` and `(merchant, manager)`. The table is in 3NF, because `product` is prime. Yet "Rosa handles terminals" is stored twice, and changing one copy creates a contradiction. `manager` is a determinant but not a key, so the table is not in BCNF.

The textbook fix is `managers (manager, product)` plus `merchant_managers (merchant, manager)`. It has a cost: no key can now enforce "one manager per merchant and product", because `product` lives in another table. A practical design keeps `product` and lets a composite foreign key check it:

```sql
CREATE TABLE managers (
  manager text PRIMARY KEY,
  product text NOT NULL,
  UNIQUE (manager, product)              -- so the pair can be referenced
);

CREATE TABLE merchant_managers (
  merchant text NOT NULL,
  product  text NOT NULL,
  manager  text NOT NULL,
  PRIMARY KEY (merchant, product),       -- rule 1
  FOREIGN KEY (manager, product)         -- rule 2: the copy can't disagree
    REFERENCES managers (manager, product)
);
```

`product` is still redundant here, but the database refuses any copy that disagrees. §3b uses the same technique for tenant isolation.

### 1.7 Beyond

- **4NF** concerns *multi-valued dependencies*: two independent lists about the same thing in one table. `technician (name, skill, language)` must store every combination of skill and language, although the two have nothing to do with each other. Fix: `technician_skills` and `technician_languages`.
- **5NF** concerns *join dependencies*: tables that can only be split without loss into three or more parts.

**Know the names, admit you rarely go past 3NF/BCNF in practice.** That honesty reads better than pretending.

### 1.8 The section in one minute

The goal: **eliminate redundancy so that each fact is stored exactly once.** Redundancy is what causes update anomalies — the same fact recorded in two places, one gets updated, they disagree, and now your data lies.

| Form | Rule | Smell | Fix |
|---|---|---|---|
| 1NF | One value per column | Comma-separated lists, `phone1`, `phone2` | Child table |
| 2NF | No dependency on *part* of a composite key | `product_name` in `order_items` | Move to the table of that part |
| 3NF | No dependency between non-key columns | `customer_city` in `orders` | Move to the table of the determinant |
| BCNF | Every determinant is a key | Overlapping candidate keys | Split, or guard the copy with a composite FK |

Method: list the dependencies with the domain expert, give each determinant its own table, check that joins rebuild the original.

---

## 2. Denormalization — and when it's correct

### 2.1 The problem: correct but slow

The order list page shows the total of each order. The normalized schema computes it:

```sql
SELECT o.order_no, sum(i.quantity * i.unit_price) AS total
FROM orders o JOIN order_items i ON i.order_no = o.order_no
GROUP BY o.order_no;
```

With an index on `order_items (order_no)` and 20 orders per page this takes milliseconds. Keep it. Now suppose the page must *sort all orders of a customer by total*, and a customer has 300,000 orders. The database must compute 300,000 sums to show 20 rows, because no index can contain a value that isn't stored.

Storing `orders.total` solves it: one index on `(customer_email, total)` and the page reads 20 entries. That is **denormalization**: storing a value that could be derived, on purpose, for a measured benefit. The price is that the redundancy of §1 is back. Somebody must now keep `total` equal to the sum of its lines, on every insert, update and delete, forever.

> 🎯 **The senior answer to "how far do you normalize?":** "I normalize to 3NF by default, because that's where you stop having update anomalies and it costs almost nothing. Then I denormalize deliberately, in specific places, when I have measured evidence that a join is the bottleneck — and I only do it if I have a reliable way to keep the duplicate in sync. Denormalization without a sync mechanism is just a bug with extra steps."

### 2.2 Legitimate reasons to denormalize

- **Read-heavy analytics** — star schemas are denormalized on purpose. A *star schema* has one large **fact table** (one row per sale: amounts and ids) surrounded by a few wide **dimension tables** (customer, product, date) whose descriptive columns are deliberately repeated. Reports then need one join per dimension. It is safe because one loading job writes the tables; users never edit them.
- **Immutable historical snapshots** — an invoice must store the price *at time of sale*, not join to today's price. This isn't really denormalization; it's a different fact. The same is true for the delivery address on a shipped order.
- **Counter caches** — `post.comment_count`, maintained by trigger, to avoid `COUNT(*)` on every page load. Built in §4.
- **Cross-service boundaries** — a service caching another service's data to avoid a synchronous call. The shipping service keeps a copy of customer names, fed by events, so that it still works when the customer service is down.

### 2.3 Choosing the mechanism that keeps the copy correct

| Mechanism | How it works | Copy is stale for | Choose it when |
|---|---|---|---|
| **Generated column** | The database computes it from other columns of the *same row* | never | `line_total = quantity * unit_price` |
| **Same transaction, in the application** | The code that changes a line also updates the total | never, if *every* code path does it | One service owns all writes |
| **Trigger** (§4) | The database updates the copy on every write | never | Several writers, simple arithmetic |
| **Materialized view** | A stored query result, recomputed on command (`week1_databases/06_scaling.md` §6) | until the next refresh | Reports, dashboards |
| **Event consumer** | Another process applies change events | seconds, usually | The copy lives in another service |

A generated column looks like this:

```sql
ALTER TABLE order_items
  ADD COLUMN line_total numeric(14,2) GENERATED ALWAYS AS (quantity * unit_price) STORED;
```

`STORED` writes the value to disk, so it can be indexed. PostgreSQL 18 added `VIRTUAL` (computed at read time, and the default since then), so always write the word you mean. An attempt to set the column by hand fails. Adding a `STORED` column rewrites the whole table under an exclusive lock, so on a large live table use the method of `week1_databases/06_scaling.md` §7 instead.

### 2.4 Trust, but reconcile

Even a good mechanism fails one day: a script disables a trigger, an event is lost. So every denormalized value gets a scheduled query that compares the copy with the source:

```sql
SELECT o.order_no, o.total AS stored, s.actual
FROM orders o
JOIN (SELECT order_no, sum(quantity * unit_price) AS actual
      FROM order_items GROUP BY order_no) s ON s.order_no = o.order_no
WHERE o.total IS DISTINCT FROM s.actual;
```

`IS DISTINCT FROM` is a comparison that treats NULL as an ordinary value, so an order with a NULL total is also reported (plain `<>` would skip it). The query must return zero rows; alert when it doesn't.

⚠️ Before you denormalize, check the cheaper fixes: a missing index, an N+1 query, stale statistics (`week1_databases/04_explain_analyze.md` §5). Most "joins are slow" complaints end there.

---

## 3. Keys and constraints

### 3.1 Why rules belong in the database

Your API validates that a balance is never negative. Then someone fixes data by hand in `psql`, a colleague writes a one-off script, a second service gets write access, and two requests arrive in the same millisecond. None of them passes through your validation, or both pass at once.

A **constraint** is a rule stored in the schema. PostgreSQL checks it on every write, whoever writes. If a row breaks it, the statement fails and the transaction must be rolled back. So the rule is true for all committed data, including the data written before you joined the company.

| Constraint | Purpose |
|---|---|
| `PRIMARY KEY` | Unique + NOT NULL. One per table. |
| `UNIQUE` | Unique, but allows NULLs (and in standard SQL, *multiple* NULLs — since NULL ≠ NULL). Postgres 15+: `UNIQUE NULLS NOT DISTINCT` treats NULLs as equal |
| `FOREIGN KEY` | Referential integrity: the referenced row must exist |
| `CHECK` | Row-level predicate: `CHECK (balance >= 0)` |
| `NOT NULL` | Presence |
| `EXCLUDE` | Postgres-specific generalisation of UNIQUE: no two rows may *conflict*, for a definition of conflict that you choose (§3.3) |

### 3.2 See each one refuse a write

```sql
CREATE TABLE accounts (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_email   text   NOT NULL UNIQUE,
  parent_id     bigint REFERENCES accounts (id),
  balance_minor bigint NOT NULL DEFAULT 0 CHECK (balance_minor >= 0)
);
INSERT INTO accounts (owner_email, balance_minor) VALUES ('ana@example.com', 5000);
```

`GENERATED ALWAYS AS IDENTITY` makes PostgreSQL assign increasing numbers. It is the SQL-standard replacement for `bigserial`, and it also refuses hand-written ids, which would later collide with generated ones. `balance_minor` holds money in the smallest unit (5000 = CHF 50.00), which avoids rounding errors.

| Statement | Error message | SQLSTATE |
|---|---|---|
| `INSERT INTO accounts (owner_email) VALUES (NULL);` | `null value in column "owner_email" of relation "accounts" violates not-null constraint` | 23502 |
| `INSERT INTO accounts (owner_email) VALUES ('ana@example.com');` | `duplicate key value violates unique constraint "accounts_owner_email_key"` | 23505 |
| `INSERT INTO accounts (owner_email, parent_id) VALUES ('b@example.com', 99);` | `insert or update on table "accounts" violates foreign key constraint "accounts_parent_id_fkey"` | 23503 |
| `UPDATE accounts SET balance_minor = balance_minor - 6000 WHERE id = 1;` | `new row for relation "accounts" violates check constraint "accounts_balance_minor_check"` | 23514 |

**SQLSTATE** is a five-character error code that is part of the SQL standard. Program against the code, not the message text: messages are translated and can change. Class `23` is "integrity constraint violation". In `psycopg` these are exceptions such as `psycopg.errors.UniqueViolation`; Django turns the whole class into `IntegrityError`.

If you don't name a constraint, PostgreSQL builds a name from the table and the column, as above. For rules you will handle in code, choose the name yourself: `CONSTRAINT balance_not_negative CHECK (balance_minor >= 0)`.

⚠️ **Three limits people discover late:**

- **A `CHECK` that evaluates to NULL passes.** `CHECK (discount < price)` accepts a row whose `discount` is NULL, because `NULL < 10` is unknown, not false. Add `NOT NULL` if the value is required.
- **A `CHECK` sees one row only.** It can't contain a subquery, so "the sum over all rows" is out of reach. That needs `EXCLUDE`, a trigger (§3.8) or a stronger isolation level.
- **`UNIQUE (company_id, serial_number)` allows many rows with a NULL serial.** That is usually what you want for optional values. If not, use `NULLS NOT DISTINCT`.

### 3.3 `EXCLUDE`: when "equal" isn't the right conflict

A room must not have two bookings that *overlap*. `UNIQUE (room_id, starts_at)` doesn't help: 10:00–12:00 and 11:00–13:00 start at different times.

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;   -- lets a GiST index handle "=" on plain types

CREATE TABLE bookings (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id int       NOT NULL,
  during  tstzrange NOT NULL,                -- one value: a range of timestamps
  EXCLUDE USING gist (room_id WITH =, during WITH &&)
);

INSERT INTO bookings (room_id, during) VALUES (1, '[2026-03-01 10:00+01, 2026-03-01 12:00+01)');
INSERT INTO bookings (room_id, during) VALUES (1, '[2026-03-01 11:00+01, 2026-03-01 13:00+01)');
```

```text
INSERT 0 1
ERROR:  conflicting key value violates exclusion constraint "bookings_room_id_during_excl"
```

Read the constraint as: *reject a new row if some existing row has an equal `room_id` **and** an overlapping `during`*. `&&` is the "overlaps" operator. `[` includes the start and `)` excludes the end, so a booking from 12:00 is allowed. GiST is an index type that can search for overlaps (`week1_databases/03_indexes.md` §2). The SQLSTATE is 23P01.

### 3.4 Natural vs surrogate keys

- **Natural** — a real-world identifier (email, ISBN, tax ID). Meaningful, but they change, and people lie about them being unique.
- **Surrogate** — a synthetic `bigserial`/UUID. Stable and meaningless, which is the point.

In §1 the key of `customers` was the email. When a customer changes their address, every order that references it must change too. With a surrogate key, one column of one row changes and no reference moves.

**Practical stance:** surrogate PK for stability, plus a `UNIQUE` constraint on the natural key for correctness. Best of both. The second half matters: with only a surrogate key, nothing stops you from inserting the same customer twice under two ids.

```sql
CREATE TABLE customers (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name  text NOT NULL
);
```

### 3.5 Which surrogate: bigint or UUID?

| | `bigint` identity | UUIDv4 | UUIDv7 |
|---|---|---|---|
| Size | 8 bytes | 16 bytes | 16 bytes |
| Who can create it | The database | Anyone, without coordination | Anyone, without coordination |
| Order | Increasing | Random | Increasing with time (first 48 bits are a millisecond timestamp) |
| Reveals | How many rows you have (`/invoices/1042`) | Nothing | When the row was created |

**UUIDv4 vs bigserial** — a good detail to have: random UUIDs cause B-tree index fragmentation and poor cache locality because inserts land at random points in the index. `UUIDv7` (time-ordered) fixes this and is the modern recommendation when you need globally-unique IDs generated client-side — and Postgres 18 can generate them itself with `uuidv7()`.

Here is the mechanism. A B-tree keeps its entries sorted in 8 KB pages. Increasing keys always go to the *last* page, which is in memory because you just used it. A random key goes to a random page. If the index is 20 GB and memory holds 4 GB of it, about four of five inserts must first read a page from disk. Random inserts also split pages that then stay partly empty, so the index is larger. UUIDv7 puts new keys at the right-hand end again.

Generating ids in the client is useful for idempotent retries (the client sends the same id twice) and for sharding, where no single sequence exists (`week1_databases/06_scaling.md` §5). In Python, `uuid.uuid7()` is in the standard library since 3.14.

### 3.6 FK referential actions

A foreign key also decides what happens to the children when the parent goes away:

```sql
FOREIGN KEY (customer_id) REFERENCES customers(id)
  ON DELETE RESTRICT     -- refuse the delete (default is NO ACTION, similar but deferrable)
  ON DELETE CASCADE      -- delete the children too
  ON DELETE SET NULL     -- orphan them
  ON UPDATE CASCADE
```

This block is a menu: a real constraint has at most one `ON DELETE` and one `ON UPDATE` clause.

| Action | Deleting a customer with 3 orders | Good for |
|---|---|---|
| `NO ACTION` (default) | Error, checked at the end of the statement, or at commit if the constraint is deferred | The general case |
| `RESTRICT` | Error, checked immediately; can't be deferred | Accounting, audit |
| `CASCADE` | The 3 orders are deleted, then *their* children, and so on | Parts with no life of their own: lines of a draft order |
| `SET NULL` | The orders stay, `customer_id` becomes NULL (the column must allow it) | Optional links: "assigned to" |
| `SET DEFAULT` | The column gets its default value, which must exist as a parent | Rare |

`ON UPDATE CASCADE` copies a changed key value to the children. With surrogate keys you never need it, because the key never changes.

> **`ON DELETE CASCADE` deserves a warning.** It's convenient and it's how people accidentally delete half their database. On anything financial or audit-relevant I'd use `RESTRICT` and require an explicit, deliberate cleanup — you want the delete to fail loudly rather than silently take 400,000 rows with it.

`psql` makes the danger visible, or rather invisible: a cascading `DELETE FROM customers WHERE id = 7;` prints `DELETE 1`, however many children disappeared. Note that Django's `on_delete=models.CASCADE` is implemented in Python by Django itself. It does not create `ON DELETE CASCADE` in the database, so a raw SQL delete behaves differently from `customer.delete()`. Since Django 6.1, `on_delete=models.DB_CASCADE` does create the database clause; it is faster, and no `pre_delete` or `post_delete` signals are sent.

**Index your foreign keys.** Postgres indexes primary keys (the referenced side) but **not** the referencing column — it leaves that choice to you, because not every child column is queried and every index costs writes. An unindexed FK makes both the join and the parent-side `DELETE` slow (Day 3, §4). The arithmetic: for *each* deleted customer, the database must ask "is there an order with this `customer_id`?". Without an index, that is a full scan of `orders`. Deleting 1,000 customers means 1,000 full scans. The index is one line: `CREATE INDEX ON orders (customer_id);`. Django creates it for you; plain SQL does not.

### 3.7 When a constraint is checked

There are three moments:

| Kind | Checked |
|---|---|
| `CHECK`, `NOT NULL`, and an ordinary `UNIQUE` or `PRIMARY KEY` | As each row is written |
| Foreign keys (default) | At the end of each statement |
| A constraint declared `DEFERRABLE INITIALLY DEFERRED` | At `COMMIT` |

The first line has a surprising consequence. This statement ends in a valid state, and still fails:

```sql
CREATE TABLE playlist (position int PRIMARY KEY, song text);
INSERT INTO playlist VALUES (1, 'a'), (2, 'b'), (3, 'c');
UPDATE playlist SET position = position + 1;
```

```text
ERROR:  duplicate key value violates unique constraint "playlist_pkey"
DETAIL:  Key ("position")=(2) already exists.
```

Row 1 becomes 2 while the old 2 is still there. Declaring the key `PRIMARY KEY DEFERRABLE` moves the check to the end of the statement, and the update works. The price: checks are slower, `ON CONFLICT` can't use a deferrable constraint, and foreign keys can't reference it.

### 3.8 Deferred constraints and constraint triggers

Normally a constraint is checked **at the end of each statement** or earlier. Some invariants are only true at the end of a *group* of statements — the classic one in a ledger: *the postings of a journal entry sum to zero*. (In double-entry bookkeeping every movement of money is written twice: a debit on one account and an equal credit on another. One movement is a *journal entry*, its lines are *postings*.) After inserting the debit posting the entry is unbalanced; after inserting the credit it's balanced. Checking per statement would reject every valid entry.

Start with the tables:

```sql
CREATE TABLE journal_entries (
  id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL
);
CREATE TABLE postings (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id     bigint  NOT NULL,
  account      text    NOT NULL,
  amount_minor bigint  NOT NULL CHECK (amount_minor <> 0),   -- debit > 0, credit < 0
  currency     char(3) NOT NULL
);
CREATE INDEX ON postings (entry_id);
```

Two tools solve it:

```sql
-- 1. Deferrable constraints: checked at COMMIT instead of per statement
ALTER TABLE postings ADD CONSTRAINT fk_entry FOREIGN KEY (entry_id) REFERENCES journal_entries(id)
  DEFERRABLE INITIALLY DEFERRED;          -- (UNIQUE, PRIMARY KEY, FK and EXCLUDE can be deferrable; CHECK and NOT NULL cannot)

-- 2. Constraint triggers: a trigger that fires at COMMIT — for invariants no declarative constraint can express
CREATE FUNCTION assert_entry_balanced() RETURNS trigger AS $$
DECLARE
  bad record;                                      -- will hold one offending (entry, currency)
BEGIN
  SELECT entry_id, currency, sum(amount_minor) AS total
    INTO bad
    FROM postings
   WHERE entry_id IN (NEW.entry_id, OLD.entry_id)  -- NEW is empty on DELETE, OLD on INSERT
   GROUP BY entry_id, currency                     -- 100 CHF and -100 EUR is not balanced
  HAVING sum(amount_minor) <> 0
   LIMIT 1;

  IF FOUND THEN                                    -- the query returned a row
    RAISE EXCEPTION 'journal entry % does not balance: % off by %',
      bad.entry_id, bad.currency, bad.total
      USING ERRCODE = 'check_violation';           -- SQLSTATE 23514, like a failed CHECK
  END IF;
  RETURN NULL;                                     -- ignored for AFTER triggers
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER postings_balanced
  AFTER INSERT OR UPDATE OR DELETE ON postings
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_entry_balanced();
```

What the keywords mean:

- `DEFERRABLE` allows the check to be postponed. `INITIALLY DEFERRED` postpones it by default. With `INITIALLY IMMEDIATE` you ask for it per transaction: `SET CONSTRAINTS ALL DEFERRED;`.
- The body between `$$` marks is PL/pgSQL, PostgreSQL's procedural language. §4 and §5 explain it line by line. `NEW` and `OLD` are the row after and before the change.
- A `CONSTRAINT TRIGGER` is always `AFTER … FOR EACH ROW`. The trigger event is put in a queue at the write, and the function runs at commit, when it can see all postings of the transaction.

Now try it:

```sql
BEGIN;
INSERT INTO journal_entries (kind) VALUES ('capture');                               -- id 1
INSERT INTO postings (entry_id, account, amount_minor, currency) VALUES (1, 'cash', 10000, 'CHF');
INSERT INTO postings (entry_id, account, amount_minor, currency) VALUES (1, 'merchant', -10000, 'CHF');
COMMIT;

BEGIN;
INSERT INTO journal_entries (kind) VALUES ('capture');                               -- id 2
INSERT INTO postings (entry_id, account, amount_minor, currency) VALUES (2, 'cash', 10000, 'CHF');
COMMIT;
```

```text
BEGIN
INSERT 0 1
INSERT 0 1
INSERT 0 1
COMMIT
BEGIN
INSERT 0 1
INSERT 0 1
ERROR:  journal entry 2 does not balance: CHF off by 10000
CONTEXT:  PL/pgSQL function assert_entry_balanced() line 14 at RAISE
```

The first transaction succeeds, while the one that inserts only the debit fails **at COMMIT** with the exception — and the whole transaction rolls back, so `SELECT count(*) FROM journal_entries;` returns 1. In application code this means that `commit()` itself can raise. Put it inside your `try` block.

To see the error earlier, run `SET CONSTRAINTS ALL IMMEDIATE;` before the commit. It runs the queued checks at that point.

This is the deepest form of "the database guarantees the invariant": no ordinary code path, present or future, can commit unbalanced books. (It's the idea of the `lab/01_PROOFS.md` schema; drill D1.6 has you break it on purpose.) Be precise about what remains: `TRUNCATE` doesn't fire row triggers, and the table owner can disable a trigger. So in production the application's database role should not own the ledger tables. Many ledgers go further and make postings append-only: `REVOKE UPDATE, DELETE, TRUNCATE ON postings FROM app_role;`, with corrections written as new, opposite entries.

The cost is one small query per posting at commit, which is why the index on `entry_id` is there.

### 3.9 Constraints beat "check, then insert"

This looks correct and isn't:

```python
if not Reservation.objects.filter(slot=slot).exists():      # two requests can both see "free"…
    Reservation.objects.create(slot=slot)                   # …and both insert
```

```text
time   request A                      request B
 1     SELECT … → no reservation
 2                                    SELECT … → no reservation
 3     INSERT reservation (slot 7)
 4                                    INSERT reservation (slot 7)
       → two reservations for slot 7
```

Wrapping it in a transaction doesn't help at the default isolation level: B's `SELECT` can't see A's uncommitted row. Validation in the application can't protect against a concurrent request that validates at the same moment. The constraint can, because the unique index arbitrates:

```sql
CREATE UNIQUE INDEX one_reservation_per_slot ON reservations (slot_id);
```

Now one insert wins. The second one finds A's entry in the index, *waits* until A commits, and then raises a unique violation (if A rolls back, B succeeds). Your code turns the error into "that slot was just taken":

```python
from django.db import IntegrityError, transaction


class SlotTaken(Exception):
    """Another request reserved the slot first."""


def reserve(slot_id: int, customer_id: int) -> Reservation:
    try:
        with transaction.atomic():          # a savepoint if we are already in a transaction
            return Reservation.objects.create(slot_id=slot_id, customer_id=customer_id)
    except IntegrityError as exc:
        raise SlotTaken(slot_id) from exc   # the API layer maps this to HTTP 409 Conflict
```

`Reservation` is your Django model. The inner `atomic()` matters: after an error, PostgreSQL refuses every further statement in the transaction (`current transaction is aborted`). The savepoint limits the damage to this one insert. A real handler would also check *which* constraint failed, because a missing customer raises `IntegrityError` too.

Cancelled reservations usually free the slot. A **partial** unique index says exactly that: `CREATE UNIQUE INDEX … ON reservations (slot_id) WHERE status <> 'cancelled';`.

Keep the application check for the friendly message; rely on the constraint for the truth.

### 3.10 The section in one minute

- Constraints hold for every writer and under concurrency. Application validation gives good messages, not guarantees.
- Surrogate primary key plus `UNIQUE` on the natural key. `bigint` inside one database; UUIDv7 when ids are created by clients or across databases.
- `RESTRICT`/`NO ACTION` by default, `CASCADE` only for parts that can't exist alone. Index the referencing column.
- `CHECK` and `NOT NULL` see one row. Uniqueness, overlap and existence have their own constraints. "The sum over several rows" needs a **deferred constraint trigger**, checked at `COMMIT`.
- Replace "check, then insert" with a unique constraint and handle SQLSTATE 23505.

---

## 3b. Worked example: from requirements to schema

Normal forms check a design; they don't tell you how to start one. Here is the path from requirements to tables on a small domain: maintenance work orders.

### 3b.1 Start with facts, not tables

Requirements:

- A company has customers.
- A customer owns assets.
- A work order belongs to a customer and may concern one asset.
- A work order can have multiple tasks.
- Each task has a description and a status.
- A work order has a unique public reference within a company.

The system is **multi-tenant**: several companies (the *tenants*) use the same database, and no company may ever see or touch another company's rows. An *asset* is a machine or device that the customer owns, such as a boiler.

Read the requirements twice. The first time, underline the nouns that need an identity of their own. The second time, look at the words between them: "has", "belongs to", "may", "multiple", "unique within". Each of those words becomes a constraint.

| Words in the requirement | Fact | Becomes |
|---|---|---|
| "A company **has** customers" | Each customer belongs to exactly one company | `customers.company_id NOT NULL` + foreign key |
| "A customer **owns** assets" | Each asset has one customer | `assets.customer_id NOT NULL` + foreign key |
| "**may** concern one asset" | Zero or one asset | `work_orders.asset_id`, NULL allowed |
| "**multiple** tasks" | One work order, many tasks | A separate table `work_order_tasks` that points to the work order |
| "a description **and** a status" | Two attributes, both required | Two `NOT NULL` columns |
| "**unique** public reference **within** a company" | The pair is unique, not the reference alone | `UNIQUE (company_id, public_reference)` |

The number of rows allowed on each side of a relationship is called its **cardinality**. The rule for turning it into tables is short:

- **One-to-many** (customer → assets): the foreign key goes on the "many" side.
- **Many-to-many** (work order ↔ technician, if a job could have several): a third table whose key is the pair, `work_order_technicians (work_order_id, technician_id)`.
- **One-to-one**: usually the same table. Split only for a reason, such as separate access rights.

### 3b.2 Define tables and constraints

```sql
CREATE TABLE companies (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE customers (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id),
    name TEXT NOT NULL,
    email TEXT,
    UNIQUE (company_id, id)
);

CREATE TABLE assets (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id),
    customer_id UUID NOT NULL,
    serial_number TEXT,
    name TEXT NOT NULL,
    FOREIGN KEY (company_id, customer_id)
        REFERENCES customers(company_id, id),
    UNIQUE (company_id, id),              -- so work_orders can reference (company_id, asset_id)
    UNIQUE (company_id, serial_number)
);

CREATE TABLE work_orders (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id),
    customer_id UUID NOT NULL,
    asset_id UUID,
    public_reference TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (company_id, customer_id)
        REFERENCES customers(company_id, id),
    FOREIGN KEY (company_id, asset_id)
        REFERENCES assets(company_id, id),
    UNIQUE (company_id, public_reference),
    CHECK (status IN (
        'draft',
        'scheduled',
        'in_progress',
        'completed',
        'cancelled'
    ))
);

CREATE TABLE work_order_tasks (
    id UUID PRIMARY KEY,
    work_order_id UUID NOT NULL REFERENCES work_orders(id),
    description TEXT NOT NULL,
    status TEXT NOT NULL,
    CHECK (status IN ('pending', 'in_progress', 'completed'))
);

-- foreign keys are not indexed automatically (§3.6)
CREATE INDEX ON assets (company_id, customer_id);
CREATE INDEX ON work_orders (company_id, customer_id);
CREATE INDEX ON work_orders (company_id, asset_id);
CREATE INDEX ON work_order_tasks (work_order_id);
```

`TIMESTAMPTZ` stores a moment in time (internally in UTC) and shows it in the time zone of the session. Use it for every "when did it happen" column. Plain `TIMESTAMP` stores a clock reading without saying which clock.

**Why the composite foreign keys?** Every tenant table carries `company_id`, and `work_orders` references `(company_id, customer_id)` rather than just `customer_id`. That makes it *impossible* to attach one company's work order to another company's customer — tenant isolation enforced by the database instead of by remembering a `WHERE` clause. The price is an extra `UNIQUE (company_id, id)` on each referenced table, because a foreign key must point at a unique key.

See it refuse. Company `…01` owns customer `…11`; company `…02` tries to use that customer:

```sql
INSERT INTO companies VALUES
  ('00000000-0000-0000-0000-000000000001', 'Heating AG'),
  ('00000000-0000-0000-0000-000000000002', 'Rival GmbH');
INSERT INTO customers (id, company_id, name) VALUES
  ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', 'Hotel Aare');

INSERT INTO work_orders (id, company_id, customer_id, public_reference, status) VALUES
  ('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000002',
   '00000000-0000-0000-0000-000000000011', 'WO-1', 'draft');
```

```text
ERROR:  insert or update on table "work_orders" violates foreign key constraint "work_orders_company_id_customer_id_fkey"
DETAIL:  Key (company_id, customer_id)=(00000000-0000-0000-0000-000000000002, 00000000-0000-0000-0000-000000000011) is not present in table "customers".
```

With a simple `customer_id REFERENCES customers(id)` this insert would have succeeded.

**What about a work order without an asset?** `asset_id` is then NULL. A foreign key with several columns is not checked at all when *any* of its columns is NULL (the SQL name for this default is `MATCH SIMPLE`). That is what "may concern one asset" needs.

### 3b.3 What this schema doesn't guarantee yet

This is illustrative rather than a complete production schema. In a real design, you would decide the points below. Each one is a question to ask in a design interview, with a sensible default.

| Open question | Sensible default |
|---|---|
| Is customer and asset deletion restricted or soft-deleted? | Restricted: work orders are history. Add `archived_at TIMESTAMPTZ` and hide archived rows. This is a **soft delete**: the row stays and is marked. |
| Can an asset move to a different customer over time? | Yes. If the history matters, add `asset_ownerships (asset_id, customer_id, valid_from, valid_to)`. |
| Must the work order's customer match the asset's customer? Today's one, or the one at the time of work? | The one at the time of work. The schema above lets a work order combine customer A with an asset of customer B of the same company. Check it when the order is created. |
| Do status transitions need stronger enforcement? | `CHECK` limits the *values*, not the *steps*: `completed → draft` is accepted. Enforce steps in the application's domain code, or with the trigger of §4.8 if several programs write. |
| Who generates the public reference? | One counter row per company, incremented in the same transaction (`UPDATE … SET last_no = last_no + 1 … RETURNING last_no`). A PostgreSQL sequence is global and leaves gaps after rollbacks. |
| Do task descriptions need separate task types? | Only when a report must group by type. Then add a table `task_types`. |
| What tenant isolation guarantees are required? | Composite keys stop wrong *links*. They don't stop a query that forgets `WHERE company_id = …`. **Row-level security** does: a policy that PostgreSQL adds to every query on the table. |

Two more choices deserve a sentence, because interviewers ask about them:

- **`TEXT` + `CHECK` or an `ENUM` type?** `CREATE TYPE … AS ENUM` is compact, but you can't remove a value from it. A `CHECK` can be replaced with the two-step method of `week1_databases/06_scaling.md` §7. If users can edit the list, use a lookup table with a foreign key.
- **Why is `company_id` in `work_orders` at all, when the customer already determines it?** It is a deliberate redundancy, as in §1.6. The composite key guarantees that it can't disagree. It also lets every query filter by tenant without a join, and it is the natural shard key later (`week1_databases/06_scaling.md` §5).

Notice how the schema is expressing domain rules, not merely storing columns.

### 3b.4 Query the domain

Question:

> Show each customer and the number of open work orders they have, including customers with zero open work orders.

```sql
SELECT
    c.id,
    c.name,
    COUNT(w.id) AS open_work_order_count
FROM customers AS c
LEFT JOIN work_orders AS w
  ON w.customer_id = c.id
 AND w.status IN ('draft', 'scheduled', 'in_progress')
GROUP BY c.id, c.name;
```

Take two customers. Hotel Aare has one `draft` and one `completed` order. Bakery Moser has only a `completed` one. The join produces these rows *before* grouping:

| c.name | w.id | w.status |
|---|---|---|
| Hotel Aare | …21 | draft |
| Bakery Moser | NULL | NULL |

A `LEFT JOIN` keeps every left row. When no right row satisfies the `ON` condition, it fills the right-hand columns with NULL. The result:

| name | open_work_order_count |
|---|---|
| Hotel Aare | 1 |
| Bakery Moser | 0 |

Why is the status predicate in `ON`? Because customers with no open work orders must remain in the result. `WHERE` runs after the join: it would test `NULL IN ('draft', …)`, get "unknown", and drop the Bakery Moser row. The customer would disappear from the report.

Why `COUNT(w.id)` rather than `COUNT(*)`? For a customer with no matching work orders, the `LEFT JOIN` still produces one output row with NULL right-side columns. `COUNT(*)` would count that row as 1. `COUNT(w.id)` ignores the NULL and returns 0.

This one query combines relational meaning, outer joins, NULL, aggregation, and result **grain** (what one output row stands for: here, one customer).

### 3b.5 The section in one minute

List the facts, not the tables. Turn the small words into constraints: "may" is a nullable column, "multiple" is a child table, "unique within" is a composite `UNIQUE`. In a multi-tenant system, put the tenant id in every tenant table and use composite foreign keys, so a cross-tenant link can't be stored. Then name what the schema does *not* guarantee, and say where you would enforce it.

---

## 4. Triggers — the red ✗ on your scorecard

A **trigger** is a function the database executes automatically in response to a table event.

### 4.1 The problem: a rule that every writer must obey

Your `orders` table has an `updated_at` column. In Django you declare `updated_at = DateTimeField(auto_now=True)` and it works. Then support reports orders that changed status without a new `updated_at`. The reason: `auto_now` is Python code that runs in `Model.save()`. These writers never call `save()`:

- `Order.objects.filter(...).update(status="paid")`, which sends one SQL `UPDATE` directly,
- a colleague fixing data in `psql`,
- the reporting service, written in another language.

You could remind everybody. Or you attach the rule to the table, so the database applies it to every `UPDATE`, whoever sends it. That is a trigger. A constraint (§3) can only *accept or refuse* a row. A trigger can also *change* it, or *write somewhere else*.

### 4.2 The three axes

Every trigger answers three questions.

**When:** `BEFORE` | `AFTER` | `INSTEAD OF` (views only)
**Event:** `INSERT` | `UPDATE` | `DELETE` | `TRUNCATE`
**Granularity:** `FOR EACH ROW` | `FOR EACH STATEMENT`

- *Before or after the write?* `BEFORE` runs when the new row exists only in memory. `AFTER` runs when it is already in the table (though not committed).
- *Which event?* You can combine them: `AFTER INSERT OR UPDATE`. `UPDATE OF status` limits it to updates that mention the column `status` in their `SET` list.
- *Once per row or once per statement?* `UPDATE orders SET …` that changes 500 rows calls a row trigger 500 times and a statement trigger once. A statement trigger fires even when zero rows change.

`INSTEAD OF` replaces a write on a view. A view is a stored query and has no rows of its own, so the trigger decides which real tables to change.

| | BEFORE (row) | AFTER (row) |
|---|---|---|
| **Can modify the row?** | ✅ Yes — return the modified `NEW` | ❌ No, the write already happened |
| **Can cancel the operation?** | ✅ Yes — `RETURN NULL` skips it | ❌ No (only by raising an exception) |
| **Sees final values?** | ❌ Other BEFORE triggers may still run | ✅ Yes |
| **Typical use** | Validation, normalising/defaulting values | Auditing, cascades, notifications |

One statement passes through these stages:

```text
UPDATE orders SET status = 'paid' WHERE id IN (1, 2);

  BEFORE STATEMENT triggers
    row 1:  BEFORE ROW triggers → checks → row written
    row 2:  BEFORE ROW triggers → checks → row written
  AFTER ROW triggers for row 1, then row 2
  AFTER STATEMENT triggers
```

If several triggers have the same timing and event, they run in **alphabetical order of their names**. That is why some teams name them `trg_10_…`, `trg_20_…`.

### 4.3 Postgres specifics

In Postgres, `CREATE TRIGGER` references a **separate function** returning type `trigger` — unlike MySQL where the body is inline. So there are always two objects: a function (the code) and a trigger (the rule that says when to call it). One function can serve many tables.

The function is usually written in **PL/pgSQL**, PostgreSQL's procedural language: SQL plus variables, `IF`, loops and exceptions. This is the skeleton, with each part named:

```sql
CREATE OR REPLACE FUNCTION some_name()   -- no parameters: a trigger function never declares any
RETURNS trigger                          -- a special return type, only for trigger functions
LANGUAGE plpgsql                         -- the language of the body
AS $$                                    -- $$ … $$ is a string literal in which ' needs no escaping
DECLARE                                  -- optional: local variables
  n int := 0;                            -- := is assignment
BEGIN                                    -- starts the code block (not a transaction!)
  -- statements, each ending in ;
  RETURN NEW;                            -- see the return rules below
END;
$$;
```

Special variables available inside the function: `NEW`, `OLD`, `TG_OP` (`'INSERT'`/`'UPDATE'`/`'DELETE'`), `TG_TABLE_NAME`, `TG_WHEN`, `TG_LEVEL`. `NEW` is the row as it will be, `OLD` the row as it was. You read a column with a dot: `NEW.status`.

| Event | `OLD` | `NEW` |
|---|---|---|
| `INSERT` | null | the new row |
| `UPDATE` | the row before | the row after |
| `DELETE` | the deleted row | null |

In a statement-level trigger both are null, because there is no single row.

**Return value rules — a classic gotcha:**

- `BEFORE ... FOR EACH ROW`: return `NEW` to proceed, a modified `NEW` to alter the row, or `NULL` to **silently skip the operation for that row**
- `AFTER ... FOR EACH ROW`: return value ignored (`RETURN NULL` conventionally)
- `DELETE` triggers: work with `OLD`; `NEW` is null. So a `BEFORE DELETE` trigger must `RETURN OLD`. Writing `RETURN NEW` by habit returns null, and the row is never deleted. No error appears; `psql` prints `DELETE 0`.

To run the examples, use the PostgreSQL container from the lab (§7) and this table:

```sql
CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL,
  status      text NOT NULL DEFAULT 'new',
  total       numeric(12,2) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
```

### 4.4 Example 1 — auto-update a timestamp (BEFORE)

```sql
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;                       -- BEFORE trigger must return NEW
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_orders_updated
  BEFORE UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
```

Try it:

```sql
INSERT INTO orders (customer_id, total) VALUES (7, 90.00);
SELECT pg_sleep(1);                                 -- wait one second
UPDATE orders SET status = 'paid' WHERE id = 1;     -- nobody mentions updated_at
SELECT status, updated_at > created_at AS touched FROM orders WHERE id = 1;
```

```text
 status | touched
--------+---------
 paid   | t
```

What happened: PostgreSQL built the new row in memory with `status = 'paid'`, called the function, and the function changed one more field of that row. PostgreSQL then wrote the row that the function returned. There was only one write. An `AFTER` trigger could not do this. It would need a second `UPDATE` on the same row, which would fire the trigger again.

`now()` is the time when the *transaction* started, so all rows changed in one transaction get the same value. That is usually what you want. `clock_timestamp()` gives the real time of the call.

### 4.5 Example 2 — audit log (AFTER)

An **audit log** answers "who changed this, when, and what was there before?".

```sql
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  table_name text, operation text,
  old_data jsonb, new_data jsonb,
  changed_by text DEFAULT current_user,
  app_user text DEFAULT current_setting('app.user_id', true),
  changed_at timestamptz DEFAULT now()
);

CREATE OR REPLACE FUNCTION audit_changes() RETURNS trigger AS $$
BEGIN
  INSERT INTO audit_log (table_name, operation, old_data, new_data)
  VALUES (
    TG_TABLE_NAME,
    TG_OP,
    CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN to_jsonb(NEW) END
  );
  RETURN NULL;                      -- AFTER trigger: return value ignored
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_orders_audit
  AFTER INSERT OR UPDATE OR DELETE ON orders
  FOR EACH ROW EXECUTE FUNCTION audit_changes();
```

- `to_jsonb(OLD)` turns the whole row into one JSON document. The function never names a column of `orders`, so you can attach it to any table, and it survives new columns.
- `CASE … END` without `ELSE` gives NULL, so an insert has no old data and a delete no new data.
- It is an `AFTER` trigger because an audit must record the *final* row, after all `BEFORE` triggers have changed it, and only if the write really happened.

```sql
INSERT INTO orders (customer_id, total) VALUES (8, 40.00);
UPDATE orders SET status = 'paid' WHERE customer_id = 8;
DELETE FROM orders WHERE customer_id = 8;
SELECT operation, old_data->>'status' AS old, new_data->>'status' AS new
FROM audit_log ORDER BY id;
```

```text
 operation | old  | new
-----------+------+------
 INSERT    |      | new
 UPDATE    | new  | paid
 DELETE    | paid |
```

`->>'status'` extracts one field of the JSON document as text.

**Who is "changed_by"?** `current_user` is the *database* role. A web application connects with one role for everybody, so the column would always say `app`. Pass the real user in at the start of each transaction:

```sql
BEGIN;
SET LOCAL app.user_id = '42';          -- a custom setting; LOCAL = forgotten at COMMIT/ROLLBACK
UPDATE orders SET status = 'paid' WHERE id = 1;
COMMIT;
```

`current_setting('app.user_id', true)` reads it back. The second argument means "return NULL instead of an error if it isn't set". One surprise: once a connection has used the setting, a later transaction that doesn't set it reads an empty string, not NULL. Write `nullif(current_setting('app.user_id', true), '')` if you need NULL or cast the value to a number. From Python use `SELECT set_config('app.user_id', %s, true)`, because `SET` doesn't accept query parameters. `SET LOCAL` also works behind a transaction-mode connection pooler, while plain `SET` doesn't (`week1_databases/06_scaling.md` §2).

⚠️ **Two production points.** The log is only evidence if the application can't edit it. Make the function `SECURITY DEFINER` (it runs with the rights of its *owner* instead of the caller, §5.5 shows how to do that safely), and give the application role no direct rights on `audit_log`. Second, every update now writes a second row that is about as large as the first. Plan the disk space and a retention rule; monthly partitions make old entries cheap to drop.

### 4.6 Example 3 — conditional trigger with WHEN (efficient)

```sql
CREATE TRIGGER trg_on_status_change
  AFTER UPDATE ON orders
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)   -- filtered before the function is called
  EXECUTE FUNCTION notify_status_change();
```

`WHEN` is evaluated by the engine, so the function isn't even invoked for irrelevant updates. Cheaper than an `IF` inside the body. For an `AFTER` trigger there is a second gain: normally PostgreSQL keeps a queue of pending trigger calls in memory until the statement ends. A row that fails the `WHEN` test never enters the queue.

`IS DISTINCT FROM` is "not equal" that also works when one side is NULL. With `<>`, a change from NULL to `'paid'` gives "unknown" and the trigger would not fire.

`notify_status_change()` must exist before you create the trigger. A version that tells listening programs about the change:

```sql
CREATE OR REPLACE FUNCTION notify_status_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify(                -- PERFORM = run a SELECT and discard its result
    'order_status',                 -- channel name
    json_build_object('id', NEW.id, 'from', OLD.status, 'to', NEW.status)::text
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
```

`pg_notify` sends a message to every connection that has executed `LISTEN order_status;`. The message goes out only if the transaction commits. It is not stored: a listener that is disconnected at that moment never receives it. So use it as a "wake up and look" signal, never as the only copy of an event.

### 4.7 Example 4 — counter cache

The blog page shows "37 comments". `SELECT count(*) FROM comments WHERE post_id = 5` on every page view is wasted work, so the number is stored on the post (§2.2):

```sql
CREATE TABLE posts (
  id            bigint PRIMARY KEY,
  title         text NOT NULL,
  comment_count int  NOT NULL DEFAULT 0
);
CREATE TABLE comments (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint NOT NULL REFERENCES posts (id),
  body    text NOT NULL
);

CREATE OR REPLACE FUNCTION bump_comment_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE posts SET comment_count = comment_count + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE posts SET comment_count = comment_count - 1 WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_comment_count
  AFTER INSERT OR DELETE ON comments
  FOR EACH ROW EXECUTE FUNCTION bump_comment_count();
```

⚠️ **This serialises all inserts for a given post** onto one row lock. Under high concurrency it becomes the bottleneck. That caveat *is* the senior answer.

Here is why. An `UPDATE` locks the row until the transaction ends:

```text
time   transaction A                         transaction B
 1     INSERT comment on post 5
 2       trigger: UPDATE posts … id = 5  🔒
 3                                           INSERT comment on post 5
 4                                             trigger: UPDATE posts … id = 5  → waits
 5     … 20 ms of other work …               … still waiting …
 6     COMMIT  (lock released)
 7                                             continues
```

If each transaction holds the lock for 20 ms, one post can accept at most 1,000 / 20 = 50 comments per second, however large the server is. Before the trigger, the two inserts never waited for each other.

Ways out, from simple to complex:

- **Shorten the lock time.** Do the insert as the last statement before `COMMIT`.
- **Count later.** Insert a row `(post_id, +1)` into a small table; a job adds up the rows every few seconds. Inserts never wait for each other. The number is a few seconds old.
- **Split the counter.** Keep 16 rows per post, update a random one, and read the sum of the 16.

The trigger also misses a case: a comment that *moves* to another post (`UPDATE comments SET post_id = …`). If that can happen, add `UPDATE OF post_id` and change both posts.

### 4.8 Example 5 — reject an illegal change (BEFORE, with an exception)

A `CHECK` sees only the new row. It can't compare with the old one, so it can't say "a shipped order never goes back to new". A trigger can:

```sql
CREATE OR REPLACE FUNCTION check_order_transition() RETURNS trigger AS $$
BEGIN
  IF (OLD.status, NEW.status) NOT IN (
       ('new', 'paid'), ('new', 'cancelled'), ('paid', 'shipped')
     ) THEN
    RAISE EXCEPTION 'order %: illegal transition % -> %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_orders_transition
  BEFORE UPDATE ON orders
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION check_order_transition();

UPDATE orders SET status = 'new' WHERE id = 1;      -- it is 'paid'
```

```text
ERROR:  order 1: illegal transition paid -> new
CONTEXT:  PL/pgSQL function check_order_transition() line 6 at RAISE
```

- `RAISE EXCEPTION` aborts the statement, and the transaction must be rolled back. Each `%` in the message is replaced by the next argument.
- `USING ERRCODE` sets the SQLSTATE. `check_violation` is 23514, so Python sees the same exception class as for a failed `CHECK`. Without it, the code is the generic `P0001`.
- `CONTEXT` names the function and the line. This is how you find out that a trigger is involved.

Compare this with returning `NULL` from the same trigger. The client would see `UPDATE 0` and no error. Most applications don't look at that number, so the order would silently stay `paid`. **Raise, don't skip.**

### 4.9 Statement-level triggers + transition tables (PG 10+)

Much cheaper than row-level when you're bulk-loading. A statement trigger has no `NEW` or `OLD`. Instead, `REFERENCING` gives it **transition tables**: temporary, read-only tables that hold all changed rows of the statement.

The counter cache, rewritten:

```sql
CREATE OR REPLACE FUNCTION bump_comment_count_bulk() RETURNS trigger AS $$
BEGIN
  UPDATE posts p
     SET comment_count = p.comment_count + n.added
    FROM (SELECT post_id, count(*) AS added
            FROM new_rows                       -- the whole batch at once
           GROUP BY post_id) AS n
   WHERE p.id = n.post_id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER trg_comment_count ON comments;     -- otherwise every comment counts twice

CREATE TRIGGER trg_comment_count_ins
  AFTER INSERT ON comments
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION bump_comment_count_bulk();
```

A 100,000-row `INSERT ... SELECT` fires a row-level trigger 100,000 times and a statement-level trigger once. Knowing this is a strong signal. With the row trigger, 100,000 comments on one post mean 100,000 updates of the same row. Each leaves a dead row version behind, and none can be cleaned up before the transaction ends, so every update has to step over more old versions than the one before. The statement trigger does one update with `added = 100000`.

Limits: transition tables exist only in `AFTER` triggers, and a trigger that uses them can listen to one event only. For deletes, create a second trigger with `AFTER DELETE … REFERENCING OLD TABLE AS old_rows`.

### 4.10 When a trigger does not fire

"The database guarantees it" is true only if you know the exceptions.

| Situation | Do row triggers fire? |
|---|---|
| `INSERT`, `UPDATE`, `DELETE` from any client | ✅ |
| `COPY … FROM` (bulk load) | ✅ row and statement triggers both fire |
| Rows deleted by `ON DELETE CASCADE` | ✅ triggers of the child table fire |
| `TRUNCATE` | ❌ only `TRUNCATE` statement triggers |
| Rows that existed before the trigger was created | ❌ fix them with a one-time update |
| Logical replication applying changes on a subscriber (`week1_databases/06_scaling.md` §3) | ❌ unless the trigger is set to `ENABLE REPLICA` or `ENABLE ALWAYS` |
| `ALTER TABLE orders DISABLE TRIGGER trg_orders_audit;` | ❌ until `ENABLE TRIGGER`; needs ownership of the table |
| `SET session_replication_role = replica;` | ❌ for that session; needs superuser rights or an explicit grant. Restore tools use it |

The logical replication case is by design. The publisher's trigger already wrote the audit row there. If the subscriber's trigger fired too, the audit would be doubled.

### 4.11 Finding and debugging triggers

A colleague says: "an `INSERT` of one row takes 80 ms and I don't know why". Three tools:

```sql
\d orders
```

This `psql` command describes a table. The last lines list its triggers, with their definition.

```sql
SELECT tgrelid::regclass AS table_name, tgname, tgenabled, pg_get_triggerdef(oid)
FROM pg_trigger
WHERE NOT tgisinternal;
```

This lists all triggers of the database. `tgenabled` is `O` for normal, `D` for disabled, `R` and `A` for replica and always. `tgisinternal` hides the triggers that PostgreSQL itself creates to implement foreign keys.

```sql
BEGIN;
EXPLAIN ANALYZE INSERT INTO orders (customer_id, total) VALUES (9, 10.00);
ROLLBACK;                            -- EXPLAIN ANALYZE really executes the insert
```

```text
 Insert on orders  (cost=0.00..0.02 rows=0 width=0) (actual time=0.110..0.111 rows=0.00 loops=1)
   ->  Result  (cost=0.00..0.02 rows=1 width=88) (actual time=0.020..0.021 rows=1.00 loops=1)
 Planning Time: 0.060 ms
 Trigger trg_orders_audit: time=79.402 calls=1
 Execution Time: 79.560 ms
```

(Illustrative numbers. PostgreSQL 18 and later also print `Buffers` lines, left out here.) The `Trigger` line gives the total time and number of calls of each `AFTER` trigger, and of each foreign key check. Here the audit trigger is the whole cost. The time of `BEFORE` triggers is inside the `Insert` node.

**Recursion.** A trigger on `orders` that updates `orders` fires itself again. PostgreSQL stops only when the stack is full: `ERROR: stack depth limit exceeded`. Three protections: change `NEW` in a `BEFORE` trigger instead of sending an `UPDATE`; add a `WHEN` condition that is false the second time; or test `pg_trigger_depth()`, the current nesting level.

**Deploying one.** `CREATE TRIGGER` takes a `SHARE ROW EXCLUSIVE` lock, which blocks writes on the table until the transaction ends. The command itself is instant, but use a `lock_timeout` (`week1_databases/06_scaling.md` §7). Keep function and trigger in a migration file. In Django, `migrations.RunSQL(sql=…, reverse_sql=…)` does it, with the `DROP` statements as the reverse.

### 4.12 🎯 The honest trade-off answer

**Q: "When would you use a trigger, and when would you avoid one?"**

> "Triggers are right when the invariant must hold **no matter who writes** — including a DBA at a psql prompt, a data migration, or a second service hitting the same database. Audit logging is the canonical case: if it's in application code, anything that bypasses the app bypasses the audit, which defeats the purpose. `updated_at` maintenance and referential invariants that a CHECK constraint can't express are similar.
>
> What I'm wary of is **hidden control flow.** A trigger executes inside the caller's transaction, so it extends transaction duration and lock hold time. It's invisible in the application stack trace, so a developer debugging a slow INSERT sees nothing. Trigger chains — a trigger firing an update that fires another trigger — are genuinely hard to reason about, and recursion is a real risk. And there are paths where they don't fire: `TRUNCATE` skips row triggers, and logical-replication apply skips ordinary triggers.
>
> My rule: **triggers for data integrity that must survive every access path; application code for business logic.** If a trigger is sending an email or calling an API, that's wrong — that belongs outside the transaction. If a trigger is enforcing 'this column can never decrease,' that's exactly right.
>
> One pattern I do like: `AFTER` trigger writing to an outbox table plus `pg_notify`, so the transactional write and the side effect are decoupled but still atomic with the data change."

Two points in that answer often get a follow-up question.

**"Why not send the email from the trigger?"** The transaction may still roll back, and the email can't be taken back. And while the mail server takes two seconds, the transaction holds its row locks for two seconds.

**"What is an outbox?"** A table in the same database that holds events still to be sent. The trigger (or the application) inserts the event in the *same transaction* as the data change, so either both exist or neither does. A separate worker reads the table, sends the message, and marks the row as sent. `pg_notify` only wakes the worker, so that it doesn't have to poll every second. If the notification is lost, the row is still in the table. The full pattern is in `foundations/06_distributed_systems.md` §5.

### 4.13 The section in one minute

- A trigger is a function plus a rule: *when* (before/after), *which event*, *per row or per statement*.
- `BEFORE ROW` can change the row (`NEW`) or skip it (`RETURN NULL`, dangerous). `AFTER ROW` sees the final row and is for audit and side tables.
- It runs in the caller's transaction: its time, its locks and its errors belong to the caller.
- For bulk writes, use a statement trigger with a transition table.
- A counter cache puts every writer of a parent in one queue.
- Good: audit, `updated_at`, invariants across rows, transition rules. Bad: emails, HTTP calls, business workflows.

---

## 5. Stored procedures vs functions

### 5.1 The problem: one round trip per row

A Python job marks 50,000 orders as archived, one by one. Each statement travels to the database and back. If one round trip takes 1 ms, the network alone costs 50,000 × 1 ms = 50 seconds, although the database needs only a fraction of that for the work.

There are two cures. The first is to send *one* statement that handles all rows (`UPDATE … WHERE created_at < …`). Always try that first. The second is for work that needs several steps or decisions: move the *code* to the data. Code stored in the database is a **function** or a **procedure**. The general name for both is *stored procedure*, which is where the confusion starts.

Postgres 11 introduced `PROCEDURE` alongside `FUNCTION`. The distinction is asked surprisingly often:

| | FUNCTION | PROCEDURE |
|---|---|---|
| Called via | `SELECT fn()` | `CALL proc()` |
| Returns | A value or set | Nothing (can use `OUT`/`INOUT` params) |
| **Transaction control** | ❌ Cannot `COMMIT`/`ROLLBACK` | ✅ **Can** — the key reason it exists |
| Usable in a query | ✅ Yes | ❌ No |

Why can't a function commit? Because it runs *inside* a query. In `SELECT id, fn(id) FROM orders`, a commit after the third row would end the transaction whose snapshot the outer `SELECT` is still reading with. A procedure is called on its own, so no query is running around it.

### 5.2 A function, read line by line

A money transfer between two accounts, using the `accounts` table of §3.2:

```sql
CREATE OR REPLACE FUNCTION transfer(p_from bigint, p_to bigint, p_amount bigint)
RETURNS bigint                                        -- the new balance of the sender
LANGUAGE plpgsql AS $$
DECLARE
  v_balance bigint;
BEGIN
  IF p_amount <= 0 OR p_from = p_to THEN
    RAISE EXCEPTION 'invalid transfer: % from % to %', p_amount, p_from, p_to;
  END IF;

  PERFORM 1 FROM accounts                             -- (1) lock both rows, always in id order
   WHERE id IN (p_from, p_to)
   ORDER BY id
     FOR UPDATE;

  UPDATE accounts                                     -- (2) debit, only if there is enough money
     SET balance_minor = balance_minor - p_amount
   WHERE id = p_from AND balance_minor >= p_amount
  RETURNING balance_minor INTO v_balance;
  IF NOT FOUND THEN                                   -- (3) no row was updated
    RAISE EXCEPTION 'account % is missing or has insufficient funds', p_from;
  END IF;

  UPDATE accounts                                     -- (4) credit
     SET balance_minor = balance_minor + p_amount
   WHERE id = p_to;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'account % does not exist', p_to;
  END IF;

  RETURN v_balance;
END;
$$;
```

1. `SELECT … FOR UPDATE` locks the rows until the transaction ends. The fixed order prevents a deadlock between "A pays B" and "B pays A" at the same moment. `PERFORM` runs a query whose result we don't need.
2. `RETURNING … INTO` puts a value of the changed row into a variable.
3. `FOUND` is a built-in variable. It is true if the last SQL statement touched at least one row.
4. If the receiver doesn't exist, the exception also undoes step 2. A function call is part of one statement, and a statement succeeds or fails as a whole.

The prefixes `p_` (parameter) and `v_` (variable) are a convention. Without them, a parameter called `id` would clash with the column `id`, and PL/pgSQL raises `column reference "id" is ambiguous`.

```sql
INSERT INTO accounts (owner_email, balance_minor) VALUES ('ben@example.com', 0);
SELECT id, owner_email, balance_minor FROM accounts;    -- note Ben's id; failed inserts leave gaps
SELECT transfer(1, 4, 2000);                            -- replace 4 with Ben's id
SELECT transfer(1, 4, 9000);
```

```text
 transfer
----------
     3000
(1 row)

ERROR:  account 1 is missing or has insufficient funds
CONTEXT:  PL/pgSQL function transfer(bigint,bigint,bigint) line 19 at RAISE
```

From Python it is an ordinary query: `cur.execute("SELECT transfer(%s, %s, %s)", (1, 4, 2000))`. One round trip instead of three, and the locks are held for a shorter time.

**Catching errors inside a function.** A block may have an `EXCEPTION` part, which works like `except`:

```sql
BEGIN
  INSERT INTO accounts (owner_email) VALUES (p_email);
EXCEPTION
  WHEN unique_violation THEN          -- a name for SQLSTATE 23505
    RAISE NOTICE '% already exists', p_email;
END;
```

`RAISE NOTICE` sends a message to the client without an error. Such a block opens a hidden savepoint each time it runs. That is fine once per call and expensive in a loop of a million rows. For this case `INSERT … ON CONFLICT DO NOTHING` is cheaper.

### 5.3 A procedure, for work in batches

An archive job must move two million old orders to another table. As *one* statement it would run for minutes in one transaction. During that time it holds locks on all those rows, and vacuum can't clean up dead rows in any table, because the open transaction might still need them. If it fails at 95%, everything is undone. So we move 1,000 rows, commit, and repeat:

```sql
CREATE TABLE orders_archive (LIKE orders);       -- same columns and types, no rows
CREATE INDEX ON orders (created_at);             -- otherwise every batch scans the table

CREATE PROCEDURE archive_old_orders(cutoff date)
LANGUAGE plpgsql AS $$
DECLARE moved int;
BEGIN
  LOOP
    WITH batch AS (
      DELETE FROM orders
      WHERE id IN (SELECT id FROM orders WHERE created_at < cutoff LIMIT 1000)   -- DELETE has no LIMIT of its own
      RETURNING *
    )
    INSERT INTO orders_archive SELECT * FROM batch;
    GET DIAGNOSTICS moved = ROW_COUNT;
    EXIT WHEN moved = 0;
    COMMIT;                          -- batched commits: not possible in a FUNCTION
  END LOOP;
END; $$;

CALL archive_old_orders('2025-01-01');
```

- `WITH batch AS (DELETE … RETURNING *)` deletes up to 1,000 rows and hands them to the `INSERT`. Delete and insert are one statement, so a row can't be lost between them.
- `GET DIAGNOSTICS moved = ROW_COUNT` reads how many rows the last statement (the `INSERT`) processed. `EXIT WHEN` leaves the loop.
- `COMMIT` ends the transaction and PostgreSQL starts a new one immediately. If the server crashes in batch 700, 699 batches are safe. Call the procedure again and it continues where it stopped, because it always asks "what is still left?".

That batching pattern — commit every N rows so you don't hold locks for minutes, block vacuum, or make replicas fall behind — is a real production technique. (It doesn't reduce the total amount of WAL, the change log. It spreads it.)

⚠️ **The error everybody meets once.** A procedure can only commit if it is not already inside a transaction that somebody else opened:

```sql
BEGIN;
CALL archive_old_orders('2025-01-01');
```

```text
ERROR:  invalid transaction termination
CONTEXT:  PL/pgSQL function archive_old_orders(date) line 13 at COMMIT
```

Python drivers open a transaction by default, so the same happens there. With `psycopg`, connect with `psycopg.connect(dsn, autocommit=True)` before the `CALL`. You get the same error if you write the code as a `FUNCTION`: creating it works, and the first call that reaches `COMMIT` fails.

Before you write such a job, remember the alternative: if the table is partitioned by month, archiving is `DETACH PARTITION`, which takes milliseconds (`week1_databases/06_scaling.md` §4).

### 5.4 Function volatility (a nice detail)

`IMMUTABLE` (same input → same output, always) | `STABLE` (constant within a statement) | `VOLATILE` (default; may change anytime). It is a promise that you make to the planner, the part of PostgreSQL that chooses how to run a query. PostgreSQL does not verify the promise.

| Label | May the function read tables? | What the planner may do | Example |
|---|---|---|---|
| `IMMUTABLE` | No | Compute it once at planning time if the arguments are constants; use it in an index | `lower(text)` |
| `STABLE` | Yes, but not write | Compute it once and use the result to search an index | `now()`, a lookup in a settings table |
| `VOLATILE` | Yes, and write | Call it again for every row | `random()`, `transfer()` |

Why it matters: `SELECT * FROM orders WHERE created_at > start_of_month()`. If `start_of_month()` has no label, it is `VOLATILE`. PostgreSQL must call it for each of the ten million rows, and it can't use the index on `created_at`. With `STABLE`, it calls the function once and does an index scan.

An expression index **requires** an `IMMUTABLE` function. `CREATE INDEX ON users (lower(email))` works because `lower` is immutable. If the result could change later, the stored index entries would be wrong. Never label a function `IMMUTABLE` only to silence the error `functions in index expression must be marked IMMUTABLE`: the index then returns wrong results without any warning.

"Compute it once" is per use in a query. It isn't a cache of results that survives to the next query.

### 5.5 Two safety rules

**Dynamic SQL.** If a function must build a statement from a table name, use `format` with `%I` (quotes an identifier) and pass values with `USING`:

```sql
EXECUTE format('SELECT count(*) FROM %I WHERE status = $1', p_table) INTO v_n USING p_status;
```

Joining strings with `||` instead opens the function to SQL injection, exactly as in Python.

**`SECURITY DEFINER`.** Normally a function runs with the rights of the caller. With this option it runs with the rights of its *owner*. It is useful for giving a role one precise operation ("may call `transfer`") without any right on the table. It is also dangerous: always add `SET search_path = public, pg_temp` (your own schema first, `pg_temp` last) to the definition. `search_path` is the list of schemas where PostgreSQL looks for names. Otherwise a caller could put their own schema first, with a fake `accounts` table in it. `pg_temp` is the schema of temporary tables. If you don't list it, PostgreSQL searches it *first*, and a caller's temporary table named `accounts` would win. Also make sure that ordinary roles can't create objects in the schemas you list. Then remove the default right of everybody to call it: `REVOKE EXECUTE ON FUNCTION transfer FROM PUBLIC;`.

### 5.6 The stored-procedure debate

**For:** Runs next to the data (no network round-trips per row), enforced regardless of client, can be dramatically faster for set-heavy logic.
**Against:** Lives outside your Git repo unless you're disciplined, hard to unit test, hard to version and deploy, database-vendor lock-in, and it moves business logic away from where your team can review it.

One argument against is often forgotten: the CPU of the primary database is the hardest resource to scale. You can add web servers in a minute. You can't add primaries. Heavy computation belongs on the machines you can multiply.

> **Position to take:** "I keep business logic in the application, where it's testable and reviewable. I use database functions for data-local operations where moving the data to the app is the actual cost — bulk transformations, complex aggregations — and I keep them in migration files under version control so they're reviewed like any other code."

### 5.7 The section in one minute

A `FUNCTION` is called inside a query, returns a value and can't commit. A `PROCEDURE` is called with `CALL` and can commit, so it is the tool for long jobs in small batches. Label functions `STABLE` or `IMMUTABLE` when that is true, or the planner can't use indexes with them. Use both for work that is close to the data; keep business rules in the application.

---

## 6. Join types (listed on your interview record)

### 6.1 Two small tables

A **join** combines rows of two tables according to a condition. The types differ in one point: what happens to rows that find no partner. This data shows all cases. Cleo has no orders, and order 104 is a guest order without a customer. A separate schema keeps the names apart from the other examples:

```sql
CREATE SCHEMA joins;
SET search_path = joins;              -- unqualified names now mean this schema

CREATE TABLE customers (id int PRIMARY KEY, name text);
CREATE TABLE orders (id int PRIMARY KEY, customer_id int, total int);
INSERT INTO customers VALUES (1, 'Ana'), (2, 'Ben'), (3, 'Cleo');
INSERT INTO orders VALUES (101, 1, 90), (102, 1, 40), (103, 2, 95), (104, NULL, 10);
```

| Join | Returns | Rows here |
|---|---|---|
| `INNER` | Rows matching in both | 3: Ana–101, Ana–102, Ben–103 |
| `LEFT OUTER` | All left rows; NULLs where no right match | 4: the three above, plus Cleo–NULL |
| `RIGHT OUTER` | Mirror of LEFT | 4: the three above, plus NULL–104 |
| `FULL OUTER` | All rows from both; NULLs on either side | 5: the three above, plus Cleo–NULL and NULL–104 |
| `CROSS` | Cartesian product | 12: each of 3 customers with each of 4 orders |
| `SELF` | Table joined to itself (hierarchies) | — |
| `LATERAL` | Right side can reference left-side columns — a correlated subquery you can join to | see §6.3 |
| `SEMI` / `ANTI` | Not written directly; produced by `EXISTS` / `NOT EXISTS` | Ana, Ben / Cleo |

The rows are for `customers c … JOIN orders o ON o.customer_id = c.id`. The word `OUTER` is optional. The full version:

```sql
SELECT c.name, o.id AS order_id, o.total
FROM customers c
FULL JOIN orders o ON o.customer_id = c.id
ORDER BY o.id;
```

```text
 name | order_id | total
------+----------+-------
 Ana  |      101 |    90
 Ana  |      102 |    40
 Ben  |      103 |    95
      |      104 |    10
 Cleo |          |
(5 rows)
```

A `FULL JOIN` is the tool for reconciliation: join your ledger with the bank's file on the reference, and every row with a NULL side is a difference to investigate.

### 6.2 Self, semi and anti joins

**Self join.** An employee table stores the manager's id in the same table. Use two aliases and treat them as two tables:

```sql
SELECT e.name AS employee, m.name AS manager
FROM employees e
LEFT JOIN employees m ON m.id = e.manager_id;    -- LEFT keeps the CEO, who has no manager
```

One self join climbs one level. A hierarchy of unknown depth needs a recursive query (`week1_databases/08_sql_you_write.md` §5).

**Semi join**: "customers who have at least one order". You want each customer once, however many orders exist.

```sql
SELECT c.name FROM customers c
WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

This returns Ana and Ben. An `INNER JOIN` would return Ana twice, and people then add `DISTINCT`, which computes the duplicates and throws them away. `EXISTS` can stop at the first match. In a query plan you see it as `Semi Join`.

**Anti join**: "customers without orders". Replace `EXISTS` with `NOT EXISTS`, and the result is Cleo.

### 6.3 `LATERAL`: a subquery that can see the row next to it

`LATERAL` is the one that marks experience — "top 3 orders per customer" is its killer use:

```sql
SELECT c.name, o.*
FROM customers c
CROSS JOIN LATERAL (
  SELECT * FROM orders WHERE customer_id = c.id
  ORDER BY total DESC LIMIT 3
) o;
```

A normal subquery in `FROM` is computed on its own, so it can't use `c.id`. `LATERAL` allows it. Read it as a loop: *for each customer, run this subquery and attach its rows*.

```text
 name | id  | customer_id | total
------+-----+-------------+-------
 Ana  | 101 |           1 |    90
 Ana  | 102 |           1 |    40
 Ben  | 103 |           2 |    95
(3 rows)
```

Cleo is missing, because `CROSS JOIN` needs at least one row on the right. To keep her, write `LEFT JOIN LATERAL ( … ) o ON true`. The `ON true` is required by the syntax; the real condition is inside the subquery.

When is it fast? With an index on `orders (customer_id, total DESC)`, each round of the loop reads three index entries. For 100 customers with 50,000 orders each, that is 300 rows instead of 5 million. If you need *all* customers and there are millions of them, a window function (`row_number() OVER (PARTITION BY customer_id ORDER BY total DESC)`, then keep numbers up to 3) reads the table once and usually wins.

### 6.4 The `NOT IN` trap

⚠️ **`NOT IN` with NULLs** is a classic trap: if the subquery returns any NULL, `NOT IN` yields no rows at all (three-valued logic). **Use `NOT EXISTS`.**

```sql
SELECT name FROM customers WHERE id NOT IN (SELECT customer_id FROM orders);
SELECT name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

```text
 name
------
(0 rows)

 name
------
 Cleo
(1 row)
```

Here is what the first query computes for Cleo (id 3). The subquery returns 1, 1, 2 and NULL:

```text
3 NOT IN (1, 1, 2, NULL)
= 3 <> 1  AND  3 <> 1  AND  3 <> 2  AND  3 <> NULL
= true    AND  true    AND  true    AND  unknown
= unknown                                          → WHERE keeps only true → row dropped
```

A comparison with NULL is neither true nor false but *unknown*, and `true AND unknown` is unknown. So one guest order hides every customer. The query worked for months, until the first guest order arrived. `NOT EXISTS` asks "is there a matching row?", and that has only two answers.

`IN` without `NOT` doesn't have the problem: `3 IN (…, NULL)` is unknown instead of false, and both drop the row.

When you finish, run `RESET search_path;` to return to the normal schema.

---

## 7. Lab

**Goal:** see each trigger behaviour of §4 with your own eyes, especially the silent ones. **Time:** about 90 minutes. **You need:** Docker and two terminal windows.

**Setup.** Start PostgreSQL in a new container. (Don't reuse `pg-lab` from Day 3: it was created with another user.)

```bash
docker run --name pg-day5 -e POSTGRES_PASSWORD=lab -d postgres:18
docker start pg-day5                                   # only if it exists but is stopped
docker exec -it pg-day5 createdb -U postgres day5      # a fresh database for today
docker exec -it pg-day5 psql -U postgres -d day5       # open this in BOTH terminals
```

`docker run` downloads the image and starts the server in the background (`-d`). `docker exec -it` runs a command inside the container, here the `psql` client. If `docker run` says the name is already in use, the container exists: use `docker start`. If `createdb` says it can't connect, wait five seconds, because the server is still starting.

Create the `orders` table from the end of §4.3. To start again from zero, leave `psql` with `\q`, run `docker exec -it pg-day5 dropdb -U postgres day5`, and create the database again. Keep the container: Day 6 uses it too.

### Lab 1 — audit trigger

1. Build the audit trigger from §4.5 (table, function, trigger).
2. Insert, update, and delete a row; inspect `audit_log` with the `SELECT` shown there.
3. Now run a delete in a transaction and roll it back:

```sql
INSERT INTO orders (customer_id, total) VALUES (8, 40.00);
SELECT count(*) FROM audit_log;
BEGIN;
DELETE FROM orders WHERE customer_id = 8;
SELECT count(*) FROM audit_log;       -- one more
ROLLBACK;
SELECT count(*) FROM audit_log;       -- back to the first number
```

**Conclude:** the trigger's insert belongs to the caller's transaction. An aborted attempt leaves no trace. If you must log *attempts*, a trigger is the wrong tool.

### Lab 2 — `WHEN` and no-op updates

1. Run `UPDATE orders SET status = status;`. Count the rows in `audit_log`: one new row per order, although nothing changed. To PostgreSQL this is a real update that writes a new row version.
2. Replace the trigger by two, because a `WHEN` condition on an `INSERT` trigger can't use `OLD`:

```sql
DROP TRIGGER trg_orders_audit ON orders;

CREATE TRIGGER trg_orders_audit
  AFTER INSERT OR DELETE ON orders
  FOR EACH ROW EXECUTE FUNCTION audit_changes();

CREATE TRIGGER trg_orders_audit_upd
  AFTER UPDATE ON orders
  FOR EACH ROW
  WHEN (OLD.* IS DISTINCT FROM NEW.*)            -- compares the whole row
  EXECUTE FUNCTION audit_changes();
```

3. Repeat step 1. The number of rows in `audit_log` must not change.
4. Create `trg_orders_updated` from §4.4 and repeat step 1 once more. The log grows again. Explain why before you open the solution.

<details markdown="1">
<summary><strong>Solution for step 4</strong></summary>

The `BEFORE` trigger sets `updated_at = now()` first. When the `AFTER` trigger compares the rows, `updated_at` differs, so the row counts as changed. Either give the `BEFORE` trigger the same `WHEN` condition (it is evaluated before the function changes the row), or compare only the columns you care about.

</details>

### Lab 3 — the silent `RETURN NULL`

```sql
CREATE FUNCTION drop_bad_orders() RETURNS trigger AS $$
BEGIN
  IF NEW.total <= 0 THEN
    RETURN NULL;                      -- skip this row
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_drop_bad BEFORE INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION drop_bad_orders();

INSERT INTO orders (customer_id, total) VALUES (1, 10), (2, -5), (3, 20);
```

```text
INSERT 0 2
```

You sent three rows, two were stored, and there was no error. (In `INSERT 0 2`, the second number is the row count. The first is a historical field that is always 0.)

**Conclude:** the client believes everything was saved. An ORM that expects a row back from `RETURNING id` fails later, far from the cause. Now replace `RETURN NULL` with `RAISE EXCEPTION 'total must be positive, got %', NEW.total;` (use `CREATE OR REPLACE FUNCTION`) and run the insert again. The whole statement fails, which is what the caller needs to know. For this rule, of course, `CHECK (total > 0)` is better than any trigger. Clean up with `DROP TRIGGER trg_drop_bad ON orders;`.

### Lab 4 — counter cache and lock contention

1. Create `posts`, `comments`, the function and the row trigger from §4.7. Then `INSERT INTO posts (id, title) VALUES (5, 'Hello'), (6, 'Other');`.
2. Work in two terminals:

| Step | Terminal A | Terminal B |
|---|---|---|
| 1 | `BEGIN;` | |
| 2 | `INSERT INTO comments (post_id, body) VALUES (5, 'a');` | |
| 3 | | `INSERT INTO comments (post_id, body) VALUES (6, 'b');` → returns immediately |
| 4 | | `INSERT INTO comments (post_id, body) VALUES (5, 'c');` → **hangs** |
| 5 | Run the query below | |
| 6 | `COMMIT;` | the insert finishes at this moment |

```sql
SELECT pid, wait_event_type, wait_event, pg_blocking_pids(pid) AS blocked_by, left(query, 50) AS query
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

`pg_stat_activity` has one row per connection. `pg_blocking_pids` returns the process ids that a connection is waiting for. You see one row with `wait_event_type = Lock`, `wait_event = transactionid`, and terminal A's process in `blocked_by`.

3. `SELECT id, comment_count FROM posts ORDER BY id;` returns 2 for post 5 and 1 for post 6.

**Conclude:** the wait has nothing to do with `comments`. The two inserts meet on the row of the post.

### Lab 5 — row-level vs statement-level

Compare both on a 100,000-row `INSERT ... SELECT`. `\timing on` makes `psql` print the duration of every statement.

```sql
\timing on
TRUNCATE orders, audit_log;

-- (a) row trigger from Lab 2
INSERT INTO orders (customer_id, total) SELECT g % 1000, 10 FROM generate_series(1, 100000) g;

-- (b) statement trigger
DROP TRIGGER trg_orders_audit ON orders;
CREATE FUNCTION audit_bulk_insert() RETURNS trigger AS $$
BEGIN
  INSERT INTO audit_log (table_name, operation, new_data)
  SELECT TG_TABLE_NAME, TG_OP, to_jsonb(n) FROM new_rows AS n;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_orders_audit_bulk
  AFTER INSERT ON orders
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION audit_bulk_insert();

TRUNCATE orders, audit_log;
INSERT INTO orders (customer_id, total) SELECT g % 1000, 10 FROM generate_series(1, 100000) g;

-- (c) no trigger
DROP TRIGGER trg_orders_audit_bulk ON orders;
TRUNCATE orders, audit_log;
INSERT INTO orders (customer_id, total) SELECT g % 1000, 10 FROM generate_series(1, 100000) g;
```

`generate_series(1, 100000)` produces the numbers 1 to 100,000 as rows. Run each insert three times (with the `TRUNCATE` before it) and note the median.

**Expected:** (c) is the fastest, (b) costs more, and (a) costs clearly more than (b). The exact ratio depends on your machine. Both (a) and (b) write the same 100,000 audit rows, so the difference between them is the price of calling a function 100,000 times. Look at it directly with `EXPLAIN ANALYZE INSERT …`: the last lines show `Trigger trg_orders_audit: time=… calls=100000` for (a) and `calls=1` for (b).

### Lab 6 — a procedure that commits

1. Fill the table with old rows. Then create `orders_archive`, the index and the procedure from §5.3:

```sql
TRUNCATE orders;
INSERT INTO orders (customer_id, total, created_at)
SELECT g % 1000, 10, timestamptz '2024-01-01' + g * interval '1 hour'
FROM generate_series(1, 20000) g;
```

2. Run `CALL archive_old_orders('2025-01-01');`, then count: `SELECT (SELECT count(*) FROM orders) AS live, (SELECT count(*) FROM orders_archive) AS archived;`. The two numbers must add up to 20,000. The year 2024 has 366 × 24 = 8,784 hours, so about 8,783 rows are archived (one more or less, depending on the server's time zone and the first row).
3. Confirm the error: `BEGIN;` then `CALL archive_old_orders('2026-01-01');`. You get `invalid transaction termination`. `ROLLBACK;`.
4. Confirm `COMMIT` fails if you convert it to a `FUNCTION`: copy the body into `CREATE FUNCTION archive_fn(cutoff date) RETURNS void LANGUAGE plpgsql AS $$ … $$;`. The creation succeeds. `SELECT archive_fn('2026-01-01');` fails with the same error, and nothing was moved, because the whole statement was rolled back.

### Lab 7 — the `NOT IN` NULL trap

1. Create the schema `joins` from §6.1 and run the two queries of §6.4. Confirm zero rows for `NOT IN` and Cleo for `NOT EXISTS`.
2. Repair the first query in another way: add `WHERE customer_id IS NOT NULL` inside the subquery. Cleo appears.
3. Compare the plans with `EXPLAIN`. `NOT EXISTS` gives an `Anti Join` node. `NOT IN` gives a filter with a `SubPlan`, because the NULL rule has to be respected. (PostgreSQL 19 can turn `NOT IN` into an anti join, but only when it can prove that no NULL is possible.)

**Conclude:** `NOT EXISTS` is both safer and easier for the planner.

---

## 8. Self-check

1. State 1NF, 2NF, 3NF in one sentence each. When does 2NF not apply?
2. When is denormalization correct, and what must accompany it?
3. Difference between `BEFORE` and `AFTER` triggers — capability and use case.
4. What does returning `NULL` from a `BEFORE ROW` trigger do? Why is that risky?
5. Two things a trigger should never do.
6. Why does Postgres have both `FUNCTION` and `PROCEDURE`?
7. Why doesn't Postgres auto-index foreign keys, and what breaks if you don't?
8. Why is `ON DELETE CASCADE` dangerous on financial data?
9. Why can `NOT IN` return zero rows unexpectedly?
10. "Every journal entry's postings sum to zero" — why can't a CHECK constraint enforce it, and what can?
11. In a multi-tenant schema, what does a composite foreign key `(company_id, customer_id)` prevent, and what does it not prevent?
12. Name three situations in which a row trigger does not fire.
13. Why do random UUID primary keys slow down inserts on a large table, and what fixes it?
14. Your counter-cache trigger works in tests and is slow in production. What is happening, and what are two alternatives?
15. "Check that the slot is free, then insert" runs inside a transaction. Why can it still double-book?
16. A query filters with `created_at > start_of_month()` and doesn't use the index on `created_at`. What do you check on the function?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** 1NF: every column holds one value, with no lists or repeating groups. 2NF: every non-key column depends on the whole key, not on a part of it. 3NF: no non-key column depends on another non-key column. 2NF has nothing to check when every candidate key is a single column. Adding a surrogate `id` to a table with a composite natural key doesn't make it go away.

**2.** When you have measured that computing the value is the bottleneck and cheaper fixes (index, query, statistics) are exhausted. It also needs a mechanism that keeps the copy correct (generated column, same transaction, trigger, refresh or events) and a periodic query that compares the copy with the source. A price stored on an invoice line is not denormalization: it is a different fact.

**3.** `BEFORE ROW` runs before the write. It can change `NEW` or cancel the row: use it to set or check values. `AFTER ROW` runs after the write. It sees the final row and can't change it: use it for audit rows, counters and other tables.

**4.** It skips the operation for that row and reports no error; only the row count is lower. The client believes that the data was saved. Raise an exception instead. A `BEFORE DELETE` trigger that returns `NEW` has the same effect by accident, because `NEW` is null.

**5.** Contact the outside world (email, HTTP) and hold business workflow. The transaction can still roll back after the email has gone, and a slow remote server keeps row locks open. Write an outbox row instead.

**6.** A function runs inside a query, so it can't end the transaction that the query belongs to. A procedure is called on its own with `CALL` and may `COMMIT`. That makes long jobs in small batches possible.

**7.** Not every child column is searched, and each index costs disk space and write time, so PostgreSQL leaves the decision to you. Without the index, each delete of a parent row (or change of its key) scans the whole child table to look for references, and joins from parent to child are slow.

**8.** One delete of a parent silently removes all children, and their children. `psql` reports only the parent row. Financial records must be kept and must be traceable, so use `RESTRICT` and let the delete fail.

**9.** If the subquery returns a NULL, `x <> NULL` is unknown, and `true AND unknown` is unknown. `WHERE` keeps only rows for which the condition is true, so no row passes. Use `NOT EXISTS`.

**10.** A `CHECK` sees one row, and the rule is about the sum of several rows. In addition, the entry is unbalanced between the first and the second insert. A constraint trigger declared `DEFERRABLE INITIALLY DEFERRED` runs at `COMMIT`, when all postings are there, and raises an exception if the sum per entry and currency isn't zero.

**11.** It prevents a row of company A from pointing to a customer of company B, whatever the application code does. It doesn't prevent a query that forgets the tenant filter from *reading* other tenants' rows. That needs row-level security or a data-access layer that always adds the filter.

**12.** Any three of: `TRUNCATE`; changes applied by a logical-replication subscriber; a disabled trigger; a session with `session_replication_role = replica`; rows that existed before the trigger was created. `COPY FROM` and cascaded deletes do fire triggers.

**13.** Each new random key belongs on a random page of the B-tree. When the index is larger than memory, most inserts first read a page from disk, and pages split all over the index. Keys that increase with time (identity numbers, UUIDv7) always go to the last page, which is already in memory.

**14.** Every insert for the same parent updates the same counter row, and the row lock is held until commit. Writers wait in a queue, and hot parents limit throughput to 1 / (lock time). Alternatives: append `+1` rows and add them up in a job; split the counter into several rows; or use a statement-level trigger if the problem is bulk loading.

**15.** At `READ COMMITTED`, neither transaction sees the other's uncommitted insert, so both find the slot free and both insert. A unique constraint makes the second insert wait for the first and then fail with SQLSTATE 23505. The code translates that into "slot taken".

**16.** Its volatility label. Without one it is `VOLATILE`, so PostgreSQL has to call it for each row and can't use the result as an index search value. If it always returns the same value during one statement, declare it `STABLE`.

</details>

**Tomorrow: scaling relational databases — the second item the interviewer flagged ("level up knowledge of relational databases and best practices for scaling").**
