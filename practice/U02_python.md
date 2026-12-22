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

**Before the first drill.** Use the `practice-lab/` folder from `practice/00_PRACTICE_SYSTEM.md` §4, with the virtual environment active. Run every command from that folder. This unit needs a few packages:

```bash
uv add httpx
uv add --dev pytest mypy py-spy
```

`httpx` is an HTTP client with a synchronous and an asynchronous interface. `pytest` runs tests, `mypy` checks types, and `py-spy` is a profiler. Create an evidence file before each drill, write the prediction into it, and put your code into the same folder:

```bash
python harness/evidence.py new u02-d2-1 --drill --unit U2 --project D2.1 --title "The GIL, measured"
python harness/evidence.py add u02-d2-1 Hypothesis "4 threads: 1x for the loop, 4x for the hash"
```

**About the numbers in the "Expected results" blocks.** They come from small reference programs, run in a Linux virtual machine with 4 cores and Python 3.10, unless a block says otherwise. The reference programs used the HTTP client of the standard library instead of `httpx`. Your absolute values will differ. The ratios and the reasons should be similar.

**Background servers.** A command that ends with `&` runs in the background. `jobs` lists these programs, `kill %1` stops number 1, and `pkill -f flaky_server.py` stops all flaky servers at once (the same works with `fault_proxy.py`). Stop the old server before you start the next one on the same port.

### D2.1 — The GIL, measured
- **After:** `week2_python/01_gil_threading_multiprocessing.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `bench.py` or a timing script
- **Question:** How much faster does CPU-bound work get with 1, 2, 4, 8 threads vs processes?
- **Predict:** the speed-up curve for both, on your machine's core count.

**Background.** The **GIL** (global interpreter lock) lets one thread at a time run Python bytecode, so threads can't share a Python calculation between cores. C code that works on raw bytes can release the GIL while it computes. Processes have one interpreter and one GIL each, but every argument and result must be **pickled** (converted to bytes), copied and unpickled. (More: `week2_python/01_gil_threading_multiprocessing.md` §2.5 and §6.1.)

**Do**

1. Write `gil.py` with two tasks. `hash_blob(_)` returns `hashlib.sha256(blob).digest()` for a `blob` of 50 MB. `squares(_)` adds up `i * i` for `i` below 2,000,000 in a normal `for` loop. Both must be top-level functions, because a process pool sends only their name.
2. Create the blob **inside each worker**, not as an argument. The pool's `initializer` runs once per worker:

```python
import time
from collections.abc import Callable
from concurrent.futures import Executor, ProcessPoolExecutor, ThreadPoolExecutor

blob = b""


def make_blob() -> None:
    global blob
    blob = bytes(50 * 1024 * 1024)


def measure(pool_type: type[Executor], workers: int, task: Callable[[int], object]) -> float:
    """Seconds for 16 tasks. The start of the pool is not included."""
    with pool_type(max_workers=workers, initializer=make_blob) as pool:
        list(pool.map(task, range(workers * 4)))       # warm up: start all workers
        start = time.perf_counter()
        list(pool.map(task, range(16)))
        return time.perf_counter() - start
```

3. Call `measure` for both pools, both tasks, and 1, 2, 4 and 8 workers. Put the calls under `if __name__ == "__main__":`. On macOS a worker process imports your file again, and without this line it would start pools of its own.
4. Note the difference between the two tasks under threads. Both only calculate. Write down why one of them can still use several cores.
5. One more measurement: pass the 50 MB `blob` as an **argument** to each of the 16 tasks in a process pool with 4 workers.
6. Bonus: run the file with a free-threaded build (`uv run --python 3.14t u02-d2-1/gil.py`).

**Record:** wall time (real elapsed time) per configuration, and the **speed-up**: the time with 1 worker divided by the time with n workers.

| Task | Pool | 1 | 2 | 4 | 8 | speed-up at 4 |
|---|---|---|---|---|---|---|
| squares | threads | | | | | |
| squares | processes | | | | | |
| hash | threads | | | | | |
| hash | processes | | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Task | Pool | 1 | 2 | 4 | 8 | speed-up at 4 |
|---|---|---|---|---|---|---|
| squares | threads | 1.02 s | 1.02 s | 1.06 s | 1.05 s | **1.0×** |
| squares | processes | 1.10 s | 0.56 s | 0.30 s | 0.33 s | 3.7× |
| hash | threads | 0.33 s | 0.17 s | 0.09 s | 0.10 s | **3.8×** |
| hash | processes | 0.35 s | 0.19 s | 0.11 s | 0.13 s | 3.3× |

- **Pure Python with threads gains nothing.** Only one thread runs at a time, and switching costs a little.
- **Hashing scales with threads**, because `sha256` is C code that needs no Python objects while it works, and `hashlib` releases the GIL for data larger than 2,047 bytes.
- **8 workers are not faster than 4**, because this machine has 4 cores.
- **The blob as an argument:** 0.75 s instead of 0.11 s. 16 × 50 MB were pickled and copied. The transfer cost several times more than the hashing.
- In a free-threaded build, `squares` with threads should scale almost like the processes. (Not measured here.)

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. If the hash is too fast to measure, use 200 MB.
2. `os.process_cpu_count()` (3.13+) shows how many cores you can use. Apple chips have fast and slow cores, so the curve becomes flatter before it reaches the total.

</details>

**If it doesn't work:** `BrokenProcessPool` or an endless restart → the `__main__` line is missing. `Can't pickle <lambda>` → the task isn't a top-level function.

**Conclude:** ask two questions about CPU work: "Is it Python bytecode?" and "How many bytes must travel to the worker?"

**Say it:** "Pure-Python CPU work doesn't speed up with threads under the GIL — I got about 1× — but hashlib releases the GIL while hashing large buffers, so the same pool scaled to ~N×. Processes scale for both, minus pickling and start-up costs."

### D2.2 — I/O-bound: where threads stop helping
- **After:** `week2_python/01_gil_threading_multiprocessing.md`
- **Time:** 40 min · **Type:** measurement · **Tools:** `flaky_server.py`
- **Question:** For 500 calls to a 100 ms dependency, what pool size is right?
- **Predict:** total time at pool sizes 1, 8, 32, 128, and what happens when the dependency's capacity is 20.

**Background.** A thread that waits for a socket gives up the GIL, so many threads can wait at the same time. The time for a batch is then about `calls × latency / threads`. The dependency has a limit too: a **capacity** of 20 means that it works on at most 20 requests at once. A server that protects itself answers further requests at once with status 503 ("service unavailable"). This is called **load shedding**. (More: `week2_python/01_gil_threading_multiprocessing.md` §2.4 and §3.7.)

**Do**

1. Start the server: `python harness/flaky_server.py --port 8099 --latency-ms 100 &`
2. Write `pool.py`. For each pool size, send 500 GET requests to `http://127.0.0.1:8099/work` through a `ThreadPoolExecutor`, measure the time, and count the status codes with `collections.Counter`.
3. All threads should share one client, and it must allow enough connections: `httpx.Client(limits=httpx.Limits(max_connections=200, max_keepalive_connections=200))`. By default `httpx` allows 100 connections and keeps only 20 idle ones open.
4. Stop the server, start it again with `--latency-ms 100 --capacity 20`, and repeat. Add the sizes 16 and 20.

**Record:** time and 503 count per pool size.

| Pool size | no limit: time | capacity 20: time | capacity 20: status 503 |
|---|---|---|---|
| 1 | | | |
| 8 | | | |
| 16 | – | | |
| 20 | – | | |
| 32 | | | |
| 128 | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Pool size | no limit: time | capacity 20: time | capacity 20: status 503 |
|---|---|---|---|
| 1 | 52.3 s | 52.2 s | 0 |
| 8 | 6.4 s | 6.6 s | 0 |
| 16 | – | 3.4 s | 0 |
| 20 | – | 2.6 s | 0 |
| 32 | 1.6 s | 0.1 s | **480** |
| 128 | 2.6 s | 0.1 s | **480** |

- **Without a limit** the times follow the formula: 500 × 0.104 / 8 = 6.5 s.
- **128 threads were slower than 32.** They opened 128 connections at the same moment, and the server's queue for new connections was full. The kernel drops the first packet of such a connection, and the client sends it again after 1 s. You may not see this on your machine.
- **Above the capacity, only errors grow.** 20 requests occupied all places for 100 ms. In this time the other threads sent the remaining 480 requests, and each was refused within a millisecond. The batch looks wonderfully fast, at 0.1 s, and 96% of it failed.

The right size is a little below 20, and it comes from the *dependency*. If three instances of your service call it, they must share these 20 places.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `Counter(pool.map(call, range(500)))` counts the results if `call` returns the status code.
2. Look at `curl -s localhost:8099/stats`: `peak_inflight` is the highest number of simultaneous requests, and `overloaded` counts the 503s.

</details>

**If it doesn't work:** `httpx.PoolTimeout` → the client has fewer connections than threads; see step 3. `Connection refused` → the server isn't running.

**Conclude:** a pool size is a promise to the dependency. **Little's law** gives the number: requests in flight = throughput × latency. 200 requests per second × 0.1 s = 20.

**Say it:** "Threads are fine for I/O — the GIL is released while waiting — and time drops roughly linearly until the dependency's capacity. Past that I only buy errors. Concurrency must be sized to the downstream, not to my machine."

### D2.3 — chunksize: the overhead you can see
- **After:** `week2_python/01_gil_threading_multiprocessing.md`
- **Time:** 30 min · **Type:** measurement · **Tools:** `multiprocessing.Pool`
- **Question:** Why is `pool.imap(f, range(1_000_000))` slower than a plain loop for a tiny `f`?
- **Predict:** time for chunksize 1, 100, 10 000 and a sequential loop.

