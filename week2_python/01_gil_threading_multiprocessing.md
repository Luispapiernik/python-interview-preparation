# Day 8 — GIL, Threading, Multiprocessing

> **The feedback said:** *"The candidate struggled a bit when explaining about multi-threading."*
>
> **Read that sentence carefully.** It doesn't say you didn't know it. It says you struggled to *explain* it. Your own `python_concurrency.md` covers the GIL in more depth than most interviewers have. **This is a delivery problem, not a knowledge problem** — and the fix is completely different. You don't need to read more. You need a rehearsed 60-second structure and a rehearsed answer to every follow-up.
>
> Today is therefore mostly **rehearsal**, not reading.

---

## 1. Why people fumble this question

The GIL question is a trap because there are three separate things to say and candidates blend them into mush:

1. **What the GIL is** (a mutex)
2. **Why it exists** (memory safety for refcounting)
3. **What it means for you** (threads for I/O, processes for CPU)

The fumble happens when you start with #3, backtrack to #1, remember a caveat about #2, and end up mid-sentence about `sys.setswitchinterval`. **Say them in order. One sentence each. Then stop and let them ask.**

---

## 2. The canonical answer — memorise this shape

**Q: "Can you explain the GIL?"**

> "The GIL is a **mutex in CPython that allows only one thread to execute Python bytecode at a time**, even on a multi-core machine.
>
> It exists because **CPython's memory management uses reference counting, and refcount updates aren't atomic.** Without a global lock, two threads incrementing the same object's refcount could interleave and lose an update — which means either a premature free and a segfault, or a leak. The alternative would be a fine-grained lock per object, which was tried and made single-threaded code substantially slower because almost every operation touches a refcount.
>
> **The practical consequence:** threads give you no speedup for CPU-bound work — you get concurrency, not parallelism, and you pay context-switching overhead on top. But **the GIL is released during blocking I/O** — socket reads, file operations, `time.sleep` — and by C extensions that opt out, like NumPy on large array operations. So for I/O-bound work, threads scale nearly linearly with the number of blocked operations.
>
> **So the rule is: threads for I/O-bound, processes for CPU-bound.** `multiprocessing` sidesteps the GIL entirely by giving each process its own interpreter and memory space — you pay for that in IPC serialisation cost and memory.
>
> Worth adding that this is actively changing: **PEP 703 shipped a free-threaded build in 3.13 as experimental**, and **PEP 779 moved it to officially supported in 3.14** — no longer experimental, though still not the default build — and 3.15 (October 2026) keeps it that way, adding a stable ABI (`abi3t`) so C extensions can ship one wheel for it. It replaces the single global lock with biased reference counting, deferred refcounting for immortal objects, and per-object locks. The single-threaded penalty has come down to roughly 5–10%, and the C extension ecosystem is mid-migration. So the GIL isn't a permanent property of Python — it's an implementation trade-off that's currently being unwound."

**That's 60 seconds.** It has a clear structure, it ends on a forward-looking note, and it invites exactly the follow-ups you've prepared for.

---

## 3. Every follow-up, with a one-line answer

Drill these until they're reflexive. **The interviewer's judgement of "struggled" comes from hesitation on these, not from the main answer.**

