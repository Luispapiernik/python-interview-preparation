# Week 2 Exam — Answer Key

> Grade honestly. Fluency counts: the feedback word was *"struggled"* — a correct-but-hesitant A1 still means redoing Day 8's rehearsal block.
>
> Each answer has a model answer you can say aloud, the reasoning, a **Marking** list that adds up to the points of the question, the usual wrong answers, and where to re-read.

---

## Section A (35 pts)

### A1 — The GIL (10 pts)

**Model answer.** "The GIL, the global interpreter lock, is a mutex in CPython that lets only one thread execute Python bytecode at a time, also on a machine with many cores.

It exists because CPython manages memory with reference counting, and changing a counter is not atomic. Without protection, two threads could lose an update of a counter: an object is freed too early, or never. One lock per object was tried and made single-threaded code much slower. One global lock is cheap, and it makes C extensions simple.

In practice, threads bring no speed-up for CPU-bound Python code. They take turns. For I/O-bound work they help a lot, because the GIL is released while a thread waits for a socket or a file. So: threads or asyncio for waiting, processes for computing.

Python 3.13 shipped a free-threaded build, without the GIL, as an experiment (PEP 703). Since 3.14 this build is officially supported (PEP 779), but it is still a separate build and not the default. So the GIL is becoming optional. It has not disappeared."

**Why it is right, step by step.**

1. *What a reference count is:* every object stores how many references point to it. `b = a` adds one. At zero, the object is freed.
2. *The lost update inside the interpreter:* threads 1 and 2 both read count 2 and both write 3. The correct value is 4. Later the count reaches zero while somebody still uses the object, and the process crashes.
3. *Why threads alternate:* a thread that wants to run waits up to 5 ms (the *switch interval*) and then asks the running thread to give the GIL up.
4. *How the free-threaded build does it:* mostly *biased reference counting* (the owning thread uses a cheap counter, other threads a slower atomic one), objects that are never freed, and small locks inside lists and dicts. Single-threaded code becomes slower, on average between about 1% and 8% depending on the platform (documentation of 3.15).
5. *3.15* (October 2026) keeps it optional and adds a stable binary interface for extensions of this build.

**Marking (10 pts).**

- 3 pts: *what*: a mutex (1), in CPython, not in the language (1), one thread executes *bytecode* at a time (1).
- 2 pts: *why*: reference counts must not be damaged (1½); a single lock keeps single-threaded code fast or extensions simple (½).
- 3 pts: *practice*: no CPU parallelism (1), released during blocking I/O (1), therefore processes for CPU work (1).
- 2 pts: 3.13 experimental (1); 3.14 officially supported, separate build, not the default (1).

**Usual wrong answers.**

- *"Python can't do multithreading."* It can, and it is useful for waiting.
- *"The GIL was removed in 3.13 (or 3.14)."* The normal download still has it.
- *"The GIL makes my code thread-safe."* See A3.

**Re-read.** `week2_python/01_gil_threading_multiprocessing.md` §2 and §3.5.

### A2 — GIL release points (5 pts)

**Model answer.** "One: around blocking calls, such as sockets, files, `time.sleep`, or waiting for a lock. Two: inside C code that gives it up on purpose while it computes, for example NumPy on large arrays, `hashlib` on large data, or `zlib`. Three: on request. When another thread has waited for the switch interval, 5 ms by default, it asks, and the running thread releases the GIL at the next check point."

**Why it is right, step by step.** The rule behind one and two is the same: code that does not touch Python objects does not need the GIL. While the operating system waits for a network answer, no reference count changes.

Number three is often told wrongly as "every 5 ms". Without a waiting thread nothing is released. And the running thread looks at the request only at certain places in the bytecode: at the jump back of a loop, at the start of a Python function, and after calls. One long C call that keeps the GIL, such as sorting ten million numbers, can't be interrupted.

`sys.setswitchinterval()` changes the 5 ms. You rarely need it.

**Marking (5 pts).** 1½ pts for each of the three, ½ pt for a concrete example of blocking I/O or of a C extension.

**Usual wrong answers.**

- *"When the thread finishes."* True and useless: the interesting cases are the ones before.
- *"At every bytecode instruction."* Then `x += 1` would be even less safe, and everything would be slow.
- *"When I use `await`."* That switches between coroutines in the *same* thread. It has nothing to do with the GIL.

**Re-read.** `week2_python/01_gil_threading_multiprocessing.md` §2.4 and §2.5.

### A3 — `counter += 1` (5 pts)

**Model answer.** "No. It compiles to several instructions: load the value, add one, store the result. The GIL protects each instruction, not the sequence. If a thread switch happens between the load and the store, both threads load 5 and both store 6, and one update is lost. I need a `threading.Lock` around the whole operation."

**Why it is right, step by step.**

```python
import dis

counter = 0


def increment() -> None:
    global counter
    counter += 1


names = [i.opname for i in dis.get_instructions(increment)]
print([n for n in names if n in ("LOAD_GLOBAL", "STORE_GLOBAL")])
```

```text
['LOAD_GLOBAL', 'STORE_GLOBAL']
```

`dis` shows the bytecode of a function. The addition stands between the two (its name differs between versions). Reading and writing are separate instructions, and that is all you need for the argument.

**The nuance that impresses.** On the normal build, CPython 3.10 and later looks for a switch request only at the end of a loop pass, at function starts and after calls. None of these places lies between this load and this store. So a test with a bare `counter += 1` usually prints the right number. That is an accident of the implementation. Put a call between the read and the write, or run it on the free-threaded build, and updates vanish.

**Marking (5 pts).**

- 1 pt: "no".
- 2 pts: load, add, store as separate instructions.
- 1 pt: the interleaving with a lost update.
- 1 pt: a lock, or a design without shared state such as a `queue.Queue`.

**Usual wrong answers.**

- *"Yes, because of the GIL."* It protects the interpreter's structures.
- *"I tested it with a million iterations and it was right."* See the nuance. A passing test proves nothing about a race.
- *"`counter` is an `int`, and ints are immutable, so it is safe."* The object is immutable. The *name* `counter` is what both threads rebind.

**Re-read.** `week2_python/01_gil_threading_multiprocessing.md` §5.1 and §5.2.

### A4 — Threads vs processes vs asyncio (5 pts)

