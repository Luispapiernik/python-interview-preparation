# Day 8 — GIL, Threading, Multiprocessing

> **The feedback said:** *"The candidate struggled a bit when explaining about multi-threading."*
>
> Read that sentence carefully. The interviewer did not say you had no idea. They said you struggled to *explain* it. An explanation breaks down for two reasons: a link in the chain of causes is missing, or the order is wrong. This chapter gives you the full chain first, from one reference count to a pool of processes, and then the order in which to say it.
>
> So the day has two halves. First you read and run the code until each "why" has an answer. Then you rehearse out loud (§8).

**What you need before starting:** Python 3.12 or newer and a terminal. Every example uses only the standard library. Save each one in its own file, because `multiprocessing` examples do not work when pasted into the interactive prompt (§6.4 explains why). The outputs shown here were produced on a 4-core Linux machine with CPython 3.10, unless the text says otherwise. Your times will differ. The ratios between them should not.

---

## 1. Why people fumble this question

### 1.1 Three answers mixed into one

The GIL question is a trap because there are three separate things to say, and candidates mix them:

1. **What the GIL is**: a lock.
2. **Why it exists**: to keep the interpreter's own memory correct, above all its reference counts.
3. **What it means for you**: threads for waiting, processes for computing.

The fumble happens when you start with number 3, go back to number 1, remember a detail about number 2, and end in the middle of a sentence about `sys.setswitchinterval`. Say them in order, one or two sentences each. Then stop and let them ask.

To say them with confidence you need the vocabulary below. If any of these words is vague for you, every later sentence is vague too.

### 1.2 The vocabulary, on one small example

You run a payment service. Every night it does two jobs:

- **Job A** asks a bank's API (application programming interface) for the status of 1,000 payments. Each call takes 100 ms, and nearly all of that time is spent waiting for the bank to answer.
- **Job B** recalculates a risk score for 1,000 customers. Each one takes 100 ms, and all of that time is arithmetic.

Done one after the other, each job takes 1,000 × 0.1 s = 100 s. The totals are equal, but the remedy is different:

- Job A is **I/O-bound**. I/O means input/output: network, disk, anything outside the processor. The time goes into waiting, and waiting needs no processor. One processor core can wait for 100 answers at the same time.
- Job B is **CPU-bound**. CPU means central processing unit, the processor. The time goes into computing. A core computes one thing at a time, so the only way to finish earlier is to use more cores (or to compute less).

Two more words follow from this:

- **Concurrency** means that several tasks are *in progress* during the same period. One cook with three pots on the stove is concurrent.
- **Parallelism** means that several tasks *advance at the same instant*. That needs several cooks, or several cores.

Job A needs only concurrency. Job B needs parallelism.

### 1.3 Processes and threads

The operating system offers two units of execution (the full treatment is in `foundations/01_how_computers_run_programs.md` §3 and §5):

- A **process** is a running program with its own private memory. Two processes cannot see each other's variables. If they want to exchange data, they must send it.
- A **thread** is a line of execution *inside* a process. Every process starts with one, the main thread, and can create more. All threads of a process share its memory, so they see the same objects.

```text
process 4021                              process 4022
┌───────────────────────────────┐         ┌───────────────────────────────┐
│ memory: modules, dicts, ...   │         │ its own memory                │
│   ▲          ▲          ▲     │  bytes  │   ▲                           │
│ thread 1  thread 2  thread 3  │ ◀─────▶ │ thread 1                      │
└───────────────────────────────┘         └───────────────────────────────┘
  threads share objects directly            processes exchange copies
```

The operating system decides which thread runs on which core, and it can pause a running thread at almost any moment to give the core to another. This pausing is called **pre-emption**, and the change from one thread to another is a **context switch**.

In most languages, four threads on four cores give you parallelism. In CPython, the standard Python interpreter written in C, they do not. The reason is the GIL, and the next section builds it from the problem it solves.

---

## 2. The canonical answer — memorise this shape

Subsections 2.1 to 2.6 are the chain of causes. Subsection 2.7 is the answer you say.

### 2.1 The problem: every object carries a counter

CPython has to know when an object can be deleted. It keeps, inside every object, a **reference count**: the number of places that currently refer to it. When the count falls to zero, nobody can reach the object any more and its memory is freed at once.

You can look at the count:

```python
import sys

order = {"id": 17}
print(sys.getrefcount(order))   # 2: the name `order`, plus the argument of this call
alias = order
print(sys.getrefcount(order))   # 3: one more name
del alias
print(sys.getrefcount(order))   # 2 again
```

Notice how little it takes to change the count: assigning a name, passing an argument, putting an object into a list, returning from a function. A normal program changes reference counts many millions of times per second. *Reading* a shared object changes its count too, because the reader holds a reference while it looks.

Now put two threads on two cores and let both take a reference to the same object. "Add one to the counter" is one line of C, but the processor does it in three steps: read the number, add one, write it back.

```text
count in memory: 5

core 1 (thread A)          core 2 (thread B)          count in memory
read 5                                                5
                           read 5                     5
add → 6                    add → 6                    5
write 6                                               6
                           write 6                    6   ← should be 7
```

One update is lost. An operation that can be interrupted or overlapped in the middle like this is **not atomic**; an *atomic* operation is one that other threads can only see as not started or completely finished.

The consequences of a wrong reference count are severe:

- **Count too low:** the object is freed while something still uses it. The interpreter then reads memory that now holds something else. In the good case the operating system kills the process with a *segmentation fault* (an access to memory the process may not use). In the bad case the program continues with corrupted data.
- **Count too high:** the count never reaches zero, and the object is never freed. That is a memory leak.

Reference counts are the most famous example, but not the only one. The internal tables of a `dict` while it is being resized, the interpreter's caches, and the private data of thousands of C extensions have the same problem.

### 2.2 The two possible repairs

The tool for this is a **mutex** (from *mutual exclusion*), also called a **lock**. It is an object that at most one thread can hold. A thread *acquires* it before touching the shared data and *releases* it afterwards. Any other thread that tries to acquire it in between has to wait.

The interpreter's authors had two choices.

| | One lock per object | One lock for the whole interpreter |
|---|---|---|
| Parallel threads | Yes | No |
| Cost for a program with one thread | High: a synchronised operation at almost every step | Almost nothing: take one lock and keep it |
| Risk of deadlock inside the interpreter | Yes, with many locks | No, there is only one |
| Work for authors of C extensions | Each must protect its own data | None: while your C function runs, nobody else does |

CPython took the second option in the early 1990s, when machines had one core and parallel threads were worth nothing. That single lock is the **Global Interpreter Lock**, the GIL.

People did try the first option. A patch by Greg Stein in the 1990s removed the GIL and used fine-grained locking. Single-threaded programs became much slower, so it was not accepted. Every later attempt met the same two obstacles: slower single-threaded code, and a huge set of C extensions that silently relied on the GIL. §3.5 shows how the current free-threaded build gets past both.

### 2.3 What the GIL protects, and what it does not

The rule is: **a thread must hold the GIL to execute Python bytecode or to touch Python objects from C.** Bytecode is the list of small instructions that CPython compiles your source code into (`foundations/07_python_execution_model.md` §1 shows the compilation).

So the GIL protects **the interpreter's internal state**: reference counts, the structure of lists and dicts, internal caches. With threads and the GIL, your process does not crash and a `dict` never becomes a broken `dict`.

It does **not** protect **your program's logic**. "Read the balance, check it, subtract" is many bytecode instructions. The GIL can move to another thread between any two of them. §5 shows money being lost this way while the interpreter works perfectly.

Remember this pair, because the most common follow-up question tests exactly this difference.

### 2.4 How the GIL moves from one thread to another

Imagine four threads. One holds the GIL and runs. The other three wait. There are two ways for the GIL to change hands.

**Way 1: the running thread gives it up because it is going to wait anyway.** Before a blocking system call, CPython releases the GIL, makes the call, and takes the GIL back afterwards. A *system call* is a request to the operating system, for example "read from this socket", and *blocking* means that it does not return until there is an answer. Conceptually, `sock.recv()` does this in C:

```text
release the GIL
recv(...)            ← the operating system parks this thread; it may take 100 ms
acquire the GIL      ← may have to wait here for its turn
build the bytes object and return to Python
```

During those 100 ms the thread needs no Python object, so nothing needs protection, and the other threads can run. `time.sleep`, file reads, network operations, `lock.acquire()`, `queue.get()` and waiting for a subprocess all do this.

**Way 2: the running thread is asked to give it up.** A thread that only computes never makes a blocking call. Without a second mechanism it would keep the GIL until it finished. So a waiting thread uses a timer:

1. The waiting thread sleeps for at most the *switch interval*, 5 ms by default.
2. If the GIL has not changed hands in that time, it sets a flag that means "please drop the GIL".
3. The running thread looks at that flag at certain points in the bytecode: when a loop jumps back to its start, when a Python function begins, and after calls. At the next such point it sees the flag, releases the GIL, and lets another thread take it.
4. The operating system chooses which waiting thread gets it. Python threads have no priorities.

```text
time (ms)     0         5         10        15        20
thread A      ██████████          ██████████
thread B      wait ─────██████████wait ─────██████████
                       ▲
                       B's 5 ms are over: B sets the flag, A drops the GIL
```

You can read and change the interval:

```python
import sys

print(sys.getswitchinterval())   # 0.005 seconds
sys.setswitchinterval(0.001)     # rarely useful: more switches, more overhead
```

So "the GIL is released every 5 ms" is not quite right. It is released *on request*, and a request comes after 5 ms of waiting. If nobody else wants to run, the thread keeps it.

⚠️ One long C call without a check point, such as sorting a list of ten million numbers or matching a slow regular expression, cannot be interrupted by way 2. The flag waits until the call returns, and all other threads wait with it.

### 2.5 C code can let go of the GIL

A C function that works on raw memory, with no Python objects involved, can release the GIL while it computes. In the C API it writes two macros around the heavy part, `Py_BEGIN_ALLOW_THREADS` and `Py_END_ALLOW_THREADS`. The first releases the GIL and the second takes it back.

This is why the sentence "threads never help CPU-bound work in Python" is wrong as it stands. Hashing, compression and many NumPy operations on large arrays release the GIL, so several threads can compute in parallel. Hashing 50 MB eight times with `hashlib.sha256`, measured with thread pools of three sizes:

```text
1 thread     0.16 s
2 threads    0.08 s
4 threads    0.04 s
```

The precise statement is: **threads do not speed up work that is done in Python bytecode.** Drill D2.1 in `practice/U02_python.md` has you measure both cases.

### 2.6 What this means for a program

| The work | What threads give you | Reason |
|---|---|---|
| Waiting for network, disk, database | Large gain, up to the number of simultaneous waits | The GIL is free while a thread waits |
| Computing in Python bytecode | Nothing, or a small loss | Only one thread computes; switching costs a little |
| Computing in C code that releases the GIL | Gain up to the number of cores | The computation runs without the GIL |

For the middle row you need several interpreters, each with its own GIL. The established way is several **processes** (§6). The price is that processes share no objects, so data has to be converted to bytes and sent. The newer ways are the free-threaded build (§3.5) and several interpreters in one process (§3.6).

### 2.7 The answer in one minute

**Q: "Can you explain the GIL?"**

> 🎯 "The GIL is a **mutex in CPython that allows only one thread to execute Python bytecode at a time**, even on a multi-core machine.
>
> It exists because **CPython manages memory with reference counting, and updating a count is not atomic.** Without protection, two threads changing the same object's count could lose an update. That means either an object freed too early, which crashes the process, or a leak. One lock per object was tried and made single-threaded code much slower, because almost every operation touches a reference count.
>
> **The practical consequence:** threads give no speed-up for CPU-bound Python code. You get concurrency, not parallelism. But **the GIL is released during blocking I/O**, such as socket reads and `time.sleep`, and by C extensions that choose to, like NumPy on large arrays. So for I/O-bound work, threads help a lot.
>
> **So the rule is: threads for I/O-bound work, processes for CPU-bound work.** Each process has its own interpreter and its own GIL. You pay for that with memory and with the cost of serialising data between processes.
>
> This is changing. **Python 3.13 shipped a free-threaded build as an experiment, and since 3.14 it is officially supported**, although it is still a separate build and not the default. It replaces the one global lock with cheaper reference-counting techniques and per-object locks. The price is a small slowdown for single-threaded code, and C extensions have to be adapted. So the GIL is an implementation trade-off of CPython, not a property of the language."

That is about 60 to 75 seconds. It has three parts in a fixed order, it ends with a look forward, and it invites the follow-ups you are about to prepare.

---

## 3. Every follow-up, with a one-line answer

The interviewer's impression of "struggled" comes from hesitation on the follow-ups, not from the main answer. First read the subsections, which give each answer its reason. Then drill the table in 3.8.

### 3.1 Is the GIL a Python problem or a CPython problem?

CPython. Python is a language; CPython is one program that runs it. Nothing in the definition of the language requires a GIL. Other implementations made other choices: Jython (on the Java virtual machine) and IronPython (on .NET) have no GIL, because those platforms manage memory with a tracing garbage collector instead of reference counts. PyPy, a fast implementation with a just-in-time compiler, does have one. And the free-threaded build of CPython itself has none.

### 3.2 What is atomic, and may I rely on it?

An operation on a built-in type that is carried out by one C function, without calling back into Python code, runs from start to end while the thread holds the GIL. In practice this covers:

- `items.append(x)` and `items.pop()` (from the end),
- `d[key] = value`, `d.get(key)`, `d.pop(key, None)`, `d.setdefault(key, value)` when the keys are built-in types such as `str` or `int`,
- binding a name: `x = y`.

These are **not** atomic, because they are several operations:

- `x += 1` and `d[key] = d[key] + 1` (read, change, write),
- `if key in d: del d[key]` (check, then act),
- a loop over a list or dict that another thread changes.

The condition "built-in keys" matters: a class with its own `__eq__` or `__hash__` runs Python bytecode in the middle of the dict operation, and a switch can happen there.

May you rely on the first list? The Python documentation now has a page of thread-safety guarantees for the built-in types, and it covers the free-threaded build too. It also recommends an explicit lock where possible. Two practical reasons support that advice. A reader cannot see from `d[key] = value` that thread safety depends on it. And the next person who adds a second statement breaks it without noticing. Use a `Lock` or a `queue.Queue` (§5), and treat atomic operations as an implementation detail that you know about.

### 3.3 What is the convoy effect?

A **convoy** forms when fast vehicles are stuck behind a slow one. Here the slow vehicle is a CPU-bound thread, and the fast one is a thread that needs the GIL for a few microseconds after each I/O operation.

Follow one network message through §2.4. The I/O thread releases the GIL and waits. The answer arrives after 0.01 ms. To continue, the thread must take the GIL back, but a CPU-bound thread has it and will not give it up voluntarily. So the I/O thread waits 5 ms, sets the flag, and gets its turn. It works for 10 µs, starts the next I/O operation, and thereby gives the GIL away again. Every single I/O operation now costs an extra 5 ms.

This program measures it. One thread sends a byte to an echo thread through a socket pair (two connected sockets inside one process) and waits for it to come back:

```python
"""convoy.py: how long does a thread wait for the GIL after its I/O completes?"""
import socket
import statistics
import threading
import time


def measure(rounds: int = 200) -> float:
    """Median time in ms for one byte to go to an echo thread and come back."""
    here, there = socket.socketpair()

    def echo() -> None:
        while data := there.recv(1):
            there.sendall(data)

    threading.Thread(target=echo, daemon=True).start()
    samples: list[float] = []
    for _ in range(rounds):
        start = time.perf_counter()
        here.sendall(b"x")
        here.recv(1)
        samples.append((time.perf_counter() - start) * 1000)
    here.close()
    return statistics.median(samples)


stop = False


def burn() -> None:
    while not stop:
        sum(i * i for i in range(1000))


print(f"alone:                 {measure():6.3f} ms")
threading.Thread(target=burn).start()
print(f"with one CPU thread:   {measure():6.3f} ms")
stop = True
```

```text
alone:                  0.026 ms
with one CPU thread:   12.395 ms
```

One CPU-bound thread made every round trip almost 500 times slower. The size fits the mechanism: a round trip needs the GIL twice, once in the echo thread and once in the main thread, so it pays the 5 ms wait about twice.

David Beazley made this effect famous with his measurements of the old GIL. Python 3.2 got a new GIL with the timer described in §2.4. That fixed the worst cases, and the program above shows what remains.

**In production** you see it as a web service with threads whose latency rises for *all* requests whenever one request does heavy computation, for example building a large report. The remedy is not a smaller switch interval. Move the computation out of the process: a process pool, or a job queue with separate workers.

### 3.4 Threads, processes or asyncio: how do you choose?

Ask two questions, in this order.

**1. Does the work wait or compute?** If it computes in Python bytecode, use processes. If it waits, go to question 2. If it does both, separate the parts: waiting in threads or asyncio, computing in a process pool.

**2. How many waits happen at the same time, and do your libraries support async?**

