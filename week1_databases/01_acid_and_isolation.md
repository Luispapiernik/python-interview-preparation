# Day 1 — Transactions, ACID, and Isolation Levels

> **Why this file exists:** The interviewer wrote *"could not answer the ACID principles"* and listed *"Relational databases (ACID & CAP theorem)"* as your assigned homework. This is the single highest-probability question in your next interview. Do not leave this file until you can deliver §8 from memory.

---

## 1. What a transaction actually is

A **transaction** is a unit of work that the database promises to treat as a single, indivisible operation — even though it may touch many rows across many tables, and even though other transactions are running at the same time, and even though the machine may lose power halfway through.

```sql
BEGIN;
  UPDATE accounts SET balance = balance - 100 WHERE id = 'A';
  UPDATE accounts SET balance = balance + 100 WHERE id = 'B';
COMMIT;
```

Without transactional guarantees, a crash between the two `UPDATE`s destroys 100 units of money. With them, either both happen or neither does.

**The senior framing:** ACID is not a feature list. It is a *contract* between you and the database that lets you reason about concurrency and failure without writing that logic yourself. Every one of the four properties is a thing you would otherwise have to build by hand.

---

## 2. ACID, one property at a time

### A — Atomicity

**Claim:** A transaction is all-or-nothing. If any statement fails, every effect of the transaction is undone.

**What it protects against:** Partial writes. The classic case is the transfer above — a crash after the debit but before the credit.

**How Postgres implements it:** The Write-Ahead Log (WAL) plus MVCC. Every row version carries `xmin` (the transaction that created it) and `xmax` (the transaction that deleted it). A rollback doesn't physically undo anything — it just marks the transaction as aborted in the commit log (`pg_xact`), and every other transaction's visibility check then ignores rows stamped with that XID. Rollback is therefore *O(1)*, not proportional to the work done.

> **Common misconception to avoid:** Atomicity is *not* about concurrency. The "A" says nothing about other transactions. It is purely about the all-or-nothing boundary in the presence of failure or explicit `ROLLBACK`.

### C — Consistency

**Claim:** A transaction moves the database from one valid state to another valid state, where "valid" means all declared constraints hold.

**What it protects against:** Constraint violations — foreign keys pointing at nothing, `CHECK (balance >= 0)` being violated, unique keys duplicated.

**The honest senior take — say this in the interview:**
> "C is the odd one out. A, I, and D are properties the database engine provides. Consistency is really a property of *your application* — the database can only enforce the invariants you've declared as constraints. If your business rule is 'a user can't have more than three active subscriptions' and you never wrote that as a constraint, no amount of ACID compliance will enforce it. Kleppmann makes this point: C was arguably included to make the acronym pronounceable."

That answer alone signals seniority, because it shows you've thought past the checklist.

### I — Isolation

**Claim:** Concurrent transactions do not interfere with each other. In the strictest form (`SERIALIZABLE`), the result is as if they ran one after another in some serial order.

**What it protects against:** Race conditions between transactions. **This is the property that actually costs you in production**, and the one worth spending most of your interview answer on. See §3 and §4.

### D — Durability

**Claim:** Once `COMMIT` returns, the data survives crash, power loss, and process death.

**How Postgres implements it:** WAL, flushed to disk with `fsync` before `COMMIT` returns. The data pages themselves may still be dirty in shared buffers — recovery replays the WAL to reconstruct them.

**The interesting nuance:** Durability is tunable, and the tuning is a real engineering decision.

| Setting | Behaviour | Trade-off |
|---|---|---|
| `synchronous_commit = on` | WAL flushed to disk before COMMIT returns | Full durability, higher latency |
| `synchronous_commit = off` | COMMIT returns before WAL flush | Much faster; a crash can lose the last ~3× `wal_writer_delay` of commits. **Never loses consistency — only recent commits.** |
| `synchronous_commit = remote_apply` | Waits for a replica to apply | Survives loss of the whole primary node |

