# Python Concurrency: The Complete Guide

This is the reference for threads, processes and `asyncio` in one place: what each tool does, a small program that shows it, and when to choose it. Read Parts 1 to 4 in order, because each builds on the one before. Parts 5 to 8 can be read alone. Part 10 holds spoken interview answers.

The two week chapters go deeper on single points: `week2_python/01_gil_threading_multiprocessing.md` (GIL, races, start methods) and `week2_python/02_asyncio.md` (event loop, cancellation, shutdown).

The examples are complete programs. Save one as a file and run it with `python file.py` (or `uv run python file.py`). They work on Python 3.10 and later unless a comment says otherwise. The printed outputs come from Python 3.10 on Linux with four cores; times will differ on your machine.

---

## Part 1: Foundations - Understanding the Basics

### 1.1 Process vs Thread (OS Level)

Suppose a backend must score 1,000 payments for fraud and also answer HTTP requests at the same time. Something must run two activities at once. The operating system (OS) offers two units for that.

**Process:** a running program with its own private memory.

- Each process has its own **address space**: the set of memory addresses it can use. The same address in two processes refers to different physical memory, so neither can read the other's variables.
- A Python process therefore has its own interpreter, its own objects and its own GIL (the lock explained in Part 4).
- If one process crashes, the others keep running.
- To exchange data, processes need **IPC** (inter-process communication): a pipe, a socket, a file or a shared block of memory. A pipe carries bytes, so Python objects must first be **serialized**, that is, converted to bytes and rebuilt on the other side.

**Thread:** one sequence of execution inside a process.

- All threads of a process share its memory, so they see the same Python objects. Passing an object to another thread costs nothing.
- Each thread has its own **stack**: the memory area that holds its active function calls.
- Threads are cheaper to create than processes, and the OS switches between them faster.
- Shared memory is also the danger. Two threads can change the same object at the same moment. A bug that depends on this timing is called a **race condition** (§5.2).

The difference is visible in a few lines. A thread and a process both append to the same list:

```python
import multiprocessing
import os
import threading

ledger: list[str] = []


def append(label: str) -> None:
    ledger.append(label)
    print(f"{label}: pid is parent's: {os.getpid() == PARENT}, ledger = {ledger}")


if __name__ == "__main__":
    PARENT = os.getpid()
    ctx = multiprocessing.get_context("fork")      # not available on Windows

    thread = threading.Thread(target=append, args=("thread",))
    thread.start()
    thread.join()

    process = ctx.Process(target=append, args=("process",))
    process.start()
    process.join()

    print("parent sees:", ledger)
```

```text
thread: pid is parent's: True, ledger = ['thread']
process: pid is parent's: False, ledger = ['thread', 'process']
parent sees: ['thread']
```

- `start()` begins the activity. `join()` waits until it has finished.
- `os.getpid()` returns the process ID, the number the OS gives to each process. The thread has the same number as the parent: it is the same process.
- The child process appended to **its own copy** of the list. The parent never sees that change.
- `fork` is one way to create a process: the OS duplicates the parent. The other ways, and why `fork` is no longer the default, are in §6.5.

### 1.2 CPU-Bound vs I/O-Bound Tasks

Before you choose threads, processes or `asyncio`, ask one question: what is this code waiting for?

**CPU-bound:** the processor is the bottleneck. A faster processor would make the task faster. Examples: resizing images, parsing a large file, compressing data, computing a risk score in pure Python.

**I/O-bound:** the task spends most of its time waiting for something outside the processor (I/O means input/output). Examples: HTTP calls, database queries, reading from disk. A faster processor changes almost nothing.

You don't have to guess. Compare two clocks: `time.perf_counter()` measures elapsed time, as a clock on the wall would. `time.process_time()` counts only the time in which the processor worked for this process.

```python
import time
from collections.abc import Callable


def cpu_bound() -> None:
    sum(i * i for i in range(3_000_000))


def io_bound() -> None:
    time.sleep(0.5)          # stands for a network call: waiting, no computing


def measure(func: Callable[[], None]) -> None:
    wall, cpu = time.perf_counter(), time.process_time()
    func()
    wall, cpu = time.perf_counter() - wall, time.process_time() - cpu
    print(f"{func.__name__:10} wall {wall:.2f}s  cpu {cpu:.2f}s  → {cpu / wall:.0%} computing")


measure(cpu_bound)
measure(io_bound)
```

Output of one run (your times will differ, the percentages will not differ much):

```text
cpu_bound  wall 0.10s  cpu 0.10s  → 100% computing
io_bound   wall 0.51s  cpu 0.00s  → 0% computing
```

Near 100% means CPU-bound: only more processor cores can help. Near 0% means I/O-bound: you can run many such tasks at once on one core, because each of them is mostly waiting. Many real endpoints are a mix. Measure the two parts separately.

---

## Part 2: Concurrency vs Parallelism vs Asynchronous

These three words are often used as if they meant the same. They answer different questions.

### 2.1 Concurrency

**Definition:** several tasks are in progress during the same period. They don't have to run at the same instant.

One cook prepares three dishes. While the pasta boils, the cook cuts vegetables. Only one action happens at any instant, but all three dishes make progress. Concurrency is about how the work is **structured**: into tasks that can be paused and resumed.

```text
Timeline (concurrent, one core):
Task A: [===]     [===]     [===]
Task B:      [===]     [===]
        ─────────────────────────▶ time
```

### 2.2 Parallelism

**Definition:** several tasks run at the **same instant**.

This is two cooks, each with their own dish. It needs hardware that can do two things at once, usually several processor cores. Parallelism is about **execution**.

```text
Timeline (parallel, two cores):
Core 1: [Task A===============]
Core 2: [Task B===============]
        ─────────────────────────▶ time
```

### 2.3 Asynchronous

**Definition:** you start an operation and don't stop to wait for it. You continue with other work and collect the result later.

It is a style of **calling** an operation. A blocking call returns when the result is ready. An asynchronous call returns at once and hands you an object that will hold the result. Compare the two:

```python
import asyncio
import time


async def fetch_rate(currency: str) -> str:
    await asyncio.sleep(0.2)                 # stands for a network call
    return f"{currency}=0.95"


async def main() -> None:
    start = time.perf_counter()
    await fetch_rate("EUR")                  # wait here until it is done
    await fetch_rate("USD")
    print(f"one after the other: {time.perf_counter() - start:.1f}s")

    start = time.perf_counter()
    eur = asyncio.create_task(fetch_rate("EUR"))   # start, do not wait
    usd = asyncio.create_task(fetch_rate("USD"))
    print("both started, doing other work")
    print(await eur, await usd)              # collect the results
    print(f"overlapping: {time.perf_counter() - start:.1f}s")


asyncio.run(main())
```

```text
one after the other: 0.4s
both started, doing other work
EUR=0.95 USD=0.95
overlapping: 0.2s
```

The keywords `async` and `await` are explained in Part 8. The point here: both versions run in one thread. The second is faster because the two waiting periods overlap.

### 2.4 The Key Relationships

| Concept | Question it answers | Typical Python tool |
|---------|---------------------|---------------------|
| Concurrency | Can several tasks be in progress together? | `threading`, `asyncio` |
| Parallelism | Can several tasks compute at the same instant? | `multiprocessing`; threads only in special cases (§4.5, §4.6) |
| Asynchronous | Can I start something without waiting for it? | `asyncio`, futures (Part 7), callbacks |

- **Concurrency without parallelism** is normal: `asyncio` runs thousands of tasks in one thread on one core.
- **Parallelism without shared structure** also exists: two independent programs on two cores.
- A **callback** is a function you hand over so that it is called when the operation completes. It is the older way to receive an asynchronous result; `await` replaced it in most Python code.

> 🎯 "Concurrency is about dealing with many things during the same period; parallelism is about doing many things at the same instant. asyncio gives me the first, several processes give me the second."

---

## Part 3: Python's Execution Model

The GIL looks like an arbitrary restriction until you know two facts: how Python runs your code, and how it decides to free memory.

### 3.1 How Python Runs Your Code

```text
source code (.py)
       │  compiled automatically, once per module
       ▼
bytecode (cached on disk as .pyc)
       │  read one instruction after another
       ▼
interpreter loop, also called the Python virtual machine
       │  for each instruction, executes a piece of C code
       ▼
processor
```

**Bytecode** is a list of small instructions for an imaginary machine. **CPython**, the standard Python implementation written in C, contains a loop that reads these instructions and executes them. It is **stack-based**: instructions put values on a small stack and take them from it.

The `dis` module (short for *disassembler*) prints the bytecode of a function:

```python
import dis


def add() -> int:
    x = 1
    y = 2
    return x + y


for instruction in dis.get_instructions(add):
    print(instruction.opname, instruction.argrepr)
```

Output on Python 3.10:

```text
LOAD_CONST 1
STORE_FAST x
LOAD_CONST 2
STORE_FAST y
LOAD_FAST x
LOAD_FAST y
BINARY_ADD 
RETURN_VALUE 
```

