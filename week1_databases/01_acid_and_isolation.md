# Day 1 — Transactions, ACID, and Isolation Levels

> **Why this file exists:** The interviewer wrote *"could not answer the ACID principles"* and listed *"Relational databases (ACID & CAP theorem)"* as your assigned homework. This is the single highest-probability question in your next interview. Do not leave this file until you can deliver §8 from memory.

**How to use this chapter.** §1 and §2 define the words. §3 shows every concurrency bug as a timeline with real values. §4 says which isolation level stops which bug and why. §5 explains the locks underneath and gives the retry code. §6 is the lab: two terminals, every bug reproduced. §7 to §9 are for the interview.

**What you need before you start.** From `foundations/04_database_internals.md` §4 and §5: PostgreSQL writes every change to a log on disk, the *write-ahead log* (WAL), before the change counts as committed; and it keeps several versions of a row at the same time, a technique called *multi-version concurrency control* (MVCC). Both ideas are repeated briefly below, where they are used.

All examples share one small table. Amounts are whole francs to keep the arithmetic visible. In real payment code use integer cents or `numeric`, never floating point.

```sql
CREATE TABLE accounts (id text PRIMARY KEY, balance int NOT NULL);
INSERT INTO accounts VALUES ('A', 100), ('B', 100);
```

---

## 1. What a transaction actually is

### 1.1 The problem: work that is only half done

A transfer of 100 from account A to account B needs two statements:

```sql
UPDATE accounts SET balance = balance - 100 WHERE id = 'A';
UPDATE accounts SET balance = balance + 100 WHERE id = 'B';
```

Suppose the server loses power between them. A has been debited, B has not been credited, and 100 francs no longer exist anywhere. No single line of this code is wrong. The mistake is that two changes that only make sense together were sent as two independent changes.

A second problem needs no crash. If a report sums all balances between the two statements, it sees 100 francs missing. The state is temporary, but the report is wrong permanently.

### 1.2 The definition

A **transaction** is a group of statements that the database treats as one indivisible unit. That promise holds even though the group may touch many rows in many tables, even though other transactions run at the same time, and even though the machine may lose power halfway through.

```sql
BEGIN;
  UPDATE accounts SET balance = balance - 100 WHERE id = 'A';
  UPDATE accounts SET balance = balance + 100 WHERE id = 'B';
COMMIT;
```

- `BEGIN` opens the transaction.
- `COMMIT` ends it and makes all its changes permanent and visible to others.
- `ROLLBACK` ends it and discards all its changes.

If the connection drops before the server receives `COMMIT`, or the server crashes before the commit is safely on disk, the database behaves as if you had sent `ROLLBACK`. If the connection drops *while* `COMMIT` is running, the client cannot know the result (§5.5).

### 1.3 Where transactions begin and end in practice

**In `psql`** (the PostgreSQL command-line client), a statement sent without `BEGIN` is its own transaction: it commits by itself when it succeeds. This mode is called **autocommit**. The prompt tells you where you are:

```text
postgres=#      no transaction open
postgres=*#     inside a transaction
postgres=!#     inside a transaction that has failed; only ROLLBACK is accepted
```

**In psycopg 3** (the PostgreSQL driver for Python), the default is the opposite. The first `execute()` on a connection silently sends `BEGIN`, even for a `SELECT`, and the transaction stays open until you call `commit()`, call `rollback()` or leave the `with psycopg.connect(...)` block. The clearest style is to open the connection in autocommit mode and mark each transaction explicitly:

```python
import psycopg

DSN = "postgresql://postgres:lab@127.0.0.1:5432/postgres"


def transfer(conn: psycopg.Connection, source: str, target: str, amount: int) -> None:
    with conn.transaction():  # sends BEGIN
        conn.execute(
            "UPDATE accounts SET balance = balance - %s WHERE id = %s", (amount, source)
        )
        conn.execute(
            "UPDATE accounts SET balance = balance + %s WHERE id = %s", (amount, target)
        )
    # leaving the block sends COMMIT; an exception inside it sends ROLLBACK


with psycopg.connect(DSN, autocommit=True) as conn:
    transfer(conn, "A", "B", 100)
```

`DSN` is the *data source name*: the connection string with user, password, host, port and database. The `%s` markers are parameters. The driver sends the values separately from the SQL text, so a value can never be executed as SQL.

**In Django**, autocommit is also the default, and `with transaction.atomic():` marks the transaction.

### 1.4 The section in one minute

A transaction is a unit of work that the database treats as a single, indivisible operation. Without it, a crash between the two `UPDATE`s of a transfer destroys 100 units of money. With it, either both happen or neither does.

**The senior framing:** ACID is not a feature list. It is a *contract* between you and the database that lets you reason about concurrency and failure without writing that logic yourself. Every one of the four properties is a thing you would otherwise have to build by hand.

---

## 2. ACID, one property at a time

ACID stands for **Atomicity, Consistency, Isolation, Durability**. Each letter answers a different question:

| Letter | The question it answers | Example of what goes wrong without it |
|---|---|---|
| Atomicity | What if my transaction stops halfway? | A debited, B never credited |
| Consistency | What if the result breaks a rule? | An order that points to a customer who does not exist |
| Isolation | What if somebody else is working at the same time? | Two withdrawals both see 100 and both succeed |
| Durability | What if the machine dies right after `COMMIT`? | The customer saw "paid", the database forgot it |

### 2.1 A — Atomicity

**Claim:** A transaction is all-or-nothing. Either every effect is kept, or none is.

**What it protects against:** Partial writes. The classic case is the transfer above: a crash after the debit but before the credit.

**What you see in `psql`.** A failed statement poisons the whole transaction in PostgreSQL:

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 'A';
SELECT 1 / 0;
SELECT balance FROM accounts WHERE id = 'A';
COMMIT;
```

Expected output:

```text
BEGIN
UPDATE 1
ERROR:  division by zero
ERROR:  current transaction is aborted, commands ignored until end of transaction block
ROLLBACK
```

Read the last line again. You typed `COMMIT` and PostgreSQL answered `ROLLBACK`, because a failed transaction can only be rolled back. The debit is gone. (§5.7 shows *savepoints*, the way to recover from one failed statement without losing the rest.)

**How PostgreSQL implements it.** The mechanism has three parts:

1. Every transaction that writes gets a number, its **transaction ID** (XID).
2. PostgreSQL never overwrites a row in place. An `UPDATE` writes a new **row version** (also called a *tuple*). Each version carries two hidden columns: `xmin`, the XID that created it, and `xmax`, the XID that deleted or replaced it.
3. A small structure called the **commit log** (stored in the directory `pg_xact`) keeps the status of each XID: in progress, committed or aborted.

When another transaction meets a row version, it looks up the status of the version's `xmin`. If that transaction aborted, the version is ignored.

```text
Transaction 740 debits A, then rolls back:

  version 1: balance=100   xmin=700 (committed)   xmax=740 (aborted)  -> still the valid version
  version 2: balance=0     xmin=740 (aborted)                         -> ignored by everybody