**Model answer.** "I ask first: does the program compute or wait? Computing in Python: processes, because each has its own interpreter and GIL. Waiting with a moderate number of connections, or with libraries that block: threads. Waiting with thousands of connections and async libraries: asyncio. Examples: rendering PDFs goes to a `ProcessPoolExecutor`. Calling 20 slow REST APIs with a synchronous client: threads. A WebSocket gateway with 10,000 open connections: asyncio."

**Why it is right, step by step.**

| | Processes | Threads | asyncio |
|---|---|---|---|
| Runs Python code in parallel | yes | no (default build) | no |
| Cost per unit | tens of MB, start-up time | a stack and OS scheduling | a few KB per task |
| Passing data | pickled and copied | shared memory | shared memory |
| Switches | the operating system, any time | the operating system, any time | only at `await` |
| Typical bug | too much copying | race condition | one blocking call stops everything |

*Mixed work* is the normal case in services: asyncio or threads in front, and a process pool or a job queue for the heavy computation behind it.

**Marking (5 pts).**

- 2 pts: the rule: compute → processes; wait → threads or asyncio, separated by the number of connections or by the available libraries.
- 3 pts: one fitting scenario each.

**Usual wrong answers.**

- *"asyncio is faster than threads."* Each single request takes just as long. asyncio *holds* many waiting requests more cheaply.
- *"asyncio uses all cores."* One loop runs in one thread, on one core.

**Re-read.** `week2_python/01_gil_threading_multiprocessing.md` §3.4; `week2_python/02_asyncio.md` §1.7.

### A5 — Start methods (5 pts)

**Model answer.** "`fork`, `spawn` and `forkserver`. `fork` copies the parent process with its memory. `spawn` starts a new, empty interpreter that imports the program again. `forkserver` starts one clean helper process early, and each new worker is forked from that helper. Since Python 3.14 the default on Linux is `forkserver`; before, it was `fork`. The reason: forking a process that has several threads is unsafe. Only the thread that calls fork exists in the child, but the locks of the other threads are copied in their current state. If one was held, nobody in the child will ever release it, and the child hangs."

**Why it is right, step by step.**

```text
parent:  thread 1 calls fork()          thread 2 holds the logging lock
child:   thread 1 only                  lock = held, owner does not exist → the first log call waits for ever
```

| Method | Start | Child gets | Needs picklable arguments |
|---|---|---|---|
| `fork` | under 1 ms | the parent's whole memory, copied on write | no |
| `spawn` | slow: new interpreter + imports | nothing; imports your module | yes |
| `forkserver` | first use slow, then quick | the clean state of the server; imports your module | yes |

macOS and Windows use `spawn` by default.

*What the change breaks:* a global variable that the parent changed at run time is no longer visible in the child. There is no error, only the old value. Pass the value as an argument.

**Marking (5 pts).**

- 1½ pts: three names with a correct description (½ each).
- 1½ pts: default `forkserver` since 3.14 (1), before it `fork` (½).
- 2 pts: threads + fork (1), a lock that is copied while held → deadlock (1).

**Usual wrong answers.**

- *"The default is `spawn` now."* That is macOS and Windows.
- *"They changed it because fork is slow."* It is the fastest. The reason is safety.

**Re-read.** `week2_python/01_gil_threading_multiprocessing.md` §6.2 to §6.4.

### A6 — `__main__` guard and Manager (5 pts)

**Model answer.** "With `spawn` and `forkserver`, the child imports my main module to find the function it shall run. Importing executes the file. Without the guard, the line that starts the processes runs again in the child. Python detects this and raises a `RuntimeError`. In the child the module is not called `__main__`, so the guarded block is skipped. The two costs of `Manager().dict()`: every access is a message to a separate server process and back, and every value is pickled and unpickled. A consequence is that changing a nested list inside it is lost, unless I assign it again."

**Why it is right, step by step.**

```python
from multiprocessing import Manager

if __name__ == "__main__":
    with Manager() as manager:
        shared = manager.dict()
        shared["errors"] = []
        shared["errors"].append("timeout")       # changes a local copy
        print(shared["errors"])
        errors = shared["errors"]                # fetch a copy, change it, send it back
        errors.append("timeout")
        shared["errors"] = errors
        print(shared["errors"])
```

```text
[]
['timeout']
```

`shared` is a **proxy**, an object that forwards each operation. `shared["errors"]` fetches the list, which arrives as a copy. `append` changes that copy, and nobody sends it back. The chapter measured about 34 µs per write against 0.05 µs for a normal dict, a factor of about 700.

**Marking (5 pts).**

- 2½ pts: the child imports the main module (1), importing executes it (½), so it would start processes again; Python stops with an error (1).
- 2½ pts: round trip to a server process per access (1); pickling (1); nested changes are lost, or "collect locally and return once" (½).

**Usual wrong answers.**

- *"The guard prevents an endless chain of new processes."* It did historically. Today Python raises `RuntimeError` first. Say both.
- *"`Manager().dict()` is shared memory."* `multiprocessing.shared_memory` is. The manager is a small server.
- *"Each single access is safe, so `d[k] += 1` is safe."* It is a read and a write: the race of A3 again. Use a `manager.Lock()`.

**Re-read.** `week2_python/01_gil_threading_multiprocessing.md` §6.4 and §6.6.

---

## Section B (25 pts)

### B1 — Coroutine vs Task vs Future (5 pts)

**Model answer.** "Calling an `async def` function gives me a *coroutine*: a paused function that has not started. A *Task* is a coroutine that the event loop runs on its own, next to others. A *Future* is a box for a result that comes later; a Task is a Future. `for u in urls: await fetch(u)` is sequential, because `await` waits until this fetch has finished before the loop creates the next one. Concurrency begins when several tasks exist at the same time, with a `TaskGroup` or `gather`."

**Why it is right, step by step.**

```python
import asyncio
import time


async def fetch(i: int) -> int:
    await asyncio.sleep(0.1)            # stands for the network
    return i


async def main() -> None:
    start = time.perf_counter()
    for i in range(5):
        await fetch(i)
    print(f"loop with await: {time.perf_counter() - start:.1f} s")

    start = time.perf_counter()
    await asyncio.gather(*(fetch(i) for i in range(5)))
    print(f"gather:          {time.perf_counter() - start:.1f} s")


asyncio.run(main())
```

```text
loop with await: 0.5 s
gather:          0.1 s
```