> 🎯 **Interview answer for D:** "Durability isn't binary in a distributed setting. Single-node durability means the WAL is fsynced. But if that node is destroyed, an fsync didn't help you — so in practice durability means synchronous replication to at least one other node, and you're choosing between commit latency and how many failures you can survive."

---

## 3. The anomalies isolation prevents

You must be able to name these and give an example of each. They are defined in the SQL standard, and the standard's isolation levels are *defined by which anomalies they forbid*.

### Dirty read
T1 reads a row that T2 has written but not yet committed. If T2 rolls back, T1 acted on data that never existed.

```
T1: BEGIN; UPDATE accounts SET balance = 500 WHERE id='A';
T2:                                   BEGIN; SELECT balance FROM accounts WHERE id='A';  -- reads 500
T1: ROLLBACK;                         -- the 500 never existed
```

### Non-repeatable read
T1 reads a row twice and gets different values, because T2 committed an `UPDATE` in between.

```
T1: BEGIN; SELECT balance FROM accounts WHERE id='A';   -- 100
T2:        BEGIN; UPDATE accounts SET balance=200 WHERE id='A'; COMMIT;
T1:        SELECT balance FROM accounts WHERE id='A';   -- 200. Same query, different answer.
```

### Phantom read
T1 runs the same *range query* twice and gets a different set of rows, because T2 committed an `INSERT` (or `DELETE`) matching the predicate.

```
T1: BEGIN; SELECT count(*) FROM orders WHERE total > 1000;  -- 5
T2:        BEGIN; INSERT INTO orders (total) VALUES (5000); COMMIT;
T1:        SELECT count(*) FROM orders WHERE total > 1000;  -- 6. A row appeared.
```

> **The distinction that gets asked:** Non-repeatable read is about *an existing row changing*. Phantom read is about *the set of rows matching a predicate changing*. Row-level locks can prevent the first; only predicate/range locks (or snapshot isolation) prevent the second.

### Lost update
Two transactions read the same value, both compute a new value from it, both write. One update silently vanishes.

```
T1: read counter = 5 ──> compute 6 ──> write 6
T2: read counter = 5 ──────────────> compute 6 ──> write 6   (T1's increment is lost)
```

**This is the one that bites payment systems.** The fix is `SELECT ... FOR UPDATE`, an atomic `UPDATE ... SET n = n + 1`, or an optimistic version column.

### Write skew
The subtle one, and the one that separates candidates. Two transactions read an overlapping set, each checks an invariant, each writes to a *different* row. Individually valid; together they break the invariant.

```
Rule: at least one doctor must be on call.
Currently: Alice and Bob are both on call.

T1 (Alice): SELECT count(*) FROM oncall WHERE on_call=true;  -- 2, ok to leave
T2 (Bob):   SELECT count(*) FROM oncall WHERE on_call=true;  -- 2, ok to leave
T1: UPDATE oncall SET on_call=false WHERE name='Alice'; COMMIT;
T2: UPDATE oncall SET on_call=false WHERE name='Bob';   COMMIT;

Result: zero doctors on call. Neither transaction did anything wrong on its own.
```

**Snapshot isolation does NOT prevent write skew.** Only true serializable isolation does. Mentioning this unprompted is a strong senior signal.

---

## 4. The four isolation levels

**What the SQL standard requires** (the minimum each level must prevent):

| Level | Dirty read | Non-repeatable read | Phantom |
|---|---|---|---|
| **Read Uncommitted** | Possible | Possible | Possible |
| **Read Committed** | Prevented | Possible | Possible |
| **Repeatable Read** | Prevented | Prevented | Possible |
| **Serializable** | Prevented | Prevented | Prevented |

The standard only talks about those three. Lost update and write skew were named later (Berenson et al., 1995) — and they're the ones that matter in payment code. **What PostgreSQL actually does** — the table to know by heart:

| Postgres level | Dirty read | Non-repeatable read | Phantom | Lost update (app reads, computes, writes) | Write skew |
|---|---|---|---|---|---|
| **Read Committed** (default) | Prevented | Possible | Possible | **Possible** — the second writer waits, then overwrites | Possible |
| **Repeatable Read** | Prevented | Prevented | **Prevented** | **Error 40001** for the second writer — retry | **Possible** |
| **Serializable** | Prevented | Prevented | Prevented | Error 40001 — retry | **Error 40001** — retry |