**Background.** Each message to a worker process is pickled, written to a pipe (a channel for bytes between processes), read and unpickled. The result travels back in the same way. **Chunksize** is the number of tasks in one message. (More: `week2_python/01_gil_threading_multiprocessing.md` §6.5.)

**Do**

1. In `chunks.py`, write a top-level function `f(x)` that returns `x * x`. A `lambda` doesn't work, because it can't be pickled.
2. Measure a plain loop over `range(1_000_000)`.
3. Create `multiprocessing.Pool(4)` once. Before you measure, call `pool.map(f, range(100))`, so that the start of the processes isn't included.
4. Measure `list(pool.imap(f, range(1_000_000), chunksize=c))` for `c` = 10,000 and 100, and then 1. Calculate first how long chunksize 1 will take: the chapter measured 26 s for 200,000 tasks. Use 100,000 tasks and multiply by 10 if you don't want to wait.
5. Measure `pool.map(f, range(1_000_000))`, which calculates its own chunksize.
6. Compare with the hub's chunksize simulator. Then replace `f` with a function that takes about 1 ms (a loop of some 20,000 steps), with 10,000 tasks, and repeat.

**Record:** the times, and the time per task in microseconds (time / number of tasks).

| Variant | tiny `f`: time | per task | 1 ms `f`: time |
|---|---|---|---|
| plain loop | | | |
| `imap`, chunksize 1 | | | |
| `imap`, chunksize 100 | | | |
| `imap`, chunksize 10,000 | | | |
| `map` | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Variant | tiny `f`: time | per task |
|---|---|---|
| plain loop | 0.057 s | 0.06 µs |
| `imap`, chunksize 1 | **83.3 s** | 83 µs |
| `imap`, chunksize 100 | 0.60 s | 0.60 µs |
| `imap`, chunksize 10,000 | 0.086 s | 0.09 µs |
| `map` | 0.055 s | 0.06 µs |

- With chunksize 1, a task of 0.06 µs carries a transport of about 83 µs. The parallel version is about 1,500 times slower.
- With large chunks the transport disappears, but four processes still don't beat one loop. There is too little work, and a million numbers must travel in both directions.
- `map` used chunks of 1,000,000 / (4 × 4) = 62,500 tasks.
- With the 1 ms function, four workers should be almost four times faster than the loop, and even chunksize 1 costs only about 10% more. (Calculated, not measured.) One chunk of 10,000 tasks is then the worst choice: a single worker gets everything.

</details>

**If it doesn't work:** the program never ends → the line `if __name__ == "__main__":` is missing, or an exception in a worker is hidden; test `f` alone first.

**Conclude:** compare the time per task with about 100 µs of transport. If the task is much shorter, send bigger chunks or stay in one process.

**Say it:** "Every task crosses a process boundary as a pickle through a pipe. With chunksize 1 that overhead dominates tiny tasks — `imap` defaults to 1, `map` batches automatically. I batch, or I don't use processes for tiny work."

### D2.4 — Block the event loop on purpose
- **After:** `week2_python/02_asyncio.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `hammer.py`
- **Question:** What happens to everyone else's latency when one handler calls `time.sleep(0.2)` inside `async def`?
- **Predict:** p50 and p99 of `/fast` at 200 requests per second, while `/slow` blocks for 200 ms, five times per second.

**Background.** An **event loop** runs all coroutines in one thread. A coroutine gives control back only at an `await` that really waits. `time.sleep` doesn't do that, so nothing else runs until it is finished: no other request, no timer, no health check. **p50** is the median. **p99** is the value that 99% of the requests stay below. (More: `week2_python/02_asyncio.md` §4.)

**Do**

1. Write `loop_server.py` with `asyncio.start_server` on port 8010. Take the mode from `sys.argv[1]`. The handler for one connection:

```text
loop until the client is gone:
    head = read until b"\r\n\r\n"
    path = second word of the first line
    if path is /slow:
        mode "block":   time.sleep(0.2)
        mode "sleep":   await asyncio.sleep(0.2)
        mode "thread":  await asyncio.to_thread(time.sleep, 0.2)
    write "HTTP/1.1 200 OK", "Content-Length: 2", an empty line, "ok"     # lines end with \r\n
    await writer.drain()
```

(With FastAPI: two `async def` routes, started with `uvicorn`. The effect is the same.)

2. **Baseline.** Start the server, and send only fast requests: `python harness/hammer.py http://127.0.0.1:8010/fast -c 20 --rps 200 -t 10`
3. **Blocked.** Start the slow stream in the background, and measure the fast one again:

```bash
python u02-d2-4/loop_server.py block &
python harness/hammer.py http://127.0.0.1:8010/slow -c 5 --rps 5 -t 14 > slow.txt &
python harness/hammer.py http://127.0.0.1:8010/fast -c 20 --rps 200 -t 10
```

4. Repeat with 1 slow request per second (`--rps 1`).
5. Start the server with `PYTHONASYNCIODEBUG=1 python u02-d2-4/loop_server.py block`, send one `/slow` request with `curl`, and find the line with `Executing … took`.
6. Repeat step 3 with the modes `sleep` (fix A) and `thread` (fix B).

**Record:** `/fast` before and after each fix. `from schedule` is a line in the output of `hammer.py`: it measures from the moment when a request *should* have been sent.

| Server | `/slow` per second | throughput `/fast` | p50 | p99 | p99 from schedule |
|---|---|---|---|---|---|
| no slow requests | 0 | | | | |
| block | 1 | | | | |
| block | 5 | | | | |
| A `asyncio.sleep` | 5 | | | | |
| B `to_thread` | 5 | | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Server | `/slow` per second | throughput `/fast` | p50 | p99 | p99 from schedule |
|---|---|---|---|---|---|
| no slow requests | 0 | 200/s | 0.7 ms | 1.6 ms | 3 ms |
| block | 1 | 200/s | 0.1 ms | **192 ms** | – |
| block | 5 | **87/s** | **208 ms** | **417 ms** | **3,458 ms** |
| A `asyncio.sleep` | 5 | 200/s | 0.8 ms | 1.7 ms | 4 ms |
| B `to_thread` | 5 | 200/s | 0.8 ms | 1.5 ms | 6 ms |

- **Calculate the blocked time.** 1 slow request per second × 0.2 s = 20% of the time blocked. The median doesn't show it, only the high percentiles do. 5 × 0.2 s = 100%: the loop does almost nothing except block. Now *every* fast request waits behind a slow one, and some wait for two.
- `from schedule` is the honest value for users. The queue grows during the whole test, so a longer test gives a worse number.
- **The debug line** looks like this (shortened): `Executing <Task pending name='Task-4' coro=<handle() running at loop_server.py:6> …> took 0.202 seconds`. asyncio reports each step longer than 0.1 s and names the coroutine.
- Fix A is possible only if an async version exists. Fix B is for libraries that only have blocking calls. The thread pool behind `to_thread` has at most `min(32, cores + 4)` threads, so many slow calls will queue there.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. `reader.readuntil(b"\r\n\r\n")` raises `asyncio.IncompleteReadError` when the client closes the connection. Catch it and end the handler.
2. `head.split(b" ", 2)[1]` is the path, as bytes.
3. `to_thread` helps against *waiting*. A pure-Python calculation in a thread still fights for the GIL; it belongs in a process.

</details>

**If it doesn't work:** no difference between the modes → both hammers must run at the same time. `hammer` reports `disconnected` → the handler answers only one request per connection; it needs the loop.

**Conclude:** the alarm sign in production is that *all* endpoints become slow together, also the trivial ones.

**Say it:** "One blocking call in a coroutine freezes the whole loop — every connection waits. I measured `/fast` p99 going from ~1 ms to ~N ms. Blocking libraries go to a thread with `to_thread`, and debug mode tells you who's guilty."

