# Day 5 — Normalization, Constraints, Triggers, Stored Procedures

> **Triggers were marked with a red ✗ on your scorecard** — the only outright failure marked in the checklist row. Normalization, FK, and SP were marked as covered. Today closes the red item and solidifies the rest.

---

## 1. Normalization — the forms that matter

The goal: **eliminate redundancy so that each fact is stored exactly once.** Redundancy is what causes update anomalies — the same fact recorded in two places, one gets updated, they disagree, and now your data lies.

### 1NF — atomic values
Each column holds a single value; no repeating groups; each row is unique.

❌ `phone_numbers = "555-1234, 555-5678"`
✅ A `phones` table with one row per number.

> **Nuance worth raising:** Postgres arrays and `jsonb` technically violate 1NF. That's often a deliberate, correct choice. Say so — it shows you treat normalization as a tool rather than a religion.

### 2NF — no partial dependencies
Applies only when you have a **composite primary key**. Every non-key column must depend on the *whole* key, not part of it.

❌ `order_items (order_id, product_id, quantity, product_name)` — `product_name` depends only on `product_id`.
✅ Move `product_name` to `products`.

### 3NF — no transitive dependencies
No non-key column depends on another non-key column.

❌ `employees (id, name, dept_id, dept_name)` — `dept_name` depends on `dept_id`, not on `id`.
✅ Move `dept_name` to `departments`.

**Mnemonic:** *"Every non-key attribute must depend on the key, the whole key, and nothing but the key — so help me Codd."*

### BCNF — the strict version of 3NF
Every determinant must be a candidate key. Handles the rare case where a non-key attribute determines part of a key.

### Beyond
4NF (multi-valued dependencies) and 5NF (join dependencies) exist. **Know the names, admit you rarely go past 3NF/BCNF in practice.** That honesty reads better than pretending.

---

## 2. Denormalization — and when it's correct

> 🎯 **The senior answer to "how far do you normalize?":** "I normalize to 3NF by default, because that's where you stop having update anomalies and it costs almost nothing. Then I denormalize deliberately, in specific places, when I have measured evidence that a join is the bottleneck — and I only do it if I have a reliable way to keep the duplicate in sync. Denormalization without a sync mechanism is just a bug with extra steps."

Legitimate reasons to denormalize:

- **Read-heavy analytics** — star schemas are denormalized on purpose
- **Immutable historical snapshots** — an invoice must store the price *at time of sale*, not join to today's price. This isn't really denormalization; it's a different fact.
- **Counter caches** — `post.comment_count`, maintained by trigger, to avoid `COUNT(*)` on every page load
- **Cross-service boundaries** — a service caching another service's data to avoid a synchronous call

---

## 3. Keys and constraints

| Constraint | Purpose |
|---|---|
| `PRIMARY KEY` | Unique + NOT NULL. One per table. |
| `UNIQUE` | Unique, but allows NULLs (and in standard SQL, *multiple* NULLs — since NULL ≠ NULL). Postgres 15+: `UNIQUE NULLS NOT DISTINCT` treats NULLs as equal |
| `FOREIGN KEY` | Referential integrity |
| `CHECK` | Row-level predicate: `CHECK (balance >= 0)` |
| `NOT NULL` | Presence |
| `EXCLUDE` | Postgres-specific generalisation of UNIQUE — see Day 3 |

### Natural vs surrogate keys

- **Natural** — a real-world identifier (email, ISBN, tax ID). Meaningful, but they change, and people lie about them being unique.
- **Surrogate** — a synthetic `bigserial`/UUID. Stable and meaningless, which is the point.

**Practical stance:** surrogate PK for stability, plus a `UNIQUE` constraint on the natural key for correctness. Best of both.

**UUIDv4 vs bigserial** — a good detail to have: random UUIDs cause B-tree index fragmentation and poor cache locality because inserts land at random points in the index. `UUIDv7` (time-ordered) fixes this and is the modern recommendation when you need globally-unique IDs generated client-side — and Postgres 18 can generate them itself with `uuidv7()`.

### FK referential actions

```sql
FOREIGN KEY (customer_id) REFERENCES customers(id)
  ON DELETE RESTRICT     -- refuse the delete (default is NO ACTION, similar but deferrable)
  ON DELETE CASCADE      -- delete the children too
  ON DELETE SET NULL     -- orphan them
  ON UPDATE CASCADE
```

