# Week 2 Exam — Answer Key

> Grade honestly. Fluency counts: the feedback word was *"struggled"* — a correct-but-hesitant A1 still means redoing Day 8's rehearsal block.

---

## Section A (35 pts)

### A1 — The GIL (10 pts)

**What:** a mutex in CPython ensuring only one thread executes Python bytecode at a time. **Why:** it makes reference-counting memory management thread-safe without fine-grained locks on every object, and keeps single-threaded code fast and C extensions simple. **Practically:** threads give no speedup for CPU-bound Python code (they interleave, ~5 ms switch interval), but are fine for I/O-bound work because **the GIL is released during blocking I/O**. CPU parallelism → `multiprocessing` or C extensions that release the GIL (numpy).
**3.13:** free-threaded CPython ships as an *experimental, separate build* (PEP 703) — GIL optional, per-object locking, some single-thread overhead. **3.14:** free-threading is officially supported (PEP 779, phase II) — still a separate build, increasingly viable. **3.15** (October 2026) keeps it opt-in and adds a stable ABI for extensions. Say: "the GIL is being removed carefully, not gone."

### A2 — GIL release points (5 pts)

Any three: blocking I/O (sockets, files, `time.sleep`); C extensions that explicitly release it around native number-crunching (numpy, hashlib on large buffers, zlib); every ~5 ms the interpreter forces a drop so other threads can run (`sys.setswitchinterval`).

### A3 — `counter += 1` (5 pts)

Not thread-safe. It compiles to LOAD / ADD / STORE — three-plus bytecode ops; the GIL guarantees each *op* is atomic, not the sequence. If a thread switch lands between LOAD and STORE, two threads both load 5 and both store 6 — a lost update. Fix: `threading.Lock`. (Bonus, and the nuance that impresses: on the GIL build CPython 3.10+ only checks for a switch at calls and loop back-edges, so a bare `counter += 1` loop usually *looks* safe in a test — an implementation detail, not a guarantee. Put a call between the read and the write, run the free-threaded build, or use another implementation, and updates vanish — `week2_python/01_gil_threading_multiprocessing.md` §5.)

### A4 — Threads vs processes vs asyncio (5 pts)

**Decision rule:** CPU-bound → processes (real parallelism, separate GILs). I/O-bound, moderate concurrency or blocking libraries → threads. I/O-bound, high concurrency (thousands of connections) → asyncio, if your stack is async-native.
Scenarios: image/PDF rendering farm → `ProcessPoolExecutor`; calling 20 slow REST APIs with `requests` → threads; a websocket gateway holding 10k connections → asyncio.

### A5 — Start methods (5 pts)

`fork`, `spawn`, `forkserver`. **As of 3.14 the Linux default is `forkserver`** (was `fork`). Why the change: `fork` copies a multithreaded parent's state — locks held by threads that don't exist in the child cause deadlocks; forking a threaded process is fundamentally unsafe. `spawn` (always the macOS/Windows default) starts fresh interpreters — safer, slower, requires picklable arguments; `forkserver` forks from a clean single-threaded server process — safety of spawn, closer to fork's speed.

### A6 — `__main__` guard and Manager (5 pts)

Under `spawn`/`forkserver`, the child **re-imports** the main module to reconstruct state; without the guard the import re-executes the pool creation → recursive process bombs (and an explicit error on modern Python). Costs of `Manager().dict()`: every access is **IPC to a proxy server process** (orders of magnitude slower than a dict), and values are pickled/unpickled on each hop — also meaning mutations of nested mutables don't propagate unless reassigned.

---

## Section B (25 pts)

### B1 — Coroutine vs Task vs Future (5 pts)

Coroutine: the paused-able function object; inert until awaited. Task: a coroutine *scheduled* on the loop — it runs concurrently and can be cancelled. Future: the low-level "result slot" a Task builds on. `for u in urls: await fetch(u)` awaits each before *creating* the next — nothing is scheduled concurrently; you need `gather`/`TaskGroup` to create all tasks first.

### B2 — Two event loops (8 pts)

