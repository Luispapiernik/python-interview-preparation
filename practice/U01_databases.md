# U1 · Databases — Practice

> Week 1 is where most senior interviews are won or lost for a payments role, and it's also where you have the most real experience. This unit converts that experience into evidence: every anomaly in the isolation table reproduced by you, every index choice backed by an `EXPLAIN` diff, and one experiment you can describe in numbers — "I lost money four ways and kept it one way".

| | |
|---|---|
| **Chapters** | `week1_databases/01_acid_and_isolation.md` … `08_sql_you_write.md` |
| **Exam** | `exams/EXAM_week1.md` |
| **Practice day** | P1.1 Lose money, P1.2 Concurrent duplicate, P1.3 Slow query on 5 M rows, P1.4 Replica reads (short on time: P1.1 + P1.2, then P1.3 next week) |
| **Feeds pypay** | ADR-003 (capture concurrency), ADR-004 (idempotency), ADR-009 (isolation), ADR-011 (partitioning) · proofs P1, P2, P8 |
| **Setup** | `docker compose -f harness/docker-compose.yml up -d` · `uv add "psycopg[binary]" psycopg-pool sqlalchemy fastapi uvicorn httpx` (done already if you followed `practice/00_PRACTICE_SYSTEM.md` §4.1) · `export DSN=postgresql://lab:lab@127.0.0.1:5432/lab` |

---

## Drills

### Setup for the whole unit (once)

1. Start PostgreSQL from `practice-lab/`. `docker compose -f` names the file that describes the services, and `up -d` starts them in the background. Without a profile, only PostgreSQL 17 starts:

```bash
docker compose -f harness/docker-compose.yml up -d
```

2. Define two shortcuts. Put them into every new terminal, or into your shell's start file. `exec postgres psql` runs the client `psql` *inside* the container, so you don't have to install it:

```bash
alias dc='docker compose -f harness/docker-compose.yml --profile pool --profile replica'
alias pg='docker compose -f harness/docker-compose.yml exec postgres psql -U lab'
export DSN=postgresql://lab:lab@127.0.0.1:5432/lab
export RACE_DSN=postgresql://lab:lab@127.0.0.1:5432/race
```

`pg lab` opens a prompt in the database `lab`, and `\q` leaves it. A **DSN** is a connection address: user, password, host, port and database.

3. Create a second database for the race scripts:

```bash
dc exec postgres createdb -U lab race
```

⚠️ This step matters. The files in `harness/races/` begin with `DROP TABLE IF EXISTS acct`, and project P1.1 has a table with the same name. If you run a race in the database `lab`, it deletes your experiment. So always pass `--dsn "$RACE_DSN"` to `isorace.py`.

4. Check the connection from Python: `python -c "import os, psycopg; print(psycopg.connect(os.environ['DSN']).execute('SELECT version()').fetchone())"`.

**If it doesn't work:** `port is already allocated` → another PostgreSQL uses port 5432. `docker ps` lists the containers; stop the lab container of the chapters with `docker stop pg-lab`. `Connection refused` → the server needs a few seconds after the start; `dc logs postgres` shows its messages. To start again from zero, `dc down -v` deletes the containers **and all data**.

**About the numbers below.** They were not measured on a PostgreSQL server. Results that follow from PostgreSQL's rules (which transaction fails, how many rows a query returns) are exact. Times, buffers and sizes are marked as estimates or shown with their calculation. Your own measurement is the evidence.

### D1.1 — Fill the anomaly table from evidence, not memory
- **After:** `week1_databases/01_acid_and_isolation.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `isorace.py`
- **Question:** Which anomalies does each PostgreSQL isolation level actually allow?
- **Predict:** fill a 4 × 3 table (lost update, non-repeatable read, phantom, write skew × RC/RR/SERIALIZABLE) with "happens / prevented / error" **before** running anything.

**Background.** An **isolation level** says how much a transaction can notice of other transactions that run at the same time. PostgreSQL has three real ones: Read Committed (RC, the default), Repeatable Read (RR) and Serializable. The four anomalies in one line each (more: `week1_databases/01_acid_and_isolation.md` §3 and §4):

- **Lost update:** two transactions read the same value, each calculates a new one, and the second write destroys the first.
- **Non-repeatable read:** you read a row twice in one transaction and get two values.
- **Phantom:** you repeat a query with a condition and get additional rows.
- **Write skew:** two transactions check the same rule, write *different* rows, and together break the rule.

`isorace.py` opens several connections and executes the statements of a `.race` file in exactly the written order. So the race happens every time, and not only when you are lucky.

**Do**

1. Read `harness/races/lost_update.race` first. `A:` and `B:` are two sessions, `-> a_bal` stores a value that the "application" has read, and `{a_bal}` uses it later.
2. Write your table into the evidence file.
3. Run the four races at all three levels:

```bash
for r in lost_update nonrepeatable_read phantom write_skew; do
  python harness/isorace.py harness/races/$r.race --all-levels --dsn "$RACE_DSN"
done
```

**How to read the output.** Each line shows the time, the session with the step number, the SQL, and the result. `⏳ BLOCKED` means that the statement waits for a lock. `↳ B step 6 unblocked` shows what happened when the lock was released. `check` prints the final state next to the correct value. The races `nonrepeatable_read` and `phantom` have no check: compare `first` and `second` in the lines of session A yourself.

**Record**

| Anomaly | RC | RR | SERIALIZABLE | Cells I got wrong |
|---|---|---|---|---|
| Lost update | | | | |
| Non-repeatable read | | | | |
| Phantom | | | | |
| Write skew | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Anomaly | RC | RR | SERIALIZABLE |
|---|---|---|---|
| Lost update | **happens** (final 50, correct 20) | error 40001 (final 70) | error 40001 (final 70) |
| Non-repeatable read | **happens** (100, then 40) | prevented (100, 100) | prevented |
| Phantom | **happens** (2, then 3) | prevented (2, 2) | prevented |
| Write skew | **happens** (1,500 paid, limit 1,000) | **happens** (1,500) | error 40001 (800) |

- **RC takes a new snapshot for each statement**, so the second `SELECT` sees what others have committed in the meantime. In the lost update, B waits for A's row lock and then writes the value that it calculated from the old balance: 100 − 50 = 50. The debit of 30 is gone.
- **RR takes one snapshot for the whole transaction.** B wants to change a row that has changed since its snapshot, so PostgreSQL refuses: `40001 could not serialize access due to concurrent update`. The final 70 is correct for A alone. B must run again, and then the result is 20.
- **Write skew at RR:** A and B insert two different rows. No row was changed twice, so there is no conflict that RR could see. Serializable also records what each transaction has *read*, and finds that neither order of the two gives this result. In this script the error appears at B's `COMMIT` (step 8), not at the `INSERT`.

"Error" is good news. It means that the database noticed the problem and that your code must retry.

</details>

**If it doesn't work:** `database "race" does not exist` → step 3 of the setup. `psycopg 3 is required` → activate the virtual environment.

**Conclude:** learn the table by its two exceptions. RC allows all four. RR stops three. Only Serializable stops write skew, and it needs a retry loop.

**Say it:** "In Postgres, Repeatable Read is snapshot isolation: it stops non-repeatable reads and phantoms, and turns a lost update into a serialization error — but write skew still gets through. Only Serializable catches it, and it does so by aborting one transaction, so you need a retry loop."

### D1.2 — See MVCC: row versions, dead tuples, bloat
- **After:** `week1_databases/01_acid_and_isolation.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `psql`
- **Question:** What does an UPDATE physically do in Postgres?
- **Predict:** table size after updating every row of a 100 000-row table 5 times (before VACUUM), as a multiple of the original.

**Background.** PostgreSQL never overwrites a row. An `UPDATE` writes a **new version** of the row and marks the old one as ended. Each version carries two hidden columns: `xmin`, the transaction that created it, and `xmax`, the transaction that ended it (0 if none). `ctid` is its physical address: (page number, position in the page). This is **MVCC**, multi-version concurrency control. A version that no transaction can see any more is a **dead tuple**. `VACUUM` marks the space of dead tuples as free. The space that they waste is called **bloat**. (More: `week1_databases/01_acid_and_isolation.md` §5.1.)

**Do.** Open a prompt with `pg lab` and run:

```sql
CREATE TABLE t (id int PRIMARY KEY, v int);
INSERT INTO t SELECT g, 0 FROM generate_series(1, 100000) g;     -- one row for each number
ALTER TABLE t SET (autovacuum_enabled = off);                    -- no automatic cleaning during the test

SELECT ctid, xmin, xmax, * FROM t WHERE id = 1;
UPDATE t SET v = v + 1 WHERE id = 1;
SELECT ctid, xmin, xmax, * FROM t WHERE id = 1;                  -- what changed?

SELECT pg_relation_size('t') AS bytes, pg_size_pretty(pg_relation_size('t')) AS size;
```

Now update all rows five times. In `psql`, `\watch` could repeat a query, but five lines are clearer:

```sql
UPDATE t SET v = v + 1;
UPDATE t SET v = v + 1;
UPDATE t SET v = v + 1;
UPDATE t SET v = v + 1;
UPDATE t SET v = v + 1;
SELECT pg_size_pretty(pg_relation_size('t'));
SELECT n_live_tup, n_dead_tup FROM pg_stat_user_tables WHERE relname = 't';   -- wait 1–2 s before this line

VACUUM t;
SELECT pg_size_pretty(pg_relation_size('t'));
VACUUM FULL t;                                                   -- rewrites the table; locks it completely
SELECT pg_size_pretty(pg_relation_size('t'));
DROP TABLE t;
```

`pg_relation_size` is the size of the table file without its indexes. `n_dead_tup` is an estimate that sessions report with a short delay.

**Record**

| Moment | size | multiple of the start | `n_dead_tup` |
|---|---|---|---|
| after the insert | | 1 | |
| after five updates | | | |
| after `VACUUM` | | | |
| after `VACUUM FULL` | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

- **`ctid` and `xmin` change with the single UPDATE.** You are looking at another physical row. `xmax` of the new version is 0.
- **After the insert: 443 pages, about 3.5 MB.** The calculation: a row with two `int` columns needs 24 bytes of header + 8 bytes of data + 4 bytes for its entry in the page's directory = 36 bytes. A page of 8,192 bytes has a header of 24, so 8,168 / 36 = 226 rows fit. 100,000 / 226 = 443 pages, and 443 × 8 KB ≈ 3.5 MB.
- **After five updates: about six times as much, 21 MB**, with about 500,000 dead tuples. The pages were full, so each update had to put 100,000 new versions into new pages.
- **After `VACUUM`: the same size**, but `n_dead_tup` is 0. The space is free for new rows *of this table*. The file can only shrink if the pages at its end are empty, and here the live rows are at the end.
- **After `VACUUM FULL`: 3.5 MB again.** It writes a new, compact file. During this time nobody can read or write the table, so on a production table it is an outage.

