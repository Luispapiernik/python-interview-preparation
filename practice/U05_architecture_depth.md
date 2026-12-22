# U5 · Architecture Depth (DDD, Hexagonal, SOLID, Patterns) — Practice

> DDD and hexagonal architecture are where candidates most often recite definitions. Interviewers then ask "how big should an aggregate be?" or "what did the ports buy you?" — and only practice answers that. Here you'll measure aggregate size as lock contention, prove a port by swapping its adapter without touching the domain, and enforce your architecture with a test that fails the build.

| | |
|---|---|
| **Chapters** | `week5_architecture/01_ddd_strategic.md` … `07_refactoring_project.md` |
| **Exam** | `exams/EXAM_week5.md` |
| **Practice day** | P5.1 Aggregate boundaries under load, P5.2 Hexagonal pypay core, P5.3 Refactor under test (short on time: P5.1 + P5.2) |
| **Feeds pypay** | ADR-001 (architecture style), ADR-005 (ledger model), the package layout and its import rules |
| **Setup** | Postgres, `hammer.py`, `import-linter`, `radon`; the code from U1/U4 projects |

---

## Drills

### D5.1 — One word, three meanings
- **After:** `week5_architecture/01_ddd_strategic.md`
- **Time:** 45 min · **Type:** modelling · **Tools:** paper or a whiteboard, `domain/01_card_payments.md`
- **Question:** Where are the bounded-context boundaries in a payments company?
- **Predict:** how many contexts you'll find and how many terms mean different things in different contexts.

**Do**

1. 20-minute event storm of a card payment end to end: orange stickies for events ("PaymentAuthorized", "SettlementFileReceived" …) in time order.
2. Draw boundaries where the language changes. Collect terms with conflicting meanings ("account": merchant account, ledger account, bank account; "settled"; "amount").
3. Draw the context map: upstream/downstream, anti-corruption layer where an external model (acquirer, ISO 8583) enters.

**Record:** number of events, contexts, conflicting terms; a photo of the board.

**Say it:** "I find boundaries where the same word changes meaning: 'account' meant three things in my storm, so ledger, merchant onboarding and banking are separate contexts, and the acquirer's ISO 8583 model stops at an anti-corruption layer."

### D5.2 — The anemic model lets anyone break the rule
- **After:** `week5_architecture/02_ddd_tactical.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `grep`, `pytest`
- **Question:** What does "the aggregate protects its invariants" mean in code?
- **Predict:** how many places in your code can set `captured_minor` directly.

**Do**

1. Anemic `Payment` dataclass with public fields; a service does the check `if amount <= p.authorized - p.captured`. Write a second "refund service" that forgets the check — a test proves over-capture is possible.
2. Make `Payment` own the rule: `payment.capture(amount)` raises `CaptureExceedsAuthorization`; fields private; state transitions only through methods.
3. `grep -rn "captured_minor =" src/` before and after.

**Record:** assignment sites before/after; the bypass test result before/after.

**Say it:** "If the invariant lives in a service, every new service must remember it. Moving `capture()` into the aggregate made it impossible to bypass — the number of places that could break the rule went from N to one."

### D5.3 — Aggregate size is a concurrency decision
- **After:** `week5_architecture/02_ddd_tactical.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `hammer.py`, Postgres
- **Question:** Why not make `Merchant` the aggregate that contains all its payments?
- **Predict:** version-conflict rate for 50 concurrent captures on *different* payments of the same merchant, with Merchant as the aggregate (one version column) vs Payment as the aggregate.

**Do**

1. Design A: optimistic `version` on `merchants`; every capture loads the merchant, changes one payment, bumps the merchant version.
2. Design B: `version` on `payments`; the merchant isn't touched.
3. `hammer.py http://…/payments/{rand:500}/capture -X POST -c 50 -n 5000` for both; count 409s/retries.

**Record:** conflict rate and throughput for A and B.

**Say it:** "An aggregate is a consistency boundary, so it's also a contention boundary. With Merchant as the aggregate, unrelated captures conflicted N % of the time; with Payment as the aggregate, almost never. Keep aggregates small and reference others by id."

### D5.4 — Swap the adapter, keep the tests
- **After:** `week5_architecture/03_hexagonal_clean_onion.md`
- **Time:** 50 min · **Type:** build · **Tools:** `pytest` (parametrized fixtures)
- **Question:** What does a port actually buy you?
- **Predict:** runtime of the same repository contract suite on the in-memory vs the Postgres adapter.