```

So a rollback does not physically undo anything. It marks one XID as aborted, and all versions stamped with it become invisible at once. That is why rollback takes constant time, written O(1): it does not depend on how many rows were changed. The dead versions stay on disk until cleanup (§5.1).

A crash works the same way. After a restart PostgreSQL replays the WAL. A transaction with no commit record in the log counts as aborted, so its versions are ignored too.

> **Common misconception to avoid:** Atomicity is *not* about concurrency. The "A" says nothing about other transactions. It is purely about the all-or-nothing boundary in the presence of failure or explicit `ROLLBACK`.

**What atomicity does not cover.** Anything outside the database. An e-mail that was sent, a request to a card acquirer, or a message published to a broker does not roll back. Inside PostgreSQL there is one famous exception: **sequences**, the counters behind `serial` and identity columns. A number taken from a sequence is not returned when the transaction rolls back, so ids have gaps. Never use a sequence where a gap-free number is a legal requirement, such as invoice numbers.

### 2.2 C — Consistency

**Claim:** A transaction moves the database from one valid state to another valid state, where "valid" means that all declared constraints hold.

A **constraint** is a rule you write in the schema and the database checks on every change:

| Constraint | The rule it enforces |
|---|---|
| `NOT NULL` | the column must have a value |
| `UNIQUE`, `PRIMARY KEY` | no two rows with the same value |
| `FOREIGN KEY` | the referenced row must exist |
| `CHECK (balance >= 0)` | an expression over the row must not be false |
| `EXCLUDE` | no two rows may conflict, for example two overlapping bookings |

**What it protects against:** foreign keys that point at nothing, a negative balance, duplicated unique keys.

```sql
ALTER TABLE accounts ADD CONSTRAINT balance_not_negative CHECK (balance >= 0);
UPDATE accounts SET balance = balance - 500 WHERE id = 'A';
```

Expected output:

```text
ALTER TABLE
ERROR:  new row for relation "accounts" violates check constraint "balance_not_negative"
DETAIL:  Failing row contains (A, -400).
```

The database can only protect rules it knows. "A customer may have at most three active subscriptions" is not one of the forms above, because it counts several rows. If only your Python code checks it, two concurrent requests can both see two subscriptions and both add a third and a fourth. §3.7 shows this bug in detail.

**The honest senior take — say this in the interview:**
> "C is the odd one out. A, I, and D are properties the database engine provides. Consistency is really a property of *your application* — the database can only enforce the invariants you've declared as constraints. If your business rule is 'a user can't have more than three active subscriptions' and you never wrote that as a constraint, no amount of ACID compliance will enforce it. Kleppmann makes this point in *Designing Data-Intensive Applications*, where he quotes Joe Hellerstein's remark that the C was put in to make the acronym work."

That answer alone signals seniority, because it shows you've thought past the checklist. An **invariant**, in case they ask, is a condition that must be true before and after every transaction.

### 2.3 I — Isolation

**Claim:** Concurrent transactions do not interfere with each other. In the strictest form (`SERIALIZABLE`), the result is the same as if they had run one after another in some order.

**What it protects against:** race conditions between transactions. A **race condition** is a bug whose result depends on the timing of concurrent operations.

Two transactions are **concurrent** when their lifetimes overlap: each one starts before the other has finished. They do not need to run at the same microsecond. Two HTTP requests that each hold a transaction open for 50 ms overlap easily under load.

Full isolation costs waiting or retries, so databases offer weaker levels and let you choose. This makes isolation a scale, not a yes-or-no property. **It is the property that actually costs you in production**, and the one worth spending most of your interview answer on. §3 shows the bugs, §4 the levels.

### 2.4 D — Durability

**Claim:** Once `COMMIT` returns, the data survives a crash, a power loss and the death of the process.

**How PostgreSQL implements it.** A table lives in 8 KB pages, and one transaction may touch pages in many places. Writing all of them to disk at every commit would be slow, because the writes are scattered. PostgreSQL does this instead:

1. The changed pages stay in memory (in *shared buffers*). A page that is newer in memory than on disk is called **dirty**.
2. A description of each change is appended to the WAL, one sequential file.
3. At `COMMIT`, the WAL is flushed with `fsync`, the system call that forces data out of the operating system's memory and onto the storage device.
4. Only then does the client receive `COMMIT`. The dirty pages are written later, in the background.

If the machine crashes after step 4, recovery reads the WAL and repeats the changes that had not reached the pages. `foundations/04_database_internals.md` §4 walks through each crash point.

**The interesting nuance:** durability is tunable, and the tuning is a real engineering decision. The setting is `synchronous_commit`, and you can change it per transaction with `SET LOCAL synchronous_commit = off;`.

| Setting | `COMMIT` returns when… | Trade-off |
|---|---|---|
| `on` (default) | the local WAL is flushed; if a synchronous standby is configured, the standby has flushed it too | Full durability, higher latency |
| `off` | before the WAL is flushed | Much faster; a crash can lose the most recent commits |
| `local` | the local WAL is flushed, without waiting for any standby | Safe against a crash, not against losing the machine |
| `remote_write` | a synchronous standby has received the WAL and handed it to its operating system, without flushing it | Between `local` and `on`: lost only if the primary and the standby's machine fail together |
| `remote_apply` | a synchronous standby has also applied the change | Survives loss of the primary; the change is readable on that standby; slowest |

A **standby** is a second server that keeps a copy by replaying the primary's WAL. It counts as *synchronous* only if it is listed in the setting `synchronous_standby_names`. If that list is empty, which is the default, `on`, `remote_write` and `remote_apply` all wait for the local disk and nothing else.

**How much can `off` lose?** A background process, the *WAL writer*, flushes the log every `wal_writer_delay`, 200 ms by default. The documentation gives three times that value as the worst case: 3 × 200 ms = 600 ms of commits. **It never makes the data inconsistent.** WAL is written in order, so a crash cuts off the end of the log. The lost transactions disappear completely, as if they had been rolled back. You never keep the credit and lose the debit. (Compare `fsync = off`, a different setting, which can corrupt the whole database.)

**What durability does not cover.** An fsynced WAL does not help if the disk or the whole data centre is lost: that needs replication. And it does not help against `DELETE FROM accounts;` typed by mistake, which is replicated faithfully: that needs backups.

> 🎯 **Interview answer for D:** "Durability isn't binary in a distributed setting. Single-node durability means the WAL is fsynced. But if that node is destroyed, an fsync didn't help you — so in practice durability means synchronous replication to at least one other node, and you're choosing between commit latency and how many failures you can survive."

### 2.5 The section in one minute

- **Atomicity:** all or nothing. PostgreSQL marks the transaction ID as aborted and everybody ignores its row versions, so rollback is O(1).
- **Consistency:** declared constraints hold after every transaction. Undeclared rules are your job.
- **Isolation:** concurrent transactions behave as if separate, to a degree you choose with the isolation level.
- **Durability:** the WAL is flushed before `COMMIT` returns. `synchronous_commit = off` trades up to about 600 ms of recent commits for speed, never consistency. Losing the machine needs a synchronous standby.

---

## 3. The anomalies isolation prevents

An **anomaly** is a result that could not happen if the transactions ran one after another. You must be able to name these and give an example of each. The first three are defined in the SQL standard, and the standard's isolation levels are *defined by which anomalies they forbid*.

**How to read the timelines.** T1 and T2 are two transactions in two sessions. Time runs downwards. Every example starts from `A = 100`, `B = 100` unless it says otherwise. The word *stored* means the newest committed value.

### 3.1 Dirty read

T2 reads a value that T1 has written but not yet committed. If T1 rolls back, T2 acted on data that never existed.

```text
time  T1                                    T2                                   stored A
 1    BEGIN                                                                      100
 2    UPDATE A SET balance = 500                                                 100
 3                                          BEGIN
 4                                          SELECT balance of A -> 500  (dirty)  100
 5                                          approves a purchase of 400
 6    ROLLBACK                                                                   100
```

At step 5, T2 approved a purchase of 400 for an account that never held more than 100. PostgreSQL never allows step 4: T2 reads 100 there, at every isolation level. MySQL can show the 500 if you ask for `READ UNCOMMITTED`.

A related anomaly is the **dirty write**: overwriting a value that another transaction has written but not committed. Every serious database prevents it at every level, by making the second writer wait (§5.2).

### 3.2 Non-repeatable read

T1 reads a row twice and gets different values, because T2 committed an `UPDATE` in between.

```text
time  T1                                    T2                                   stored A
 1    BEGIN                                                                      100
 2    SELECT balance of A -> 100                                                 100
 3                                          BEGIN
 4                                          UPDATE A SET balance = 200           100
 5                                          COMMIT                               200
 6    SELECT balance of A -> 200                                                 200
 7    COMMIT
```

Nothing dirty happened: 200 was committed when T1 read it. The problem is that T1 may have made a decision at step 2 and continued at step 6 with a different fact.

**The version that hurts: read skew.** T1 does not even need to read the same row twice. Suppose a report adds up all balances with two queries while a transfer of 50 commits between them:

```text
time  T1 (report)                           T2 (transfer 50 from B to A)         stored A, B
 1    BEGIN                                                                      100, 100
 2    SELECT balance of A -> 100                                                 100, 100
 3                                          BEGIN
 4                                          UPDATE A SET balance = 150
 5                                          UPDATE B SET balance = 50
 6                                          COMMIT                               150,  50
 7    SELECT balance of B -> 50                                                  150,  50
 8    total = 100 + 50 = 150                                                     (true total: 200)
```

T1 saw A before the transfer and B after it. The total of 150 was never true at any moment. This is how a reconciliation job reports a difference that does not exist. The cure is one snapshot for the whole report, which is `REPEATABLE READ` (§4.4).

### 3.3 Phantom read

T1 runs the same *range query* twice and gets a different set of rows, because T2 committed an `INSERT` (or `DELETE`, or an `UPDATE` that moved a row in or out of the range).

```text
time  T1                                                    T2                                       matching rows
 1    BEGIN                                                                                          5
 2    SELECT count(*) FROM orders WHERE total > 1000 -> 5                                            5
 3                                                          BEGIN
 4                                                          INSERT INTO orders (total) VALUES (5000)
 5                                                          COMMIT                                   6
 6    SELECT count(*) FROM orders WHERE total > 1000 -> 6                                            6
```

A row appeared. It is called a phantom because at step 2 it did not exist, so there was nothing T1 could have locked.

> **The distinction that gets asked:** Non-repeatable read is about *an existing row changing*. Phantom read is about *the set of rows matching a predicate changing* (a **predicate** is the condition in the `WHERE` clause). Row-level locks can prevent the first; only predicate or range locks, or a snapshot, prevent the second.

### 3.4 Lost update

Two transactions read the same value, both compute a new value from it in application code, and both write. One update silently vanishes. Here two withdrawals of 30 and 50 hit an account with 100:

```text
time  T1 (withdraw 30)                      T2 (withdraw 50)                     stored A
 1    BEGIN                                 BEGIN                                100
 2    SELECT balance of A -> 100                                                 100
 3                                          SELECT balance of A -> 100           100
 4    Python: 100 - 30 = 70                 Python: 100 - 50 = 50
 5    UPDATE A SET balance = 70                                                  100
 6                                          UPDATE A SET balance = 50   (waits)  100
 7    COMMIT                                                                      70
 8                                          the wait ends, writes 50              70
 9                                          COMMIT                                50
```

The customer took out 30 + 50 = 80 and the account shows 50 instead of 20. The bank lost 30. Every read returned committed data and no error was raised.

**This is the one that bites payment systems.** The name for the pattern is *read-modify-write*. There are three standard fixes:

1. **Atomic update.** Let the database do the arithmetic in one statement: `UPDATE accounts SET balance = balance - 30 WHERE id = 'A' AND balance >= 30`. Then check that one row was changed.
2. **Pessimistic lock.** Read with `SELECT … FOR UPDATE`, so the second transaction waits *before* it reads. "Pessimistic" because you assume a conflict will happen.
3. **Optimistic version column.** Read without a lock, and write only if nobody changed the row in the meantime. "Optimistic" because you assume a conflict is rare.

§5.4 shows all three with complete code and says when to pick each.

### 3.5 Write skew

This is the subtle one, and the one that separates candidates. Two transactions read an overlapping set of rows, each checks an invariant, and each writes to a *different* row. Each is valid alone. Together they break the invariant.

The standard example is a hospital. Rule: at least one doctor must be on call. Alice and Bob are both on call, and both feel ill at the same moment.

```text
time  T1 (Alice)                                T2 (Bob)                                  on call (stored)
 1    BEGIN                                     BEGIN                                     Alice, Bob
 2    count doctors on call -> 2, may leave                                               Alice, Bob
 3                                              count doctors on call -> 2, may leave     Alice, Bob
 4    UPDATE … on_call = false for Alice                                                  Alice, Bob
 5                                              UPDATE … on_call = false for Bob          Alice, Bob
 6    COMMIT                                                                              Bob
 7                                              COMMIT                                    nobody