`gather` wraps each coroutine in a Task before it waits for any. While one task waits at its `await`, the loop runs the next.

**Marking (5 pts).**

- 3 pts: coroutine, Task, Future (1 each).
- 2 pts: each `await` finishes before the next coroutine is created (1); create the tasks first, then wait (1).

**Usual wrong answers.**

- *"`await` starts the function in the background."* `await` waits. `create_task` starts something in the background.
- *"`async` makes it parallel."* It is concurrency in one thread.
- *Forgetting to keep the task:* the loop holds only a weak reference to a task from `create_task`, so keep it in a variable or a set.

**Re-read.** `week2_python/02_asyncio.md` §2.1, §2.2 and §5.5.

### B2 — Two event loops (8 pts)

**Model answer.** "Normally never. The rule is one loop per thread: `asyncio.run` creates it, runs the main coroutine and closes it. All legitimate cases use a second thread or process. First, a *bridge*: synchronous code, for example a task of the job-queue library Celery, needs an async client. I run a loop in a background thread and submit coroutines with `asyncio.run_coroutine_threadsafe`. Second, an async subsystem inside a threaded or GUI application, whose main thread is busy with its own work. Third, isolation: a part that sometimes blocks gets its own thread and loop, so that it doesn't stop the main one. The anti-pattern is nesting: calling `asyncio.run` while a loop is running in the same thread. It raises a `RuntimeError`, and patching it away with `nest_asyncio` only hides that my border between sync and async code is in the wrong place."

**Why it is right, step by step.**

```python
import asyncio


async def inner() -> int:
    return 1


async def outer() -> None:
    coro = inner()
    try:
        asyncio.run(coro)               # a second loop in the same thread
    except RuntimeError as error:
        print(error)
        coro.close()                    # the coroutine never ran: close it to avoid a warning
    print(await inner())                # the right way: just await it


asyncio.run(outer())
```

```text
asyncio.run() cannot be called from a running event loop
1
```

1. A loop is "take the next ready task, run it until its next `await`, repeat". This needs the thread. Two such loops in one thread can't both run, so the second gives no concurrency.
2. Two threads can each run a loop. But both share one GIL, so the isolation of case three works for blocking *waits*, not for heavy computation. That needs a process.
3. Locks, queues and connection pools belong to the loop in which they are used. Never share them between loops.

**Also accepted as legitimate:** one loop per test (`pytest-asyncio`), and one loop per worker process to use all cores (`uvicorn --workers 4` starts a web server with four of them). Several calls of `asyncio.run` one *after* another are allowed too, but at each moment there is only one loop, so this is a weak example.

**Marking (8 pts).**

- 1 pt: the default: one loop per thread, usually one per process.
- 4½ pts: three legitimate scenarios (1 each) with the reason (½ each).
- 2½ pts: the anti-pattern: nested loops in one thread (1), what happens (½), why it makes no sense, or what to do instead (1).

**Usual wrong answers.**

- *"Two loops to be twice as fast."* Not in the default build: one GIL.
- *"One loop for the database and one for HTTP."* One loop handles both. That is its purpose.

**Re-read.** `week2_python/02_asyncio.md` §3.

### B3 — gather vs TaskGroup (4 pts)

**Model answer.** "If one task fails, `gather` raises that exception to the caller at once, and the other tasks *keep running* without anybody watching them. A `TaskGroup`, new in Python 3.11, *cancels* the siblings, waits until they have finished their cleanup, and raises an `ExceptionGroup`. My default is the `TaskGroup`, because no task can outlive the block. I use `gather(..., return_exceptions=True)` when I want every result, also when some calls fail."

**Why it is right, step by step.** An order starts two steps at once: reserve the stock and charge the card. The card is declined.

- `gather`: the caller gets "declined" and answers the customer. The orphaned task still reserves the stock, 100 ms later.
- `TaskGroup`: the reservation receives `CancelledError` at its `await`, can clean up, and only then does the error reach the caller.

The group may contain several failures, so you handle it with `except* ValueError`. A plain `except ValueError` does not match an `ExceptionGroup`.

**Marking (4 pts).**

- 1 pt: `gather`: siblings continue.
- 1½ pts: `TaskGroup`: siblings are cancelled (½), it waits for them (½), `ExceptionGroup` (½).
- 1½ pts: default `TaskGroup` with a reason (1); when `gather` fits (½).

**Usual wrong answers.**

- *"`gather` cancels the others."* Only if the `gather` call itself is cancelled from outside.
- *"With `return_exceptions=True` errors are handled."* They are *returned* in the list. If you don't look at them, they are lost.

**Re-read.** `week2_python/02_asyncio.md` §2.3.

### B4 — CPU-bound in a coroutine (4 pts)

**Model answer.** "To a process pool: `await loop.run_in_executor(process_pool, fn, arg)`. A thread pool is the wrong answer because the worker thread needs the GIL to compute. It doesn't get faster, and the event loop's thread has to compete for the GIL, so all other requests get slower. Threads solve *blocking waits*, processes solve *computing*. For long jobs I use a job queue and answer 'accepted'."

**Why it is right, step by step.**

```python
import asyncio
from concurrent.futures import ProcessPoolExecutor


def score(n: int) -> int:                       # top level, so that it can be pickled
    return sum(i * i for i in range(n))


async def main() -> None:
    loop = asyncio.get_running_loop()
    with ProcessPoolExecutor(max_workers=2) as pool:   # in a service: created once at start-up
        print(await loop.run_in_executor(pool, score, 1_000))


if __name__ == "__main__":
    asyncio.run(main())
```

```text
332833500
```

The chapter measured four such computations with a larger `n`. In threads: 0.71 s in total, and the loop was up to 65 ms late. In processes: 0.18 s, and 1 ms late. Computing directly in the coroutine is the worst: the loop stands still for the whole time.

**Marking (4 pts).**

- 2 pts: process pool through `run_in_executor` (1½), or a job queue for long work (½).
- 2 pts: the thread needs the GIL, so there is no speed-up (1), and the loop is slowed down (1).

**Usual wrong answers.**

- *"`asyncio.to_thread` solves it."* It is right for a blocking library. For computing it only turns a full stop into a slow-down.
- *"Put `await asyncio.sleep(0)` into the loop."* The other tasks run in between, but the work still uses the one thread.
- *The exception to mention:* if the function spends its time in C code that releases the GIL, such as NumPy or `hashlib` on large data, a thread is fine.

