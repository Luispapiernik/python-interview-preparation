# The Proofs — Failure Injected, Invariant Asserted, Evidence Kept

> Each proof below is a specification: the failure to inject, the invariant to assert, the mechanism that makes it hold, a test sketch, and the sentence you'll say in an interview. The sketches target the API you'll build, so names will change — the shape won't. **Build the mechanism, then make the proof pass. That's the lab.**

---

## The core schema

Start here — every proof leans on it.

```sql
CREATE TABLE payments (
  id                uuid PRIMARY KEY,
  merchant_id       uuid        NOT NULL,
  currency          char(3)     NOT NULL,                -- 'CHF'
  authorized_minor  bigint      NOT NULL CHECK (authorized_minor > 0),
  captured_minor    bigint      NOT NULL DEFAULT 0 CHECK (captured_minor >= 0),
  refunded_minor    bigint      NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  status            text        NOT NULL,                -- authorizing|authorized|unknown|captured|voided|reversed|...
  acquirer_stan     char(6),
  acquirer_rrn      char(12),
  version           int         NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (captured_minor <= authorized_minor),           -- the invariant, in the database too
  CHECK (refunded_minor <= captured_minor)
);

-- double-entry ledger: entries group postings; postings of one entry sum to zero
CREATE TABLE journal_entries (id bigserial PRIMARY KEY, payment_id uuid, kind text NOT NULL,
                              created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE postings (
  id           bigserial PRIMARY KEY,
  entry_id     bigint  NOT NULL REFERENCES journal_entries(id),
  account      text    NOT NULL,                         -- e.g. 'merchant:<id>:pending'
  amount_minor bigint  NOT NULL CHECK (amount_minor <> 0),  -- debit > 0, credit < 0
  currency     char(3) NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- the books must balance, enforced at COMMIT by the database itself
CREATE FUNCTION assert_entry_balanced() RETURNS trigger AS $$
BEGIN
  IF (SELECT coalesce(sum(amount_minor), 0) FROM postings WHERE entry_id = NEW.entry_id) <> 0 THEN
    RAISE EXCEPTION 'journal entry % does not balance', NEW.entry_id;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER postings_balanced AFTER INSERT ON postings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_entry_balanced();

CREATE TABLE idempotency_keys (
  merchant_id   uuid NOT NULL, key text NOT NULL,
  request_hash  text NOT NULL, response_code int, response_body jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, key)
);

CREATE TABLE outbox (id bigserial PRIMARY KEY, event_id uuid UNIQUE NOT NULL, aggregate_id uuid NOT NULL,
                     type text NOT NULL, payload jsonb NOT NULL, published_at timestamptz);
CREATE INDEX outbox_unpublished ON outbox (id) WHERE published_at IS NULL;

CREATE TABLE inbox (event_id text PRIMARY KEY, source text NOT NULL, received_at timestamptz DEFAULT now());
```

> 🎯 **Say this about the constraint trigger:** "The domain enforces that every journal entry balances, and so does the database: a deferred constraint trigger checks the sum at commit. Two layers on purpose — the domain check gives a good error message, the database check makes it impossible for any code path, including a future one I didn't write, to commit unbalanced books."

---

## P1 — Concurrency: captures never exceed the authorization

**Failure injected:** 200 concurrent requests, each capturing CHF 1.00 against one CHF 100.00 authorization.
**Invariant:** final `captured_minor ≤ authorized_minor`; exactly 100 captures succeed; the ledger balances.

**Three mechanisms — implement all three behind a flag and measure (ADR 003):**

```sql
-- (a) pessimistic: lock the row, decide in Python, write
SELECT authorized_minor, captured_minor, status FROM payments WHERE id = $1 FOR UPDATE;
UPDATE payments SET captured_minor = captured_minor + $2, version = version + 1 WHERE id = $1;

-- (b) optimistic: read, decide, write only if nobody changed it; retry on 0 rows
UPDATE payments SET captured_minor = $new, version = version + 1 WHERE id = $1 AND version = $read_version;

-- (c) guarded atomic update: the condition IS the check — one statement, no read
UPDATE payments SET captured_minor = captured_minor + $2
 WHERE id = $1 AND status = 'authorized' AND captured_minor + $2 <= authorized_minor
RETURNING captured_minor;                       -- no row returned → reject
```

