# U2 · Python Core — Practice

> Your feedback said the Python internals answers were the weakest part. Reading fixes vocabulary; this unit fixes conviction. You'll measure the GIL instead of reciting it, block an event loop and watch latency explode, and hunt three memory leaks you planted yourself. When an interviewer asks "threads or asyncio?", you'll answer with your own table.

| | |
|---|---|
| **Chapters** | `week2_python/01_gil_threading_multiprocessing.md` … `06_coding_drills.md`, plus `python_concurrency.md`, `python_memory_management.md`, `python_metaclass_and_lazy_evaluation.md`, `python_typing_modern_features.md` |
| **Exam** | `exams/EXAM_week2.md` |
| **Practice day** | P2.1 Three acquirer clients, P2.2 Webhook dispatcher, P2.3 Leak hunt (short on time: P2.1 + P2.3) |
| **Feeds pypay** | ADR-010 (sync vs async API), the acquirer client, the webhook dispatcher (P6) |
| **Setup** | Standard library + `httpx` for the async client. `flaky_server.py` plays every dependency. If you have a free-threaded build (`python3.13t`/`3.14t`), use it in D2.1 as a bonus |

---

## Drills

### D2.1 — The GIL, measured
- **After:** `week2_python/01_gil_threading_multiprocessing.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `bench.py` or a timing script
- **Question:** How much faster does CPU-bound work get with 1, 2, 4, 8 threads vs processes?
- **Predict:** the speed-up curve for both, on your machine's core count.

**Do**

1. Two CPU tasks: `hashlib.sha256(blob).digest()` on a 50 MB `blob`, and a pure-Python loop (sum of squares to 2·10⁶). Run 16 of each with `ThreadPoolExecutor` and `ProcessPoolExecutor` at 1/2/4/8 workers.
2. Note the difference between the two tasks under threads — then find the sentence in the `hashlib` docs that explains it.

**Record:** wall time per configuration; speed-up vs 1 worker.

**Say it:** "Pure-Python CPU work doesn't speed up with threads under the GIL — I got about 1× — but hashlib releases the GIL while hashing large buffers, so the same pool scaled to ~N×. Processes scale for both, minus pickling and start-up costs."

### D2.2 — I/O-bound: where threads stop helping
- **After:** `week2_python/01_gil_threading_multiprocessing.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `flaky_server.py`
- **Question:** For 500 calls to a 100 ms dependency, what pool size is right?
- **Predict:** total time at pool sizes 1, 8, 32, 128, and what happens when the dependency's capacity is 20.

**Do**

1. `python harness/flaky_server.py --port 8099 --latency-ms 100 &` — time 500 calls at each pool size.
2. Restart with `--capacity 20` and repeat — count 503s.

**Record:** time and 503 count per pool size.

**Say it:** "Threads are fine for I/O — the GIL is released while waiting — and time drops roughly linearly until the dependency's capacity. Past that I only buy errors. Concurrency must be sized to the downstream, not to my machine."

### D2.3 — chunksize: the overhead you can see
- **After:** `week2_python/01_gil_threading_multiprocessing.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `multiprocessing.Pool`
- **Question:** Why is `pool.imap(f, range(1_000_000))` slower than a plain loop for a tiny `f`?
- **Predict:** time for chunksize 1, 100, 10 000 and a sequential loop.

**Do:** `f = lambda`-free top-level function returning `x * x`; time `list(pool.imap(f, data, chunksize=c))` for each c with 4 processes; then `pool.map` (which computes its own chunksize). Compare with the hub's chunksize simulator.

**Record:** the four times.

**Say it:** "Every task crosses a process boundary as a pickle through a pipe. With chunksize 1 that overhead dominates tiny tasks — `imap` defaults to 1, `map` batches automatically. I batch, or I don't use processes for tiny work."

### D2.4 — Block the event loop on purpose
- **After:** `week2_python/02_asyncio.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `hammer.py`
- **Question:** What happens to everyone else's latency when one handler calls `time.sleep(0.2)` inside `async def`?
- **Predict:** p99 for 200 requests at -c 20 when 1 request in 10 blocks for 200 ms.

**Do**

1. A minimal asyncio HTTP server (`asyncio.start_server`, or FastAPI with an `async def` route) where `/fast` returns immediately and `/slow` does `time.sleep(0.2)`.
2. Hammer `/fast` while a second hammer hits `/slow` at 5 rps. Run with `PYTHONASYNCIODEBUG=1` and read the "Executing … took" warnings.
3. Fix A: `await asyncio.sleep`. Fix B: `await asyncio.to_thread(time.sleep, 0.2)`. Measure both.