```

T2 does not wait at step 5, because Bob's row is not Alice's row: there is no write conflict to detect. The decision of each transaction was based on a fact that the other one made false.

The same shape in a business system:

- Two withdrawals from *two different* accounts of a customer, where the rule is "the sum of both accounts must stay positive".
- Two bookings of the same meeting room for overlapping times: each checks that the room is free, each inserts its own row.
- Two requests that each see two active subscriptions out of a maximum of three, and each add one.

**Snapshot isolation does NOT prevent write skew.** Only true serializable isolation does, or an explicit lock or constraint. Mentioning this unprompted is a strong senior signal.

### 3.6 Lost update and write skew side by side

People mix these up, so keep one table in mind:

| | Lost update | Write skew |
|---|---|---|
| Rows read | the same row | overlapping rows |
| Rows written | the **same** row | **different** rows |
| What breaks | one change is overwritten | a rule across several rows |
| Row lock on the written row helps? | yes, if taken before the read | no, each locks its own row |
| PostgreSQL `REPEATABLE READ` | detects it (error 40001) | does not detect it |

### 3.7 Rules that count rows that do not exist yet

The subscription and booking cases have one more difficulty. With the doctors you can lock both existing rows. With "is the room free?" the dangerous fact is the *absence* of a row, and you cannot lock a row that is not there. `SELECT … FOR UPDATE` that returns zero rows locks nothing. Your options are:

- **A constraint.** `UNIQUE` for "one per key", or an exclusion constraint for "no overlap". This is the best choice when the rule fits, because no code path can forget it.
- **Lock a parent row.** For the subscription limit, `SELECT … FROM customers WHERE id = 7 FOR UPDATE` first. All requests for customer 7 then queue up; other customers are not affected.
- **An advisory lock** on a number you derive from the customer or the room (§5.6).
- **`SERIALIZABLE`** plus retries (§4.5).

### 3.8 The section in one minute

| Anomaly | One sentence |
|---|---|
| Dirty read | I read a value that was never committed. |
| Non-repeatable read | I read the same row twice and it changed. |
| Read skew | I read two related rows at different moments and the pair was never true. |
| Phantom | I ran the same condition twice and a row appeared or disappeared. |
| Lost update | We both read, both computed, both wrote the same row; one change vanished. |
| Write skew | We both checked a rule, wrote different rows, and together broke it. |

---

## 4. The four isolation levels

### 4.1 What the SQL standard requires

An **isolation level** is a setting per transaction that says which anomalies you accept in exchange for less waiting and fewer errors. The SQL standard defines four levels by the *minimum* each one must prevent:

| Level | Dirty read | Non-repeatable read | Phantom |
|---|---|---|---|
| **Read Uncommitted** | Possible | Possible | Possible |
| **Read Committed** | Prevented | Possible | Possible |
| **Repeatable Read** | Prevented | Prevented | Possible |
| **Serializable** | Prevented | Prevented | Prevented |

Two remarks. First, a database may prevent *more* than the minimum, and PostgreSQL does. Second, Serializable is defined by more than this table: the outcome must equal some serial order, one transaction after another. That rules out every anomaly, named or not.

The other three levels talk only about those three anomalies. Lost update and write skew got their place in the discussion later, in a 1995 paper by Berenson and others that criticised the standard's definitions. They are the ones that matter in payment code.

### 4.2 What PostgreSQL actually does

This is the table to know by heart:

| Postgres level | Dirty read | Non-repeatable read | Phantom | Lost update (app reads, computes, writes) | Write skew |
|---|---|---|---|---|---|
| **Read Committed** (default) | Prevented | Possible | Possible | **Possible** — the second writer waits, then overwrites | Possible |
| **Repeatable Read** | Prevented | Prevented | **Prevented** | **Error 40001** for the second writer — retry | **Possible** |
| **Serializable** | Prevented | Prevented | Prevented | Error 40001 — retry | **Error 40001** — retry |

**40001** is an **SQLSTATE**: a five-character error code defined by the SQL standard. Your code should test the code, not the message text, because messages change and can be translated. 40001 is called `serialization_failure` and means "I could not run this safely next to the others; run it again".

All rows of the table follow from two questions: *when is the snapshot taken?* and *what happens when I write a row that somebody changed after my snapshot?* A **snapshot** is a note of which transactions had committed at one moment. A query sees a row version only if its creator had committed by then. (Your own transaction's earlier changes are always visible to you.)

```text
                 T2 commits A=200        T2 commits A=300
                        |                       |
T1  BEGIN ---- SELECT --+------- SELECT --------+------ SELECT ---- COMMIT

READ COMMITTED     snapshot 1       snapshot 2             snapshot 3
                   sees 100         sees 200               sees 300

REPEATABLE READ    snapshot 1 ----------- the same ------------>
and SERIALIZABLE   sees 100         sees 100               sees 100
```

How to choose a level and check it:

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ;
SHOW transaction_isolation;      -- prints: repeatable read
COMMIT;

SET default_transaction_isolation = 'serializable';   -- for the rest of this session
```

The level must be set before the first query of the transaction. Afterwards PostgreSQL refuses with an error, because the snapshot already exists.

**Read Uncommitted.** You can ask for it, but **in PostgreSQL `READ UNCOMMITTED` behaves identically to `READ COMMITTED`.** Visibility is decided by the commit status of the version's creator, and PostgreSQL offers no mode that skips that check. Dirty reads are therefore impossible at any level. Say this: it shows you know PostgreSQL specifically, not only the standard.

### 4.3 Read Committed: one snapshot per statement

This is PostgreSQL's default. Each *statement* sees what was committed when that statement started. Two `SELECT`s in the same transaction can therefore return different data. Most developers assume more isolation than they actually have.

**When a statement writes, one more rule applies.** Suppose an `UPDATE` finds its target row through its snapshot, but another transaction has changed that row and not yet committed. The `UPDATE` waits. After the other transaction commits, PostgreSQL does three things:

1. It fetches the **newest committed version** of that row.
2. It evaluates the `WHERE` clause again on that version.
3. If the row still matches, it applies the change on top of the new version. If not, it skips the row.

This is why the atomic update is safe. Here are the two withdrawals of §3.4, written as one statement each:

```text
time  T1                                                T2                                               stored A
 1    UPDATE … balance = balance - 30
      WHERE id='A' AND balance >= 30                                                                     100
 2                                                      UPDATE … balance = balance - 50
                                                        WHERE id='A' AND balance >= 50   (waits)         100
 3    COMMIT                                                                                              70
 4                                                      re-reads A: 70. 70 >= 50 is true. 70 - 50 = 20    70
 5                                                      COMMIT                                            20
```

The result is 20, which is correct. If T2 had asked for 80, step 4 would have found `70 >= 80` false and reported `UPDATE 0`. Your code must check that count.

**The trap: the re-check covers only the rows the statement was already looking at.** It does not search the table again. Suppose a table `jobs` has two rows with `attempts` 2 and 3:

```text
time  T1                                       T2                                       attempts (stored)
 1    UPDATE jobs SET attempts = attempts + 1                                           2, 3
 2                                             DELETE FROM jobs WHERE attempts = 3
                                               finds only the second row, waits         2, 3
 3    COMMIT                                                                            3, 4
 4                                             re-checks that row: 4 = 3 is false
                                               -> DELETE 0                              3, 4
```

There was a row with `attempts = 3` before and there is one after, yet the `DELETE` removed nothing. The first row was 2 in T2's snapshot, so T2 never considered it. For updates of a row chosen by its primary key this effect does not matter. For statements with complex conditions on busy tables, it does.

### 4.4 Repeatable Read: one snapshot per transaction

PostgreSQL takes the snapshot at the *first query* of the transaction and keeps it to the end. Note the detail: `BEGIN` alone takes no snapshot. If you open a transaction, wait a minute and then query, you see the data as of the query.

This technique is called **snapshot isolation**. It has two consequences.

**Reads are perfectly stable.** No non-repeatable reads, no read skew, and no phantoms either, because a row inserted later is not in the snapshot. The SQL standard permits phantoms at this level. PostgreSQL is *stricter than the standard here.* This makes the level ideal for reports and exports.

**Writes to a changed row fail.** If your transaction tries to update, delete or lock a row that somebody else changed after your snapshot, PostgreSQL cannot use the newer version (your snapshot does not contain it) and must not overwrite it (that would be a lost update). So it aborts you:

```text
ERROR:  could not serialize access due to concurrent update
```

The SQLSTATE is `40001`. The rule is known as **first updater wins**. A lost update turns into a visible error, and **your application must be prepared to retry** the whole transaction. A transaction that only reads never gets this error at this level.

**What is still possible: write skew.** Two transactions that write different rows never meet, so nothing is detected.

### 4.5 Serializable: snapshots plus dependency tracking

At this level the database guarantees that the committed transactions could have run one at a time, in some order, with the same result. If each transaction is correct when it runs alone, any mix is correct.

**The classic way to do it** is *two-phase locking* (2PL): every read takes a shared lock, every write an exclusive lock, and all locks are held until the end. (Do not confuse it with *two-phase commit*, an unrelated protocol.) It works, but readers block writers and writers block readers.

**PostgreSQL's way** is **Serializable Snapshot Isolation (SSI)**. It runs like Repeatable Read, watches what everybody reads and writes, and aborts a transaction when the pattern becomes dangerous. Step by step:

1. Each transaction works on its own snapshot, as in §4.4.
2. Each read leaves a mark called an `SIReadLock` on what it read: a row, a page, or the whole table if the query scanned the whole table. Despite the name it blocks nobody. It only records "T1 has read this".
3. When T2 writes something that T1 has read, and T1's snapshot cannot see the write, PostgreSQL records a **read-write dependency** T1 → T2. It means: T1 saw the state *before* T2's change, so in any equivalent serial order T1 must come before T2.
4. If one transaction has such a dependency both coming in and going out, the pattern may form a cycle. PostgreSQL then aborts one of the transactions.

Apply it to the doctors:

```text
T1 read Bob's row  (on call).  T2 then changed Bob's row.     T1 -> T2 : T1 must come before T2
T2 read Alice's row (on call). T1 then changed Alice's row.   T2 -> T1 : T2 must come before T1

        T1 ----> T2
         ^       |            a cycle: no serial order can satisfy both arrows
         +-------+
```