**In PostgreSQL, `READ UNCOMMITTED` behaves identically to `READ COMMITTED`.** Postgres's MVCC has no mechanism to expose uncommitted data, so dirty reads are impossible at any level. Say this — it shows you know Postgres specifically, not just the standard.

### The three PostgreSQL-specific facts that win points

**1. Postgres's default is `READ COMMITTED`.**
Each *statement* sees a snapshot taken at the start of that statement. Two `SELECT`s in the same transaction can therefore return different data. Most developers assume more isolation than they actually have.

**2. Postgres's `REPEATABLE READ` is actually Snapshot Isolation — and it prevents phantoms.**
The SQL standard permits phantoms at this level. Postgres takes one snapshot at the *transaction's* first statement and holds it, so phantoms cannot occur. Postgres is *stricter than the standard here.* The cost: a concurrent conflicting write causes your transaction to abort with `ERROR: could not serialize access due to concurrent update` (SQLSTATE `40001`), and **your application must be prepared to retry.**

**3. Postgres's `SERIALIZABLE` uses SSI — Serializable Snapshot Isolation.**
Not two-phase locking. It runs optimistically, tracks read/write dependencies between concurrent transactions, and aborts one if it detects a dangerous structure that could produce a non-serializable outcome. Readers never block writers and writers never block readers — you pay in aborts and retries instead of in lock waits.

> 🎯 **The answer that lands:** "Postgres defaults to Read Committed, which means each statement gets its own snapshot — so within one transaction, two identical SELECTs can disagree. Repeatable Read in Postgres is snapshot isolation, taken once per transaction, and unlike the SQL standard it does prevent phantoms. Serializable adds SSI on top, which catches write skew. The practical cost of going above Read Committed is that you must write retry logic for 40001 serialization failures — that's an application design decision, not a config flag you flip and forget."

### MySQL/InnoDB, for contrast

Default is `REPEATABLE READ`, and it prevents phantoms via **next-key locks** (gap locks + record locks) rather than via snapshot semantics. Different mechanism, similar outcome. Worth one sentence if asked to compare engines.

---

## 5. Under the hood: row versions, row locks and deadlocks

Isolation levels decide what a transaction *sees*. Locks decide who *waits*. You need both to explain any concurrency bug.

### What an UPDATE physically does (MVCC)

Postgres never overwrites a row in place. An `UPDATE` writes a **new row version** (a new *tuple*) with `xmin` = the updating transaction's ID, and stamps the old version's `xmax` with the same ID. A `DELETE` only sets `xmax`. Each transaction decides which versions it can see from its snapshot: "created by a transaction that committed before my snapshot, and not deleted by one that did".

Consequences you should be able to state:

- **Readers never block writers, writers never block readers** — readers just look at an older version.
- **Old versions pile up as dead tuples.** `VACUUM` (run automatically by *autovacuum*) marks their space reusable; it does not shrink the file (`VACUUM FULL` does, by rewriting the table under an exclusive lock).
- **A long-running transaction stops VACUUM from cleaning anything newer than its snapshot**, so one forgotten open transaction (an idle `BEGIN` in a notebook) bloats every busy table. `idle_in_transaction_session_timeout` exists for this.
- You can watch it: `SELECT ctid, xmin, xmax, * FROM accounts;` before and after an `UPDATE` — the `ctid` (physical location) changes.

### Writers do wait for writers — and what happens after the wait

Two transactions updating the **same row** can't both proceed: the second one **blocks** on the first one's row lock until it commits or rolls back. What happens next depends on the level:

- **Read Committed:** the waiting statement re-reads the **newest committed version** of the row, re-checks its `WHERE` clause, and applies its change on top. That's why `UPDATE accounts SET balance = balance - 30 WHERE id = 'A' AND balance >= 30` is safe in Read Committed — the arithmetic and the guard are evaluated against the latest value. It is also why the *application-side* version (`SELECT balance` → compute in Python → `UPDATE … SET balance = 70`) is **not** safe: the value 70 was computed from a stale read, and the database faithfully writes it.
- **Repeatable Read / Serializable:** the waiting transaction can't silently switch to a newer version (that would break its snapshot), so it fails with **40001** and you retry the whole transaction.

