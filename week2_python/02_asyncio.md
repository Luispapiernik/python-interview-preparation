# Day 9 — asyncio and Event Loops

> Your interview record lists: *"AsyncIO"*, *"Async Programming"*, and *"When to create two event loops."* The last one is an unusual, specific question. asyncio was also the **only** thing tested under Python Web Frameworks (*"I just tested the AsyncIO knowledge"*), so this topic clearly matters to them.

This chapter does not start with `async def`. It starts with the problem, then builds a working event loop in about fifty lines of ordinary Python. After that, the real asyncio has no magic left, and the difficult questions (two loops, blocking, cancellation) answer themselves.

**What you need:** Python 3.12 or newer. The examples use only the standard library. The printed times come from one Linux machine; yours will differ a little.

---

## 1. The model in one paragraph

asyncio is **single-threaded cooperative multitasking**: one thread, one event loop, many tasks. A task runs until it has to wait. Then it hands control back to the loop, which runs another task that is ready. Nobody interrupts a task from outside, so a task that never waits never lets the others run.

The rest of this section shows how that works.

### 1.1 The problem: ten thousand connections that mostly wait

A logistics company has 10,000 trucks. Each keeps a connection open to your server and sends its position every 30 seconds. At any moment, nearly all connections are silent.

With one thread per connection, you need 10,000 threads. Each one needs its own stack and has to be scheduled by the operating system. Nearly all of them sleep inside `sock.recv()`, a *blocking* call, which means that it returns only when data has arrived.