</details>

**Conclude:** in production autovacuum does this work continuously, and a stable table reaches a stable size. Trouble starts when something keeps old snapshots alive, for example a transaction that somebody left open: then VACUUM may not remove anything newer than that snapshot. `week1_databases/01_acid_and_isolation.md` §6.7 shows it.

**Say it:** "An UPDATE writes a new row version and marks the old one dead; readers keep seeing the version their snapshot allows. VACUUM makes the space reusable, it normally doesn't shrink the file. A long-running transaction holds the horizon back and bloats everything."

### D1.3 — Stale reads from a replica, on demand
- **After:** `week1_databases/02_cap_and_distributed.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** compose profile `replica`, `psql`
- **Question:** What does asynchronous replication mean for "I just wrote it, why can't I read it"?
- **Predict:** the percentage of "write on primary, immediately read on replica" pairs that miss the write, under no load.

**Background.** PostgreSQL writes every change to the **WAL** (write-ahead log) first. A **streaming replica** receives this log from the primary and applies it, which is called **replay**. By default this is asynchronous: the primary answers "committed" without waiting for the replica. An **LSN** (log sequence number) is a position in the WAL, such as `0/5032A10`. If the replica's replay position has reached the LSN of your write, the replica contains your write. (More: `week1_databases/02_cap_and_distributed.md` §6.3 and §6.4.)

**Do**

1. Start the replica: `dc up -d postgres postgres-replica`. The first start copies the primary, which takes some seconds. It listens on port 5433. Test that it is a replica; the answer must be `t`:

```bash
dc exec postgres-replica psql -U lab -c "SELECT pg_is_in_recovery()"
```

2. In `stale.py` (in the folder `u01-d1-3/`), write a script that opens **one** connection to each server with `autocommit=True` and keeps both open. A thousand times: insert a row with a new id on the primary, select this id on the replica immediately, and count the misses. Start from:

```python
import psycopg

PRIMARY = "postgresql://lab:lab@127.0.0.1:5432/lab"
REPLICA = "postgresql://lab:lab@127.0.0.1:5433/lab"

with (
    psycopg.connect(PRIMARY, autocommit=True) as primary,
    psycopg.connect(REPLICA, autocommit=True) as replica,
):
    primary.execute("CREATE TABLE IF NOT EXISTS lag_test (id int PRIMARY KEY)")
    primary.execute("TRUNCATE lag_test")
    # your loop: insert on primary, select on replica, count the misses
```

`autocommit=True` means that each statement is its own transaction, so the insert is committed when `execute` returns.

3. Stop the replay by hand. Open `dc exec postgres-replica psql -U lab` and run `SELECT pg_wal_replay_pause();`. Insert ten rows on the primary with `pg lab -c "INSERT INTO lag_test SELECT generate_series(2001, 2010)"`. Count them on both servers with `SELECT count(*) FROM lag_test WHERE id > 2000;`, and compare the positions:

```sql
SELECT pg_current_wal_insert_lsn();          -- on the primary: the end of the WAL now
SELECT pg_last_wal_receive_lsn(),            -- on the replica: what has arrived
       pg_last_wal_replay_lsn();             -- on the replica: what has been applied
SELECT application_name, state, replay_lag,  -- on the primary: how it sees its replicas
       pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes
FROM pg_stat_replication;
```

4. Run `SELECT pg_wal_replay_resume();` on the replica, and query again.

Why `pg_current_wal_insert_lsn()` and not `pg_current_wal_lsn()`? The first is the end of all WAL that has been created. The second is the end of what has been written out to the file, which can be behind if `synchronous_commit` is off. When you need a position that certainly contains your commit, use the first, *after* the commit.

**Record**

| Situation | misses of 1,000 | receive − replay | `lag_bytes` |
|---|---|---|---|
| no load | | | |
| replay paused | (ten rows) | | |
| after resume | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

- **No load:** the number depends on a race of well under a millisecond between two paths: your next `SELECT` and the WAL stream. Between two containers on one laptop, anything from 0% to a large share of misses is possible, and it changes between runs. Even 0% proves nothing: it says that the replica was fast enough 1,000 times, on an idle machine without a real network.
- **Paused:** all ten rows are missing. The *receive* position moves on, while the *replay* position stands still. So the data is already on the replica's disk, and it is still invisible to queries.
- `lag_bytes` grows with every write. Don't rely on `replay_lag` during the pause: it is a time that is only updated when the replica confirms new replay.
- **After resume** the replica needs a moment and then has everything. Nothing was lost.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `replica.execute("SELECT 1 FROM lag_test WHERE id = %s", (i,)).fetchone()` is `None` for a miss.
2. If you open a new connection for each read, the connection takes several milliseconds, and the replica catches up in that time. You then measure 0% for the wrong reason.

</details>

**If it doesn't work:** `dc logs postgres-replica` with `insufficient parameter settings` → you have an old copy of `harness/config/pg-replica.sh`. The replica needs a `max_connections` that is at least as high as the primary's 200. Copy the harness again, remove the container with `dc rm -sf postgres-replica`, delete its volume (find the name that ends in `pgreplica` with `docker volume ls`, then `docker volume rm <name>`), and start again.

**Conclude:** "usually fresh" is not a property you can build on. Either the read goes to the primary, or you check the LSN. Project P1.4 builds both.

**Say it:** "Async replicas are eventually consistent: when I read right after a write, N % of the reads were stale, and with replay paused all of them. For money I read from the primary, or wait until the replica has replayed the write's LSN."

### D1.4 — Choose the index by reading buffers, not by guessing
- **After:** `week1_databases/03_indexes.md`
- **Time:** 60 min · **Type:** strategy comparison · **Tools:** `datagen.py pg`, `explain_diff.py`
- **Question:** For "last 20 payments of merchant X", which index, and why does column order matter?
- **Predict:** execution time with no index, `(merchant_id)`, `(merchant_id, created_at)`, `(created_at, merchant_id)`.

**Background.** Without an index, the server reads the whole table (a **sequential scan**). A **B-tree index** is a sorted copy of some columns with pointers to the rows. A **composite index** is sorted by the first column, and within equal values by the second. So the order of the columns decides which questions it answers without reading too much. PostgreSQL counts its work in **buffers**, pages of 8 KB. `shared hit` pages came from its own cache, `read` pages came from outside. (More: `week1_databases/03_indexes.md` §3 and `week1_databases/04_explain_analyze.md` §2.7.)

**Do**

1. Generate the data. The SQL file is small, because the database creates the rows itself. It needs a few minutes and about 2 GB of disk space:

```bash
python harness/datagen.py pg --rows 5000000 --merchants 20000 --out seed.sql
dc exec -T postgres psql -U lab lab < seed.sql
```

`-T` is necessary when the input comes from a file. The last lines of the output must show 20,000 merchants and 5,000,000 payments. The tables are in the schema `lab`, a kind of folder inside the database, so their names are `lab.merchants` and `lab.payments`.

2. Set the queries for a **hot** and a **cold** merchant, and capture the state without an index:

```bash
COLD="SELECT id, amount_cents, status FROM lab.payments WHERE merchant_id = 4242 ORDER BY created_at DESC LIMIT 20"
HOT="SELECT id, amount_cents, status FROM lab.payments WHERE merchant_id = 1 ORDER BY created_at DESC LIMIT 20"
python harness/explain_diff.py capture noindex_cold "$COLD"
python harness/explain_diff.py capture noindex_hot "$HOT"
```

`capture` runs `EXPLAIN (ANALYZE, BUFFERS)` three times, keeps the fastest run, prints the plan as a tree, and saves it under the given name in `results/explain/`. `EXPLAIN ANALYZE` really executes the query and shows what each step did.

3. For each of the three indexes: create it, run `ANALYZE`, capture both queries, and **drop it** before the next one. Otherwise the planner chooses between several and you don't know what you measured:

```bash
pg lab -c "CREATE INDEX m ON lab.payments (merchant_id)" -c "ANALYZE lab.payments"
python harness/explain_diff.py capture m_cold "$COLD"
python harness/explain_diff.py capture m_hot "$HOT"
pg lab -c "\di+ lab.*" -c "DROP INDEX lab.m"
```

`\di+ lab.*` lists the indexes with their sizes. Use the names `mc` for `(merchant_id, created_at)` and `cm` for `(created_at, merchant_id)`.

4. Compare: `python harness/explain_diff.py compare noindex_cold mc_cold`.
5. Keep only `(merchant_id, created_at)` for the next drills.

**Record**

| Index | size | cold: ms | cold: buffers | hot: ms | hot: buffers |
|---|---|---|---|---|---|
| none | – | | | | |
| `(merchant_id)` | | | | | |
| `(merchant_id, created_at)` | | | | | |
| `(created_at, merchant_id)` | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

First the data. The generator gives merchant 1 about 184,000 payments (3.7% of the table) and merchant 4242 about 230. The table has roughly 90,000 pages. From this you can calculate the buffers:

| Index | cold (≈ 230 rows) | hot (≈ 184,000 rows) |
|---|---|---|
| none | all ≈ 90,000 pages | all ≈ 90,000 pages |
| `(merchant_id)` | ≈ 230: one page per payment, then sort | ≈ 79,000 or all: its rows are in almost every page |
| `(merchant_id, created_at)` | ≈ 25 | ≈ 25 |
| `(created_at, merchant_id)` | ≈ 1,600 index pages, or another plan | very few: it soon finds 20 |

- **`(merchant_id)`** finds the rows, but it must read *all* payments of the merchant and sort them before it knows the newest 20. Good for the cold merchant, terrible for the hot one.
- **`(merchant_id, created_at)`** jumps to the merchant's last entry and walks backwards 20 steps: a few index pages plus up to 20 table pages. The cost is the same for every merchant. The plan shows `Limit → Index Scan Backward` and no `Sort`.
- **`(created_at, merchant_id)`** walks back through *all* payments in time order and keeps those of the merchant. For merchant 1, about 20 / 0.037 = 540 entries are enough. For merchant 4242 it needs about 427,000 entries. So this index looks perfect if you test it only with your biggest customer.

Without an index expect some hundred milliseconds, and with the right one well under a millisecond.

</details>

**If it doesn't work:** `could not resize shared memory segment` → Docker gives containers only 64 MB of shared memory. Pass `--setup "SET max_parallel_workers_per_gather = 0"` to `capture`, which switches parallel plans off. The first capture is much slower than the others → normal, the data was not in the cache yet. That is why the tool runs three times.

**Conclude:** equality columns first, then the column of the `ORDER BY`. And test with a big *and* a small customer.

**Say it:** "A composite index on (merchant_id, created_at) serves both the filter and the sort, so Postgres reads 20 index entries and stops. Reversed, it has to walk back through everybody's payments. I check `BUFFERS`, not only time — time lies when the cache is warm."

### D1.5 — Catch the planner misestimating
- **After:** `week1_databases/04_explain_analyze.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `explain_diff.py`
- **Question:** Why does the same query get a terrible plan for some parameters?
- **Predict:** estimated vs actual rows for `status = 'pending' AND captured_at IS NOT NULL` (the generator never captures pending payments).