One of the two gets this error, also with SQLSTATE `40001`:

```text
ERROR:  could not serialize access due to read/write dependencies among transactions
DETAIL:  Reason code: Canceled on identification as a pivot, during commit attempt.
HINT:  The transaction might succeed if retried.
```

**When does the error arrive?** It can come from any statement, and also from `COMMIT` itself. Retry code that wraps only the queries and not the commit is wrong. Also, data you read in a Serializable transaction counts as valid only after the commit succeeded.

**The costs:**

- **False positives.** PostgreSQL looks for the dangerous pattern, not for a proven cycle, so it sometimes aborts a transaction that was harmless.
- **Table scans make it worse.** A sequential scan marks the whole table as read, so every write to it looks like a dependency. Good indexes reduce the number of aborts.
- **Everyone must take part.** SSI sees only transactions that are themselves Serializable. If one code path writes the doctors table in Read Committed, the guarantee is gone.
- **Bookkeeping** in memory and on the CPU, for every read.

Two hints help it along: declare transactions that only read as `READ ONLY`, and keep transactions short.

### 4.6 Which level should you use?

| Situation | Choice | Why |
|---|---|---|
| Normal web requests that change a row found by its key | Read Committed with atomic updates or `FOR UPDATE` | No retries needed, and the row lock covers the risk |
| A report or export made of several queries | Repeatable Read, `READ ONLY` | One consistent moment, no lock on writers |
| A rule over several rows that no constraint can express | Serializable, or a lock on a parent row | Only these two stop write skew |
| One very busy row ("hot row") | Read Committed with an atomic update | Retries under heavy contention waste more work than waiting |

> 🎯 **The answer that lands:** "Postgres defaults to Read Committed, which means each statement gets its own snapshot — so within one transaction, two identical SELECTs can disagree. Repeatable Read in Postgres is snapshot isolation, taken once per transaction, and unlike the SQL standard it does prevent phantoms. Serializable adds SSI on top, which catches write skew. The practical cost of going above Read Committed is that you must write retry logic for 40001 serialization failures — that's an application design decision, not a config flag you flip and forget."

### 4.7 MySQL/InnoDB, for contrast

InnoDB is MySQL's default storage engine. The level names are the same and the behaviour is not. This matters if a company runs MySQL, or if you move code between the two.

| Topic | PostgreSQL | MySQL/InnoDB |
|---|---|---|
| Default level | Read Committed | **Repeatable Read** |
| Dirty reads | never | possible at `READ UNCOMMITTED` |
| Old row versions | stay in the table, removed by `VACUUM` | kept in a separate *undo log* and rebuilt on demand |
| Rollback | marks the XID aborted, O(1) | applies the undo log, so time grows with the work done |
| Lost update at Repeatable Read | detected, error 40001 | **not detected**: the second write silently wins |
| Phantoms at Repeatable Read, plain `SELECT` | prevented by the snapshot | prevented by the snapshot |
| Phantoms at Repeatable Read, `SELECT … FOR UPDATE` | cannot lock absent rows | prevented by **next-key locks** |
| Serializable | SSI: no extra waiting, aborts | locking: plain `SELECT`s become `SELECT … FOR SHARE`, so readers block writers |
| Deadlock error | SQLSTATE 40P01 | error 1213, SQLSTATE 40001 |

Two rows need an explanation.

**Next-key locks.** A *record lock* covers one index entry. A *gap lock* covers the empty space before an entry, so that nobody can insert there. A **next-key lock** is both together. If the index contains orders with totals 1200 and 5000, then `SELECT … WHERE total > 1000 FOR UPDATE` locks the entries and the gaps around them, and an insert of 3000 waits. PostgreSQL has no equivalent for ordinary use. The price is more waiting and more deadlocks.

**The lost update.** In InnoDB's Repeatable Read, a plain `SELECT` reads the snapshot, but an `UPDATE` works on the newest committed row. So the timeline of §3.4 ends with 50 and no error, *even at Repeatable Read*. Code that relies on PostgreSQL's 40001 is unsafe on MySQL. Use `FOR UPDATE`, an atomic update or a version column there.

### 4.8 The section in one minute

1. **PostgreSQL's default is `READ COMMITTED`.** Each statement gets a new snapshot. A waiting `UPDATE` continues on the newest version of the row after re-checking its `WHERE`.
2. **`REPEATABLE READ` is snapshot isolation, and it prevents phantoms.** One snapshot from the first query. A write to a row changed since then fails with `40001`. Write skew remains.
3. **`SERIALIZABLE` uses SSI, not two-phase locking.** It tracks read-write dependencies and aborts one transaction when they could form a cycle. Plain reads and writes do not block each other; you pay in aborts and retries instead of in lock waits.

---

## 5. Under the hood: row versions, row locks and deadlocks

Isolation levels decide what a transaction *sees*. Locks decide who *waits*. You need both to explain any concurrency bug.

### 5.1 What an UPDATE physically does (MVCC)

PostgreSQL never overwrites a row in place. An `UPDATE` writes a **new row version** with `xmin` set to the updating transaction's ID, and stamps the old version's `xmax` with the same ID. A `DELETE` only sets `xmax`. You can watch it, because the hidden columns can be selected:

```sql
SELECT ctid, xmin, xmax, * FROM accounts WHERE id = 'A';
UPDATE accounts SET balance = balance + 1 WHERE id = 'A';
SELECT ctid, xmin, xmax, * FROM accounts WHERE id = 'A';
```

Expected output on a fresh table (your transaction IDs will differ):

```text
 ctid  | xmin | xmax | id | balance
-------+------+------+----+---------
 (0,1) |  745 |    0 | A  |     100

UPDATE 1

 ctid  | xmin | xmax | id | balance
-------+------+------+----+---------
 (0,3) |  746 |    0 | A  |     101
```

`ctid` is the physical address: page 0, slot 3. The row moved from slot 1 to slot 3 because a second copy was written (slot 2 holds B). The old version still sits in slot 1 with `xmax = 746`. An `xmax` of 0 means that nobody has deleted this version.

Each transaction decides from its snapshot which version it may see: created by a transaction that had committed when the snapshot was taken, and not deleted by one that had committed by then.

Consequences you should be able to state:

- **Plain reads never block writers, and writers never block plain reads.** A reader looks at an older version.
- **Old versions pile up as dead tuples.** `VACUUM` marks their space as reusable. A background process called *autovacuum* runs it automatically. It normally does not shrink the file. `VACUUM FULL` does, by rewriting the table under a lock that blocks even reads.
- **A long-running transaction stops `VACUUM` from removing any version that died after its snapshot was taken**, in every table of that database, because the old snapshot might still need it. One forgotten open transaction can therefore bloat every busy table. **Bloat** means that a table is much larger on disk than its live rows need, which makes every scan slower. Experiment 6 shows it.

**Which open transactions do this?** Not all of them, and the difference is a good detail to know:

| The forgotten transaction… | Holds back `VACUUM`? |
|---|---|
| is Repeatable Read or Serializable and has run a query | yes, it keeps its snapshot until the end |
| is Read Committed and has written something | yes, it has a transaction ID that is still in progress |
| is running a long query, at any level | yes, while the query runs |
| is Read Committed, has only read, and is now idle | no, its last snapshot is already gone |

The last case still holds an `ACCESS SHARE` lock on every table it read, so it can block a migration (§5.9). No forgotten transaction is harmless.

The guard against forgotten transactions is a timeout: `SET idle_in_transaction_session_timeout = '60s';` closes a connection that sits inside a transaction without doing anything for a minute.

### 5.2 Writers do wait for writers, and what happens after the wait

Two transactions that update the **same row** cannot both proceed. The first `UPDATE` takes a **row lock**, held until its transaction ends. The second one **blocks**: its statement does not return until the first commits or rolls back. There is no time limit by default.

What happens after the wait depends on the level:

- **The first transaction rolled back:** the second continues on the original version, at every level.
- **It committed, and the second is Read Committed:** the waiting statement takes the **newest committed version**, checks its `WHERE` clause again and applies its change on top (§4.3). So the atomic `UPDATE … SET balance = balance - 30 … AND balance >= 30` is safe. `UPDATE … SET balance = 70` is **not**: 70 was computed in Python from a stale read, and the database faithfully writes it.
- **It committed, and the second is Repeatable Read or Serializable:** the waiting transaction cannot silently switch to a newer version, so it fails with **40001** and you retry the whole transaction.

**How to see who is waiting** in a live system:

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by, state, wait_event_type, left(query, 60) AS query
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

`pg_stat_activity` has one row per connection. `pid` is the process number of the connection, and `pg_blocking_pids(pid)` returns the processes it waits for. `wait_event_type = 'Lock'` confirms a lock wait. If the blocker's own state is `idle in transaction`, you have found a program that opened a transaction and forgot it. `SELECT pg_terminate_backend(<pid>);` closes that connection and releases its locks.

### 5.3 Explicit row locks

An `UPDATE` locks at the moment it writes. That is too late when the decision depends on the read before it. `SELECT … FOR UPDATE` takes the lock at the read.

| Clause | Use |
|---|---|
| `SELECT … FOR UPDATE` | "I am going to change or delete these rows." Blocks other writers and other `FOR UPDATE` on them until you commit. The pessimistic fix for read-compute-write. |
| `FOR NO KEY UPDATE` | The same, but still allows other transactions to insert child rows that reference this row. A normal `UPDATE` that does not touch a key column takes this lock. |
| `FOR SHARE` | "Nobody may change these rows while I look at them." Many transactions can hold it together. |
| `FOR KEY SHARE` | The weakest: "nobody may delete this row or change its key". Foreign-key checks take it on the parent row. |

Plain `SELECT` is not in the table because it takes no row lock and waits for none.

Which pairs conflict (✗ means the second one waits):

| Held → requested ↓ | KEY SHARE | SHARE | NO KEY UPDATE | UPDATE |
|---|---|---|---|---|
| **KEY SHARE** | ok | ok | ok | ✗ |
| **SHARE** | ok | ok | ✗ | ✗ |
| **NO KEY UPDATE** | ok | ✗ | ✗ | ✗ |
| **UPDATE** | ✗ | ✗ | ✗ | ✗ |