**Record:** `/fast` p50/p99 before and after each fix.

**Say it:** "One blocking call in a coroutine freezes the whole loop — every connection waits. I measured `/fast` p99 going from ~1 ms to ~N ms. Blocking libraries go to a thread with `to_thread`, and debug mode tells you who's guilty."

### D2.5 — Timeouts, cancellation, and bounded concurrency
- **After:** `week2_python/02_asyncio.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `fault_proxy.py --blackhole`, `flaky_server.py --capacity`
- **Question:** How do you stop 10 000 coroutines from either hanging forever or flattening a dependency?
- **Predict:** what `asyncio.gather` of 2 000 requests does against a dependency with capacity 50; how long a request to a blackholed proxy takes without a timeout.

**Do**

1. `gather` 2 000 `httpx.AsyncClient` requests to `flaky_server --capacity 50 --latency-ms 50` — count 503s. Add an `asyncio.Semaphore(40)` — count again.
2. Point at `fault_proxy --blackhole`; wrap each call in `async with asyncio.timeout(1)`.
3. Use a `TaskGroup` where one task raises — print `len(asyncio.all_tasks())` afterwards to show nothing leaked.

**Record:** 503s without/with semaphore; time to fail with/without timeout.

**Say it:** "Coroutines are cheap, so the danger is the opposite of threads: unbounded fan-out. I bound it with a semaphore sized to the dependency, put a deadline on every await that touches the network, and use TaskGroup so a failure cancels siblings instead of orphaning them."

### D2.6 — A retry decorator that doesn't lie
- **After:** `week2_python/03_decorators_exceptions.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `flaky_server.py --fail-first`
- **Question:** What goes wrong in the "obvious" retry decorator?
- **Predict:** which of these your first version gets wrong: name/docstring lost, retries `KeyboardInterrupt`, retries a 400, swallows the original traceback.

**Do**

1. Write `@retry(times=3)` naively (no `functools.wraps`, `except BaseException`, no backoff). Write five tests that expose each flaw — including Ctrl+C during the retry sleep.
2. Fix: `wraps`, `retry_on=(ConnectionError, TimeoutError)`, backoff with jitter, `raise … from last_exc`, works on `async def` too (`inspect.iscoroutinefunction`).
3. Against `flaky_server --fail-first 2`: the call succeeds on the third attempt — log the attempt count.

**Record:** tests failing on v1 vs v2.

**Say it:** "A decorator replaces the function, so without `functools.wraps` you lose its identity. A retry must name what it retries — retrying `BaseException` retries Ctrl+C — and it must keep the cause chain so the logs show the real failure."

### D2.7 — Cooperative super() and the mixin that breaks it
- **After:** `week2_python/04_oop_mro.md`
- **Time:** 35 min · **Type:** failure-first · **Tools:** Python REPL, the hub's C3 simulator
- **Question:** Why does one missing `super().__init__()` silently skip another class's initializer?
- **Predict:** the MRO of `class Handler(LoggingMixin, MetricsMixin, Base)` and which `__init__`s run if `LoggingMixin` forgets `super()`.

**Do**

1. Build the hierarchy with prints in each `__init__`; break and fix `LoggingMixin`.
2. Add `__init_subclass__` to `Base` to auto-register handlers by a `kind=` class keyword; list the registry.
3. Try `class Bad(MetricsMixin, LoggingMixin, Handler)` — read the TypeError and explain it with C3.

**Record:** MRO printed; which initializers ran in each case.

**Say it:** "`super()` means 'next in the MRO of the instance's class', not 'my parent'. Every cooperative class must call it, or the chain stops. `__init_subclass__` gives registry behaviour without a metaclass."

### D2.8 — Measure memory: slots, generators, and a leak
- **After:** `week2_python/05_internals_memory.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `bench.py --mem`, `tracemalloc`
- **Question:** Where does memory go in a Python service, and how do you prove a leak?
- **Predict:** bytes per object for 1 000 000 instances of a 4-field class with and without `__slots__`; peak for `sum([x*x for x in range(n)])` vs the generator version.

**Do**

1. `bench.py --mem` the class variants and the list vs generator.
2. Write a `PaymentService` with `@functools.lru_cache(maxsize=None)` on a method; create 10 000 services, call the method once on each, discard them; `tracemalloc` snapshot diff and `gc.get_referrers` — find what keeps them alive. (Then try the default `maxsize=128`: bounded, but still holds 128 instances.)

**Record:** bytes/object for each variant; the top 3 lines of the snapshot diff.

**Say it:** "`__slots__` removes the per-instance dict — about N bytes less per object in my test. `lru_cache` on a method caches `self` in its keys, so instances never die; I found it with a tracemalloc diff, not by guessing."

### D2.9 — Make the type checker catch a money bug
- **After:** `python_typing_modern_features.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `mypy --strict` or `pyright`
- **Question:** Which real bugs can types catch that tests missed?
- **Predict:** whether `mypy --strict` flags passing a `merchant_id: int` where a `payment_id: int` is expected.