**Background.** The **planner** chooses a plan before it knows the result, so it must estimate how many rows each step returns. It uses **statistics** about each column, collected by `ANALYZE`. The **selectivity** of a condition is the fraction of rows that match. For two conditions the planner multiplies their selectivities, as if the columns had nothing to do with each other. **Extended statistics** measure columns together. A **generic plan** is a plan of a prepared statement that is made once, for an average value. (More: `week1_databases/04_explain_analyze.md` §2.10 and §4.3.)

**Do** (with the data of D1.4)

1. Capture the query and look for the line with ⚑, which marks a wrong estimate:

```bash
BAD="SELECT count(*) FROM lab.payments WHERE status = 'pending' AND captured_at IS NOT NULL"
python harness/explain_diff.py capture misestimate "$BAD"
```

2. Try extended statistics, and capture again. Does the estimate move?

```bash
pg lab -c "CREATE STATISTICS lab.s (dependencies) ON status, captured_at FROM lab.payments" -c "ANALYZE lab.payments"
python harness/explain_diff.py capture misestimate_ext "$BAD"
```

Think about what a "dependency" says: *if I know the status, I know captured_at*. Does that help here?

3. See a case where it does help. In this small table, the postcode determines the city:

```sql
CREATE TABLE lab.addr AS SELECT g AS id, g % 1000 AS postcode, (g % 1000) / 10 AS city
FROM generate_series(1, 1000000) g;
ANALYZE lab.addr;
EXPLAIN ANALYZE SELECT * FROM lab.addr WHERE postcode = 420 AND city = 42;
CREATE STATISTICS lab.s2 (dependencies) ON postcode, city FROM lab.addr;
ANALYZE lab.addr;
EXPLAIN ANALYZE SELECT * FROM lab.addr WHERE postcode = 420 AND city = 42;
```

4. Generic against custom plans. Create an index for this step, then compare the plans for the hot and the cold merchant. `--setup` runs a statement on the same connection before the query:

```bash
pg lab -c "CREATE INDEX m ON lab.payments (merchant_id)"
P="PREPARE p (bigint) AS SELECT sum(amount_cents) FROM lab.payments WHERE merchant_id = \$1"
for mode in force_custom_plan force_generic_plan; do
  for merchant in 1 4242; do
    python harness/explain_diff.py capture "${mode}_$merchant" "EXECUTE p($merchant)" \
      --setup "SET plan_cache_mode = $mode" --setup "$P"
  done
done
```

The backslash in `\$1` stops the shell from replacing `$1`. By default PostgreSQL makes custom plans for the first five executions and may switch to the generic one afterwards. The setting forces one or the other, so you don't have to execute it six times.

**Record**

| Query | estimated rows | actual rows | plan (node names) |
|---|---|---|---|
| pending and captured | | | |
| … with dependencies | | | |
| postcode and city, before / after | | | |
| hot, custom / generic | | | |
| cold, custom / generic | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

- **Pending and captured:** the estimate is about 5,000,000 × 0.06 × 0.90 = **270,000** rows, and the actual number is **0**. In a parallel plan you see it divided over the processes, about 112,000 each with two workers.
- **With `dependencies`: no change.** Two reasons. This kind of statistics is used only for conditions with `=` or `IN`, not for `IS NOT NULL`. And the idea doesn't fit: a dependency says that the second condition is *already implied* by the first, so it raises estimates that are too low. Our problem is the opposite: the two conditions exclude each other.
- **What would help?** Not another kind of statistics; the best solution is a better model. If "captured" is a status, the query needs only one condition. A `CHECK (status <> 'pending' OR captured_at IS NULL)` documents the rule and guards it.
- **Postcode and city:** before, about 1,000,000 / 1,000 / 100 = 10 rows are estimated, and 1,000 are found. With the dependency, the estimate is close to 1,000.
- **Hot and cold:** with a custom plan, the estimate for merchant 1 is near 184,000 rows, and the planner reads a large part of the table. For 4242 it uses the index for some hundred rows. The generic plan estimates one average merchant, 5,000,000 / 20,000 ≈ 250 rows, and treats both the same. For the hot merchant that is wrong by a factor of about 700.

</details>

**Clean up:** `pg lab -c "DROP INDEX lab.m" -c "DROP TABLE lab.addr" -c "DROP STATISTICS lab.s"`.

**Conclude:** when a query is slow only for some values, first compare estimated and actual rows. A factor of ten or more explains most bad plans. Then ask *why* the planner believed it: old statistics, dependent columns, or an average plan.

**Say it:** "The planner multiplies selectivities as if columns were independent and assumes average values for generic plans. When estimates are off by orders of magnitude, joins and index choices go wrong — extended statistics or a custom plan fix some of it, and sometimes the honest fix is the data model."

### D1.6 — Let the database refuse unbalanced books
- **After:** `week1_databases/05_schema_triggers_sp.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `psql`, `invariants.py`
- **Question:** Why put an invariant in the database when the domain already checks it?
- **Predict:** whether inserting two postings (+100, −90) in one transaction fails at the INSERT or at COMMIT.

**Background.** In **double-entry bookkeeping** each movement of money is a *journal entry* with at least two *postings*, and the postings of one entry sum to zero. An **invariant** is a rule that must always be true, such as this one. A `CHECK` constraint sees only one row, so it can't test a sum over several rows. A **constraint trigger** is a function that the database runs for each changed row. Declared as `DEFERRABLE INITIALLY DEFERRED`, it runs at `COMMIT` and not at once. That is necessary, because after the first of two inserts the entry is always unbalanced. (More: `week1_databases/05_schema_triggers_sp.md` §3.8.)

**Do**

1. Create a separate database, and load the block "The core schema" from `lab/01_PROOFS.md`. Save that SQL block as `schema.sql` (in the folder `u01-d1-6/`):

```bash
dc exec postgres createdb -U lab ledger
dc exec -T postgres psql -U lab -v ON_ERROR_STOP=1 ledger < u01-d1-6/schema.sql
```

`-v ON_ERROR_STOP=1` makes `psql` stop at the first error instead of continuing.

2. Open `pg ledger`. `\set VERBOSITY verbose` makes `psql` print the **SQLSTATE**, the five-character code of each error. Then insert a balanced and an unbalanced entry, and watch *which* statement fails:

```sql
\set VERBOSITY verbose
BEGIN;
INSERT INTO journal_entries (kind) VALUES ('capture') RETURNING id;            -- note the id, here 1
INSERT INTO postings (entry_id, account, amount_minor, currency) VALUES (1, 'acquirer:receivable', 100, 'CHF');
INSERT INTO postings (entry_id, account, amount_minor, currency) VALUES (1, 'merchant:42:pending', -100, 'CHF');
COMMIT;

BEGIN;
INSERT INTO journal_entries (kind) VALUES ('capture') RETURNING id;            -- use the new id below
INSERT INTO postings (entry_id, account, amount_minor, currency) VALUES (2, 'acquirer:receivable', 100, 'CHF');
INSERT INTO postings (entry_id, account, amount_minor, currency) VALUES (2, 'merchant:42:pending', -90, 'CHF');
COMMIT;
```

3. Play the "admin script" that ignores your Python code. First switch the trigger off, repeat the unbalanced insert with a new entry, and switch it on again:

```sql
ALTER TABLE postings DISABLE TRIGGER postings_balanced;
-- … the unbalanced entry again, with its new id …
ALTER TABLE postings ENABLE TRIGGER postings_balanced;
```

4. Search for violations with the invariant checker. Each query in the file returns the rows that break a rule:

```bash
python harness/invariants.py harness/invariants/ledger.sql --once --dsn postgresql://lab:lab@127.0.0.1:5432/ledger
echo "exit code: $?"
```

**Record:** the statement that failed and its SQLSTATE; the invariants violated after step 3; whether switching the trigger on again reported the old mistake.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

- **The error appears at `COMMIT`:** `ERROR: P0001: journal entry 2 does not balance`, with the line `DETAIL: CHF is off by 10`. `P0001` is the general code for `RAISE EXCEPTION` in a function. Both inserts were accepted. After the failed `COMMIT` nothing of this transaction remains, not even the journal entry.
- The id 2 is used up although the transaction was rolled back. Sequences don't go back, so gaps in ids are normal.
- **Without the trigger** the unbalanced entry is stored. The checker reports two violated rules, `entries_balance` (one entry, sum 10) and `books_balance_per_currency` (CHF, 10), and ends with exit code 1.
- **Switching the trigger on again checks nothing.** Triggers look at new changes, not at existing rows. That is why you need both: the trigger to prevent, and a regular invariant query to detect.

</details>

**If it doesn't work:** the first entry has another id than 1 → use the id that `RETURNING` printed. `current transaction is aborted` → an earlier statement in this transaction failed; type `ROLLBACK;` and begin again.

**Conclude:** the application must expect errors at `COMMIT` too. If your framework commits after the handler has returned, you may already have sent "201 Created" to the client.

**Say it:** "The domain check gives good errors; the deferred constraint trigger makes unbalanced books impossible for every normal code path, including scripts written next year. It fires at COMMIT, so multi-row entries can be built up first."

### D1.7 — Run out of connections
- **After:** `week1_databases/06_scaling.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** `psycopg`, `psycopg_pool`, compose profile `pool`
- **Question:** Why does an app with 300 threads take a 200-connection database down, and what fixes it?
- **Predict:** errors and p99 for 300 concurrent "open connection, `SELECT pg_sleep(0.05)`, close" workers, vs a pool of 20.