> **`ON DELETE CASCADE` deserves a warning.** It's convenient and it's how people accidentally delete half their database. On anything financial or audit-relevant I'd use `RESTRICT` and require an explicit, deliberate cleanup — you want the delete to fail loudly rather than silently take 400,000 rows with it.

**Index your foreign keys.** Postgres indexes primary keys (the referenced side) but **not** the referencing column — it leaves that choice to you, because not every child column is queried and every index costs writes. An unindexed FK makes both the join and the parent-side `DELETE` slow (Day 3, §4).

### Deferred constraints and constraint triggers

Normally a constraint is checked **at the end of each statement**. Some invariants are only true at the end of a *group* of statements — the classic one in a ledger: *the postings of a journal entry sum to zero*. After inserting the debit posting the entry is unbalanced; after inserting the credit it's balanced. Checking per statement would reject every valid entry.

Two tools solve it:

```sql
-- 1. Deferrable constraints: checked at COMMIT instead of per statement
ALTER TABLE postings ADD CONSTRAINT fk_entry FOREIGN KEY (entry_id) REFERENCES journal_entries(id)
  DEFERRABLE INITIALLY DEFERRED;          -- (UNIQUE, PRIMARY KEY, FK and EXCLUDE can be deferrable; CHECK and NOT NULL cannot)

-- 2. Constraint triggers: a trigger that fires at COMMIT — for invariants no declarative constraint can express
CREATE FUNCTION assert_entry_balanced() RETURNS trigger AS $$
BEGIN
  IF (SELECT coalesce(sum(amount_minor), 0) FROM postings WHERE entry_id = NEW.entry_id) <> 0 THEN
    RAISE EXCEPTION 'journal entry % does not balance', NEW.entry_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER postings_balanced AFTER INSERT ON postings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_entry_balanced();
```