**Why four modes?** Think of `customers` and `orders` with a foreign key. Inserting an order must make sure that the customer is not deleted at the same moment, so it takes `FOR KEY SHARE` on the customer row. An update of the customer's e-mail takes `FOR NO KEY UPDATE`. The first row of the table says that these two are compatible, so new orders do not wait for a profile edit. If your code takes `FOR UPDATE` on the customer instead, every new order for that customer waits. When you only change non-key columns, `FOR NO KEY UPDATE` is the friendlier lock.

**What to do instead of waiting:**

| Addition | Behaviour |
|---|---|
| `… FOR UPDATE NOWAIT` | Fails at once with SQLSTATE `55P03` (`lock_not_available`) if the row is locked. |
| `… FOR UPDATE SKIP LOCKED` | Leaves out rows that somebody else has locked. |
| `SET LOCAL lock_timeout = '2s'` | Waits at most two seconds for each lock, then fails with `55P03`. `LOCAL` means until the end of this transaction. |

**`SKIP LOCKED` is the standard way to build a job queue on PostgreSQL.** Each worker runs this transaction:

```sql
BEGIN;

SELECT id, payload
FROM jobs
WHERE state = 'ready'
ORDER BY id
LIMIT 10
FOR UPDATE SKIP LOCKED;

-- the worker processes the ten rows here, then:
UPDATE jobs SET state = 'done' WHERE id = ANY('{1,2,3,4,5,6,7,8,9,10}');
COMMIT;
```

Worker 1 locks rows 1 to 10. Worker 2 runs the same query at the same time, skips those and gets 11 to 20. Without `SKIP LOCKED` it would wait for worker 1 and the workers would run one at a time. If a worker crashes, its transaction rolls back, the locks disappear and the rows are `ready` again. Keep the work short, because the transaction stays open during it; for long jobs, set `state = 'running'` with a start time, commit, and let a cleanup job reset rows that have been running too long. The same pattern lets several instances of an outbox relay (the process that publishes stored events to a broker) share the work without handling the same row at the same time.

⚠️ Do not use `SKIP LOCKED` to answer a business question. It returns an incomplete set on purpose.

### 5.4 Three ways to stop a lost update, with code

**1. Atomic update.** One statement, no read before it. The guard is in the `WHERE` clause and the row count tells you whether it applied.

```python
import psycopg


class InsufficientFunds(Exception):
    pass


def withdraw_atomic(conn: psycopg.Connection, account_id: str, amount: int) -> int:
    with conn.transaction():
        row = conn.execute(
            """
            UPDATE accounts
            SET balance = balance - %(amount)s
            WHERE id = %(id)s AND balance >= %(amount)s
            RETURNING balance
            """,
            {"amount": amount, "id": account_id},
        ).fetchone()
    if row is None:
        raise InsufficientFunds(account_id)
    return row[0]
```

`RETURNING balance` makes the `UPDATE` return the new value, like a `SELECT` of the changed row. No row means that the account does not exist or the balance is too low.

**2. Pessimistic lock.** Use it when the decision needs real logic between the read and the write.

```python
def withdraw_locked(conn: psycopg.Connection, account_id: str, amount: int) -> int:
    with conn.transaction():
        row = conn.execute(
            "SELECT balance FROM accounts WHERE id = %s FOR UPDATE", (account_id,)
        ).fetchone()
        if row is None or row[0] < amount:
            raise InsufficientFunds(account_id)
        new_balance = row[0] - amount
        conn.execute(
            "UPDATE accounts SET balance = %s WHERE id = %s", (new_balance, account_id)
        )
    return new_balance
```

The second caller waits at the `SELECT`. When the first commits, the second receives the *new* balance, because in Read Committed a locking read returns the newest version. The exception inside the block rolls the transaction back and releases the lock.

**3. Optimistic version column.** Use it when the read and the write are far apart, for example when a user opens a form, edits for two minutes and saves. You must not hold a row lock while a human thinks. Add a column `version int NOT NULL DEFAULT 0` and send the version you read back with the write:

```sql
-- the form was loaded with version = 7
UPDATE invoices
SET due_date = '2027-01-31', version = version + 1
WHERE id = 42 AND version = 7;
```

`UPDATE 1` means that nobody else changed the invoice. `UPDATE 0` means that somebody did: load the row again and tell the user, or repeat the calculation. In an HTTP API the version often travels as an `ETag` header and comes back in `If-Match`.

**When to pick which:**

| | Atomic update | `FOR UPDATE` | Version column |
|---|---|---|---|
| Fits when | the new value can be written as SQL | logic in code, short transaction | time or a user between read and write |
| On conflict | short wait, then correct | wait before the read | write fails, caller retries |
| High contention | best | good, callers queue | bad, many retries |
| Extra schema | none | none | one column |

### 5.5 The retry loop: 40001 and 40P01

Above Read Committed a conflict becomes an error, and a deadlock (§5.8) is an error at any level. In both cases PostgreSQL has rolled your transaction back and nothing is broken. The correct reaction is to run the whole transaction again.

The rules for a correct retry:

1. **Repeat everything, including the reads and the decisions.** The old reads came from a snapshot that is no longer valid. Repeating only the failed `UPDATE` would write a value computed from stale data.
2. **Include the commit.** At Serializable the error can arrive at `COMMIT`.
3. **Limit the attempts.** Endless retries hide an overload.
4. **Wait a random time between attempts.** If two transactions collided and both retry immediately, they collide again. The waiting ceiling doubles each time (*exponential backoff*) and the actual wait is a random value below it (*full jitter*).
5. **No external side effects inside.** The function may run several times. An HTTP call to an acquirer inside it would be sent several times.

Save this as `pg_retry.py`:

```python
import logging
import random
import time
from collections.abc import Callable

import psycopg
from psycopg import errors

log = logging.getLogger(__name__)

RETRYABLE = (
    errors.SerializationFailure,  # SQLSTATE 40001
    errors.DeadlockDetected,      # SQLSTATE 40P01
)


def run_transaction[T](
    conn: psycopg.Connection,
    work: Callable[[psycopg.Connection], T],
    *,
    isolation: psycopg.IsolationLevel = psycopg.IsolationLevel.REPEATABLE_READ,
    max_attempts: int = 5,
    base_delay: float = 0.02,
    max_delay: float = 1.0,
) -> T:
    """Run work(conn) in one transaction; repeat all of it on 40001 and 40P01."""
    conn.isolation_level = isolation
    for attempt in range(1, max_attempts + 1):
        try:
            with conn.transaction():
                result = work(conn)
            return result
        except RETRYABLE as exc:
            if attempt == max_attempts:
                raise
            ceiling = min(max_delay, base_delay * 2 ** (attempt - 1))
            delay = random.uniform(0, ceiling)
            log.warning(
                "transaction failed with %s, attempt %d of %d, retrying in %.3f s",
                exc.sqlstate, attempt, max_attempts, delay,
            )
            time.sleep(delay)
    raise AssertionError("unreachable: the loop returns or raises")
```

Reading it from top to bottom:

- `RETRYABLE` lists exactly two exception classes. psycopg has one class per SQLSTATE in `psycopg.errors`. Do not catch the parent class `OperationalError`: it also covers lost connections (see below).
- `def run_transaction[T]` is a generic function: whatever type `work` returns, `run_transaction` returns too.
- `conn.isolation_level = isolation` sets the level for the transactions that start later. psycopg refuses this assignment if a transaction is already open. That protects you: inside an open transaction, `conn.transaction()` would create only a savepoint, and retrying from a savepoint cannot help, because the outer transaction keeps the old snapshot.
- `with conn.transaction():` sends `BEGIN` with the chosen level. Leaving the block sends `COMMIT`. The `try` is *outside* the block, so an error from the commit is caught too.
- The ceilings for the waits are 20, 40, 80 and 160 ms with the default values. After the fifth failure the last exception goes to the caller, who should answer with HTTP 503 or 409, or put the job back into its queue.

Using it, with the table `oncall` of the lab (§6.1):

```python
import psycopg

from pg_retry import run_transaction

DSN = "postgresql://postgres:lab@127.0.0.1:5432/postgres"


def go_off_call(conn: psycopg.Connection) -> bool:
    row = conn.execute("SELECT count(*) FROM oncall WHERE on_call").fetchone()
    assert row is not None
    if row[0] < 2:
        return False
    conn.execute("UPDATE oncall SET on_call = false WHERE name = %s", ("alice",))
    return True


with psycopg.connect(DSN, autocommit=True) as conn:
    changed = run_transaction(
        conn, go_off_call, isolation=psycopg.IsolationLevel.SERIALIZABLE
    )
    print("off call" if changed else "refused: last doctor")
```

If Bob's request commits first, Alice's first attempt fails with 40001. The second attempt counts again, finds 1 and returns `False`. The retry did not force the change through. It made the decision again with correct facts.

**What must not be retried blindly.** `23505` (`unique_violation`) usually means a real duplicate. A *lost connection during `COMMIT`* is the hard case: you do not know whether the commit happened. Repeating it may pay twice. Only an idempotency key (§7) makes that retry safe.

### 5.6 Advisory locks

An **advisory lock** is a lock on a number that you choose, not on a row. PostgreSQL only guarantees that one session at a time holds it. What it protects is your convention, so every participant must ask for the same number.

```sql
BEGIN;
SELECT pg_try_advisory_xact_lock(42);
-- t : you hold lock 42 until this transaction ends, continue
-- f : somebody else holds it, stop here
COMMIT;
```

The variants differ in two ways:

| Function | If the lock is taken | Released |
|---|---|---|
| `pg_advisory_xact_lock(n)` | waits | at the end of the transaction |
| `pg_try_advisory_xact_lock(n)` | returns `false` at once | at the end of the transaction |
| `pg_advisory_lock(n)` | waits | by `pg_advisory_unlock(n)`, or when the connection closes |
| `pg_try_advisory_lock(n)` | returns `false` at once | the same |