`LOAD_CONST` puts a constant on the stack, `STORE_FAST` moves the top of the stack into a local variable, `LOAD_FAST` does the reverse, `BINARY_ADD` replaces the two top values with their sum. The names change between versions. Since 3.11 the addition is called `BINARY_OP` and the list starts with `RESUME`; newer versions also merge pairs of instructions. The idea is unchanged: **one line of Python is several instructions, and a thread can lose its turn between some of them.** That fact returns in §5.2.

### 3.2 Reference Counting - Why It Matters

CPython must know when an object is no longer needed. Its main method is **reference counting**: every object stores how many references point to it. When the count reaches zero, the memory is freed immediately.

```python
import sys

payment = ["CHF", 100]
base = sys.getrefcount(payment)

alias = payment                              # one more reference
print("after alias = payment:", sys.getrefcount(payment) - base)

del alias                                    # one less
print("after del alias:      ", sys.getrefcount(payment) - base)
```

```text
after alias = payment: 1
after del alias:       0
```

The example prints *differences* on purpose. `sys.getrefcount` used to include one extra reference for its own argument; since Python 3.14 the interpreter can avoid that extra count for local variables of a function, so the absolute number depends on the version and on the place of the call.

Now the problem. Almost every operation changes a reference count: an assignment, a function call, an insertion into a list. In C, `count += 1` is three steps: read, add, write. If two threads do this at the same instant without protection, one update is lost:

```text
count in memory: 5
Thread 1: read 5                     Thread 2: read 5
Thread 1: 5 + 1 = 6                  Thread 2: 5 + 1 = 6
Thread 1: write 6                    Thread 2: write 6
count in memory: 6, although two references were added. Correct: 7
```

A count that is too low is dangerous. The object is freed while somebody still uses it, and the program reads memory that now belongs to something else. The result is a crash or corrupted data. A count that is too high is a leak: the object is never freed.

CPython had to protect these counters. The simplest protection is one lock around everything. That is the GIL.

---

## Part 4: The GIL (Global Interpreter Lock) - Deep Dive

### 4.1 What is the GIL?

The **GIL** (Global Interpreter Lock) is one lock inside the CPython process. A **lock**, also called a *mutex* (from *mutual exclusion*), is an object that only one thread can hold at a time. Other threads that want it must wait until it is released.

A thread must hold the GIL to execute Python bytecode. So in the standard build, only one thread per process runs Python code at any instant, however many cores the machine has.

```text
Three CPU-bound threads, one GIL:

Thread 1  ██████░░░░░░░░░░░░██████
Thread 2  ░░░░░░██████░░░░░░░░░░░░      █ holds the GIL, runs bytecode
Thread 3  ░░░░░░░░░░░░██████░░░░░░      ░ waits for the GIL
          ───────────────────────▶ time
```

The GIL belongs to CPython, not to the Python language. Other implementations can do without it (Jython, on the Java virtual machine, has none).

### 4.2 Why Does the GIL Exist?

1. **It protects reference counts.** Only the thread that holds the GIL changes them, so the lost update of §3.2 cannot happen.
2. **It protects the interpreter's own structures**, for example the internals of a `dict` while it grows.
3. **It is cheap.** One lock for everything costs almost nothing in a program with one thread. A lock for every object would have to be taken and released all the time, and would slow down single-threaded programs.
4. **It makes C extensions simpler.** A **C extension** is a module written in C and callable from Python, such as NumPy. Its authors could assume that no other thread touches Python objects while their code runs.
5. **History.** Python appeared in 1991, when ordinary computers had one processor core. Parallel threads were not a goal.

### 4.3 How the GIL Works Internally

Two events make a thread give up the GIL.

**It lets go voluntarily.** Before an operation that may wait (reading a socket, a file, `time.sleep()`, waiting for a lock), CPython's C code releases the GIL and takes it back when the operation is over. Other threads run in the meantime.

**Another thread asks for it.** A thread that computes never waits, so it must be interrupted:

```text
Thread A (running)                      Thread B (wants to run)
─────────────────────────────────────────────────────────────────
runs bytecode, holds the GIL            waits up to 5 ms for the GIL
runs bytecode                           still no GIL: sets the flag
                                        "please release the GIL"
sees the flag at its next check,
finishes the current instruction,
releases the GIL                        takes the GIL, runs bytecode
waits for the GIL
```

- The 5 ms is the **switch interval**. `sys.getswitchinterval()` returns `0.005`; `sys.setswitchinterval(seconds)` changes it. You rarely need to.
- The release happens **only if another thread is waiting**. A program with one thread never pays for it.
- The running thread does not check the flag after every instruction, but at certain points: when a loop jumps back, and around function calls.
- Older articles say "every 100 bytecode instructions". That was the rule in Python 2; Python 3.2 replaced it.

### 4.4 Demonstrating the GIL's Impact

The same CPU-bound function runs four times: one after the other, in four threads, and in four processes.

```python
import time
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

N = 3_000_000


def score(n: int) -> int:
    total = 0
    for i in range(n):
        total += i * i % 7
    return total


def timed(label: str, func: Callable[[], object]) -> None:
    start = time.perf_counter()
    func()
    print(f"{label:12} {time.perf_counter() - start:.2f}s")


def with_pool(pool_type: type[ThreadPoolExecutor] | type[ProcessPoolExecutor]) -> None:
    with pool_type(max_workers=4) as pool:
        list(pool.map(score, [N] * 4))


if __name__ == "__main__":
    timed("sequential", lambda: [score(N) for _ in range(4)])
    timed("4 threads", lambda: with_pool(ThreadPoolExecutor))
    timed("4 processes", lambda: with_pool(ProcessPoolExecutor))
```

One run on a machine with four cores (Python 3.10):

```text
sequential   0.64s
4 threads    0.63s
4 processes  0.18s
```

- **Four threads are not faster** than no threads. Only one of them runs at a time, and the switching adds a little cost.
- **Four processes are more than three times faster.** Each process has its own interpreter and its own GIL. The factor is not exactly four, because starting the processes also takes time.
- The two executors create a group of threads or processes and distribute calls to them. They are explained in Part 7.

A second misunderstanding belongs here: *"the GIL makes my code thread-safe."* It does not. The GIL protects the interpreter's data, not your logic. A thread can lose the GIL between reading a value and writing it back. §5.2 shows money disappearing that way.

### 4.5 When is the GIL NOT a Problem?

1. **I/O-bound work.** The GIL is released during the wait, so many threads can wait at the same time.
2. **C code that releases it.** A C function that works on plain memory, not on Python objects, may release the GIL while it computes. Many NumPy operations, `zlib`, and `hashlib` with inputs above about 2 KB do this. With pandas it depends on the operation.
3. **Programs with one thread.** Nobody else wants the lock.
4. **Several processes.** Each has its own GIL.

Case 2 is worth seeing, because here threads **do** give parallel computation:

```python
import hashlib
import time
from concurrent.futures import ThreadPoolExecutor

DATA = b"x" * 100_000_000          # 100 MB


def digest(_: int) -> str:
    return hashlib.sha256(DATA).hexdigest()


start = time.perf_counter()
for i in range(4):
    digest(i)
print(f"sequential: {time.perf_counter() - start:.2f}s")

start = time.perf_counter()
with ThreadPoolExecutor(max_workers=4) as pool:
    list(pool.map(digest, range(4)))
print(f"4 threads:  {time.perf_counter() - start:.2f}s")
```

```text
sequential: 0.16s
4 threads:  0.04s
```

`hashlib` computes the SHA-256 hash in C without the GIL, so four cores work at once.

### 4.6 The Future: Free-Threaded Python (PEP 703)

PEP 703 (a *PEP*, Python Enhancement Proposal, is the design document for a change to Python) describes a second way to build CPython: **without the GIL**. Threads then run Python bytecode in parallel.

| Version | Status of the free-threaded build |
|---|---|
| 3.13 (2024) | available, experimental |
| 3.14 (2025) | officially supported (PEP 779), still a separate, optional build |
| 3.15 (2026) | still optional; one compiled extension file can now serve several versions (the `abi3t` stable interface) |

It is a separate program, usually named with a `t`. With `uv`:

```bash
uv python install 3.14t
uv run --python 3.14t python -c "import sys; print(sys._is_gil_enabled())"
```

The first command downloads the interpreter. The second prints `False` if the GIL is off. It prints `True` in a standard build, or when an imported C extension does not declare support for this build: the interpreter then switches the GIL back on and shows a warning.

What it costs: single-threaded code runs slower, on average about 1% to 8% depending on the platform according to the 3.15 documentation, and objects need more memory. What it does **not** change: your own race conditions. They become more frequent, because threads really run at the same instant.

How the reference counts stay correct without a GIL, and what subinterpreters add, is in `week2_python/01_gil_threading_multiprocessing.md` §3.