| | Threads | asyncio |
|---|---|---|
| Comfortable range | Tens to a few hundred waits at once | Thousands to tens of thousands |
| Cost of one waiting task | A thread with its own stack (typically 8 MB of *reserved address space* on Linux; only the part used takes real memory), scheduled by the operating system | A small Python object, a few kilobytes |
| Libraries | Any blocking library works | Needs libraries written for `async`/`await` |
| Where a switch can happen | Almost anywhere, so shared state needs locks | Only at an `await`, so there are fewer places for races |
| One slow computation | Slows the others down (3.3) | Stops all others completely |

asyncio is the subject of `week2_python/02_asyncio.md`. In one sentence: one thread runs many tasks, and each task hands over control when it has to wait. The GIL does not limit it, because there is only one thread to begin with.

**How many threads?** Use Little's law: the average number of things in progress equals the arrival rate times the time each one takes. If you must make 200 API calls per second and each takes 100 ms, then 200 × 0.1 = 20 calls are in progress at any moment, so you need about 20 threads, plus some reserve. Two limits come on top: the other side's capacity (a database that allows 20 connections does not get faster with 100 threads) and memory. Drill D2.2 measures this.

**How many processes?** For CPU-bound work, about as many as there are cores you may use. More only adds context switches. ⚠️ In a container, `os.cpu_count()` reports the cores of the whole machine, not your container's CPU quota. With a quota of 2 CPUs on a 64-core host, a default-sized pool starts 64 processes that fight over 2 CPUs. Set the number yourself.

### 3.5 The free-threaded build: how do you remove a GIL?

**What it is.** A second way to compile CPython, described in PEP 703 (a PEP, Python Enhancement Proposal, is the design document for a change to Python). In this build threads run Python bytecode in parallel.

| Version | Status |
|---|---|
| 3.13 (October 2024) | First release with the free-threaded build, marked experimental |
| 3.14 (October 2025) | Officially supported (PEP 779), still optional |
| 3.15 (October 2026) | Still optional. Adds `abi3t`, a stable binary interface for this build (PEP 803) |

(A *stable binary interface*, or stable ABI, means that one compiled C extension works with several Python versions, so its authors do not have to publish a separate file for each.)

**How it solves the problem of §2.1.** Reference counts must be correct without a global lock and without an expensive synchronised operation at every step. The build combines four techniques:

1. **Biased reference counting.** Most objects are only ever used by the thread that created them. So every object remembers its owner and has two counters. The owner uses a cheap, ordinary counter. Other threads use a second counter with slower atomic processor instructions. The true count is the combination of both.
2. **Immortal objects.** Some objects, such as `None`, `True` and the literal constants in your code, live until the program ends. Their count is never changed, so threads cannot disturb each other there.
3. **Deferred reference counting.** Functions, modules and a few other objects are used constantly by all threads. The build does not count the references to them that sit on a thread's evaluation stack. The garbage collector checks those stacks later, before it frees such an object.
4. **Per-object locks.** Lists, dicts and sets have a small internal lock, so that two threads that change the same dict do not damage it.

**What it costs.** Single-threaded code is slower. The documentation of 3.15 gives an average between about 1% (macOS on ARM processors) and 8% (Linux on x86-64) on the standard benchmark suite. Memory use is higher too. And C extensions must declare that they support it. If you import one that does not, the interpreter prints a warning and **switches the GIL back on** for the whole process.

**What it does not change.** Your races. Internal locks keep the dict intact; they do not make your read-check-write sequence safe. Races become *more* likely, because threads now really run at the same instant. The unsafe examples in §5 fail faster there.

**How to try it.** With `uv`, the letter `t` after the version selects this build:

```bash
uv python install 3.14t
uv run --python 3.14t python -c "import sys; print(sys._is_gil_enabled())"
uv run --python 3.14t python gil_demo.py
```

The first command downloads the interpreter. The second should print `False`. If it prints `True`, the GIL was switched on by an extension or by the setting `PYTHON_GIL=1`. The third runs the program from §4, where the line "4 threads" should now be close to "4 processes".

**When would you use it?** When you have CPU-bound work on large shared data that would be expensive to copy between processes, and all your C extensions support it. For an ordinary I/O-bound web service it changes little.

### 3.6 Several interpreters in one process

A **subinterpreter** is a second, isolated Python interpreter inside the same process: its own imported modules, its own global variables, and, since Python 3.12, its own GIL. Run each one in its own thread and they compute in parallel.

Until 3.13 only C code could create them. Python 3.14 added the module `concurrent.interpreters` (PEP 734) and an executor with the usual interface:

```python
from concurrent.futures import InterpreterPoolExecutor     # Python 3.14+
from scoring import risk_score                             # any importable, CPU-bound function

if __name__ == "__main__":
    with InterpreterPoolExecutor(max_workers=4) as pool:
        print(list(pool.map(risk_score, range(1000)))[:3])
```

It sits between threads and processes. Interpreters are isolated like processes, so there are no shared Python objects and most values are copied with pickle (§6.1). But there is only one process, so no pipe and no second process have to be paid for. The limits today: many third-party C extensions do not support it yet, and because all interpreters live in one process, a crash in C code kills all of them.

Know that it exists and what problem it solves. For production work today, `ProcessPoolExecutor` is the tried default.

### 3.7 `concurrent.futures`: the practical entry point

You rarely need to create threads by hand. An **executor** keeps a pool of worker threads or processes, takes tasks, and gives you a **future** for each: an object that stands for a result that does not exist yet.

```python
import time
from concurrent.futures import ThreadPoolExecutor, as_completed


def fetch_rate(currency: str) -> float:
    delays = {"USD": 0.3, "EUR": 0.1, "XXX": 0.2}      # pretend network latency
    time.sleep(delays[currency])
    if currency == "XXX":
        raise ValueError(f"unknown currency {currency}")
    return {"USD": 0.88, "EUR": 0.94}[currency]


with ThreadPoolExecutor(max_workers=8, thread_name_prefix="rates") as pool:
    futures = {pool.submit(fetch_rate, c): c for c in ("USD", "EUR", "XXX")}
    for future in as_completed(futures, timeout=5):
        currency = futures[future]
        try:
            print(currency, future.result())
        except ValueError as exc:
            print(currency, "failed:", exc)
```

```text
EUR 0.94
XXX failed: unknown currency XXX
USD 0.88
```

What happened, step by step:

1. `submit(fn, *args)` puts the call into the pool's queue and returns a future at once. All three calls start immediately, because there are eight workers.
2. The dict maps each future to its currency, so that we know later which call a result belongs to.
3. `as_completed` yields futures in the order they *finish*: 0.1 s, 0.2 s, 0.3 s. If nothing finishes in time, it raises `TimeoutError` after 5 seconds.
4. `future.result()` returns the value, or **raises the exception that the function raised**. This is how an error travels from a worker thread to you.
5. The end of the `with` block calls `shutdown(wait=True)`: it accepts no new tasks and waits for the running ones.

`pool.map(fn, items)` is the shorter form when you want the results in input order.

The traps an interviewer may ask about:

- **Lost errors.** If you call `submit` and never look at `result()`, an exception disappears without any message. Always collect the futures.
- **A timeout does not stop the work.** `future.result(timeout=2)` stops *your waiting*. The function continues in its thread, because Python has no way to kill a thread. The real timeout belongs inside the task, for example the `timeout=` argument of the HTTP call.
- **Waiting inside the pool.** A task that submits another task to the *same* pool and waits for its result can deadlock: all workers wait, and nobody is free to do the work.
- **Unbounded queue.** `submit` never blocks. Submitting ten million tasks creates ten million futures in memory. Submit in batches, or use `map(..., buffersize=...)` from Python 3.14.

`ProcessPoolExecutor` has the same interface. Changing from one to the other is close to a one-line change, as long as the function and its arguments can be pickled (§6.1) and the program has a `__main__` guard (§6.4).

### 3.8 The follow-up table: drill this