**Do**

1. Write `capture(payment_id: int, amount_minor: int)` and call it with arguments swapped. Run mypy.
2. Introduce `PaymentId = NewType("PaymentId", int)`, `MerchantId`, `MinorUnits`; and a `Literal["CHF", "EUR"]` currency. Re-run.
3. Add a `Protocol` `AcquirerPort` and a fake that's missing a method — where does the error appear?

**Record:** errors found by mypy before vs after.

**Say it:** "Plain ints are interchangeable, so the swap passed every test. NewType makes them distinct at zero runtime cost, and a Protocol lets the checker verify my fakes match the real port."

### D2.10 — One-shot iterators and guaranteed cleanup
- **After:** `week2_python/07_iterators_generators_context.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `tracemalloc`, `sqlite3`
- **Question:** When does a generator silently break a function, and how do you guarantee cleanup?
- **Predict:** peak memory of summing CHF amounts from `datagen.py money` (1 M rows) with a list vs a generator pipeline.

**Do**

1. Write `validate_then_process(payments)` that iterates twice; call it with a list, then a generator — observe it process nothing the second time. Fix it two ways.
2. Build `read → filter → sum` as generators over `amounts.csv`; compare peak memory with `tracemalloc` against the list version.
3. Write `transaction()` with `@contextmanager` on `sqlite3`; prove the rollback by raising inside the `with`; then make a class-based version whose `__exit__` returns `True` and watch the exception disappear.

**Record:** peak memory both ways; what the double-iteration bug printed; the swallowed exception.

**Say it:** "A generator is single-use — validating and then processing the same generator processes nothing, silently. For cleanup I use context managers: setup before the yield, cleanup after, and I never return True from `__exit__` unless suppression is the point."

### D2.11 — Profile before you optimise
- **After:** `week2_python/08_profiling_performance.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `cProfile`, `py-spy`, `bench.py`
- **Question:** Can you find the one hotspot in a slow script from the profile alone?
- **Predict:** which function dominates `tottime` in a naive reconciliation of `datagen.py recon --n 5000`.

**Do**

1. Write the nested-loop matcher (bank lines × ledger entries). Run `python -m cProfile -s tottime match.py | head -15`; identify the hotspot from `tottime` and `ncalls`.
2. Run it again under `py-spy record -o profile.svg -- python match.py` and read the flame graph.
3. Fix the algorithm (dict index), re-profile, and compare both versions with `bench.py` across sizes.

**Record:** top 3 lines of the profile before/after; the growth exponent before/after.

**Say it:** "I profile instead of guessing: cProfile ranked `match` first with 25 million calls to the comparison — an O(n·m) loop. A dict index made it O(n) and N× faster; then I re-profiled to find the next hotspot."

---

## Practice day

### P2.1 — Three acquirer clients: sync, threads, asyncio
- **Type:** strategy comparison · **Time:** 150 min · **Tools:** `flaky_server.py`, `fault_proxy.py`
- **Question:** "Would you use threads or asyncio for this service? Why?"
- **Hypothesis to write first:** throughput and p99 of each model for 2 000 authorizations against an 80 ± 40 ms acquirer; which one breaks first when the acquirer hangs.