**Background.** For every connection, PostgreSQL starts an operating-system **process**. Starting it, checking the password and loading its caches takes several milliseconds, and it uses memory while it exists. `max_connections` is the limit, 200 in our Compose file. A **connection pool** keeps a few connections open and lends them out. A thread that finds none free waits. **PgBouncer** is a pooler that runs as its own server between many clients and the database. In **transaction mode** a client gets a server connection only for the duration of one transaction. (More: `week1_databases/06_scaling.md` §2.)

**Do**

1. Before you run anything, calculate for a pool of 20 and a query of 50 ms: the maximum queries per second, the total time for 300 × 20 = 6,000 tasks, and how long a task waits if 300 threads share 20 connections.
2. In `connections.py` (in the folder `u01-d1-7/`), write one function for each variant, and measure each with this frame:

```python
import threading
import time
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

THREADS, TASKS_PER_THREAD = 300, 20


def measure(name: str, task: Callable[[], None]) -> None:
    errors: Counter[str] = Counter()
    latencies: list[float] = []
    lock = threading.Lock()

    def worker() -> None:
        for _ in range(TASKS_PER_THREAD):
            start = time.perf_counter()
            try:
                task()
            except Exception as exc:  # noqa: BLE001 — we want to count every kind of error
                with lock:
                    errors["too many clients" if "too many clients" in str(exc) else type(exc).__name__] += 1
            else:
                with lock:
                    latencies.append(time.perf_counter() - start)

    start = time.perf_counter()
    with ThreadPoolExecutor(THREADS) as executor:
        futures = [executor.submit(worker) for _ in range(THREADS)]
        for future in futures:
            future.result()
    total = time.perf_counter() - start
    latencies.sort()
    p99 = latencies[int(len(latencies) * 0.99)] if latencies else float("nan")
    print(f"{name}: ok {len(latencies)}, errors {dict(errors)}, {len(latencies) / total:.0f}/s, p99 {p99 * 1000:.0f} ms")
```

3. **Variant A, a connection for each task:** the task opens a connection to `DSN`, executes `SELECT pg_sleep(0.05)`, and closes it.
4. **Variant B, a pool in the application:** `psycopg_pool.ConnectionPool(DSN, min_size=20, max_size=20)`. The task borrows a connection with `with pool.connection() as conn:`.
5. **Variant C, PgBouncer:** start it with `dc up -d pgbouncer`, and run the code of variant A with port **6432** instead of 5432. During the run, count the real server connections in another terminal:

```bash
pg lab -c "SELECT count(*) FROM pg_stat_activity WHERE datname = 'lab'"
```

6. **Bonus — what transaction mode breaks.** Start the pooler fresh with `dc restart pgbouncer`. Open two `psql` sessions through it (`dc exec postgres psql postgresql://lab:lab@pgbouncer:6432/lab`). In the first run `SET statement_timeout = '7s';`. In the second run `SHOW statement_timeout;`.

**Record**

| Variant | ok | errors | tasks per second | p99 | server connections |
|---|---|---|---|---|---|
| A: connection per task | | | | | |
| B: pool of 20 | | | | | |
| C: A through PgBouncer | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

- **A:** many errors `FATAL: sorry, too many clients already`. At most 200 of the 300 threads can have a connection. The others fail at once and immediately try their next task, so thousands of the 6,000 tasks can fail. While this runs, *every* other program is locked out too, including your own `psql`.
- **B:** no errors. 20 connections / 0.050 s = **400 per second** at most, so 6,000 tasks need about 15 s. With 300 threads and 20 connections, each task takes about 300 / 400 = **0.75 s**, and 0.70 s of it is waiting.
- **C:** no errors, although the clients open and close connections all the time. The pooler has `DEFAULT_POOL_SIZE: 10` in the Compose file, so the maximum is 10 / 0.050 = 200 per second, and a task takes about 1.5 s. PostgreSQL sees about 10 connections from the pooler. C is slower than B only because its pool is half as large.
- **Bonus:** the second client sees `7s`, a setting it never made. PgBouncer gave it the same server connection. `SET LOCAL` inside a transaction is safe. The SQL command `PREPARE` has the same problem, because the next transaction may run on another server connection, where the statement doesn't exist.

The database didn't become faster in B and C. The waiting moved to a place where it is cheap and controlled. `pg_sleep` needs no CPU, so more connections would help here. Real queries need CPU and disk, and beyond a small multiple of the CPU cores more connections make everything slower.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. A refused connection raises `psycopg.OperationalError` from `connect()`. Its `sqlstate` attribute is usually empty, because the error happened before a session existed. So the frame looks at the text.
2. Create the pool once, outside the task. A pool inside the task is variant A with extra work.
3. If tasks fail with `PoolTimeout`, they waited longer than the pool's `timeout`, 30 s by default.

</details>

**If it doesn't work:** `Too many open files` → each connection needs a file descriptor; run `ulimit -n 4096` in the same terminal. Login errors on port 6432 → `dc logs pgbouncer`, and give it some seconds after the start.

**Conclude:** the number that must fit is *instances × pool size*. Ten application instances with a pool of 30 need 300 connections, too many for this server, although each instance looks harmless.

**Say it:** "Each Postgres connection is a process with real memory; you size the pool to the database, not to the number of threads. App-side pools plus PgBouncer in transaction mode let thousands of clients share tens of server connections — at the cost of session state."

### D1.8 — Count the N+1
- **After:** `week1_databases/07_nosql_and_orm.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** SQLAlchemy 2.0, `bench.py`
- **Question:** How many queries does "list 500 payments with their merchant name" really issue?
- **Predict:** query count and time with default lazy loading.

**Background.** An **ORM** (object-relational mapper) such as SQLAlchemy turns rows into Python objects. With **lazy loading**, a related object is fetched only when you touch the attribute: `payment.merchant` sends a query at that moment. In a loop this gives one query for the list plus one for each related object, the **N+1 problem**. **Eager loading** fetches everything up front: `joinedload` with a `JOIN`, `selectinload` with a second query `WHERE id IN (…)`. The session's **identity map** keeps one object for each primary key, so a merchant that is already loaded costs no new query. (More: `week1_databases/07_nosql_and_orm.md` §4.5.)

**Do** (with the data of D1.4)

1. Save the mapping and the counter as `models.py` (in the folder `u01-d1-8/`). SQLAlchemy needs the driver name in the address, hence `postgresql+psycopg://`:

```python
from sqlalchemy import ForeignKey, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Merchant(Base):
    __tablename__ = "merchants"
    __table_args__ = {"schema": "lab"}
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = {"schema": "lab"}
    id: Mapped[int] = mapped_column(primary_key=True)
    merchant_id: Mapped[int] = mapped_column(ForeignKey("lab.merchants.id"))
    amount_cents: Mapped[int]
    merchant: Mapped[Merchant] = relationship()


engine = create_engine("postgresql+psycopg://lab:lab@127.0.0.1:5432/lab")
statements: list[str] = []


@event.listens_for(engine, "before_cursor_execute")
def count_statement(conn, cursor, statement, parameters, context, executemany) -> None:
    statements.append(statement)
```

SQLAlchemy calls `count_statement` before each statement that it sends. The mapping contains only the columns that you need; the others stay in the table.

2. In `page.py` (in the folder `u01-d1-8/`), load 500 payments ordered by `id`, and build a list of `(payment.id, payment.merchant.name, payment.amount_cents)`. Print `len(statements)` and the elapsed time.
3. Do the same with `selectinload(Payment.merchant)` and with `joinedload(Payment.merchant)`. Use a **new session** for each variant and call `statements.clear()` before it. An old session already has the merchants in its identity map.
4. Print the first and the last statement of each variant and read the SQL.
5. Count the distinct merchants among the 500 payments, and explain your first number with it.

**Record**

| Variant | queries | ms | form of the SQL |
|---|---|---|---|
| lazy | | | |
| `selectinload` | | | |
| `joinedload` | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Variant | queries | form of the SQL |
|---|---|---|
| lazy | 1 + number of **distinct** merchants, about **448** | one `SELECT … WHERE id = …` for each new merchant |
| `selectinload` | 2 | the payments, then `WHERE merchants.id IN (…)` |
| `joinedload` | 1 | `LEFT OUTER JOIN` |

The popular answer "501 queries" is only the worst case. In this data, 500 random payments belong to about 447 different merchants, and each repeated merchant comes from the identity map. For a list of 500 payments of *one* merchant, lazy loading needs 2 queries. So an N+1 can be invisible in a test with little data.

Time: each query is fast, perhaps 0.3 to 1 ms including the work in Python, so the lazy page takes some hundred milliseconds. With a network round trip of 2 ms to the database, add 448 × 2 ms ≈ 0.9 s. The eager variants pay one or two round trips.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `session.scalars(select(Payment).order_by(Payment.id).limit(500)).all()` returns the objects.
2. Loading options go to the query: `select(Payment).options(joinedload(Payment.merchant))`.
3. For step 5 use the objects you already have: `len({p.merchant_id for p in payments})`.

</details>

**Conclude:** write the query count into a test (`assert len(statements) <= 2`) with *several* different merchants in the test data. Then the problem can't come back without a red build.

**Say it:** "Lazy loading turned one page of 500 payments into about 450 queries, one per distinct merchant. I make loading explicit per use case — `selectinload` for collections, `joinedload` for many-to-one — and I assert query counts in tests so it can't come back."

### D1.9 — Write the five classic queries against real data
- **After:** `week1_databases/08_sql_you_write.md`
- **Time:** 60 min · **Type:** kata · **Tools:** `psql`, `datagen.py pg`
- **Question:** Can you write the SQL-round classics correctly the first time, and prove it?
- **Predict:** for each query, the row count you expect before running it.

**Background.** Two words you need: the **grain** of a result is what one row stands for ("one row per merchant and day"). **Fan-out** is the multiplication of rows by a join: a payment with two refunds appears twice, and its amount is added twice. The patterns are in `week1_databases/08_sql_you_write.md`: aggregate before joining (§2.3), top N (§6.1), days with zero (§6.3), duplicates (§6.5), and streaks (§6.8). Here you write them from memory on another schema. A failed attempt followed by a look at the chapter is the exercise.

**Prepare.** The dataset has no refunds. This creates about 54,000 of them: one refund of half the amount for every 100th payment that was settled, and a second one for every 500th:

```sql
SET search_path = lab;                      -- look for table names in the schema "lab"
CREATE TABLE refunds (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payment_id    bigint NOT NULL REFERENCES payments (id),
    amount_cents  bigint NOT NULL CHECK (amount_cents > 0)
);
INSERT INTO refunds (payment_id, amount_cents)
SELECT id, amount_cents / 2 FROM payments WHERE status = 'settled' AND id % 100 = 0;
INSERT INTO refunds (payment_id, amount_cents)
SELECT id, amount_cents / 4 FROM payments WHERE status = 'settled' AND id % 500 = 0;
ANALYZE refunds;
```