> 🎯 "Free-threading is officially supported since 3.14 but is a separate build, not the default. I would consider it for CPU-bound work on large shared data, after checking that every C extension I use supports it. For an I/O-bound web service it changes little."

---

## Part 5: Threading in Python

### 5.1 Basic Threading

Use threads when a program must wait for several things at once and the libraries are blocking, meaning that a call only returns when the result is there.

```python
import threading
import time


def call_partner(name: str, seconds: float) -> None:
    time.sleep(seconds)                 # stands for a slow HTTP call
    print(f"{name} answered")


start = time.perf_counter()
threads = [
    threading.Thread(target=call_partner, args=("bank", 0.3)),
    threading.Thread(target=call_partner, args=("fraud-service", 0.2)),
]
for thread in threads:
    thread.start()
for thread in threads:
    thread.join()
print(f"total {time.perf_counter() - start:.1f}s")
```

```text
fraud-service answered
bank answered
total 0.3s
```

The total is the longest wait, not the sum (0.5 s), because `sleep` releases the GIL.

Three details that cause trouble in practice:

- **A return value is lost.** `Thread` ignores what the function returns. Use a `ThreadPoolExecutor` (Part 7) when you need results.
- **An exception does not reach the caller.** It is printed to standard error and the thread ends; `join()` raises nothing. An executor passes the exception on.
- **`daemon=True`** marks a thread that must not keep the program alive. When the main program ends, daemon threads are stopped abruptly, without running their `finally` blocks. Don't use them for work that must be completed.

### 5.2 Thread Safety and Race Conditions

A **race condition** is a bug whose result depends on the order in which threads happen to run. Code is **thread-safe** if it gives correct results whatever that order is.

The classic source is **read, compute, write back**. The balance below receives 800,000 deposits of 1 from four threads:

```python
import threading
from collections.abc import Callable


def fee(amount: int) -> int:
    return 0


class UnsafeAccount:
    def __init__(self) -> None:
        self.balance = 0

    def deposit(self, amount: int) -> None:
        current = self.balance                       # 1. read
        new_balance = current + amount - fee(amount) # 2. compute (a call!)
        self.balance = new_balance                   # 3. write


class SafeAccount(UnsafeAccount):
    def __init__(self) -> None:
        super().__init__()
        self.lock = threading.Lock()

    def deposit(self, amount: int) -> None:
        with self.lock:                              # one thread at a time
            super().deposit(amount)


def run(deposit: Callable[[int], None]) -> None:
    def work() -> None:
        for _ in range(200_000):
            deposit(1)

    threads = [threading.Thread(target=work) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()


for account in (UnsafeAccount(), SafeAccount()):
    run(account.deposit)
    print(f"{type(account).__name__}: {account.balance:,} of 800,000")
```

One run. The first number is different every time:

```text
UnsafeAccount: 395,607 of 800,000
SafeAccount: 800,000 of 800,000
```

What happened: thread A read the balance, then lost the GIL during step 2. Thread B made thousands of deposits. When A continued, it wrote back its old value plus 1, and B's deposits vanished.

`threading.Lock` repairs it. The `with` block is a **critical section**: code that only one thread may execute at a time. The lock must cover the read **and** the write. A lock around the write alone changes nothing.

⚠️ **The famous test that proves nothing.** Many articles use a plain `counter += 1` in a loop. On CPython 3.10 and later that usually prints the correct total, because the interpreter does not check for a GIL request between those particular instructions. It is an accident of the implementation, not a guarantee, and it fails on the free-threaded build. Passing such a test is no evidence of thread safety.

### 5.3 Synchronization Primitives

A **synchronization primitive** is a small tool that makes threads wait for each other. These six from Python's `threading` module are the ones to know. Choose by the question you need to answer:

| Tool | Question it answers | Example |
|---|---|---|
| `Lock` | Who may touch this data now? | update a balance |
| `RLock` | Same, but my method calls another method that needs the same lock | a class whose public methods call each other |
| `Semaphore(n)` | Who are the *n* threads that may enter? | at most 3 parallel calls to a partner |
| `Event` | Has this one thing happened yet? | configuration loaded; shutdown requested |
| `Condition` | Is this fact about shared data true now? | is there an item in the buffer? |
| `Barrier(n)` | Have all *n* threads reached this point? | start a load test together |

**Lock and RLock.** If a thread tries to take a `Lock` that it already holds, it waits for itself forever. An `RLock` (*re-entrant* lock) remembers its owner and counts how often the owner took it.

```python
import threading

lock = threading.Lock()
rlock = threading.RLock()

with lock:
    print("Lock, second time: ", lock.acquire(timeout=0.1))
with rlock:
    print("RLock, second time:", rlock.acquire(timeout=0.1))
    rlock.release()
```

```text
Lock, second time:  False
RLock, second time: True
```

`acquire(timeout=0.1)` gives up after 0.1 seconds and returns `False`. Without the timeout, the first line would hang.

**Semaphore.** A counter with a lock. `acquire` decreases it and waits at zero; `release` increases it.

```python
import threading
import time

slots = threading.Semaphore(3)
guard = threading.Lock()
active = peak = 0


def call_partner() -> None:
    global active, peak
    with slots:                         # waits here if 3 are inside
        with guard:
            active += 1
            peak = max(peak, active)
        time.sleep(0.05)
        with guard:
            active -= 1


threads = [threading.Thread(target=call_partner) for _ in range(12)]
for thread in threads:
    thread.start()
for thread in threads:
    thread.join()
print("highest number of parallel calls:", peak)
```

```text
highest number of parallel calls: 3
```

**Event.** A flag that starts as "not set". `wait()` blocks until another thread calls `set()`. It then stays set, and all later calls to `wait()` return at once. A typical use is a clean stop of a background thread:

```python
import threading
import time

stop = threading.Event()


def poll_settlements() -> None:
    while not stop.wait(timeout=0.1):       # returns True as soon as stop is set
        print("polling")
    print("stopped cleanly")


worker = threading.Thread(target=poll_settlements)
worker.start()
time.sleep(0.25)
stop.set()
worker.join()
```

```text
polling
polling
stopped cleanly
```

`stop.wait(timeout=0.1)` is better than `time.sleep(0.1)` in such a loop, because it reacts immediately when somebody asks for the stop.

**Condition.** A lock plus a waiting room. `wait()` releases the lock, sleeps, and takes the lock again before it returns. `notify()` wakes one waiting thread.

```python
import threading

condition = threading.Condition()
items: list[str] = []


def consumer() -> None:
    with condition:
        while not items:                 # a loop, not an if
            condition.wait()             # releases the lock while it sleeps
        print("consumed", items.pop())


def producer() -> None:
    with condition:
        items.append("payment-1")
        condition.notify()


thread = threading.Thread(target=consumer)
thread.start()
producer()
thread.join()
```

```text
consumed payment-1
```

Why `while` and not `if`? After the wake-up, the thread must wait for the lock again, and another consumer may take the item first. So it must check the fact again.

In application code you rarely write a `Condition`. `queue.Queue` contains one and offers `put()` and `get()`, which wait when the queue is full or empty. Prefer it: handing objects over through a queue avoids shared data altogether.

**Barrier.** `Barrier(3).wait()` blocks until three threads have called it, then all three continue together.

### 5.4 Deadlocks

A **deadlock** is a situation in which threads wait for each other in a circle, so none can continue. Two transfers in opposite directions are enough:

```text
Thread 1: transfer A → B             Thread 2: transfer B → A
takes the lock of A                  takes the lock of B
waits for the lock of B ───────┐     waits for the lock of A ───────┐
        (held by Thread 2) ◀───┘             (held by Thread 1) ◀───┘
```

The program does not crash. It uses no CPU and simply stops answering. The standard prevention is a **fixed order**: everybody takes the locks in the same order, so no circle can form.

```python
import threading
import time


class Account:
    def __init__(self, number: int, balance: int) -> None:
        self.number, self.balance = number, balance
        self.lock = threading.Lock()


def transfer_unsafe(source: Account, target: Account, amount: int) -> None:
    with source.lock:
        time.sleep(0.05)                         # makes the bad timing certain
        if not target.lock.acquire(timeout=0.5): # the timeout ends the demo
            print("deadlock detected, giving up")
            return
        source.balance -= amount
        target.balance += amount
        target.lock.release()


def transfer_safe(source: Account, target: Account, amount: int) -> None:
    first, second = sorted((source, target), key=lambda a: a.number)
    with first.lock, second.lock:                # always the lower number first
        source.balance -= amount
        target.balance += amount


a, b = Account(1, 100), Account(2, 100)
for transfer in (transfer_unsafe, transfer_safe):
    threads = [
        threading.Thread(target=transfer, args=(a, b, 10)),
        threading.Thread(target=transfer, args=(b, a, 30)),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    print(transfer.__name__, a.balance, b.balance)
```

One run (which transfer gives up varies, and sometimes both do):