### D2.5 — Timeouts, cancellation, and bounded concurrency
- **After:** `week2_python/02_asyncio.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `fault_proxy.py --blackhole`, `flaky_server.py --capacity`
- **Question:** How do you stop 10 000 coroutines from either hanging forever or flattening a dependency?
- **Predict:** what `asyncio.gather` of 2 000 requests does against a dependency with capacity 50; how long a request to a blackholed proxy takes without a timeout.

**Background.** A coroutine costs a few kilobytes, so nothing stops you from starting thousands at once. This is called **unbounded fan-out**. A **semaphore** is a counter that lets at most N coroutines into a block; the others wait. A **blackhole** accepts a connection and never answers. `asyncio.timeout(1)` cancels the block after one second and raises `TimeoutError`. A `TaskGroup` cancels the other tasks when one fails and waits until all have ended; `gather` lets them run on. (More: `week2_python/02_asyncio.md` §2.3, §2.4 and §6.4. `timeout` and `TaskGroup` need Python 3.11.)

**Do**

1. Start `python harness/flaky_server.py --port 8099 --capacity 50 --latency-ms 50 &`.
2. In `fanout.py`, create one `httpx.AsyncClient` for the whole program. Write a coroutine `call()` that sends a GET request to `/work` and returns the status code, or the name of the exception. Run 2,000 of them with `asyncio.gather`, count the results, and measure the time.
3. Put the request into `async with semaphore:`, with one shared `asyncio.Semaphore(40)`. Measure again. Then try 50.
4. **The hung dependency.** Start `python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --blackhole &`. Send one request to port 18099 three times: with the default client, with `timeout=None` (stop it with `Ctrl-C` after 20 s), and with `timeout=None` inside `async with asyncio.timeout(1)`.
5. **Orphans.** Start three tasks: two that sleep for 5 s and one that raises `ValueError` after 0.1 s. Do it once with `gather` and once with a `TaskGroup`. Catch the error (`except ValueError`, or `except* ValueError` for the group), and print `len(asyncio.all_tasks())` directly afterwards.

**Record**

| Variant | 201 | 503 | exceptions | time |
|---|---|---|---|---|
| `gather`, no limit | | | | |
| semaphore 40 | | | | |
| semaphore 50 | | | | |

| Request to the blackhole | time until failure |
|---|---|
| default client | |
| `timeout=None` | |
| `asyncio.timeout(1)` | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Variant | 201 | 503 | exceptions | time |
|---|---|---|---|---|
| `gather`, no limit | 720 to 900 | 1,080 to 1,240 | 20 to 40 timeouts | 5.0 s |
| semaphore 40 | **2,000** | 0 | 0 | 3.6 s |
| semaphore 50 | 1,995 | 5 | 0 | 3.3 s |

(Measured with a small client that, like `httpx`, has at most 100 connections and a limit of 5 s.)

- **"No limit" had a hidden limit.** The pool of the client allows 100 connections. That is still twice the capacity, so more than half of the requests were refused. With `httpx.Limits(max_connections=None)` it gets worse: 2,000 connections at once also exceed the server's queue for new connections and perhaps your limit of open files.
- **The timeouts** come from this queue: some connection attempts were dropped and repeated by the kernel after 1, 3 and 7 seconds.
- **The semaphore of 40 was faster than no limit, and nothing failed.** The best possible time is 2,000 × 0.05 / 40 = 2.5 s.
- **50 is too tight.** The client starts the next request when it has the answer, and at this moment the server may not yet have closed its books on the old one. Leave some room.
- **Blackhole:** the default client gives up after 5 s with `ReadTimeout`, because `httpx` has a default timeout of 5 s. With `timeout=None` it waits for ever. With `asyncio.timeout(1)` it fails after 1.0 s. Many other libraries have no default timeout, so always look it up.
- **Tasks left:** 1 after the `TaskGroup` (only `main` itself), and 3 after `gather`: the two sleeping tasks are orphans that still run.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Put the timeout **inside** the semaphore block. Outside, the waiting time for a free place counts too, and the coroutines at the end of the queue fail without having sent anything.
2. The `try/except TimeoutError` must stand outside `async with asyncio.timeout(...)`.
3. In production, set both: the client's own timeouts for each phase, and one deadline for the whole operation.

</details>

**If it doesn't work:** `Too many open files` → run `ulimit -n 4096` in the same terminal. `RuntimeError: … attached to a different loop` → create the client and the semaphore inside `main()`.

**Conclude:** every `await` on the network needs two numbers: how many at once, and how long at most.

**Say it:** "Coroutines are cheap, so the danger is the opposite of threads: unbounded fan-out. I bound it with a semaphore sized to the dependency, put a deadline on every await that touches the network, and use TaskGroup so a failure cancels siblings instead of orphaning them."

### D2.6 — A retry decorator that doesn't lie
- **After:** `week2_python/03_decorators_exceptions.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `flaky_server.py --fail-first`
- **Question:** What goes wrong in the "obvious" retry decorator?
- **Predict:** which of these your first version gets wrong: name/docstring lost, retries `KeyboardInterrupt`, retries a 400, swallows the original traceback.

**Background.** `@retry(times=3)` above `def charge` means `charge = retry(times=3)(charge)`. The name `charge` now refers to a *wrapper* function that you wrote. Everything about the original is lost unless you copy it, and `functools.wraps` does that. `KeyboardInterrupt`, the exception behind `Ctrl-C`, is a `BaseException` but not an `Exception`, exactly so that normal error handling doesn't catch it. `raise A from b` stores `b` as `A.__cause__`, and the traceback shows both. (More: `week2_python/03_decorators_exceptions.md` §1.5, §2.2, §2.6 and §4.5.)

**Do**

1. Write version 1 in `retry.py`, naively on purpose: no `functools.wraps`; `except BaseException:` followed by `time.sleep(0.2)` in the `except` block; after the last attempt `raise RuntimeError("all attempts failed")`.
2. Save these tests next to it as `test_retry.py`:

```python
import asyncio
from collections.abc import Callable
from unittest.mock import patch

from retry import retry


def failing(exc: BaseException) -> tuple[Callable[[], None], list[int]]:
    """Return a decorated function that always raises exc, and a list with one entry per attempt."""
    calls: list[int] = []

    @retry(times=3)
    def charge() -> None:
        """Charge a card."""
        calls.append(1)
        raise exc

    return charge, calls


def outcome(func: Callable[[], object]) -> BaseException | None:
    try:
        func()
    except BaseException as error:
        return error
    return None


def test_1_identity_is_kept() -> None:
    charge, _ = failing(ConnectionError())
    assert (charge.__name__, charge.__doc__) == ("charge", "Charge a card.")


def test_2_ctrl_c_during_the_call_stops_at_once() -> None:
    charge, calls = failing(KeyboardInterrupt())
    assert isinstance(outcome(charge), KeyboardInterrupt)
    assert len(calls) == 1


def test_3_a_400_is_not_retried() -> None:
    charge, calls = failing(ValueError("400: amount must be positive"))
    assert isinstance(outcome(charge), ValueError)
    assert len(calls) == 1


def test_4_the_real_error_is_the_cause() -> None:
    original = ConnectionError("acquirer refused")
    charge, calls = failing(original)
    error = outcome(charge)
    assert len(calls) == 3
    assert error is not None and error.__cause__ is original


def test_5_async_functions_are_retried() -> None:
    calls: list[int] = []

    @retry(times=3)
    async def charge() -> str:
        calls.append(1)
        if len(calls) < 3:
            raise ConnectionError
        return "ok"

    async def main() -> str:
        return await charge()

    assert asyncio.run(main()) == "ok"
    assert len(calls) == 3


def test_6_ctrl_c_during_the_wait_stops_at_once() -> None:
    charge, calls = failing(ConnectionError())
    with patch("time.sleep", side_effect=KeyboardInterrupt):
        assert isinstance(outcome(charge), KeyboardInterrupt)
    assert len(calls) == 1
```