Typical uses are "only one instance of this job may run" (a nightly reconciliation, a migration runner) and "one booking at a time per room", with a number derived from the room: `pg_advisory_xact_lock(hashtextextended('room:12', 0))`. The function `hashtextextended` turns text into a 64-bit number.

Prefer the `xact` variants. A session-level lock survives a rollback, and with a connection pool it is dangerous: the connection goes back to the pool with the lock still held. **PgBouncer** is a separate program that lets many clients share a few server connections. In its *transaction pooling* mode each transaction may run on a different server connection, and there session-level locks do not work reliably at all.

### 5.7 Savepoints: undoing a part

In PostgreSQL one failed statement aborts the whole transaction (§2.1). A **savepoint** is a mark inside a transaction that you can return to:

```sql
BEGIN;
UPDATE accounts SET balance = balance - 10 WHERE id = 'A';
SAVEPOINT before_audit;
INSERT INTO table_that_does_not_exist VALUES (1);
ROLLBACK TO SAVEPOINT before_audit;
UPDATE accounts SET balance = balance + 10 WHERE id = 'B';
COMMIT;
```

Expected output:

```text
BEGIN
UPDATE 1
SAVEPOINT
ERROR:  relation "table_that_does_not_exist" does not exist
LINE 1: INSERT INTO table_that_does_not_exist VALUES (1);
                    ^
ROLLBACK
UPDATE 1
COMMIT
```

`ROLLBACK TO` undid everything after the mark and made the transaction usable again. The first `UPDATE` survived. `RELEASE SAVEPOINT before_audit` would delete the mark and keep the changes.

In psycopg a nested `with conn.transaction():` is a savepoint, and in Django a nested `transaction.atomic()` is one. A typical use is an import that should skip bad rows:

```python
import psycopg
from psycopg import errors


def import_rows(conn: psycopg.Connection, rows: list[tuple[str, int]]) -> int:
    imported = 0
    with conn.transaction():
        for account_id, balance in rows:
            try:
                with conn.transaction():  # SAVEPOINT
                    conn.execute(
                        "INSERT INTO accounts VALUES (%s, %s)", (account_id, balance)
                    )
            except errors.UniqueViolation:
                continue  # rolled back to the savepoint, the outer transaction lives
            imported += 1
    return imported
```

Two limits. A savepoint cannot rescue you from 40001, because the whole transaction's snapshot is the problem. And savepoints are not free: each one that writes uses its own transaction ID, and a transaction with more than 64 of them makes visibility checks slower for everybody. For large imports, `INSERT … ON CONFLICT DO NOTHING` is better.

### 5.8 Deadlocks

A **deadlock** is a cycle of waiting. Two transfers in opposite directions are enough:

```text
time  T1 (A to B)                            T2 (B to A)
 1    UPDATE … WHERE id = 'A'   locks A
 2                                           UPDATE … WHERE id = 'B'   locks B
 3    UPDATE … WHERE id = 'B'   waits for T2
 4                                           UPDATE … WHERE id = 'A'   waits for T1

        T1 --waits for--> T2 --waits for--> T1
```

Neither can ever proceed. A session that has waited for `deadlock_timeout` (1 second by default) checks who waits for whom. If it finds a cycle, it aborts its own transaction with **SQLSTATE `40P01`**, and the other one continues. You cannot rely on which one it will be.

**Prevention is a design rule, not a setting: always take locks in the same order.** For a transfer, lock both accounts first, sorted by id, whatever the direction of the money:

```sql
BEGIN;
SELECT id, balance FROM accounts WHERE id IN ('A', 'B') ORDER BY id FOR UPDATE;
UPDATE accounts SET balance = balance - 10 WHERE id = 'B';
UPDATE accounts SET balance = balance + 10 WHERE id = 'A';
COMMIT;
```

Now both transfers ask for A first. The second one waits there, holding nothing the first one needs, so no cycle can form.

Deadlocks also come from code that never says "lock": two batch updates that touch the same rows in a different order, or two transactions that each insert the same two unique keys in opposite order. Sort batches by primary key before writing. And treat 40P01 like 40001: retry the transaction. An occasional deadlock is harmless. A regular one is a bug in the lock order, and the server log shows both statements.

### 5.9 The lock that takes production down: DDL

**DDL** (*data definition language*) means statements that change the schema, such as `ALTER TABLE`. Every statement also takes a lock on the *table*. A plain `SELECT` takes the weakest, `ACCESS SHARE`. Most forms of `ALTER TABLE` need the strongest, `ACCESS EXCLUSIVE`, which conflicts with everything, including a plain `SELECT`.

The danger is the queue. Lock requests on a table are served roughly in order of arrival:

```text
10:00:00  a report runs SELECT … FROM payments           holds ACCESS SHARE for 10 minutes
10:01:00  migration: ALTER TABLE payments ADD COLUMN …   waits for the report
10:01:01  web request: SELECT … FROM payments            waits behind the ALTER
10:01:02  every further request on payments              waits too
```

The `ALTER` itself needs a few milliseconds, because adding a column does not rewrite the table (since version 11 not even with a constant default). But while it waits, everything behind it waits. The connection pool fills up and the site is down for up to nine minutes.

The habits that prevent it:

- **Set a short `lock_timeout` before each migration step and retry.** `SET lock_timeout = '3s'; ALTER TABLE …;` gives up after three seconds, the queue drains, and you try again later.
- **Create indexes with `CREATE INDEX CONCURRENTLY`.** The normal form blocks writes for the whole build. The concurrent form lets them continue. It takes longer, cannot run inside a transaction block, and leaves an index marked `INVALID` if it fails, which you must drop.
- **Add constraints in two steps.** `ALTER TABLE payments ADD CONSTRAINT amount_positive CHECK (amount > 0) NOT VALID;` checks only new rows and is fast. `ALTER TABLE payments VALIDATE CONSTRAINT amount_positive;` then checks the old rows under a weaker lock that allows reads and writes.

### 5.10 Timeouts worth setting

By default PostgreSQL waits forever. For a web backend, set limits per role, for example `ALTER ROLE app SET statement_timeout = '10s';`.

| Setting | Limits | Error code |
|---|---|---|
| `lock_timeout` | the wait for one lock | 55P03 |
| `statement_timeout` | one statement, including its lock waits | 57014 |
| `idle_in_transaction_session_timeout` | doing nothing inside an open transaction; closes the connection | 25P03 |
| `transaction_timeout` (version 17 and later) | the whole transaction; closes the connection | 25P04 |

### 5.11 The section in one minute

> 🎯 **Say this:** "MVCC means readers and writers don't block each other, but two writers on the same row still serialize on the row lock. In Read Committed the second writer re-evaluates against the latest version, so atomic `UPDATE … SET x = x - n WHERE x >= n` is safe while read-compute-write in the app is not. For queues I use `FOR UPDATE SKIP LOCKED`, and I avoid deadlocks by always locking rows in the same order."

And the parts around it: retry the *whole* transaction on 40001 and 40P01 with a limit and jitter; use transaction-level advisory locks for "one at a time" jobs; use savepoints for "skip the bad row"; run migrations with a short `lock_timeout`.

---

## 6. Lab — see it with your own eyes

Run this. Do not only read it. You need Docker and **two** terminals side by side. Plan about 60 minutes.

### 6.1 Setup

Start PostgreSQL in a container (once):

```bash
docker run --name pg-lab -e POSTGRES_PASSWORD=lab -p 5432:5432 -d postgres:18
```

`--name` gives the container a name, `-e` sets the password of the user `postgres`, `-p 5432:5432` makes the port reachable from your machine, and `-d` runs it in the background. If you already created `pg-lab` for `foundations/04_database_internals.md` §10, run `docker start pg-lab` instead. The experiments behave the same on every PostgreSQL version from 15 to 19.

Open a `psql` session in **each** terminal:

```bash
docker exec -it pg-lab psql -U postgres
```

Create the tables in session 1:

```sql
DROP TABLE IF EXISTS accounts, oncall, bloat;
CREATE TABLE accounts (id text PRIMARY KEY, balance int NOT NULL);
INSERT INTO accounts VALUES ('A', 100), ('B', 100);
CREATE TABLE oncall (name text PRIMARY KEY, on_call boolean NOT NULL);
INSERT INTO oncall VALUES ('alice', true), ('bob', true);
```

**How to read the experiments.** Work down the table row by row and type each command in the session of its column. *(waits)* means that the prompt does not come back yet. That is expected: go on in the other session.

**If something looks wrong:**

| Symptom | Cause and fix |
|---|---|
| `port is already allocated` | Another PostgreSQL uses 5432. Start with `-p 5433:5432` and use port 5433 in the Python script of §6.8. |
| `connection to server … failed` right after the start | The server needs a few seconds. Try again. |
| The prompt shows `*#` before you start an experiment | A transaction is still open. Type `ROLLBACK;`. |
| A command hangs and the table does not say *(waits)* | The other session still holds a lock. Type `ROLLBACK;` there. |

Before each of the experiments 1, 2, 3 and 5, reset the balances in session 1:

```sql
UPDATE accounts SET balance = 100;
```

### 6.2 Experiment 1 — prove Read Committed allows non-repeatable reads

| Session 1 | Session 2 |
|---|---|
| `BEGIN;` | |
| `SELECT balance FROM accounts WHERE id='A';` → `100` | |
| | `UPDATE accounts SET balance=200 WHERE id='A';` → `UPDATE 1` |
| `SELECT balance FROM accounts WHERE id='A';` → **`200`** | |
| `COMMIT;` | |

Same transaction, same query, two different answers. Session 2 needed no `COMMIT` because a single statement commits by itself. **This is your production default.**

### 6.3 Experiment 2 — prove Repeatable Read fixes it

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | |
| `SELECT balance FROM accounts WHERE id='A';` → `100` | |
| | `UPDATE accounts SET balance=300 WHERE id='A';` → `UPDATE 1` |
| `SELECT balance FROM accounts WHERE id='A';` → **`100`** (snapshot held) | |
| `COMMIT;` | |
| `SELECT balance FROM accounts WHERE id='A';` → `300` | |

Session 2 was not blocked, and session 1 did not see its change until its own transaction ended. **Variation:** repeat it without the first `SELECT`. The second `SELECT` now shows 300, because `BEGIN` takes no snapshot; the first query does.