```text
deadlock detected, giving up
transfer_unsafe 90 110
transfer_safe 110 90
```

Read the unsafe half: one thread gave up after 0.5 s and released its lock, so the other could finish. One transfer was lost. A timeout turns "hangs forever" into "fails", which you must then handle. The ordered version needs no such handling. One case remains: a transfer from an account to itself would take the same `Lock` twice and hang, so reject it before you take any lock.

**How to see it in production:** the process is alive, uses no CPU and does not respond. `py-spy dump --pid <PID>` (py-spy is a separate tool that reads a running Python process from outside) prints the current stack of every thread (attaching usually needs `sudo`). Two threads that stand in `acquire` and never move are your deadlock.

### 5.5 Thread-Local Data

Sometimes each thread needs its own version of a variable, for example its own database connection. `threading.local()` creates an object whose attributes are separate for every thread:

```python
import threading

local = threading.local()
local.request_id = "main"


def handle(request_id: str) -> None:
    print("before:", getattr(local, "request_id", "not set"))
    local.request_id = request_id
    print("after: ", local.request_id)


thread = threading.Thread(target=handle, args=("req-42",))
thread.start()
thread.join()
print("main thread still has:", local.request_id)
```

```text
before: not set
after:  req-42
main thread still has: main
```

Two limits:

- In a **thread pool** the same thread serves many requests. A value set for one request is still there for the next. Reset it in a `finally` block.
- In **`asyncio`** all tasks share one thread, so they would share the value too. Use `contextvars.ContextVar` there. It keeps one value per task (`week2_python/02_asyncio.md` §6).

---

## Part 6: Multiprocessing in Python

### 6.1 Basic Multiprocessing

Use several processes when the work is CPU-bound Python code. Each process has its own GIL, so they compute in parallel.

The interface copies `threading` on purpose: `Process(target=..., args=...)`, `start()`, `join()`.

```python
import multiprocessing


def settle(batch: int) -> None:
    total = sum(i * i for i in range(500_000))
    print(f"batch {batch} done in {multiprocessing.current_process().name}, total {total}")


if __name__ == "__main__":
    processes = [multiprocessing.Process(target=settle, args=(n,)) for n in (1, 2)]
    for process in processes:
        process.start()
    for process in processes:
        process.join()
    print("exit codes:", [process.exitcode for process in processes])
```

Output (the first two lines can appear in either order):

```text
batch 1 done in Process-1, total 41666541666750000
batch 2 done in Process-2, total 41666541666750000
exit codes: [0, 0]
```

- An **exit code** is the number a process returns to the OS when it ends. `0` means success, `1` an unhandled exception, a negative number such as `-9` means it was killed by that signal. `-9` is typical for the kernel stopping a process because memory ran out.
- `if __name__ == "__main__":` is required. With the start methods used today (§6.5), the child process imports your file to find the function `settle`. Without the guard, that import would start processes again. Python notices this and raises a `RuntimeError`.

Processes are not free. Creating one takes milliseconds to tens of milliseconds, each has its own interpreter in memory, and all data must be copied between them. For tasks of a few microseconds, this costs more than it gains.

### 6.2 Process Communication

Processes don't share Python objects, so data must be passed explicitly. There are three ways.

**1. Queue.** One process puts objects in, another takes them out, in the same order (*FIFO*: first in, first out). It is safe to use from many processes at once. The value `None` below is a **sentinel**: an agreed special value that means "nothing more will come".

```python
import multiprocessing
from multiprocessing.queues import Queue


def producer(queue: "Queue[str | None]") -> None:
    for i in range(3):
        queue.put(f"payment-{i}")
    queue.put(None)                       # sentinel


def consumer(queue: "Queue[str | None]") -> None:
    while (item := queue.get()) is not None:
        print("received", item)


if __name__ == "__main__":
    queue: "Queue[str | None]" = multiprocessing.Queue()
    workers = [multiprocessing.Process(target=f, args=(queue,)) for f in (producer, consumer)]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join()
```

```text
received payment-0
received payment-1
received payment-2
```

With several consumers, put one sentinel per consumer, because each sentinel stops only one of them.

**2. Pipe.** A direct connection between exactly two processes. `Pipe()` returns its two ends. Each end has `send()` and `recv()`. It is faster than a queue, but it has no protection when several processes write to the same end.

```python
import multiprocessing
from multiprocessing.connection import Connection


def worker(conn: Connection) -> None:
    amount = conn.recv()                  # waits for a message
    conn.send(amount * 2)
    conn.close()


if __name__ == "__main__":
    parent_end, child_end = multiprocessing.Pipe()
    process = multiprocessing.Process(target=worker, args=(child_end,))
    process.start()
    parent_end.send(21)
    print("answer:", parent_end.recv())
    process.join()
```

```text
answer: 42
```

**3. Shared memory.** A block of memory that several processes can access. Nothing is copied, but you get raw numbers or bytes, not Python objects, and race conditions are back.

```python
import multiprocessing
from multiprocessing.sharedctypes import Synchronized


def add(total: "Synchronized[int]") -> None:
    for _ in range(10_000):
        with total.get_lock():            # read + add + write must not be split
            total.value += 1


if __name__ == "__main__":
    total = multiprocessing.Value("i", 0)     # "i" = a C int, start value 0
    processes = [multiprocessing.Process(target=add, args=(total,)) for _ in range(4)]
    for process in processes:
        process.start()
    for process in processes:
        process.join()
    print(total.value)
```

```text
40000
```

`Value` holds one number and `Array` a fixed-length array of numbers; the letter gives the C type (`"d"` is a double). Without `get_lock()` the total would usually be too low. For large blocks, such as a NumPy array, `multiprocessing.shared_memory.SharedMemory` gives a named block of raw bytes that several processes can open.

There is also `multiprocessing.Manager()`. It starts an extra server process that owns normal Python dicts and lists; other processes get **proxies**, objects that forward each operation to that server. Convenient, but every access is a message between processes and therefore slow.

### 6.3 Pickling - The Serialization Requirement

**Pickling** is Python's own way to convert an object into bytes; *unpickling* rebuilds it. Queues, pipes and pools do it for you with every object you pass.

Functions and classes are a special case. Pickle does not store their code. It stores only their **name** (`module.function`), and the other process imports that name. So a function must be reachable by name at the top level of a module. A lambda or a function defined inside another function is not.

```python
import pickle
import threading
from collections.abc import Callable


def top_level(x: int) -> int:
    return x * 2


def make_local() -> Callable[[int], int]:
    def local(x: int) -> int:
        return x * 2
    return local


def check(label: str, obj: object) -> None:
    try:
        size = len(pickle.dumps(obj))
        print(f"{label:16} ok, {size} bytes")
    except (pickle.PicklingError, AttributeError, TypeError) as error:
        print(f"{label:16} {type(error).__name__}: {error}")


check("dict", {"amount": 100})
check("top-level func", top_level)
check("local function", make_local())
check("lock", threading.Lock())
```

Output on Python 3.10 (the exception type and wording differ between versions; the result is the same):

```text
dict             ok, 26 bytes
top-level func   ok, 37 bytes
local function   AttributeError: Can't pickle local object 'make_local.<locals>.local'
lock             TypeError: cannot pickle '_thread.lock' object
```

Locks, sockets, open files and database connections cannot be pickled: they belong to one process. Create them inside the worker process instead of passing them.

⚠️ Never unpickle data from an untrusted source. A pickle can contain instructions that run any code during loading.

### 6.4 Process Pools

Starting one process per item would be wasteful. A **pool** starts a fixed number of worker processes once and hands them one item after another.

```python
import multiprocessing
import operator
import time


def score(x: int) -> int:
    time.sleep(0.05)                      # stands for real work
    return x * x


if __name__ == "__main__":
    items = list(range(8))
    with multiprocessing.Pool(processes=4) as pool:
        start = time.perf_counter()
        print("map          ", pool.map(score, items))
        print(f"               took {time.perf_counter() - start:.1f}s instead of 0.4s")

        pending = pool.map_async(score, items)      # returns at once
        print("map_async    ", pending.get(timeout=5))

        print("imap         ", list(pool.imap(score, items)))
        print("imap_unordered", sorted(pool.imap_unordered(score, items)))
        print("starmap      ", pool.starmap(operator.add, [(1, 2), (3, 4)]))
```

```text
map           [0, 1, 4, 9, 16, 25, 36, 49]
               took 0.1s instead of 0.4s
map_async     [0, 1, 4, 9, 16, 25, 36, 49]
imap          [0, 1, 4, 9, 16, 25, 36, 49]
imap_unordered [0, 1, 4, 9, 16, 25, 36, 49]
starmap       [3, 7]
```

| Method | Behaviour | Use it when |
|---|---|---|
| `map` | waits for everything, returns a list in input order | the results fit in memory |
| `map_async` | returns an object at once; `.get()` waits | the main process has other work to do |
| `imap` | yields results one by one, in input order | you want to process results as a stream |
| `imap_unordered` | yields each result as soon as it is ready | the order doesn't matter |
| `starmap` | like `map`, but unpacks each tuple into arguments | the function has several parameters |