| Question | Answer |
|---|---|
| **Is the GIL a Python problem or a CPython problem?** | CPython. It is an implementation detail. Jython and IronPython have no GIL, PyPy has one, and the free-threaded CPython build does not. |
| **Why not remove it?** | It was tried. Fine-grained locks made single-threaded code much slower, because nearly every operation touches a reference count, and thousands of C extensions relied on the GIL. PEP 703 solves the first with biased and deferred reference counting, and the second with a long migration. |
| **When is the GIL released?** | (1) Around blocking calls: sockets, files, `time.sleep`, waiting for a lock. (2) By C code that opts out, such as `hashlib` or NumPy on large data. (3) On request, when another thread has waited for the switch interval, 5 ms by default. |
| **Does the GIL make my code thread-safe?** | No. It protects the interpreter, not my logic. `counter += 1` is a load, an add and a store, and a switch in between loses an update. I still need locks. |
| **What *is* atomic then?** | Single operations on built-in types, such as `list.append` or `d[k] = v`. I don't design around it. I use a lock or a queue. |
| **Threads, processes or asyncio?** | Waiting with a moderate number of connections: threads. Waiting with thousands of connections: asyncio. Computing: processes. A mix: asyncio or threads in front, a process pool behind. |
| **What does multiprocessing cost?** | Starting processes (from under a millisecond with `fork` to tens of milliseconds and more with `spawn`, plus your imports), memory per process, and pickling everything that crosses the boundary. With large data, the copying can cost more than the parallelism brings. |
| **What is the convoy effect?** | A CPU-bound thread holds the GIL, so an I/O thread waits up to 5 ms after each completed operation. I measured a round trip going from 0.03 ms to 12 ms. |
| **How does `concurrent.futures` fit in?** | One interface for thread, process and interpreter pools. It is my starting point before raw `threading`. |
| **What about the GIL and asyncio?** | asyncio runs in one thread, so there is no contention for the GIL. For the same reason one blocking call stops everything. |

(If you say "I measured", run the program first and use your own number.)

---

## 4. The three numbers that make the answer concrete

Theory predicts three results: threads give nothing for CPU-bound work, processes give a factor close to the number of cores, and threads give a large factor for waiting. Measure them. "I measured this" is a different sentence from "I believe".

### 4.1 The program

```python
"""gil_demo.py: four CPU tasks and four waiting tasks, run in different ways."""
import os
import time
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

N_TASKS = 4
LOOPS = 8_000_000


def cpu_bound(loops: int) -> int:
    """Pure Python arithmetic: needs the GIL all the time."""
    total = 0
    for i in range(loops):
        total += i * i
    return total


def io_bound(seconds: float) -> float:
    """A wait: releases the GIL while it sleeps."""
    time.sleep(seconds)
    return seconds


def with_threads(fn: Callable, args: list) -> None:
    with ThreadPoolExecutor(max_workers=N_TASKS) as pool:
        list(pool.map(fn, args))


def with_processes(fn: Callable, args: list) -> None:
    with ProcessPoolExecutor(max_workers=N_TASKS) as pool:
        list(pool.map(fn, args))


def timed(label: str, run: Callable[[], object]) -> None:
    start = time.perf_counter()
    run()
    print(f"{label:<24}{time.perf_counter() - start:6.2f} s")


if __name__ == "__main__":
    print(f"CPUs visible: {os.cpu_count()}")
    cpu_args = [LOOPS] * N_TASKS
    io_args = [0.5] * N_TASKS

    print("--- CPU-bound, 4 tasks ---")
    timed("sequential", lambda: [cpu_bound(a) for a in cpu_args])
    timed("4 threads", lambda: with_threads(cpu_bound, cpu_args))
    timed("4 processes", lambda: with_processes(cpu_bound, cpu_args))

    print("--- I/O-bound, 4 tasks of 0.5 s ---")
    timed("sequential", lambda: [io_bound(a) for a in io_args])
    timed("4 threads", lambda: with_threads(io_bound, io_args))
```

Run it with `python gil_demo.py`. The output on the 4-core Linux machine:

```text
CPUs visible: 4
--- CPU-bound, 4 tasks ---
sequential                1.06 s
4 threads                 1.05 s
4 processes               0.27 s
--- I/O-bound, 4 tasks of 0.5 s ---
sequential                2.02 s
4 threads                 0.51 s
```

### 4.2 Reading the numbers

- **CPU-bound, threads: 1.05 s against 1.06 s.** Four threads took turns with one GIL. The total amount of bytecode is the same, so the time is the same. The switches cost almost nothing here: at 5 ms per turn there are about 200 per second.
- **CPU-bound, processes: 0.27 s, a factor of 3.9.** Four interpreters, four GILs, four cores. The missing 0.1 is the time to start the processes and send the arguments and results.
- **I/O-bound, sequential: 2.02 s.** 4 × 0.5 s, one after the other.
- **I/O-bound, threads: 0.51 s, a factor of 4.** All four sleeps overlap, because `time.sleep` releases the GIL. With 40 tasks and 40 threads the factor would be about 40, still on one core.

`time.perf_counter()` is a clock made for measuring durations. It never jumps when the system time is corrected, unlike `time.time()`.

### 4.3 If your numbers look different

| You see | Likely reason |
|---|---|
| Processes give much less than the number of cores | The tasks are too short, so start-up dominates. Raise `LOOPS`. Or the machine has fewer *physical* cores than it reports, mixes fast and slow cores, or is busy |
| Processes are slower than sequential | Same reason, stronger. On macOS and Windows each worker starts a fresh interpreter (§6.3) |
| `RuntimeError: An attempt has been made to start a new process...` or `BrokenProcessPool` | The `if __name__ == "__main__":` line is missing, or you pasted the code into the interactive prompt (§6.4) |
| Threads speed up the CPU-bound part | You are running a free-threaded build. Check with `python -VV` |

> 🎯 **Now you can say, with your own numbers:** "On my machine, four CPU-bound tasks take about one second in sequence and the same with four threads: no gain at all. With four processes it drops to about a quarter. Switch to I/O-bound tasks and four threads give the full factor of four, because the GIL is released during the blocking call. That contrast is the whole practical story."

---

## 5. Race conditions — prove the GIL doesn't save you

A **race condition** is a bug whose outcome depends on the timing of concurrent operations. The code is right when it runs alone and wrong when two threads overlap in an unlucky way. This section makes one happen, explains it, and then goes through the tools that prevent it.

### 5.1 A lost update you can see

```python
"""race.py: four threads add 200,000 each."""
import threading
from collections.abc import Callable

counter = 0


def noop() -> None:
    """Stands in for anything called in between: a log line, a property, a validation."""


def increment_unsafe() -> None:
    global counter
    for _ in range(200_000):
        value = counter         # read
        noop()                  # a thread switch can happen here
        counter = value + 1     # write back, possibly based on an old value


def run_in_threads(target: Callable[[], None], n: int = 4) -> None:
    threads = [threading.Thread(target=target) for _ in range(n)]
    for t in threads:
        t.start()               # the thread begins to run
    for t in threads:
        t.join()                # wait until it has finished


run_in_threads(increment_unsafe)
print(f"unsafe: {counter:,} (expected 800,000)")

counter = 0
lock = threading.Lock()


def increment_safe() -> None:
    global counter
    for _ in range(200_000):
        with lock:              # read, change and write are now one unit
            value = counter
            noop()
            counter = value + 1


run_in_threads(increment_safe)
print(f"locked: {counter:,}")
```

Three runs:

```text
unsafe: 719,834 (expected 800,000)
locked: 800,000
unsafe: 570,873 (expected 800,000)
locked: 800,000
unsafe: 400,000 (expected 800,000)
locked: 800,000
```

The unsafe total is different every time. That is typical for a race, and it is why races are hard to debug.

What happens at a bad moment:

```text
thread A                         thread B                    counter
value = counter   → 100                                      100
noop()  ── A's turn ends here
                                 value = 100, writes 101     101
                                 ... thousands of turns ...
                                 writes 3,500                3,500
A gets the GIL back
counter = value + 1  → 101                                   101  ← 3,400 updates gone
```

One unlucky switch does not lose one increment. It throws away *everything* the other thread did during its turn, because A writes a value computed from its old copy.

`with lock:` calls `lock.acquire()` at the start of the block and `lock.release()` at the end, also when an exception occurs. The code between the two is called a **critical section**: at most one thread is inside it. If A is paused inside, B stops at `with lock:` and cannot read the old value.

### 5.2 Why the textbook example prints the right answer

Most articles show the race with a plain `counter += 1` in the loop. Try it on CPython 3.10 or later and you will very likely get exactly 800,000. Is `+=` atomic after all?

Look at the bytecode. The `dis` module (*disassembler*) prints the instructions of a function:

```python
import dis

counter = 0


def increment() -> None:
    global counter
    counter += 1


dis.dis(increment)
```

The middle of the output, shortened. The exact names change between versions:

```text
LOAD_GLOBAL     counter      read the current value
LOAD_CONST      1
BINARY_OP       +=           compute the new value
STORE_GLOBAL    counter      write it back
```

Four instructions, so it is not atomic. It survives because of *where* the interpreter looks at the "please drop the GIL" flag (§2.4): when a loop jumps back, when a Python function starts, and after calls. None of these points lies between the `LOAD` and the `STORE`. Before Python 3.10 the flag was checked at more places, and the same test did lose updates.