**Re-read.** `week2_python/02_asyncio.md` §4.3 and §4.4.

### B5 — CancelledError (4 pts)

**Model answer.** "`task.cancel()` is a request. asyncio raises `CancelledError` inside the task, at the `await` where it waits. If I catch it and don't raise it again, the task continues as if nothing had happened: a timeout never ends, a `TaskGroup` never closes, and the service doesn't shut down. So I use `finally` for the cleanup, or I catch it, clean up, and `raise`. It inherits from `BaseException` since Python 3.8, so that the common `except Exception:` does not catch it by accident."

**Why it is right, step by step.** A typical worker:

```python
import asyncio


async def poll(swallow: bool) -> None:
    for _ in range(3):
        try:
            await asyncio.sleep(0.05)
        except asyncio.CancelledError:
            if not swallow:
                raise
            print("cancel ignored")


async def main() -> None:
    for swallow in (False, True):
        task = asyncio.create_task(poll(swallow))
        await asyncio.sleep(0.01)
        task.cancel()
        await asyncio.wait([task])              # waits for the end, raises nothing
        print("swallow:", swallow, "| cancelled:", task.cancelled())


asyncio.run(main())
```

```text
swallow: False | cancelled: True
cancel ignored
swallow: True | cancelled: False
```

In the second round the task ran to its natural end. With `while True` it would never end.

**Marking (4 pts).**

- 2 pts: cancellation is an exception at the `await` (1); swallowing it breaks timeouts, `TaskGroup` or shutdown (1).
- 2 pts: `except Exception` must not catch it by accident (1½), since 3.8 (½).

**Usual wrong answers.**

- *"`cancel()` kills the task immediately."* It is delivered at the next `await`. A task that only computes can't be cancelled.
- *"A bare `except:` is fine in a worker loop."* It catches `BaseException`, so also the cancellation.

**Re-read.** `week2_python/02_asyncio.md` §5.1 and §5.3.

---

## Section C (25 pts)

### C1 — Retry decorator (6 pts)

**Model answer.**

```python
import functools
import time
from collections.abc import Callable
from typing import Any


def retry(
    times: int = 3,
    delay: float = 0.1,
    backoff: float = 2.0,
    exceptions: tuple[type[Exception], ...] = (ConnectionError, TimeoutError),
) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    if times < 1:
        raise ValueError("times must be at least 1")

    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            pause = delay
            for attempt in range(1, times + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions:
                    if attempt == times:
                        raise                       # last attempt: the caller must see the error
                    time.sleep(pause)
                    pause *= backoff
        return wrapper
    return decorator


calls = 0


@retry(times=3, delay=0.01)
def ping() -> str:
    """Call the acquirer."""
    global calls
    calls += 1
    if calls < 3:
        raise ConnectionError("reset")
    return "pong"


print(ping(), calls, ping.__name__, ping.__doc__)
```

```text
pong 3 ping Call the acquirer.
```

"`functools.wraps` copies the name, the qualified name, the module, the docstring, the annotations and the attributes of the original function to the wrapper, and it stores the original in `__wrapped__`. Without it, logs and metrics show the name `wrapper`, `help()` is empty, and frameworks that read the name or the signature, such as Flask and FastAPI, break."

**Why it is right, step by step.**

1. *Three levels:* `retry(times=3)` receives the settings and returns `decorator`. That receives the function and returns `wrapper`. That receives the call's arguments.
2. *The pauses* are 0.1, 0.2, 0.4 s: exponential backoff. In production add **jitter**, a random part, so that 500 clients don't return at the same moment: `time.sleep(random.uniform(0, pause))`.
3. *The `raise` on the last attempt* is the line most people forget. Without it the loop ends, and the function returns `None`.
4. *The exception list:* `except Exception` would also repeat a `TypeError` from a bug.
5. *Say aloud:* "This is only safe for idempotent operations. After a timeout I don't know whether the payment happened."

**Marking (6 pts).**

- 3 pts: three levels (1), loop with `return` on success (½), backoff grows (½), last error is raised (1).
- 1 pt: `*args, **kwargs` and the result passed through (½), limited exception types (½).
- 2 pts: `wraps`: two things it copies or sets (1), one thing that breaks (1).

**Usual wrong answers.**

- *This decorator on an `async def` function.* Calling the function only creates a coroutine, so nothing is raised inside the `try` and nothing is retried. With `time.sleep` in an async wrapper, the pause would block the loop. An async version needs `await func(...)` and `await asyncio.sleep(...)`.
- *Sleeping after the last attempt.* The caller waits longer for the same error.

**Re-read.** `week2_python/03_decorators_exceptions.md` §1.5 and §2.2.

### C2 — raise from (5 pts)

**Model answer.** "`raise X from e` sets `__cause__`: I translated this error on purpose, and the traceback says 'direct cause'. A new `raise X` inside an `except` block without `from` sets only `__context__`, automatically: 'during handling of the above exception, another exception occurred'. I use `from e` at a boundary, for example when an adapter turns a timeout of the HTTP client into my own `PaymentError`. I use `from None` when the original would only confuse the reader. I leave `from` out only when the second error is an accident, and then the message is right."

**Why it is right, step by step.**

```python
class PaymentError(Exception):
    pass


def fail(mode: str) -> None:
    try:
        raise TimeoutError("acquirer")
    except TimeoutError as e:
        if mode == "from e":
            raise PaymentError from e
        if mode == "from None":
            raise PaymentError from None
        raise PaymentError


for mode in ("from e", "no from", "from None"):
    try:
        fail(mode)
    except PaymentError as error:
        print(f"{mode:<9} cause={error.__cause__!r} context={error.__context__!r}"
              f" hidden={error.__suppress_context__}")
```

```text
from e    cause=TimeoutError('acquirer') context=TimeoutError('acquirer') hidden=True
no from   cause=None context=TimeoutError('acquirer') hidden=False
from None cause=None context=TimeoutError('acquirer') hidden=True
```

`__context__` is always set. `from` adds the cause and sets `__suppress_context__`, so that the traceback prints the cause, or nothing with `from None`, and not the context.

A `raise` with nothing after it is a third thing: it sends the *current* exception on, unchanged.

**Marking (5 pts).**