```python
# tests/proofs/p01_concurrency.py — sketch
async def test_concurrent_captures_never_exceed_authorization(api, db):
    pay = await api.authorize(amount="100.00", currency="CHF")
    async def capture():
        return await api.capture(pay.id, amount="1.00", idempotency_key=str(uuid4()))
    results = await asyncio.gather(*(capture() for _ in range(200)))

    ok = [r for r in results if r.status_code == 201]
    assert len(ok) == 100
    assert all(r.status_code in (201, 409, 422) for r in results)
    row = await db.fetchrow("SELECT authorized_minor, captured_minor FROM payments WHERE id=$1", pay.id)
    assert row["captured_minor"] == row["authorized_minor"] == 10_000
    assert await db.fetchval("SELECT coalesce(sum(amount_minor),0) FROM postings") == 0
```

**Evidence:** a table in ADR 003 — throughput, p99 latency and conflict/retry rate for (a), (b), (c) at 10, 50 and 200 concurrent clients.

> 🎯 "Under high contention on one row, the guarded atomic UPDATE won: it's a single statement, the row lock is held for microseconds and there's nothing to retry. Optimistic locking degraded badly at 200 concurrent clients — most attempts lost the race and retried. Pessimistic locking was correct and predictable but serialised everything through a lock held across a round trip. The general rule I took away: if the invariant can be written as a WHERE clause, let the database check it atomically."

---

## P2 — Idempotency, including the concurrent duplicate

**Failure injected:** the same `Idempotency-Key` and body sent 50 times *concurrently*; then the same key with a different body.
**Invariant:** one payment, one set of postings, 50 identical responses; the different body returns `422`.

**Mechanism.** Insert the idempotency row **in the same transaction as the effect**:

```python
async with db.transaction():
    inserted = await db.fetchval("""
        INSERT INTO idempotency_keys (merchant_id, key, request_hash) VALUES ($1, $2, $3)
        ON CONFLICT DO NOTHING RETURNING 1""", merchant_id, key, request_hash)
    if not inserted:
        row = await db.fetchrow("SELECT request_hash, response_code, response_body "
                                "FROM idempotency_keys WHERE merchant_id=$1 AND key=$2", merchant_id, key)
        if row["request_hash"] != request_hash:
            raise IdempotencyKeyReused()                      # → 422
        return StoredResponse(row["response_code"], row["response_body"])
    response = await perform_effect(...)                      # state + postings + outbox rows
    await db.execute("UPDATE idempotency_keys SET response_code=$3, response_body=$4 "
                     "WHERE merchant_id=$1 AND key=$2", merchant_id, key, response.code, response.body)
    return response
```

> 💡 **The subtle part — and the reason this works:** when two transactions insert the same primary key concurrently, PostgreSQL makes the second one **wait** for the first to commit or roll back. If the first commits, the second's `ON CONFLICT DO NOTHING` returns nothing and it reads the stored response. If the first rolls back, the second proceeds as the owner. The database serialises duplicates for you.
>
> This relies on **Read Committed**, where the follow-up `SELECT` takes a fresh snapshot and sees the row the first transaction committed. Under Repeatable Read the second transaction would instead fail with a serialization error (SQLSTATE 40001) — still safe, but you'd need a retry. Note which level you chose in ADR 004.
>
> **The exception is an effect that calls an external system** (the authorization calls the acquirer). You must not hold a transaction open across a network call — so authorize uses two transactions: commit the key and a `authorizing` payment first, call the acquirer, then commit the outcome. A duplicate arriving in between sees no response yet and gets `409 Conflict` with `Retry-After`. Write that trade-off in ADR 004.

```python
async def test_concurrent_duplicate_requests_have_one_effect(api, db):
    key, body = str(uuid4()), {"amount": "42.50", "currency": "CHF"}
    rs = await asyncio.gather(*(api.post("/payments", json=body, headers={"Idempotency-Key": key}) for _ in range(50)))
    final = [r for r in rs if r.status_code in (200, 201)]
    assert len({r.json()["id"] for r in final}) == 1
    assert all(r.status_code in (200, 201, 409) for r in rs)
    assert await db.fetchval("SELECT count(*) FROM payments") == 1
    r = await api.post("/payments", json={**body, "amount": "99.00"}, headers={"Idempotency-Key": key})
    assert r.status_code == 422
```