**Do**

1. `PaymentRepository` Protocol (port). Two adapters: `InMemoryPaymentRepository`, `PostgresPaymentRepository`.
2. One contract test module, parametrized over both adapters (save/get, optimistic conflict, not-found).
3. Make the in-memory adapter subtly wrong (doesn't raise on version conflict) — the contract suite must catch it.

**Record:** runtime per adapter; the bug the contract caught.

**Say it:** "The port is the domain's own interface; adapters are replaceable. One contract suite runs against both, so my fast in-memory fake is guaranteed to behave like Postgres — it caught a fake that silently ignored conflicts."

### D5.5 — Make the build fail on a dependency rule
- **After:** `week5_architecture/04_solid_deep.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `import-linter`
- **Question:** How do you keep "the domain doesn't import infrastructure" true after six months?
- **Predict:** whether your current code already violates it.

**Do**

1. `.importlinter` with a layers contract: `pypay.adapters` → `pypay.application` → `pypay.domain`, and a forbidden contract `pypay.domain` ↛ `sqlalchemy`, `psycopg`, `httpx`.
2. Run `lint-imports`; then add `from psycopg import …` in a domain module and run again.
3. Add it to CI (P3.2's workflow).

**Record:** violations found initially; the failure message for the planted one.

**Say it:** "Dependency inversion only survives if a machine checks it. import-linter fails the build when the domain imports a driver — it's an architecture test, like a fitness function."

### D5.6 — Every illegal transition, enumerated
- **After:** `week5_architecture/05_design_patterns.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `pytest` parametrize
- **Question:** How do you know your payment state machine has no illegal transitions?
- **Predict:** how many (state, event) pairs your if/else implementation handles wrongly.

**Do**

1. States: authorizing, authorized, unknown, captured, partially_refunded, refunded, voided, reversed, declined. Events: authorize_ok, authorize_declined, timeout, capture, refund, void, reverse.
2. Write the transition table (dict) as the spec. Test **all** 9 × 7 pairs against your if/else version — count failures.
3. Replace with a table-driven state machine (or the State pattern); rerun.

**Record:** wrong pairs before/after.

**Say it:** "I enumerate the whole state × event matrix in a test — 63 cases — instead of testing the happy path. The if/else version got N of them wrong, mostly 'refund after void'."

### D5.7 — A fitness function for coupling
- **After:** `week5_architecture/06_architecture_practices.md`
- **Time:** 35 min · **Type:** measurement · **Tools:** `radon`, `import-linter`, `git log`
- **Question:** How do you measure architecture health over time, not just once?
- **Predict:** the module with the highest change frequency × complexity in one of your old projects.

**Do**

1. `radon cc -s -a src/` (cyclomatic complexity) and `git log --format= --name-only | sort | uniq -c | sort -rn | head` (churn).
2. Rank files by churn × complexity — the hotspots.
3. Write one test that fails if any function exceeds complexity 10 (`radon cc --min C` exit code, or a pytest wrapper).

**Record:** top 3 hotspots with both numbers.

**Say it:** "I look for hotspots — files that are both complex and changed often — because that's where refactoring pays. And I turn the rules I care about into tests so architecture doesn't erode silently."

---

## Practice day

### P5.1 — Aggregate boundaries under load
- **Type:** strategy comparison + failure-first · **Time:** 150 min · **Tools:** `hammer.py`, `isorace.py`, `invariants.py`
- **Question:** "How do you enforce a rule that spans many payments — like a daily payout limit per merchant?"
- **Hypothesis to write first:** how many times 100 concurrent payout requests exceed a CHF 1 000 daily limit with a check-then-insert in READ COMMITTED.

**Build the wrong way.** `POST /merchants/{id}/payouts {"amount": n}`: sum today's payouts, check `sum + n <= limit`, insert. (This is `harness/races/write_skew.race` as a service.)

**Break it.**
```bash
python harness/isorace.py harness/races/write_skew.race --all-levels
python harness/hammer.py http://127.0.0.1:8000/merchants/1/payouts -X POST -d '{"amount": 100}' -c 50 -n 100
#  → SELECT sum(amount) FROM payouts WHERE merchant = 1  (should be ≤ 1000)
```

**Decisions you make live** — four designs, pick at least three to build:

1. Make the merchant's daily limit an aggregate: a `merchant_daily_limits(merchant, day, used)` row updated atomically (`UPDATE … SET used = used + :n WHERE used + :n <= limit`).
2. Lock the merchant row (`SELECT … FOR UPDATE` on `merchants`) before summing.
3. SERIALIZABLE + retry.
4. Accept eventual consistency: allow, then detect and compensate (and when that's acceptable — not for payouts?).

For each: correctness, throughput at -c 50 on one merchant and across 100 merchants, and what other operations it blocks.

**Done when**

- [ ] Table: design → limit violations, throughput (hot / spread), retries, what it blocks
- [ ] One paragraph mapping the winner to DDD language ("the invariant defines the aggregate")
- [ ] `evidence.py check` passes

**Feeds the lab:** ADR-005 and the aggregate list in pypay's architecture doc.

### P5.2 — The hexagonal pypay core
- **Type:** build + failure-first · **Time:** 150 min · **Tools:** `import-linter`, `pytest`, `flaky_server.py`
- **Question:** "Show me how you structure a service so the business logic doesn't depend on frameworks."
- **Hypothesis to write first:** how long the domain + application test suite takes with in-memory adapters, and how many files change when you swap the acquirer adapter.

**Build.** `pypay/domain` (Payment, Money, ledger postings — no I/O), `pypay/application` (use cases: authorize, capture, refund; ports: `PaymentRepository`, `AcquirerPort`, `EventPublisher`, `UnitOfWork`), `pypay/adapters` (Postgres, HTTP acquirer → `flaky_server`, outbox publisher, FastAPI routes).

**Break it.**

1. The "framework leak": put a SQLAlchemy model class in the domain, then rename a column — count files changed. Move it back behind the repository and repeat.
2. Swap the acquirer adapter for an in-memory fake that simulates timeouts; the use-case tests for the unknown outcome must pass without touching the domain.
3. `lint-imports` in CI.

**Decisions you make live**

1. Unit of Work: who opens and commits the transaction — the use case, a decorator, the route?
2. Domain events: collected on the aggregate and published via the outbox by the UoW?
3. Mapping between domain objects and rows: hand-written mappers vs imperative ORM mapping.
4. Where validation lives: HTTP schema (Pydantic), use case, or aggregate — and the rule for which.

**Done when**

- [ ] Domain + application suite runtime (target < 1 s) and file counts for both swaps
- [ ] `lint-imports` green in CI, and red on a planted violation
- [ ] `evidence.py check` passes

**Feeds the lab:** ADR-001 and pypay's package layout.

### P5.3 — Refactor under test
- **Type:** failure-first · **Time:** 120 min · **Tools:** `radon`, `pytest`, `git`
- **Question:** "Tell me about a refactoring you did. How did you make sure nothing broke?"
- **Hypothesis to write first:** how many behaviour changes slip through if you refactor `week5_architecture/refactoring_project/legacy/payment_service.py` without characterization tests.

**Build the wrong way.** Copy `legacy/payment_service.py` into your lab repo (don't open the chapter's `src/` — that's one possible answer; compare at the end). Refactor its worst function quickly with no new tests. Commit.

**Break it.** Now write characterization ("golden master") tests against the *original* version (record inputs → outputs for a few hundred generated inputs), and run them against your refactor. Count differences.

**Decisions you make live**

1. Which seam to test at (public function, CLI, HTTP)?
2. Behaviour differences found: bugs you fixed on purpose, or regressions?
3. Order of refactorings (extract function, introduce parameter object, replace conditional with polymorphism) and commit size.

**Fix and re-measure.** Redo it test-first in small commits. Measure radon complexity, function length and test count before/after. Then compare your structure with the chapter's `src/` and note one thing you'd do differently and why.

**Done when**

- [ ] Differences found by the golden master on the hasty refactor
- [ ] Complexity before/after table; small-commit history
- [ ] `evidence.py check` passes

**Feeds the lab:** your answer to "describe a refactoring", with numbers — and pypay's rule "characterize before you change".

---

## Exam gate

- [ ] D5.2, D5.3 and D5.4 done
- [ ] P5.1 and P5.2 pass `evidence.py check`
- [ ] Then: `exams/EXAM_week5.md`