**Build.** `authorize_batch(payments)` three ways: sequential `httpx.Client`, `ThreadPoolExecutor` + `httpx.Client` (one per thread or shared — decide), `asyncio` + `httpx.AsyncClient` with a semaphore. Same timeouts, same retry policy (reuse P0.2's).

**Break it.** Each client against:
```bash
python harness/flaky_server.py --port 8099 --latency-ms 80 --jitter-ms 40 --error-rate 0.02
python harness/flaky_server.py --port 8099 --latency-ms 80 --capacity 30         # overload
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --blackhole  # hung acquirer
```

**Decisions you make live**

1. Concurrency limit for each model and how you chose it (D2.2).
2. Client sharing: one connection pool for all threads or one per thread?
3. Memory and complexity: measure peak memory (`tracemalloc`) and count lines of code — the "cost of async" is real.
4. What pypay's API should be (ADR-010): sync endpoints in a threadpool or async all the way — given that psycopg 3 supports both.

**Done when**

- [ ] Table: model × scenario → throughput, p99, errors, peak memory, LOC
- [ ] One paragraph: "I'd choose … because …, and I'd change my mind if …"
- [ ] `evidence.py check` passes

**Feeds the lab:** ADR-010 with this table.

### P2.2 — The webhook dispatcher: one slow merchant must not hurt the rest
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** several `flaky_server.py` instances, `chaos.py`
- **Question:** "Design a webhook delivery system. What happens when one merchant's endpoint is down?"
- **Hypothesis to write first:** p99 delivery latency for healthy merchants when 1 of 10 merchants is blackholed, with a single shared worker pool.

**Build the wrong way.** A dispatcher reading 10 000 events (`datagen.py events`) and POSTing each to its merchant (10 merchants → 10 `flaky_server` ports, 8100–8109), with one shared `ThreadPoolExecutor(20)`, 30 s timeout, HMAC-SHA256 signature header.

**Break it.**
```bash
for p in $(seq 8100 8109); do python harness/flaky_server.py --port $p --latency-ms 30 & done
python harness/fault_proxy.py --listen 18105 --target 127.0.0.1:8105 --blackhole &   # merchant 5 hangs
python harness/chaos.py set http://127.0.0.1:8103 '{"error_rate": 0.5}' --after 20 --duration 60
```
Measure per-merchant delivery latency and throughput; watch the pool fill with threads stuck on merchant 5.

**Decisions you make live**

1. Isolation: per-merchant queues / bulkheads, per-merchant concurrency caps, or a circuit breaker per endpoint?
2. Timeouts and retry schedule (1 m, 5 m, 30 m … ?), max attempts, dead-letter after N.
3. Ordering guarantees per merchant: needed or not?
4. Graceful shutdown on SIGTERM: finish in-flight, persist the rest, never lose an event.
5. Where retries are scheduled: in memory, in Postgres (`next_attempt_at`), or broker delays (ADR-008).

**Fix and re-measure.** Healthy merchants' p99 must stay near their normal latency while merchant 5 hangs. Send SIGTERM mid-run and prove nothing was lost (count received on all servers via `/stats` vs events produced).

**Done when**

- [ ] Healthy-merchant p99 before/after isolation
- [ ] SIGTERM test: delivered + pending == produced
- [ ] Signature verified on the receiving side (`/received` shows the header; check it in a test)
- [ ] `evidence.py check` passes

**Feeds the lab:** proof P6 and ADR-008.

### P2.3 — Leak hunt in a long-running consumer
- **Type:** failure-first · **Time:** 120 min · **Tools:** `datagen.py events`, `tracemalloc`, `bench.py --mem`
- **Question:** "Your worker's memory grows until it's OOM-killed every few hours. How do you find it?"
- **Hypothesis to write first:** which of three planted leaks grows fastest per million events.

**Build the wrong way.** A consumer reading `events.jsonl` (`datagen.py events --n 1000000`) that applies credits/debits and dedupes by `event_id`, with three leaks you write on purpose: an unbounded `seen` set, an `lru_cache(maxsize=None)` on a method that takes a large payload, and a list where you append every caught exception (with its traceback and frames) "for later reporting".

**Break it.** Process 1 M events; every 100 000, take a `tracemalloc` snapshot and print the top 5 growth lines; record RSS (`resource.getrusage`).

**Decisions you make live**

1. For dedupe: bounded LRU of recent ids (what's the risk?), sequence numbers per account (the datagen events carry `seq`), or a database inbox table with a unique key?
2. What to store about errors: the message and a counter, not the traceback.
3. How you'd catch this in production: memory metric + alert, `tracemalloc` on demand, or restarts as a mitigation (and why that's not a fix).

**Fix and re-measure.** Same 1 M events: flat memory and the final balances equal `expected.json`.

**Done when**

- [ ] Memory per 100 k events, before and after, for each leak
- [ ] Final balances match `expected.json` (correctness kept while fixing memory)
- [ ] `evidence.py check` passes

**Feeds the lab:** the inbox table decision for proof P3 (duplicate and out-of-order events).

---

## Exam gate

- [ ] D2.1, D2.4 and D2.8 done (the exam leans on them)
- [ ] P2.1 and one other project pass `evidence.py check`
- [ ] Your "threads or asyncio" answer recorded in the interview simulator, citing P2.1's numbers
- [ ] Then: `exams/EXAM_week2.md`