### 6.4 Experiment 3 — trigger a serialization failure

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | `BEGIN ISOLATION LEVEL REPEATABLE READ;` |
| `SELECT balance FROM accounts WHERE id='A';` → `100` | `SELECT balance FROM accounts WHERE id='A';` → `100` |
| `UPDATE accounts SET balance=70 WHERE id='A';` → `UPDATE 1` | |
| | `UPDATE accounts SET balance=50 WHERE id='A';` *(waits)* |
| `COMMIT;` | |
| | → `ERROR:  could not serialize access due to concurrent update` |
| | `ROLLBACK;` |

These are the two withdrawals of §3.4. The lost update became an error. To see the error code, type `\errverbose` in session 2 directly after the error. The first line reads `ERROR:  40001: could not serialize access due to concurrent update`.

**Now repeat it in Read Committed:** reset the balances, use plain `BEGIN;` in both sessions and `COMMIT;` instead of the final `ROLLBACK;`. Session 2 waits, continues without an error and reports `UPDATE 1`. The balance is 50, and the withdrawal of 30 is lost.

**This error is the thing you must design for.** The retry loop is in §5.5, and §6.8 runs it.

### 6.5 Experiment 4 — reproduce write skew, then prevent it

**Part a: Repeatable Read lets it happen.**

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | `BEGIN ISOLATION LEVEL REPEATABLE READ;` |
| `SELECT count(*) FROM oncall WHERE on_call;` → `2` | `SELECT count(*) FROM oncall WHERE on_call;` → `2` |
| `UPDATE oncall SET on_call=false WHERE name='alice';` | `UPDATE oncall SET on_call=false WHERE name='bob';` |
| `COMMIT;` | |
| | `COMMIT;` |

Now `SELECT count(*) FROM oncall WHERE on_call;` returns **`0`**. The invariant is broken and no error was raised.

**Part b: Serializable catches it.** Reset with `UPDATE oncall SET on_call = true;` and rerun the identical sequence with `BEGIN ISOLATION LEVEL SERIALIZABLE;`. The first `COMMIT` succeeds. The second one fails:

```text
ERROR:  could not serialize access due to read/write dependencies among transactions
DETAIL:  Reason code: Canceled on identification as a pivot, during commit attempt.
HINT:  The transaction might succeed if retried.
```

A **pivot** is the transaction with a dependency coming in and one going out (§4.5). If you commit session 1 *before* session 2 runs its `UPDATE`, the same error appears at that `UPDATE` instead, with a slightly different reason code. Check the count: one doctor is still on call. Seeing this once will fix it in your memory permanently.

**Part c: an explicit lock also works, in Read Committed.** Reset again.

| Session 1 | Session 2 |
|---|---|
| `BEGIN;` | `BEGIN;` |
| `SELECT name FROM oncall WHERE on_call ORDER BY name FOR UPDATE;` → `alice`, `bob` | |
| | `SELECT name FROM oncall WHERE on_call ORDER BY name FOR UPDATE;` *(waits)* |
| `UPDATE oncall SET on_call=false WHERE name='alice';` | |
| `COMMIT;` | |
| | → only `bob` |
| | `ROLLBACK;` (one doctor left, so the application must refuse) |

The query lists the names instead of counting, because PostgreSQL does not accept `FOR UPDATE` together with `count(*)`. The application counts the rows it receives.

### 6.6 Experiment 5 — cause a deadlock on purpose

| Session 1 | Session 2 |
|---|---|
| `BEGIN;` | `BEGIN;` |
| `UPDATE accounts SET balance=balance-1 WHERE id='A';` | |
| | `UPDATE accounts SET balance=balance-1 WHERE id='B';` |
| `UPDATE accounts SET balance=balance+1 WHERE id='B';` *(waits for session 2)* | |
| | `UPDATE accounts SET balance=balance+1 WHERE id='A';` *(waits for session 1: a cycle)* |

After about a second one of the two sessions, usually session 2, shows an error like this (the numbers will differ):

```text
ERROR:  deadlock detected
DETAIL:  Process 71 waits for ShareLock on transaction 760; blocked by process 64.
Process 64 waits for ShareLock on transaction 761; blocked by process 71.
HINT:  See server log for query details.
CONTEXT:  while updating tuple (0,1) in relation "accounts"
```

"Waits for ShareLock on transaction 760" is how PostgreSQL writes "waits until transaction 760 ends". The other session continues at once with `UPDATE 1`. Type `ROLLBACK;` in both.

MVCC did not prevent it, because these are two *writers*. Now repeat it with both sessions updating `A` first and `B` second. The second session waits at its first statement, and nobody dies. That is what a consistent lock order buys.

### 6.7 Experiment 6 — a forgotten transaction stops VACUUM

```sql
CREATE TABLE bloat AS SELECT g AS id, repeat('x', 100) AS payload FROM generate_series(1, 200000) g;
```

`generate_series(1, 200000)` produces the numbers 1 to 200,000, one per row. `CREATE TABLE … AS` stores the query result as a new table.

| Session 1 | Session 2 |
|---|---|
| `BEGIN ISOLATION LEVEL REPEATABLE READ;` | |
| `SELECT count(*) FROM bloat;` → `200000` *(the snapshot is taken here; now leave it open)* | |
| | `UPDATE bloat SET payload = 'y' WHERE id % 2 = 0;` → `UPDATE 100000` |
| | `VACUUM VERBOSE bloat;` |

`VERBOSE` prints a report. Look for the line that starts with `tuples:`

```text
tuples: 0 removed, 300000 remain, 100000 are dead but not yet removable
```

The table now holds 200,000 live versions and 100,000 dead ones. Find the guilty session, as you would in production, from session 2:

```sql
SELECT pid, state, now() - xact_start AS open_for, backend_xmin
FROM pg_stat_activity
WHERE backend_xmin IS NOT NULL
ORDER BY xact_start;
```

`backend_xmin` is the oldest transaction ID that the session's snapshot may still need. The first row, with state `idle in transaction`, is session 1. (Your own query appears too.) Now finish:

| Session 1 | Session 2 |
|---|---|
| `COMMIT;` | |
| | `VACUUM VERBOSE bloat;` |

```text
tuples: 100000 removed, 200000 remain, 0 are dead but not yet removable
```

If it reports 0 removed, autovacuum was faster than you and has already cleaned the table.

Session 1 did nothing but read, once, and it kept 100,000 dead versions alive. That is what one forgotten transaction does to a production table. **Variation:** use plain `BEGIN;` in session 1. In Read Committed the snapshot ends with the `SELECT`, so the first `VACUUM` can already remove the dead rows (§5.1).

### 6.8 Experiment 7 — eight workers, one account, four strategies

**Goal:** measure the lost update, then compare the fixes. Eight threads each withdraw 1 franc 25 times from an account with 1000. The correct result is 1000 − 8 × 25 = 800.

**Setup** in a new, empty directory, with `uv` installed (the Python project tool used in this repo):

```bash
uv init race-lab
cd race-lab
uv add "psycopg[binary]"
```

`psycopg[binary]` is the driver with its C library included, so nothing needs compiling. Save `pg_retry.py` from §5.5 in this directory, and next to it `withdraw_race.py`:

```python
import sys
import threading
from collections import Counter

import psycopg

from pg_retry import run_transaction

DSN = "postgresql://postgres:lab@127.0.0.1:5432/postgres"
WORKERS = 8
WITHDRAWALS_EACH = 25
START = 1000

RC = psycopg.IsolationLevel.READ_COMMITTED
RR = psycopg.IsolationLevel.REPEATABLE_READ


def read_then_write(conn: psycopg.Connection, suffix: str = "") -> None:
    row = conn.execute("SELECT balance FROM accounts WHERE id = 'A'" + suffix).fetchone()
    assert row is not None
    conn.execute("UPDATE accounts SET balance = %s WHERE id = 'A'", (row[0] - 1,))


def locked(conn: psycopg.Connection) -> None:
    read_then_write(conn, " FOR UPDATE")


def atomic(conn: psycopg.Connection) -> None:
    conn.execute("UPDATE accounts SET balance = balance - 1 WHERE id = 'A' AND balance >= 1")


MODES = {
    "naive": (read_then_write, RC),
    "locked": (locked, RC),
    "atomic": (atomic, RC),
    "repeatable": (read_then_write, RR),
}


def main(mode: str) -> None:
    work, level = MODES[mode]
    attempts: Counter[str] = Counter()

    def counted(conn: psycopg.Connection) -> None:
        attempts[threading.current_thread().name] += 1
        work(conn)

    def worker() -> None:
        with psycopg.connect(DSN, autocommit=True) as conn:
            for _ in range(WITHDRAWALS_EACH):
                run_transaction(conn, counted, isolation=level, max_attempts=50)

    with psycopg.connect(DSN, autocommit=True) as admin:
        admin.execute("UPDATE accounts SET balance = %s WHERE id = 'A'", (START,))
        threads = [threading.Thread(target=worker) for _ in range(WORKERS)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        row = admin.execute("SELECT balance FROM accounts WHERE id = 'A'").fetchone()
        assert row is not None

    done = WORKERS * WITHDRAWALS_EACH
    print(f"mode={mode} expected={START - done} actual={row[0]} "
          f"lost={row[0] - (START - done)} retries={attempts.total() - done}")


if __name__ == "__main__":
    main(sys.argv[1])
```

`counted` wraps the work function to count every attempt, including repeated ones. `Counter.total()` adds up all counts, so `retries` is the number of attempts beyond the 200 needed. `read_then_write` is the buggy pattern. `locked` is the same code with `FOR UPDATE` at the end of the `SELECT`.

Run the four modes:

```bash
uv run python withdraw_race.py naive
uv run python withdraw_race.py locked
uv run python withdraw_race.py atomic
uv run python withdraw_race.py repeatable
```

The shape of the output is this. The numbers for `lost` and `retries` change on every run and every machine; the zeros must be zeros. In mode `repeatable` you also see warnings from the retry function.