| Question | Answer |
|---|---|
| **Is the GIL a Python problem or a CPython problem?** | CPython. It's an implementation detail. Jython and IronPython have no GIL; PyPy has one; the free-threaded CPython build doesn't. **The language spec never mentions it.** |
| **Why not just remove it?** | Tried repeatedly. Fine-grained locking makes single-threaded code slower because nearly every operation touches a refcount, and it breaks the C API contract that thousands of extensions rely on. PEP 703 solves both — biased refcounting plus deferred refcounting for immortal objects — at the cost of a long ecosystem migration. |
| **When is the GIL released?** | (1) Blocking I/O — sockets, files, `time.sleep`. (2) C extensions that explicitly call `Py_BEGIN_ALLOW_THREADS` — NumPy, `hashlib`, compression libraries. (3) Periodically, every `sys.getswitchinterval()` — default 5 ms — to allow pre-emption. |
| **Does the GIL make my code thread-safe?** | **No — and this is the most important nuance.** It guarantees one thread runs bytecode at a time; it does *not* make multi-bytecode operations atomic. `counter += 1` is LOAD, ADD, STORE — a switch between them loses the update. Modern CPython happens to switch rarely at that exact point, so naive tests often pass — which is worse, not better (§5). You still need locks. |
| **What *is* atomic then?** | Single bytecode operations, roughly: `list.append`, `dict[k] = v`, `x = y`. **Don't rely on this** — it's a CPython implementation detail, not a guarantee, and it changed with the adaptive specialising interpreter. Use a `Lock`. |
| **Threads vs processes vs asyncio — how do you choose?** | I/O-bound with a moderate number of connections → threads (simple, blocking libraries work). I/O-bound with thousands of connections → asyncio (no per-connection stack, cheaper context switches). CPU-bound → processes. Mixed → asyncio with a `ProcessPoolExecutor` for the CPU parts. |
| **What's the cost of multiprocessing?** | Process spawn (~10–100 ms), memory duplication, and **everything crossing the boundary must be picklable and is serialised**. If the payload is large, IPC cost can exceed the parallelism gain. `fork` on Linux is copy-on-write so it's cheaper initially, but **`fork` is unsafe with threads** — and as of **Python 3.14 the Linux default changed from `fork` to `forkserver`** for exactly that reason. |
| **What's a GIL convoy effect?** | A CPU-bound thread repeatedly reacquires the GIL before an I/O-bound thread can respond to its completed I/O, so the I/O thread starves. Beazley demonstrated this — an I/O thread can get *slower* when a CPU thread is added. Mitigated by the 3.2 GIL rewrite but not eliminated. |
| **How does `concurrent.futures` fit in?** | Unified API over both: `ThreadPoolExecutor` and `ProcessPoolExecutor` share the same interface, so switching between them is a one-line change. That's the practical entry point — I reach for it before raw `threading`. |
| **What about GIL and `asyncio`?** | asyncio is single-threaded cooperative multitasking. The GIL is irrelevant to it — there's only one thread. That's why a single blocking call in a coroutine stalls the entire event loop. |

---

## 4. The three numbers that make the answer concrete

Run this. **Having measured it yourself changes how you talk about it** — you'll say "I've measured this" instead of "I believe."

```python
"""GIL demonstration. Run with: python gil_demo.py"""
import time, threading, multiprocessing
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor

def cpu_bound(n=8_000_000):
    """Pure computation — holds the GIL."""
    total = 0
    for i in range(n):
        total += i * i
    return total

def io_bound(_=None):
    """Blocking I/O — releases the GIL."""
    time.sleep(0.5)
    return 1

def timeit(label, fn):
    t0 = time.perf_counter()
    fn()
    print(f"{label:<38} {time.perf_counter() - t0:6.2f}s")

if __name__ == "__main__":
    N = 4
    print(f"CPU cores: {multiprocessing.cpu_count()}\n")

    print("--- CPU-BOUND (4 tasks) ---")
    timeit("sequential", lambda: [cpu_bound() for _ in range(N)])
    timeit("threads   (GIL blocks parallelism)",
           lambda: list(ThreadPoolExecutor(N).map(lambda _: cpu_bound(), range(N))))
    timeit("processes (true parallelism)",
           lambda: list(ProcessPoolExecutor(N).map(cpu_bound, [8_000_000]*N)))

    print("\n--- I/O-BOUND (4 tasks × 0.5s) ---")
    timeit("sequential", lambda: [io_bound() for _ in range(N)])
    timeit("threads   (GIL released on I/O)",
           lambda: list(ThreadPoolExecutor(N).map(io_bound, range(N))))
```

**Expected shape of the result:**

```
--- CPU-BOUND (4 tasks) ---
sequential                              ~4.0s
threads   (GIL blocks parallelism)      ~4.1s   ← no gain, slight overhead
processes (true parallelism)            ~1.1s   ← ~4× on 4 cores

--- I/O-BOUND (4 tasks × 0.5s) ---
sequential                              ~2.0s
threads   (GIL released on I/O)         ~0.5s   ← ~4×
```

> 🎯 **Now you can say:** "On my machine, four CPU-bound tasks take about four seconds sequentially and about the same with four threads — no gain at all, plus context-switch overhead. With four processes it drops to just over one second. Flip to I/O-bound and threads give you the full 4× because the GIL is released during the blocking call. That contrast is the entire practical story."

**Concrete numbers are the single fastest way to sound like you've done this rather than read about it.**

---

## 5. Race conditions — prove the GIL doesn't save you