---

## P3 — Duplicate and out-of-order provider events

**Failure injected:** the mock acquirer sends every callback 10 times, and sometimes sends `captured` before `authorized`.
**Invariant:** each event applied once; final state correct; illegal transitions never applied.

**Mechanism:** an **inbox** table (`event_id` primary key) written in the same transaction as the effect; the state machine rejects illegal transitions; out-of-order events are **parked** and retried, or the handler fetches the authoritative state from the acquirer.

```python
async with db.transaction():
    if not await db.fetchval("INSERT INTO inbox (event_id, source) VALUES ($1,'acquirer') "
                             "ON CONFLICT DO NOTHING RETURNING 1", event.id):
        return "duplicate-ignored"
    payment = await repo.get_for_update(event.payment_id)
    try:
        payment.apply(event)                                  # raises IllegalTransition
    except IllegalTransition:
        raise ParkForRetry(event)                             # rollback → inbox row gone → retried later
    await repo.save(payment)
```

> 🎯 "Inbox for deduplication, state machine for ordering. If an event arrives that the state machine can't accept yet, I roll back — so the inbox row disappears and the event will be retried — rather than applying it out of order. For events that can never become valid, a retry limit sends them to a parked table and alerts."

---

## P4 — Transactional outbox and crash recovery

**Failure injected:** under steady load, `docker kill --signal KILL` the API and the relay at random intervals for ten minutes (Compose restarts them).
**Invariant:** every committed state change produces its event at least once; deduplicated, the set of delivered events equals the set of committed outbox rows; nothing is delivered for rolled-back work.

**Mechanism:** state change, postings and outbox row in **one transaction**; the relay publishes and only then marks rows published:

```sql
-- relay loop (one transaction per batch)
SELECT id, event_id, type, payload FROM outbox
 WHERE published_at IS NULL ORDER BY id LIMIT 100
 FOR UPDATE SKIP LOCKED;
-- publish each to RabbitMQ with publisher confirms, then:
UPDATE outbox SET published_at = now() WHERE id = ANY($1);
```

**Crash points and what happens:**