3. Run `pytest -q u02-d2-6/` (use the name of your folder). Predict first which tests fail.
4. Move the `time.sleep` of version 1 to the start of the `try` block, for every attempt except the first. Which result changes?
5. Write version 2 until all tests pass. It needs the parameters `retry_on=(ConnectionError, TimeoutError)` and a base delay, **exponential backoff** (each wait is longer than the last), **jitter** (a random part, so that many clients don't return together), and a separate wrapper for coroutine functions. `inspect.iscoroutinefunction(func)` tells you which one to return.
6. Use it against a real server that fails twice: `python harness/flaky_server.py --port 8099 --fail-first 2 --error-status 503`. The function sends a POST to `/charge` and logs each attempt. Afterwards look at `curl -s localhost:8099/stats`.

**Record:** tests failing on v1 vs v2, and the attempts and `effects` of step 6.

| Test | v1 | v1, sleep inside `try` | v2 |
|---|---|---|---|
| 1 identity | | | |
| 2 `Ctrl-C` during the call | | | |
| 3 a 400 | | | |
| 4 cause | | | |
| 5 async | | | |
| 6 `Ctrl-C` during the wait | | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

Version 1 fails tests 1 to 5 and **passes** test 6. With the sleep inside `try`, all six fail. Version 2 passes all six.

- **Test 2:** `except BaseException` catches the `Ctrl-C` and starts the next attempt. The user must press it three times.
- **Test 3:** a request that is wrong now is still wrong in 200 ms.
- **Test 4:** `__cause__` is `None`. The log says "all attempts failed", and nobody knows why.
- **Test 5** ends with the `ConnectionError` after **one** attempt. Calling a coroutine function only creates a coroutine and never raises. The wrapper returned it happily, and the exception came later, at the `await`, outside of your `try`.
- **Test 6:** an exception raised inside an `except` block isn't caught by the same `try`. The place of one line decides whether `Ctrl-C` works.
- **Step 6:** 3 attempts, `requests` 3 and `effects` 1. The injected errors happen before the effect. After a *lost answer*, a retry would charge twice, so a payment also needs an idempotency key (project P0.2 in `practice/U00_foundations.md`).

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. The names inside `except … as error` disappear at the end of the block. Copy the exception to another variable if you need it after the loop.
2. Two shapes solve the "after the last attempt" problem: a loop with a check for the last attempt, or `raise … from last_error` after the loop.
3. In the async wrapper use `await func(...)` and `await asyncio.sleep(...)`. `time.sleep` would block the event loop.
4. A 503 isn't an exception by itself. `httpx.HTTPStatusError` and `httpx.ConnectError` are **not** subclasses of the built-in `ConnectionError`. Raise your own exception for 5xx answers, for example `class AcquirerUnavailable(ConnectionError)`, or pass the `httpx` classes in `retry_on`.

</details>

**If it doesn't work:** `ModuleNotFoundError: retry` → both files must be in the same folder, without an `__init__.py`. Test 6 fails in version 2 → import the module (`import time`) and call `time.sleep`; the test replaces that name.

**Conclude:** a retry is a decision about *which* errors are temporary. The default must be a short list, not "everything".

**Say it:** "A decorator replaces the function, so without `functools.wraps` you lose its identity. A retry must name what it retries — retrying `BaseException` retries Ctrl+C — and it must keep the cause chain so the logs show the real failure."

### D2.7 — Cooperative super() and the mixin that breaks it
- **After:** `week2_python/04_oop_mro.md`
- **Time:** 35 min · **Type:** failure-first · **Tools:** Python REPL, the hub's C3 simulator
- **Question:** Why does one missing `super().__init__()` silently skip another class's initializer?
- **Predict:** the MRO of `class Handler(LoggingMixin, MetricsMixin, Base)` and which `__init__`s run if `LoggingMixin` forgets `super()`.

**Background.** The **MRO** (method resolution order) is the list of classes in which Python looks for an attribute. **C3** is the algorithm that calculates it. It keeps two promises: a class comes before its parents, and the parents stay in the order in which you wrote them. A **mixin** is a small class that adds one ability and isn't used alone. (More: `week2_python/04_oop_mro.md` §2, §3.4 and §5.10.)

**Do**

1. Write the four classes. `LoggingMixin` and `MetricsMixin` have no parents, and `Handler` inherits from both and from `Base`. Each `__init__` first prints the name of its class. All of them call `super().__init__()`, **except** `LoggingMixin`. Create a `Handler()`.
2. Calculate the MRO on paper, then print `[c.__name__ for c in Handler.__mro__]`. Check it in the hub's C3 simulator.
3. Repair `LoggingMixin` and create a `Handler()` again.
4. **Registry.** Python calls `__init_subclass__` on the parent each time a subclass is defined, and passes keywords from the class line. Complete this:

```python
class Base:
    registry: dict[str, type["Base"]] = {}

    def __init_subclass__(cls, *, kind: str | None = None, **kwargs: object) -> None:
        super().__init_subclass__(**kwargs)
        ...                                        # store cls under kind, if a kind was given


class RefundHandler(Handler, kind="refund"):
    pass
```

5. Print `Base.registry`. Then write a class with the typing error `knd="refund"`.
6. Try `class Bad(MetricsMixin, LoggingMixin, Handler): pass`. Explain the error with the two promises of C3.

**Record:** MRO printed; which initializers ran in each case.

| Case | Initializers that ran |
|---|---|
| `LoggingMixin` without `super()` | |
| repaired | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| Case | Initializers that ran |
|---|---|
| `LoggingMixin` without `super()` | Handler, LoggingMixin |
| repaired | Handler, LoggingMixin, MetricsMixin, Base |

The MRO is `Handler, LoggingMixin, MetricsMixin, Base, object`. `super()` in `LoggingMixin` means "the class after `LoggingMixin` in the MRO of *this object*". That is `MetricsMixin`, a class that `LoggingMixin` has never heard of. Without the call, the chain ends there. There is no error at this moment. It comes later, as an `AttributeError`, when somebody uses an attribute that `Base.__init__` should have created.

Step 5 prints `{'refund': <class '__main__.RefundHandler'>}`. The typing error gives a `TypeError` such as `….__init_subclass__() takes no keyword arguments`, because `super().__init_subclass__(**kwargs)` reaches `object`, which accepts none. If you leave out this call, typing errors pass in silence.

Step 6:

```text
TypeError: Cannot create a consistent method resolution order (MRO) for bases MetricsMixin, LoggingMixin, Handler
```

`Bad` wants `MetricsMixin` before `LoggingMixin`, and `Handler` already promised the opposite order. No list satisfies both.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. If the initializers take arguments, pass them as keywords: each class takes its own and gives `**kwargs` to the next.
2. A class that is imported nowhere isn't in the registry. This is the usual surprise with this pattern: the module of the handler must be imported once.

</details>

**Conclude:** in multiple inheritance, forgetting `super()` breaks somebody else's class. If the hierarchy needs an explanation, composition is often better.

**Say it:** "`super()` means 'next in the MRO of the instance's class', not 'my parent'. Every cooperative class must call it, or the chain stops. `__init_subclass__` gives registry behaviour without a metaclass."

### D2.8 — Measure memory: slots, generators, and a leak
- **After:** `week2_python/05_internals_memory.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `bench.py --mem`, `tracemalloc`
- **Question:** Where does memory go in a Python service, and how do you prove a leak?
- **Predict:** bytes per object for 1 000 000 instances of a 4-field class with and without `__slots__`; peak for `sum([x*x for x in range(n)])` vs the generator version.

**Background.** Python stores an object's attributes in a dictionary or, since 3.11, usually in an array next to the object. `__slots__` replaces both with fixed fields. A **generator expression** creates one value at a time instead of a complete list. `tracemalloc` records which line of code allocated each block. A **snapshot** is a copy of this table, and the difference between two snapshots shows what has grown. A **leak** in Python is memory that is still reachable although nobody needs it. (More: `week2_python/05_internals_memory.md` §3.7 and §3.10; `lru_cache` on methods: `week2_python/03_decorators_exceptions.md` §3.5.)

**Do**

1. In `memory.py`, define `Payment` with four fields (`id`, `merchant`, `amount`, `currency`) as `@dataclass`, and the same with `@dataclass(slots=True)`. The tool needs a function per variant, and an input generator:

```python
import random


def make(n: int, rng: random.Random) -> int:
    return n


def tuples(n: int) -> int:
    return len([(i, 7, 100, "CHF") for i in range(n)])     # all objects exist when len() is called
```

2. Write `plain`, `slotted` and `dicts` in the same way, and `sum_list` and `sum_gen`. Measure:

```bash
python harness/bench.py u02-d2-8/memory.py -f plain -f slotted -f tuples -f dicts --sizes 1e5,1e6 --repeat 1 --mem
python harness/bench.py u02-d2-8/memory.py -f sum_list -f sum_gen --sizes 1e5,1e6 --mem
python harness/bench.py u02-d2-8/memory.py -f sum_list -f sum_gen --sizes 1e5,1e6
```

3. **The leak.** In `leak.py`, write a class `PaymentService` with an `__init__(self, number)` that also creates a `bytearray(1000)`, and a method `fee(self, amount)` with `@functools.lru_cache(maxsize=None)`. A function `work()` creates 10,000 services in a loop, calls `fee(4250)` once on each, and keeps none of them.
4. Take a snapshot before and after `work()`, and print the difference:

```python
import gc
import tracemalloc

tracemalloc.start()
gc.collect()                                        # remove old garbage, so that it doesn't disturb
before = tracemalloc.take_snapshot()
work()
gc.collect()
after = tracemalloc.take_snapshot()
for line in after.compare_to(before, "lineno")[:3]:
    print(line)
alive = [o for o in gc.get_objects() if type(o) is PaymentService]
print("alive:", len(alive))
```

5. Who keeps them alive? Print the type and the start of the `repr` for each object in `gc.get_referrers(alive[0])`. This function returns all objects that point to the given one. Ignore the list `alive` itself. Also print `PaymentService.fee.cache_info()`.
6. Repeat with `maxsize=128`, the default. Then repair it so that no service survives.

**Record:** bytes/object for each variant (peak memory / 1,000,000; the tool's MB is 1,048,576 bytes); the top 3 lines of the snapshot diff.

| Variant | peak at 10⁶ | bytes per object |
|---|---|---|
| plain class | | |
| `slots=True` | | |
| tuple | | |
| dict | | |
| `sum_list` / `sum_gen` | | – |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Variant | peak at 10⁶ | bytes per object |
|---|---|---|
| plain class | 180 MB | 189 |
| `slots=True` | 96 MB | **101** |
| tuple | 103 MB | 108 |
| dict | 256 MB | 268 |
| `sum_list` / `sum_gen` | 38 MB / **320 bytes** | – |

- Each number contains about 40 bytes that aren't the object itself: 32 for the integer in `id` and 8 for the pointer in the list.
- These values are from Python 3.10. In 3.11 and later the plain class is smaller, so the gain from slots is smaller too.
- **`sum_list` and `sum_gen` need the same time**, about 32 ms for 10⁶, if you measure without `--mem`. With `--mem` everything is about 7 times slower, because `tracemalloc` records each allocation. Never take times from a run with `--mem`.

**The leak**, `maxsize=None`:

```text
leak.py:4: size=13.3 MiB (+13.3 MiB), count=60001 (+60001), average=232 B
leak.py:9: size=1305 KiB (+1305 KiB), count=20004 (+20004), average=67 B
leak.py:6: size=272 KiB (+272 KiB), count=9939 (+9939), average=28 B
alive: 10000
tuple (<__main__.PaymentService object at 0xf5dce7e8ddb0>, 4250)
CacheInfo(hits=0, misses=10000, maxsize=None, currsize=10000)
```

Line 4 is the `__init__` that creates the services and their buffers. `count` grows by 60,000 for 10,000 calls, and a number that grows with the work is the sign of a leak. The snapshot says **where** the memory was allocated. The referrer says **why** it is still there: a tuple `(service, 4250)`, which is a key in the cache. With `maxsize=128`, exactly 128 services stay alive.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Assign the result of `work()` to nothing, and don't keep a service in a global variable, or you will find yourself in the referrers.
2. Repairs: make `fee` a function outside of the class that takes only the values it needs; or create the cache per object in `__init__`, so that it dies with the object. For a value without arguments, use `functools.cached_property`.

</details>

**Conclude:** the order of a leak hunt is: does memory grow with the work → which line allocates it → who holds a reference.

**Say it:** "`__slots__` removes the per-instance dict — about N bytes less per object in my test. `lru_cache` on a method caches `self` in its keys, so instances never die; I found it with a tracemalloc diff, not by guessing."

### D2.9 — Make the type checker catch a money bug
- **After:** `python_typing_modern_features.md`
- **Time:** 40 min · **Type:** failure-first · **Tools:** `mypy --strict` or `pyright`
- **Question:** Which real bugs can types catch that tests missed?
- **Predict:** whether `mypy --strict` flags passing a `merchant_id: int` where a `payment_id: int` is expected.

**Background.** A **type checker** reads the code without running it and compares the annotations. `--strict` also demands an annotation on every function. `NewType("PaymentId", int)` creates a name that the checker treats as its own type; at runtime the value is still an ordinary `int`. `Literal["CHF", "EUR"]` allows only these exact values. A **Protocol** describes the methods that an object must have, without inheritance. (More: `python_typing_modern_features.md` §2.3 (Protocol) and §3.2 (`NewType`).)

**Do**

1. Write `money.py` with a function `capture(payment_id: int, amount_minor: int) -> str` that returns a text such as `"captured 1250 for payment 42"`. (**Minor units** are the smallest units of a currency: 1250 is CHF 12.50.) Write `refund_all(merchant_id: int, payment_id: int)` that calls `capture` with a mistake: the arguments swapped, or `merchant_id` in place of `payment_id`.
2. Write a test that only checks that the result starts with `"captured"`. It passes. Run `mypy --strict u02-d2-9/money.py`.
3. Add the new types, use them in all signatures, and add a parameter `currency: Currency`:

```python
from typing import Literal, NewType

PaymentId = NewType("PaymentId", int)
MerchantId = NewType("MerchantId", int)
MinorUnits = NewType("MinorUnits", int)
type Currency = Literal["CHF", "EUR"]              # Python 3.12+
```

4. Run mypy again, with the same mistake, and with a call that passes `"USD"`.
5. Define a `Protocol` called `AcquirerPort` with the methods `authorize` and `refund`, a function `settle(acquirer: AcquirerPort)`, and a class `FakeAcquirer` without `refund`. Call `settle(FakeAcquirer())` and run mypy.

**Record:** errors found by mypy before vs after.

| Mistake | plain `int` and `str` | with the new types |
|---|---|---|
| arguments swapped | | |
| merchant id as payment id | | |
| currency `"USD"` | | |
| fake without `refund` | – | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running; expected output, the wording may differ slightly)</summary>

Before: `Success: no issues found in 1 source file`. An `int` is an `int`. After:

```text
money.py:21: error: Argument 1 to "capture" has incompatible type "MinorUnits"; expected "PaymentId"  [arg-type]
money.py:21: error: Argument 2 to "capture" has incompatible type "PaymentId"; expected "MinorUnits"  [arg-type]
money.py:25: error: Argument 1 to "capture" has incompatible type "MerchantId"; expected "PaymentId"  [arg-type]
money.py:28: error: Argument 3 to "capture" has incompatible type "Literal['USD']"; expected "Literal['CHF', 'EUR']"  [arg-type]
money.py:47: error: Argument 1 to "settle" has incompatible type "FakeAcquirer"; expected "AcquirerPort"  [arg-type]
money.py:47: note: "FakeAcquirer" is missing following "AcquirerPort" protocol member:
money.py:47: note:     refund
```

- The error for the fake appears where it is **used**, not where the class is defined. A Protocol knows nothing about the classes that implement it. The line `_check: AcquirerPort = FakeAcquirer()` below the class moves the error there.
- The brackets contain the error code. `# type: ignore[arg-type]` hides exactly this kind.
- The new types cost almost nothing at runtime: `PaymentId(42)` returns 42 itself. It also checks nothing at runtime. A value from JSON is only as good as the validation at the border of your program.
- `MinorUnits(5) + MinorUnits(3)` has the type `int`, so you must wrap the result again. This is the price, and a reason to use a real `Money` class for calculations.

</details>

**If it doesn't work:** mypy reports nothing at all → the function has no annotations and you forgot `--strict`; without it, mypy skips the bodies of such functions. `type Currency` is a syntax error → Python is older than 3.12; write `Currency = Literal["CHF", "EUR"]`.

**Conclude:** types find the bugs that a test can only find if somebody thought of them.

**Say it:** "Plain ints are interchangeable, so the swap passed every test. NewType makes them distinct at zero runtime cost, and a Protocol lets the checker verify my fakes match the real port."

### D2.10 — One-shot iterators and guaranteed cleanup
- **After:** `week2_python/07_iterators_generators_context.md`
- **Time:** 45 min · **Type:** failure-first · **Tools:** `tracemalloc`, `sqlite3`
- **Question:** When does a generator silently break a function, and how do you guarantee cleanup?
- **Predict:** peak memory of summing CHF amounts from `datagen.py money` (1 M rows) with a list vs a generator pipeline.

**Background.** A list can be walked through many times. A generator can be walked through **once**; after that it is exhausted, and a second `for` loop runs zero times without an error. A **context manager** is an object for the `with` statement: `__enter__` runs at the start and `__exit__` at the end, also after an exception. If `__exit__` returns a true value, the exception disappears. (More: `week2_python/07_iterators_generators_context.md` §1.5, §2.4, §4.5 and §4.6.)

**Do**

1. Write `validate_then_process(payments: Iterable[int]) -> int`. The first loop raises `ValueError` for amounts of 0 or less. The second loop counts and "processes" (prints) each amount. Return the count. Call it with `[100, 250]` and then with `(x for x in [100, 250])`. Repair it in two ways.
2. Create the data: `python harness/datagen.py money --n 1000000 --out data/money`. Sum the CHF amounts of `data/money/amounts.csv` as `Decimal`, twice:
    - with lists: read all rows into a list, filter into a second list, sum;
    - with generators: `read_rows(path)` yields one row at a time (`csv.DictReader`), and a generator expression filters and converts.
3. Measure the time of both without `tracemalloc`. Then measure the peak memory of each: `tracemalloc.start()`, call, `tracemalloc.get_traced_memory()[1]`, `tracemalloc.stop()`. Compare the sum with `total_by_currency` in `data/money/expected.json`.
4. Write `transaction(conn)` with `@contextmanager` for `sqlite3`. Use this setup, in which Python doesn't start transactions on its own:

```python
import sqlite3

conn = sqlite3.connect(":memory:", isolation_level=None)
conn.execute("CREATE TABLE account (id INTEGER PRIMARY KEY, balance INTEGER)")
conn.execute("INSERT INTO account VALUES (1, 100), (2, 0)")
```

5. Prove the rollback: inside `with transaction(conn):`, take 30 from account 1, print the balances, and raise `RuntimeError("crash")`. Print the balances again after the block.
6. Write the same as a class whose `__exit__` returns `True`. Raise inside, and print "payment done" after the block.

**Record**

| | list | generator |
|---|---|---|
| amounts processed by `validate_then_process` | | |
| peak memory of the sum | | |
| time of the sum | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after running)</summary>