- 2 pts: `from` → `__cause__` (1); without → `__context__` (1).
- 2 pts: when: translation at a boundary (1); implicit = usually an accident in the handler (1).
- 1 pt: `from None`, or the two sentences in the traceback.

**Usual wrong answers.**

- *"Without `from` the original error is lost."* It is still there, as the context. The *meaning* is lost.
- *Mixing up `raise X` and bare `raise`.* The first creates a new error, the second repeats the old one.

**Re-read.** `week2_python/03_decorators_exceptions.md` §4.5.

### C3 — MRO / C3 (8 pts)

**Model answer.** "`D.__mro__` is `D, B, C, A, object`. The merge: take the head of the first list that does not appear in the *tail* of any list.

```text
L[D] = D + merge([B, A, object], [C, A, object], [B, C])

step 1: B    head of list 1, in no tail                 → take B
        merge([A, object], [C, A, object], [C])
step 2: A?   stands in the tail of [C, A, object]       → skip
        C    head of list 2, in no tail                 → take C
        merge([A, object], [A, object], [])
step 3: A    in no tail                                 → take A
step 4: object                                          → take object

result: D, B, C, A, object
```

`super()` does not mean 'my parent class'. It means 'the next class after me in the MRO of this *object's* class'. For an instance of `D`, the class after `B` is `C`. So `super().method()` in `B` calls `C.method`, and `A.method` runs exactly once."

**Why it is right, step by step.**

```python
class A:
    def method(self) -> list[str]:
        return ["A"]


class B(A):
    def method(self) -> list[str]:
        return ["B", *super().method()]


class C(A):
    def method(self) -> list[str]:
        return ["C", *super().method()]


class D(B, C):
    pass


print([c.__name__ for c in D.__mro__])
print(D().method(), B().method())
```

```text
['D', 'B', 'C', 'A', 'object']
['B', 'C', 'A'] ['B', 'A']
```

- The same code in `B` calls `C` for a `D` object and `A` for a `B` object. The object decides.
- *Why is `A` skipped in step 2?* `C` is a child of `A`. A child must come before its parent, otherwise `A.method` would hide the more special `C.method`.
- C3 guarantees: children before parents, the order of the bases as written, and the same relative order in all subclasses. If that is impossible, for example `class E(A, B)` with `B(A)`, Python raises a `TypeError` when the class is created.

**Marking (8 pts).**

- 2 pts: the right MRO, with `object`.
- 3 pts: merge: the three input lists (1), the head/tail rule (1), `A` skipped and why (1).
- 3 pts: `super()` = next in the MRO (1½), of the instance's class (1), so `A` runs once, or: every class must cooperate (½).

**Usual wrong answers.**

- *"D, B, A, C."* Depth first. With it `A.method` would win over `C.method`.
- *"`super()` in `B` always calls `C`."* Only if the object's MRO has `C` after `B`.
- *Calling `A.method(self)` directly in `B` and `C`:* `B` then skips `C` completely.

**Re-read.** `week2_python/04_oop_mro.md` §2.3, §2.4 and §3.

### C4 — Slots and hash (3 pts)

**Model answer.** "`__slots__` saves memory because instances have no `__dict__`. The saving disappears silently if any class in the hierarchy doesn't declare slots: a base class without them, or a subclass that forgets them. Then the instances have a `__dict__` again. If I define `__eq__` and not `__hash__`, Python sets `__hash__` to `None`, and instances can't be dict keys or set members."

**Why it is right, step by step.**

```python
class Base:
    pass


class Slotted(Base):                       # the base has no __slots__
    __slots__ = ("x",)


class Money:
    def __init__(self, cents: int) -> None:
        self.cents = cents

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Money) and self.cents == other.cents


print(hasattr(Slotted(), "__dict__"), Money.__hash__)
try:
    {Money(5)}
except TypeError as error:
    print(error)
```

```text
True None
unhashable type: 'Money'
```

*Why remove the hash?* The inherited hash is based on identity. Two equal `Money(5)` objects would have different hashes, which breaks the rule "equal objects have equal hashes", and a dict would not find them. The repair: `def __hash__(self): return hash(self.cents)`, for objects whose value doesn't change. `@dataclass(frozen=True)` writes both methods for you.

**Marking (3 pts).**

- 1½ pts: a class without `__slots__` in the chain (1), so `__dict__` is back (½). Also accepted: `"__dict__"` listed in the slots.
- 1½ pts: `__hash__` becomes `None` (1), because equal objects must hash equal (½).

**Usual wrong answers.**

- *"`__slots__` makes the object immutable."* The listed attributes can be changed.
- *"Defining `__hash__` alone is enough for value equality."* The dict finds the place by hash and then compares with `==`.

**Re-read.** `week2_python/04_oop_mro.md` §5.3 and §5.5.

### C5 — Attribute lookup (3 pts)

**Model answer.** "For `obj.x`: first a **data descriptor** on the class or its MRO, for example a `property`. Then the instance's `__dict__`. Then a **non-data descriptor**, for example a function, or a plain attribute of the class. Then `__getattr__`, if it exists. Otherwise `AttributeError`. `__getattribute__` runs this search at every access."

**Why it is right, step by step.** A *descriptor* is an object stored in a class whose type defines `__get__`, `__set__` or `__delete__`. A **data** descriptor has `__set__` or `__delete__`; a **non-data** descriptor has only `__get__`.

- *Data descriptor before the instance:* a `property` with a check must not be bypassed by an entry in `__dict__`.
- *Instance before non-data descriptor:* that is why a test can write `order.ship = fake_ship` and hide the method. `functools.cached_property` uses the same step: it stores the result in the instance, which then wins.
- Special methods for operators are searched on the *type* only: `len(obj)` uses `type(obj).__len__`.

**Marking (3 pts).**

- 1 pt: data descriptor first.
- 1 pt: instance dictionary, then non-data descriptor and class attributes.
- 1 pt: the difference between the two kinds, or `__getattr__` as the last step (½ each).

**Usual wrong answers.**

- *"Instance, then class, then parent."* A good first approximation. It misses the `property` case, which is what the question asks for.

**Re-read.** `week2_python/04_oop_mro.md` §5.1 and §5.2.

---

## Section D (15 pts)

### D1 — Two collectors (5 pts)