"Captured" means `captured_at IS NOT NULL` in all tasks. The table contains three currencies, and adding francs to euros is meaningless, so use only `currency = 'CHF'` when you sum money.

**Do** — on the 5 M-row `lab` dataset (D1.4), timed, out loud:

1. Captured volume and refunded amount per merchant, including merchants with none.
2. Top 3 captured payments per merchant — then the version that includes ties.
3. Daily volume for last month including zero days (`generate_series`). Do it for merchant 20000, who has few payments.
4. Possible duplicate charges: same merchant and amount within 60 s (`lag`).
5. Streaks of ≥ 3 consecutive days with a failed payment, per merchant (gaps and islands).

Write the *wrong* version of #1 first (join before aggregating) and record how far off it is. Say the grain of the result aloud before each query. Stop at twelve minutes per query and open the hint.

**Record**

| # | expected rows | actual rows | time | first version correct? |
|---|---|---|---|---|
| 1 | | | | |
| 2 / with ties | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |

Also: the fan-out error in CHF, and the `EXPLAIN` time for #2 with and without an index on `(merchant_id, amount_cents)`.

<details markdown="1">
<summary><strong>Checks for your results</strong> (open after each query)</summary>

1. **20,000 rows**, one for each merchant. Test: the sum of your volume column must equal `SELECT sum(amount_cents) FROM payments WHERE captured_at IS NOT NULL AND currency = 'CHF'`. In the wrong version it is too high: about 9,000 payments have two refunds, so each of them counts twice. A payment averages about 45 units of currency, and 4 of 7 are in CHF, so expect an error of very roughly CHF 230,000. As a share of the total that is about 0.2%, small enough that nobody would notice it on a dashboard.
2. **60,000 rows** without ties, because even the coldest merchant has dozens of captured payments: 20,000 × 3. With ties it is more, but only if two of the top amounts are equal.
3. **As many rows as the month has days**, 28 to 31. Merchant 20000 has about 83 payments in two years, so most days must show 0 and not be missing. If you get only a few rows, the filter on the merchant turned the outer join into an inner join.
4. **Around 3,100 rows.** Nearly all belong to the merchants with low ids. Many are harmless: about a quarter of all payments have the minimum amount of 50 cents, so equal amounts are common. That is the reason why such a query creates a list for review and never cancels anything automatically.
5. **Around 1,100 streaks of about 180 merchants.** The largest merchant has more than seven failed payments per day, so one streak covers almost the full two years.

The values for 4 and 5 come from a simulation of the generator's random distributions, so yours will be near them but not equal.

The index for #2 lets the window function read each merchant's payments in sorted order, so the large sort disappears. If the planner still sorts, it estimated that reading the whole table is cheaper. Look at `Buffers` to see why.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Two CTEs, each with the grain "one row per merchant", then `merchants LEFT JOIN` both, with `coalesce(…, 0)`. For refunds, join `refunds` to `payments` to find the merchant.
2. `row_number()` gives exactly three; `rank()` includes ties. Filter in an outer query, because `WHERE` runs before window functions.
3. `generate_series(first_day, last_day, interval '1 day')` on the left side. The conditions on the payments belong into the `ON` clause.
4. `lag(created_at) OVER (PARTITION BY merchant_id, amount_cents ORDER BY created_at)`, then compare in an outer query.
5. Distinct days first. Then `day - row_number()` is constant within one streak: group by it, and keep groups with `count(*) >= 3`.

</details>

**Conclude:** the row count is the cheapest test of a query. Decide on it before you run the query, and check it after every join.

**Say it:** "I state the grain first, build it in CTEs, and check row counts after every join — the join-before-aggregate version overstated volume by N CHF without any error. Then I name the index that makes it fast."

---

## Practice day

Create the evidence file first, for example `python harness/evidence.py new p1-1-lose-money --unit U1 --project P1.1 --title "Lose money four ways, keep it one way"`. Write Question and Hypothesis before any code. Use the shortcuts `dc` and `pg` and the variables `DSN` and `RACE_DSN` from the setup at the top of this file.

### P1.1 — Lose money four ways, keep it one way
- **Type:** failure-first + strategy comparison · **Time:** 150 min · **Tools:** `hammer.py`, `invariants.py`, `isorace.py`
- **Question:** "Two requests move money from the same account at the same time. How do you keep the balances right — and what does each option cost?"
- **Hypothesis to write first:** money created or destroyed by read-modify-write transfers at 50 concurrent clients; which safe strategy has the best throughput with 2 hot accounts vs 1 000 accounts.

**Background.** *Read-modify-write* means: read the balance into Python, calculate, write the result back. Between the read and the write, another request can change the same row, and its change is lost. In a transfer two rows are involved. If a **debit** is lost, money appears from nothing; if a **credit** is lost, money disappears. A row that many requests want at the same time is a **hot row**. (More: `week1_databases/01_acid_and_isolation.md` §3.4, §5.4 and §5.8.)

**Prepare** (15 min)

1. Save this as `reset.sql` (in the folder `p1-1-lose-money/`). Run it before **every** measurement, so that each one starts from the same state:

```sql
DROP TABLE IF EXISTS acct;
CREATE TABLE acct (
    id       int    PRIMARY KEY,
    balance  bigint NOT NULL,               -- in rappen
    version  int    NOT NULL DEFAULT 0      -- for the optimistic variant
);
INSERT INTO acct (id, balance) SELECT g, 100000 FROM generate_series(1, 1000) g;
```

```bash
dc exec -T postgres psql -U lab lab < p1-1-lose-money/reset.sql
```

2. Save this frame as `service.py` (in the folder `p1-1-lose-money/`). It contains everything except the strategies:

```python
import os
from collections.abc import Callable

from fastapi import FastAPI, HTTPException
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field

pool = ConnectionPool(os.environ["DSN"], min_size=50, max_size=50, open=True)
app = FastAPI()


class Transfer(BaseModel):
    source: int = Field(alias="from")       # "from" is a keyword in Python
    target: int = Field(alias="to")
    amount: int = Field(gt=0)


class InsufficientFunds(Exception):
    pass


class TooMuchContention(Exception):
    """A retrying variant gave up after its last attempt."""


def transfer_rmw(source: int, target: int, amount: int) -> None:
    raise NotImplementedError               # your code, one function per variant


VARIANTS: dict[str, Callable[[int, int, int], None]] = {"rmw": transfer_rmw}
run = VARIANTS[os.environ.get("VARIANT", "rmw")]


@app.post("/transfers")
def create_transfer(body: Transfer) -> dict[str, str]:
    if body.source == body.target:
        raise HTTPException(400, "source and target are the same account")
    try:
        run(body.source, body.target, body.amount)
    except InsufficientFunds:
        raise HTTPException(409, "insufficient funds") from None
    except TooMuchContention:
        raise HTTPException(503, "please retry") from None
    return {"status": "done"}
```

FastAPI runs a handler that is declared with `def` (not `async def`) in a thread pool, so requests really overlap. That pool has 40 threads by default. So 50 clients give at most 40 transfers at the same time, and the other requests wait. That is enough for this experiment, and it is the same for all variants.

3. Start it: `VARIANT=rmw uvicorn service:app --app-dir p1-1-lose-money --port 8000 --log-level warning`. `--app-dir` is the folder in which uvicorn looks for `service.py`.

**Build the wrong way** (15 min). Write `transfer_rmw`: one transaction that selects both balances, checks `balance >= amount` in Python, and executes two statements `UPDATE acct SET balance = <new value> WHERE id = …`. Leave the default level, Read Committed. Test it with one request, then commit and tag it `p1.1-wrong`.

**Break it** (15 min)

```bash
# money must be conserved: 1 000 × 100 000 = 100 000 000
python harness/invariants.py harness/invariants/accounts.sql --var expected_total=100000000 --interval 0.5 --duration 90 &
# hot: everything between accounts 1 and 2
python harness/hammer.py http://127.0.0.1:8000/transfers -X POST -d '{"from": {rand:2}, "to": {rand:2}, "amount": 1}' -c 50 -n 5000
# spread: random pairs among 1 000 accounts
python harness/hammer.py http://127.0.0.1:8000/transfers -X POST -d '{"from": {rand:1000}, "to": {rand:1000}, "amount": 1}' -c 50 -n 5000
```

`{rand:2}` becomes 1 or 2, independently for each place. So in the hot run half of the requests have the same source and target and get a `400`. That is expected: 5,000 requests are about 2,500 transfers.

`invariants.py` checks two rules every 0.5 s, `no_negative_balance` and `money_conserved`, and prints a time with every violation. Every violation of `money_conserved` is money that appeared or vanished — the timestamped log is your "wrong way" evidence. After each run, get the exact error with `pg lab -c "SELECT sum(balance) - 100000000 AS drift FROM acct"`.

**Decisions you make live**

1. Which variants to implement (at least four): `rmw` (baseline), `rmw` + REPEATABLE READ + retry, `SELECT … FOR UPDATE`, guarded atomic `UPDATE … SET balance = balance - :a WHERE id = :from AND balance >= :a` (+ credit), optimistic `version` column + retry.
2. Lock ordering for two accounts — what happens if you lock `from` then `to` and another request does the reverse? (`harness/races/deadlock.race`.)
3. For the retrying variants: max attempts and backoff; what the client sees after giving up (409? 503?).
4. How the choice changes between hot (2 accounts) and spread (1 000).
5. Where the invariants live: database CHECK (`balance >= 0`), application, or both.

For decision 2, watch a deadlock in slow motion first: `python harness/isorace.py harness/races/deadlock.race --dsn "$RACE_DSN"`. Session A holds row 1 and waits for row 2, and B holds row 2 and waits for row 1. After one second (`deadlock_timeout`) PostgreSQL ends one of them with SQLSTATE `40P01`.

**Fix and re-measure** (60 min). One function per variant, chosen with `VARIANT=…`. Reset the table and run both hammer commands for each. Count the retries and deadlocks in the service, for example with a `collections.Counter` behind a lock that a `GET /counters` endpoint returns.

Then test the **boundary**: account 1 has exactly 10, and two transfers of 10 arrive together. Exactly one may succeed:

```bash
pg lab -c "UPDATE acct SET balance = 10 WHERE id = 1"
python harness/hammer.py http://127.0.0.1:8000/transfers -X POST -d '{"from": 1, "to": 2, "amount": 10}' -c 2 -n 2
pg lab -c "SELECT id, balance FROM acct WHERE id IN (1, 2)"
```