```python
import threading

counter = 0
def noop():                     # stands in for anything: a log call, a property, a dict lookup with __hash__
    pass

def increment_unsafe():
    global counter
    for _ in range(200_000):
        value = counter         # read
        noop()                  # ← a thread switch can happen here
        counter = value + 1     # write back a stale value

threads = [threading.Thread(target=increment_unsafe) for _ in range(4)]
[t.start() for t in threads]; [t.join() for t in threads]
print(f"unsafe: {counter:,} (expected 800,000)")      # e.g. 489,986 — hundreds of thousands lost

counter = 0
lock = threading.Lock()
def increment_safe():
    global counter
    for _ in range(200_000):
        with lock:              # read-modify-write is now one critical section
            value = counter
            noop()
            counter = value + 1

threads = [threading.Thread(target=increment_safe) for _ in range(4)]
[t.start() for t in threads]; [t.join() for t in threads]
print(f"locked: {counter:,}")                          # exactly 800,000
```

**A subtlety worth knowing — and saying.** If you run the textbook version (`counter += 1` alone in the loop) on CPython 3.10 or later, it will very likely print the exact expected total. That isn't safety; it's an implementation detail: the interpreter only checks whether to switch threads at certain points — function calls and loop back-edges — not between the `LOAD` and the `STORE` of `+=`. Add any call between the read and the write (above), run on the free-threaded build, or move to another Python implementation, and updates vanish. **"It passed my test" is not evidence of thread safety; a lock (or no shared state) is.**

Inspect the bytecode to see why the operation isn't atomic — a good thing to be able to do live:

```python
import dis
dis.dis(compile("counter += 1", "<s>", "exec"))
# LOAD_NAME counter · LOAD_CONST 1 · BINARY_OP (+=) · STORE_NAME counter — four steps, not one
```

### Synchronisation primitives — know when each applies

| Primitive | Use |
|---|---|
| `Lock` | Mutual exclusion. Not reentrant — **acquiring twice in one thread deadlocks.** |
| `RLock` | Reentrant; same thread can acquire repeatedly. For recursive code or nested methods. |
| `Semaphore(n)` | Allow at most n concurrent holders — rate limiting, connection pools. |
| `Event` | One-to-many signal: "the thing happened." |
| `Condition` | Wait for a predicate to become true; producer/consumer. |
| `Barrier(n)` | Block until n threads arrive. |
| `queue.Queue` | **Thread-safe by design. Prefer this to shared state + locks.** |

> **The design point worth making:** "My default isn't a lock, it's a `queue.Queue`. Shared mutable state guarded by locks is where deadlocks and race conditions come from. Passing messages between threads eliminates the class of bug rather than managing it."

**Deadlock** — the four Coffman conditions: mutual exclusion, hold-and-wait, no pre-emption, circular wait. Break any one. **The practical fix: always acquire locks in a globally consistent order**, and use `acquire(timeout=...)` so a deadlock surfaces as an error rather than a hang.

---

## 6. Multiprocessing specifics

### Start methods — the 3.14 change is worth knowing

| Method | Behaviour | Notes |
|---|---|---|
| `fork` | Clones the parent process (copy-on-write) | Fast; **unsafe with threads** — a lock held by another thread at fork time stays locked forever in the child, because that thread doesn't exist there. Deadlock. |
| `spawn` | Fresh interpreter, re-imports `__main__` | Slowest, safest. **Default on macOS and Windows.** |
| `forkserver` | Spawns one clean single-threaded server process up front, then forks *that* for each worker | Middle ground: safe like spawn, fast like fork. **Became the Linux default in Python 3.14** (was `fork`). POSIX only. |

> **This is a great "do you keep current?" answer.** Python 3.12 started emitting a `DeprecationWarning` for `fork` in multi-threaded processes; 3.14 changed the POSIX default to `forkserver` for `multiprocessing` and `ProcessPoolExecutor`. If you depended on `fork` semantics — e.g. inheriting a large read-only object via copy-on-write without pickling it — you now have to ask for it explicitly with `mp.get_context("fork")`, and that code will break silently on upgrade if you don't.

### Pools: `map`, `imap` and chunksize — where the IPC cost hides

Every task sent to a process pool is pickled, written to a pipe, unpickled in the worker, and its result travels back the same way. For a task that takes 1 µs, that round trip costs far more than the work.

| Call | Behaviour |
|---|---|
| `pool.map(f, items)` | Materialises the whole input, splits it into chunks automatically (≈ `len / (4 × workers)`), returns a list in order |
| `pool.imap(f, items, chunksize=1)` | Lazy, streams results in order — but the **default chunksize is 1**: one IPC round trip per item |
| `pool.imap_unordered(f, items, chunksize=n)` | Results as they finish — best throughput when order doesn't matter |
| `ProcessPoolExecutor.map(f, items, chunksize=1)` | Same trade-off; default chunksize 1 |

