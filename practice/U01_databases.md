# U1 · Databases — Practice

> Week 1 is where most senior interviews are won or lost for a payments role, and it's also where you have the most real experience. This unit converts that experience into evidence: every anomaly in the isolation table reproduced by you, every index choice backed by an `EXPLAIN` diff, and one experiment you can describe in numbers — "I lost money four ways and kept it one way".

| | |
|---|---|
| **Chapters** | `week1_databases/01_acid_and_isolation.md` … `07_nosql_and_orm.md` |
| **Exam** | `exams/EXAM_week1.md` |
| **Practice day** | P1.1 Lose money, P1.2 Concurrent duplicate, P1.3 Slow query on 5 M rows, P1.4 Replica reads (short on time: P1.1 + P1.2, then P1.3 next week) |
| **Feeds pypay** | ADR-003 (capture concurrency), ADR-004 (idempotency), ADR-009 (isolation), ADR-011 (partitioning) · proofs P1, P2, P8 |
| **Setup** | `docker compose -f harness/docker-compose.yml up -d` · `pip install "psycopg[binary]" psycopg_pool` · `export DSN=postgresql://lab:lab@127.0.0.1:5432/lab` |

---

## Drills

### D1.1 — Fill the anomaly table from evidence, not memory
- **After:** `week1_databases/01_acid_and_isolation.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `isorace.py`
- **Question:** Which anomalies does each PostgreSQL isolation level actually allow?
- **Predict:** fill a 4 × 3 table (lost update, non-repeatable read, phantom, write skew × RC/RR/SERIALIZABLE) with "happens / prevented / error" **before** running anything.

**Do**

```bash
for r in lost_update nonrepeatable_read phantom write_skew; do
  python harness/isorace.py harness/races/$r.race --all-levels; done
```

**Record:** the measured table next to your predicted one; every cell you got wrong.

**Say it:** "In Postgres, Repeatable Read is snapshot isolation: it stops non-repeatable reads and phantoms, and turns a lost update into a serialization error — but write skew still gets through. Only Serializable catches it, and it does so by aborting one transaction, so you need a retry loop."

### D1.2 — See MVCC: row versions, dead tuples, bloat
- **After:** `week1_databases/01_acid_and_isolation.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `psql`
- **Question:** What does an UPDATE physically do in Postgres?
- **Predict:** table size after updating every row of a 100 000-row table 5 times (before VACUUM), as a multiple of the original.

**Do**

1. Create `t(id int primary key, v int)` with 100 000 rows. `SELECT ctid, xmin, xmax, * FROM t WHERE id = 1;` before and after an UPDATE.
2. Turn autovacuum off for the table (`ALTER TABLE t SET (autovacuum_enabled = off)`), update all rows 5 times, check `pg_relation_size('t')` and `n_dead_tup` in `pg_stat_user_tables`.
3. `VACUUM t;` then size again; `VACUUM FULL t;` then size again.

**Record:** the four sizes and the dead tuple count.

**Say it:** "An UPDATE writes a new row version and marks the old one dead; readers keep seeing the version their snapshot allows. VACUUM makes the space reusable, it doesn't shrink the file. A long-running transaction holds the horizon back and bloats everything."