So the test passes by accident of the implementation. Put any call between the read and the write, as in 5.1, run it on the free-threaded build, or use another Python implementation, and the updates vanish.

> 🎯 "It passed my test" is no evidence of thread safety. A lock is, or having no shared state at all.

### 5.3 The race that costs money: check, then act

Counters are the textbook case. In a backend the usual form is different: check a condition, then act on it.

```python
import threading
import time

balance = 100
approved: list[str] = []


def withdraw(name: str, amount: int) -> None:
    global balance
    if balance >= amount:           # check
        time.sleep(0.01)            # a fraud check, a database call, a log write
        balance -= amount           # act
        approved.append(name)


threads = [threading.Thread(target=withdraw, args=(f"req-{i}", 80)) for i in range(2)]
for t in threads:
    t.start()
for t in threads:
    t.join()
print(approved, balance)
```

```text
['req-0', 'req-1'] -60
```

Both requests checked while the balance was 100. Both were approved. The check was true when it was made and false when it was used. The repair is to put the check *and* the action into the same critical section. A lock around only the subtraction would not help.

⚠️ **A `threading.Lock` protects one process.** A real service runs in several processes on several machines, and each has its own lock object. Shared state that matters, such as a balance, belongs in the database, and the protection belongs there too:

```sql
UPDATE accounts SET balance = balance - 80 WHERE id = 42 AND balance >= 80;
```

The database checks and subtracts in one atomic statement. If it reports 0 changed rows, the money was not there. (Transactions and locks in databases: `foundations/04_database_internals.md`.) Say this in an interview when the example is about money. It shows that you know the limits of the tool.

### 5.4 Synchronisation primitives — know when each applies

| Primitive | Use |
|---|---|
| `Lock` | One thread at a time in a critical section |
| `RLock` | The same, but the thread that holds it may acquire it again |
| `Semaphore(n)` / `BoundedSemaphore(n)` | At most n threads at a time |
| `Event` | A one-time signal to any number of waiting threads |
| `Condition` | Wait until a statement about shared data becomes true |
| `Barrier(n)` | n threads wait for each other, then all continue. Useful in tests, to start threads at the same instant and provoke races |
| `queue.Queue` | Hand work from thread to thread. **Prefer it to shared state with locks** |

**`Lock` and `RLock`.** A `Lock` does not know who holds it. If a thread acquires a `Lock` that it already holds, it waits for itself, for ever. This happens when one method that takes the lock calls another method that takes the same lock:

```python
import threading


class Account:
    def __init__(self) -> None:
        self._lock = threading.RLock()      # with Lock(), transfer_in() would hang
        self._balance = 0

    def deposit(self, amount: int) -> None:
        with self._lock:
            self._balance += amount

    def transfer_in(self, amount: int, fee: int) -> None:
        with self._lock:                    # first acquisition
            self.deposit(amount)            # second one, by the same thread
            self._balance -= fee
```

An `RLock` (*reentrant* lock) remembers its owner and a counter. It is free again when the owner has released it as often as it acquired it. Many teams avoid it with a design rule: public methods take the lock, private ones assume that it is held.

**`Semaphore`.** A counter of free places. `acquire` takes one, and waits if there is none. `release` gives it back. Typical use: the bank allows three simultaneous connections.

```python
import threading
import time

bank_slots = threading.BoundedSemaphore(3)


def call_bank(payment_id: int) -> None:
    with bank_slots:            # the fourth thread waits here
        time.sleep(0.1)         # the call itself
```

Twelve threads calling this take 0.4 s: four rounds of three. `BoundedSemaphore` raises an error if you release more often than you acquired. Plain `Semaphore` would silently grow, so prefer the bounded one. A semaphore limits how many calls run *at the same time*. It is not a rate limit such as "100 per second".

**`Event`.** A flag with a waiting room. `wait()` blocks until some thread calls `set()`. Its best use is a clean stop:

```python
import threading
import time

stop = threading.Event()


def poll_settlements() -> None:
    while not stop.is_set():
        print("polling")
        stop.wait(timeout=0.3)      # sleeps, but wakes at once when stop is set
    print("clean exit")


t = threading.Thread(target=poll_settlements)
t.start()
time.sleep(0.7)
stop.set()
t.join()
```

This prints `polling` three times and then `clean exit`. With `time.sleep(0.3)` in the loop, shutdown would have to wait for the sleep to end.

### 5.5 `Condition`: waiting for a fact about shared data

Suppose a producer thread reads events from a socket and a consumer writes them to disk. Between them is a list with room for two items. The consumer must wait while the list is empty, and the producer must wait while it is full. With only a lock you would have to loop: take the lock, look, release it, sleep, try again. That wastes CPU or adds delay.

A `Condition` combines a lock with a waiting room:

- `wait()` releases the lock **and** goes to sleep as one step. When it is woken, it takes the lock again before it returns.
- `notify()` wakes one waiting thread and `notify_all()` wakes all of them.

```python
import threading
import time
from collections import deque


class BoundedBuffer:
    def __init__(self, capacity: int) -> None:
        self._items: deque[str] = deque()
        self._capacity = capacity
        self._changed = threading.Condition()      # contains its own lock

    def put(self, item: str) -> None:
        with self._changed:                        # take the lock
            while len(self._items) >= self._capacity:
                self._changed.wait()               # release it, sleep, take it back
            self._items.append(item)
            self._changed.notify_all()             # something changed: look again

    def get(self) -> str:
        with self._changed:
            while not self._items:
                self._changed.wait()
            item = self._items.popleft()
            self._changed.notify_all()
            return item


buffer = BoundedBuffer(capacity=2)
start = time.perf_counter()


def log(text: str) -> None:
    print(f"{time.perf_counter() - start:4.1f}s {text}")


def producer() -> None:
    for i in range(4):
        buffer.put(f"event-{i}")
        log(f"produced event-{i}")


thread = threading.Thread(target=producer)
thread.start()
time.sleep(1)
for _ in range(4):
    log(f"consumed {buffer.get()}")
    time.sleep(0.5)
thread.join()
```

```text
 0.0s produced event-0
 0.0s produced event-1
 1.0s consumed event-0
 1.0s produced event-2
 1.5s consumed event-1
 1.5s produced event-3
 2.0s consumed event-2
 2.5s consumed event-3
```

The producer fills the two places and then sleeps inside `put` until the consumer makes room. A slow consumer slows the producer down. This is called **backpressure**, and it keeps memory use limited.

**Why `while` and not `if` around `wait()`?** Being woken means "something changed", not "your condition is true". Another consumer may have been faster and taken the item. So the thread must check again after every wake-up. This is the classic question about condition variables. The method `wait_for(lambda: self._items)` contains the loop for you.

### 5.6 `queue.Queue`: the tool to reach for first

`queue.Queue` is the class above, finished and tested. Its internals are a `deque`, a lock and conditions. With it you can design threads that share *nothing* except the queue. An object is used by the producer, handed over, and from then on used by one consumer only. No shared state means no race.

```python
import queue
import threading
import time

STOP = object()                         # a marker that cannot be confused with a job
jobs: queue.Queue[object] = queue.Queue(maxsize=100)
results: queue.Queue[str] = queue.Queue()


def worker() -> None:
    while True:
        job = jobs.get()                # waits until there is something
        if job is STOP:
            return
        try:
            time.sleep(0.1)             # the I/O call
            results.put(f"sent {job}")
        except Exception as exc:        # one bad job must not kill the worker
            results.put(f"failed {job}: {exc}")


workers = [threading.Thread(target=worker, name=f"mail-{i}") for i in range(5)]
start = time.perf_counter()
for w in workers:
    w.start()
for n in range(20):
    jobs.put(f"receipt-{n}")            # would wait if 100 jobs were already queued
for _ in workers:
    jobs.put(STOP)                      # one marker per worker
for w in workers:
    w.join()
print(results.qsize(), "results in", round(time.perf_counter() - start, 1), "s")
```

```text
20 results in 0.4 s
```

Twenty jobs of 0.1 s with five workers: 20 × 0.1 / 5 = 0.4 s.

Four details that matter:

- **`maxsize`** gives you backpressure. Without it, a fast producer fills the memory.
- **The stop marker** (also called a *sentinel* or *poison pill*) ends each worker after the remaining jobs are done. Since Python 3.13 there is a method for this: after `jobs.shutdown()`, `put` raises `queue.ShutDown` at once, and `get` raises it when the queue is empty.
- **The `except`** matters: an uncaught exception ends only its thread. Python prints the traceback, the main program continues, and you are left with four workers, then three.
- **`daemon=True`** on a thread means that the program may exit without waiting for it. The thread is cut off at an arbitrary point, possibly in the middle of a write. Use it only for threads whose work may be lost.

