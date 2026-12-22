# Day 24 — Testing Strategy

> **You scored 3/4** — *"answered all the given questions"* — with the note *"Given the time, we cannot talk about test coverage and integration test cases."* Those two topics are precisely what they'd ask next. Today holds a strong score and covers the unfinished ground.

---

## 1. The pyramid, and its critics

```
      /\        E2E        — few, slow, brittle, high confidence
     /  \       Integration — some, medium
    /____\      Unit        — many, fast, cheap
```

**The rationale:** cost and speed rise as you go up; the number of tests should fall correspondingly. A test suite that's 80% E2E takes 40 minutes, fails randomly, and nobody trusts it.

**The counter-position worth knowing:** the *testing trophy* (Kent C. Dodds) argues for weighting integration tests more heavily, because unit tests with heavy mocking verify your mocks rather than your system. **Both views agree on the real point: most tests should be fast and deterministic; a few should exercise the whole thing.**

> "I aim for the shape rather than a ratio. The question I ask about any test is: *if this fails, do I know what's broken?* Unit tests answer that precisely. E2E tests tell you something is wrong somewhere, which is valuable but expensive. So I want thorough unit coverage of business logic, integration tests at every boundary I own, and a handful of E2E tests covering the critical user journeys — for payments, that's authorize/capture/refund and nothing else."

---

## 2. The test types

| Type | Scope | Speed | Test doubles |
|---|---|---|---|
| **Unit** | One function/class in isolation | ms | Everything external |
| **Integration** | Component + a real dependency (DB, queue) | 100ms–s | Only what's outside the boundary |
| **Contract** | The agreement between two services | fast | Neither — verifies the schema |
| **E2E** | Whole system through the real UI/API | seconds–min | Nothing |
| **Smoke** | Post-deploy sanity | seconds | — |
| **Load / stress / soak** | Performance under sustained load | long | — |
| **Chaos** | Behaviour under injected failure | long | — |
| **Property-based** | Invariants over generated inputs (`hypothesis`) | varies | — |
| **Mutation** | Tests the tests (`mutmut`) | slow | — |

**Integration vs E2E — the distinction they'll ask** *(this was on your interview list):*

> "An integration test verifies that **my component works correctly with a real dependency** — my repository against a real Postgres in a container, say. It's scoped to a boundary I own, it's deterministic, and if it fails I know which boundary broke.
>
> An E2E test exercises the **whole system as a user would**, through the public interface, with everything real. It has the highest confidence and the highest cost — it's slow, it needs the full environment, and when it fails the diagnostic is 'something, somewhere.' So I keep E2E to the critical paths and push everything else down the pyramid."

**Contract testing is the underrated one** — worth raising unprompted:

> "In a microservices setup, E2E tests across services are brutally expensive and flaky. **Consumer-driven contract testing** — Pact, or schema registries — lets each service verify independently that it honours the contract, without spinning up the others. You get most of the integration confidence at unit-test speed. That's what I'd reach for instead of a large cross-service E2E suite."

---

## 3. Test doubles — be precise, most people aren't

| Double | Definition |
|---|---|
| **Dummy** | Passed but never used — fills a parameter |
| **Stub** | Returns canned answers. **No assertions.** |
| **Spy** | A stub that also records how it was called |
| **Mock** | Pre-programmed with **expectations**; asserts on the interaction |
| **Fake** | A working lightweight implementation — in-memory repository, SQLite for Postgres |

> **The distinction that matters:** "A stub answers questions; a mock verifies conversations. If I assert `mock.assert_called_once_with(...)`, I'm testing *how* the code achieves the result, which couples the test to the implementation and makes refactoring break tests that should still pass. So I stub inputs and assert on outputs where I can, and reserve mock-style interaction assertions for cases where the interaction *is* the behaviour — like 'did we actually publish the event.'"

```python
from unittest.mock import Mock, patch
# patch where it's USED, not where it's defined — the classic mistake
@patch("myapp.service.requests.get")     # ✅
# @patch("requests.get")                 # ❌ won't intercept the imported reference
def test_fetch(mock_get): ...
```

**`patch` where it's looked up, not where it's defined** — this is the single most common mocking bug in Python and a good one to state.

**Prefer fakes to mocks where feasible.** An in-memory repository implementing the same Protocol as the real one gives you fast tests without mock brittleness — and **that's the payoff of Dependency Inversion from Day 22.**