### D1.3 — Stale reads from a replica, on demand
- **After:** `week1_databases/02_cap_and_distributed.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** compose profile `replica`, `psql`
- **Question:** What does asynchronous replication mean for "I just wrote it, why can't I read it"?
- **Predict:** the percentage of "write on primary, immediately read on replica" pairs that miss the write, under no load.

**Do**

1. `docker compose -f harness/docker-compose.yml --profile replica up -d`; replica on :5433.
2. Script: 1 000 times insert a row on :5432, immediately select it on :5433; count misses.
3. On the replica `SELECT pg_wal_replay_pause();`, repeat 10 writes, check `SELECT pg_last_wal_replay_lsn()` vs the primary's `pg_current_wal_lsn()`, then `pg_wal_replay_resume()`.

**Record:** miss percentage without pause; LSN gap while paused; `replay_lag` from `pg_stat_replication`.

**Say it:** "Async replicas are eventually consistent: under no load I still saw N % stale reads right after a write. For money I read from the primary, or wait until the replica has replayed the write's LSN."

### D1.4 — Choose the index by reading buffers, not by guessing
- **After:** `week1_databases/03_indexes.md`
- **Time:** 60 min · **Type:** strategy comparison · **Tools:** `datagen.py pg`, `explain_diff.py`
- **Question:** For "last 20 payments of merchant X", which index, and why does column order matter?
- **Predict:** execution time with no index, `(merchant_id)`, `(merchant_id, created_at)`, `(created_at, merchant_id)`.

**Do**

```bash
python harness/datagen.py pg --rows 5000000 --merchants 20000 --out seed.sql && psql "$DSN" -f seed.sql
Q="SELECT id, amount_cents, status FROM lab.payments WHERE merchant_id = 4242 ORDER BY created_at DESC LIMIT 20"
python harness/explain_diff.py capture noindex "$Q"
#   CREATE INDEX … ; ANALYZE lab.payments;   then capture each variant, then:
python harness/explain_diff.py compare noindex mc_created
```
Repeat for a hot merchant (id 1 — the generator skews traffic to low ids) and a cold one.

**Record:** time and shared buffers for each of the four variants × hot/cold merchant.

**Say it:** "A composite index on (merchant_id, created_at) serves both the filter and the sort, so Postgres reads 20 index entries and stops. Reversed, it has to walk the whole time range. I check `BUFFERS`, not only time — time lies when the cache is warm."

### D1.5 — Catch the planner misestimating
- **After:** `week1_databases/04_explain_analyze.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `explain_diff.py`
- **Question:** Why does the same query get a terrible plan for some parameters?
- **Predict:** estimated vs actual rows for `status = 'pending' AND captured_at IS NOT NULL` (the generator never captures pending payments).

**Do**

1. `explain_diff.py show` the query — note the ⚑ misestimate.
2. Try `CREATE STATISTICS s (dependencies) ON status, captured_at FROM lab.payments; ANALYZE lab.payments;` — does the estimate move? Why or why not (think about what "dependency" means for NULL)?
3. Compare a hot (`merchant_id = 1`) and a cold merchant with `PREPARE`/`EXECUTE` six times and `SET plan_cache_mode = force_generic_plan` vs `force_custom_plan`.

**Record:** estimate/actual for each step; the plan change between hot and cold.

**Say it:** "The planner multiplies selectivities as if columns were independent and assumes average values for generic plans. When estimates are off by orders of magnitude, joins and index choices go wrong — extended statistics or a custom plan fix some of it."

### D1.6 — Let the database refuse unbalanced books
- **After:** `week1_databases/05_schema_triggers_sp.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `psql`, `invariants.py`
- **Question:** Why put an invariant in the database when the domain already checks it?
- **Predict:** whether inserting two postings (+100, −90) in one transaction fails at the INSERT or at COMMIT.

**Do**

1. Create `journal_entries`, `postings` and the deferred constraint trigger from `lab/01_PROOFS.md`.
2. Insert balanced and unbalanced entries; note *when* the error appears and its SQLSTATE.
3. Write a second "admin script" code path that inserts postings directly, bypassing your Python check — first without the trigger, then with it.
4. `python harness/invariants.py harness/invariants/ledger.sql --once`.

**Record:** where the error fires; invariant results with and without the trigger.

**Say it:** "The domain check gives good errors; the deferred constraint trigger makes unbalanced books impossible for every code path, including scripts written next year. It fires at COMMIT, so multi-row entries can be built up first."

### D1.7 — Run out of connections
- **After:** `week1_databases/06_scaling.md`
- **Time:** 50 min · **Type:** failure-first · **Tools:** `psycopg`, `psycopg_pool`, compose profile `pool`
- **Question:** Why does an app with 300 threads take a 200-connection database down, and what fixes it?
- **Predict:** errors and p99 for 300 concurrent "open connection, `SELECT pg_sleep(0.05)`, close" workers, vs a pool of 20.

**Do**

1. Connection per task (300 threads × 20 tasks): count `53300 too many clients` errors, time per task.
2. `psycopg_pool.ConnectionPool(min_size=20, max_size=20)`: same load.
3. Through PgBouncer (`--profile pool`, port 6432, transaction mode) with connection-per-task: errors and timing.
4. Bonus: a session-level `SET` or `PREPARE` through PgBouncer transaction mode — what breaks?

**Record:** errors, throughput, p99 for the three setups.

**Say it:** "Each Postgres connection is a process with real memory; you size the pool to the database, not to the number of threads. App-side pools plus PgBouncer in transaction mode let thousands of clients share tens of server connections — at the cost of session state."

### D1.8 — Count the N+1
- **After:** `week1_databases/07_nosql_and_orm.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** SQLAlchemy 2.0, `bench.py`
- **Question:** How many queries does "list 500 payments with their merchant name" really issue?
- **Predict:** query count and time with default lazy loading.