**Chunk size.** Sending each item separately costs one pickle and one message per item. `pool.map(f, items, chunksize=100)` sends 100 items per message. For many small items a larger chunk is much faster. For few items of unequal size, small chunks distribute the work more evenly. `map` picks a chunk size itself; `imap` uses 1 unless you say otherwise.

### 6.5 Start Methods

There are three ways to create the child process, and the default changed recently:

| Method | How it works | Default on |
|---|---|---|
| `spawn` | starts a fresh Python interpreter, which imports your module | Windows; macOS since 3.8 |
| `fork` | the OS duplicates the parent process, including its memory | Linux until 3.13 |
| `forkserver` | a small helper process is started first; it is the one that forks | Linux since 3.14 |

**Why the default moved away from `fork`.** `fork` copies the memory of the parent, but only the one thread that called it. Suppose another thread held a lock at that moment. In the child the lock is still marked as taken, and the thread that would release it does not exist. The child waits forever. Many libraries start threads that you don't see, so this happens in programs that "don't use threads". The fork server is a small process without extra threads, so forking it is safe.

**What changes for your code.** With `spawn` and `forkserver` the child does not inherit the parent's variables. Three things that worked with `fork` stop working:

- a global variable that you changed at run time has its original value in the child, silently;
- arguments must be picklable, including the function;
- the `if __name__ == "__main__":` guard is required.

Choose a method explicitly if you depend on it:

```python
import multiprocessing

if __name__ == "__main__":
    print(multiprocessing.get_all_start_methods())
    ctx = multiprocessing.get_context("spawn")       # only for this pool
    with ctx.Pool(2) as pool:
        print(pool.map(abs, [-1, -2]))
```

Output on Linux:

```text
['fork', 'spawn', 'forkserver']
[1, 2]
```

`multiprocessing.set_start_method("spawn")` sets it for the whole program and may be called only once, at the start. In a library, use `get_context`, because the global choice belongs to the application.

---

## Part 7: concurrent.futures - The High-Level Interface

`Thread` and `Process` leave you to collect results, pass on exceptions and limit the number of workers. The module `concurrent.futures` does this for you, with one interface for threads and processes. Start here in real code.

Two terms:

- An **executor** owns a pool of workers and a queue of waiting calls.
- A **future** is an object that stands for a result that may not exist yet.

### 7.1 ThreadPoolExecutor

For I/O-bound work with blocking libraries. The example calls four partners; `time.sleep` stands for the HTTP request, for example `httpx.get(url, timeout=5)`.

```python
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

PARTNERS = {"bank": 0.3, "fraud": 0.1, "ledger": 0.2, "broken": 0.05}


def call(partner: str) -> str:
    time.sleep(PARTNERS[partner])
    if partner == "broken":
        raise ConnectionError("connection refused")
    return f"{partner}: ok"


start = time.perf_counter()
with ThreadPoolExecutor(max_workers=4) as pool:
    futures = {pool.submit(call, name): name for name in PARTNERS}
    for future in as_completed(futures):
        try:
            print(future.result())
        except ConnectionError as error:
            print(f"{futures[future]}: failed ({error})")
print(f"total {time.perf_counter() - start:.1f}s")
```

```text
broken: failed (connection refused)
fraud: ok
ledger: ok
bank: ok
total 0.3s
```

- `submit(function, *args)` puts the call in the queue and returns a `Future` at once.
- `as_completed(futures)` yields the futures in the order in which they finish, not in the order of submission.
- `future.result()` returns the value, or **raises the exception** that happened in the worker. If you never call it, the error stays invisible.
- The dict `futures` remembers which future belongs to which partner.
- Leaving the `with` block waits until all calls are finished.

If you want results in input order, `pool.map(call, names)` is shorter. It raises the first exception when you reach that result.

**How many workers?** The default is `min(32, cores + 4)`; since 3.13 only the cores available to the process are counted. For I/O the right number depends on what the other side accepts. With a database connection pool of 10, 50 threads only create a queue in front of the pool.

### 7.2 ProcessPoolExecutor

For CPU-bound work. The code is the same with another class name, but the rules of Part 6 apply: a main guard, picklable functions and arguments, and a cost for every call.

```python
import time
from concurrent.futures import ProcessPoolExecutor


def score(n: int) -> int:
    return sum(i * i % 7 for i in range(n))


if __name__ == "__main__":
    jobs = [1_500_000] * 8

    start = time.perf_counter()
    sequential = [score(n) for n in jobs]
    print(f"sequential  {time.perf_counter() - start:.2f}s")

    start = time.perf_counter()
    with ProcessPoolExecutor(max_workers=4) as pool:
        parallel = list(pool.map(score, jobs, chunksize=2))
    print(f"4 processes {time.perf_counter() - start:.2f}s, same result: {sequential == parallel}")
```

One run on four cores:

```text
sequential  0.62s
4 processes 0.18s, same result: True
```

If a worker process dies, for example because the kernel killed it for using too much memory, the pending futures raise `BrokenProcessPool` and the executor cannot be used any more. Create a new one.

Python 3.14 added a third executor, `InterpreterPoolExecutor`. It runs each worker in its own *subinterpreter*, an isolated Python interpreter with its own GIL inside the same process. Many C extensions don't support it yet, so processes remain the usual choice.

### 7.3 Future Object

A future has a state: *pending*, *running*, *cancelled* or *finished*. The methods ask about it or wait for it.

```python
import time
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout


def slow(x: int) -> int:
    time.sleep(0.2)
    return x * 2


def report(future: "Future[int]") -> None:
    print("callback got", future.result())


with ThreadPoolExecutor(max_workers=1) as pool:
    first = pool.submit(slow, 5)
    second = pool.submit(slow, 6)              # waits: there is only one worker
    first.add_done_callback(report)

    print("first running:", first.running(), "| done:", first.done())
    print("second cancelled:", second.cancel())
    try:
        first.result(timeout=0.05)
    except FutureTimeout:
        print("not ready after 0.05s, but still running")
    print("result:", first.result())
```

```text
first running: True | done: False
second cancelled: True
not ready after 0.05s, but still running
callback got 10
result: 10
```

- **`cancel()` works only before the call starts.** A running thread cannot be stopped from outside.
- **`result(timeout=...)` stops the waiting, not the work.** The worker continues. A real limit must be inside the function, for example the timeout of the HTTP client.
- The exception is the built-in `TimeoutError` since Python 3.11; the import above also works on older versions.
- A callback runs in the worker's thread (or at once, if the future is already done). An exception in it is logged and otherwise ignored, so keep callbacks small.

`asyncio` has its own class `asyncio.Future`. The idea is the same, but it is awaited instead of blocking a thread (§8.2).

---

## Part 8: Asyncio - Deep Dive

A server with 10,000 open connections would need 10,000 threads if each connection blocked one. `asyncio` handles them in one thread. This part gives the working knowledge; `week2_python/02_asyncio.md` builds an event loop from scratch and covers shutdown, cancellation and debugging in more depth.

### 8.1 The Event Loop

The **event loop** is a loop that runs in one thread and decides which piece of code continues next. Each turn does roughly this:

```text
1. run everything that is ready to continue
2. ask the OS: which sockets have data? which timers have expired?
   (if nothing is ready, sleep here until something is)
3. mark the code that waited for those events as ready
4. go to 1
```

A piece of code gives control back to the loop **only when it reaches an `await` that must really wait**. This is **cooperative** scheduling. Threads are the opposite, **preemptive**: they can be interrupted at almost any point.

You normally don't touch the loop. `asyncio.run()` creates it, runs one coroutine until it ends, cancels what is left and closes the loop:

```python
import asyncio


async def main() -> None:
    print("hello")
    await asyncio.sleep(0.1)                 # gives control to the loop for 0.1s
    loop = asyncio.get_running_loop()        # the loop that runs this code
    print("loop running:", loop.is_running())


asyncio.run(main())
```

```text
hello
loop running: True
```

- Call `asyncio.run()` once, at the entry point of the program. Inside a running loop it raises a `RuntimeError`.
- Inside async code, use `asyncio.get_running_loop()` if you need the loop object. The older `asyncio.get_event_loop()` raises an error when there is no current loop since Python 3.14; older code relied on it to create one.
- In a web framework such as FastAPI, the server (for example uvicorn) starts the loop. You only write the coroutines.

### 8.2 Coroutines, Tasks, and Futures

Three objects you can write after `await`:

| Object | What it is | How you get it | Does it run by itself? |
|---|---|---|---|
| **Coroutine** | a paused function call | calling an `async def` function | No. Only when awaited or wrapped in a task |
| **Task** | a coroutine that the loop drives | `asyncio.create_task(coro)` | Yes, as soon as the current code gives control back to the loop (§8.1) |
| **Future** | a box for a result that comes later | mostly created by libraries | It is not code; somebody must fill it |