**Model answer.** "Reference counting is the main mechanism: when the count of an object reaches zero, it is freed at once. It can't free cycles. If a payment points to a session and the session points back, both keep a count of one, although nobody can reach them. The cycle collector finds such groups. It tracks only *containers*, objects that can hold references: lists, dicts, sets, instances. An `int` or a `str` can't point to anything, so it can't be part of a cycle, and tracking it would only cost time and memory."

**Why it is right, step by step.**

```python
import gc
import weakref

gc.disable()                       # only for the demonstration


class Node:
    other: "Node | None" = None


a, b = Node(), Node()
a.other, b.other = b, a            # a cycle
probe = weakref.ref(a)             # can look at the object without keeping it alive
del a, b
print("after del:       ", probe() is not None)
gc.collect()
print("after collection:", probe() is not None)
print(gc.is_tracked([]), gc.is_tracked(5), gc.is_tracked("abc"))
```

```text
after del:        True
after collection: False
True False False
```

*How the collector decides:* for a group of containers it subtracts all references that come from inside the group. What still has a count above zero is held from outside and is alive, together with everything it can reach. The rest is garbage.

*Why not only the collector, as in Java?* Counting frees most objects immediately and predictably, and the collector has less to do. The price is a counter update at nearly every operation, and that is the reason for the GIL (A1).

**Marking (5 pts).**

- 1½ pts: counting frees at zero, immediately.
- 1½ pts: cycles keep each other's count above zero.
- 2 pts: only containers can hold references and form cycles (1½); tracking the others is wasted work (½).

**Usual wrong answers.**

- *"The garbage collector frees all objects."* In CPython most objects never meet it.
- *"`del x` frees the object."* It removes one name. The object goes when the last reference goes.

**Re-read.** `week2_python/05_internals_memory.md` §3.1 and §3.2.

### D2 — Memory-leak debugging (5 pts)

**Model answer.** "First I confirm it: does the RSS of the process grow with the number of requests, and does it stop growing after the warm-up? Second, *what* grows: `tracemalloc`, two snapshots before and after a load, and the difference by source line. Third, *who holds it*: count objects by type with `gc.get_objects()`, then `gc.get_referrers()` or `objgraph.show_backrefs()` for one of them. If RSS grows but `tracemalloc` is flat, the memory belongs to a C extension or to the allocator, and I use `memray` with native tracking. The usual cause is not a real leak but something that is kept by accident: a cache without a limit, a list of listeners, or `lru_cache` on a method, which keeps `self` alive as long as its entry is in the cache."

**Why it is right, step by step.**

| Step | Tool | What it tells you |
|---|---|---|
| 1 Confirm | RSS in monitoring, `ps -o rss= -p <pid>` | it grows in every round, not only at the start |
| 2 What | `tracemalloc.take_snapshot()`, `compare_to(old, "lineno")` | the source lines whose memory grows |
| 3 Which type | `Counter(type(o).__name__ for o in gc.get_objects())` | for example 5,000 `RequestContext` where 3 are expected |
| 4 Who | `gc.get_referrers(obj)`, `objgraph` | the list or dict that holds them |
| 5 Not Python | `memray run --native`, `memray flamegraph` | allocations inside C extensions |

Then fix the cause (remove the listener, limit the cache, or use a `weakref.WeakSet`, a set that does not keep its members alive), repeat the same load, and show that the curve is flat.

*Why can RSS stay high after the fix?* Python's allocator returns memory in large blocks, and only when a block is completely empty. A plateau is not a leak. Steady growth is.

**Marking (5 pts).**

- 1 pt: confirm the growth under repeated load first.
- 1½ pts: `tracemalloc` snapshots, compared: the *line*.
- 1½ pts: `gc`/`objgraph`: the type and the *holder*.
- 1 pt: `memray` or the native case (½); a typical cause (½).

**Usual wrong answers.**

- *"Call `gc.collect()` regularly."* It frees only unreachable cycles. A growing cache is reachable.
- *"Restart the workers every 1,000 requests."* A useful emergency measure in production. It is not a diagnosis; say so.

**Re-read.** `week2_python/05_internals_memory.md` §2 (answer C) and §3.10.

### D3 — The outputs (5 pts)

**Model answer.**

| Code | Output | Reason |
|---|---|---|
| `print(f(1), f(2))` | `[1, 2] [1, 2]` | one default list for all calls; both results are the same object, and it is printed after both calls |
| `print([g() for g in fns])` | `[2, 2, 2]` | the lambdas capture the variable `i`, whose last value is 2 |
| `m[0][0] = 1; print(m)` | `[[1, 0, 0], [1, 0, 0], [1, 0, 0]]` | `* 3` copies the reference to *one* inner list three times |
| script: `a is b` with 5000 | `True` | both constants are in the same compiled unit, which stores equal constants once |
| REPL, two lines: `a is b` | `False` | each line is compiled as its own unit, so there are two objects |

**Why it is right, step by step.** You can reproduce the last two rows. `compile()` turns a text into one unit, and `exec()` runs it:

```python
one_unit: dict[str, int] = {}
exec(compile("a = 5000\nb = 5000", "script", "exec"), one_unit)
print("one unit: ", one_unit["a"] is one_unit["b"])

two_units: dict[str, int] = {}
exec(compile("a = 5000", "line 1", "exec"), two_units)
exec(compile("b = 5000", "line 2", "exec"), two_units)
print("two units:", two_units["a"] is two_units["b"])

rows = [[0] * 3 for _ in range(3)]      # the repair for the third line: a new list per row
rows[0][0] = 1
print(rows)
```

```text
one unit:  True
two units: False
[[1, 0, 0], [0, 0, 0], [0, 0, 0]]
```

Two mechanisms make equal numbers identical:

1. The **small-integer cache**: CPython creates small integers once. It covers −5 to 256 up to Python 3.14, and −5 to 1024 since 3.15. 5000 is outside in both.
2. **Shared constants** inside one compiled unit, as shown.

Older texts ask this question with 257. On Python 3.15 the REPL then prints `True`, because 257 is in the larger cache. That the answer depends on the version is the best argument for the rule: `is` compares identity; never use it for numbers or strings.

**Marking (5 pts).** 1 pt per output, ½ for the value and ½ for the reason. In the last two rows the reason must mention that code is compiled per unit, or per line in the REPL.

**Usual wrong answers.**