| Crash between… | Result | Why it's fine |
|---|---|---|
| API commit and response | Client retries with the same idempotency key → stored response | P2 |
| Relay publish and `UPDATE published_at` | Events republished → duplicates | Consumers dedupe on `event_id` (P3's inbox) |
| Relay select and publish | Rows still unpublished → next loop picks them up | Lock released on crash |

> ⚠️ **Ordering caveat for the ADR:** several relays with `SKIP LOCKED` can publish events of the *same payment* out of order. Either run one relay, partition the relay by `aggregate_id`, or make consumers order-tolerant (P3). Pick one and say why.

```python
def test_no_event_lost_under_crashes(compose, load, consumer_log, db):
    with load.running(rps=50, seconds=600):
        for _ in range(20):
            time.sleep(random.uniform(5, 40))
            compose.kill(random.choice(["api", "relay"]))
    compose.wait_drained(timeout=120)                       # outbox empty
    committed = set(db.column("SELECT event_id FROM outbox"))
    delivered = set(consumer_log.distinct_event_ids())
    assert committed == delivered
    assert consumer_log.total() >= len(delivered)           # duplicates allowed, loss not
```

**Evidence:** the crash log (kill timestamps), the delivered/duplicate counts, and a Grafana panel of outbox lag during the run.

---

## P5 — The unknown outcome

**Failure injected:** Toxiproxy drops the acquirer's response *after* the acquirer has approved (the mock acquirer records the hold).
**Invariant:** the payment ends in `reversed` (or `authorized`, if a later status query confirms it), never stuck; the mock acquirer reports **zero orphaned holds**.

**Mechanism:** a timeout moves the payment to `unknown` and writes a `ReversalRequired` outbox row in the same transaction; the reversal worker sends a reversal referencing the original STAN/RRN, retried until acknowledged; the acquirer treats reversals of unknown originals as no-ops.

```python
async def test_lost_approval_is_reversed(api, toxiproxy, acquirer_admin):
    toxiproxy.drop_responses("acquirer", after_ms=0)
    r = await api.authorize(amount="25.00", currency="CHF")
    assert r.json()["status"] in ("unknown", "authorizing")
    toxiproxy.reset()
    await eventually(lambda: api.get_status(r.json()["id"]) == "reversed", timeout=30)
    assert acquirer_admin.orphaned_holds() == 0
```

> 🎯 This is the proof to show a payments interviewer first. It demonstrates that you understand the hardest state in card payments and that your recovery is idempotent by design.

---

## P6 — Webhook retries and dead-lettering

**Failure injected:** (a) the mock merchant returns `500` five times, then `200`; (b) another merchant always returns `500`.
**Invariant:** (a) delivered, with attempts spaced by the backoff schedule; (b) after N attempts the delivery moves to the DLQ, an alert fires, and `POST /admin/webhooks/{id}/replay` delivers once the endpoint recovers.

**Mechanism:** a `webhook_deliveries` table with `attempt`, `next_attempt_at`, `last_error`, `status`; the dispatcher picks due rows with `SKIP LOCKED`.

```python
def next_delay(attempt: int, base: float = 2.0, cap: float = 3600.0) -> float:
    """Exponential backoff with full jitter — spreads retries so recovering merchants aren't stampeded."""
    return random.uniform(0, min(cap, base * 2 ** attempt))

def sign(secret: bytes, body: bytes, ts: int) -> str:
    mac = hmac.new(secret, f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={ts},v1={mac}"            # merchant verifies with hmac.compare_digest and a timestamp window
```

> 🎯 "Webhooks are at-least-once with exponential backoff and full jitter, signed with HMAC over a timestamp and the body so merchants can reject tampering and replays. Retries are scheduled in the database rather than as broker delays, so every pending retry is queryable — support can see exactly why a merchant isn't receiving events. After the attempt limit a delivery is dead-lettered, which pages, and replay is a single API call."

---

## P7 — Ledger invariants under random operations

**Failure injected:** thousands of random operation sequences (authorize, partial captures, void, refunds, reversals), including invalid ones.
**Invariant:** after every step: each journal entry sums to zero; `captured ≤ authorized`; `refunded ≤ captured`; account balances equal the sum of their postings; invalid operations raise and change nothing.

```python
from hypothesis import strategies as st
from hypothesis.stateful import RuleBasedStateMachine, rule, invariant, precondition

class LedgerMachine(RuleBasedStateMachine):
    def __init__(self):
        super().__init__()
        self.ledger, self.payment = Ledger(), None

    @rule(amount=st.integers(min_value=1, max_value=1_000_000))
    def authorize(self, amount):
        if self.payment is None:
            self.payment = Payment.authorize(Money(amount, CHF), ledger=self.ledger)

    @precondition(lambda self: self.payment is not None)
    @rule(amount=st.integers(min_value=1, max_value=1_000_000))
    def capture(self, amount):
        try:
            self.payment.capture(Money(amount, CHF))
        except DomainError:
            pass                                             # rejected operations must change nothing

    @invariant()
    def books_balance(self):
        assert all(sum(p.amount for p in e.postings) == 0 for e in self.ledger.entries)

    @invariant()
    def captured_within_authorized(self):
        if self.payment:
            assert self.payment.captured <= self.payment.authorized

TestLedger = LedgerMachine.TestCase
```

> 💡 Runs in the pure domain — no database — so it's fast enough to explore tens of thousands of sequences in CI. When Hypothesis finds a bug, it shrinks it to the shortest sequence that reproduces it. Keep one such shrunk example in `docs/evidence/` for the interview.

---

## P8 — Query optimisation on realistic volume

**Setup:** seed ~10M postings across ~5,000 merchants and 18 months with `generate_series`.
**Targets (put them in the ADR):** merchant available balance p99 < 50 ms; one month's statement, paginated, p99 < 100 ms.

**Steps, each with an `EXPLAIN (ANALYZE, BUFFERS)` committed to `docs/evidence/`:**

1. Baseline: `SELECT sum(amount_minor) FROM postings WHERE account = $1` — expect a sequential scan.
2. Index `(account, created_at) INCLUDE (amount_minor)` → index-only scan. Note the visibility-map effect before and after `VACUUM`.
3. Balance snapshots: a monthly `account_balances` table maintained by a job; balance = snapshot + postings since snapshot. Measure.
4. Statement: keyset pagination on `(created_at, id)` vs `OFFSET` — measure page 1 vs page 500.
5. Partition `postings` by month; show partition pruning in the plan; show retention as `DETACH PARTITION`.

> 🎯 "With ten million postings, the naive balance query was a sequential scan at several hundred milliseconds. A covering index made it an index-only scan, but the real fix was a balance snapshot plus the delta since — constant work regardless of history. I kept the before-and-after plans in the repo, because 'I added an index' isn't evidence, the plan is."

---

## P9 — Observability and operational debugging

**Define the SLIs and SLOs first** (in `docs/ARCHITECTURE.md`):

| SLI | SLO (28 days) |
|---|---|
| Authorization requests answered < 800 ms (excluding acquirer declines) | 99.5% |
| Webhooks delivered within 5 min of the event | 99.0% |
| Outbox lag < 10 s | 99.9% |

**Alerts:** multi-window burn-rate alerts — page when the budget burns at ~14× over 1 h (confirmed over 5 min); ticket at ~6× over 6 h (confirmed over 30 min).

**Failure injected:** Toxiproxy adds 2 s latency to the acquirer.
**Invariant (operational):** the authorization burn-rate alert fires; the trace for an affected request shows the acquirer span as the slow one; the runbook's first three steps identify the cause in under five minutes.

**Evidence:** screenshots of the alert, the trace and the dashboard during the incident; the runbook; a short blameless postmortem written as if it were real.

---

## P10 — Reconciliation

**Inputs for a business date:** the ledger's captures; the mock acquirer's settlement report (CSV: reference, gross, fee, net, settlement date); a **camt.053** statement with the acquirer's payout credit.

**Failure injected:** the mock acquirer is told to drop one transaction, change one amount, settle one after the cut-off, and duplicate one.

**Invariant:** every row lands in exactly one class:

| Class | Meaning |
|---|---|
| `matched` | Ledger, settlement and payout agree |
| `missing_in_settlement` | We captured; the acquirer didn't settle (often: a reversal we didn't record) |
| `missing_in_ledger` | The acquirer settled something we don't know about — **the dangerous one** |
| `amount_mismatch` | Partial capture, FX or fee difference |
| `timing` | Settled in the next batch (cut-off) — re-check tomorrow |
| `duplicate` | Settled twice |