**Do**

1. Map `Merchant` and `Payment` (relationship) onto the `lab` schema.
2. Count statements with an `event.listen(engine, "before_cursor_execute", …)` counter. Run the naive loop.
3. Repeat with `selectinload` and `joinedload`; compare SQL, counts and time.

**Record:** queries and ms for the three strategies.

**Say it:** "Lazy loading turned one page into 501 queries. I make loading explicit per use case — `selectinload` for collections, `joinedload` for many-to-one — and I assert query counts in tests so it can't come back."

### D1.9 — Write the five classic queries against real data
- **After:** `week1_databases/08_sql_you_write.md`
- **Time:** 60 min · **Type:** kata · **Tools:** `psql`, `datagen.py pg`
- **Question:** Can you write the SQL-round classics correctly the first time, and prove it?
- **Predict:** for each query, the row count you expect before running it.

**Do** — on the 5 M-row `lab` dataset (D1.4), timed, out loud:

1. Captured volume and refunded amount per merchant, including merchants with none (create a small `refunds` table first; insert some payments with two refunds to make fan-out visible).
2. Top 3 captured payments per merchant — then the version that includes ties.
3. Daily volume for last month including zero days (`generate_series`).
4. Possible duplicate charges: same merchant and amount within 60 s (`lag`).
5. Streaks of ≥ 3 consecutive days with a failed payment, per merchant (gaps and islands).

Write the *wrong* version of #1 first (join before aggregating) and record how far off it is.

**Record:** expected vs actual row counts; the fan-out error in CHF; `EXPLAIN` time for #2 with and without an index on `(merchant_id, amount_cents)`.

**Say it:** "I state the grain first, build it in CTEs, and check row counts after every join — the join-before-aggregate version overstated volume by N %. Then I name the index that makes it fast."

---

## Practice day

### P1.1 — Lose money four ways, keep it one way
- **Type:** failure-first + strategy comparison · **Time:** 150 min · **Tools:** `hammer.py`, `invariants.py`, `isorace.py`
- **Question:** "Two requests move money from the same account at the same time. How do you keep the balances right — and what does each option cost?"
- **Hypothesis to write first:** money created or destroyed by read-modify-write transfers at 50 concurrent clients; which safe strategy has the best throughput with 2 hot accounts vs 1 000 accounts.

**Build the wrong way.** A tiny HTTP service (FastAPI or `http.server`) with `POST /transfers {"from": a, "to": b, "amount": n}` against `acct(id int, balance bigint, version int)` seeded with 1 000 accounts × 100 000 (CHF 1 000.00). Variant `rmw`: `SELECT balance` of both accounts → check in Python → `UPDATE … SET balance = :new` for each. Default READ COMMITTED. Reject `from == to` with 400.