| | list | generator |
|---|---|---|
| amounts processed by `validate_then_process` | 2 | **0** |
| peak memory of the sum | 475 MB | **0.05 MB** |
| time of the sum | 0.95 s | 0.83 s |

- **0 processed, and no error.** Validation consumed the generator. In production this looks like a job that finished successfully and paid nobody.
- Both sums are CHF 1,050,472,326.57, as in `expected.json`. The generator version holds one row at a time. Its memory doesn't depend on the size of the file.
- **Step 5:** inside the block the balance is 70, after it 100. The caller sees the `RuntimeError`.
- **Step 6** prints "payment done", although the payment was rolled back. The balance is 100 and the exception is gone. Everybody after this line believes in a success.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Repairs for step 1: `payments = list(payments)` at the start (costs memory), or validate and process in **one** loop. The second repair changes the meaning: the first amounts are already processed when a later one fails. For payments, you usually want all or nothing.
2. In a `@contextmanager` function, the exception appears at the `yield`. The shape is `BEGIN`, `try: yield`, `except BaseException:` rollback and `raise`, `else:` commit.
3. `__exit__(self, exc_type, exc, tb)` gets three times `None` when there was no exception.

</details>

**If it doesn't work:** `cannot start a transaction within a transaction` → `isolation_level=None` is missing, or an earlier test left a transaction open. The peak of the generator version is large → there is still a `list(...)` or `[...]` in the pipeline.

**Conclude:** accept an `Iterable` only if you walk through it once; otherwise ask for a `Sequence`.

**Say it:** "A generator is single-use — validating and then processing the same generator processes nothing, silently. For cleanup I use context managers: setup before the yield, cleanup after, and I never return True from `__exit__` unless suppression is the point."

### D2.11 — Profile before you optimise
- **After:** `week2_python/08_profiling_performance.md`
- **Time:** 50 min · **Type:** measurement · **Tools:** `cProfile`, `py-spy`, `bench.py`
- **Question:** Can you find the one hotspot in a slow script from the profile alone?
- **Predict:** which function dominates `tottime` in a naive reconciliation of `datagen.py recon --n 5000`.

**Background.** **Reconciliation** compares two lists of the same money: what the bank says it received, and what your own books (the **ledger**) expect. `cProfile` records every function call. In its table, `ncalls` is the number of calls, `tottime` the time inside the function itself, and `cumtime` the time including the functions it called. `py-spy` looks at the running program 100 times per second instead. A **flame graph** draws its samples: the wider a box, the more time. (More: `week2_python/08_profiling_performance.md` §2.3, §2.6 and §2.7.)

**Do**

1. Create the data: `python harness/datagen.py recon --n 5000 --out data/recon`. Don't open `answer_key.json`.
2. Write `match.py`:
    - `load(path)` returns `list(csv.DictReader(f))`;
    - `same(b, l)` returns whether `reference` and `amount_cents` are equal;
    - `match(bank, ledger)` loops over the bank lines, and for each over the ledger entries, and stops the inner loop (`break`) at the first `same`. It returns the list of pairs of ids;
    - under `if __name__ == "__main__":`, load `bank.csv` and `ledger.csv` from the folder in `sys.argv[1]` and print the number of pairs.
3. Run it with `time python u02-d2-11/match.py data/recon`, then with the profiler:

```bash
python -m cProfile -s tottime u02-d2-11/match.py data/recon | head -15
```

`-s tottime` sorts by the time inside each function. Find the hotspot from `tottime` and `ncalls`.

4. Create a bigger data set for the sampling profiler, `--n 20000 --out data/recon20k`, because a program of one second gives only 100 samples. Record it, and open the file in a browser:

```bash
py-spy record -o profile.svg -- python u02-d2-11/match.py data/recon20k                              # Linux
sudo "$(which py-spy)" record -o profile.svg -- "$(which python)" u02-d2-11/match.py data/recon20k   # macOS
```

macOS allows only root to read another process's memory, hence `sudo`. `$(which …)` inserts the full path, because `sudo` doesn't know your virtual environment. With Python 3.15 you can use the profiler of the standard library instead, with the same permissions: `python -m profiling.sampling run --flamegraph -o profile.html u02-d2-11/match.py data/recon20k`.

5. Write `match_index`: one dictionary from `(reference, amount_cents)` to the ledger id, then one loop over the bank lines. Profile again.
6. Compare both with `bench.py`. Your file needs a `make(n, rng)` that returns `(bank, ledger)`: `n` ledger entries with random references and amounts, and the same entries, shuffled, as bank lines.

```bash
python harness/bench.py u02-d2-11/match.py -f match -f match_index --sizes 500,1000,2000,4000 --repeat 3
```

**Record:** top 3 lines of the profile before/after; the growth exponent before/after.

| | `match` | `match_index` |
|---|---|---|
| pairs found | | |
| calls of `same` | | – |
| time under the profiler | | |
| hotspot | | |
| exponent | | |

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| | `match` | `match_index` |
|---|---|---|
| pairs found | 4,003 | 4,003 |
| calls of `same` | **15,202,003** | – |
| time under the profiler | 2.52 s (0.96 s without it) | 0.024 s |
| hotspot | `same` and `match`, 1.25 s each | reading the CSV files |
| exponent | n^1.99 | n^1.03 |

```text
   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
 15202003    1.251    0.000    1.251    0.000 match.py:5(same)
        1    1.245    1.245    2.496    2.496 match.py:6(match)
    10133    0.009    0.000    0.018    0.000 csv.py:107(__next__)
```

- **Read `ncalls` first.** Two files with about 5,000 lines each, and 15 million comparisons: that is a nested loop. All pairs would be 4,921 × 5,210 = 25.6 million. The `break` saves some of them.
- **The profiler distorts.** It made this program 2.6 times slower, because it adds a cost to each call. Functions that are called often look worse than they are. A sampling profiler doesn't have this problem, so in the flame graph `same` is narrower and `match` wider.
- **At 4,000 lines** `bench.py` measured 457 ms against 1.12 ms, a factor of 400. The factor grows with the data, and that is the difference between a faster function and a better algorithm.
- After the repair, the hotspot is reading the files. Stop here: 24 ms are enough for a daily job.
- The other lines have no exact partner: fees, split payments, references with spaces, and missing entries. Project P10.2 in `practice/U10_payments_domain.md` handles them.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. If several ledger entries have the same key, the first one must win in both versions. `setdefault` does that.
2. `bench.py` calls both functions with the same small input and warns when the results differ. Believe the warning.

</details>

**If it doesn't work:** the profile shows hundreds of lines about imports → use `head -15`, or save with `-o out.prof` and read it with `python -m pstats out.prof`. The flame graph is almost empty → the program was too short.

**Conclude:** measure, change the algorithm first, measure again, and stop when it is fast enough.

**Say it:** "I profile instead of guessing: cProfile ranked the comparison first with 15 million calls — an O(n·m) loop. A dict index made it O(n) and N× faster; then I re-profiled to find the next hotspot."

---

## Practice day

### P2.1 — Three acquirer clients: sync, threads, asyncio
- **Type:** strategy comparison · **Time:** 150 min · **Tools:** `flaky_server.py`, `fault_proxy.py`
- **Question:** "Would you use threads or asyncio for this service? Why?"
- **Hypothesis to write first:** throughput and p99 of each model for 2 000 authorizations against an 80 ± 40 ms acquirer; which one breaks first when the acquirer hangs.

**Background.** An **authorization** asks the cardholder's bank to reserve an amount. Your service sends it to the **acquirer**, the company that processes cards for the merchant, and mostly waits for the answer. Such I/O-bound work can be done one by one, in threads, or with coroutines. **Little's law** connects the numbers that you will see: requests in flight = throughput × latency. (More: `week2_python/01_gil_threading_multiprocessing.md` §3.4 and `week2_python/02_asyncio.md` §1.7.)