This is what `ThreadPoolExecutor` does internally. Use the executor when you have a set of tasks and want their results. Use your own queue when work arrives continuously.

**Thread-local data** is the other way to share nothing. An attribute set on a `threading.local()` object is visible only to the thread that set it. Libraries use it for things like "the current database connection of this thread".

### 5.7 Deadlock: how it happens, how you see it, how you prevent it

Two transfers run at the same time: A to B, and B to A. Each locks the first account, then the second.

```python
import faulthandler
import threading
import time

account_a, account_b = threading.Lock(), threading.Lock()


def transfer(first: threading.Lock, second: threading.Lock) -> None:
    with first:
        time.sleep(0.1)          # makes the bad timing certain
        with second:
            print("transferred")


faulthandler.dump_traceback_later(1, exit=True)     # after 1 s: print all stacks, then exit
threading.Thread(target=transfer, args=(account_a, account_b)).start()
threading.Thread(target=transfer, args=(account_b, account_a)).start()
```

It never prints `transferred`. Each thread holds one lock and waits for the other. After one second the standard module `faulthandler` prints where every thread is (shortened):

```text
Timeout (0:00:01)!
Thread 0x0000f845e61bf120 (most recent call first):
  File "dead.py", line 11 in transfer
  ...
Thread 0x0000f845e69cf120 (most recent call first):
  File "dead.py", line 11 in transfer
  ...
```

Both stand at line 11, `with second:`. That picture, several threads all waiting at a lock, is what a deadlock looks like. In production, `py-spy dump --pid <PID>` prints the same picture for a running process. It pauses the process for a moment to read the stacks and needs no change to your code. (`py-spy` is a separate tool: `uv tool install py-spy`. Attaching to a running process usually needs `sudo`, always on macOS.) The symptom from outside is a service that stops answering while its CPU use is near zero.

A deadlock needs four conditions at once, known as the **Coffman conditions**:

1. **Mutual exclusion:** the resource can be held by one thread only.
2. **Hold and wait:** a thread keeps what it has while it waits for more.
3. **No pre-emption:** nobody can take a lock away from its holder.
4. **Circular wait:** A waits for B, and B waits for A, possibly through a longer chain.

Remove any one and the deadlock is impossible. In practice you remove the fourth: **always take locks in the same global order**, for example by account number.

```python
import threading


def transfer(locks: dict[int, threading.Lock], source: int, target: int) -> None:
    first, second = sorted((source, target))        # 17 before 42, in both directions
    with locks[first], locks[second]:
        ...                                         # move the money
```

Now both transfers want lock 17 first. One gets it, the other waits while holding nothing, and no circle can form. (Reject `source == target` before this point. Otherwise the thread takes the same `Lock` twice and waits for itself.) The same rule prevents deadlocks between database transactions.

As a safety net, `lock.acquire(timeout=2)` returns `False` if it could not get the lock in time. Then a deadlock becomes an error that you can log, instead of a silent hang.

### 5.8 The section in one minute

> 🎯 "The GIL keeps the interpreter consistent, not my data. Anything that reads and then writes, or checks and then acts, can be interrupted in between and lose updates. The simple `counter += 1` test often passes on modern CPython, because the interpreter only switches at certain points, but that is luck and not a guarantee.
>
> My default isn't a lock, it's a `queue.Queue`: threads pass messages and share nothing, which removes the whole class of bug. When I do need shared state, I keep the critical section small, put the check and the action inside the same lock, and take several locks in one global order, so that no deadlock can form. And a thread lock protects only one process. For state shared between servers, the database has to do it."

---

## 6. Multiprocessing specifics

### 6.1 The price of a second process: everything is copied as bytes

A second process has its own interpreter and its own GIL, so it computes in parallel. It also has its own memory. If the parent wants the child to work on an object, the object has to travel:

```text
parent                                                     worker
order = {...}                                              order = {...}   ← a copy
   │ pickle.dumps: object → bytes                             ▲ pickle.loads: bytes → object
   └────────────▶  pipe (an operating-system byte stream) ────┘
                 ... and the same way back for the result
```

**Pickle** is Python's standard format for turning objects into bytes and back. This step is called *serialisation*.

```python
import pickle

record = {"id": 17, "amount": "49.90", "currency": "CHF"}
data = pickle.dumps(record)
copy = pickle.loads(data)
print(len(data), copy == record, copy is record)   # 57 True False
```

The copy is equal, but it is a different object. If the worker changes it, the parent sees nothing. This surprises people who come from threads: appending to a global list in a worker process has no effect in the parent.

**What cannot be pickled.** A function is not sent as code. Pickle writes only its module and its name, and the worker imports it. So a `lambda` or a function defined inside another function fails, because there is nothing to import by name. Objects tied to this process fail too:

| Object | Error |
|---|---|
| `lambda x: x` | `PicklingError: Can't pickle <function <lambda> ...>` |
| `threading.Lock()` | `TypeError: cannot pickle '_thread.lock' object` |
| an open file | `TypeError: cannot pickle '_io.TextIOWrapper' object` |
| a generator | `TypeError: cannot pickle 'generator' object` |
| a database connection | An error of a similar kind: it is a socket of *this* process |

The remedy: use functions at the top level of a module, send plain data (an id, a path, a row), and let the worker open its own connection.

⚠️ Never unpickle data from an untrusted source. Pickle data can contain instructions to call any function, so loading it can run an attacker's code.

**When does it pay off?** Compare the computing time with the copying time. Sending 100 MB to a worker that computes for 50 ms loses. Sending a file name to a worker that computes for 5 s wins.

### 6.2 Creating a process: fork, spawn, forkserver

A new Python process can come into being in three ways, called **start methods**. (The system calls behind them are explained in `foundations/01_how_computers_run_programs.md` §3.)

| Method | What happens | Consequence |
|---|---|---|
| `fork` | The operating system duplicates the parent process. Memory is shared until someone writes to it (*copy-on-write*) | Fast. The child has all modules and variables already. **Unsafe if the parent has threads** (6.3) |
| `spawn` | A fresh Python interpreter starts, imports your main module, and receives the task by pickle | Slowest and cleanest. **Default on macOS and Windows** |
| `forkserver` | One clean helper process is started first. For each new worker, the parent asks the helper to fork itself | The helper normally has one thread, so its fork is safe. Quick after the first start. **Default on Linux since Python 3.14** |

The time to start and finish one process that does nothing, on the Linux machine used here:

```text
fork          0.7 ms per process
forkserver    2.7 ms per process
spawn        15.4 ms per process
```

These are lower limits. With `spawn` every worker also imports your main module and what it imports. If that includes pandas or a machine-learning library, add that time, often a second or more, for each worker. This is why you create a pool once and reuse it.

You choose a method explicitly like this:

```python
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor


def main() -> None:
    context = mp.get_context("spawn")           # an object with the same API as the module
    with ProcessPoolExecutor(max_workers=4, mp_context=context) as pool:
        print(list(pool.map(abs, [-1, -2, -3])))


if __name__ == "__main__":
    main()                                      # [1, 2, 3]
```

Being explicit has an advantage: the program behaves the same on a Mac laptop and on a Linux server.

### 6.3 Why `fork` and threads do not mix

`fork` copies the memory of the whole process, but only **one** thread: the one that called it. Now imagine that another thread held a lock at that moment. The child's memory contains a locked lock, and the thread that would release it does not exist there. If the child ever needs that lock, it waits for ever.

```python
import multiprocessing as mp
import threading
import time

lock = threading.Lock()


def background() -> None:
    with lock:
        time.sleep(2)               # another thread is inside the critical section


def child() -> None:
    print("child got the lock:", lock.acquire(timeout=5))


if __name__ == "__main__":
    threading.Thread(target=background).start()
    time.sleep(0.1)
    p = mp.get_context("fork").Process(target=child)
    p.start()
    p.join()
    print("parent can take it:", lock.acquire(timeout=5))
```

```text
child got the lock: False
parent can take it: True
```

In the parent the lock was released after 2 seconds. In the child it stayed locked, even after 5 seconds. Without the timeout, the child would hang. (On Python 3.12 or later you also see a `DeprecationWarning` about exactly this situation. Windows has no `fork`, so the example does not run there.)

"But I don't use threads" is not a safe argument. Libraries start threads for you: metrics clients, log handlers, database drivers, numerical libraries. And the lock may be hidden inside the logging module or the C library. The result is a worker that hangs once in a few thousand starts, which is very hard to reproduce.