**Break it.**
```bash
# money must be conserved: 1 000 × 100 000 = 100 000 000
python harness/invariants.py harness/invariants/accounts.sql --var expected_total=100000000 --interval 0.5 --duration 90 &
# hot: everything between accounts 1 and 2
python harness/hammer.py http://127.0.0.1:8000/transfers -X POST -d '{"from": {rand:2}, "to": {rand:2}, "amount": 1}' -c 50 -n 5000
# spread: random pairs among 1 000 accounts
python harness/hammer.py http://127.0.0.1:8000/transfers -X POST -d '{"from": {rand:1000}, "to": {rand:1000}, "amount": 1}' -c 50 -n 5000
```
Every invariant violation is money that appeared or vanished — the timestamped log is your "wrong way" evidence.

**Decisions you make live**

1. Which variants to implement (at least four): `rmw` (baseline), `rmw` + REPEATABLE READ + retry, `SELECT … FOR UPDATE`, guarded atomic `UPDATE … SET balance = balance - :a WHERE id = :from AND balance >= :a` (+ credit), optimistic `version` column + retry.
2. Lock ordering for two accounts — what happens if you lock `from` then `to` and another request does the reverse? (`harness/races/deadlock.race`.)
3. For the retrying variants: max attempts and backoff; what the client sees after giving up (409? 503?).
4. How the choice changes between hot (2 accounts) and spread (1 000).
5. Where the invariants live: database CHECK (`balance >= 0`), application, or both.

**Fix and re-measure.** One flag per variant (`VARIANT=atomic`), same hammer runs for each, hot and spread. Use `isorace.py harness/races/lost_update_atomic.race --all-levels` to explain any surprises (e.g. why the atomic update raises 40001 under REPEATABLE READ).

**Failure cases to provoke:** overdraft at the boundary (balance 10, two transfers of 10 → exactly one succeeds?); a retry loop that never ends under 200 clients; deadlocks under the hot run before you fix lock ordering (count 40P01s).

**Done when**

- [ ] Table: variant × (hot, spread) → invariant violations, deadlocks/retries, throughput, p99
- [ ] The overdraft boundary test passes for the chosen variant
- [ ] Decisions written before the fix commit (`git log` shows the order)
- [ ] `evidence.py check` passes

**Feeds the lab:** ADR-003 (capture concurrency) and ADR-009 (isolation level) with your table; proof P1.

### P1.2 — The concurrent duplicate
- **Type:** failure-first · **Time:** 150 min · **Tools:** `hammer.py --idem same`, `flaky_server.py` as the acquirer, `isorace.py`
- **Question:** "How do you implement idempotency keys? What happens when the same request arrives twice at the same millisecond?"
- **Hypothesis to write first:** acquirer charges for 50 concurrent requests with the same key using check-then-insert.

**Build the wrong way.** `POST /charges` with `Idempotency-Key`: look the key up in `idempotency_keys`; if absent, call the acquirer (`flaky_server.py --port 8099 --latency-ms 80`), insert the key with the response, return it. The acquirer's `/stats.effects` is your "money moved" counter.

**Break it.**
```bash
python harness/hammer.py http://127.0.0.1:8000/charges -X POST -d '{"amount": 4250}' --idem same -c 50 -n 50
curl -s localhost:8099/stats   # effects should be 1
python harness/isorace.py harness/races/idempotency_check_then_insert.race --all-levels
```

**Decisions you make live**

