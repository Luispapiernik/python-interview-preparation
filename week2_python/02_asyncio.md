# Day 9 — asyncio and Event Loops

> Your interview record lists: *"AsyncIO"*, *"Async Programming"*, and — notably — *"When to create two event loops."* That last one is an unusual, specific question. It was also the **only** thing tested under Python Web Frameworks (*"I just tested the AsyncIO knowledge"*), so this topic is clearly one they care about.

---

## 1. The model in one paragraph

asyncio is **single-threaded cooperative multitasking.** One thread, one event loop, many coroutines. A coroutine runs until it hits an `await` on something not yet ready, at which point it **yields control back to the loop**, which runs another ready coroutine. There is no pre-emption — a coroutine that never awaits never yields, and the entire loop stalls.

**Why it beats threads for high-concurrency I/O:** no per-connection OS thread (each reserves megabytes of virtual stack and costs a kernel context switch to schedule), and no locks needed for most shared state, because there's only one thread and switches happen only at explicit `await` points. Ten thousand idle WebSocket connections are ten thousand small coroutine objects, not ten thousand threads.

**Why it's not a universal answer:** it needs async-native libraries all the way down. One synchronous `requests.get()` inside a coroutine blocks *everything*.

### What the event loop actually does — the "under the hood" answer

The loop is a `while True` around three steps:

1. **Run every callback that is ready**, one after another (that's where your coroutines execute).
2. **Work out how long it may sleep** — until the earliest scheduled timer (`asyncio.sleep`, timeouts), or zero if something is already ready.
3. **Ask the operating system which sockets are ready** — `epoll` on Linux, `kqueue` on macOS, via the `selectors` module — waiting at most that long. For every ready socket, schedule the callback that was waiting on it. Back to 1.

And a coroutine is driven by its **Task**: the Task calls `coro.send(None)`; the coroutine runs until it awaits something that isn't ready — ultimately a low-level **Future** (e.g. "data available on this socket"). The coroutine suspends, handing that Future up to the Task; the Task registers "resume me" as a callback on it. When the selector reports the socket readable, the Future gets its result, the callback is scheduled, and in the next iteration the Task calls `send()` again, resuming the coroutine exactly after its `await`.

> 🎯 **Say this:** "The event loop is a loop over a ready queue and the OS's readiness API — epoll or kqueue. Coroutines are generators under the hood: a Task steps the coroutine until it awaits a Future that isn't done, then parks it until the selector or a timer resolves that Future. That's why one blocking call stalls everything — while your code runs, nobody is calling `epoll`."

(`uvloop` replaces this loop with one built on libuv — the same model, implemented in C, typically 2–4× faster for network-heavy services.)

---

## 2. Coroutines, tasks, and futures — the distinction that gets tested

```python
async def fetch(): ...

coro = fetch()          # A coroutine object. NOTHING HAS RUN YET.
task = asyncio.create_task(coro)   # Scheduled on the loop. NOW it will run.
result = await task
```

| Object | What it is |
|---|---|
| **Coroutine** | The result of calling an `async def` function. Inert until awaited or scheduled. |
| **Task** | A coroutine *wrapped and scheduled* on the loop. A subclass of Future. Runs concurrently. |
| **Future** | A low-level placeholder for a result that will exist later. You rarely create these directly. |

> 🎯 **The distinction interviewers probe:** "`await coro` runs it *now* and waits — that's sequential. `create_task(coro)` schedules it to run *concurrently* and gives you a handle. If you write `await` in a loop over ten fetches, you've written sequential code with async syntax and gained nothing. That's the most common asyncio mistake I see."

```python
# ❌ Sequential — 10 seconds
for url in urls:
    await fetch(url)

# ✅ Concurrent — ~1 second
await asyncio.gather(*[fetch(url) for url in urls])

# ✅ Better (3.11+) — structured concurrency, cancels siblings on failure
async with asyncio.TaskGroup() as tg:
    tasks = [tg.create_task(fetch(url)) for url in urls]
```

### `gather` vs `TaskGroup` — the modern answer

| | `gather` | `TaskGroup` (3.11+) |
|---|---|---|
| On child exception | The first exception propagates to whoever awaits `gather`, but **the other tasks keep running** (orphans). With `return_exceptions=True` exceptions are returned as results instead | **All siblings cancelled**, then an `ExceptionGroup` raised |
| Structure | Flat list of results | Scoped block; nothing outlives it |
| Recommendation | Legacy / when you want partial results | **Default choice** |

**Saying "I'd use `TaskGroup` on 3.11+" is a currency signal.** The reason is real: with `gather`, one failing task leaves its siblings running as orphans, leaking work and connections.

Also 3.11+: `asyncio.timeout()` as a context manager, which is cleaner than `wait_for`:

```python
async with asyncio.timeout(5):
    await slow_operation()
```

---

## 3. 🎯 "When would you create two event loops?"

**They asked you this. Here's the answer.**

The honest headline first:

> "In a normal application, you shouldn't. **One event loop per thread is the design** — `asyncio.run()` creates one, runs your main coroutine, and closes it. Creating a second loop in the same thread is almost always a bug, and you'll get `RuntimeError: This event loop is already running` if you try to nest them.
>
> But there are a few legitimate cases:"

**1. One loop per thread, for isolation.**
Each thread can have its own loop. Useful when you're embedding async code inside a fundamentally threaded application — a GUI, or a legacy sync service where you want an async subsystem without rewriting everything.

```python
def run_loop_in_thread(coro):
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()

threading.Thread(target=run_loop_in_thread, args=(worker(),)).start()
```

**2. Bridging sync and async code — the most common real case.**
A synchronous framework (Django's sync views, a Celery task, a CLI tool) needs to call an async library. You run a loop in a dedicated thread and submit work to it:

```python
# From a sync context, submit to a loop running in another thread
future = asyncio.run_coroutine_threadsafe(coro, loop)
result = future.result(timeout=10)   # blocks this (sync) thread only
```

`run_coroutine_threadsafe` is **the** thread-safe way in. Note also its inverse, `loop.call_soon_threadsafe()`, for scheduling a plain callback onto a loop from another thread. **Almost every other loop method is not thread-safe.**

**3. Isolating a blocking or crash-prone subsystem.**
If one subsystem has a library that occasionally blocks, giving it its own loop in its own thread means it degrades alone instead of stalling your main loop.

**4. Testing.**
Each test gets a fresh loop so state doesn't leak between tests. `pytest-asyncio` does this for you — which is why you get `RuntimeError: Event loop is closed` when a fixture outlives its loop.

**5. Multi-process servers.**
Gunicorn with uvicorn workers runs **one loop per worker process** — this is how you get multi-core utilisation out of an async app. Not "two loops in one process," but it's usually what the interviewer is fishing for when they ask about scaling async.

**The anti-pattern to name:** *"What you should never do is call `asyncio.run()` inside a running loop, or use `nest_asyncio` to force nesting. `nest_asyncio` monkey-patches the loop to allow re-entrancy and it breaks in subtle ways. If you find yourself needing it, the real problem is a sync/async boundary in the wrong place."*

---

## 4. Blocking the loop — the failure mode that matters

```python
# ❌ Stalls the ENTIRE loop for 5 seconds. Every other coroutine is frozen.
async def bad():
    time.sleep(5)                 # blocking sleep
    requests.get(url)             # blocking HTTP
    heavy_computation()           # blocking CPU

# ✅
async def good():
    await asyncio.sleep(5)
    async with aiohttp.ClientSession() as s:
        await s.get(url)
    await asyncio.to_thread(heavy_computation)      # 3.9+, offloads to a thread pool
```

**Offloading correctly:**

```python
# I/O-bound blocking call (a sync DB driver, a legacy SDK) → thread
result = await asyncio.to_thread(blocking_io_fn, arg)

# CPU-bound → process pool, because a thread still holds the GIL
loop = asyncio.get_running_loop()
with ProcessPoolExecutor() as pool:
    result = await loop.run_in_executor(pool, cpu_heavy_fn, arg)
```

> 🎯 **This is the sentence that ties Day 8 and Day 9 together:** "asyncio and the GIL are orthogonal. asyncio is single-threaded, so the GIL never contends — but that also means a CPU-bound coroutine blocks everything, and offloading it to a *thread* doesn't help either, because the GIL is still there. CPU-bound work in an async app has to go to a process pool."

**Detecting a blocked loop in production:**

```python
asyncio.run(main(), debug=True)            # or run with PYTHONASYNCIODEBUG=1
# Logs: "Executing <Task...> took 0.512 seconds"

# inside main(), to tighten the threshold (default 0.1 s):
asyncio.get_running_loop().slow_callback_duration = 0.05
```

In production, measure **event-loop lag** instead: a background task that does `await asyncio.sleep(0.5)` and records how late it woke up. Lag that tracks your request latency means something is blocking the loop.

---

## 5. Cancellation and cleanup — where senior candidates separate

```python
async def worker():
    try:
        await long_operation()
    except asyncio.CancelledError:
        await cleanup()       # do your cleanup
        raise                 # ⚠️ ALWAYS re-raise
```

**Never swallow `CancelledError`.** Swallowing it means the task refuses to die, `TaskGroup` shutdown hangs, and your service won't terminate gracefully. Since Python 3.8 `CancelledError` inherits from `BaseException`, not `Exception`, specifically so a bare `except Exception:` doesn't accidentally eat it.

**The gotcha:** `asyncio.wait_for` cancels the inner task on timeout, so the timeout surfaces as `TimeoutError` in the caller but as `CancelledError` inside the coroutine.

**Fire-and-forget tasks get garbage collected.** This one is genuinely surprising:

```python
# ❌ The loop holds only a weak reference — this task can vanish mid-execution
asyncio.create_task(background_job())

# ✅ Keep a strong reference
_tasks = set()
task = asyncio.create_task(background_job())
_tasks.add(task)
task.add_done_callback(_tasks.discard)
```

Mentioning this is a strong signal — it's a documented caveat that bites people in production and almost nobody knows it.

---

## 6. Async iteration, context managers, and synchronisation

```python
async def stream():                     # async generator
    for i in range(3):
        await asyncio.sleep(0.1)
        yield i

async for x in stream(): ...

class Conn:                             # async context manager
    async def __aenter__(self): ...
    async def __aexit__(self, *exc): ...

async with Conn() as c: ...

# asyncio's own primitives — NOT interchangeable with threading's
lock = asyncio.Lock()        # must be awaited; threading.Lock would block the loop
sem  = asyncio.Semaphore(10) # the standard way to bound concurrency
queue = asyncio.Queue()
```

**Bounding concurrency is a practical must** — unbounded `gather` over 10,000 URLs will exhaust file descriptors:

```python
sem = asyncio.Semaphore(20)
async def bounded(url):
    async with sem:
        return await fetch(url)
await asyncio.gather(*[bounded(u) for u in urls])
```

> **Never use `threading.Lock` in async code.** It blocks the OS thread, which *is* the event loop, which deadlocks everything. `asyncio.Lock` yields instead.

### Backpressure — don't let a fast producer drown a slow consumer

An unbounded `asyncio.Queue()` accepts items forever: if the producer (reading from a socket, a file, a broker) is faster than the consumers, memory grows until the process is killed. A **bounded** queue turns that into backpressure — `await queue.put(item)` simply waits when the queue is full, which slows the producer to the consumers' pace:

```python
queue: asyncio.Queue[Event] = asyncio.Queue(maxsize=1000)

async def producer(source):
    async for event in source:
        await queue.put(event)          # suspends while 1000 items are waiting

async def consumer():
    while True:
        event = await queue.get()
        try:
            await handle(event)
        finally:
            queue.task_done()

async def main(source):
    async with asyncio.TaskGroup() as tg:
        workers = [tg.create_task(consumer()) for _ in range(20)]
        await producer(source)
        await queue.join()              # every item has been processed
        for w in workers:
            w.cancel()                  # consumers loop forever; cancelling them lets the TaskGroup exit
```

The same idea appears everywhere: a semaphore bounds concurrent calls, a bounded queue bounds buffered work, TCP's receive window bounds bytes in flight (tooling, Day 1).

---

## 7. Connect to your work

> "At Guane I built FastAPI microservices with Celery and RabbitMQ for async task queues, and the boundary between them is exactly the sync/async question. FastAPI endpoints are coroutines; Celery workers are synchronous processes. So the design decision is what belongs in the request path as an awaited I/O call versus what gets handed off to a queue — and the rule I use is that anything CPU-bound or longer than the request timeout goes to the queue, because holding an event loop slot for it starves every other request.
>
> The bug I've seen most often is a synchronous database driver inside an async endpoint. It looks correct, tests pass under low load, and then under concurrency the whole service serialises because every request blocks the single loop thread. The tell is that latency degrades linearly with concurrency instead of staying flat."

---

## 8. Lab

```python
"""Prove each concept. Run and read the timings."""
import asyncio, time

async def work(n, d=0.5):
    await asyncio.sleep(d)
    return n

async def main():
    # 1. Sequential vs concurrent
    t = time.perf_counter()
    for i in range(5): await work(i)
    print(f"sequential : {time.perf_counter()-t:.2f}s")   # ~2.5s

    t = time.perf_counter()
    await asyncio.gather(*[work(i) for i in range(5)])
    print(f"gather     : {time.perf_counter()-t:.2f}s")   # ~0.5s

    # 2. Blocking the loop
    t = time.perf_counter()
    async def blocker():
        time.sleep(1)            # ❌ blocking
    await asyncio.gather(blocker(), work(0))
    print(f"blocked    : {time.perf_counter()-t:.2f}s")   # ~1.5s: work(0) couldn't even start its sleep until the blocker finished

    # 3. to_thread rescues it
    t = time.perf_counter()
    await asyncio.gather(asyncio.to_thread(time.sleep, 1), work(0))
    print(f"to_thread  : {time.perf_counter()-t:.2f}s")   # ~1.0s: both ran concurrently, the loop stayed free

    # 4. TaskGroup cancels siblings on failure
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(work(1, 5))
            tg.create_task(fail())
    except* ValueError as eg:
        print(f"TaskGroup  : cancelled siblings, caught {eg.exceptions}")

async def fail():
    await asyncio.sleep(0.1)
    raise ValueError("boom")

asyncio.run(main())
```

Also do:

- Run with `PYTHONASYNCIODEBUG=1` and watch the slow-callback warnings appear for the blocking case.
- Write the `run_coroutine_threadsafe` bridge from §3 and confirm it works from a plain sync function.
- Write a `Semaphore`-bounded fetcher over 200 URLs and observe the concurrency ceiling.

---

## 9. Self-check

1. Coroutine vs Task vs Future.
2. Why does `for url in urls: await fetch(url)` give you no concurrency?
3. `gather` vs `TaskGroup` — what happens to siblings when one fails?
4. **When would you create two event loops?** Give three legitimate cases and one anti-pattern.
5. What's `run_coroutine_threadsafe` for, and why do you need a special function?
6. A CPU-bound function in a coroutine — where do you offload it, and why not a thread?
7. Why must you re-raise `CancelledError`?
8. Why does `CancelledError` inherit from `BaseException`?
9. What happens to a `create_task` result you don't keep a reference to?
10. Why is `threading.Lock` catastrophic in async code?
11. How do you detect a blocked event loop in production?
12. Describe one iteration of the event loop, and how a Task resumes a coroutine after `await`.
13. What is backpressure, and how does a bounded `asyncio.Queue` provide it?

**Tomorrow: decorators, closures, and exceptions — all three were live-coding topics in your interview.**