- *`[1] [1, 2]`* for the first line. That is what you would see with two separate `print` calls.
- *"The small-int cache explains the script."* 5000 is not in it.
- *"`[0]*3` has the same problem as `[[0]*3]*3`."* The inner numbers are shared too, but integers can't be changed, so nobody notices.

**Re-read.** `foundations/07_python_execution_model.md` §1.4 and §3.5; `week2_python/05_internals_memory.md` §1.5.

---

## Section E — Live coding

Grade each problem with the 6-point rubric in `week2_python/06_coding_drills.md` §4: question asked first, approach and complexity stated, narrated without long gaps, working code in time, edge cases tested unprompted, a trade-off discussed. Working code is only one of the six points. The solutions below are references to compare with. A different correct solution is just as good.

#### E1 — `@retry` with and without parentheses

The difficulty is that `@retry` passes the *function* as the first argument, and `@retry(times=5)` passes settings. So the first parameter is an optional function, and the settings are keyword-only.

```python
import functools
import time
from collections.abc import Callable
from typing import Any


def retry(
    func: Callable[..., Any] | None = None, /, *, times: int = 3, delay: float = 0.1
) -> Callable[..., Any]:
    if func is None:                                        # @retry(times=5) or @retry()
        return functools.partial(retry, times=times, delay=delay)

    @functools.wraps(func)                                  # @retry
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        for attempt in range(1, times + 1):
            try:
                return func(*args, **kwargs)
            except (ConnectionError, TimeoutError):
                if attempt == times:
                    raise
                time.sleep(delay * 2 ** (attempt - 1))
    return wrapper


log: list[str] = []


@retry
def always_down() -> None:
    log.append("down")
    raise ConnectionError("refused")


@retry(times=5, delay=0.001)
def third_time() -> str:
    log.append("try")
    if log.count("try") < 3:
        raise TimeoutError
    return "ok"


print(third_time(), log.count("try"))
try:
    always_down()
except ConnectionError as error:
    print("gave up:", error, log.count("down"))
```

```text
ok 3
gave up: refused 3
```

`functools.partial(retry, times=5)` is a function that calls `retry` with these settings already filled in. Python then calls it with the decorated function. **Talk about:** jitter, which errors are worth repeating, idempotency. **Re-read:** `week2_python/03_decorators_exceptions.md` §2.2 and §2.3.

#### E2 — Valid palindrome

**Ask first:** ignore punctuation, spaces and case? Is the empty string a palindrome? **Say before coding:** "Two pointers from both ends, O(n) time, O(1) extra space."

```python
def is_palindrome(text: str) -> bool:
    left, right = 0, len(text) - 1
    while left < right:
        if not text[left].isalnum():
            left += 1
        elif not text[right].isalnum():
            right -= 1
        elif text[left].casefold() != text[right].casefold():
            return False
        else:
            left += 1
            right -= 1
    return True


for case in ("A man, a plan, a canal: Panama", "race a car", "", ".,", "0P"):
    print(repr(case), is_palindrome(case))
```

```text
'A man, a plan, a canal: Panama' True
'race a car' False
'' True
'.,' True
'0P' False
```

Every pass moves at least one pointer, so there are at most n passes. **Trade-off to offer:** `cleaned == cleaned[::-1]` is shorter and needs O(n) extra memory. **Re-read:** `week2_python/06_coding_drills.md` §2.

#### E3 — A context manager, both ways

```python
import time
from collections.abc import Iterator
from contextlib import contextmanager
from types import TracebackType


class Timer:
    def __enter__(self) -> "Timer":
        self.start = time.perf_counter()
        return self                                 # bound by `as`

    def __exit__(
        self, exc_type: type[BaseException] | None, exc: BaseException | None, tb: TracebackType | None
    ) -> bool:
        self.elapsed = time.perf_counter() - self.start
        print("class: exit, exception:", exc_type.__name__ if exc_type else None)
        return False                                # do not swallow the exception


@contextmanager
def timer() -> Iterator[None]:
    start = time.perf_counter()
    try:
        yield                                       # the body of the `with` runs here
    finally:
        elapsed = time.perf_counter() - start
        print("generator: exit, positive time:", elapsed >= 0)


for manager in (Timer(), timer()):
    try:
        with manager:
            raise ValueError("boom")
    except ValueError as error:
        print("caller still sees:", error)
```

```text
class: exit, exception: ValueError
caller still sees: boom
generator: exit, positive time: True
caller still sees: boom
```

**Returning `True` from `__exit__`** tells Python that the exception is handled. It is suppressed, and the program continues after the `with` block. With `True`, the line "caller still sees" would not appear for the class. Return `True` only when suppression is the purpose, as in `contextlib.suppress`. In the generator form, leaving out `try/finally` is the classic error: the exception appears at the `yield`, and the cleanup below it is skipped. **Re-read:** `week2_python/07_iterators_generators_context.md` §4.4 to §4.6.

#### E4 — 200 URLs, at most 10 at once

```python
import asyncio
from collections.abc import Awaitable, Callable, Sequence


async def fetch_all(
    urls: Sequence[str], fetch: Callable[[str], Awaitable[str]], limit: int = 10
) -> list[str]:
    semaphore = asyncio.Semaphore(limit)

    async def one(url: str) -> str:
        async with semaphore:                       # number 11 waits here
            return await fetch(url)

    async with asyncio.TaskGroup() as tg:
        tasks = [tg.create_task(one(url)) for url in urls]
    return [task.result() for task in tasks]        # the order of the input


async def main() -> None:
    active = peak = 0

    async def fake_fetch(url: str) -> str:          # stands for a real HTTP client
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.01)
        active -= 1
        return url.upper()

    results = await fetch_all([f"u{i}" for i in range(200)], fake_fetch)
    print(len(results), results[:2], "peak:", peak)


asyncio.run(main())
```

Expected output (Python 3.11 or later, because of `TaskGroup`):

```text
200 ['U0', 'U1'] peak: 10
```

A **semaphore** is a counter of free places. Passing `fetch` as a parameter makes the function testable without a network. **Talk about:** one shared HTTP client instead of one per request, a timeout per request, and what shall happen on an error. Here one failure cancels the rest. If you want partial results, catch the exception inside `one` and return it. For millions of URLs use a queue with 10 workers, because this version creates one task per URL. **Re-read:** `week2_python/02_asyncio.md` §6.4; `week2_python/06_coding_drills.md` §3, drill 13.

---