1. Where the key is claimed: unique constraint `(merchant_id, key)` inserted **first**, in its own transaction, with an `in_progress` state?
2. What the second request gets while the first is in flight: block, 409 "in progress", or wait-and-replay?
3. Same key, different body: compare a request hash → 422.
4. The acquirer call is outside your DB transaction — what if the process dies after the acquirer charged but before you stored the response? (This is P0.2's unknown outcome again: send the key downstream.)
5. Key expiry and storage cost.

**Fix and re-measure.** Claim → call → complete, with the key forwarded to the acquirer (`flaky_server.py --dedupe`). Re-run the same command; then `--idem unique -c 50 -n 2000` for throughput cost.

**Failure cases to provoke:** kill the API (`kill -9`) between the acquirer call and the commit, restart, retry the same key — exactly one charge? Different body with the same key. `isorace.py harness/races/idempotency_unique.race` to watch the second insert block, then fail.

**Done when**

- [ ] `effects == 1` for 50 concurrent duplicates, before/after numbers recorded
- [ ] The kill -9 case documented with what the client saw and what the acquirer did
- [ ] Throughput cost of idempotency at -c 50 measured
- [ ] `evidence.py check` passes

**Feeds the lab:** ADR-004 and proof P2.

### P1.3 — Make the slow queries fast on 5 million rows
- **Type:** strategy comparison · **Time:** 150 min · **Tools:** `datagen.py pg`, `explain_diff.py`, `hammer.py` or a small insert script
- **Question:** "This dashboard query takes 4 seconds. Walk me through what you do." And: "What does an index cost?"
- **Hypothesis to write first:** for each of the four queries, the index you expect to win and the speed-up; the insert slowdown after adding all of them.

**The four queries** (on `lab.payments` from `datagen.py pg --rows 5000000`):

1. Merchant dashboard: last 20 payments of a merchant (from D1.4).
2. Ops: `status = 'pending' AND created_at < now() - interval '1 hour'` — rare status in a huge table.
3. Finance: daily settled sum per merchant for one month.
4. Support: find payments by `metadata->>'terminal' = 'T123'`.

**Break it.** Baseline each with `explain_diff.py capture q1_base "…"`. Then measure insert throughput: a script inserting 50 000 rows in batches of 500, timed.

**Decisions you make live**

1. Per query: composite vs partial (`WHERE status = 'pending'`) vs expression (`(metadata->>'terminal')`) vs GIN on `metadata` vs covering `INCLUDE`.
2. For Q3: index, materialized view, or a summary table maintained on write? How fresh must it be?
3. Which indexes you refuse to add because of the write cost — with the number.
4. At what size partitioning by month starts paying off (and what it breaks: unique constraints across partitions).

**Fix and re-measure.** One change at a time, capture after each, `compare` against the baseline. Re-measure insert throughput with all chosen indexes.

**Done when**

- [ ] Four before/after rows (time + buffers) and the insert-throughput cost
- [ ] One index you decided **not** to add, with the reason in numbers
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P8 and ADR-011 (partitioning: decide with these numbers).

### P1.4 — Read replicas without lying to the user
- **Type:** failure-first + strategy comparison · **Time:** 120 min · **Tools:** compose profile `replica`, `hammer.py`
- **Question:** "You added read replicas and users see stale data after saving. What do you do?"
- **Hypothesis to write first:** stale-read rate of "write then read" through a naive router under load.

**Build the wrong way.** An endpoint pair: `POST /notes` writes to the primary, `GET /notes/{id}` always reads the replica. A driver does write-then-read 2 000 times with 20 threads while a background job generates write load.

**Break it.** Count 404s/stale reads. Then pause replay on the replica for 5 s mid-run (`SELECT pg_wal_replay_pause()` … `resume`) and watch the stale rate.

**Decisions you make live**

1. Strategy: read-your-writes by session stickiness (primary for N seconds after a write), LSN tokens (client carries the write LSN; the router waits for or skips replicas behind it), or "money always reads primary".
2. What happens when the replica is far behind: wait with a timeout, fall back to primary, or serve stale with a marker?
3. Which endpoints may be stale at all.

**Fix and re-measure.** Implement LSN-based reads (`pg_current_wal_lsn()` returned on write; `pg_last_wal_replay_lsn() >= :lsn` checked on the replica) and stickiness; compare stale rate and primary read load.

**Done when**

- [ ] Stale-read % for naive vs each strategy, and primary read share for each
- [ ] Behaviour during the 5 s replay pause documented
- [ ] `evidence.py check` passes

**Feeds the lab:** the "reads for money go to the primary" rule in pypay's architecture doc, with the number behind it.

---

## Exam gate

- [ ] D1.1's measured anomaly table pasted into your notes (the exam asks for it)
- [ ] At least 5 of the 9 drills done
- [ ] P1.1 and P1.2 pass `evidence.py check`; P1.3 started or scheduled
- [ ] Then: `exams/EXAM_week1.md`