The status line must show `200: 1  409: 1`. Repeat it ten times, because one success proves little in a race.

**Record**

| Variant | load | drift in rappen | deadlocks / retries | 503 | req/s | p99 |
|---|---|---|---|---|---|---|
| `rmw` | hot / spread | | | | | |
| RR + retry | hot / spread | | | | | |
| `FOR UPDATE` | hot / spread | | | | | |
| atomic | hot / spread | | | | | |
| version + retry | hot / spread | | | | | |

<details markdown="1">
<summary><strong>Expected pattern and why</strong> (open after measuring)</summary>

No absolute numbers here, because they depend on your machine. The order of the variants should be this:

- **`rmw`, hot:** a large drift, positive or negative, and it changes on every run. With 40 transfers in progress, most of them calculate from an old balance. Deadlocks can appear as well, because the two updates lock the rows in the order of the request.
- **`rmw`, spread:** a small drift or none in one run. With 1,000 accounts, two overlapping transfers rarely touch the same account. **This is the dangerous result:** the bug is the same, a test finds nothing, and production finds it later.
- **RR + retry:** no drift. In the hot run there are very many `40001` errors: of all transactions that overlap on a row, only the first writer succeeds. Throughput falls, p99 rises, and some requests give up. In the spread run it is nearly as fast as the others.
- **Version + retry:** the same pattern. It is the same idea, "detect the conflict and repeat", done by the application.
- **`FOR UPDATE`:** no drift and no retries. Transfers on the hot rows wait in line, and each holds the locks for several round trips between Python and the database.
- **Atomic:** no drift. The locks are held for fewer round trips, so it is normally the fastest in the hot run. In the spread run the differences are small.

In the hot run no variant can exceed 1 / (time for which the locks are held). If a transfer holds them for 2 ms, that is 500 per second, no matter how many clients you add. The way out is not a better lock but another design, for example splitting the hot account into several sub-balances.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. All five, if you have the time. If not: `rmw`, `FOR UPDATE`, atomic, and one variant with retry.
2. Always lock the smaller id first, no matter which account is the source. Then no two transfers can wait for each other in a circle.
3. Five attempts, exponential backoff with jitter from 10 or 20 ms. Then `503` with `Retry-After`, because the request was correct and the server was busy. `409` is for the business conflict, "not enough money".
4. Few conflicts → optimistic variants are fine and hold no locks. Many conflicts → pessimistic or atomic. If the rule fits into a `WHERE` clause, atomic wins in both cases.
5. Both. The application gives a good message, and `CHECK (balance >= 0)` protects against every other program. But the `CHECK` alone doesn't stop lost updates: a wrong balance can be positive.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `with pool.connection() as conn, conn.transaction():` borrows a connection and opens one transaction. An exception inside the block rolls it back.
2. `SELECT id, balance FROM acct WHERE id IN (%s, %s) ORDER BY id FOR UPDATE` locks both rows in the order of the ids with one statement.
3. In the atomic variant, the guarded debit must come with a check: if `cursor.rowcount` is 0, raise `InsufficientFunds`, so that the transaction rolls back. To keep the lock order when the target has the smaller id, do the credit first. The rollback removes it if the debit fails.
4. For RR, set the level on the borrowed connection before the transaction starts, and set it back to `None` afterwards, because the connection returns to the pool. The retry loop goes **around** the whole transaction, including the reads. `week1_databases/01_acid_and_isolation.md` §5.5 explains the rules for the loop.
5. For the version variant: `UPDATE … SET balance = %s, version = version + 1 WHERE id = %s AND version = %s`. If the row count is 0, roll back and start again with a new read. Two updates can still deadlock, so keep the order.

</details>

**Failure cases to provoke:** overdraft at the boundary (above); a retry loop that never ends under 200 clients (`-c 200`; what limits it?); deadlocks under the hot run before you fix lock ordering (count 40P01s). To explain a surprise with the atomic update at RR, run `python harness/isorace.py harness/races/lost_update_atomic.race --all-levels --dsn "$RACE_DSN"`. Under RC the waiting update continues with the *new* row version. Under RR it may not, because its snapshot is older, so it fails with `40001`.

**If it doesn't work:** `relation "acct" does not exist` in the middle of a run → `isorace.py` was started without `--dsn "$RACE_DSN"` and deleted the table. Many `500` answers → read the terminal of uvicorn; a deadlock or a serialization error that you don't catch ends there. `PoolTimeout` → a connection was never returned; check that every path leaves the `with` block.

**Done when**

- [ ] Table: variant × (hot, spread) → invariant violations, deadlocks/retries, throughput, p99
- [ ] The overdraft boundary test passes for the chosen variant
- [ ] Decisions written before the fix commit (`git log` shows the order)
- [ ] `evidence.py check` passes

**Say it:** "I built the transfer five ways and measured the total. Read-modify-write lost N rappen in 2,500 transfers on two hot accounts, and almost nothing when the load was spread, which is why tests miss it. All the others were correct. On hot rows the guarded atomic update was the fastest and retries were the slowest. I lock accounts in id order, because otherwise two opposite transfers deadlock."

**Feeds the lab:** ADR-003 (capture concurrency) and ADR-009 (isolation level) with your table; proof P1.

### P1.2 — The concurrent duplicate
- **Type:** failure-first · **Time:** 150 min · **Tools:** `hammer.py --idem same`, `flaky_server.py` as the acquirer, `isorace.py`
- **Question:** "How do you implement idempotency keys? What happens when the same request arrives twice at the same millisecond?"
- **Hypothesis to write first:** acquirer charges for 50 concurrent requests with the same key using check-then-insert.

**Background.** A client that got no answer sends the same request again. An **idempotency key** in the header tells the server "this is the same logical request". The server must do the work once and give the same answer to every copy. The hard case is not the repetition five seconds later. It is two copies *at the same moment*: both look for the key, both find nothing, both charge. This is the **check-then-act** race. The solution is to let the database decide who is first, with a **unique constraint**: of two concurrent inserts of the same key, one succeeds. The other one waits until the first transaction ends, and is then refused. (More: `week1_databases/01_acid_and_isolation.md` §7.2.)

The external call makes it harder. The charge happens at the acquirer, outside your database transaction, so no rollback can undo it.

**Prepare** (10 min). `flaky_server.py` plays the acquirer. Its counter `effects` is the number of charges on the customer's card:

```bash
python harness/flaky_server.py --port 8099 --latency-ms 80
```

For the wrong version you need this table:

```sql
CREATE TABLE idempotency_keys (
    merchant_id    int   NOT NULL,
    key            text  NOT NULL,
    response_code  int   NOT NULL,
    response_body  jsonb NOT NULL,
    PRIMARY KEY (merchant_id, key)
);
```

**Build the wrong way** (30 min). In `service_wrong.py` (in the folder `p1-2-duplicate/`), write `POST /charges`. Use the frame of P1.1 (FastAPI, pool) and a fixed `merchant_id = 1`:

```text
key = header "Idempotency-Key"               (missing → 400)
row = SELECT … WHERE merchant_id = 1 AND key = …
if row exists: return the stored code and body
result = POST http://127.0.0.1:8099/charge   (without a key)
INSERT the key with the response
return 201 and the result
```

Use one `httpx.Client` for all requests, created at module level. Its connection pool allows 100 connections by default, enough here.

**Break it** (15 min)

```bash
python harness/hammer.py http://127.0.0.1:8000/charges -X POST -d '{"amount": 4250}' --idem same -c 50 -n 50
curl -s localhost:8099/stats   # effects should be 1
python harness/isorace.py harness/races/idempotency_check_then_insert.race --all-levels --dsn "$RACE_DSN"
```

`--idem same` sends the *same* key with all 50 requests. Between two runs, reset both sides: `curl -X POST localhost:8099/reset` and `pg lab -c "TRUNCATE idempotency_keys"`.

**Decisions you make live**

