# Week 1 Checkpoint Exam — Databases

**Time: 90 minutes. No notes. No search. Write your answers in a separate file before opening the answer key.**

**Total: 100 points.** Target ≥ 80. Below 60 → redo the week.

> Rules that make this exam actually work:
>
> 1. **Say the answers out loud in English** before writing them. You failed in the interview by speaking, not by writing.
> 2. Answer Section A questions as if to an interviewer — trade-offs, not definitions.
> 3. Mark anything you hesitated on, even if you got it right. Hesitation under low pressure becomes failure under high pressure.

---

## Section A — Core Concepts (35 points)

**A1. (10 pts)** Explain the ACID properties. For each, state what it guarantees and how PostgreSQL implements it. Then identify which property is arguably not the database's responsibility, and explain why.

**A2. (10 pts)** Explain the CAP theorem. Your answer must address:

- Why "pick two of three" is a misleading framing
- What the C in CAP means, and how it differs from the C in ACID
- What A does *not* guarantee
- A concrete example of a CP system and an AP system

**A3. (5 pts)** What is PACELC and why is it more practically useful than CAP? Classify PostgreSQL with one primary and asynchronous read replicas, and justify it.

**A4. (5 pts)** Define these anomalies and give a two-transaction example of each: *dirty read*, *non-repeatable read*, *phantom read*, *lost update*, *write skew*.

**A5. (5 pts)** Which isolation level prevents which anomaly? State PostgreSQL's default, and name one way PostgreSQL deviates from the SQL standard.

---

## Section B — PostgreSQL Mechanics (30 points)

**B1. (5 pts)** What is the difference between `EXPLAIN` and `EXPLAIN ANALYZE`? Name two hazards of running `EXPLAIN ANALYZE` in production.

**B2. (10 pts)** Read this plan fragment and diagnose it. It joins customers of one region with their orders of the last seven days. The cost estimates of the inner nodes are left out.

```text
Nested Loop  (cost=0.43..8821.12 rows=4 width=64)
             (actual time=0.21..38214.6 rows=1204331 loops=1)
  ->  Seq Scan on customers c  (actual time=0.09..88.2 rows=48210 loops=1)
        Filter: (region = 'LATAM'::text)
        Rows Removed by Filter: 951790
  ->  Index Scan using idx_orders_cust on orders o
        (actual time=0.24..0.78 rows=25 loops=48210)
        Index Cond: (customer_id = c.id)
        Filter: (created_at > (now() - '7 days'::interval))
        Rows Removed by Filter: 1180
Execution Time: 38221.4 ms
```

Answer:

- (a) Roughly how much total time did the inner Index Scan consume, and how did you calculate it?
- (b) What single number in this plan is the strongest signal that the planner made a bad decision?
- (c) What do the two `Rows Removed by Filter` lines tell you?
- (d) Give two specific DDL statements that would improve this, and say why each helps and which one matters more.

**B3. (5 pts)** You have `CREATE INDEX idx ON t (a, b, c)`. For each predicate, state whether the index is fully used, partially used, or unused, and why (classic B-tree rules; mention what PostgreSQL 18 changed if you know it):
`WHERE a=1` · `WHERE b=2` · `WHERE a=1 AND c=3` · `WHERE a>1 AND b=2` · `WHERE a=1 AND b=2 AND c=3`

**B4. (5 pts)** Name five distinct reasons PostgreSQL might correctly decline to use an index that exists.

**B5. (5 pts)** What is `CREATE INDEX CONCURRENTLY`, why does it matter in production, and what is its failure mode?

---

## Section C — Schema, Triggers, Procedures (15 points)

**C1. (5 pts)** State 1NF, 2NF, and 3NF in one sentence each. Under what condition does 2NF not apply to a table?

**C2. (6 pts)** Compare `BEFORE` and `AFTER` row-level triggers across: ability to modify the row, ability to cancel the operation, and typical use case. What does returning `NULL` from a `BEFORE ROW` trigger do, and why is that dangerous?

**C3. (4 pts)** When should you use a trigger, and when should you not? Give one thing a trigger is clearly right for and one thing it's clearly wrong for. Then: why does PostgreSQL have both `FUNCTION` and `PROCEDURE`?

---

## Section D — Scaling and Design (20 points)

**D1. (8 pts)** Your production PostgreSQL is saturating and traffic will triple this year. Walk through your approach in priority order, justifying why each step precedes the next.

**D2. (4 pts)** A user updates their profile and immediately sees the old value. The system has a PostgreSQL primary and asynchronous read replicas behind a load balancer. Name the consistency guarantee that is violated, explain the mechanical cause, and give three fixes of increasing sophistication.

**D3. (4 pts)** Name four things you lose by sharding. Why is `hash(key) % N` a poor sharding function, and what replaces it?

**D4. (4 pts)** The table `orders` has 500 million rows. Its column `customer_id` exists, is nullable, has no foreign key, and is already filled in every row. How do you turn it into a `NOT NULL` foreign key to `customers(id)` without taking an outage? Give the SQL. Also: why should you set `lock_timeout` before any DDL?

---

## Section E — Applied (Bonus, 10 points)

**E1. (5 pts)** You are designing the data layer for a payment terminal system: authorizations (reserve money on the card), voids (the merchant cancels before settlement), reversions (undo an authorization whose outcome is unknown, for example after a timeout), plus a high-volume telemetry stream from the terminals. Propose a storage architecture and defend each choice. Which operations need which isolation level?

**E2. (5 pts)** A colleague says "we should use MongoDB because our schema changes often." Give a fair response — steelman their position, then give your counter-argument and the question you'd ask to decide.

---

## Section F — The SQL you write (Bonus, 10 points)

*Schema as in `week1_databases/08_sql_you_write.md`: `merchants(id, name)`, `payments(id, merchant_id, amount_minor, status, created_at)`, `refunds(id, payment_id, amount_minor, created_at)`.*

**F1. (5 pts)** Write a query returning, per merchant, the captured volume (the sum of `amount_minor`, in cents, of payments with status `'captured'`) and the amount refunded on those payments, **including merchants with no payments**. Explain the two traps your query avoids.

**F2. (5 pts)** Write a query returning the 3 largest captured payments per merchant. Then say what changes if ties must all be included, and why `WHERE row_number() OVER (…) <= 3` doesn't work.

---

## Scoring

| Score | Action |
|---|---|
| **90–100** | Excellent. This section is no longer a risk. |
| **80–89** | Good. Re-drill the specific misses during Week 2's recall block. |
| **60–79** | Reread the files for every miss. Retake in 3 days. |
| **< 60** | **Do not advance.** Redo Week 1. This is your P0 gap. |

**Regardless of score:** if you missed anything in A1 or A2, redo those days entirely. Those are the two questions the interviewer told you were coming.

---

Answers: `exams/EXAM_week1_ANSWERS.md` (model answer, reasoning, point-by-point marking and where to re-read, for every question)