### Explicit row locks

| Clause | Use |
|---|---|
| `SELECT … FOR UPDATE` | "I'm going to change these rows" — blocks other `FOR UPDATE`/updates on them until you commit. The pessimistic fix for read-compute-write. |
| `FOR NO KEY UPDATE` / `FOR SHARE` / `FOR KEY SHARE` | Weaker modes; `FOR KEY SHARE` is what foreign-key checks take, so inserting a child row doesn't block updates to the parent's non-key columns. |
| `… NOWAIT` | Fail immediately (SQLSTATE `55P03`) instead of waiting. |
| `… SKIP LOCKED` | Skip rows someone else has locked. The standard way to build a **job queue on Postgres**: each worker runs `SELECT id FROM jobs WHERE state = 'ready' ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED` and gets a disjoint batch. Also how an outbox relay with several instances avoids double work. |
| `SET lock_timeout = '2s'` | Give up after a bounded wait — essential for migrations (below). |

**Advisory locks** are locks on an arbitrary number you choose, not on a row: `SELECT pg_try_advisory_xact_lock(42)` returns true for exactly one session until its transaction ends. Use them for "only one instance of this job may run" (a nightly reconciliation, a migration runner).

### Deadlocks

```
T1: UPDATE accounts SET … WHERE id = 'A';   -- locks A
T2: UPDATE accounts SET … WHERE id = 'B';   -- locks B
T1: UPDATE accounts SET … WHERE id = 'B';   -- waits for T2
T2: UPDATE accounts SET … WHERE id = 'A';   -- waits for T1  → cycle
```

Neither can proceed. After `deadlock_timeout` (1 s by default) Postgres checks the wait graph, finds the cycle, and aborts one transaction with **SQLSTATE `40P01`**; the other continues. Prevention is a design rule, not a setting: **always take locks in a consistent order** (e.g. lock the two accounts of a transfer in ascending id order: `SELECT … WHERE id IN ('A','B') ORDER BY id FOR UPDATE`). Treat 40P01 like 40001: retry the transaction.

### The lock that takes production down: DDL

`ALTER TABLE` usually needs an `ACCESS EXCLUSIVE` lock, which conflicts with everything, including plain `SELECT`. If a long query holds even a weak lock on the table, the `ALTER` waits — and **every new query queues behind the waiting `ALTER`**. A two-second migration becomes a full outage. The habit: `SET lock_timeout = '3s'` before migrations and retry, add indexes with `CREATE INDEX CONCURRENTLY`, and add constraints as `NOT VALID` then `VALIDATE CONSTRAINT` separately.

> 🎯 **Say this:** "MVCC means readers and writers don't block each other, but two writers on the same row still serialize on the row lock. In Read Committed the second writer re-evaluates against the latest version, so atomic `UPDATE … SET x = x - n WHERE x >= n` is safe while read-compute-write in the app is not. For queues I use `FOR UPDATE SKIP LOCKED`, and I avoid deadlocks by always locking rows in the same order."

---

## 6. Lab — see it with your own eyes

Run this. Do not just read it. Open **two** `psql` sessions side by side.

```bash
docker run --name pg-lab -e POSTGRES_PASSWORD=lab -p 5432:5432 -d postgres:16
docker exec -it pg-lab psql -U postgres    # do this twice, in two terminals
```

**Setup (session 1):**
```sql
CREATE TABLE accounts (id text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('A', 100), ('B', 100);
```

### Experiment 1 — prove Read Committed allows non-repeatable reads

| Session 1 | Session 2 |
|---|---|
| `BEGIN;` | |
| `SELECT balance FROM accounts WHERE id='A';` → `100` | |
| | `UPDATE accounts SET balance=200 WHERE id='A';` |
| `SELECT balance FROM accounts WHERE id='A';` → **`200`** | |
| `COMMIT;` | |