`Task` is a subclass of `Future`: a box that is filled by its own coroutine.

```python
import asyncio


async def load(name: str) -> str:
    print("start", name)
    await asyncio.sleep(0.05)
    return name.upper()


async def main() -> None:
    coro = load("coroutine")
    print("created:", type(coro).__name__)        # nothing has run yet
    print(await coro)

    task = asyncio.create_task(load("task"))
    print("created:", type(task).__name__)        # not started yet either
    await asyncio.sleep(0)                        # let the loop run once
    print("main continues while the task waits")
    print(await task)

    future: asyncio.Future[str] = asyncio.get_running_loop().create_future()
    asyncio.get_running_loop().call_later(0.05, future.set_result, "filled")
    print(await future)


asyncio.run(main())
```

```text
created: coroutine
start coroutine
COROUTINE
created: Task
start task
main continues while the task waits
TASK
filled
```

- "start coroutine" appears only after `await`. Calling `load(...)` without `await` runs nothing; Python later warns `coroutine 'load' was never awaited`.
- `create_task` **schedules** the coroutine. It starts when `main` gives up control, here at `asyncio.sleep(0)`, not at the line of `create_task`.
- `call_later` asks the loop to call a function after a delay. It plays the role of a network library that fills the future when the answer arrives.

⚠️ Keep a reference to every task you create, for example in a set. The loop itself holds only a **weak reference**, one that does not keep an object alive. A task that nobody else refers to can be removed by the garbage collector before it finishes. A `TaskGroup` (§8.4) keeps the references for you.

### 8.3 Running Tasks Concurrently

Several `await`s in a row run one after the other. To overlap the waiting, the coroutines must become tasks. `asyncio.gather` does that and returns the results in the order of the arguments:

```python
import asyncio
import time


async def fetch(name: str, delay: float) -> str:
    await asyncio.sleep(delay)
    return name


async def main() -> None:
    start = time.perf_counter()
    in_order = [await fetch("a", 0.2), await fetch("b", 0.1)]
    print(in_order, f"{time.perf_counter() - start:.1f}s one after the other")

    start = time.perf_counter()
    together = await asyncio.gather(fetch("a", 0.2), fetch("b", 0.1))
    print(together, f"{time.perf_counter() - start:.1f}s with gather")

    for next_done in asyncio.as_completed([fetch("a", 0.2), fetch("b", 0.1)]):
        print("finished:", await next_done)


asyncio.run(main())
```

```text
['a', 'b'] 0.3s one after the other
['a', 'b'] 0.2s with gather
finished: b
finished: a
```

`as_completed` gives the results in the order in which they finish. A common mistake is to write `await fetch(...)` inside a `for` loop and to expect concurrency. That is the first version.

### 8.4 Error Handling in Asyncio

When several tasks run together and one fails, what should happen to the others? There are three answers.

| Call | First error | The other tasks |
|---|---|---|
| `gather(...)` | raised at once | **continue in the background**, their results are lost |
| `gather(..., return_exceptions=True)` | returned as a value in the list | run to the end |
| `TaskGroup` (3.11+) | raised after cleanup, inside an exception group | are cancelled and awaited |

`return_exceptions=True` suits independent calls where partial success is useful. You must then check every result yourself:

```python
import asyncio


async def charge(payment: str) -> str:
    await asyncio.sleep(0.01)
    if payment == "p2":
        raise ValueError(f"{payment} declined")
    return f"{payment} charged"


async def main() -> None:
    results = await asyncio.gather(*(charge(p) for p in ("p1", "p2", "p3")),
                                   return_exceptions=True)
    for result in results:
        if isinstance(result, BaseException):
            print("error:", result)
        else:
            print(result)


asyncio.run(main())
```

```text
p1 charged
error: p2 declined
p3 charged
```

`BaseException` and not `Exception`, because `asyncio.CancelledError` is not a subclass of `Exception`.

A **`TaskGroup`** suits calls that belong together: if one fails, the rest is pointless. The `async with` block ends only when every task has finished, so no task can be forgotten. (Python 3.11 or later.)

```python
import asyncio


async def step(name: str, delay: float, fail: bool = False) -> str:
    try:
        await asyncio.sleep(delay)
        if fail:
            raise ValueError(f"{name} failed")
        return name
    except asyncio.CancelledError:
        print(name, "cancelled")
        raise


async def main() -> None:
    try:
        async with asyncio.TaskGroup() as group:
            group.create_task(step("reserve funds", 0.1, fail=True))
            group.create_task(step("send receipt", 5.0))
    except* ValueError as errors:
        print("caught:", [str(error) for error in errors.exceptions])


asyncio.run(main())
```

Expected output, after 0.1 seconds and not after 5:

```text
send receipt cancelled
caught: ['reserve funds failed']
```

Several tasks can fail, so the group raises an **`ExceptionGroup`**, one exception that contains a list of others. `except*` is the syntax to handle it: `errors.exceptions` holds the `ValueError`s, and errors of other types are raised further.

### 8.5 Timeouts and Cancellation

**Cancelling** a task means that `asyncio.CancelledError` is raised inside it, at the `await` where it is waiting. So the task can run its `finally` blocks. A timeout is a cancellation triggered by a timer.

```python
import asyncio


async def query() -> str:
    try:
        await asyncio.sleep(10)
        return "rows"
    finally:
        print("  connection returned to the pool")


async def main() -> None:
    try:
        await asyncio.wait_for(query(), timeout=0.1)
    except asyncio.TimeoutError:
        print("timed out")

    task = asyncio.create_task(query())
    await asyncio.sleep(0.01)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        print("cancelled, task.cancelled() =", task.cancelled())


asyncio.run(main())
```

```text
  connection returned to the pool
timed out
  connection returned to the pool
cancelled, task.cancelled() = True
```

Since Python 3.11 the built-in `TimeoutError` is the same class as `asyncio.TimeoutError`, and there is a block form that covers several awaits with one limit:

```python
import asyncio


async def checkout() -> None:
    try:
        async with asyncio.timeout(2.0):       # Python 3.11+
            await asyncio.sleep(0.5)           # reserve
            await asyncio.sleep(5)             # charge: exceeds the limit
    except TimeoutError:
        print("checkout took longer than 2 seconds")


asyncio.run(checkout())
```

Two rules:

- **Don't swallow `CancelledError`.** If you catch it to clean up, raise it again. Otherwise timeouts and shutdown stop working.
- **A task can only be cancelled at an `await`.** A long computation or a blocking call does not notice it.

A timeout also says nothing about the other side. The partner may have executed the payment although you stopped waiting. That is why payment calls need an idempotency key: a unique value that lets the partner recognise a repeated request and execute it only once.

### 8.6 Blocking the Event Loop - The Cardinal Sin

There is one thread. If a coroutine calls something that waits **without** `await`, or computes for a long time, the loop cannot run anybody else. Every connection of the server stands still.

The example makes it visible. A "heartbeat" should tick every 50 ms and reports the longest pause between two ticks:

```python
import asyncio
import time
from collections.abc import Awaitable, Callable


async def longest_pause(work: Callable[[], Awaitable[object]]) -> float:
    longest, last = 0.0, time.perf_counter()
    task = asyncio.ensure_future(work())
    while not task.done():
        await asyncio.sleep(0.05)
        now = time.perf_counter()
        longest, last = max(longest, now - last), now
    return longest


async def blocking() -> None:
    time.sleep(0.5)                            # wrong: blocks the thread


async def in_a_thread() -> None:
    await asyncio.to_thread(time.sleep, 0.5)   # right: another thread waits


async def main() -> None:
    print(f"blocking call: longest pause {await longest_pause(blocking):.2f}s")
    print(f"in a thread:   longest pause {await longest_pause(in_a_thread):.2f}s")


asyncio.run(main())
```

```text
blocking call: longest pause 0.51s
in a thread:   longest pause 0.06s
```

What blocks in practice: `requests`, synchronous database drivers, `time.sleep`, reading large files, password hashing, parsing a very large JSON document. The repair depends on the kind of work:

| The work | Repair |
|---|---|
| waits, and an async library exists | use it: `httpx.AsyncClient`, `asyncpg`, `asyncio.sleep` |
| waits, only a blocking library exists | `await asyncio.to_thread(func, *args)` |
| computes in Python for a long time | `await loop.run_in_executor(process_pool, func, *args)` (§11.1) |

A thread does not help with the third row in the standard build: the computing thread and the loop would fight for the same GIL.

### 8.7 Async Generators and Context Managers

A normal `for` loop calls `__next__()` and a normal `with` block calls `__enter__()` and `__exit__()`. Those methods cannot `await`. If getting the next item or closing a connection needs the network, you need the async versions:

| Syntax | Methods it awaits | Typical use |
|---|---|---|
| `async for` | `__anext__` | rows from a database cursor, pages of an API |
| `async with` | `__aenter__`, `__aexit__` | connections, transactions, HTTP clients |