### 6.4 The 3.14 change, and what it breaks

Python 3.12 began to print a `DeprecationWarning` when a process with several threads calls `fork`. Python 3.14 changed the default on Linux from `fork` to `forkserver`, for `multiprocessing` and for `ProcessPoolExecutor`. `fork` still exists, but you must ask for it.

Code that silently depended on `fork` can break in four ways.

**1. Global variables changed at run time are no longer inherited.** This one gives no error:

```python
import multiprocessing as mp

CONFIG = {"fee": 0.01}


def show() -> None:
    print("child sees", CONFIG)


if __name__ == "__main__":
    CONFIG["fee"] = 0.05                    # changed at run time, in the parent only
    for method in ("fork", "forkserver", "spawn"):
        print(method, end=": ", flush=True)
        p = mp.get_context(method).Process(target=show)
        p.start()
        p.join()
```

```text
fork: child sees {'fee': 0.05}
forkserver: child sees {'fee': 0.01}
spawn: child sees {'fee': 0.01}
```

With `fork` the child received the changed memory. With the other two it imported the module again and saw the original value. The remedy is to pass the value as an argument.

**2. Things that never had to be pickled now must be.** With `fork`, `Process(target=lambda: ...)` worked, because the child already had the function in memory. With `forkserver` it raises a `PicklingError`.

**3. The main guard becomes mandatory on Linux too.** With `spawn` and `forkserver`, the child imports your main module to find your functions. Importing executes the file. If the line that starts processes stands at the top level, the child tries to start processes as well. Python detects this and stops with:

```text
RuntimeError:
        An attempt has been made to start a new process before the
        current process has finished its bootstrapping phase.
```

`if __name__ == "__main__":` prevents it. In the program you started, `__name__` is `"__main__"`. In the child, the module is imported under a different name, so the block is skipped. For the same reason the examples fail in the interactive prompt: there is no file to import.

**4. Memory use goes up.** A common trick was to load a 4 GB table and then fork eight workers that shared it through copy-on-write. With `forkserver`, each worker has to load or receive its own copy. (The trick was never perfect. Reading a Python object changes its reference count, which is a write, so pages were copied little by little.) The alternatives are shared memory (6.6), a memory-mapped file, or `mp.get_context("fork")` in a program that surely has no threads at that moment.

> 🎯 **This is a good "do you keep current?" answer:** "Since 3.14, multiprocessing on Linux uses `forkserver` and not `fork` by default. The reason is that forking a process with several threads can copy a lock that nobody will ever release. If code relied on inherited globals, it now sees the module's initial values, so I pass state explicitly, or I ask for the fork context on purpose."

### 6.5 Pools: `map`, `imap` and chunksize — where the IPC cost hides

Starting a process for every task is wasteful, so you use a **pool**: a fixed number of workers that take tasks from a shared queue. There are two classes, `multiprocessing.Pool` and the newer `concurrent.futures.ProcessPoolExecutor`. Prefer the second in new code. It has the same interface as the thread pool, and it raises an error when a worker dies.

Every task that goes to a pool is pickled, written to a pipe, and unpickled, and the result comes back the same way. This is **IPC**, inter-process communication. A round trip costs on the order of 100 µs. If the task itself takes 0.1 µs, the trip is a thousand times more expensive than the work.

The remedy is to send many tasks in one message. The number of tasks per message is the **chunksize**. The effect, for 200,000 calls of a function that returns `x * x`, with four workers:

```python
"""chunks.py: the cost of the round trips."""
import time
from multiprocessing import Pool


def square(x: int) -> int:
    return x * x


if __name__ == "__main__":
    n = 200_000
    start = time.perf_counter()
    expected = [square(x) for x in range(n)]
    print(f"plain loop       {time.perf_counter() - start:7.3f} s")
    with Pool(4) as pool:
        for chunksize in (1, 100, 10_000):
            start = time.perf_counter()
            assert list(pool.imap(square, range(n), chunksize=chunksize)) == expected
            print(f"chunksize {chunksize:>6} {time.perf_counter() - start:7.3f} s")
```

```text
plain loop         0.012 s
chunksize      1  25.872 s
chunksize    100   0.167 s
chunksize  10000   0.019 s
```

With chunksize 1, the parallel version is about 2,000 times slower than a plain loop. With 10,000 it sends only 20 messages, and it is still not faster than the loop, because there is not enough work to share. Two lessons: choose the chunk size, and do not use processes for tiny work.

| Call | Behaviour |
|---|---|
| `pool.map(f, items)` | Turns the input into a list, computes a chunk size itself (about `len(items) / (4 × workers)`), returns a complete list in input order |
| `pool.imap(f, items, chunksize=1)` | Returns an iterator, results in input order as they become ready. **The default chunksize is 1** |
| `pool.imap_unordered(f, items, chunksize=1)` | Like `imap`, but yields whatever finishes first |
| `ProcessPoolExecutor.map(f, items, chunksize=1)` | Results in input order. Default chunksize 1. Submits the whole input at once, unless you set `buffersize` (3.14+) |

**How to choose it.** Two forces pull in opposite directions:

- **Overhead** asks for large chunks: fewer messages.
- **Load balance** asks for small chunks. If one chunk contains all the slow items, its worker is still busy when the others have finished and have nothing left to take.

A good start is chunks that take at least 10 to 100 ms each, and at least 4 chunks per worker. The hub's chunksize simulator (this chapter's simulator panel) shows the curve, and drill D2.3 in `practice/U02_python.md` measures it on your machine.

**Expensive setup** belongs in an `initializer`, a function that every worker runs once when it starts:

```python
from concurrent.futures import ProcessPoolExecutor

rules: dict[str, float] = {}


def load_rules() -> None:
    """Runs once in every worker. Imagine a slow file or database read."""
    rules.update({"CH": 0.01, "DE": 0.02})


def fee(country: str) -> float:
    return rules[country]                  # already loaded, not sent with every task


if __name__ == "__main__":
    with ProcessPoolExecutor(max_workers=2, initializer=load_rules) as pool:
        print(list(pool.map(fee, ["CH", "DE", "CH"])))      # [0.01, 0.02, 0.01]
```

### 6.6 Sharing data

There are two families, and the difference between them is a favourite follow-up: **copying** through a channel, and **truly shared memory**.

| Tool | What it is | Cost of one access |
|---|---|---|
| `multiprocessing.Queue`, `Pipe` | A channel. Objects are pickled and copied | One pickle round trip per object |
| `Value`, `Array` | One C number, or an array of them, in shared memory, with a lock | A memory access, plus the lock |
| `shared_memory.SharedMemory` | A block of raw bytes that several processes map into their address space | A memory access. Nothing is copied |
| `Manager().dict()`, `Manager().list()` | A normal dict or list that lives in a *separate server process*. You hold a **proxy**, an object that forwards every operation | One request and one response per operation |

**`Value` needs its lock.** Shared memory brings back the races of §5. `total = Value("i", 0)` creates a shared C integer (`"i"`) with the start value 0. Each single read and write of `total.value` is protected, but `total.value += 1` is a read and then a write. So write `with total.get_lock(): total.value += 1`. Four processes that each added 50,000 without the lock ended at 69,441 in one run, where 200,000 was correct.

**`SharedMemory` for large data.** The parent creates a block, and the workers attach to it by name:

```python
from array import array
from multiprocessing import Process, shared_memory


def add_fee(name: str, count: int) -> None:
    segment = shared_memory.SharedMemory(name=name)     # attach to the existing block
    amounts = segment.buf.cast("q")                     # view the bytes as 64-bit integers
    for i in range(count):
        amounts[i] += 5
    amounts.release()                                   # give up the view
    segment.close()                                     # detach from the block


if __name__ == "__main__":
    data = array("q", [1000, 2000, 3000])               # amounts in cents
    segment = shared_memory.SharedMemory(create=True, size=len(data) * data.itemsize)
    try:
        amounts = segment.buf.cast("q")
        amounts[: len(data)] = data
        p = Process(target=add_fee, args=(segment.name, len(data)))
        p.start()
        p.join()
        print(list(amounts[: len(data)]))               # [1005, 2005, 3005]
        amounts.release()
    finally:
        segment.close()                                 # every process detaches
        segment.unlink()                                # exactly one process frees the block
```

Only the name and a number were pickled. The child changed the parent's data directly. With NumPy you would write `np.ndarray(shape, dtype=np.int64, buffer=segment.buf)` and get an array on top of the block, without a copy. The price: you handle raw bytes, you do your own locking, and you must call `unlink()`, or the block stays allocated after your program has finished its work with it.