**Build** (50 min). Write `authorize_batch(payments)` three ways: sequential `httpx.Client`, `ThreadPoolExecutor` + `httpx.Client` (one per thread or shared — decide), `asyncio` + `httpx.AsyncClient` with a semaphore. Same timeouts, same retry policy (reuse P0.2's).

1. Create the folder: `python harness/evidence.py new p2-1-clients --unit U2 --project P2.1 --title "Three acquirer clients"`.
2. Use this shared interface in `common.py`, so that all three give comparable results:

```python
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

Outcome = Literal["ok", "failed", "unknown"]        # failed: the server said no; unknown: nobody answered


@dataclass(frozen=True, slots=True)
class Payment:
    key: str                                        # the idempotency key: one per payment, not per attempt
    amount_minor: int


@dataclass(frozen=True, slots=True)
class Result:
    outcome: Outcome
    seconds: float                                  # first attempt until final outcome, waits included


def report(model: str, results: Sequence[Result], wall: float) -> None:
    times = sorted(r.seconds for r in results)
    print(f"{model}: {len(results) / wall:.0f}/s  p50 {times[len(times) // 2] * 1000:.0f} ms  "
          f"p99 {times[int(len(times) * 0.99)] * 1000:.0f} ms  {dict(Counter(r.outcome for r in results))}")
```

3. The policy for all three: POST to `/charge` with the header `Idempotency-Key`; 1 s timeout; at most 3 attempts for 5xx and connection errors; a random wait of up to 200 ms before the second attempt and 400 ms before the third. Give both `httpx` clients `limits=httpx.Limits(max_connections=200, max_keepalive_connections=200)`. The default of 100 connections is too small for concurrency 200: the other calls would fail with `PoolTimeout` before they send anything.
4. Write `run.py` with the arguments model, port, number of payments, and concurrency. Start the clock in `Result.seconds` when the payment gets its thread or its place in the semaphore.

**Break it** (40 min). Each client against:

```bash
python harness/flaky_server.py --port 8099 --latency-ms 80 --jitter-ms 40 --error-rate 0.02
python harness/flaky_server.py --port 8099 --latency-ms 80 --capacity 30         # overload
python harness/fault_proxy.py --listen 18099 --target 127.0.0.1:8099 --blackhole  # hung acquirer
```

Run one server at a time; the proxy needs a server behind it. Calculate the duration first:

| Scenario | sequential | threads and asyncio |
|---|---|---|
| A normal, port 8099 | 500 payments (about 45 s) | 2,000 payments, concurrency 20 and 100 |
| B overload, port 8099 | – | 2,000 payments, concurrency 20, 30 and 100 |
| C hung, port 18099 | 10 payments (about 33 s) | 200 payments, concurrency 20; asyncio also with 200 |

**Decisions you make live**

1. Concurrency limit for each model and how you chose it (D2.2).
2. Client sharing: one connection pool for all threads or one per thread?
3. Memory and complexity: measure peak memory (`tracemalloc`) and count lines of code — the "cost of async" is real.
4. What pypay's API should be (ADR-010): sync endpoints in a threadpool or async all the way — given that psycopg 3 supports both.

`tracemalloc` sees only Python's own allocations. The stack of a thread is outside of its view, so also note the memory of the process: `/usr/bin/time -l python …` on macOS prints "maximum resident set size" in bytes; on Linux use `/usr/bin/time -v`. An **ADR** (architecture decision record) is a short document with a decision, its alternatives and its price. The template is in `lab/02_ARCHITECTURE_AND_DEMO.md` §2.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Scenario | Model, concurrency | throughput | p50 | p99 | outcome |
|---|---|---|---|---|---|
| A | sequential | 12/s | 82 ms | 239 ms | all ok |
| A | threads 20 | 230/s | 83 ms | 282 ms | all ok |
| A | asyncio 20 | 223/s | 82 ms | 299 ms | all ok |
| A | threads 100 | 895/s | 84 ms | 1,150 ms | all ok |
| A | asyncio 100 | 794/s | 83 ms | 1,221 ms | all ok |
| B | threads 30 / asyncio 30 | 361/s / 326/s | 82 ms | 90 ms | all ok, no 503 |
| B | threads 100 / asyncio 100 | 492/s / 470/s | 82 ms | 640 / 1,409 ms | **645 / 538 failed** |
| C | sequential | 0.3/s | 3.4 s | 3.5 s | all unknown |
| C | threads 20 / asyncio 20 | 6/s | 3.3 s | 3.6 s | all unknown |
| C | asyncio 200 | 55/s | 3.3 s | 3.6 s | all unknown |

- **At the same concurrency, threads and asyncio are equally fast.** Both wait for the same server. 230/s × 0.085 s ≈ 20 in flight: Little's law. Many people expect asyncio to win here.
- **p99 in scenario A** comes from the 2% of errors: a retry adds a wait and a second call. With 100 connections opened at once, some also had to repeat the connection attempt after 1 s.
- **Scenario B:** with concurrency 30, everything works. With 100, the server received 3,529 requests for 2,000 payments, and a third of the payments failed after three attempts. The retries added load to a server that was already full.
- **Scenario C:** three timeouts of 1 s plus the waits give 3.3 s per payment. 20 workers finish 20 / 3.3 = 6 payments per second instead of 230. The sequential client breaks first: 2,000 payments would take almost two hours. asyncio can afford 200 waiting calls easily. That makes the hang bearable but doesn't solve it. The solution is a circuit breaker, which stops calling after repeated failures.
- **Memory** with 20 workers: a peak of about 5 to 6 MB in `tracemalloc` for both, and about 6 MB more for the process. The difference appears at thousands of connections, not at 20.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. From the dependency: capacity 30, minus a reserve, divided by the number of instances of your service. The model doesn't change the number.
2. One shared `httpx.Client`. It is thread-safe, and threads can reuse each other's open connections. Set `max_connections` to at least the number of threads. The `requests` library doesn't promise that its `Session` is thread-safe; there, use one per thread.
3. Typical result: similar memory at this size. The asyncio version isn't much longer, but every library in the path must be async, and one blocking call stops everybody (D2.4).
4. For a payment API with a database and one or two outgoing calls per request, sync endpoints in a thread pool are enough for hundreds of requests per second. FastAPI runs `def` endpoints in a pool of 40 threads by default. Choose async when thousands of connections are open at the same time, or when the hung-dependency case must not use up the threads. In both cases the size of the database pool is the real limit.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. In the async version, put the semaphore around the complete payment with its retries. Around each attempt, more payments would be active than you think.
2. In `httpx`, `httpx.TransportError` is the parent of all connection and timeout errors.
3. Creating a client is expensive, because it loads the TLS certificates. A client per payment would dominate the measurement.

</details>

**If it doesn't work:** every payment is `unknown` in scenario A → you are still using port 18099. The asyncio version isn't faster than the sequential one → you `await` each payment in a loop instead of using `gather` or a `TaskGroup`.

**Done when**

- [ ] Table: model × scenario → throughput, p99, errors, peak memory, LOC
- [ ] One paragraph: "I'd choose … because …, and I'd change my mind if …"
- [ ] `evidence.py check` passes

**Say it:** "At equal concurrency they were equally fast in my test, about 230 authorizations per second with 20 in flight, because the acquirer is the limit. So I choose by the number of simultaneous waits and by the libraries. For this service I'd take … , and I'd size the concurrency to the acquirer and add a circuit breaker, because when it hung, throughput fell to 6 per second in both models."

**Feeds the lab:** ADR-010 with this table.

### P2.2 — The webhook dispatcher: one slow merchant must not hurt the rest
- **Type:** failure-first + build · **Time:** 150 min · **Tools:** several `flaky_server.py` instances, `chaos.py`
- **Question:** "Design a webhook delivery system. What happens when one merchant's endpoint is down?"
- **Hypothesis to write first:** p99 delivery latency for healthy merchants when 1 of 10 merchants is blackholed, with a single shared worker pool.

**Background.** A **webhook** is an HTTP request from your system to the merchant's server that reports an event, for example "payment 42 was captured". You don't control the other side. It can be slow, wrong or gone. A **bulkhead** is a separate pool of resources for each merchant, named after the walls in a ship that keep the water in one room. The merchant must know that the request comes from you, so you sign it with **HMAC-SHA256**: a hash calculated from the body and a secret key that only you and the merchant know. (More: `foundations/06_distributed_systems.md` §5.1 for retries, `week3_infra/06_networks.md` §8.2 for bulkheads and circuit breakers.)

**Build the wrong way** (40 min). A dispatcher reading 10 000 events (`datagen.py events`) and POSTing each to its merchant (10 merchants → 10 `flaky_server` ports, 8100–8109), with one shared `ThreadPoolExecutor(20)`, 30 s timeout, HMAC-SHA256 signature header.

1. Create the events without duplicates, so that counting is easy: `python harness/datagen.py events --n 10000 --dup-rate 0 --reorder-rate 0 --out data/ev10`. A line looks like this: `{"event_id": "evt_00001983", "account": "acc_0181", "seq": 13, "type": "debited", "amount_cents": 30344}`.
2. The merchant is the last digit of the account: `acc_0181` belongs to merchant 1, on port 8101. Merchant 5 is reached through the proxy, on port 18105.
3. Send events at a fixed rate, **200 per second**. Event number `i` is due at `start + i / 200`. **Delivery latency** is the time from this moment until the answer 2xx, so it includes the waiting time in your own queues. If you put all events into the pool at once, you measure only your batch.
4. The request: the body is the JSON of the event as bytes. The headers are `X-Signature` with `hmac.new(secret, body, hashlib.sha256).hexdigest()`, and `Idempotency-Key` with the `event_id`, so that the receiver can recognise repetitions.
5. After the run, print for each merchant: delivered, p50, p99. Then print `produced`, `delivered` and `pending`.

**Break it** (30 min).

```bash
for p in $(seq 8100 8109); do python harness/flaky_server.py --port $p --latency-ms 30 & done
python harness/fault_proxy.py --listen 18105 --target 127.0.0.1:8105 --blackhole &   # merchant 5 hangs
python harness/chaos.py set http://127.0.0.1:8103 '{"error_rate": 0.5}' --after 20 --duration 60
```

`seq 8100 8109` prints the ten port numbers, and the loop starts one server for each. The last command waits 20 s, makes half of merchant 3's requests fail for 60 s, and then restores the old setting. Start it in a second terminal together with the dispatcher. For a healthy baseline, switch the blackhole off first, and later on again, through the proxy's admin port:

```bash
curl -X POST localhost:19105/config -d '{"blackhole": false}'
```

Measure per-merchant delivery latency and throughput; watch the pool fill with threads stuck on merchant 5. Run each variant for at least 30 s (6,000 events).

**Decisions you make live**

1. Isolation: per-merchant queues / bulkheads, per-merchant concurrency caps, or a circuit breaker per endpoint?
2. Timeouts and retry schedule (1 m, 5 m, 30 m … ?), max attempts, dead-letter after N.
3. Ordering guarantees per merchant: needed or not?
4. Graceful shutdown on SIGTERM: finish in-flight, persist the rest, never lose an event.
5. Where retries are scheduled: in memory, in Postgres (`next_attempt_at`), or broker delays (ADR-008).

**Fix and re-measure** (60 min). Healthy merchants' p99 must stay near their normal latency while merchant 5 hangs. Send SIGTERM mid-run and prove nothing was lost (count received on all servers via `/stats` vs events produced).

The simplest repair that works in this experiment:

```text
one queue per merchant, two worker threads per merchant        (20 threads, as before)
timeout 2 s
after a failure: put the event back later, after 1, 2, 4, 8 s  (seconds instead of minutes, for the test)
after 5 failed attempts: dead-letter list
```

For the shutdown test: reset the counters of all servers with `for p in $(seq 8100 8109); do curl -s -X POST localhost:$p/reset; done`, start the dispatcher, and after 10 s run `kill -TERM <PID>`. The signal handler only sets a flag. Then the program stops reading events, the workers finish their current request, and everything not delivered is written to `pending.jsonl`. On the receiving side, the number of **different** events is `effects − duplicate_effects`, added over all ten servers:

```bash
for p in $(seq 8100 8109); do curl -s localhost:$p/stats; echo; done | python -c '
import json, sys
stats = [json.loads(line) for line in sys.stdin if line.strip()]
print(sum(s["effects"] - s["duplicate_effects"] for s in stats))'
```

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

30 seconds with 200 events per second:

| Variant | delivered of 6,000 | healthy merchants p50 | healthy merchants p99 |
|---|---|---|---|
| shared pool, all merchants healthy | all | 32 ms | 35 ms |
| shared pool, merchant 5 hangs, timeout 30 s | **383** | from 32 ms to 29 s | **about 29.7 s** |
| shared pool, merchant 5 hangs, timeout 2 s | 2,614 | about 8 s | about 18 s |
| queue + 2 workers per merchant, timeout 2 s, retries | 5,383 | 32 ms | **55 ms** |

- **The pool is full after one second.** Merchant 5 gets 20 events per second, and each blocks a thread for 30 s. After 20 such events no thread is left, and nine healthy merchants wait for one dead one.
- **A shorter timeout alone isn't enough.** Little's law: 20 events per second × 2 s = 40 threads needed for merchant 5 alone. The pool has 20.
- **With isolation** the healthy merchants don't notice anything. Of the 617 events not delivered, almost all belong to merchant 5.
- **Merchant 3**, with 50% errors, had a p50 of 69 ms and a p99 of 15 s. The retries repair its errors, at the price of time.
- **The queue of merchant 5 grows by 20 events per second.** In memory, this is the next outage. Isolation needs a limit: store the events in the database, and open a circuit breaker.
- **SIGTERM** after 10 s: produced 1,997, delivered 1,756, pending 241. 1,756 + 241 = 1,997. The servers counted 1,756 different events.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. A concurrency cap per merchant is the minimum. With thousands of merchants, a thread pair for each is too many; use a shared pool, and count the active requests per merchant before you take an event. A circuit breaker saves the pointless attempts: after several failures it sends nothing for a while, then one test request.
2. Timeout 5 to 10 s in reality, because merchants are slow. Retry with growing intervals over one to three days, with jitter. Then **dead-letter**: a separate list for events that need a human, with an alarm and a button for replay.
3. Strict order means that one failed event blocks all later ones of this merchant. Usually it is better to promise no order, and to send a sequence number or the time of the event, or to let the merchant fetch the current state.
4. As described above. A request in progress at the moment of a hard kill is an unknown outcome, and it will be sent again. So the promise is **at least once**, and the merchant must ignore repeated event ids.
5. In PostgreSQL: a table with `next_attempt_at` and `attempts`, and workers that take due rows with `FOR UPDATE SKIP LOCKED`. It survives restarts, and you can ask it questions. Memory loses the schedule at each deployment. Broker delays work too, but are harder to inspect.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. Sign exactly the bytes that you send. If you create the JSON a second time, spaces or the order of keys may differ, and the signature becomes wrong. With `httpx`, pass `content=body`, not `json=`.
2. To check a signature, use `hmac.compare_digest(a, b)`. A normal `==` stops at the first different character, and the time it needs can tell an attacker how much was right.
3. `curl -s 'localhost:8101/received?n=1'` shows the last request with headers and body. The server keeps only the last 1,000, so count with `/stats`.
4. For delays without a database, a thread with a `heapq` of `(due_time, event)` is enough.
5. `queue.get(timeout=0.2)` in the workers lets them look at the stop flag regularly.

</details>

**If it doesn't work:** `Address already in use` → servers from the last run; `lsof -i :8100` finds them. The process doesn't end after SIGTERM → a worker waits in a 30 s timeout. The numbers don't add up → an event in progress is counted neither as delivered nor as pending; remove it from `pending` only after the 2xx.

**Done when**

- [ ] Healthy-merchant p99 before/after isolation
- [ ] SIGTERM test: delivered + pending == produced
- [ ] Signature verified on the receiving side (`/received` shows the header; check it in a test)
- [ ] `evidence.py check` passes

**Say it:** "With one shared pool, a single hung endpoint used all 20 threads within a second, and the p99 of the healthy merchants went from 35 ms to 30 s. Separate queues with a cap per merchant brought it back to 55 ms. Around that I need short timeouts, retries with backoff stored in the database, a dead-letter list with an alarm, signed requests, and at-least-once delivery with an event id."

**Feeds the lab:** proof P6 and ADR-008.

### P2.3 — Leak hunt in a long-running consumer
- **Type:** failure-first · **Time:** 120 min · **Tools:** `datagen.py events`, `tracemalloc`, `bench.py --mem`
- **Question:** "Your worker's memory grows until it's OOM-killed every few hours. How do you find it?"
- **Hypothesis to write first:** which of three planted leaks grows fastest per million events.

**Background.** **OOM** means "out of memory": the kernel kills the process with SIGKILL, so there is no traceback in the log. **RSS** (resident set size) is the physical memory that the process occupies. `tracemalloc` counts only Python's allocations, but knows the line for each. A message broker usually delivers **at least once**, so the same event can arrive twice, and the consumer must recognise it. This is called **deduplication**. (More: `week2_python/05_internals_memory.md` §3.4 and §3.10, `week3_infra/05_unix.md` §1.3.)

**Build the wrong way** (30 min). A consumer reading `events.jsonl` (`datagen.py events --n 1000000`) that applies credits/debits and dedupes by `event_id`, with three leaks you write on purpose: an unbounded `seen` set, an `lru_cache(maxsize=None)` on a method that takes a large payload, and a list where you append every caught exception (with its traceback and frames) "for later reporting".

1. `python harness/datagen.py events --n 1000000 --out data/events` writes about 110 MB: 1,049,624 deliveries of 1,000,000 events. Each has an `account`, a sequence number `seq` per account, a `type` (`credited` or `debited`) and `amount_cents`.
2. The shape of the consumer, with a switch for each leak, so that you can measure them one by one:

```text
for each line of the file:
    event = parser.parse(line)                     # leak "cache": lru_cache(maxsize=None) on this method
    if event was seen before: continue             # leak "seen": a set of all event ids
    balances[account] += or -= amount
    if the number in event_id is divisible by 100:
        raise ValueError("merchant callback failed")   # AFTER the balance was changed
the caller catches ValueError                      # leak "errors": errors.append(exception)
```

3. At the end, compare `balances` with `final_balances` in `data/events/expected.json`.

**Break it** (30 min). Process 1 M events; every 100 000, take a `tracemalloc` snapshot and print the top 5 growth lines; record RSS (`resource.getrusage`).

Do this in **two separate runs**. `tracemalloc` needs memory for its own records, here several times more than the program. With all three leaks and a million events, it can fill your computer.

- **Run 1, RSS only:** all 1 M events, one leak at a time, then all three. For the current value, run `ps -o rss= -p <PID>` from the program with `subprocess` (in KB, on macOS and Linux). `resource.getrusage(resource.RUSAGE_SELF).ru_maxrss` is the *highest* value so far. It never falls, and its unit is bytes on macOS and KB on Linux.
- **Run 2, with `tracemalloc`:** all three leaks, only the first 200,000 lines. Take a snapshot every 50,000 events and compare it with the previous one, as in drill D2.8.

| Leak | RSS after 100 k | after 300 k | after 1 M | MB per 100 k events |
|---|---|---|---|---|
| `seen` | | | | |
| cache | | | | |
| exceptions | | | | |
| all three | | | | |
| repaired | | | | |

**Decisions you make live**

1. For dedupe: bounded LRU of recent ids (what's the risk?), sequence numbers per account (the datagen events carry `seq`), or a database inbox table with a unique key?
2. What to store about errors: the message and a counter, not the traceback.
3. How you'd catch this in production: memory metric + alert, `tracemalloc` on demand, or restarts as a mitigation (and why that's not a fix).

**Fix and re-measure** (40 min). Same 1 M events: flat memory and the final balances equal `expected.json`.

<details markdown="1">
<summary><strong>Expected results and why</strong> (open after measuring)</summary>

| Leak | RSS after 100 k | after 300 k | after 1 M | MB per 100 k events |
|---|---|---|---|---|
| `seen` | 19 MB | 34 MB | 99 MB | about 9 |
| cache | 107 MB | 302 MB | **996 MB** | about 99 |
| exceptions | 11 MB | 15 MB | 30 MB | about 2 |
| all three | 112 MB | 314 MB | 1,040 MB | about 103 |
| repaired | 9 MB | 9 MB | **9 MB** | 0 |

The program starts with 9 MB. The balances were correct in every variant.

- **The cache is the worst**, because it stores the complete line as the key and the parsed dictionary as the value: about 1 KB per event. It is also useless, because the same line almost never comes twice.
- **The set** needs about 90 bytes per event. It grows in jumps, because a set doubles its table when it is full.
- **The exceptions** grow slowly here, because only 1% of the events fail. Per piece they are the most expensive: about 2 KB each. An exception holds its traceback, the traceback holds the frames, and each frame holds all its local variables, including the line and the event. In an outage, when every event fails, this leak becomes the fastest. It then kills the worker in the middle of the incident.
- In the `tracemalloc` run the first line of the list is in the file `decoder.py` of the `json` module: the *place* where the memory was allocated, inside a library. It doesn't name the cache. Start with `tracemalloc.start(10)` to record 10 levels of callers, and compare with `"traceback"` instead of `"lineno"`.

</details>

<details markdown="1">
<summary><strong>Model answers for the decisions</strong> (open after writing yours)</summary>

1. **A bounded LRU** works only if repetitions come soon. In this file a repetition is at most 18 lines behind the original: a memory of 20 ids was enough, and with 5 ids 2,145 events were counted twice. A real broker can repeat a message after hours, for example after a restart. **Sequence numbers** need one number per account: everything up to *n* is done, plus a small set of numbers that came too early. This is exact, but only if the producer numbers without gaps. **The inbox table** has a unique key on `event_id`, and the insert happens in the same transaction as the change of the balance. It survives restarts and works with several workers. For money, choose this one, and delete old rows after the maximum repetition time of the broker.
2. A counter per type of error, the last few messages as text, and the details in the log. If you must keep the exception, format it with `traceback.format_exc()` and keep the string.
3. A graph of RSS with an alarm at, for example, 80% of the limit. A line that grows steadily and falls at each restart is a leak. A regular restart (as in gunicorn's `--max-requests`) gives you time, but the leak grows with the traffic, and one day the interval is too long. Write down who repairs it and by when.

</details>

<details markdown="1">
<summary><strong>Hints</strong></summary>

1. For sequence numbers: ignore the event if `seq <= done[account]` or if `seq` is in the set of early ones. Otherwise process it, add it to the set, and then move `done` forward as long as the next number is in the set.
2. Open the file with a `for` loop. `readlines()` would load 110 MB, and you would hunt this instead.
3. The order of credits and debits doesn't change the final sum. This is why the reordering is harmless here. A rule such as "never below zero" would make it harmful.

</details>

**If it doesn't work:** the balances are wrong → the exception is raised before the balance is changed, or duplicates are not recognised. RSS doesn't fall after the repair within the same run → Python keeps freed memory for later use; compare separate runs.

**Done when**

- [ ] Memory per 100 k events, before and after, for each leak
- [ ] Final balances match `expected.json` (correctness kept while fixing memory)
- [ ] `evidence.py check` passes

**Say it:** "First I look at whether RSS grows with the number of messages or with time. Then I compare two tracemalloc snapshots to find the line that allocates, and follow the referrers to find who holds the objects. In my test an unbounded cache on a method cost 100 MB per 100,000 events, and a list of exceptions kept whole stack frames alive. The fix is a bounded structure or a table, plus a memory alert, not a nightly restart."

**Feeds the lab:** the inbox table decision for proof P3 (duplicate and out-of-order events).

---

## Exam gate

- [ ] D2.1, D2.4 and D2.8 done (the exam leans on them)
- [ ] P2.1 and one other project pass `evidence.py check`
- [ ] Your "threads or asyncio" answer recorded in the interview simulator, citing P2.1's numbers
- [ ] Then: `exams/EXAM_week2.md`