You seldom write these methods. An `async def` function with `yield` is an **async generator**, and `@asynccontextmanager` turns one into a context manager: the code before `yield` is the entry, the code after it is the exit.

```python
import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager


@asynccontextmanager
async def transaction() -> AsyncIterator[str]:
    print("BEGIN")
    await asyncio.sleep(0.01)
    try:
        yield "connection"
    except Exception:
        print("ROLLBACK")
        raise
    else:
        print("COMMIT")


async def pages() -> AsyncIterator[list[int]]:
    for number in range(3):
        await asyncio.sleep(0.01)              # fetch one page
        yield [number * 2, number * 2 + 1]


async def main() -> None:
    async with transaction() as connection:
        async for page in pages():
            print(connection, "saves", page)


asyncio.run(main())
```

```text
BEGIN
connection saves [0, 1]
connection saves [2, 3]
connection saves [4, 5]
COMMIT
```

`async for` is **sequential**: the next page is requested only after the loop body has finished. It lets other tasks run during the waiting, but it doesn't overlap the pages.

### 8.8 Asyncio Synchronization Primitives

One thread does not mean "no race conditions". Between two `await`s nobody else runs, so `counter += 1` is safe. But a **read, `await`, write** sequence can be interrupted at the `await`:

```python
import asyncio

balance = 100
lock = asyncio.Lock()


async def withdraw(amount: int) -> None:
    global balance
    if balance >= amount:                 # check
        await asyncio.sleep(0.01)         # e.g. ask the fraud service
        balance -= amount                 # act: the check may be outdated


async def withdraw_locked(amount: int) -> None:
    async with lock:
        await withdraw(amount)


async def main() -> None:
    global balance
    await asyncio.gather(withdraw(80), withdraw(80))
    print("without lock:", balance)
    balance = 100
    await asyncio.gather(withdraw_locked(80), withdraw_locked(80))
    print("with lock:   ", balance)


asyncio.run(main())
```

```text
without lock: -60
with lock:    20
```

`asyncio` has its own `Lock`, `Semaphore`, `Event`, `Condition` and `Queue`. They mean the same as in §5.3, but waiting is done with `await`. Two warnings:

- Don't use `threading.Lock` in a coroutine: waiting for it blocks the whole loop.
- An `asyncio.Lock` protects only tasks in one loop. With several server processes, the balance check belongs in the database (a transaction, or `UPDATE ... WHERE balance >= 80`).

**Limit the concurrency.** 1,000 tasks started at once open 1,000 connections to the partner. A semaphore allows only a few at a time:

```python
import asyncio

active = peak = 0


async def fetch(slots: asyncio.Semaphore, _: int) -> None:
    global active, peak
    async with slots:
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.01)
        active -= 1


async def main() -> None:
    slots = asyncio.Semaphore(5)
    await asyncio.gather(*(fetch(slots, i) for i in range(50)))
    print("highest number of parallel requests:", peak)


asyncio.run(main())
```

```text
highest number of parallel requests: 5
```

**Slow down a fast producer.** With `asyncio.Queue(maxsize=n)`, `put()` waits while the queue is full. The producer then runs at the speed of the consumers and memory stays limited. This effect is called **backpressure**.

```python
import asyncio


async def worker(queue: asyncio.Queue[int], done: list[int]) -> None:
    while True:
        item = await queue.get()
        await asyncio.sleep(0.01)
        done.append(item)
        queue.task_done()                  # "this item is finished"


async def main() -> None:
    queue: asyncio.Queue[int] = asyncio.Queue(maxsize=2)
    done: list[int] = []
    workers = [asyncio.create_task(worker(queue, done)) for _ in range(3)]
    for item in range(10):
        await queue.put(item)              # waits while 2 items are in the queue
    await queue.join()                     # waits until task_done() was called 10 times
    for task in workers:
        task.cancel()                      # the workers loop forever: stop them
    print("processed:", sorted(done))


asyncio.run(main())
```

```text
processed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
```

---

## Part 9: Choosing the Right Model - Decision Framework

First measure whether the task computes or waits (§1.2). Then follow the tree:

```text
What does the task do most of the time?
│
├─ computes (CPU-bound)
│    ├─ in Python code ................ processes: ProcessPoolExecutor
│    └─ in C code that releases
│       the GIL (hashing, NumPy) ...... threads can be enough; measure
│
└─ waits (I/O-bound)
     ├─ thousands of waits at once,
     │  async libraries available ..... asyncio
     └─ a few dozen at once, or
        only blocking libraries ....... threads: ThreadPoolExecutor
```

### Quick Reference Table

| Scenario | Best choice | Why |
|----------|-------------|-----|
| Call 10 partner APIs with a blocking client | `ThreadPoolExecutor` | simple, no rewrite of the code |
| Keep 10,000 connections open | `asyncio` with an async HTTP library | a waiting task costs a few KB, a thread much more |
| Resize many images | `ProcessPoolExecutor` | CPU-bound, each file independent |
| Download thousands of pages | `asyncio` plus a semaphore | many waits, but limit the load on the servers |
| Transform a large CSV in pure Python | processes, one chunk of rows per call | CPU-bound; big chunks keep the copying cost low |
| Database queries in a synchronous web app | threads | the driver blocks; the connection pool sets the limit |
| Chat server with WebSockets | `asyncio` | many connections that are mostly silent |
| Numerical work with NumPy | first NumPy itself, then threads or processes | the heavy part runs in C; some NumPy operations already use several cores |
| A web service that must use all cores | several server processes, each with its own event loop | the usual production setup of an async Python service |

**Combining them is normal.** A typical async service runs one process per core, one event loop in each, a thread pool for the few blocking libraries and a process pool, or a separate job queue, for heavy computation.

**When none of them is the answer.** If one slow SQL query takes 90% of the time, an index helps more than any concurrency. If a job must survive a restart, it belongs in a job queue such as Celery with a broker, not in a background task of the web process.

---

## Part 10: Common Interview Questions and Answers

### Q1: "Does Python support multi-threading?"

**Answer:** Yes. `threading` creates real operating-system threads. In the standard CPython build, though, the GIL allows only one thread at a time to execute Python bytecode, so threads don't make CPU-bound Python code faster.

They do help with I/O-bound work, because a thread releases the GIL while it waits for the network, the disk or a timer. They also help when a C library releases the GIL during computation, as `hashlib` does for large inputs.

Since Python 3.14 a second build without the GIL is officially supported. Threads run in parallel there, but it is optional and not what you get by default.

### Q2: "How would you parallelize a CPU-intensive calculation?"

**Answer:** With processes. Each process has its own interpreter and its own GIL, so they use several cores. I would use `ProcessPoolExecutor`:

```python
from concurrent.futures import ProcessPoolExecutor


def compute(n: int) -> int:
    return sum(i**2 for i in range(n))


if __name__ == "__main__":
    with ProcessPoolExecutor() as executor:
        print(len(list(executor.map(compute, [10**6] * 4, chunksize=1))))    # 4
```

Then I mention the costs. Arguments and results are pickled and copied between processes, so I send large pieces of work, not many tiny ones. The function must be defined at module level, and the main guard is required. Before all that, I profile: a better algorithm or a NumPy operation can beat four cores.

### Q3: "Explain the difference between `threading` and `asyncio`."

**Answer:** The difference is who decides when to switch.

- **Threading is preemptive.** The interpreter and the OS can switch at almost any point, so shared data needs locks. Any blocking library works. Each thread needs its own stack; the OS reserves address space for it (often 8 MB on Linux) but uses real memory only for the touched part.
- **asyncio is cooperative.** All tasks run in one thread and switch only at an `await`. A waiting task costs a few kilobytes, so thousands are fine. The libraries must be async, and one blocking call stops everything.

asyncio does not remove race conditions. If you read a value, `await` something and then write, another task may have changed it in between. Neither of the two makes Python computations parallel.

### Q4: "What happens if you call a blocking function inside an async function?"

**Answer:** The thread that runs the event loop is stuck in that call, so nothing else runs: no other request, no timer, no health check. With `time.sleep(3)` in one handler, every client waits up to three seconds.

The repair depends on the work. If an async version of the library exists, use it. If not, move the call to a thread with `await asyncio.to_thread(func, arg)`. If it is a long computation, use a process pool through `loop.run_in_executor(pool, func, arg)`, because a computing thread would compete for the GIL.

To find such calls, turn on asyncio's debug mode. It logs every step that holds the loop for more than 100 ms.

### Q5: "How do you share data between processes?"

**Answer:** Processes have separate memory, so I first ask whether they need to share at all. Passing arguments in and results back through a pool is the simplest design. Otherwise:

1. **`Queue` or `Pipe`:** messages. Objects are pickled, sent as bytes and rebuilt. Safe and the usual choice.
2. **`Value`, `Array`, `shared_memory.SharedMemory`:** one block of memory that several processes can access. No copying, good for large numeric data, but only raw values, and I need a lock for read-and-write updates.
3. **`Manager`:** a server process owns normal dicts and lists, the others get proxies. Convenient, slow.
4. **Something outside Python:** Redis or a database, when the processes run on different machines or the data must survive a restart.

### Q6: "What's the difference between `async def` and `def`?"

**Answer:** Calling a `def` function runs its body and returns the result. Calling an `async def` function runs nothing. It returns a coroutine object, a paused call. The body runs only when the coroutine is awaited, wrapped in a task or passed to `asyncio.run()`.

Inside `async def` you may use `await`, which can pause the function and let other tasks run. In a `def` function `await` is a syntax error. So async spreads upwards: to await something, the caller must be async too.

`async def` alone makes nothing concurrent or faster. Awaiting three calls one after the other takes as long as the synchronous version.

### Q7: "Can you have a deadlock in asyncio?"

**Answer:** Yes. A deadlock needs only a circle of waiting, not threads. Two tasks that take two `asyncio.Lock`s in opposite order wait for each other forever:

```python
import asyncio


async def transfer(first: asyncio.Lock, second: asyncio.Lock) -> None:
    async with first:
        await asyncio.sleep(0.01)
        async with second:                 # held by the other task
            pass


async def main() -> None:
    a, b = asyncio.Lock(), asyncio.Lock()
    try:
        await asyncio.wait_for(asyncio.gather(transfer(a, b), transfer(b, a)), timeout=0.2)
    except asyncio.TimeoutError:
        print("deadlock, stopped by the timeout")


asyncio.run(main())                        # deadlock, stopped by the timeout
```

Other forms are two tasks that await each other, and a consumer that waits on a queue nobody fills any more. The event loop itself stays alive and serves the other tasks, which makes the problem harder to notice.

Prevention is the same as with threads: always take locks in the same order, hold them briefly and put a timeout around waits. A loop without any `await` is a different problem: it blocks the event loop, but nobody waits in a circle.

---

## Part 11: Advanced Topics

### 11.1 Mixing Asyncio with Threading/Multiprocessing

An async service sometimes needs a blocking library or a heavy computation. `loop.run_in_executor(executor, func, *args)` runs a normal function in an executor (Part 7) and returns something you can await. The loop stays free in the meantime.

```python
import asyncio
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor


def old_library_call(customer: str) -> str:
    time.sleep(0.1)                              # blocks its thread, not the loop
    return f"profile of {customer}"


def risk_score(n: int) -> int:
    return sum(i * i for i in range(n)) % 997    # computes: needs a process


async def main() -> None:
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(max_workers=4) as threads, ProcessPoolExecutor(max_workers=2) as processes:
        profile, score = await asyncio.gather(
            loop.run_in_executor(threads, old_library_call, "c-17"),
            loop.run_in_executor(processes, risk_score, 1_000_000),
        )
    print(profile, "| score", score)


if __name__ == "__main__":
    asyncio.run(main())
```

```text
profile of c-17 | score 204
```

- Create a process pool **once**, when the application starts, and reuse it. The example creates it in `main` only because the program ends there.
- `run_in_executor` accepts no keyword arguments. Wrap the function: `functools.partial(func, limit=10)`.
- If the awaiting task is cancelled, the function in the executor continues to run. Its result is thrown away, but its side effects happen.

The opposite direction also occurs: a normal thread wants to run something in the loop. asyncio objects are **not thread-safe**, so it must not call `create_task` directly. Use `asyncio.run_coroutine_threadsafe(coro, loop)`, which returns a `concurrent.futures.Future`, or `loop.call_soon_threadsafe(func)`.

### 11.2 asyncio.to_thread (Python 3.9+)

For the common case, one blocking call in the default thread pool, there is a shorter form. It also accepts keyword arguments and copies the current `contextvars` (such as a request ID) into the thread:

```python
import asyncio
import time


def read_report(name: str, *, pause: float) -> str:
    time.sleep(pause)
    return f"{name} loaded"


async def main() -> None:
    print(await asyncio.to_thread(read_report, "daily.csv", pause=0.05))


asyncio.run(main())
```

```text
daily.csv loaded
```

The default pool has at most `min(32, cores + 4)` threads. If all of them are stuck in slow calls, further `to_thread` calls wait in a queue.

### 11.3 Debug Mode

Debug mode makes asyncio report mistakes that otherwise stay silent. Turn it on with `asyncio.run(main(), debug=True)` or with the environment variable `PYTHONASYNCIODEBUG=1`. It:

- logs every step that holds the loop for longer than 100 ms (`loop.slow_callback_duration` changes the limit);
- shows where a coroutine was created that was never awaited;
- raises an error when a method such as `call_soon` is called from a wrong thread.

```python
import asyncio
import logging
import re
import sys
import time


class Shorten(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return re.sub(r"<Task .*>", "<Task ...>", record.getMessage())


handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(Shorten())
logging.getLogger("asyncio").addHandler(handler)


async def main() -> None:
    time.sleep(0.3)                    # the mistake


asyncio.run(main(), debug=True)
```

Output (the formatter only shortens the line; the original also names the file and line of the task):

```text
Executing <Task ...> took 0.301 seconds
```

It slows the program down, so use it in development and tests. For a running server, Python 3.14 and later can list the tasks of another process with `python -m asyncio ps <PID>`, and show what they wait for with `python -m asyncio pstree <PID>`.

### 11.4 Testing Async Code

A test function is an ordinary call, so `async def test_...` alone would only create a coroutine. Something must run a loop. The standard library has `IsolatedAsyncioTestCase`, which creates a new loop for each test:

```python
import asyncio
import unittest


async def fetch_status(delay: float) -> str:
    await asyncio.sleep(delay)
    return "settled"


class StatusTest(unittest.IsolatedAsyncioTestCase):
    async def test_result(self) -> None:
        self.assertEqual(await fetch_status(0.01), "settled")

    async def test_timeout(self) -> None:
        with self.assertRaises(asyncio.TimeoutError):
            await asyncio.wait_for(fetch_status(5), timeout=0.05)


if __name__ == "__main__":
    unittest.main()
```

Run it with `python test_status.py`. The report ends with `Ran 2 tests` and `OK`.

With pytest you need the plugin `pytest-asyncio` (`uv add --dev pytest-asyncio`). It runs test functions marked with `asyncio`:

```python
import asyncio

import pytest


async def fetch_status(delay: float) -> str:
    await asyncio.sleep(delay)
    return "settled"


@pytest.mark.asyncio
async def test_result() -> None:
    assert await fetch_status(0.01) == "settled"
```

With the setting `asyncio_mode = "auto"` under `[tool.pytest.ini_options]` in `pyproject.toml`, the marker is not needed.

Two habits keep async tests reliable. Put a timeout around everything that waits, so a deadlock fails the test instead of hanging it. And don't use `asyncio.sleep(1)` to "give the task time": wait for an `Event` that the code sets when it is done.

---

## Summary Cheat Sheet

| | Threads | Processes | asyncio |
|---|---|---|---|
| Good for | I/O-bound work with blocking libraries | CPU-bound Python code | very many I/O waits |
| Runs Python code in parallel? | no (standard build) | yes | no |
| Who switches? | OS and GIL, at almost any point | OS | the code itself, at `await` |
| Memory | shared | separate | shared, one thread |
| Cost of one unit | a thread stack | an interpreter, tens of MB | a few KB |
| Data exchange | direct, needs locks | pickled messages or shared memory | direct; a lock if an `await` lies between read and write |
| Typical failure | race condition, deadlock | unpicklable argument, copying costs more than the work | one blocking call stops everything |
| Main tool | `ThreadPoolExecutor` | `ProcessPoolExecutor` | `asyncio.run`, `TaskGroup` |

**The GIL in three sentences.** In standard CPython only one thread executes Python bytecode at a time. It releases the GIL while it waits for I/O, inside some C functions, and on request after another thread has waited 5 ms. The GIL protects the interpreter, not your read-compute-write sequences.

**Patterns to know by heart:**

| Need | Write |
|---|---|
| run blocking calls in parallel, collect results | `with ThreadPoolExecutor() as pool: results = list(pool.map(f, items))` |
| the same for CPU work | `ProcessPoolExecutor`, main guard, larger `chunksize` |
| start coroutines that belong together | `async with asyncio.TaskGroup() as tg: tg.create_task(...)` |
| independent coroutines, partial success allowed | `await asyncio.gather(*coros, return_exceptions=True)` |
| limit a block of awaits in time | `async with asyncio.timeout(2):` |
| limit how many run at once | `async with semaphore:` |
| blocking call in async code | `await asyncio.to_thread(f, x)` |

**Three version facts:** the free-threaded build is officially supported since 3.14 but separate; Linux starts processes with `forkserver` instead of `fork` since 3.14; `TaskGroup` and `asyncio.timeout` exist since 3.11.