**The `Manager` trap.** `Manager().dict()` looks like a dict, but it is a remote procedure call in disguise. Writing 10,000 keys, measured per write:

```text
plain dict            0.05 µs per write
Manager().dict()     34.29 µs per write
```

That is a factor of about 700. It is fine for a few status flags and ruinous in a hot loop. Collect results locally in the worker and return them once at the end.

### 6.7 What goes wrong in production

- **A worker is killed.** The usual cause is the kernel's out-of-memory killer. `ProcessPoolExecutor` raises `BrokenProcessPool` for the waiting tasks, and the pool cannot be used again. You must create a new one and decide whether the tasks may run twice. `multiprocessing.Pool` replaces the worker but loses its task, and a caller that waits for the result can hang for ever.
- **Memory grows in long-lived workers.** `max_tasks_per_child=1000` (in `Pool` it is called `maxtasksperchild`) replaces a worker after that many tasks.
- **Too many processes.** Eight web server processes that each open a pool of eight workers make 64 processes. Heavy work in a web service usually belongs in a separate job queue such as Celery, not in a pool inside the web process.
- **Inherited connections.** With `fork`, a child inherits the parent's open sockets. Two processes that write to the same database connection mix their messages. Open connections after the worker has started, in the `initializer`.

### 6.8 The section in one minute

> 🎯 "Each process has its own interpreter and GIL, so CPU-bound work really runs in parallel. The price is start-up time, memory, and pickling everything that crosses the boundary. So I send small descriptions of work and not large objects, and I batch small tasks. `imap` and the executor's `map` default to a chunksize of one, which for tiny tasks can be far slower than a plain loop.
>
> For the start method: `spawn` is a fresh interpreter, `fork` is a copy of the parent and unsafe with threads, and `forkserver` forks from a clean helper process. Linux has used `forkserver` by default since 3.14. If data is too large to copy, I use shared memory with explicit locking. `Manager` objects are proxies: every access is a round trip."

---

## 7. Connect it to your own work

**You have unusually good material here.** The CV says so, so expect the question. Two short stories cover it.

**The fractal generator** (`projects/01_fractales.md` §2 has the code and the measurements):

> 🎯 "My fractal generator is exactly this trade-off in miniature. Rendering a Mandelbrot image is purely CPU-bound, and every pixel is independent of the others. Threads gave me nothing, and I measured that. `multiprocessing` with a chunked work split was about three times faster than the plain loop on four cores.
>
> The interesting part was the chunk size. `Pool.imap` sends one item per message by default, so every pixel was pickled and sent on its own. On a small test grid that took 2.3 seconds. With larger chunks it took 0.03. But chunks that are too large give poor load balance, because points inside the Mandelbrot set take the full iteration limit while points outside escape after a few steps. One worker gets the expensive region, and the others wait. IPC overhead against load balance: that is the real engineering decision, and you don't see it if you only read about the GIL."

⚠️ These numbers come from the project notes. Before you say "I measured", run the 30-minute benchmark in `projects/PROJECT_QA_BANK.md` (section H.2) and put your own numbers into the story.

The words you must be able to explain: *embarrassingly parallel* means that the tasks need nothing from each other. *Load balance* means that all workers finish at about the same time. *Escape* means that the iteration for a point has grown past a limit, so the loop can stop early.

If they ask "Would you still build it that way?", the honest answer from that chapter is: "No. For arithmetic like this I would vectorise with NumPy first. That moves the inner loop into C. I used processes partly to understand the GIL."

**The payment pipeline at Bold:**

> 🎯 "In the payment pipeline the work is almost entirely I/O: AWS API calls, database round trips, publishing IoT messages. That is territory for threads or asyncio, and the GIL is essentially irrelevant. The mistake I've seen is people reaching for multiprocessing on an I/O-bound service and paying the serialisation cost for no benefit."

Together the two stories show both halves of the rule: one CPU-bound case, one I/O-bound case, and a reason for each choice.

---

## 8. Today's actual work (this is a rehearsal day)

The reading above takes about two hours if you run the examples. Then rehearse:

- [ ] **30 min:** run `gil_demo.py` (§4) and `convoy.py` (§3.3). **Write your own numbers down.** Use them, not the printed ones, in every spoken answer.
- [ ] **20 min:** run the race from §5.1 three times, then the version with plain `counter += 1`. Explain to yourself, aloud, why the second one passes (§5.2).
- [ ] **15 min:** run the start-method example from §6.4 and predict its three output lines first.
- [ ] **30 min:** write the §2.7 answer from memory. Compare. Note what you dropped.
- [ ] **45 min:** **record yourself** answering "Can you explain the GIL?" in English, in under 90 seconds. Listen to it. Check three things: do the parts come in the order *what, why, consequence*? Do you go back to repair a sentence? Do you stop at the end? Record again until all three are right.
- [ ] **45 min:** have someone (or Claude) ask you the questions from §3.8 in random order. Answer each in one or two sentences, then stop.
- [ ] **20 min:** tell the fractal story from §7 aloud. It should take 45 seconds and end on the trade-off, not on the implementation.

**The recording step is not optional.** The interviewer's word was *struggled*. That describes how you spoke, and speaking only improves by speaking.

For more practice with measurements, do drills D2.1 to D2.3 in `practice/U02_python.md`. An older deep dive of your own, `python_concurrency.md`, covers the same ground from another angle. It is optional.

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
14. Why must `Condition.wait()` stand inside a `while` loop and not an `if`?
15. Name the four conditions for a deadlock and the usual way to break one of them.
16. A pool of processes and a pool of subinterpreters both avoid the shared GIL. What is the difference?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A lock in CPython that a thread must hold to execute Python bytecode, so only one thread does so at any moment.

**2.** Reference counts and other internal structures are updated in several steps, and without a lock two threads could corrupt them. One global lock was the cheapest protection for single-threaded programs and for C extensions.

**3.** Around blocking calls such as socket reads, file operations and `time.sleep`. Inside C code that releases it on purpose, such as `hashlib` or NumPy on large data. And on request: a thread that has waited for the switch interval (5 ms by default) sets a flag, and the running thread drops the GIL at its next check point.

**4.** No. `dis` shows a load, an add and a store. A switch between load and store loses an update. Current CPython happens not to switch exactly there, but nothing guarantees that.

**5.** The thread waits for itself for ever: a deadlock with one participant, and no error message. An `RLock` remembers its owner and counts the acquisitions, so the same thread can take it again and must release it equally often.

**6.** `fork` copies the whole memory but only the calling thread. A lock held by any other thread at that moment is copied in the locked state, and nobody in the child will ever release it.

**7.** With `spawn` and `forkserver`, the child imports the main module to find the function it must run. Without the guard, the import would execute the code that starts processes. Python stops this with a `RuntimeError`.

**8.** 3.13 introduced the free-threaded build as an experiment. 3.14 made it officially supported, but still optional. 3.15 keeps it optional and adds the stable ABI `abi3t` for extensions. Also in 3.14, the default start method on Linux changed from `fork` to `forkserver`; macOS and Windows still use `spawn`.

**9.** When there are thousands of simultaneous waits, for example WebSocket connections, and async libraries exist for everything the code talks to. A waiting task costs a few kilobytes instead of a thread. With a few dozen calls, or with blocking libraries, threads are simpler.

**10.** An I/O-bound thread must take the GIL back after every completed operation. If a CPU-bound thread holds it, the I/O thread waits up to 5 ms each time. Many short I/O operations then become very slow.

**11.** The dict lives in a separate server process, and every read or write is a message there and back. That is tens of microseconds instead of a fraction of one. Work on local data and send the result once.

**12.** `imap` has a default chunksize of 1, so every item is pickled, sent through a pipe, and answered on its own. The trip costs far more than the work. A larger `chunksize` sends many items per message. If the work is still tiny, a plain loop is the right answer.

**13.** A race depends on timing, and the test showed one timing. CPython checks for a thread switch only at certain points, which hides this particular race. Another version, a function call in between, or the free-threaded build brings it out.

**14.** Waking up means that something changed, not that the condition is true. Another thread may have taken the item first. The loop checks again and goes back to sleep if necessary.

**15.** Mutual exclusion, hold and wait, no pre-emption, circular wait. Break the circular wait by taking locks in one global order, for example sorted by account number.

**16.** Processes have separate memory protected by the operating system, so a crash stays in one worker, and every library works. Subinterpreters live in one process: no pipe between them and no second process, but a crash in C code kills all of them, and many C extensions do not support them yet. In both cases most data is copied, not shared.

</details>

**Tomorrow: asyncio and event loops — including "when would you create two event loops," which they asked you.**