Legitimate: (1) one loop per **thread** — e.g., embedding async code in a sync web app or GUI by running a loop in a background thread; (2) `asyncio.run()` called at different times creates sequential fresh loops (scripts, tests — pytest-asyncio does this per test); (3) isolating a library's loop from the host application's (or a subprocess/worker with its own loop).
Anti-pattern: two loops in the **same thread** — only one can run; nesting `asyncio.run` inside a running loop raises. Reasoning: the loop *is* the thread's scheduler; two schedulers in one thread cannot both own it.

### B3 — gather vs TaskGroup (4 pts)

`gather`: one exception propagates, **siblings keep running** unless you cancel them; `return_exceptions=True` collects. `TaskGroup` (3.11+): structured concurrency — any failure **cancels all siblings**, waits for them, raises an `ExceptionGroup`. Default to TaskGroup: no orphaned tasks, no leaked exceptions; use gather when you genuinely want independent completion + collected results.

### B4 — CPU-bound in a coroutine (4 pts)

`await loop.run_in_executor(ProcessPoolExecutor(), fn, arg)`. A thread pool (`asyncio.to_thread`) is wrong for *CPU* work: the worker thread still holds the GIL, so it starves the event-loop thread — the loop stays technically responsive but everything is slow. Threads solve *blocking*, processes solve *CPU*.

### B5 — CancelledError (4 pts)

Cancellation is delivered as an exception raised *inside* the task at its await point; if you swallow it, the task never actually cancels — timeouts and TaskGroup teardown silently break. Catch it only to clean up, then re-raise. It inherits from `BaseException` (3.8+) precisely so that `except Exception:` handlers don't accidentally eat cancellation.

---

## Section C (25 pts)

### C1 — Retry decorator (6 pts)

```python
import functools, time

def retry(times=3, delay=0.1, backoff=2):
    def deco(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            d = delay
            for attempt in range(times):
                try:
                    return fn(*args, **kwargs)
                except Exception:
                    if attempt == times - 1: raise
                    time.sleep(d); d *= backoff
        return wrapper
    return deco
```

`functools.wraps` copies `__name__`, `__doc__`, `__module__`, `__qualname__`, `__dict__` and sets `__wrapped__`. Without it: broken introspection/debugging, misleading tracebacks and docs, `help()` shows the wrapper, and `pickle`/some frameworks fail because the qualname doesn't resolve.

### C2 — raise from (5 pts)

`raise X from e` sets `__cause__` (explicit chaining: "this error *is because of* that one" — use when translating exceptions at a boundary, e.g. `PaymentError from TimeoutError`). Bare `raise X` inside an except block sets `__context__` implicitly ("happened while handling"). `raise X from None` suppresses the chain — use when the original is noise for the caller.

### C3 — MRO / C3 (8 pts)

`D.__mro__ = [D, B, C, A, object]`.
Merge: `L(D) = D + merge(L(B), L(C), [B, C])` = `D + merge([B,A,object], [C,A,object], [B,C])` → take **B** (head of first list, appears in no tail) → **C** (A is in the tail of `[C,A,object]`, so A must wait) → **A** → object.
`super()` in `B.method` follows **D's MRO**, not B's parents: the next class *after B in D's linearization* is C. `super()` means "next in the MRO of the instance's class" — that's what makes cooperative multiple inheritance work and why every method in the chain should call `super()`.

### C4 — Slots and hash (3 pts)

`__slots__` is defeated by: any parent class without `__slots__` (the child still gets a `__dict__`), or including `"__dict__"` in slots. Defining `__eq__` sets `__hash__ = None` (unhashable) — because equal objects must hash equal, Python refuses to keep the identity-based hash; restore with an explicit `__hash__`.

### C5 — Attribute lookup (3 pts)

