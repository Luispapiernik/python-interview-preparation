# Day 13b — Profiling and Performance

> "This endpoint got slow — what do you do?" is one of the most common senior questions, and the weak answer is a list of tricks. The strong answer is a method: **measure, find the one place where the time goes, fix that, measure again.** This session gives you the method, the tools (`timeit`, `cProfile`, `py-spy`, `line_profiler`, `memray`) and an ordered list of fixes, from the ones that give 100× to the ones that give 10 %.

---

## 1. First, which kind of slow?

Before any tool, classify the slowness — each kind has different tools and fixes:

| Symptom | Likely cause | Look with |
|---|---|---|
| CPU at 100 % on one core, latency grows with input size | Python code doing too much work (algorithm, repeated work) | `cProfile`, `py-spy` |
| CPU low, latency high | **Waiting**: database, HTTP calls, locks, disk | tracing (spans), DB `pg_stat_statements`, `py-spy dump` to see where threads wait |
| Latency fine at low load, terrible at high load | queueing: pool exhausted, event loop blocked, GIL contention | metrics (pool wait time, loop lag), load test (`hammer.py`) |
| Memory grows until OOM | retention / leak | `tracemalloc`, `memray` (Day 12) |
| Periodic pauses | GC of huge object graphs, big allocations | `gc.callbacks`, `memray` |

In web services, the honest base rate: most slowness is **waiting** (database round trips, N+1 queries, remote calls), not CPU. Check that before micro-optimising Python.

---

## 2. The tools

### `timeit` — micro-benchmarks

```bash
python -m timeit -s "xs = list(range(10_000)); s = set(xs)" "9_999 in xs"     # ~50 µs
python -m timeit -s "xs = list(range(10_000)); s = set(xs)" "9_999 in s"      # ~20 ns
```

Repeats the statement many times and reports the best — use it to compare two ways of writing the same small thing. `practice/harness/bench.py` does the same across input sizes and fits the growth exponent.

### `cProfile` — where does the time go, per function

```bash
python -m cProfile -s cumtime script.py | head -25
python -m cProfile -o out.prof script.py && python -m pstats out.prof    # interactive: sort cumtime, stats 20
```

```python
import cProfile, pstats
with cProfile.Profile() as pr:                 # 3.8+: context manager
    handle_request(payload)
pstats.Stats(pr).sort_stats("cumulative").print_stats(15)
```

Reading the output:

| Column | Meaning |
|---|---|
| `ncalls` | how many times the function was called (`12/3` = 12 total, 3 non-recursive) |
| `tottime` | time spent **inside** the function itself, excluding functions it called |
| `cumtime` | time including everything it called |

Sort by `cumtime` to find the expensive *path* from the top; sort by `tottime` to find the function doing the actual work. A function with huge `ncalls` and small per-call time is the N+1 signature.

**Caveat:** `cProfile` instruments every call, so it slows the program (often 2×) and exaggerates the cost of many tiny calls. Good for finding the hotspot, not for absolute numbers.

### `py-spy` — sampling profiler for real processes

```bash
py-spy top --pid 4242                      # live "top" of Python functions in a running process
py-spy record -o profile.svg --pid 4242    # flame graph over time
py-spy dump --pid 4242                     # one snapshot of every thread's stack — "where is it stuck?"
py-spy record --gil --idle …               # include GIL waits / idle threads
```

`py-spy` reads the process's memory from outside ~100 times per second: **no code change, no restart, low overhead** — the tool you can run against a production pod (it needs the `SYS_PTRACE` capability in containers). `scalene` is a similar sampling profiler that separates Python time, native time and memory. **Since Python 3.15 there's one in the standard library:** Tachyon, `python -m profiling.sampling` (attach to a PID or run a script), and `cProfile` now lives on as `profiling.tracing` — worth one sentence in an interview as proof you're current.

**Reading a flame graph:** the x-axis is the share of samples (time), **not** a timeline; the y-axis is the call stack. Look for **wide plateaus near the top** — functions that are on the stack for much of the time and are doing the work themselves.

### `line_profiler` — which line inside the hot function

```python
@profile                       # injected by kernprof; no import needed
def reconcile(bank, ledger):
    ...
```

```bash
kernprof -l -v reconcile.py    # per-line hits, time, % of the function
```

Use it after `cProfile`/`py-spy` has told you *which function*; it tells you which line.

### Memory: `tracemalloc` and `memray`

Covered in Day 12 — `tracemalloc` snapshots for "which line allocated it", `memray` for everything including C extensions and flame graphs of allocations.

---

## 3. The optimisation ladder — biggest wins first

| # | Fix | Typical gain | Example |
|---|---|---|---|
| 1 | **Do less I/O** — batch, eliminate N+1, cache | 10–1000× | 500 queries → 2 with `selectinload`; 10 000 single INSERTs → one `COPY` or `executemany` in batches |
| 2 | **Better algorithm / data structure** | 10–1000× | list membership in a loop → `set` (O(n²) → O(n)); nested-loop matching → dict index (P6.1) |
| 3 | **Don't repeat work** | 2–100× | hoist invariant work out of loops; `functools.cache` for pure functions; precompile regexes |
| 4 | **Let C do the loop** | 2–20× | built-ins (`sum`, `sorted`, `min`, `str.join`, `collections.Counter`), comprehensions over manual `append` loops |
| 5 | **Vectorise** | 10–100× on numeric data | NumPy/pandas/polars operate on whole arrays in C |
| 6 | **Concurrency** | ≈ N× for waiting | threads/asyncio for I/O, processes (or the free-threaded build) for CPU (Days 8–9) |
| 7 | **Compile the hot path** | 2–50× | Cython, mypyc, Rust via PyO3, or run on PyPy |