```text
mode=naive expected=800 actual=956 lost=156 retries=0
mode=locked expected=800 actual=800 lost=0 retries=0
mode=atomic expected=800 actual=800 lost=0 retries=0
mode=repeatable expected=800 actual=800 lost=0 retries=49
```

**What to conclude:**

- `naive` loses many withdrawals and raises no error. In production you would notice only at reconciliation.
- `locked` and `atomic` are correct without retries, because the callers queue up at the row lock.
- `repeatable` is correct too, but it pays with repeated work. All eight threads want the same row, which is the worst case for an optimistic strategy.

**If `naive` reports `lost=0`,** the threads did not overlap. Raise `WITHDRAWALS_EACH` to 200 (and `START` to 5000). **If `repeatable` ends with a `SerializationFailure`,** some transaction failed 50 times in a row; that is the attempt limit doing its job.

**Clean up.** `docker stop pg-lab` stops the server and keeps the data. Days 5 and 6 use this container again. When you no longer need it, `docker rm -f -v pg-lab` deletes the container and its data.

---

## 7. Connecting this to your own work

The interviewer's note said your main experience is NoSQL. Your CV says otherwise about the *problem domain*, so bridge them explicitly.

### 7.1 Payments: two state changes at the same time

> "At Bold I work on payment authorizations, voids, and reversions. Those are exactly the operations where isolation level matters: a void arriving concurrently with a reversal is a lost-update problem. The reason I care about `SELECT ... FOR UPDATE` versus an optimistic version column isn't academic — it's whether two concurrent state transitions on the same transaction record can both succeed and leave the payment in an impossible state."

Be ready to show what that means. An authorization *reserves* money on a card. A void or a reversal releases it. If both arrive together and the code reads the state first, this happens:

```text
time  void request                               reversal request                      state (stored)
 1    SELECT state -> 'authorized', allowed                                            authorized
 2                                               SELECT state -> 'authorized', allowed  authorized
 3    UPDATE … SET state = 'voided'; COMMIT                                            voided
 4                                               UPDATE … SET state = 'reversed'; COMMIT reversed
```

Both requests believe they succeeded, and both may now tell the acquirer to release the same money. The fix is to put the allowed starting state into the `WHERE` clause. This is a small state machine enforced by the database (`payments` here is an example table):

```sql
UPDATE payments
SET state = 'voided', updated_at = now()
WHERE id = 981 AND state = 'authorized';
```

`UPDATE 1` means that you made the transition. `UPDATE 0` means that somebody else changed the state first: read it again and answer accordingly. In Read Committed the second request waits for the first, re-checks `state = 'authorized'` on the new version, finds it false and changes nothing. No explicit lock and no retry are needed. Call the acquirer only after you know that you won. Because the acquirer can still refuse or time out, real systems often use an intermediate state such as `void_pending` for this first step and set `voided` when the answer arrives.

### 7.2 Middleware: idempotency

**Idempotent** means that doing it twice has the same effect as doing it once. A client that gets a timeout does not know whether its request worked, so it sends it again. The usual answer is an **idempotency key**: the client creates a unique id per operation and sends the same id with every repetition.

> "The middleware I built had to be idempotent across vendor APIs that would happily process the same request twice. The database-side answer is a unique constraint on an idempotency key, and then treating the unique-violation as success rather than error. That's using the A and the C in ACID as an application-level correctness tool: the constraint rejects the duplicate, and atomicity makes sure the key and its effect are saved together."

In SQL:

```sql
CREATE TABLE processed_requests (
    idempotency_key text PRIMARY KEY,
    response        jsonb,
    created_at      timestamptz NOT NULL DEFAULT now()
);

BEGIN;
INSERT INTO processed_requests (idempotency_key) VALUES ('req-7f3a')
ON CONFLICT (idempotency_key) DO NOTHING;
-- INSERT 0 1 : first time. Do the work here, store the response, then COMMIT.
-- INSERT 0 0 : a repetition. Do no work. Read the stored response and return it.
COMMIT;
```

Three details an interviewer may ask about:

- **Why `ON CONFLICT DO NOTHING` instead of catching the error?** In PostgreSQL a unique violation aborts the whole transaction (§2.1). With `DO NOTHING` the transaction stays usable, and the row count tells you what happened.
- **What if two copies arrive at the same instant?** The second `INSERT` waits until the first transaction ends. If the first commits, the second gets `INSERT 0 0`. If the first rolls back, the second inserts and does the work.
- **Why must key and work be in the same transaction?** If the key is committed first and the process crashes before the work, every repetition is refused and the work never happens. If the work is an external call, one transaction cannot cover it. Then you store the key with a status, pass the same key on to the vendor if it supports one, and reconcile the unclear cases.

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
- *"What exactly do you retry on 40001?"* → The whole transaction, including the reads and the decisions, with a limit and jitter. The error can also come from `COMMIT`, so the commit must be inside the `try`. No external calls inside the function.
- *"How do you handle deadlocks?"* → Prevent them with one lock order everywhere, for example ascending id. Postgres detects the rest after about a second, aborts one transaction with 40P01, and I retry it like 40001.
- *"What's different in MySQL?"* → InnoDB defaults to Repeatable Read, uses next-key locks for locking reads, and does not detect lost updates at that level. Its Serializable uses shared locks, so readers can block writers.
- *"How would you build a job queue on Postgres?"* → `SELECT … LIMIT n FOR UPDATE SKIP LOCKED`: every worker gets a different batch, and a crashed worker's rows become available again because its locks disappear with its transaction.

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
12. Why must the retry code wrap the `COMMIT`, and why can a savepoint not rescue you from 40001?
13. Two requests check that a meeting room is free and both insert a booking. Why does `SELECT … FOR UPDATE` not help, and what does?
14. The same read-compute-write code runs at Repeatable Read on PostgreSQL and on MySQL. What happens on each?
15. A migration that needs 5 ms takes the site down for minutes. How is that possible, and what prevents it?
16. How does SSI notice the write skew of the two doctors?

If you hesitated on any, reread that section now.

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** PostgreSQL does not undo changes. Every row version carries the ID of the transaction that created it. A rollback marks that ID as aborted in the commit log, and every visibility check then ignores its versions. The cost does not depend on the number of changed rows. The dead versions are removed later by `VACUUM`. (§2.1)

**2.** Consistency. The engine enforces only the constraints you declare. A rule such as "at most three active subscriptions" that exists only in application code is the application's responsibility, and concurrent requests can break it. (§2.2)

**3.** Read Committed. Each statement gets a new snapshot, so two reads in one transaction can disagree (non-repeatable read, read skew), rows can appear (phantom), read-compute-write loses updates, and write skew is possible. Dirty reads are impossible. (§4.3)

**4.** The standard allows phantoms at this level. PostgreSQL uses one snapshot for the whole transaction, taken at the first query, so phantoms cannot occur. It also refuses to change a row that somebody else changed after the snapshot, with error 40001. (§4.4)

**5.** Alice and Bob are both on call and at least one must stay. Each transaction counts two and removes its own doctor. They write different rows, so neither waits, and nobody is on call at the end. Another example: two withdrawals from two accounts of the same customer, where the rule is about the sum. (§3.5)

**6.** It is `serialization_failure`: PostgreSQL could not run the transaction safely next to the others and has rolled it back. It is the application's job to run the whole transaction again, with a limit and a random delay. PostgreSQL cannot do it, because it does not know the logic between your statements. (§5.5)

**7.** The WAL is written in order. A crash cuts off the end, so the newest transactions disappear completely, as if they had been rolled back. No transaction survives in part. The loss is at most about three times `wal_writer_delay`, which is 600 ms by default. (§2.4)

**8.** Pessimistic: `SELECT … FOR UPDATE`, when conflicts are frequent and the transaction is short. Optimistic: a version column with `WHERE version = …`, when conflicts are rare or a user sits between the read and the write. If the new value can be calculated in SQL, an atomic `UPDATE` is better than both. (§5.4)

**9.** The second `UPDATE` waits for the row lock, then takes the newest committed version, checks `balance >= 30` again and subtracts from the new value. In the Python version the new balance was computed from an old read, and the database writes that finished number without knowing where it came from. (§4.3, §5.2)

**10.** Every worker gets a different batch without waiting for the others, and a crashed worker's rows become free when its transaction ends. A deadlock is a cycle: T1 holds A and wants B, T2 holds B and wants A. PostgreSQL aborts one with 40P01. Prevent it by locking in the same order everywhere. (§5.3, §5.8)

**11.** Its snapshot might still need every version that was alive when it was taken. `VACUUM` therefore cannot remove any version that died later, in any table of that database. Busy tables collect dead versions until the transaction ends. This applies to a Repeatable Read or Serializable transaction, to one that has written something, and to a long-running query. An idle Read Committed transaction that has only read no longer holds a snapshot, but it still holds table locks. (§5.1)

**12.** At Serializable, PostgreSQL can detect the dangerous pattern as late as the commit, so the error can come from `COMMIT` itself. A savepoint returns to an earlier point of the *same* transaction with the *same* old snapshot, so the conflict is still there. Only a new transaction gets a new snapshot. (§4.5, §5.7)

**13.** When the room is free, the query returns no rows, so there is nothing to lock. Use an exclusion constraint on room and time range, lock the row of the room itself first, take an advisory lock for the room, or use Serializable with retries. (§3.7)

**14.** PostgreSQL: the second writer gets error 40001, and a retry gives the correct result. MySQL/InnoDB: the second `UPDATE` works on the newest row, writes the number computed from the old snapshot, and the first update is lost without an error. (§4.7)

**15.** `ALTER TABLE` needs an `ACCESS EXCLUSIVE` lock. A long-running query holds a weaker lock, so the `ALTER` waits, and all later queries wait behind the `ALTER`. A short `lock_timeout` with retries limits the damage. (§5.9)

**16.** Each transaction leaves a mark on what it reads. When each one writes a row the other has read, PostgreSQL records two read-write dependencies, one in each direction. T1 must come before T2 and T2 before T1, which no serial order can satisfy, so one is aborted with 40001. (§4.5)

</details>

**Tomorrow: CAP and PACELC — the other explicitly flagged gap.**