But waiting is not work. The operating system already knows which connections have data. So one thread could ask: "Here are 10,000 sockets. Which of them are ready?" Then it would handle those few and ask again. (A *socket* is the operating system's handle for a network connection, see `foundations/03_networks_from_scratch.md`.)

### 1.2 Asking the operating system: readiness

Operating systems offer exactly this question. On Linux it is called `epoll`, on macOS `kqueue`. Python's `selectors` module gives both the same interface.

Here one thread waits for three "banks". A *socket pair* is two connected sockets in one program, which lets us simulate a network without one. The helper threads only play the remote side.

```python
"""One thread waits for three sockets at once."""
import selectors
import socket
import threading
import time

selector = selectors.DefaultSelector()          # epoll on Linux, kqueue on macOS


def bank_answers_later(server_end: socket.socket, delay: float) -> None:
    time.sleep(delay)
    server_end.sendall(b"ok")


for name, delay in (("bank-a", 0.3), ("bank-b", 0.1), ("bank-c", 0.2)):
    ours, theirs = socket.socketpair()          # two connected sockets
    ours.setblocking(False)                     # recv must never wait
    selector.register(ours, selectors.EVENT_READ, data=name)
    threading.Thread(target=bank_answers_later, args=(theirs, delay)).start()

start = time.perf_counter()
for _ in range(3):
    for key, _events in selector.select():      # sleep until at least one is readable
        answer = key.fileobj.recv(1024)
        selector.unregister(key.fileobj)
        print(f"{time.perf_counter() - start:.1f}s {key.data}: {answer.decode()}")
```

```text
0.1s bank-b: ok
0.2s bank-c: ok
0.3s bank-a: ok
```

- `register(socket, EVENT_READ, data=...)` says "I want to know when this socket has data". `data` is a note to yourself that comes back with the answer.
- `select()` puts the thread to sleep until at least one registered socket is ready, and returns the ready ones.
- The answers arrive in the order in which the banks finished, not in the order in which we asked.

This is the engine of every event loop. What is missing is comfort. Our code says "when bank-b answers, do this". For a real request with five steps (read the request, ask the database, call the bank, write the result, respond) you would have to cut your function into five pieces and remember where each connection stands. We want to write one normal function that can *pause* in the middle.

### 1.3 A function that can pause: the generator

Python already has such functions. A **generator** contains `yield`. It stops there, keeps its local variables, and continues later from the same line (`foundations/07_python_execution_model.md` §4 explains the details).

```python
from collections.abc import Generator


def payment() -> Generator[str, str, None]:
    print("asking the bank")
    answer = yield "please wake me when the bank has answered"
    print("the bank said", answer)


task = payment()
request = task.send(None)       # start it: runs until the first yield
print("the task asks:", request)
try:
    task.send("approved")       # continue it: this value becomes the result of `yield`
except StopIteration:
    print("the task is finished")
```

```text
asking the bank
the task asks: please wake me when the bank has answered
the bank said approved
the task is finished
```

`send(None)` starts the function and runs it to the `yield`. The yielded value comes out to the caller. Between the two `send` calls, `payment` is frozen, and the caller can do anything else, for example run other generators. `send(value)` continues it. When the function ends, Python raises `StopIteration`.

Now combine the two ideas. A task yields *what it is waiting for*. A loop collects these requests, asks the operating system, and continues each task when its request is fulfilled.

### 1.4 An event loop in fifty lines

```python
"""tinyloop.py: an event loop built from generators and a selector."""
import heapq
import selectors
import socket
import time
from collections import deque
from collections.abc import Generator
from itertools import count
from typing import Any

Task = Generator[Any, None, Any]                # a task yields requests to the loop


def sleep(seconds: float) -> Task:
    yield ("sleep", seconds)                    # "wake me in this many seconds"


def recv(sock: socket.socket) -> Task:
    yield ("read", sock)                        # "wake me when this socket has data"
    return sock.recv(1024)                      # now it cannot block


class TinyLoop:
    def __init__(self) -> None:
        self.ready: deque[Task] = deque()                   # tasks that can run now
        self.timers: list[tuple[float, int, Task]] = []     # (wake-up time, number, task)
        self.selector = selectors.DefaultSelector()         # tasks that wait for a socket
        self.counter = count()

    def add(self, task: Task) -> None:
        self.ready.append(task)

    def step(self, task: Task) -> None:
        """Run one task until its next yield, then park it."""
        try:
            what, argument = task.send(None)
        except StopIteration:
            return                                          # the task is finished
        if what == "sleep":
            heapq.heappush(self.timers, (time.monotonic() + argument, next(self.counter), task))
        elif what == "read":
            self.selector.register(argument, selectors.EVENT_READ, data=task)

    def run(self) -> None:
        while self.ready or self.timers or self.selector.get_map():
            for _ in range(len(self.ready)):                # 1. run everything that is ready
                self.step(self.ready.popleft())

            if self.ready:                                  # 2. how long may we sleep?
                timeout = 0.0
            elif self.timers:
                timeout = max(0.0, self.timers[0][0] - time.monotonic())
            else:
                timeout = None                              # until a socket is ready

            if self.selector.get_map():                     # 3. ask the operating system
                for key, _events in self.selector.select(timeout):
                    self.selector.unregister(key.fileobj)
                    self.ready.append(key.data)
            elif timeout:
                time.sleep(timeout)

            now = time.monotonic()                          # 4. wake the timers that are due
            while self.timers and self.timers[0][0] <= now:
                self.ready.append(heapq.heappop(self.timers)[2])


start = time.monotonic()


def log(text: str) -> None:
    print(f"{time.monotonic() - start:.1f}s {text}")


def client(sock: socket.socket) -> Task:
    log("client: waiting for data")
    data = yield from recv(sock)
    log(f"client: got {data.decode()}")


def server(sock: socket.socket) -> Task:
    yield from sleep(0.3)
    log("server: sending")
    sock.sendall(b"paid")


def ticker() -> Task:
    for i in range(4):
        log(f"tick {i}")
        yield from sleep(0.1)


left, right = socket.socketpair()
left.setblocking(False)
loop = TinyLoop()
for task in (client(left), server(right), ticker()):
    loop.add(task)
loop.run()
```

```text
0.0s client: waiting for data
0.0s tick 0
0.1s tick 1
0.2s tick 2
0.3s server: sending
0.3s client: got paid
0.3s tick 3
```

Three tasks advance side by side, in one thread, without `async` and without the asyncio module. Read it in this order:

1. **`yield from recv(sock)`** calls one generator from another. Everything the inner one yields goes straight up to the loop, and its `return` value becomes the value of the expression. So `client` reads like normal blocking code, but it pauses inside.
2. **`step`** runs one task to its next pause and stores it according to what it asked for: in the timer list or in the selector.
3. **The timers** are a *heap*, a list that keeps its smallest element at position 0, so the next timer to fire is always at hand. The number in the tuple decides the order when two timers have the same time.
4. **`run`** repeats four steps: run what is ready, calculate how long it may sleep, sleep *inside the selector* until a socket is ready or the next timer is due, and move everything that woke up back to the ready queue.

Now ask yourself: what happens if `ticker` calls `time.sleep(5)` instead of `yield from sleep(5)`? Then `task.send(None)` in `step` does not return for five seconds. The loop never reaches `select`. No task runs, no timer fires, no data is read. That is the whole explanation of "never block the event loop", and you can now derive it instead of memorising it.

### 1.5 From generators to `async` and `await`

The language gave this pattern its own syntax:

| In our tiny loop | In Python today |
|---|---|
| a function with `yield`, used as a task | `async def`: a **coroutine function** |
| the paused object that you get by calling it | a **coroutine** |
| `yield from recv(sock)` | `await reader.read(1024)` |
| `yield ("read", sock)` at the bottom | done by asyncio's own low-level objects |

A coroutine still has `send`, and you can drive one by hand. The only new piece is an **awaitable**: an object with an `__await__` method, which contains the bottom `yield`.

```python
from collections.abc import Generator


class Request:
    """An awaitable that hands a message to whoever drives the coroutine."""

    def __init__(self, text: str) -> None:
        self.text = text

    def __await__(self) -> Generator[str, int, int]:
        answer = yield self.text        # suspend here
        return answer                   # becomes the value of the await expression


async def get_balance() -> int:
    cents = await Request("read socket 7")
    return cents // 100


async def handler() -> str:
    balance = await get_balance()
    return f"balance is {balance}"


coro = handler()
print(type(coro).__name__)              # coroutine
print(coro.send(None))                  # read socket 7
try:
    coro.send(5000)                     # resume it with the answer
except StopIteration as stop:
    print(stop.value)                   # balance is 50
```

There is no event loop in this program. We were the loop. Note two things:

- The message from the innermost `yield` passed through `get_balance` and `handler` without either of them doing anything. A whole chain of `await`s pauses as one unit.
- **`await` does not by itself give control to the loop.** Control returns to the loop only when something at the bottom of the chain really suspends. If you `await` a coroutine that finishes without waiting, no other task gets a turn in between.

### 1.6 What the real event loop does

asyncio's loop has the same steps as ours. It handles more kinds of events, and it uses two extra objects.

A **Future** is a box for a result that will exist later. It is either pending or done, and you can register *callbacks* on it: functions that the loop should call when it becomes done. At the bottom of every `await` that really waits, there is a Future.

A **Task** wraps a coroutine and drives it. It is our `step` method turned into an object.

One iteration of the loop:

1. **Calculate the sleep time.** Zero if something is ready, otherwise the time until the next timer, otherwise unlimited.
2. **Ask the selector** (`epoll` or `kqueue`), waiting at most that long. For every ready socket, put its callback in the ready queue.
3. **Move the timers that are due** to the ready queue.
4. **Run every callback in the ready queue**, one after the other. This is where your coroutines execute.

The order differs from ours by a rotation, which makes no difference in a circle. Here is one `await` that waits for the network, step by step:

```text
Task                        Future                    Event loop
────                        ──────                    ──────────
coro.send(None)
  handler runs ...
  await reader.read()
    creates ───────────────▶ pending
    socket not ready ───────────────────────────────▶ selector watches the socket
  yields the Future up
Task registers
"wake me" as callback ─────▶ callbacks: [wake Task]
returns to the loop ────────────────────────────────▶ runs other tasks, then select()
                                                      ... 80 ms later: socket is readable
                             done, result set ◀────── callback for the socket
                             schedules "wake Task" ─▶ ready queue
coro.send(None) ◀──────────────────────────────────── next iteration
  handler continues exactly
  after its await
```

### 1.7 Why it scales, and why it is not the answer to everything

**Why it scales.** A waiting connection costs one paused coroutine and its Task, a few kilobytes (about 2 KB for a bare sleeping task on CPython 3.10, plus your own data and the socket buffers). There is no thread stack and no operating-system scheduling. Switching between tasks is a function call, not a context switch.

**Why it is easier to reason about than threads.** Only one task runs at a time, and a switch can happen only at an `await`. Between two `await`s, nobody can change your data. (Across an `await`, they can: §6.3.)

**Why it is not a universal answer:**

- Every library that waits must be async: the HTTP client, the database driver, the cache client. One synchronous `requests.get()` stops all tasks.
- It gives no parallelism. CPU-bound work runs on one core and blocks everyone meanwhile.
- One slow computation in Python code stops every request in the process. With threads, the others continue slowly, because the GIL changes hands every few milliseconds.
- For twenty parallel calls to a bank, a thread pool is simpler, and just as fast.

**`uvloop`** is a replacement for the standard loop. It is built on `libuv`, the C library behind Node.js. The model is the same, and its authors report two to four times the throughput for network-heavy programs. Your service gains less if most of its time goes into your own Python code.

### 1.8 The section in one minute

> 🎯 **Say this:** "The event loop is a loop over a queue of ready callbacks and the operating system's readiness API, epoll or kqueue. A coroutine is a function that can pause, technically a relative of the generator. A Task drives it: it runs the coroutine until that awaits a Future that isn't done yet, and registers itself as a callback on that Future. When the selector reports the socket, or a timer fires, the Future completes and the Task resumes the coroutine after its `await`. That's why one blocking call stalls everything: while your code runs, nobody is asking epoll."

---

## 2. Coroutines, tasks, and futures — the distinction that gets tested

### 2.1 Calling a coroutine function runs nothing

```python
import asyncio


async def job(name: str) -> str:
    print(f"{name} starts")
    await asyncio.sleep(0.1)
    print(f"{name} ends")
    return name.upper()


async def main() -> None:
    coro = job("a")
    print("coroutine created")
    task = asyncio.create_task(job("b"))
    print("task created")
    await asyncio.sleep(0)              # give the loop one turn
    print("main continues")
    print(await coro)
    print(await task)


asyncio.run(main())
```

```text
coroutine created
task created
b starts
main continues
a starts
b ends
a ends
A
B
```

Predict it yourself before you read on. Step by step:

1. `asyncio.run(main())` creates an event loop, wraps `main()` in a Task, runs the loop until that Task is done, and closes the loop. It is the normal entry point of an async program.
2. `job("a")` prints nothing. Calling an `async def` function only creates a **coroutine**, a paused function that has not started.
3. `create_task(job("b"))` puts `b` in the ready queue. It still has not started, because `main` is running and has not given up control.
4. `await asyncio.sleep(0)` suspends `main` for one turn of the loop. Now `b` starts and suspends at its own sleep.
5. `await coro` runs `a` *inside* the task of `main`. No new task is created. `main` waits until `a` has finished.
6. Meanwhile `b` finished in the background. `await task` returns its stored result immediately.

| Object | What it is |
|---|---|
| **Coroutine** | The result of calling an `async def` function. It does nothing until it is awaited or wrapped in a Task |
| **Task** | A coroutine that the loop runs on its own, next to the others. A subclass of Future |
| **Future** | A box for a result that will come later. You rarely create one yourself |

If you forget the `await`, the function never runs, and Python tells you with `RuntimeWarning: coroutine 'job' was never awaited`. Treat this warning as an error in your tests. It means that something, perhaps a payment, did not happen.

### 2.2 The most common mistake: sequential code with async syntax

```python
import asyncio
import time


async def fetch(i: int) -> int:
    await asyncio.sleep(0.1)            # stands for a network call
    return i


async def main() -> None:
    start = time.perf_counter()
    for i in range(10):
        await fetch(i)                  # waits for each one before starting the next
    print(f"await in a loop: {time.perf_counter() - start:.1f}s")

    start = time.perf_counter()
    results = await asyncio.gather(*(fetch(i) for i in range(10)))
    print(f"gather:          {time.perf_counter() - start:.1f}s {results}")


asyncio.run(main())
```

```text
await in a loop: 1.0s
gather:          0.1s [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
```

`await fetch(i)` means "run this and wait for the result". The next call starts only afterwards. While you wait, *other* tasks of the program can run, but this function advances one step at a time.

`asyncio.gather(*awaitables)` wraps each coroutine in a Task, waits for all of them, and returns the results in the order of the arguments.

> 🎯 **The distinction interviewers probe:** "`await coro` runs it now, as part of the current task, and waits. That's sequential. `create_task(coro)` schedules it to run concurrently and gives me a handle. Awaiting ten fetches in a `for` loop is sequential code with async syntax, and it gains nothing within that function."

Sequential is right when a step needs the result of the previous one. It is only a mistake for independent calls.

### 2.3 `gather` vs `TaskGroup` — the modern answer

The interesting question is what happens when one of several tasks **fails**. An order needs two steps at once: reserve the stock and charge the card. The card is declined.

```python
import asyncio


async def reserve_stock() -> None:
    await asyncio.sleep(0.2)
    print("reserve_stock finished anyway")


async def charge_card() -> None:
    await asyncio.sleep(0.1)
    raise ValueError("card declined")


async def main() -> None:
    try:
        await asyncio.gather(reserve_stock(), charge_card())
    except ValueError as exc:
        print("order failed:", exc)
    await asyncio.sleep(0.2)            # the program goes on with other work


asyncio.run(main())
```

```text
order failed: card declined
reserve_stock finished anyway
```

`gather` passed the first exception to `main` and forgot about the other task. That task continued with nobody watching: an **orphan**. Here it reserved stock for an order that had already failed. In a server, orphans also keep database connections and memory busy.

Python 3.11 added `asyncio.TaskGroup`, which does not allow orphans:

```python
import asyncio


async def reserve_stock() -> None:
    try:
        await asyncio.sleep(0.2)
        print("stock reserved")
    except asyncio.CancelledError:
        print("reservation cancelled")
        raise


async def charge_card() -> None:
    await asyncio.sleep(0.1)
    raise ValueError("card declined")


async def main() -> None:
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(reserve_stock())
            tg.create_task(charge_card())
    except* ValueError as group:
        print("order failed:", group.exceptions)


asyncio.run(main())
```

Expected output (Python 3.11 or later):

```text
reservation cancelled
order failed: (ValueError('card declined'),)
```

How it works:

- `async with` opens a block. `tg.create_task` starts tasks that belong to the block.
- At the end of the block, the group **waits for all its tasks**. No task can outlive the block.
- If one task fails, the group **cancels the others** (§5 explains cancellation), waits until they have cleaned up, and then raises.
- Several tasks may fail at the same time, so it always raises an `ExceptionGroup`, an exception that contains a list of exceptions. `except* ValueError` handles all the `ValueError`s in the group. Other exceptions in the group continue upwards. A plain `except ValueError` would not match, because the group itself is not a `ValueError`.

You get the results from the tasks after the block:

```python
async def load_dashboard(user_id: int) -> tuple[dict, list]:
    async with asyncio.TaskGroup() as tg:
        profile = tg.create_task(get_profile(user_id))
        orders = tg.create_task(get_orders(user_id))
    return profile.result(), orders.result()        # both are certainly done here
```

This way of working is called **structured concurrency**: the lifetime of concurrent tasks follows the structure of the code, as the lifetime of a local variable does.

| | `gather` | `TaskGroup` (3.11+) |
|---|---|---|
| A child fails | The first exception goes to the caller. **The other tasks keep running** | **The others are cancelled** and awaited, then an `ExceptionGroup` is raised |
| Partial results | `return_exceptions=True` returns exceptions as items in the result list | Catch the error inside each child task |
| Results | A list in argument order | `task.result()` for each task |
| Ending it early | Cancel the gather | `tg.cancel()` from Python 3.15 |
| Recommendation | When you want every result, including the failures | **The default** when the tasks belong together |

`return_exceptions=True` is the honest use of `gather`: "send 50 notifications and tell me which ones failed". Then look at every item with `isinstance(item, BaseException)`. If you don't, the errors are lost.

### 2.4 Timeouts

Every call to another system needs a time limit. Without one, a bank that stops answering holds your tasks for ever.

```python
async def quote(client) -> float:
    try:
        async with asyncio.timeout(2):              # Python 3.11+
            token = await client.login()
            return await client.get_rate("EUR", token)
    except TimeoutError:
        return LAST_KNOWN_RATE                      # a value kept from an earlier call
```

- `asyncio.timeout(2)` gives the *whole block* 2 seconds, not each call. When the time is over, it cancels whatever the block is waiting for and raises `TimeoutError`.
- The `except` must stand **outside** the `async with`. Inside the block, the timeout appears as a `CancelledError`, and it becomes a `TimeoutError` only when the block is left.
- The older `await asyncio.wait_for(coro, timeout=2)` does the same for a single awaitable.

⚠️ A timeout does not tell you whether the other side did the work. The bank may have booked the payment and only the answer was late. That is why payment calls need an idempotency key: an identifier sent with the request, so that a repeated request is not booked twice.

### 2.5 Taking results as they come

`gather` and `TaskGroup` wait for everything. Two other tools:

- `for next_done in asyncio.as_completed(tasks): result = await next_done` gives you the results in the order they finish, so you can show the fastest first. `next_done` is not one of your task objects. If you need to know which task it was, write `async for task in asyncio.as_completed(tasks)` (Python 3.13+), which yields the original tasks.
- `done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)` returns when the first task has finished. It does **not** cancel the rest, so cancel the `pending` tasks yourself. It takes Tasks, not bare coroutines.

### 2.6 The section in one minute

> 🎯 "Calling an `async def` function gives me a coroutine, and nothing has run yet. Awaiting it runs it inside my current task. `create_task` makes it independent and concurrent. A Task is a Future that is filled by running a coroutine.
>
> For several tasks that belong together, I use a `TaskGroup` on 3.11 and later: if one fails, the siblings are cancelled, and nothing outlives the block. With `gather`, the siblings keep running as orphans. I still use `gather` with `return_exceptions=True` when I want all the results, including the failures. And every external call gets an `asyncio.timeout`."

---

## 3. 🎯 "When would you create two event loops?"

**They asked you this.** The question is short, but it tests four things: that you know the rule (one loop per thread), that you know why, that you know the real exceptions, and that you can cross the border between synchronous and asynchronous code.

### 3.1 The rule, and where it comes from

Look at `TinyLoop.run` in §1.4. It is a `while` loop that occupies its thread until all tasks are done. Two of them in one thread cannot make progress at the same time: while one runs, the other stands still. A second loop in the same thread would bring nothing, because one loop can already serve all the tasks.

So the rule is: **at most one running event loop per thread.** asyncio enforces it:

| You write | Inside a coroutine, you get |
|---|---|
| `asyncio.run(other())` | `RuntimeError: asyncio.run() cannot be called from a running event loop` |
| `loop.run_until_complete(other())` on the current loop | `RuntimeError: This event loop is already running` |
| the same on a new loop | `RuntimeError: Cannot run the event loop while another loop is running` |

In all three cases the answer is the same: you are already inside a loop, so write `await other()`.

There is a second part to the rule: **asyncio objects belong to one loop.** A Task, a Future, an `asyncio.Lock`, an `asyncio.Queue`, a connection pool of an async driver: each registers its wake-ups with one loop. If you use it from another loop, you get an error such as this one, or in bad cases a task that never wakes up:

```text
RuntimeError: <asyncio.locks.Lock object at 0x... [locked]> is bound to a different event loop
```

So several loops are useful only if there are **several threads or several processes**. The following cases are all of that kind.

### 3.2 Case 1: synchronous code needs an async library

This is the most common real case. You have a synchronous program, for example a Django view, a Celery task or a command-line tool, and the client library you need exists only in an async version.

If you need it once, `asyncio.run(get_rate("EUR"))` in the synchronous function is enough. It creates a loop, uses it, and closes it.

If you need it for every request, that is wasteful. Each `asyncio.run` starts with a new loop, so a connection pool cannot survive from one call to the next. Instead, run one loop permanently in a background thread, and submit work to it:

```python
import asyncio
import threading
from collections.abc import Coroutine
from typing import Any


class AsyncBridge:
    """Runs one event loop in a background thread and lets synchronous code use it."""

    def __init__(self) -> None:
        self._loop = asyncio.new_event_loop()
        self._thread = threading.Thread(target=self._loop.run_forever, name="async-bridge", daemon=True)
        self._thread.start()

    def call[T](self, coro: Coroutine[Any, Any, T], timeout: float = 10) -> T:
        future = asyncio.run_coroutine_threadsafe(coro, self._loop)
        try:
            return future.result(timeout)       # blocks only the calling thread
        except TimeoutError:
            future.cancel()                     # tell the coroutine to stop as well
            raise

    def close(self) -> None:
        self._loop.call_soon_threadsafe(self._loop.stop)
        self._thread.join()
        self._loop.close()


async def get_rate(currency: str) -> float:
    await asyncio.sleep(0.1)                    # stands for an async client library
    print("coroutine runs in", threading.current_thread().name)
    return 0.94


bridge = AsyncBridge()
print("caller is", threading.current_thread().name)
print(bridge.call(get_rate("EUR")))
bridge.close()
```

```text
caller is MainThread
coroutine runs in async-bridge
0.94
```

(`def call[T]` is the generic-function syntax of Python 3.12: the method returns whatever type the coroutine returns.)

**Why the special function?** The loop thread is usually asleep inside `select()`. If another thread puts a callback into the ready queue, the loop does not notice until something else wakes it. Besides, the queue and most other parts of asyncio are not protected against access from several threads. Two functions are made for this purpose:

- `loop.call_soon_threadsafe(callback)` adds a callback and then **wakes the loop**. It does so by writing one byte to an internal socket that the selector always watches.
- `asyncio.run_coroutine_threadsafe(coro, loop)` uses it to start a coroutine on the loop. It returns a `concurrent.futures.Future`, the *thread* kind, whose `result(timeout)` blocks the calling thread.

Treat every other asyncio method as unsafe to call from a different thread.

⚠️ **The deadlock trap:** never call `future.result()` from the loop's own thread. The thread would wait for a coroutine that only this same thread can run.

Django has this bridge built in: `async_to_sync` and `sync_to_async` from the package `asgiref`.

### 3.3 Case 2: an async subsystem inside a threaded application

A desktop application's main thread runs the event loop of its graphical toolkit. An older server is built around threads. You want to add one async part, for example a WebSocket client that listens for updates. Give this part its own thread with its own loop:

```python
import asyncio
import threading


async def listen_for_updates() -> None:
    await asyncio.sleep(0.1)                    # stands for the WebSocket client
    print("update received in", threading.current_thread().name)


thread = threading.Thread(target=lambda: asyncio.run(listen_for_updates()), name="updates")
thread.start()
thread.join()
```

`asyncio.run` works in any thread that has no running loop yet, and it cleans up at the end. Older code calls `new_event_loop()`, `set_event_loop()` and `run_until_complete()` by hand. You no longer need that for a simple case. (Since Python 3.14, `asyncio.get_event_loop()` raises an error if no loop exists, instead of creating one silently. Inside a coroutine, use `asyncio.get_running_loop()`.)

### 3.4 Case 3: isolating a part that sometimes blocks

Suppose your service answers API requests and also consumes a stream with a library that sometimes blocks for 300 ms. On a shared loop, every API request suffers. With its own loop in its own thread, the stream consumer delays only itself.

This has a limit. In the default build of Python, both threads share one GIL (`week2_python/01_gil_threading_multiprocessing.md` §2). The isolation works for blocking *waits*, which release the GIL. If the part does heavy *computation*, give it its own process.

### 3.5 Case 4: tests

A test framework creates a fresh loop for each test, so that forgotten tasks and timers of one test cannot disturb the next. `pytest-asyncio` and the standard library's `IsolatedAsyncioTestCase` do this for you.

The typical error follows from the rule about ownership. A fixture that lives for the whole test session creates a database pool on loop 1. Then a test runs on loop 2 and uses the pool. You get `RuntimeError: Event loop is closed` or "attached to a different loop". The remedy is to give the fixture and the tests the same loop scope, or to create the pool anew for each test. (§6.7 shows async tests.)

### 3.6 Case 5: one loop per process, to use all cores

One loop uses at most one core for your Python code. To use eight cores, you start several processes, each with its own loop:

```bash
uvicorn app:app --workers 4
```

`uvicorn` is a server for async Python web applications. `app:app` means "the object `app` in the module `app.py`", and `--workers 4` starts four processes that share the listening port. The operating system distributes the incoming connections. In Kubernetes, people often run one process per container and increase the number of containers instead.

These are not "two loops in one program". But it is often what the interviewer wants to hear next: how does an async service scale beyond one core? A consequence follows from it: the workers share no memory. An in-process cache or an `asyncio.Lock` exists once *per worker*. Shared state belongs in a database or in Redis.

### 3.7 The anti-pattern

`nest_asyncio` is a package that patches asyncio so that `asyncio.run()` works inside a running loop. It was popular in notebooks. It changes the internals of the loop, it can run other tasks at points where your code does not expect them, and its repository was archived in 2024. If you think that you need it, the border between sync and async code is in the wrong place. Typically, a synchronous helper in the middle of an async call chain calls `asyncio.run`. Make the helper `async`, or run it in a thread.

### 3.8 The answer in one minute

> 🎯 "In a normal application, I wouldn't. The design is one event loop per thread. `asyncio.run` creates it, runs the main coroutine, and closes it. A second loop in the same thread gains nothing, because only one can run at a time, and asyncio raises a `RuntimeError` if you try to nest them.
>
> There are legitimate cases, and all of them involve a second thread or process. The most common is a bridge: synchronous code, like a Celery task, needs an async client. I run a loop in a background thread and submit coroutines with `run_coroutine_threadsafe`. The second is an async subsystem inside a threaded or GUI application. The third is isolating a component that sometimes blocks, so that it doesn't stall the main loop. Test frameworks also create a loop per test. And to use several cores, I run several worker processes with one loop each.
>
> What I avoid is `nest_asyncio`. If I need to call `asyncio.run` inside a running loop, my sync/async boundary is in the wrong place. And objects like locks and connection pools belong to the loop they were created for, so I never share them between loops."

---

## 4. Blocking the loop — the failure mode that matters

### 4.1 See it happen

A task should print a line every 0.1 seconds. Next to it runs a handler that calls `time.sleep(0.5)`, first directly and then in a thread.

```python
import asyncio
import time


async def heartbeat() -> None:
    """Should print every 0.1 s."""
    last = time.perf_counter()
    for _ in range(6):
        await asyncio.sleep(0.1)
        now = time.perf_counter()
        print(f"beat after {now - last:.2f}s")
        last = now


async def bad_handler() -> None:
    await asyncio.sleep(0.15)
    time.sleep(0.5)                                 # blocks the thread, and so the loop


async def good_handler() -> None:
    await asyncio.sleep(0.15)
    await asyncio.to_thread(time.sleep, 0.5)        # a worker thread waits instead


async def main() -> None:
    for handler in (bad_handler, good_handler):
        print(f"--- {handler.__name__}")
        await asyncio.gather(heartbeat(), handler())


asyncio.run(main())
```

```text
--- bad_handler
beat after 0.11s
beat after 0.55s
beat after 0.10s
beat after 0.10s
beat after 0.11s
beat after 0.11s
--- good_handler
beat after 0.11s
beat after 0.11s
beat after 0.11s
beat after 0.10s
beat after 0.10s
beat after 0.10s
```

The second beat came after 0.55 s instead of 0.1 s. In a web service, the heartbeat is every other request. While one handler blocks, no request is read, no response is sent, and even the health check fails.

### 4.2 What blocks

| Blocks the loop | Do this instead |
|---|---|
| `time.sleep(5)` | `await asyncio.sleep(5)` |
| `requests.get(url)`, `urllib` | An async client such as `httpx.AsyncClient` or `aiohttp` |
| A synchronous database driver | An async driver (`asyncpg`, or `psycopg` with its `AsyncConnection`), or a thread |
| `subprocess.run(...)` | `await asyncio.create_subprocess_exec(...)` |
| Reading a large file | `await asyncio.to_thread(path.read_bytes)` (there is no portable non-blocking file read) |
| `json.loads` on 50 MB, a slow regular expression, image processing | A process pool, or a job queue |
| `threading.Lock().acquire()`, `queue.Queue().get()` | The asyncio versions (§6) |

The rule of thumb: between two `await`s, a coroutine should compute for at most a few milliseconds.

### 4.3 Blocking calls that wait: use a thread

```python
result = await asyncio.to_thread(blocking_function, argument)
```

`asyncio.to_thread` runs the function in a worker thread and gives you an awaitable for the result. The loop stays free, because the thread waits without the GIL.

What you should know about it:

- The threads come from the loop's **default executor**, a `ThreadPoolExecutor` with `min(32, CPUs + 4)` threads. On a container that sees 2 CPUs, that is 6. The seventh blocking call has to queue. The same pool also resolves host names for asyncio, so a full pool can delay new connections. For a heavily used blocking library, create your own executor and pass it to `loop.run_in_executor(executor, function, argument)`.
- **Cancelling the `await` does not stop the thread.** Python cannot kill a thread. Set a timeout inside the blocking library as well.
- The function runs in another thread, so it must not touch asyncio objects, and shared data needs a real `threading.Lock`.

### 4.4 Calls that compute: use a process

A thread does not help here, because it needs the GIL to compute. This program runs four computations in a thread pool and then in a process pool. Next to them, a small task measures how late a 10 ms timer fires in the worst case.

```python
import asyncio
import time
from concurrent.futures import Executor, ProcessPoolExecutor, ThreadPoolExecutor


def score(n: int) -> int:
    return sum(i * i for i in range(n))             # pure Python: needs the GIL


async def worst_lag(stop: asyncio.Event) -> float:
    """How late does a 10 ms timer fire, at worst?"""
    worst = 0.0
    while not stop.is_set():
        start = time.perf_counter()
        await asyncio.sleep(0.01)
        worst = max(worst, time.perf_counter() - start - 0.01)
    return worst


async def measure(label: str, pool: Executor) -> None:
    loop = asyncio.get_running_loop()
    stop = asyncio.Event()
    lag = asyncio.create_task(worst_lag(stop))
    start = time.perf_counter()
    await asyncio.gather(*(loop.run_in_executor(pool, score, 5_000_000) for _ in range(4)))
    elapsed = time.perf_counter() - start
    stop.set()
    print(f"{label:<10} total {elapsed:.2f}s   worst loop lag {await lag * 1000:.0f} ms")


async def main() -> None:
    with ThreadPoolExecutor(4) as threads:
        await measure("threads", threads)
    with ProcessPoolExecutor(4) as processes:
        await measure("processes", processes)


if __name__ == "__main__":
    asyncio.run(main())
```

```text
threads    total 0.71s   worst loop lag 65 ms
processes  total 0.18s   worst loop lag 1 ms
```

- **Threads:** no speed-up, and the loop itself gets slow. It has to compete with four computing threads for the GIL and waits several switch intervals of 5 ms for its turn. (Still better than computing directly in the coroutine, which would stop the loop for the full 0.71 s.)
- **Processes:** four times faster on four cores, and the loop is not disturbed.

The arguments and results are pickled, so the rules from `week2_python/01_gil_threading_multiprocessing.md` §6 apply. Create the pool once when the service starts, not for every request. If the work takes longer than a client should wait, use neither: put a job into a queue and answer "accepted".

> 🎯 **This is the sentence that ties Day 8 and Day 9 together:** "asyncio and the GIL are separate topics. asyncio uses one thread, so it has nobody to compete with for the GIL. But that also means that CPU-bound code in a coroutine blocks everything, and moving it to a *thread* helps little, because the thread needs the same GIL. CPU-bound work in an async application goes to a process pool or a job queue."

### 4.5 FastAPI: `def` or `async def`?

A frequent practical question. FastAPI treats the two kinds of endpoint differently:

- `async def` endpoints run **on the event loop**. Everything in them must be non-blocking.
- `def` endpoints run **in a thread pool** (40 threads by default). Blocking libraries are fine there.

So the dangerous combination is `async def` with a synchronous database driver. It is worse than a plain `def`. If all your libraries are synchronous, write `def`. If you are not sure whether a library blocks, `def` is the safer choice.

### 4.6 Finding a blocked loop

**In development: debug mode.** Start with `asyncio.run(main(), debug=True)` or set the environment variable `PYTHONASYNCIODEBUG=1`. asyncio then logs every step that runs longer than 0.1 s:

```text
Executing <Task finished name='GET /report' coro=<handler() done, defined at app.py:12> ...> took 0.506 seconds
```

You see the task's name, so give your tasks names: `create_task(..., name="GET /report")`. To tighten the limit, set `asyncio.get_running_loop().slow_callback_duration = 0.05` at the start of `main`. Debug mode has a cost, so it is not meant for permanent use in production.

**In production: measure event-loop lag.** A task that sleeps for a fixed time and checks how late it wakes up:

```python
import asyncio
import logging
import time

log = logging.getLogger("loop-lag")


async def monitor_loop_lag(interval: float = 0.5, warn_above: float = 0.1) -> None:
    while True:
        start = time.perf_counter()
        await asyncio.sleep(interval)
        lag = time.perf_counter() - start - interval
        if lag > warn_above:                    # in a real service: export it as a metric
            log.warning("event loop was blocked for about %.0f ms", lag * 1000)


async def main() -> None:
    monitor = asyncio.create_task(monitor_loop_lag())
    await asyncio.sleep(0.6)
    time.sleep(0.8)                             # someone blocks the loop
    await asyncio.sleep(0.6)
    monitor.cancel()


logging.basicConfig(format="%(name)s: %(message)s")
asyncio.run(main())
```

```text
loop-lag: event loop was blocked for about 402 ms
```

The block lasted 800 ms, but the monitor reports 402 ms. Its timer was due in the middle of the block, so it sees only the second half. A shorter interval measures more precisely.

**Finding the guilty line in a running process.** `py-spy dump --pid <PID>` (a separate tool, usually run with `sudo`) prints the current stack of every thread. It pauses the process only for a moment. Call it a few times. If the main thread is often in the same function and not in `select`, you have found it. From Python 3.14, `python -m asyncio ps <PID>` lists the tasks of a running process and what each one awaits, and `pstree` shows them as a tree. That helps with the opposite problem: tasks that wait for ever.

**The pattern in your graphs:** latency of *all* endpoints rises together, also of the trivial ones, while CPU use may be low (a blocking wait) or at 100% of one core (a computation).

### 4.7 The section in one minute

> 🎯 "The loop can only switch at an `await`. A blocking call or a long computation in a coroutine freezes every request in the process. Blocking waits go to a thread with `asyncio.to_thread`, computations to a process pool or a queue. I find offenders with asyncio's debug mode, which logs slow steps, and in production I export event-loop lag as a metric."

---

## 5. Cancellation and cleanup — where senior candidates separate

A client closes its browser tab. A timeout expires. Kubernetes stops your container. In each case, a task has to stop in the middle of its work, and it must not leave a half-written file or a lost connection behind. asyncio has one mechanism for all of them.

### 5.1 How cancellation works

`task.cancel()` does not kill the task. It arranges that an exception, `asyncio.CancelledError`, is raised **at the `await` where the task is currently suspended**. From there it behaves like any other exception.

```python
import asyncio


async def export_report() -> None:
    print("open temp file")
    try:
        await asyncio.sleep(10)
        print("never printed")
    except asyncio.CancelledError:
        print("cancelled at the await")
        raise                               # always pass it on
    finally:
        print("delete temp file")


async def main() -> None:
    task = asyncio.create_task(export_report())
    await asyncio.sleep(0.1)
    task.cancel()
    print("cancelled yet?", task.cancelled())
    try:
        await task
    except asyncio.CancelledError:
        print("cancelled now?", task.cancelled())


asyncio.run(main())
```

```text
open temp file
cancelled yet? False
cancelled at the await
delete temp file
cancelled now? True
```

Three things to notice:

1. `cancel()` is a **request**. Directly after it, the task has not even noticed. The exception is delivered in the next round of the loop. So after `cancel()`, always `await` the task: only then has its cleanup finished.
2. The `finally` block ran. That is the place for cleanup. In most code you need no `except CancelledError` at all: `try`/`finally` and `async with` do the right thing.
3. A task that computes without any `await` cannot be cancelled, because there is no point at which the exception could be raised.

If the task was waiting for another task or future, that one is cancelled too. The request travels down the whole chain of `await`s.

### 5.2 Who cancels your code?

Even if you never call `cancel()`, your code gets cancelled:

- `asyncio.timeout()` and `asyncio.wait_for()`, when the time is over,
- a `TaskGroup`, when a sibling fails,
- `asyncio.run()`, which cancels all remaining tasks when `main` returns, and cancels `main` itself when you press Ctrl-C (since Python 3.11),
- many web frameworks, for some of their tasks, when the client disconnects.

So treat **every `await` as a line that may raise `CancelledError`**.

### 5.3 Never swallow `CancelledError`

```python
async def poll_bank(client) -> None:
    while True:
        try:
            await client.poll()
            await asyncio.sleep(1)
        except BaseException:               # ❌ also catches CancelledError
            log.exception("poll failed, trying again")
```

This task cannot be stopped. `cancel()` raises the exception, the loop catches it, and everything goes on. The caller waits for ever: a timeout around it never returns, a `TaskGroup` never closes, and the service does not shut down until Kubernetes kills it.

Write `except Exception:` here. That catches the real errors and lets the cancellation pass, because since Python 3.8 `CancelledError` inherits directly from `BaseException` and not from `Exception`. The change was made for exactly this kind of loop. A bare `except:` has the same problem as `except BaseException:`.

If you must catch it, for example to log something, end the block with `raise`.

⚠️ **How a timeout looks from both sides.** Inside the block, the code sees `CancelledError`. Outside, the caller sees `TimeoutError`. The conversion happens at the border of `asyncio.timeout()`. If the inner code swallows the first, the second never appears.

### 5.4 Work that must not be interrupted

Sometimes the client is gone, but the step must finish: the payment has been sent and the result still has to be stored. `asyncio.shield` protects a task from the cancellation of the one that waits for it:

```python
import asyncio


async def store_result() -> None:
    await asyncio.sleep(0.2)
    print("result stored")


async def handler() -> None:
    storing = asyncio.create_task(store_result())       # keep the reference
    try:
        await asyncio.shield(storing)
    except asyncio.CancelledError:
        print("request cancelled, storing continues")
        await storing                                   # let it finish, then stop
        raise


async def main() -> None:
    task = asyncio.create_task(handler())
    await asyncio.sleep(0.1)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        print("handler ended")


asyncio.run(main())
```

```text
request cancelled, storing continues
result stored
handler ended
```

`shield` protects against `cancel()`, not against a crash or a killed process. For money, the real protection is a durable record: write the intention to the database first, and let a separate job complete unfinished payments.

### 5.5 Fire and forget: the task that vanishes

You want to send a receipt by e-mail without making the client wait:

```python
asyncio.create_task(send_receipt(order))        # ❌ nobody keeps the task
```

This has two problems.

**Problem 1: the task can disappear.** The event loop keeps only a **weak reference** to its tasks. A weak reference lets you reach an object but does not keep it alive. If nothing else refers to the task, the garbage collector may delete it before it is done.

Often you are lucky, because something else does hold it. A task in the ready queue is held by the queue. A task in `asyncio.sleep` is held by the timer. A task that waits for a socket is held by the selector. But a task that waits for a plain Future, which only the task itself knows about, forms a closed circle that nobody outside refers to:

```python
import asyncio
import gc

gc.disable()                            # so that the collection happens where we want it


async def wait_for_confirmation() -> None:
    confirmation = asyncio.get_running_loop().create_future()
    await confirmation
    print("never printed")


async def main() -> None:
    asyncio.create_task(wait_for_confirmation(), name="audit-log")      # no reference kept
    await asyncio.sleep(0)              # let it start
    print("tasks before:", len(asyncio.all_tasks()))
    gc.collect()                        # normally runs by itself, at any time
    print("tasks after: ", len(asyncio.all_tasks()))


asyncio.run(main())
```

```text
tasks before: 2
tasks after:  1
Task was destroyed but it is pending!
task: <Task pending name='audit-log' coro=<wait_for_confirmation() ...> wait_for=<Future pending ...>>
```

You cannot see from the outside which case you have, so the rule is simple: always keep a reference.

**Problem 2: errors come late or never.** If the task fails, nobody awaits it. You get a log message `Task exception was never retrieved`, and only when the task object is deleted.

The repair handles both:

```python
import asyncio
import logging
from collections.abc import Coroutine
from typing import Any

log = logging.getLogger(__name__)
background_tasks: set[asyncio.Task[None]] = set()


def run_in_background(coro: Coroutine[Any, Any, None]) -> None:
    task = asyncio.create_task(coro)
    background_tasks.add(task)                  # a strong reference
    task.add_done_callback(finished)


def finished(task: asyncio.Task[None]) -> None:
    background_tasks.discard(task)              # done: let it go
    if not task.cancelled() and task.exception() is not None:
        log.error("background task failed", exc_info=task.exception())
```

A `TaskGroup` that lives as long as the application does the first part for you, but one failure cancels the whole group, so each background job must catch its own errors.

And ask the design question first: **may this work be lost?** A background task dies with the process, for example at the next deployment. If the receipt matters, put it in a durable queue (Celery, RabbitMQ, an outbox table).

### 5.6 Graceful shutdown with signals

When Kubernetes or systemd stops your process, it sends the signal **SIGTERM**. A *signal* is a short message from the operating system to a process. Python's default reaction to SIGTERM is to end immediately: no `finally` block runs. After a grace period (30 seconds by default in Kubernetes) follows **SIGKILL**, which cannot be caught.

A clean shutdown uses this period in four steps: take no new work, finish what is running, cancel what does not finish in time, close the connections.

```python
import asyncio
import os
import signal


async def worker(name: str, queue: asyncio.Queue[int]) -> None:
    while True:
        job = await queue.get()
        try:
            await asyncio.sleep(0.2)                    # handle the job
            print(f"{name} finished job {job}")
        finally:
            queue.task_done()


async def main() -> None:
    loop = asyncio.get_running_loop()
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)          # 1. a signal only sets a flag

    queue: asyncio.Queue[int] = asyncio.Queue()
    for job in range(4):
        queue.put_nowait(job)
    workers = [asyncio.create_task(worker(f"w{i}", queue)) for i in range(2)]

    loop.call_later(0.1, os.kill, os.getpid(), signal.SIGTERM)      # pretend to be Kubernetes
    await stop.wait()
    print("signal received, no new jobs from here")

    try:
        await asyncio.wait_for(queue.join(), timeout=5)             # 2. finish what is queued
    except TimeoutError:
        print("gave up waiting")
    for w in workers:                                               # 3. stop the workers
        w.cancel()
    await asyncio.gather(*workers, return_exceptions=True)          #    and let them clean up
    print("clean exit")                                             # 4. close pools here


asyncio.run(main())
```

```text
signal received, no new jobs from here
w0 finished job 0
w1 finished job 1
w0 finished job 2
w1 finished job 3
clean exit
```

- `loop.add_signal_handler(sig, callback)` runs the callback inside the loop, so it may use asyncio objects. It works on Unix systems and only in the main thread. (A handler set with `signal.signal` runs between two arbitrary bytecode instructions, where touching the loop is not safe.)
- `queue.join()` waits until `task_done()` has been called once for every item.
- The time limit in step 2 must be shorter than the grace period of the platform.

In a web service, the server does steps 1 to 3 for you: uvicorn handles SIGTERM, stops accepting connections, and waits for running requests. Your part is step 4, in the startup-and-shutdown function that FastAPI calls *lifespan*.

### 5.7 The section in one minute

> 🎯 "Cancellation in asyncio is a request: `cancel()` raises `CancelledError` at the task's current `await`. I clean up with `finally` or `async with`, and I never swallow the exception, because timeouts, task groups and shutdown are all built on it. It inherits from `BaseException`, so `except Exception` doesn't catch it by accident.
>
> For fire-and-forget tasks, I keep a strong reference, because the loop only holds a weak one and the task can be garbage-collected. I also log its exception in a done callback. On SIGTERM I stop taking work, drain with a deadline, cancel the rest, and wait for the cleanup."

---

## 6. Async iteration, context managers, and synchronisation

### 6.1 `async with` and `async for`

A normal `with` block calls `__enter__` and `__exit__`. Opening a network connection has to wait, and a normal method cannot `await`. So there is a second pair, `__aenter__` and `__aexit__`, used by `async with`. The same holds for loops: `async for` awaits each next item.

```python
import asyncio
from collections.abc import AsyncIterator


class Connection:
    async def __aenter__(self) -> "Connection":
        await asyncio.sleep(0.1)            # the handshake
        print("connected")
        return self

    async def __aexit__(self, exc_type, exc, traceback) -> None:
        await asyncio.sleep(0.1)            # say goodbye
        print("closed")


async def pages(total: int) -> AsyncIterator[list[int]]:
    for number in range(total):
        await asyncio.sleep(0.1)            # fetch one page
        yield [number * 2, number * 2 + 1]


async def main() -> None:
    async with Connection():
        async for page in pages(3):
            print(page)


asyncio.run(main())
```

```text
connected
[0, 1]
[2, 3]
[4, 5]
closed
```

`pages` contains both `await` and `yield`, so it is an **async generator**. It fetches the next page only when the loop asks for it.

⚠️ `async for` is **not** parallel. The pages come one after the other. The word `async` means that *other tasks* can run while this loop waits for its next item.

For your own context managers, `contextlib.asynccontextmanager` is shorter than a class. It works like `contextmanager`, with an `async def` function. Full treatment: `week2_python/07_iterators_generators_context.md`.

### 6.2 asyncio has its own primitives

`asyncio.Lock`, `asyncio.Event`, `asyncio.Semaphore` and `asyncio.Queue` look like the ones from `threading`, and they are not interchangeable:

| | `threading.Lock` | `asyncio.Lock` |
|---|---|---|
| Who waits | The whole thread stops | Only the current task is suspended |
| How to use it | `with lock:` | `async with lock:` |
| Protects between | Threads | Tasks on one loop |
| Safe to use from several threads | Yes | No |

**Why `threading.Lock` is dangerous in async code.** Task A takes the lock and then awaits something. The loop runs task B, which calls `lock.acquire()`. That call blocks the *thread*. The thread is the event loop, so A never gets the chance to continue and release the lock. The whole process is frozen, for ever. (It is harmless if you never `await` while you hold it. But the next person may add an `await`.)

### 6.3 Do you need locks at all, with only one thread?

Between two `await`s, no. Nobody else can run. **Across an `await`, yes.** Here is the withdrawal race from Day 8 again, with tasks instead of threads:

```python
import asyncio

balance = 100


async def withdraw(name: str, amount: int) -> None:
    global balance
    if balance >= amount:                   # check
        await asyncio.sleep(0.01)           # the fraud check: other tasks run here
        balance -= amount                   # act
        print(f"{name} approved, balance {balance}")
    else:
        print(f"{name} declined")


async def withdraw_locked(name: str, amount: int, lock: asyncio.Lock) -> None:
    async with lock:                        # check and act are one unit
        await withdraw(name, amount)


async def main() -> None:
    global balance
    await asyncio.gather(withdraw("a", 80), withdraw("b", 80))

    balance = 100
    lock = asyncio.Lock()
    await asyncio.gather(withdraw_locked("a", 80, lock), withdraw_locked("b", 80, lock))


asyncio.run(main())
```

```text
a approved, balance 20
b approved, balance -60
a approved, balance 20
b declined
```

The race is easier to find than with threads, because you can search for the word `await` between the check and the action. As before, such a lock protects one process. For real balances, the database decides.

### 6.4 `Semaphore`: limit how many run at once

`gather` over 10,000 URLs starts 10,000 requests at the same moment. Your process runs out of *file descriptors* (the numbers that the operating system gives to open files and sockets; the usual limit is 1,024 per process), and the other side sees something like an attack. A semaphore is a counter of free places:

```python
import asyncio
import time


async def main() -> None:
    limit = asyncio.Semaphore(20)
    active = peak = 0

    async def fetch(i: int) -> int:
        nonlocal active, peak
        async with limit:                   # number 21 waits here
            active += 1
            peak = max(peak, active)
            await asyncio.sleep(0.1)        # the request
            active -= 1
        return i

    start = time.perf_counter()
    results = await asyncio.gather(*(fetch(i) for i in range(200)))
    print(len(results), "results, peak", peak, f"time {time.perf_counter() - start:.1f}s")


asyncio.run(main())
```

```text
200 results, peak 20 time 1.1s
```

The arithmetic: 200 requests, 20 at a time, are 10 rounds of 0.1 s, so 1 second and a little overhead. `active += 1` needs no lock, because there is no `await` inside it.

This still creates one task per URL at the start. For a few thousand that is fine. For millions, or for an endless stream, use a queue with a fixed number of workers.

### 6.5 Backpressure — don't let a fast producer drown a slow consumer

A producer reads events from a broker, 50,000 per second. The consumers write them to a database, 10,000 per second. The difference has to go somewhere. With an unbounded `asyncio.Queue()`, 40,000 more events per second stay in memory until the operating system kills the process.

**Backpressure** means that a full consumer slows the producer down. A *bounded* queue does this: when it is full, `await queue.put(item)` waits until there is room.

```python
import asyncio


async def run(maxsize: int) -> None:
    queue: asyncio.Queue[int] = asyncio.Queue(maxsize=maxsize)
    peak = 0

    async def producer() -> None:
        nonlocal peak
        for i in range(200):
            await queue.put(i)              # waits here while the queue is full
            peak = max(peak, queue.qsize())
            await asyncio.sleep(0)          # reading the next event is fast

    async def consumer() -> None:
        while True:
            await queue.get()
            await asyncio.sleep(0.01)       # handling it is slow
            queue.task_done()

    workers = [asyncio.create_task(consumer()) for _ in range(10)]
    await producer()
    await queue.join()                      # every item has been handled
    for w in workers:
        w.cancel()                          # they loop for ever, so end them
    await asyncio.gather(*workers, return_exceptions=True)
    print(f"maxsize={maxsize:<3} longest queue {peak}")


async def main() -> None:
    await run(0)                            # 0 means unbounded
    await run(20)


asyncio.run(main())
```

```text
maxsize=0   longest queue 190
maxsize=20  longest queue 20
```

Both runs take the same time, because the consumers set the pace. Only the memory use differs. In the first run, the queue grows with the amount of input. In the second, it never exceeds 20.

Where does the pressure go next? The producer stops reading from its socket. The operating system's receive buffer fills up, TCP tells the sender to slow down (its *receive window* shrinks to zero), and the pressure arrives at the source. If the source cannot slow down, for example because it is a public API, you must refuse work: answer `429 Too Many Requests` or `503 Service Unavailable`. The one wrong answer is to accept everything and hope.

**The version for production** puts the workers in a `TaskGroup`:

```python
async def main(source: AsyncIterator[Event]) -> None:
    queue: asyncio.Queue[Event] = asyncio.Queue(maxsize=1000)
    async with asyncio.TaskGroup() as tg:
        workers = [tg.create_task(consumer(queue)) for _ in range(20)]
        async for event in source:
            await queue.put(event)
        await queue.join()
        for w in workers:
            w.cancel()              # cancelled children do not count as failures
```

The difference shows when consumers crash. With plain tasks, twenty dead consumers leave the producer waiting at `put` for ever, and there is no error message. With the group, the first crash cancels everything and raises. Decide which errors belong to one event (catch them in the consumer, log, continue) and which should stop the service.

From Python 3.13, `queue.shutdown()` replaces the cancel loop: consumers get `asyncio.QueueShutDown` when the queue is empty.

### 6.6 `contextvars`: data that follows a request

You want the request id in every log line, without passing it through twenty functions. With threads, people use `threading.local()`: each thread has its own value. In asyncio all requests share one thread, so they would overwrite each other's id.

A **context variable** has one value per *task*:

```python
import asyncio
from contextvars import ContextVar

request_id: ContextVar[str] = ContextVar("request_id", default="-")


async def load_order() -> None:
    await asyncio.sleep(0.01)
    print(f"[{request_id.get()}] loading order")        # nobody passed the id


async def handle(rid: str) -> None:
    request_id.set(rid)
    await load_order()


async def main() -> None:
    await asyncio.gather(handle("req-1"), handle("req-2"))
    print("main sees:", request_id.get())


asyncio.run(main())
```

```text
[req-1] loading order
[req-2] loading order
main sees: -
```

The rule behind it: **every Task gets a copy of the context when it is created.** So a child task sees what was set before `create_task`. What it sets itself stays in its own copy, which is why `main` still sees the default. A plain `await` creates no task and therefore shares the context.

At the border to threads: `asyncio.to_thread` takes the context along. `loop.run_in_executor` does not. If log lines from an executor have lost their request id, this is the reason.

Logging libraries, tracing tools such as OpenTelemetry, and web frameworks use context variables internally.

### 6.7 Testing async code

A test function needs a running loop. The standard library has a test class for this:

```python
import asyncio
import unittest
from unittest.mock import AsyncMock


async def pay(client, amount: int) -> str:
    """Try up to three times, with 50 ms per attempt."""
    for _attempt in range(3):
        try:
            return await asyncio.wait_for(client.charge(amount), timeout=0.05)
        except TimeoutError:
            continue
    return "failed"


class PayTest(unittest.IsolatedAsyncioTestCase):
    async def test_retries_after_a_timeout(self) -> None:
        client = AsyncMock()
        client.charge.side_effect = [TimeoutError(), "ok"]      # first call fails, second works
        self.assertEqual(await pay(client, 100), "ok")
        self.assertEqual(client.charge.await_count, 2)

    async def test_gives_up_when_the_bank_hangs(self) -> None:
        async def hang(amount: int) -> str:
            await asyncio.sleep(10)
            return "too late"

        client = AsyncMock()
        client.charge.side_effect = hang
        self.assertEqual(await pay(client, 100), "failed")      # takes 0.15 s, not 30 s


if __name__ == "__main__":
    unittest.main()
```

- `IsolatedAsyncioTestCase` runs each test method in its own fresh loop.
- `AsyncMock` is a mock object whose calls can be awaited. `side_effect` is a list of results (exceptions in it are raised) or a function to call instead. `await_count` counts how often it was awaited.
- With pytest, the plugin `pytest-asyncio` does the same. Mark a test with `@pytest.mark.asyncio`, or set `asyncio_mode = "auto"` in the pytest configuration and write `async def test_...` without a mark. ⚠️ Without a plugin, pytest cannot run `async def` tests. Since version 8.4 they fail. Older versions only skipped them with a warning, so a green report could hide tests that never ran.

Three habits keep async tests reliable:

- **Do not wait with fixed sleeps** such as "sleep 0.5 s, then check". They are slow, and they fail on a busy machine. Wait for an `asyncio.Event` that the code sets.
- **Give each test a time limit**, so that a deadlock becomes a failure and not a hanging pipeline.
- **Test the cancellation path:** start the task, cancel it, await it, and check that the cleanup happened.

### 6.8 The section in one minute

> 🎯 "One thread doesn't mean no races. Between awaits I'm safe; if I check something, await, and then act on it, I need an `asyncio.Lock`, or better, an atomic statement in the database. I never hold a `threading.Lock` across an `await`: the next task that wants it blocks the thread, and the owner can't continue to release it.
>
> I bound everything: a semaphore for concurrent calls, a `maxsize` on every queue. A full queue makes the producer wait, and that is backpressure. Request-scoped data like a trace id goes into a `ContextVar`, because each task gets its own copy of the context."

---

## 7. Connect to your work

> 🎯 "At Guane I built FastAPI microservices with Celery and RabbitMQ for async task queues, and the boundary between them is exactly the sync/async question. An `async def` endpoint is a coroutine on the event loop. A Celery worker is a separate process that takes jobs from the broker and normally runs them synchronously. So the design decision is what belongs in the request path as an awaited I/O call, and what is handed to a queue. The rule I use: anything CPU-bound, and anything that takes longer than a client should wait, goes to the queue. CPU-bound work would block every other request on the loop. Long work would be lost if the client disconnects or the process restarts.
>
> The bug I've seen most often is a synchronous database driver inside an async endpoint. It looks correct, and the tests pass under low load. Under concurrency, the whole service serialises, because every query blocks the single loop thread. The tell is that latency grows linearly with concurrency instead of staying flat."

**The words behind it.** *Celery* is a Python library for background jobs. *RabbitMQ* is the message broker that stores the jobs until a worker takes one. "The service serialises" means that requests are handled one after another.

**Why does latency grow linearly?** Say a query takes 20 ms and blocks the loop. With one user, a request takes 20 ms. With 50 users at once, the last one waits for 49 others: 50 × 20 ms = 1 s. With an async driver, the 50 queries wait at the same time, and each takes about 20 ms, as long as the database can serve them in parallel.

**The follow-up "How would you fix it?"** has three answers, from fast to thorough: change the endpoint to a plain `def`, so that FastAPI runs it in its thread pool; wrap the call in `asyncio.to_thread`; replace the driver with an async one. Then prove the effect with the lag metric from §4.6.

---

## 8. Lab

You need Python 3.12 or newer and nothing else. Put each program into its own file. Total time: about two hours.

### 8.1 Prove each concept

**Goal:** see sequential, concurrent, blocked and cancelled execution in the timings.

1. Save this as `lab1.py`.
2. Cover the comments, and write down your prediction for each line.
3. Run `python lab1.py` and compare.

```python
"""lab1.py: run it and read the timings."""
import asyncio
import time


async def work(n: int, delay: float = 0.5) -> int:
    await asyncio.sleep(delay)
    return n


async def fail() -> None:
    await asyncio.sleep(0.1)
    raise ValueError("boom")


async def main() -> None:
    # 1. Sequential against concurrent
    t = time.perf_counter()
    for i in range(5):
        await work(i)
    print(f"sequential : {time.perf_counter() - t:.2f}s")   # about 2.5: five waits in a row

    t = time.perf_counter()
    await asyncio.gather(*[work(i) for i in range(5)])
    print(f"gather     : {time.perf_counter() - t:.2f}s")   # about 0.5: five waits at once

    # 2. Blocking the loop
    async def blocker() -> None:
        time.sleep(1)                                       # wrong on purpose

    t = time.perf_counter()
    await asyncio.gather(blocker(), work(0))
    print(f"blocked    : {time.perf_counter() - t:.2f}s")   # about 1.5

    # 3. to_thread rescues it
    t = time.perf_counter()
    await asyncio.gather(asyncio.to_thread(time.sleep, 1), work(0))
    print(f"to_thread  : {time.perf_counter() - t:.2f}s")   # about 1.0

    # 4. A TaskGroup cancels the siblings when one task fails
    t = time.perf_counter()
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(work(1, 5))
            tg.create_task(fail())
    except* ValueError as group:
        print(f"TaskGroup  : {time.perf_counter() - t:.2f}s, caught {group.exceptions}")


asyncio.run(main())
```

Expected output:

```text
sequential : 2.50s
gather     : 0.50s
blocked    : 1.50s
to_thread  : 1.00s
TaskGroup  : 0.10s, caught (ValueError('boom'),)
```

**What to conclude.** Line 3 is the interesting one. Why 1.5 and not 1.0? `gather` puts both tasks in the ready queue. The blocker runs first and holds the thread for one second. Only then can `work(0)` start its 0.5 s sleep. The last line takes 0.1 s and not 5, because the group cancelled `work(1, 5)`.

**If it doesn't work:** `AttributeError: module 'asyncio' has no attribute 'TaskGroup'` or a syntax error at `except*` means that your Python is older than 3.11. If you named the file `asyncio.py`, rename it: Python imports your file instead of the library.

### 8.2 Watch one slow handler hurt everybody

**Goal:** measure what a blocking call does to other clients of the same server.

1. Save this as `lab2.py`. It starts a small TCP server and ten clients in one program. One request in ten is "slow".

```python
"""lab2.py: a blocking handler and its effect on the fast requests."""
import asyncio
import sys
import time

MODE = sys.argv[1] if len(sys.argv) > 1 else "block"


async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    while line := await reader.readline():              # an empty result means: client is gone
        if line == b"slow\n":
            if MODE == "block":
                time.sleep(0.2)                         # stands for a synchronous database driver
            else:
                await asyncio.to_thread(time.sleep, 0.2)
        writer.write(b"done\n")
        await writer.drain()                            # waits if the client reads too slowly
    writer.close()


async def client(number: int, port: int, fast_times: list[float]) -> None:
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    for i in range(20):
        slow = (number + i) % 10 == 0
        start = time.perf_counter()
        writer.write(b"slow\n" if slow else b"fast\n")
        await writer.drain()
        await reader.readline()
        if not slow:
            fast_times.append((time.perf_counter() - start) * 1000)
    writer.close()


async def main() -> None:
    server = await asyncio.start_server(handle, "127.0.0.1", 0)     # port 0: any free port
    port = server.sockets[0].getsockname()[1]
    fast_times: list[float] = []
    await asyncio.gather(*(client(n, port, fast_times) for n in range(10)))
    fast_times.sort()
    print(f"{MODE}: fast requests: median {fast_times[len(fast_times) // 2]:.1f} ms, "
          f"p95 {fast_times[int(len(fast_times) * 0.95)]:.1f} ms")
    server.close()


asyncio.run(main())
```

2. Run `python lab2.py block`, then `python lab2.py thread`.
3. Run `PYTHONASYNCIODEBUG=1 python lab2.py block` and find the lines with `Executing ... took`.

One run on the Linux machine:

```text
block: fast requests: median 206.1 ms, p95 207.4 ms
thread: fast requests: median 0.4 ms, p95 0.8 ms
```

The *median* is the middle value: half of the requests were faster. The *p95* is the value that 95% of the requests stay below.

**What to conclude.** Only one request in ten was slow, and the fast requests do no work at all. Yet with the blocking handler, the typical fast request took as long as a slow one, because it stood behind one. With the thread, they are not affected. The debug lines name the function `handle`, which contains the blocking call.

### 8.3 Exercise: a bounded, order-preserving `amap`

A typical live-coding task: write `amap(fn, items, limit)`. It applies an async function to all items, runs at most `limit` calls at a time, returns the results in input order, and does not create one task per item. Try it for 20 minutes before you open the solution.

<details markdown="1">
<summary><strong>Solution</strong></summary>

A fixed number of workers share one iterator. Each worker takes the next item together with its position, and writes the result into that position.

```python
import asyncio
import time
from collections.abc import Awaitable, Callable, Iterable


async def amap(fn: Callable[[int], Awaitable[int]], items: Iterable[int], limit: int) -> list[int]:
    numbered = enumerate(items)             # shared by all workers
    results: dict[int, int] = {}

    async def worker() -> None:
        for index, item in numbered:        # no await inside next(), so no race
            results[index] = await fn(item)

    async with asyncio.TaskGroup() as tg:
        for _ in range(limit):
            tg.create_task(worker())
    return [results[i] for i in range(len(results))]


async def double(x: int) -> int:
    await asyncio.sleep(0.1)
    return x * 2


start = time.perf_counter()
print(asyncio.run(amap(double, range(10), limit=5)))
print(f"{time.perf_counter() - start:.1f}s")
```

Expected output:

```text
[0, 2, 4, 6, 8, 10, 12, 14, 16, 18]
0.2s
```

Ten items, five at a time, are two rounds of 0.1 s.

Points to say aloud: several tasks may share the iterator, because `next()` contains no `await`. With threads, this would need a lock. If one call fails, the `TaskGroup` cancels the other workers. If you want to continue after errors, catch the exception inside `worker` and store it as the result.

</details>

### 8.4 Two more checks

- **The bridge.** Run `AsyncBridge` from §3.2. Then add a coroutine that sleeps for 5 seconds and call it with `timeout=1`. You should get a `TimeoutError` after one second. Add `try/except asyncio.CancelledError` with a `print` to the coroutine, and check that it really was cancelled.
- **The tiny loop.** In `tinyloop.py` (§1.4), replace `yield from sleep(0.1)` in `ticker` with `time.sleep(0.1)` followed by `yield from sleep(0)`. Predict what happens to the line `server: sending` before you run it. The ticks still come every 0.1 s. The server's timer is checked only between two blocking calls, so its line appears at the next opportunity after 0.3 s. Now make the blocking sleep 1 second. The server's line comes at about 1 s, instead of 0.3 s.

Drills D2.4 and D2.5 in `practice/U02_python.md` continue with load tests, timeouts and cancellation.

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
14. asyncio has only one thread. How can it still have race conditions?
15. Describe a graceful shutdown of an async worker after SIGTERM.
16. Why do you use a `ContextVar` and not `threading.local()` for a request id in asyncio?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A coroutine is the paused function call you get from calling an `async def` function; it does nothing by itself. A Task wraps a coroutine and runs it on the loop, concurrently with others. A Future is a box for a later result with callbacks; a Task is a Future whose result comes from its coroutine.

**2.** Each `await` waits for the result before the loop starts the next call. The time is the sum of all calls. Start them as tasks first, with a `TaskGroup` or `gather`, and wait for them together.

**3.** With `gather`, the first exception goes to the caller and the siblings continue as orphans. A `TaskGroup` cancels the siblings, waits for their cleanup, and raises an `ExceptionGroup`.

**4.** Normally never: one loop per thread. Legitimate: a loop in a background thread as a bridge from synchronous code; an async subsystem inside a threaded or GUI program; isolating a component that sometimes blocks. Also one loop per test, and one per worker process to use several cores. Anti-pattern: nesting loops with `nest_asyncio`, or calling `asyncio.run` inside a running loop.

**5.** It submits a coroutine to a loop that runs in another thread, and returns a `concurrent.futures.Future` on which the calling thread can wait. The loop's structures are not thread-safe, and the loop may be asleep in the selector. This function adds the work safely and wakes the loop.

**6.** To a process pool with `loop.run_in_executor`, or to a job queue if it takes long. A thread needs the same GIL to compute, so there is no speed-up, and the loop is delayed because it competes for the GIL.

**7.** Timeouts, task groups and shutdown work by raising this exception inside the task. If the task swallows it, it goes on running, and whoever cancelled it waits for ever.

**8.** So that the common `except Exception:` in retry loops and error handlers does not catch it by accident. This has been the case since Python 3.8.

**9.** The loop holds only a weak reference, so the garbage collector may delete the task before it is finished. Its exception is also not reported in time. Keep it in a set, and remove it in a done callback that logs errors, or use a `TaskGroup`.

**10.** If one task holds it across an `await` and another task tries to acquire it, the second one blocks the whole thread. That thread is the event loop, so the first task can never continue and release the lock.

**11.** Measure event-loop lag: a task sleeps for a fixed time and records how late it wakes up. Symptoms are latency that rises for all endpoints together. `py-spy dump` shows the guilty function. In development, debug mode logs every step above 0.1 s.

**12.** Calculate how long to sleep, ask epoll or kqueue for ready sockets for at most that long, move the due timers to the ready queue, run all ready callbacks. When a coroutine awaits a pending Future, its Task registers a wake-up callback on that Future. When the Future completes, the callback goes to the ready queue, and the Task calls `send` on the coroutine, which continues after its `await`.

**13.** A slow consumer makes the producer slow down, so that work does not pile up in memory. With `maxsize` set, `await queue.put()` suspends the producer while the queue is full.

**14.** Tasks can switch at every `await`. If a task checks a condition, awaits, and then acts, another task may have changed the data in between. Protect the whole sequence with an `asyncio.Lock`, or let the database do it in one atomic statement.

**15.** A signal handler registered with `loop.add_signal_handler` sets an event. The program stops taking new work and waits for the queue and the running jobs, with a deadline shorter than the platform's grace period. It cancels what is left, awaits the cancelled tasks so that their cleanup runs, and closes connection pools.

**16.** All tasks share one thread, so a thread-local value would be overwritten by the next request. A context variable has a separate value for each task, because every task gets a copy of the context when it is created.

</details>

**Tomorrow: decorators, closures, and exceptions — all three were live-coding topics in your interview.**