**Always measure the before and after with the same input** — and stop when it's fast enough for the requirement. Optimisation has a maintenance cost.

### Python-specific facts that show up in profiles

- `x in list` is O(n); `x in set`/`dict` is O(1) on average.
- `list.insert(0, x)` and `list.pop(0)` are O(n) — use `collections.deque`.
- Building a string with `s += piece` in a loop can be quadratic — collect pieces in a list and `"".join(pieces)`.
- Function calls and attribute lookups have real overhead in tight loops (a call costs tens of nanoseconds); local variables are faster than globals. Only matters inside loops running millions of times — and the 3.11+ specialising interpreter has narrowed the gap.
- Raising and catching an exception is cheap when it's rare and expensive when it's the normal path.
- Logging calls that format strings eagerly (`log.debug(f"…{big_obj}")`) do the formatting even when DEBUG is off — use `log.debug("… %s", big_obj)`.
- `copy.deepcopy`, `json.dumps` of large objects, and Pydantic validation of large payloads are frequent surprise hotspots.

---

## 4. Worked example

A reconciliation step takes 40 seconds on 50 000 bank lines.

```text
$ python -m cProfile -s tottime recon.py
   ncalls  tottime  percall  cumtime  filename:lineno(function)
        1   38.912   38.912   39.880  recon.py:12(match)
 50000000    0.950    0.000    0.950  {built-in method builtins.abs}
```

Reading it: almost all the time is `tottime` **inside** `match`, and `abs` was called 50 million times — 50 000 × 1 000: a nested loop comparing every bank line with every ledger entry. The fix is the algorithm (rung 2), not micro-tuning: index the ledger by `(amount, reference)` in a dict and look up candidates — 40 s → ~0.1 s. Then re-run the profile to find the *next* hotspot, because there always is one.

---

## 5. Performance in production

- **Latency percentiles, not averages** (tooling, Day 11): a p99 regression hides inside a stable mean.
- **Continuous profiling** (Pyroscope, Datadog, Grafana) runs a sampler like py-spy on every instance all the time, so you can compare flame graphs before and after a deploy.
- **Tracing** (OpenTelemetry) answers "which hop is slow" across services and the database; profiling answers "which code inside this process".
- **Load tests** (P9.1) find the point where latency bends — usually a pool, a lock or the database, not Python's speed.

---

## 6. 🎯 Interview answer

**Q: "An endpoint got slow. How do you find and fix the problem?"**

> "First I find out what kind of slow it is. If CPU is low, it's waiting — so I look at traces and the database first: N+1 queries, a missing index, a slow downstream call, or a pool that's exhausted. That's the most common case in web services.
>
> If it's CPU in Python, I profile instead of guessing: `py-spy` against the running process if it's in production, since it needs no code change; `cProfile` locally to rank functions by cumulative and own time; then `line_profiler` on the hot function. Typically one function dominates.
>
> Then I fix from the top of the ladder: less I/O first, then a better algorithm or data structure — a nested loop becoming a dict lookup is the classic — then avoiding repeated work, then pushing loops into C via built-ins or NumPy, and only then concurrency or compiled code. I measure before and after on the same input and stop when we meet the requirement."

---

## 7. Drill

1. Profile `practice/harness/katas` brute-force `recon_match` on n = 2 000 with `cProfile`; identify the hotspot from `tottime` and `ncalls`; write the dict-index version and compare with `bench.py`.
2. Run a script with a deliberate `time.sleep` in one function and a CPU loop in another under `py-spy record`; read the flame graph and explain why the sleep is invisible unless you pass `--idle`.
3. Use `line_profiler` on a function that builds a string with `+=` in a loop; switch to `"".join` and compare.
4. Measure `x in list` vs `x in set` with `timeit` at 10³, 10⁵, 10⁶ elements.

---

## 8. Self-check

1. Which question do you ask before opening a profiler, and why?
2. `tottime` vs `cumtime` — what does each tell you?
3. Why does `cProfile` exaggerate the cost of tiny functions?
4. What makes `py-spy` suitable for production, and what does it need in a container?
5. How do you read a flame graph — what does the width mean?
6. Order the optimisation ladder and give one example per rung.
7. Name three Python operations that are unexpectedly O(n).

```quiz
Q: A profile shows `match()` with `tottime` 38.9 s and `abs()` called 50,000,000 times for 50,000 input lines. What is the most likely fix?
- [ ] Replace `abs()` with a faster custom function
- [x] Replace the nested loop with an index (dict) so each line looks up its candidates instead of scanning everything
- [ ] Run `match()` in 8 threads
> 50 million calls for 50 thousand lines means ~1,000 comparisons per line: an O(n·m) nested loop. The algorithm is the problem; micro-optimising `abs` or threading CPU-bound Python (GIL) won't fix it.
```

```quiz
Q: CPU usage is 5 % but p99 latency of an endpoint tripled after a deploy. Where do you look first?
- [ ] `cProfile` of the request handler
- [x] Traces and database statistics — the request is waiting (queries, downstream calls, pool), not computing
- [ ] Rewrite the hot loop in Cython
> Low CPU with high latency means time is spent waiting. Profilers of Python CPU time won't show it; traces, `pg_stat_statements` and pool metrics will.
```