1. Where the key is claimed: unique constraint `(merchant_id, key)` inserted **first**, in its own transaction, with an `in_progress` state?
2. What the second request gets while the first is in flight: block, 409 "in progress", or wait-and-replay?
3. Same key, different body: compare a request hash → 422.
4. The acquirer call is outside your DB transaction — what if the process dies after the acquirer charged but before you stored the response? (This is P0.2's unknown outcome again: send the key downstream.)
5. Key expiry and storage cost.

**Fix and re-measure** (60 min). The shape of the solution is **claim → call → complete**, with two short transactions and no open transaction during the call:

```text
transaction 1   claim: INSERT key, request hash, state 'in_progress' … ON CONFLICT DO NOTHING
                nobody had it  → I am the owner, continue
                somebody had it → read the row:
                    other request hash         → 422
                    state 'done'               → return the stored response
                    state 'in_progress', fresh → 409 with Retry-After
                    state 'in_progress', old   → the owner has probably died: take the claim over
(no transaction) call the acquirer with the same key in the header Idempotency-Key
transaction 2   complete: state 'done', store code and body
```

Write the `CREATE TABLE` for it yourself: which columns does the wrong table lack, and which of them must allow `NULL` now? Start the acquirer with `--dedupe`, so that it honours the key. Then measure the correctness and the price:

```bash
python harness/hammer.py http://127.0.0.1:8000/charges -X POST -d '{"amount": 4250}' --idem same -c 50 -n 50
python harness/hammer.py http://127.0.0.1:8000/charges -X POST -d '{"amount": 4250}' --idem unique -c 50 -n 2000
```

For the price, compare the second command with a variant of your endpoint that calls the acquirer without storing any key.

**The crash test** (20 min). Add a switch to your service that ends the process at the worst moment, after the acquirer has answered and before transaction 2:

```python
import os
import signal

if os.environ.get("CRASH_AFTER_CHARGE") == "1":
    os.kill(os.getpid(), signal.SIGKILL)      # like `kill -9`: no cleanup, no finally block
```

1. Start the service with `CRASH_AFTER_CHARGE=1`, and send one request with a fixed key: `curl -i -X POST localhost:8000/charges -H 'Idempotency-Key: crash-1' -H 'Content-Type: application/json' -d '{"amount": 4250}'`. Note what the client sees.
2. Look at `/stats` of the acquirer and at your table.
3. Start the service without the switch, and send the same request again, at once and after your "old" limit. Set this limit to a few seconds for the test.

**Record**

| Test | client answers | `effects` | `replayed` | rows in the table |
|---|---|---|---|---|
| wrong version, 50 × same key | | | | |
| fixed version, 50 × same key | | | | |
| same key, other body | | | | |
| crash, before the restart | | | | |
| crash, retry after the restart | | | | |
| 2,000 different keys: req/s and p99 with / without keys | | – | – | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

- **Wrong version:** about **40 to 50 charges**. The requests arrive within a few milliseconds, and the first key is stored only after the 80 ms of the acquirer. FastAPI works on 40 requests at the same time by default, so the last ten may start late enough to find the key. (A small copy of this logic without that limit, and with a dictionary in memory instead of the table, gave 50 of 50.) One insert of the key succeeds, and the other ones fail with `23505 unique_violation`. Those clients see `500`, and the customer has paid 40 times. The constraint worked, but it came **after** the effect.
- **The race file:** RC and RR end with 2 charges where 1 is correct. Serializable stops one transaction with `40001`. A higher isolation level would protect the table, but not the external call.
- **Fixed version:** `effects` = 1. One request gets `201`, and the others get `409`, or the stored `201` if they arrive after the completion.
- **Other body:** `422`, and no call to the acquirer.
- **Crash:** the client sees a broken connection (`curl: (52) Empty reply from server`). The acquirer has 1 effect. Your table has a row in the state `in_progress`: your system knows that it doesn't know. An immediate retry gets `409`. After the limit, the retry takes the claim over and calls again with the same key; the acquirer answers from its memory (`replayed` = 1), and `effects` is still 1.
- **Price:** two more short transactions for each request, usually a few milliseconds against 80 ms for the acquirer.

Without the key to the acquirer, the last retry would charge a second time. Your own table can't prevent that. It only knows that the call was *started*.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Yes. The claim must be committed before the call, so that others can see it and so that it survives a crash.
2. `409` with `Retry-After` is the simplest, and it holds no connections. Waiting and then replaying is nicer for the client, but each waiting copy occupies a thread. Blocking on the uncommitted insert would keep a transaction open during the external call. That is the option to avoid.
3. Hash the method, the path and the body with SHA-256, and store the hash. If the body is JSON, two texts with different spaces have different hashes: decide whether you hash the raw bytes (simple, strict) or a normalised form.
4. The key goes downstream. If the acquirer has no such feature, ask it for the status by your payment id before you repeat the call.
5. Keep keys at least as long as clients may retry; 24 hours is a common choice. At one million requests per day and about 500 bytes per row that is 0.5 GB. Delete old rows in batches, or drop daily partitions.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `INSERT … ON CONFLICT (merchant_id, key) DO NOTHING RETURNING key` returns a row only for the owner. For everybody else `fetchone()` gives `None`.
2. The insert and the following `SELECT` can be in one transaction at Read Committed. The `SELECT` has a new snapshot, so it sees the row that the owner has committed.
3. Taking over a claim is a race as well. Make it one guarded statement: `UPDATE … SET claimed_at = now() WHERE key = … AND state = 'in_progress' AND claimed_at < now() - interval '30 seconds' RETURNING key`. Only one request gets a row back.
4. In production, the limit for "old" must be longer than the longest possible call to the acquirer, including its timeout. Otherwise you take over a claim whose owner is still working.
5. If the acquirer declines, that is a result too: store it and return it on repetition. If the call times out, keep the state `in_progress` or use a separate state `unknown`. Don't delete the row.

</details>

**Failure cases to provoke:** kill the API between the acquirer call and the commit, restart, retry the same key — exactly one charge? Different body with the same key. Then `python harness/isorace.py harness/races/idempotency_unique.race --dsn "$RACE_DSN"`, to watch the second insert block, then fail with `23505` when the first commits.

**Done when**

- [ ] `effects == 1` for 50 concurrent duplicates, before/after numbers recorded
- [ ] The kill -9 case documented with what the client saw and what the acquirer did
- [ ] Throughput cost of idempotency at -c 50 measured
- [ ] `evidence.py check` passes

**Say it:** "Check-then-insert gave N charges for 50 concurrent copies of one request. Now a unique key is claimed and committed first, then I call the acquirer with the same key, then I store the response. A copy that arrives in between gets a 409. I killed the process after the charge: the claim stayed in progress, the retry took it over, and the acquirer replayed its answer, so the customer paid once."

**Feeds the lab:** ADR-004 and proof P2.

### P1.3 — Make the slow queries fast on 5 million rows
- **Type:** strategy comparison · **Time:** 150 min · **Tools:** `datagen.py pg`, `explain_diff.py`, `hammer.py` or a small insert script
- **Question:** "This dashboard query takes 4 seconds. Walk me through what you do." And: "What does an index cost?"
- **Hypothesis to write first:** for each of the four queries, the index you expect to win and the speed-up; the insert slowdown after adding all of them.

**Background.** Every index makes some reads faster and every insert slower, because each new row must be added to each index. The kinds you choose from (more: `week1_databases/03_indexes.md` §2.3, §4.1, §4.2 and §4.4):

| Kind | What it is | Fits when |
|---|---|---|
| Composite | several columns in a fixed order | filter plus sort |
| Partial | `… WHERE status = 'pending'`: only some rows are in the index | you always ask for the same small part |
| Expression | the index stores the result of an expression | the query filters on `metadata->>'terminal'` |
| GIN on `jsonb` | one entry for each key and value inside the documents | searches with `@>` ("contains") on many different keys |
| Covering | `INCLUDE (…)` adds columns that are only stored | the query can be answered without the table |

**Prepare.** You need the data of D1.4. Remove the indexes of the drills: list them with `pg lab -c "\di lab.*"` and drop everything except the two primary keys.

**The four queries** (on `lab.payments` from `datagen.py pg --rows 5000000`):

1. Merchant dashboard: last 20 payments of a merchant (from D1.4).
2. Ops: `status = 'pending' AND created_at < now() - interval '1 hour'` — a small part of a huge table. The screen shows the oldest 100.
3. Finance: daily settled sum per merchant for one month.
4. Support: find payments by `metadata->>'terminal' = 'T123'`.

As complete statements:

```bash
Q1="SELECT id, amount_cents, status FROM lab.payments WHERE merchant_id = 4242 ORDER BY created_at DESC LIMIT 20"
Q2="SELECT id, merchant_id, created_at FROM lab.payments WHERE status = 'pending' AND created_at < now() - interval '1 hour' ORDER BY created_at LIMIT 100"
Q3="SELECT merchant_id, created_at::date AS day, currency, sum(amount_cents) FROM lab.payments WHERE status = 'settled' AND created_at >= now() - interval '60 days' AND created_at < now() - interval '30 days' GROUP BY 1, 2, 3"
Q4="SELECT id, merchant_id, created_at, status FROM lab.payments WHERE metadata->>'terminal' = 'T123'"
```

`metadata->>'terminal'` reads the value of one key from the JSON document as text. `created_at::date` cuts the time off.

**Break it** (30 min). Capture each query without an index: `python harness/explain_diff.py capture q1_base "$Q1"`, and so on. Then measure the inserts with this script, `insert_bench.py` (in the folder `p1-3-slow-queries/`). It inserts 50,000 rows in batches of 500, and removes them again:

```python
import os
import time

import psycopg

ROWS, BATCH = 50_000, 500
INSERT = """
INSERT INTO lab.payments (id, merchant_id, amount_cents, currency, status, idempotency_key,
                          created_at, captured_at, metadata)
SELECT %(first)s + g, 1 + floor(random() * 20000)::bigint, 4250, 'CHF',
       CASE WHEN random() < 0.06 THEN 'pending' ELSE 'settled' END, gen_random_uuid(),
       now(), NULL, jsonb_build_object('channel', 'pos', 'terminal', 'T' || floor(random() * 500)::int)
FROM generate_series(1, %(batch)s) g
"""

with psycopg.connect(os.environ["DSN"], autocommit=True) as conn:
    conn.execute("DELETE FROM lab.payments WHERE id > 10000000")
    for run in range(3):
        start = time.perf_counter()
        for offset in range(0, ROWS, BATCH):
            conn.execute(INSERT, {"first": 10_000_000 + offset, "batch": BATCH})
        seconds = time.perf_counter() - start
        print(f"run {run + 1}: {ROWS / seconds:,.0f} rows/s")
        conn.execute("DELETE FROM lab.payments WHERE id > 10000000")
    conn.execute("VACUUM ANALYZE lab.payments")
```

Each `execute` is one transaction with 500 rows. Note the middle value of the three runs.

**Decisions you make live**

1. Per query: composite vs partial (`WHERE status = 'pending'`) vs expression (`(metadata->>'terminal')`) vs GIN on `metadata` vs covering `INCLUDE`.
2. For Q3: index, materialized view, or a summary table maintained on write? How fresh must it be?
3. Which indexes you refuse to add because of the write cost — with the number.
4. At what size partitioning by month starts paying off (and what it breaks: unique constraints across partitions).

A **materialized view** stores the result of a query as a table, and `REFRESH MATERIALIZED VIEW` calculates it again. A **summary table** is a normal table that your code or a trigger updates with each payment.

**Fix and re-measure** (60 min). One change at a time: create the index, run `VACUUM ANALYZE lab.payments`, capture, `compare` with the baseline, and note the size with `\di+ lab.*`. Then run the insert test with all chosen indexes. Finally drop one index after the other, and see which one costs the most.

`VACUUM` is needed for **index-only scans**, in which the server answers from the index alone. It must know that all rows of a page are visible to everybody, and VACUUM records exactly that. Without it, the tool reports `heap fetches`.

**Record**

| Query | index | size | ms before → after | buffers before → after |
|---|---|---|---|---|
| Q1 | | | | |
| Q2 | | | | |
| Q3 | | | | |
| Q4 | | | | |

| Indexes on the table | rows inserted per second | change |
|---|---|---|
| only the primary key | | – |
| all chosen ones | | |
| all chosen ones + GIN on `metadata` | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

Without an index, each query reads all of the roughly 90,000 pages.

- **Q1:** `(merchant_id, created_at)`. About 25 buffers, below 1 ms.
- **Q2:** a partial index `(created_at) WHERE status = 'pending'`. It contains 300,000 entries instead of 5,000,000, so it is about 6% of the size of a full index. It is sorted by time, so the server reads the first 100 entries and stops: around 100 buffers.
- **Q2 without the `LIMIT`:** try it. The index hardly helps, and the planner probably ignores it. 300,000 matching rows are spread over the whole table, about 3 per page, so nearly every page must be read anyway. "Only 6% of the rows" is not selective when a page holds 55 rows.
- **Q3:** about 185,000 settled payments in 30 days, 4% of the table, but spread over almost all pages. An index on `created_at` alone gains little. A covering one helps: `(created_at) INCLUDE (merchant_id, currency, amount_cents) WHERE status = 'settled'`. The server then reads one continuous part of the index, roughly a thousand or two pages, and no table pages. The grouping of 185,000 rows remains and dominates the time.
- **Q4:** an expression index on `((metadata->>'terminal'))`; the double parentheses are part of the syntax. It finds about 10,000 rows, which are in about 9,500 different pages. So you save a factor of ten in buffers and not a thousand. A GIN index on `metadata` does not help this query, because GIN supports `metadata @> '{"terminal": "T123"}'` and not `->>`. Rewrite the query if you want to test it.
- **Inserts:** each additional B-tree costs some percent to some tens of percent. The GIN index usually costs the most, because each row adds several entries. The partial index costs almost nothing: 94% of the rows don't enter it.

The index on `created_at` has a natural advantage: new rows always go to its end, so only a few pages change. Entries for a random merchant or a random UUID go everywhere, and that needs much more cache as the table grows.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. Q1 composite, Q2 partial, Q4 expression. GIN only if support searches by many different JSON keys. If `terminal` is searched often, it deserves to be a real column.
2. Finance looks at closed days, which don't change any more. A daily job that writes yesterday's sums into a summary table makes the query trivial and costs nothing on each insert. Late changes such as refunds need their own rows or a recalculation of that day. A materialized view is the quick version, but it recalculates everything each time.
3. A typical refusal is GIN on `metadata`: a large index and the highest insert cost, for a search that support does ten times a day. The covering index for Q3 is the second candidate, if the summary table exists.
4. Partition for **maintenance** first: deleting old months as `DROP TABLE` instead of a huge `DELETE`. For these four queries, 5 million rows don't need it. It starts to pay off when the table or its indexes no longer fit into memory, or when VACUUM takes hours; tens to hundreds of millions of rows are a usual range. The price: a unique constraint must contain the partition key, so `id` or `idempotency_key` alone can no longer be unique across the whole table.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `CREATE INDEX name ON lab.payments (…) WHERE …;` The query's condition must imply the condition of the index, so write `status = 'pending'` literally.
2. If the planner ignores your index, ask why before you force anything: read `rows est / actual`. With `--setup "SET enable_seqscan = off"` you can see what the index plan *would* cost.
3. After creating an expression index run `ANALYZE`. Only then does PostgreSQL have statistics about the expression.
4. In production use `CREATE INDEX CONCURRENTLY`, which doesn't block writes. It takes longer and can't run inside a transaction.

</details>

**If it doesn't work:** `compare` prints `different results?` → you compared two different queries, or rows were inserted in between. The times vary a lot → close other programs, use `--runs 5`, and rely on the buffers.

**Done when**

- [ ] Four before/after rows (time + buffers) and the insert-throughput cost
- [ ] One index you decided **not** to add, with the reason in numbers
- [ ] `evidence.py check` passes

**Say it:** "I start with EXPLAIN ANALYZE with BUFFERS and compare estimated and actual rows. For the dashboard a composite index cut the pages from 90,000 to about 25. For the ops screen a partial index was enough. For the monthly report I preferred a summary table to a bigger index. I also measured inserts: all indexes together cost N percent, and the GIN index was the one I refused."

**Feeds the lab:** proof P8 and ADR-011 (partitioning: decide with these numbers).

### P1.4 — Read replicas without lying to the user
- **Type:** failure-first + strategy comparison · **Time:** 120 min · **Tools:** compose profile `replica`, `hammer.py`
- **Question:** "You added read replicas and users see stale data after saving. What do you do?"
- **Hypothesis to write first:** stale-read rate of "write then read" through a naive router under load.

**Background.** A **read replica** takes read load from the primary. It is always a little behind, because replication is asynchronous (drill D1.3). A user who saves a note and reloads the page can hit a replica that doesn't have the note yet. The promise that a user always sees their own changes is called **read-your-writes**. Two ways to keep it (more: `week1_databases/02_cap_and_distributed.md` §6.4 and `week1_databases/06_scaling.md` §3.5):

- **Stickiness:** after a write, this user's reads go to the primary for N seconds.
- **LSN token:** the write returns its position in the WAL. The client sends it with the next read, and the router uses a replica only if the replica has reached this position.

**Prepare** (10 min). Start both servers with `dc up -d postgres postgres-replica`, and create the tables on the primary. The replica copies them by itself:

```sql
CREATE TABLE notes (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, body text NOT NULL);
CREATE TABLE noise (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, payload text NOT NULL);
```

**Build the wrong way** (25 min). In `service.py` (in the folder `p1-4-replica/`), write a FastAPI service with two pools, one for `127.0.0.1:5432` and one for `127.0.0.1:5433`. Open the replica's pool with `kwargs={"autocommit": True}`, so that no read stays in an old transaction.

```text
POST /notes {"body": "…"}   INSERT on the primary                → 201 {"id": …}
GET  /notes/{id}            SELECT on the replica, always        → 200 or 404
GET  /counters              reads answered by primary / replica
```

Then write the driver `drive.py` (in the folder `p1-4-replica/`): 20 threads together do 2,000 times "POST, then immediately GET the same id". Each thread uses its own `httpx.Client`. Count the `404` answers.

**Break it** (20 min)

1. Create write load in another terminal, so that the replica has work. `\watch 0.2` repeats the previous query every 0.2 s until `Ctrl-C`:

```text
$ dc exec postgres psql -U lab lab
lab=# INSERT INTO noise (payload) SELECT repeat('x', 500) FROM generate_series(1, 5000) \watch 0.2
```

2. Run the driver and note the share of stale reads.
3. Run it again, and stop the replay for five seconds in the middle:

```bash
dc exec postgres-replica psql -U lab -c "SELECT pg_wal_replay_pause()"; sleep 5
dc exec postgres-replica psql -U lab -c "SELECT pg_wal_replay_resume()"
```

Print the stale reads for each second in your driver, so that the pause is visible. Drop the table `noise` at the end; it grows by about 13 MB per second.

**Decisions you make live**

1. Strategy: read-your-writes by session stickiness (primary for N seconds after a write), LSN tokens (client carries the write LSN; the router waits for or skips replicas behind it), or "money always reads primary".
2. What happens when the replica is far behind: wait with a timeout, fall back to primary, or serve stale with a marker?
3. Which endpoints may be stale at all.

**Fix and re-measure** (50 min). Implement both strategies behind an environment variable `STRATEGY=naive|sticky|lsn`:

- **`lsn`:** `POST` returns the position in the header `X-Write-LSN`, and the driver sends it with the `GET`. Read the position **after** the commit with `SELECT pg_current_wal_insert_lsn()::text`. This position contains your commit in every configuration, while `pg_current_wal_lsn()` can be behind it if `synchronous_commit` is off. On the replica, check `SELECT pg_last_wal_replay_lsn() >= %s::pg_lsn`.
- **`sticky`:** `POST` returns the current time in a header (in a real system a cookie), and a `GET` within two seconds of it uses the primary.

**Record**

| Strategy | stale, normal | stale, during the pause | reads on the primary, normal | … during the pause | p99 of GET |
|---|---|---|---|---|---|
| naive | | | 0% | 0% | |
| sticky, 2 s | | | | | |
| LSN, fall back at once | | | | | |
| LSN, wait up to 50 ms | | | | | |

<details markdown="1">
<summary><strong>Expected pattern and why</strong> (open after measuring)</summary>

- **Naive, normal:** some stale reads. The share depends on your machine and on the write load; it can be below 1% or far above 10%. **During the pause: 100%** of the notes written after the pause began.
- **Sticky:** 0% stale normally. The price is that every read of this driver goes to the primary, because it always reads directly after writing. During the 5 s pause there are still 0% stale reads *in this driver*, because it reads immediately. A user who comes back after three seconds, while the replica is five seconds behind, gets old data. Stickiness is a guess about the maximum lag. Add a test that waits three seconds before the `GET` during the pause.
- **LSN:** 0% stale, always, also during the pause. In normal operation part of the reads still goes to the replica. During the pause all reads of fresh notes go to the primary.
- **LSN with a short wait:** more reads stay on the replica, because it usually catches up in a few milliseconds. During the pause every read pays the full 50 ms and then goes to the primary anyway. So stop waiting if the replica is far behind.

⚠️ The fallback has a limit. If the replica is far behind, *all* fresh reads move to the primary, at the moment when the system is already under load. Check that the primary survives this, or let unimportant pages show old data.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. The LSN token for user-visible pages, and always the primary for balances and for every read that leads to a write. Stickiness if you can't pass a token through; then with an alert on the measured lag.
2. Wait briefly (10 to 50 ms), then fall back to the primary. If the lag is above a limit, remove the replica from the rotation completely.
3. Lists, search, reports and statistics may be stale. The balance, the status of a payment directly after the action, and all checks before a change may not.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The check of the position and the read must use the **same** replica connection. With several replicas behind one address, they could reach two different servers.
2. A client without a token has not written anything, so it may always use the replica.
3. LSNs are not numbers in Python. Keep them as text and let PostgreSQL compare them as `pg_lsn`. The text comparison `'0/9' > '0/10'` is wrong.
4. The insert needs its own finished transaction before you ask for the position: leave the block `with conn.transaction():` first.

</details>

**If it doesn't work:** `cannot execute INSERT in a read-only transaction` → a write went to the replica's pool. The replica doesn't start → see the troubleshooting of D1.3. The replica stays behind after the test → the noise is still running.

**Done when**

- [ ] Stale-read % for naive vs each strategy, and primary read share for each
- [ ] Behaviour during the 5 s replay pause documented
- [ ] `evidence.py check` passes

**Say it:** "I reproduced it: N % of the reads after a write were stale, and all of them while the replica was paused. Now the write returns its WAL position, and a read uses the replica only if it has replayed that position, otherwise the primary. Balances always read from the primary. The risk is that a lagging replica sends the load back, so I alert on lag."

**Feeds the lab:** the "reads for money go to the primary" rule in pypay's architecture doc, with the number behind it.

---

## Exam gate

Before the exam, stop the services with `dc down`. This keeps the data. `dc down -v` also deletes it and frees about 2 GB, so use it only when P1.3 is finished.

- [ ] D1.1's measured anomaly table pasted into your notes (the exam asks for it)
- [ ] At least 5 of the 9 drills done
- [ ] P1.1 and P1.2 pass `evidence.py check`; P1.3 started or scheduled
- [ ] Then: `exams/EXAM_week1.md`