---

## 4. pytest vs unittest — explicitly asked in your interview

| | `unittest` | `pytest` |
|---|---|---|
| Style | xUnit classes, `setUp`/`tearDown` | Plain functions |
| Assertions | `assertEqual`, `assertTrue`, … | Plain `assert` with rewriting for rich output |
| Fixtures | Class-based inheritance | **Function-based, composable, scoped** |
| Parameterisation | `subTest`, awkward | `@pytest.mark.parametrize` |
| Plugins | Few | **Huge ecosystem** |
| In stdlib | ✅ | ❌ |

> "pytest, almost always. The two things that matter most: **fixtures compose** — you build a dependency graph of setup rather than inheriting from a base class, and scope them at function/class/module/session level so expensive setup like a database container happens once. And **parametrize** turns twelve near-identical tests into one with a table, which is where most of the readability win comes from. unittest's advantage is being in the stdlib, which occasionally matters for libraries with a no-dependency policy."

```python
# conftest.py — fixtures here are visible to every test in this directory and below, no import needed
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from testcontainers.postgres import PostgresContainer

@pytest.fixture(scope="session")                     # one container for the whole test run
def engine():
    with PostgresContainer("postgres:17") as pg:
        eng = create_engine(pg.get_connection_url())
        run_migrations(eng)
        yield eng

@pytest.fixture                                      # default scope="function": fresh for every test
def session(engine):
    """Transaction-per-test — rolled back, so tests are isolated and fast."""
    conn = engine.connect(); txn = conn.begin()
    yield Session(bind=conn)                         # code after yield = teardown
    txn.rollback(); conn.close()

@pytest.mark.parametrize("amount,currency,valid", [
    (100, "CHF", True), (0, "CHF", False), (-1, "CHF", False), (100, "XX", False),
])
def test_validation(amount, currency, valid):
    assert is_valid(amount, currency) is valid
```

**Fixture mechanics to state precisely:** a test (or another fixture) asks for a fixture by naming it as a parameter; pytest builds the dependency graph. **Scope** — `function` (default), `class`, `module`, `package`, `session` — decides how often it's created: expensive things (a database container) once per session, mutable things (a transaction) per test. Fixtures in a **`conftest.py`** are available to all tests in that directory tree without importing; nested `conftest.py` files can override them. Code after `yield` is teardown and runs even if the test fails.

**Plugins worth naming:** `pytest-cov`, `pytest-xdist` (parallel), `pytest-asyncio`, `pytest-mock`, `freezegun`, `hypothesis`, `testcontainers`, `respx`/`responses` (HTTP mocking), `pytest-randomly` (**shuffles test order to catch inter-test dependencies** — a great one to mention).

---

## 5. Coverage — the topic time ran out on

**The metrics:** line (weakest) · **branch** (both sides of every conditional) · path (all combinations, combinatorially explosive) · **mutation** (the real measure — does your suite *detect* an introduced bug?).

The trap behind every coverage target is **Goodhart's law**: *when a measure becomes a target, it ceases to be a good measure.* Make "80 % coverage" the goal and people write tests that execute lines without asserting anything.

> 🎯 **"What's the right coverage target?"** — a question with a trap in it:
>
> "I'd resist naming a number as a goal, because coverage is a **useful signal and a terrible target**. 100% line coverage is achievable by a suite with no assertions at all — it proves the code ran, not that it's correct. And chasing a number produces tests for trivial getters while the complex conditional logic stays untested.
>
> What I actually use it for is finding **uncovered branches in code that matters**. I'd set a CI floor — 80% is a reasonable place — mostly as a ratchet to stop coverage silently decaying, and I'd enforce that **new code** is covered rather than demanding a big-bang backfill. I care much more about branch coverage than line coverage, because line coverage hides untested error paths.
>
> If I wanted to know whether the tests are actually good, I'd run **mutation testing** — `mutmut` introduces small changes and checks whether any test fails. Surviving mutants are places where you have coverage but no real verification. That's the honest measure, and it's usually humbling."

```toml
[tool.coverage.report]
fail_under = 80
show_missing = true
exclude_lines = ["pragma: no cover", "if TYPE_CHECKING:", "raise NotImplementedError"]
[tool.coverage.run]
branch = true          # ← branch coverage, not just line
```