## Section F — Generators, context managers, profiling (Bonus)

### F1 — Iterable vs iterator (4 pts)

**Model answer.** "An *iterable* can give me an iterator, through `__iter__`. A list gives a new one each time. An *iterator* has `__next__`, returns one value after another, raises `StopIteration` at the end, and returns itself from `__iter__`. It can be used only once. A generator is an iterator. `all(...)` runs through the generator and consumes it. The `for` loop then asks the same, finished iterator and gets nothing: no payments processed, no error. The fix: `payments = list(payments)` at the beginning, if it fits in memory. Or validate and process in one loop. Or declare the parameter as `Sequence[Payment]`, so that the type checker refuses a generator."

**Why it is right, step by step.**

```python
from collections.abc import Iterable


def process_all(amounts: Iterable[int]) -> list[int]:
    if not all(a > 0 for a in amounts):          # first pass
        raise ValueError("invalid amount")
    return [a * 100 for a in amounts]            # second pass


print(process_all([5, 7]))
print(process_all(a for a in (5, 7)))


def process_all_fixed(amounts: Iterable[int]) -> list[int]:
    amounts = list(amounts)                      # one pass over the source; the list can be reused
    return process_all(amounts)


print(process_all_fixed(a for a in (5, 7)))
```

```text
[500, 700]
[]
[500, 700]
```

If one payment is invalid, `all` stops at that element. The error is raised, so in this case nobody sees the bug either. It shows only when all payments are valid, which is the normal case in production.

*The trade-off of a single loop:* "validate, then process" item by item handles the first payments before it finds a bad one. If all or nothing is required, use the list, or a database transaction.

**Marking (4 pts).**

- 1 pt: iterable.
- 1 pt: iterator, single use.
- 1 pt: the first pass consumes it, the second finds nothing, and no error appears.
- 1 pt: a working fix.

**Usual wrong answers.**

- *"Generators can be reset."* They can't. Call the generator function again.
- *Checking `if payments:` to detect an empty generator.* A generator object is always true.

**Re-read.** `week2_python/07_iterators_generators_context.md` §1.5.

### F2 — Transaction context manager (3 pts)

**Model answer.**

```python
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager


@contextmanager
def transaction(conn: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    conn.execute("BEGIN")
    try:
        yield conn                  # the body of the `with` runs here
    except BaseException:
        conn.execute("ROLLBACK")
        raise                       # the caller must see the failure
    else:
        conn.execute("COMMIT")


conn = sqlite3.connect(":memory:", isolation_level=None)      # we control the transactions
conn.execute("CREATE TABLE payments (amount INTEGER)")
with transaction(conn) as c:
    c.execute("INSERT INTO payments VALUES (10)")
try:
    with transaction(conn) as c:
        c.execute("INSERT INTO payments VALUES (20)")
        raise RuntimeError("crash")
except RuntimeError as error:
    print("caller sees:", error)
print(conn.execute("SELECT amount FROM payments").fetchall())
```

```text
caller sees: crash
[(10,)]
```

"If the body raises, the exception appears inside my generator **at the `yield`**, because `contextmanager` throws it in there. That is why the `try` around `yield` catches it. I roll back and raise it again. Returning `True` from a class-based `__exit__` would *suppress* the exception: the program would continue after the `with` block as if the payment had worked."

**Why it is right, step by step.** Up to `yield` is `__enter__`. After it is `__exit__`. The commit is in `else`, so it runs only without an exception, and an error of the `COMMIT` itself is not handled as an error of the body. `BaseException` includes `KeyboardInterrupt` and `asyncio.CancelledError`; with `except Exception` neither commit nor rollback would run for them. Catching it is acceptable here because the last line is `raise`.

**Marking (3 pts).**

- 1 pt: commit on success, rollback and **re-raise** on failure.
- 1 pt: the exception appears at the `yield`.
- 1 pt: `True` suppresses the exception.

**Usual wrong answers.**

- *Commit in `finally`.* It commits after a failure too.
- *Catching without `raise`.* In a generator-based manager this suppresses the error, like `return True`.

**Re-read.** `week2_python/07_iterators_generators_context.md` §4.5 and §4.6.

### F3 — Slow endpoint (3 pts)

**Model answer.** "A CPU at 8% means that the request *waits*. I look at where it waits: a trace of one slow request, `pg_stat_statements` for new or more frequent queries, such as an N+1 from the last deploy, the wait time for a database connection, the latency of downstream services, and locks. `cProfile` traces every call and shows which Python function was active. For a request that waits it would tell me 'time in `recv`', and I would still not know which query or why. If one core were at 100%, I would take `py-spy top` or `py-spy record` on the running process, because it needs no restart. Then I reproduce the case locally with `cProfile`, sorted by cumulative time to find the path and by own time to find the function, and `line_profiler` for the lines in it. After each change I measure again on the same input."

**Why it is right, step by step.**

1. *One question splits all cases:* computing or waiting? Compare the CPU time of a slow request with its elapsed time. If it takes 2 s and uses 0.1 s of CPU, then 1.9 s are waiting, and faster Python code can save at most 0.1 s. A low CPU value for the whole machine is the first hint of that, not yet the proof.
2. *"After a deploy" is a clue:* compare the two versions first. A rollback is a legitimate first action if users suffer.
3. *Why py-spy first for a CPU problem?* It is a **sampling** profiler: it looks at the stack about 100 times per second from outside, so it hardly slows the process. `cProfile` is a **tracing** profiler: it records every call and makes code with many small calls clearly slower. Since Python 3.15 the standard library has a sampling profiler too, `python -m profiling.sampling`.
4. *Fix from the top of the ladder:* a better algorithm or fewer calls first, micro-optimization last.

**Marking (3 pts).**

- 1 pt: low CPU = waiting; look at the database, downstream calls, pools or locks.
- ½ pt: why `cProfile` does not answer this question.
- 1½ pts: sampling profiler on the live process (½), then `cProfile` (½), then line by line, and measure again (½).

**Usual wrong answers.**

- *"`cProfile` measures only CPU time."* By default it uses elapsed time, so waiting does show up, as a large number in one socket function. It tells you *that* you wait, not *why*.
- *"Add more pods."* If the database is the bottleneck, more pods add more load to it.

**Re-read.** `week2_python/08_profiling_performance.md` §1 and §2; §5.5 is a runbook for exactly this case.