Same transaction, same query, two different answers. **This is your production default.**

### Experiment 2 — prove Repeatable Read fixes it

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | |
| `SELECT balance FROM accounts WHERE id='A';` → `200` | |
| | `UPDATE accounts SET balance=300 WHERE id='A';` |
| `SELECT balance FROM accounts WHERE id='A';` → **`200`** (snapshot held) | |
| `COMMIT;` | |

### Experiment 3 — trigger a serialization failure

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | `BEGIN ISOLATION LEVEL REPEATABLE READ;` |
| `UPDATE accounts SET balance=1 WHERE id='A';` | |
| | `UPDATE accounts SET balance=2 WHERE id='A';` *(blocks)* |
| `COMMIT;` | |
| | → `ERROR: could not serialize access due to concurrent update` |

**This error is the thing you must design for.** Write the retry loop:

```python
import psycopg
from psycopg import errors

def run_with_retry(conn_str, fn, max_attempts=5):
    """Retry on serialization failure (SQLSTATE 40001) with exponential backoff."""
    import time, random
    for attempt in range(max_attempts):
        try:
            with psycopg.connect(conn_str) as conn:
                conn.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
                with conn.transaction():
                    return fn(conn)
        except errors.SerializationFailure:
            if attempt == max_attempts - 1:
                raise
            # Full jitter backoff — avoids retry storms under contention
            time.sleep(random.uniform(0, 0.05 * (2 ** attempt)))
    raise RuntimeError("unreachable")
```

### Experiment 4 — reproduce write skew, then prevent it

```sql
CREATE TABLE oncall (name text PRIMARY KEY, on_call boolean);
INSERT INTO oncall VALUES ('alice', true), ('bob', true);
```

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | `BEGIN ISOLATION LEVEL REPEATABLE READ;` |
| `SELECT count(*) FROM oncall WHERE on_call;` → `2` | `SELECT count(*) FROM oncall WHERE on_call;` → `2` |
| `UPDATE oncall SET on_call=false WHERE name='alice';` | `UPDATE oncall SET on_call=false WHERE name='bob';` |
| `COMMIT;` | `COMMIT;` |

Now `SELECT count(*) FROM oncall WHERE on_call;` → **`0`**. Invariant broken, no error raised.

**Rerun the identical sequence with `ISOLATION LEVEL SERIALIZABLE`.** The second `COMMIT` fails with `could not serialize access due to read/write dependencies among transactions`. That is SSI catching the dangerous dependency structure. Seeing this once will fix it in your memory permanently.

### Experiment 5 — cause a deadlock on purpose

| Session 1 | Session 2 |
|---|---|
| `BEGIN;` | `BEGIN;` |
| `UPDATE accounts SET balance=balance-1 WHERE id='A';` | |
| | `UPDATE accounts SET balance=balance-1 WHERE id='B';` |
| `UPDATE accounts SET balance=balance+1 WHERE id='B';` *(waits for session 2)* | |
| | `UPDATE accounts SET balance=balance+1 WHERE id='A';` *(waits for session 1 → cycle)* |
| | → after about a second, one of the two gets `ERROR: deadlock detected` |

MVCC didn't prevent it: these are two *writers*. Now repeat it with both sessions updating `A` first and `B` second. The second session simply waits, and nobody dies — that is what "consistent lock order" buys.

### Experiment 6 — a forgotten transaction stops VACUUM

```sql
CREATE TABLE bloat AS SELECT g AS id, repeat('x', 100) AS payload FROM generate_series(1, 200000) g;
```

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | |
| `SELECT count(*) FROM bloat;` *(the snapshot is taken here — now leave it open)* | |
| | `UPDATE bloat SET payload = 'y' WHERE id % 2 = 0;` |
| | `VACUUM VERBOSE bloat;` → reports 100,000 dead rows that **cannot be removed yet** |
| `COMMIT;` | |
| | `VACUUM VERBOSE bloat;` → now they are removed |

Session 1 did nothing but read, once — and it kept 100,000 dead versions alive. That is what an idle transaction in a notebook does to a production table.