### Property-based testing — let the computer find the edge cases

Example-based tests check the cases you thought of. **Property-based tests** state a rule that must hold for *all* inputs, and the library (`hypothesis`) generates hundreds of inputs — including the nasty ones — and **shrinks** any failure to the smallest counterexample.

```python
from hypothesis import given, strategies as st

@given(total=st.integers(min_value=0, max_value=10**12),
       weights=st.lists(st.integers(min_value=1, max_value=1000), min_size=1, max_size=20))
def test_allocation_never_loses_a_rappen(total, weights):
    parts = allocate(total, weights)
    assert sum(parts) == total                     # nothing created or lost
    assert all(p >= 0 for p in parts)
    assert len(parts) == len(weights)
```

Good properties for business code: round-trips (`parse(format(x)) == x`), invariants (money conserved, balances never negative), equivalence with a simple slow version (an oracle — exactly how `kata.py` works), idempotency (`f(f(x)) == f(x)`).

---

## 6. Determinism — tests that give the same answer every time

A test that depends on things outside its control passes on Tuesday and fails on Wednesday. The four usual culprits and their fixes:

| Source of non-determinism | Fix |
|---|---|
| **Time** (`datetime.now()`, "expires in 24 h", month boundaries) | Inject a clock, or freeze it: `freezegun.freeze_time("2026-11-30 23:59")` / `time-machine` |
| **Randomness** (IDs, sampling, shuffles) | Seed it (`random.Random(42)` passed in), or assert on properties rather than exact values |
| **Network** (real HTTP calls) | Fake the boundary (an adapter), mock the transport (`respx`, `responses`), or record-and-replay (`vcrpy`) |
| **Order and shared state** (a test that only passes after another) | Isolate state per test (transaction rollback, fresh fixtures); run with `pytest-randomly` to expose hidden dependencies |

Plus concurrency: tests that `sleep(0.1)` and hope a background task finished. Wait on the condition instead (poll with a timeout, or await the task).

---

## 7. TDD — also on your list

**Red → Green → Refactor.** Write a failing test, write the minimum code to pass it, then improve the design with the test as a safety net.

> "The value I get from TDD isn't primarily correctness — it's **design pressure**. Code that's hard to test is usually code with too many dependencies or unclear responsibilities, and writing the test first surfaces that before you've built on top of it. It also guarantees the test actually fails when the behaviour is absent, which is more than you can say for tests written afterwards.
>
> I'm not dogmatic about it. For a well-understood transformation with clear inputs and outputs, TDD is natural. For exploratory work where I don't yet know the shape of the solution, I'll spike first, then write the tests and refactor. What I do hold to is that the test exists before the PR."

**Related:** BDD (Given/When/Then, Gherkin) as a shared language with non-engineers; the **Arrange-Act-Assert** structure; **FIRST** (Fast, Isolated, Repeatable, Self-validating, Timely).

**Flaky tests deserve a strong opinion:** "A flaky test is worse than no test, because it trains the team to ignore failures. My rule is that a flaky test gets quarantined immediately and fixed or deleted within the sprint. The usual causes are time dependence (fix with `freezegun`), shared state between tests (fix with proper isolation — `pytest-randomly` finds these), and real async races in the code, which are the valuable ones because the test is telling you about a genuine bug."

---

## 8. Self-check

1. Draw the pyramid and justify the shape. What's the trophy's counter-argument?
2. Integration vs E2E — scope, cost, and diagnostic value.
3. What is contract testing and what problem does it solve?
4. Stub vs mock vs fake vs spy. When does each fit?
5. Why does asserting on mock calls make refactoring harder?
6. Where do you `patch`, and why is that the common bug?
7. pytest vs unittest — the two things that actually matter.
8. What does fixture *scope* control? Why transaction-per-test?
9. Why is 100% coverage not a goal? What's a better measure?
10. Line vs branch coverage — why prefer branch?
11. What is TDD's main benefit, in your view?
12. How do you handle a flaky test?
13. What's in a `conftest.py`, and what do fixture scopes control?
14. Write a property-based test for a money allocation function. What does shrinking give you?
15. Name four sources of non-determinism in tests and the fix for each.
16. What is Goodhart's law and how does it apply to coverage?

**Tomorrow: SDLC and methodologies — including Waterfall, which they explicitly noted they never tested.**