Now `BEGIN; INSERT debit; INSERT credit; COMMIT;` succeeds, while a transaction that inserts only the debit fails **at COMMIT** with the exception — and the whole transaction rolls back. This is the deepest form of "the database guarantees the invariant": no code path, present or future, can commit unbalanced books. (It's the `lab/01_PROOFS.md` schema; drill D1.6 has you break it on purpose.)

### Constraints beat "check, then insert"

This looks correct and isn't:

```python
if not Reservation.objects.filter(slot=slot).exists():      # two requests can both see "free"…
    Reservation.objects.create(slot=slot)                   # …and both insert
```

Validation in the application can't protect against a concurrent request that validates at the same moment. The constraint can, because the unique index arbitrates:

```sql
CREATE UNIQUE INDEX one_reservation_per_slot ON reservations (slot_id);
```

Now one insert wins and the other raises a unique violation, which your code turns into "that slot was just taken". Keep the application check for the friendly message; rely on the constraint for the truth.

---

## 3b. Worked example: from requirements to schema

Normal forms check a design; they don't tell you how to start one. Here is the path from requirements to tables on a small domain: maintenance work orders.

### Start with facts, not tables

Requirements:

- A company has customers.
- A customer owns assets.
- A work order belongs to a customer and may concern one asset.
- A work order can have multiple tasks.
- Each task has a description and a status.
- A work order has a unique public reference within a company.

First identify the facts:

- Company identity.
- Customer identity and attributes.
- Asset identity and its customer relationship.
- Work-order identity, customer, optional asset, and status.
- Task identity, work-order relationship, description, and status.
- Public work-order reference scoped to a company.

This gives us a candidate relational design.

### Define tables and constraints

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
```

This is illustrative rather than a complete production schema. In a real design, you would decide:

- whether customer and asset deletion is restricted or soft-deleted,
- whether an asset can be assigned to a different customer over time,
- whether the work order's customer must always match the asset's current customer or the customer at the time of work,
- whether status transitions need stronger enforcement,
- whether public references are generated by a sequence or application service,
- whether task descriptions need separate task types,
- what tenant isolation guarantees are required.

Notice how the schema is expressing domain rules, not merely storing columns.

**Why the composite foreign keys?** Every table carries `company_id`, and `work_orders` references `(company_id, customer_id)` rather than just `customer_id`. That makes it *impossible* to attach one company's work order to another company's customer — tenant isolation enforced by the database instead of by remembering a `WHERE` clause. The price is an extra `UNIQUE (company_id, id)` on each referenced table, because a foreign key must point at a unique key.

### Query the domain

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

Why is the status predicate in `ON`?

Because customers with no open work orders must remain in the result. Putting the status condition in `WHERE` would remove the NULL-padded rows and change the meaning.

Why `COUNT(w.id)` rather than `COUNT(*)`?

For a customer with no matching work orders, the LEFT JOIN still produces one output row with NULL right-side columns. `COUNT(*)` would count that row as 1. `COUNT(w.id)` ignores the NULL and returns 0.

This one query combines relational meaning, outer joins, NULL, aggregation, and result grain.

---

## 4. Triggers — the red ✗ on your scorecard

A **trigger** is a function the database executes automatically in response to a table event.

### The three axes

**When:** `BEFORE` | `AFTER` | `INSTEAD OF` (views only)
**Event:** `INSERT` | `UPDATE` | `DELETE` | `TRUNCATE`
**Granularity:** `FOR EACH ROW` | `FOR EACH STATEMENT`

| | BEFORE | AFTER |
|---|---|---|
| **Can modify the row?** | ✅ Yes — return the modified `NEW` | ❌ No, the write already happened |
| **Can cancel the operation?** | ✅ Yes — `RETURN NULL` skips it | ❌ No (only by raising an exception) |
| **Sees final values?** | ❌ Other BEFORE triggers may still run | ✅ Yes |
| **Typical use** | Validation, normalising/defaulting values | Auditing, cascades, notifications |

### Postgres specifics

In Postgres, `CREATE TRIGGER` references a **separate function** returning type `trigger` — unlike MySQL where the body is inline.

Special variables available inside the function: `NEW`, `OLD`, `TG_OP` (`'INSERT'`/`'UPDATE'`/`'DELETE'`), `TG_TABLE_NAME`, `TG_WHEN`, `TG_LEVEL`.

**Return value rules — a classic gotcha:**

- `BEFORE ... FOR EACH ROW`: return `NEW` to proceed, a modified `NEW` to alter the row, or `NULL` to **silently skip the operation for that row**
- `AFTER ... FOR EACH ROW`: return value ignored (`RETURN NULL` conventionally)
- `DELETE` triggers: work with `OLD`; `NEW` is null

### Example 1 — auto-update a timestamp (BEFORE)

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

### Example 2 — audit log (AFTER)

```sql
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  table_name text, operation text,
  old_data jsonb, new_data jsonb,
  changed_by text DEFAULT current_user,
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

### Example 3 — conditional trigger with WHEN (efficient)

```sql
CREATE TRIGGER trg_on_status_change
  AFTER UPDATE ON orders
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)   -- filtered before the function is called
  EXECUTE FUNCTION notify_status_change();
```

`WHEN` is evaluated by the engine, so the function isn't even invoked for irrelevant updates. Cheaper than an `IF` inside the body.

### Example 4 — counter cache

```sql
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
```

⚠️ **This serialises all inserts for a given post** onto one row lock. Under high concurrency it becomes the bottleneck. That caveat *is* the senior answer.

### Statement-level triggers + transition tables (PG 10+)

Much cheaper than row-level when you're bulk-loading:

```sql
CREATE TRIGGER trg_bulk
  AFTER INSERT ON orders
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION process_batch();
-- inside: SELECT * FROM new_rows;  -- the whole batch at once
```

A 100,000-row `INSERT ... SELECT` fires a row-level trigger 100,000 times and a statement-level trigger once. Knowing this is a strong signal.

### 🎯 The honest trade-off answer

**Q: "When would you use a trigger, and when would you avoid one?"**

> "Triggers are right when the invariant must hold **no matter who writes** — including a DBA at a psql prompt, a data migration, or a second service hitting the same database. Audit logging is the canonical case: if it's in application code, anything that bypasses the app bypasses the audit, which defeats the purpose. `updated_at` maintenance and referential invariants that a CHECK constraint can't express are similar.
>
> What I'm wary of is **hidden control flow.** A trigger executes inside the caller's transaction, so it extends transaction duration and lock hold time. It's invisible in the application stack trace, so a developer debugging a slow INSERT sees nothing. Trigger chains — a trigger firing an update that fires another trigger — are genuinely hard to reason about, and recursion is a real risk. And they don't fire on `COPY` bypass paths or logical-replication apply in the way people assume.
>
> My rule: **triggers for data integrity that must survive every access path; application code for business logic.** If a trigger is sending an email or calling an API, that's wrong — that belongs outside the transaction. If a trigger is enforcing 'this column can never decrease,' that's exactly right.
>
> One pattern I do like: `AFTER` trigger writing to an outbox table plus `pg_notify`, so the transactional write and the side effect are decoupled but still atomic with the data change."

---

## 5. Stored procedures vs functions

Postgres 11 introduced `PROCEDURE` alongside `FUNCTION`. The distinction is asked surprisingly often:

| | FUNCTION | PROCEDURE |
|---|---|---|
| Called via | `SELECT fn()` | `CALL proc()` |
| Returns | A value or set | Nothing (can use `INOUT` params) |
| **Transaction control** | ❌ Cannot `COMMIT`/`ROLLBACK` | ✅ **Can** — the key reason it exists |
| Usable in a query | ✅ Yes | ❌ No |

```sql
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
    COMMIT;                          -- batched commits: only possible in a PROCEDURE
  END LOOP;
END; $$;
```

That batching pattern — commit every N rows so you don't hold a lock or bloat WAL — is a real production technique.

### Function volatility (a nice detail)

`IMMUTABLE` (same input → same output, always) | `STABLE` (constant within a statement) | `VOLATILE` (default; may change anytime). Declaring correctly lets the planner cache results and use expression indexes. An expression index **requires** an `IMMUTABLE` function.

### The stored-procedure debate

**For:** Runs next to the data (no network round-trips per row), enforced regardless of client, can be dramatically faster for set-heavy logic.
**Against:** Lives outside your Git repo unless you're disciplined, hard to unit test, hard to version and deploy, database-vendor lock-in, and it moves business logic away from where your team can review it.

> **Position to take:** "I keep business logic in the application, where it's testable and reviewable. I use database functions for data-local operations where moving the data to the app is the actual cost — bulk transformations, complex aggregations — and I keep them in migration files under version control so they're reviewed like any other code."

---

## 6. Join types (listed on your interview record)

| Join | Returns |
|---|---|
| `INNER` | Rows matching in both |
| `LEFT OUTER` | All left rows; NULLs where no right match |
| `RIGHT OUTER` | Mirror of LEFT |
| `FULL OUTER` | All rows from both; NULLs on either side |
| `CROSS` | Cartesian product |
| `SELF` | Table joined to itself (hierarchies) |
| `LATERAL` | Right side can reference left-side columns — a correlated subquery you can join to |
| `SEMI` / `ANTI` | Not written directly; produced by `EXISTS` / `NOT EXISTS` |

`LATERAL` is the one that marks experience — "top 3 orders per customer" is its killer use:

```sql
SELECT c.name, o.*
FROM customers c
CROSS JOIN LATERAL (
  SELECT * FROM orders WHERE customer_id = c.id
  ORDER BY total DESC LIMIT 3
) o;
```

⚠️ **`NOT IN` with NULLs** is a classic trap: if the subquery returns any NULL, `NOT IN` yields no rows at all (three-valued logic). **Use `NOT EXISTS`.**

---

## 7. Lab

1. Build the audit trigger from §4. Insert, update, and delete rows; inspect `audit_log`.
2. Add the `WHEN` clause version; confirm via `audit_log` that it doesn't fire on no-op updates.
3. Write a `BEFORE INSERT` trigger returning `NULL` for rows failing validation. Observe that the insert reports success while silently dropping rows — understand why that's dangerous.
4. Build the counter-cache trigger. Then run two concurrent transactions inserting comments on the *same* post and observe the lock contention.
5. Compare a row-level vs statement-level trigger on a 100,000-row `INSERT ... SELECT`. Time both.
6. Write the batched archive `PROCEDURE`. Confirm `COMMIT` fails if you convert it to a `FUNCTION`.
7. Demonstrate the `NOT IN` NULL trap and fix it with `NOT EXISTS`.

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

**Tomorrow: scaling relational databases — the second item the interviewer flagged ("level up knowledge of relational databases and best practices for scaling").**