Plus the totals check: Σ net settlement = camt.053 payout amount for that batch.

> 🎯 "Reconciliation is the safety net that catches bugs every other mechanism missed. The class I care most about is *missing in our ledger*, because it means money moved that our system doesn't know about. Each break gets a reason, and the job's own metrics — breaks by class, age of the oldest open break — are on the dashboard and alert."

---

## How to present the proofs

```text
$ make prove
P01 concurrency ............ PASS  (200 clients, 100 captures, captured=100.00/100.00, books balanced)
P02 idempotency ............ PASS  (50 concurrent duplicates → 1 effect; reused key → 422)
P03 duplicate events ....... PASS  (1,000 callbacks, 100 unique, 0 illegal transitions)
P04 outbox under crashes ... PASS  (20 kills, 30,412 events, 0 lost, 217 duplicates deduped)
P05 unknown outcome ........ PASS  (lost approval → reversed in 4.1 s, 0 orphaned holds)
P06 webhooks + DLQ ......... PASS  (6 attempts → delivered; failing endpoint → DLQ → replayed)
P07 ledger properties ...... PASS  (25,000 examples)
P08 query performance ...... PASS  (balance p99 11 ms, statement p99 38 ms @ 10.2M postings)
P09 alert on latency ....... PASS  (burn-rate alert fired after 3m12s)
P10 reconciliation ......... PASS  (4 injected breaks, 4 classified)
```

*(The numbers above are illustrative — yours go there.)* A screen recording of this run is the most persuasive two minutes of your job search.

---

## Self-check

1. Why enforce "the books balance" in both the domain and the database? How does a deferred constraint trigger do it?
2. Three ways to make concurrent captures safe — which wins under heavy contention, and why?
3. Why does inserting the idempotency row in the effect's transaction handle concurrent duplicates? When can't you do that?
4. How does the inbox combine with the state machine to handle duplicates *and* reordering?
5. Walk through the three relay crash points and why each is safe.
6. What is the unknown outcome, and what proves no hold is orphaned?
7. Why full jitter, and why schedule retries in the database?
8. What do the burn-rate thresholds (~14× over 1 h, ~6× over 6 h) mean?
9. Name the six reconciliation classes and which one is most dangerous.