Order for `obj.x`: **data descriptor** on the type (has `__get__` + `__set__`/`__delete__`) → instance `__dict__` → **non-data descriptor** (only `__get__` — functions! that's why you can shadow a method with an instance attribute) → class `__dict__`/MRO plain attributes → `__getattr__` fallback. (`__getattribute__` orchestrates the whole thing.)

---

## Section D (15 pts)

### D1 — Two collectors (5 pts)

Reference counting frees most objects deterministically the instant refs hit zero, but **cannot free reference cycles** (a↔b keeps both counts ≥ 1 forever) — hence the generational cycle collector. It only tracks **container types** (lists, dicts, class instances…) because only containers can *form* cycles; ints and strings can't refer to anything, so tracking them would be pure overhead.

### D2 — Memory-leak debugging (5 pts)

(1) Confirm growth: RSS over time (monitoring, `psutil`). (2) `tracemalloc` — snapshot diffs show *which lines* allocate what's growing. (3) `gc.get_objects()` / `objgraph` — what types are accumulating, and `objgraph.show_backrefs` for who holds them. (4) `memray` for allocator-level flamegraphs (incl. C extensions). Usual suspects: unbounded caches/dicts, module-level accumulation, closures/handlers never unregistered, `lru_cache` on methods holding `self`.

### D3 — The outputs (5 pts)

- `print(f(1), f(2))` → `[1, 2] [1, 2]` — one default list shared across calls **and** both prints show the *same* object (both arguments are evaluated before printing).
- `[g() for g in fns]` → `[2, 2, 2]` — closures capture the *variable* `i`, not its value; all see the final 2.
- `m = [[0]*3]*3` → `[[1,0,0],[1,0,0],[1,0,0]]` — `*3` copies the *reference* to one inner list.
- Script: `a is b` → **True** — both 257s are compiled into the same code object and CPython folds/interns equal constants within it. REPL (separate lines): **False** — each line is compiled separately, so two distinct int objects; the small-int cache (−5…256) doesn't apply to 257. Moral: `is` tests identity; never use it for numbers/strings.

---

## Section E — Live coding

No written key — grade with the 6-point rubric in `week2_python/06_coding_drills.md` §4 (restate, edge cases first, complexity stated, narrated, self-tested, improvements discussed). Reference implementations: E1 = C1 above (add the no-parentheses variant: `def retry(fn=None, *, times=3): if fn is None: return partial(retry, times=times)…`); E2 in `06_coding_drills.md` §2; E3 in `03_decorators_exceptions.md`; E4: `Semaphore(10)` + `TaskGroup`, or a worker-pool over a queue.

## Section F — Generators, context managers, profiling (Bonus)

### F1 — Iterable vs iterator (4 pts)

(1) An **iterable** has `__iter__` and can produce a fresh iterator each time (list, dict, file path…). (1) An **iterator** has `__next__` (raising `StopIteration` at the end) and `__iter__` returning itself; it's **single-use**. (1) The validation pass `all(…)` consumes the generator; the `for` loop then gets an exhausted iterator and processes nothing — no error. (1) Fix: materialise once (`payments = list(payments)`) if it fits in memory, or validate and process in a single pass, or accept a `Sequence` in the type hint so callers can't pass a one-shot iterator.

### F2 — Transaction context manager (3 pts)

```python
from contextlib import contextmanager

@contextmanager
def transaction(conn):
    try:
        yield conn
    except Exception:
        conn.rollback()
        raise
    else:
        conn.commit()
```

(1) Correct shape: setup before `yield`, commit in `else`, rollback + **re-raise** in `except`. (1) An exception in the `with` body is **thrown into the generator at the `yield`**, which is why the `try/except` around `yield` sees it. (1) Returning `True` from `__exit__` **suppresses** the exception — execution continues after the `with` block as if nothing happened (what `contextlib.suppress` does on purpose).

### F3 — Slow endpoint (3 pts)

(1) Low CPU with high latency means the request is **waiting** — database queries (N+1, missing index, locks), downstream calls, an exhausted pool or a blocked event loop. Look at traces, `pg_stat_statements`, pool and loop-lag metrics first; `cProfile` measures CPU time in Python and would show little. (2) CPU-bound: `py-spy top/record` against the running process (no restart — on Python 3.15+ the built-in `python -m profiling.sampling` does the same) or `cProfile` locally, sorted by `cumtime` to find the path and `tottime` for the function doing the work, then `line_profiler` on that function; fix from the top of the ladder (algorithm/data structure before micro-optimisation) and re-measure on the same input.