---

## 7. Connecting this to your own work

The interviewer's note said your main experience is NoSQL. Your CV says otherwise about the *problem domain* — so bridge them explicitly:

> "At Bold I work on payment authorizations, voids, and reversions. Those are exactly the operations where isolation level matters: a void arriving concurrently with a reversal is a lost-update problem. The reason I care about `SELECT ... FOR UPDATE` versus an optimistic version column isn't academic — it's whether two concurrent state transitions on the same transaction record can both succeed and leave the payment in an impossible state."

And on idempotency, from Headcount365:

> "The middleware I built had to be idempotent across vendor APIs that would happily process the same request twice. The database-side answer is a unique constraint on an idempotency key, and then treating the unique-violation as success rather than error. That's using the D and the I in ACID as an application-level correctness tool."

---

## 8. 🎯 The 90-second answer — memorise the shape, not the words

**Q: "Can you explain the ACID properties?"**

> "ACID is the contract a relational database gives a transaction so you don't have to build concurrency and crash-recovery yourself.
>
> **Atomicity** — all-or-nothing. Postgres gets this from MVCC plus the WAL: a rollback just marks the transaction aborted, so it's constant-time regardless of how much work was done.
>
> **Consistency** — the transaction leaves the database satisfying every declared constraint. I'd flag that this one is really a property of the application, since the engine can only enforce invariants you actually declared.
>
> **Isolation** — concurrent transactions don't interfere. This is the one that costs you in practice, because it's a spectrum, not a boolean. Postgres defaults to Read Committed, which gives a fresh snapshot per statement — so two identical SELECTs in one transaction can disagree. Repeatable Read gives one snapshot per transaction and, unlike the SQL standard, prevents phantoms. Serializable adds SSI, which is what you need to catch write skew.
>
> **Durability** — once COMMIT returns, it survives a crash, via fsynced WAL. Though in a replicated setup durability really means synchronous replication, because an fsync on a node you just lost doesn't help.
>
> The practical senior point is that anything above Read Committed means your application must handle SQLSTATE 40001 and retry. That's a design decision, not a config toggle."

**Follow-ups they will ask — have one line ready for each:**

- *"What's the difference between a non-repeatable read and a phantom read?"* → Existing row changes vs. the set of matching rows changes.
- *"What is write skew?"* → Two transactions read an overlapping set, check an invariant, write to different rows; individually valid, jointly invalid. Snapshot isolation doesn't stop it; serializable does.
- *"How would you prevent a lost update?"* → `SELECT FOR UPDATE` (pessimistic), atomic `UPDATE ... SET n = n + 1`, or a version column with a `WHERE version = ?` guard (optimistic). Choice depends on contention: pessimistic under high contention, optimistic under low.
- *"Does Postgres support Read Uncommitted?"* → You can request it, but it silently behaves as Read Committed; MVCC makes dirty reads structurally impossible.
- *"When would you choose Serializable?"* → When invariants span multiple rows and can't be expressed as a constraint. Cost is retries under contention, so it needs a retry policy with jittered backoff.

---

## 9. Self-check before moving on

Answer these out loud, in English, without looking:

1. Why is Postgres's rollback O(1)?
2. Which ACID property is arguably not the database's job, and why?
3. Postgres default isolation level — and what specifically can go wrong at it?
4. How does Postgres's Repeatable Read differ from the SQL standard's?
5. Give a concrete example of write skew.
6. What is SQLSTATE 40001 and whose responsibility is it?
7. Why doesn't `synchronous_commit = off` risk *inconsistency*, only *lost commits*?
8. Two ways to prevent lost update, and when you'd pick each.
9. In Read Committed, why is `UPDATE … SET balance = balance - 30 WHERE balance >= 30` safe while read-in-Python-then-write is not?
10. What does `FOR UPDATE SKIP LOCKED` give a job queue, and what does a deadlock look like — how do you prevent one?
11. Why can one forgotten open transaction bloat every busy table?

If you hesitated on any, reread that section now. **Tomorrow: CAP and PACELC — the other explicitly flagged gap.**