**Rule:** batch so that each chunk does milliseconds of work. With a million tiny tasks, `imap(…, chunksize=1)` can be slower than a plain loop; `chunksize=10_000` turns it into a few hundred messages. The hub's chunksize simulator (this chapter's simulator panel) shows the curve; drill D2.3 measures it on your machine. The counter-pressure is load balance: huge chunks leave one worker with the slowest work at the end (your fractal story, §7).

**This is also why `if __name__ == "__main__":` is mandatory** under `spawn` and `forkserver` — the child re-imports the module, and without the guard it spawns its own children, recursively.

### Sharing data

```python
from multiprocessing import Process, Queue, Value, Array, shared_memory, Manager

q = Queue()                        # pickle-based IPC — safest, has serialisation cost
v = Value('i', 0)                  # shared C int in shared memory
a = Array('d', [1.0, 2.0])         # shared C array
shm = shared_memory.SharedMemory(create=True, size=1024)   # 3.8+, zero-copy — best for NumPy
mgr = Manager(); d = mgr.dict()    # proxy objects; convenient but every access is IPC
```

> **The trap:** `Manager().dict()` looks like a dict but every read and write is a round-trip to a separate server process. It's fine for coordination, catastrophic in a hot loop. Know the difference between *shared memory* (real) and *proxied* (RPC in disguise).

---

## 7. Connect it to your own work

**You have unusually good material here — the CV literally says so.** Use it:

> "My fractal generator project is exactly this trade-off in miniature. Rendering is embarrassingly parallel and purely CPU-bound, so threads gave me nothing — I measured it. `multiprocessing` with a chunked work split gave near-linear scaling across cores. The interesting part was that naive chunking produced terrible load balance, because the interior of a Mandelbrot set takes the full iteration limit while the exterior escapes in a few steps. So I moved to smaller chunks with a work queue, which cost more IPC but balanced far better. That trade — IPC overhead versus load balance — is the real engineering decision, and it's invisible if you only read about the GIL."

And from Bold:

> "In the payment pipeline the work is almost entirely I/O — AWS API calls, database round-trips, IoT message publishing. That's threads or asyncio territory, and the GIL is essentially irrelevant. The mistake I've seen is people reaching for multiprocessing on an I/O-bound service and paying serialisation cost for no parallelism benefit."

---

## 8. Today's actual work (this is a rehearsal day)

- [ ] **20 min** — skim §4 of your own `python_concurrency.md` to refresh, then close it
- [ ] **30 min** — run `gil_demo.py`. **Write your real numbers down.**
- [ ] **20 min** — run the race condition demo; `dis` the increment
- [ ] **30 min** — write the §2 answer from memory. Compare. Note what you dropped.
- [ ] **45 min** — **Record yourself** answering §2 out loud, in English, in under 90 seconds. Play it back. Re-record until there's no "um," no backtracking, and the three parts come in order.
- [ ] **45 min** — Have someone (or Claude) fire the §3 follow-ups at you in random order. Answer each in one or two sentences without preamble.
- [ ] **20 min** — practise the fractal story from §7 out loud. It should take 45 seconds and land on the trade-off, not the implementation.

**The recording step is not optional.** The interviewer's word was *struggled*. That is a verbal-fluency verdict, and it only improves by speaking.

---

## 9. Self-check

1. What is the GIL, in one sentence?
2. Why does it exist, in one sentence?
3. Name three circumstances under which the GIL is released.
4. Does the GIL make `counter += 1` thread-safe? Prove it with bytecode.
5. `Lock` vs `RLock` — what happens if you acquire a `Lock` twice in one thread?
6. Why is `fork` unsafe with threads?
7. Why is `if __name__ == "__main__":` required for multiprocessing?
8. What changed in Python 3.13, 3.14 and 3.15 regarding the GIL, and what changed in 3.14 regarding multiprocessing start methods?
9. When would you pick asyncio over threads for I/O-bound work?
10. What's the convoy effect?
11. What's wrong with `Manager().dict()` in a hot loop?
12. Why can `imap` over a million small items be slower than a plain loop, and what fixes it?
13. Your threaded counter test prints the right total. Why doesn't that prove it's thread-safe?

**Tomorrow: asyncio and event loops — including "when would you create two event loops," which they asked you.**
