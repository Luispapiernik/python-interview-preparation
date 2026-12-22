# Day 13b — Profiling and Performance

> "This endpoint got slow — what do you do?" is one of the most common senior questions, and the weak answer is a list of tricks. The strong answer is a method: **measure, find the one place where the time goes, fix that, measure again.** This session gives you the method, the tools (`timeit`, `cProfile`, `py-spy`, `line_profiler`, `memray`) and an ordered list of fixes, from the ones that give 100× to the ones that give 10 %.
>
> **How to study it.** §1 and §2 in one sitting, §3 to §5 in another. The timings were measured on a small Linux machine with 4 cores and Python 3.10. Your numbers will differ; the ratios should be similar. Output marked "illustrative" shows the format, not a measurement.

---

## 1. First, which kind of slow?

### 1.1 The problem: optimising the wrong thing

A payments endpoint takes 900 ms. A developer reads the code, sees a loop that builds a list with `append`, and rewrites it as a comprehension. The endpoint now takes 899 ms. The loop was slow code, but it was not where the time went: 850 ms were spent waiting for 170 small database queries.

The arithmetic behind this story has a name, **Amdahl's law**: the gain from an improvement is limited by the share of the time that the improved part used. If a part takes a fraction `p` of the total and you make it `s` times faster:

```text
new time = (1 - p) + p / s          (old time = 1)

p = 0.05, s = 100   ->  0.95 + 0.0005 = 0.9505   ->  5 % faster, after a 100x improvement
p = 0.90, s = 10    ->  0.10 + 0.09   = 0.19     ->  5.3x faster, after a modest improvement
```

So the first job is never to make something fast. It is to find a part with a large `p`. A **profiler** is a tool that measures where a running program spends its time (or memory). But a profiler only answers the question it was built for, so before opening one you decide which *kind* of slowness you have.

### 1.2 Two clocks: waiting or computing

A program that takes 500 ms can be busy for 500 ms or waiting for 500 ms. Two clocks separate the cases:

- **Wall time** is the time on the clock on the wall: everything between start and end, including waiting.
- **CPU time** is the time during which a processor core was executing your process. Sleeping, waiting for a socket and waiting for a lock do not count.

```python
import time
from collections.abc import Callable


def wait() -> None:
    time.sleep(0.5)                       # stands for a slow query or HTTP call


def compute() -> None:
    sum(i * i for i in range(6_000_000))


def measure(fn: Callable[[], None]) -> None:
    wall, cpu = time.perf_counter(), time.process_time()
    fn()
    wall, cpu = time.perf_counter() - wall, time.process_time() - cpu
    print(f"{fn.__name__:<8} wall={wall:.2f} s  cpu={cpu:.2f} s  cpu share={cpu / wall:.0%}")


measure(wait)
measure(compute)
```

```text
wait     wall=0.50 s  cpu=0.00 s  cpu share=0%
compute  wall=0.22 s  cpu=0.22 s  cpu share=100%
```

`time.perf_counter()` reads a high-resolution wall clock and `time.process_time()` reads the CPU time of the process. Use differences only; the absolute values mean nothing. A share near 0 % means that faster Python cannot help, because Python was not running. A share near 100 % means the code itself is the cost.

You can do the same from outside. On Linux and macOS, `time python script.py` prints `real` (wall) and `user` + `sys` (CPU time in your code and in the kernel). For a server, compare the CPU usage of the process with its latency.

### 1.3 The table

Classify the slowness first. Each kind has different tools and fixes:

| Symptom | Likely cause | Look with |
|---|---|---|
| CPU at 100 % on one core, latency grows with input size | Python code doing too much work (algorithm, repeated work) | `cProfile`, `py-spy` (§2) |
| CPU low, latency high | **Waiting**: database, HTTP calls, locks, disk | tracing (§5.3), PostgreSQL's `pg_stat_statements`, `py-spy dump` to see where threads wait |
| Latency fine at low load, terrible at high load | queueing: pool exhausted, event loop blocked, contention for the GIL | metrics (pool wait time, loop lag), a load test with `practice/harness/hammer.py` |
| Memory grows until the process is killed | objects kept alive by mistake, or a leak | `tracemalloc`, `memray` (§2.10) |
| Periodic pauses | garbage collection over very many objects, big allocations | `gc.callbacks`, `memray` |

Some of these names need a sentence.

- **`pg_stat_statements`** is a PostgreSQL extension that records, for each query shape, how often it ran and how much time it took in total. Sort by total time and the expensive query is at the top.
- **Pool exhausted.** An application keeps a fixed number of open database connections and lends them to requests. When all are in use, the next request waits, although neither the CPU nor the database is busy.
- **Loop lag** is the delay between the moment an asyncio callback should have run and the moment it did run. It grows when some code blocks the event loop (`week2_python/02_asyncio.md` §4).
- **GIL contention.** In the default CPython build only the thread holding the global interpreter lock executes Python bytecode. With many CPU-heavy threads, each one waits for its turn (`week2_python/01_gil_threading_multiprocessing.md` §2).
- **`gc.callbacks`** is a list of functions that the cyclic garbage collector calls at the start and the end of each collection. A callback that records the time tells you how long the pauses are.

In web services, the honest base rate is that most slowness is **waiting**: database round trips, remote calls, and above all the **N+1 query** problem, in which code runs one query for a list and then one more query for each of its N elements. Check that before micro-optimising Python.

### 1.4 The method

1. **Define "slow" with a number.** "p95 of `POST /payments` is 900 ms and must be under 300 ms." (The **p95** is the value that 95 % of requests stay below.) Without a target you don't know when to stop.
2. **Reproduce it** with a fixed input, large enough to show the problem. For performance, 100 rows and 100,000 rows are two different programs.
3. **Classify it**: waiting, computing, queueing or memory (§1.3).
4. **Profile** with the tool for that class and write down the top entry and its share.
5. **Form one hypothesis** that explains the number. "9 million calls for 5,000 lines: this is a nested loop."
6. **Change one thing** and measure again on the same input. Check that the result is still correct.
7. **Stop at the target**, or go back to step 4. After a fix, the ranking changes.

### 1.5 The section in one minute

Ask "waiting or computing?" before "which function?". Compare CPU time with wall time: low CPU with high latency means database, network, locks or a pool; high CPU means Python work, and that is when a CPU profiler helps. Only a part with a large share of the total is worth improving (Amdahl). Then profile, change one thing, measure on the same input, and stop at the target.

---

## 2. The tools

### 2.1 Two ways to observe a program

Imagine you want to know how a colleague spends the day. You can follow them and write down the start and end of every activity. Or you can look into the office every ten minutes and note what they are doing. Profilers work in the same two ways.

A **tracing** (or *deterministic*) profiler is told by the interpreter about every function call and every return, and it notes the time. It knows the exact number of calls. The price is that every call becomes slower.

A **sampling** (or *statistical*) profiler looks at the program at regular intervals, for example 100 times per second, and records the **call stack**: the function that is running, the function that called it, and so on up to the start of the program. A function that is on the stack in 60 % of the samples used about 60 % of the time. It does not know how many calls there were, and it can miss functions that run rarely and briefly.

| | Tracing: `cProfile` | Sampling: `py-spy`, `profiling.sampling` |
|---|---|---|
| Sees | every call and return | the stack, N times per second |
| Exact call counts | yes | no |
| Slows the program | yes, most with many small calls | almost not at all |
| Needs a code change or restart | yes | no, it can attach to a running process |
| Use | local, reproducible script | production, or a long run |

### 2.2 `timeit` — micro-benchmarks

To compare two ways of writing the same small thing, one run is useless: 30 nanoseconds are far below the noise of the machine. `timeit` runs the statement in a loop and divides.

```bash
python -m timeit -s "xs = list(range(10_000)); s = set(xs)" "9_999 in xs"
python -m timeit -s "xs = list(range(10_000)); s = set(xs)" "9_999 in s"
```

```text
5000 loops, best of 5: 41 usec per loop
10000000 loops, best of 5: 32.7 nsec per loop
```

The string after `-s` is setup code: it runs before the measurement and its time is not counted. The second string is what is measured. In the first output, `timeit` ran the statement 5,000 times in a row, repeated that 5 times, and printed the time per execution of the **best** repetition. It takes the best and not the average because noise only ever adds time: another process or a cache miss can make a run slower, never faster than the code allows.

Here the list needs about 41 µs because it compares 10,000 elements one after another. The set computes a hash and looks in one place, about 33 ns: a factor of roughly 1,000.

Three traps:

- **Measuring a different thing than production does.** `9_999 in xs` searches the last element, the worst case. The first element would take nanoseconds.
- **One size only.** A micro-benchmark on 10 elements hides an O(n) operation. Measure at two or three sizes. `practice/harness/bench.py` does this across input sizes and also fits the growth exponent: 1 means linear, 2 means quadratic (you use it in §7).
- **A big ratio on a small share.** Making something 10× faster that costs 0.1 % of the request changes nothing (§1.1).

### 2.3 `cProfile` — where does the time go, per function

The example for the rest of the chapter is a **reconciliation**: matching the lines of a bank statement with the entries of our own ledger. A bank line matches a ledger entry when amount and reference are equal and the dates differ by at most one day. Save this as `recon.py`:

```python
import csv
import random
import sys
import time
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import NamedTuple


class Entry(NamedTuple):
    day: date
    cents: int
    reference: str


def write_sample(n: int, seed: int = 7) -> None:
    rng = random.Random(seed)
    ledger = [
        (date(2026, 11, 1) + timedelta(days=rng.randrange(28)), rng.randrange(100, 50_000), f"INV-{i:06d}")
        for i in range(n)
    ]
    bank = [(d + timedelta(days=rng.choice([0, 0, 1, 1, 3])), c, r) for d, c, r in ledger]
    rng.shuffle(bank)
    for name, rows in (("ledger.csv", ledger), ("bank.csv", bank)):
        with open(name, "w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["day", "amount", "reference"])
            writer.writerows((d.isoformat(), f"{c / 100:.2f}", r) for d, c, r in rows)


def parse_day(text: str) -> date:
    return datetime.strptime(text, "%Y-%m-%d").date()


def load(path: str) -> list[Entry]:
    with open(path, encoding="utf-8", newline="") as f:
        return [
            Entry(parse_day(row["day"]), int(Decimal(row["amount"]) * 100), row["reference"])
            for row in csv.DictReader(f)
        ]


def close_enough(a: Entry, b: Entry) -> bool:
    return a.cents == b.cents and a.reference == b.reference and abs((a.day - b.day).days) <= 1


def match(bank: list[Entry], ledger: list[Entry]) -> list[tuple[int, int]]:
    used: set[int] = set()
    pairs: list[tuple[int, int]] = []
    for i, line in enumerate(bank):
        for j, entry in enumerate(ledger):
            if j not in used and close_enough(line, entry):
                used.add(j)
                pairs.append((i, j))
                break
    return pairs


def main() -> None:
    bank, ledger = load("bank.csv"), load("ledger.csv")
    pairs = match(bank, ledger)
    print(f"{len(bank)} bank lines, {len(pairs)} matched, {len(bank) - len(pairs)} unmatched")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "sample":
        write_sample(int(sys.argv[2]))              # python recon.py sample 5000
    else:
        started = time.perf_counter()
        main()
        print(f"{time.perf_counter() - started:.2f} s", file=sys.stderr)
```

`write_sample` creates two CSV files with a fixed random seed, so every run has the same input. Every fifth bank line, on average, has a date three days off and stays unmatched. Create 5,000 rows, run it, then run it under the profiler:

```bash
python recon.py sample 5000
python recon.py
python -m cProfile -s tottime recon.py | head -20
```

`python -m cProfile script.py` runs the script and prints a table at the end. `-s` chooses the sort column. `head -20` keeps the first 20 lines, because the table has hundreds of rows. The real output, with some rows removed:

```text
5000 bank lines, 3992 matched, 1008 unmatched
         9405187 function calls (9405010 primitive calls) in 1.986 seconds

   Ordered by: internal time

   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
        1    1.240    1.240    1.881    1.881 recon.py:47(match)
  9041550    0.641    0.000    0.641    0.000 recon.py:43(close_enough)
    10000    0.035    0.000    0.062    0.000 _strptime.py:309(_strptime)
    10002    0.009    0.000    0.016    0.000 csv.py:107(__next__)
        2    0.007    0.004    0.099    0.050 recon.py:37(<listcomp>)
    10000    0.003    0.000    0.074    0.000 recon.py:31(parse_day)
    10000    0.003    0.000    0.070    0.000 {built-in method strptime}
40724/40705    0.002    0.000    0.002    0.000 {built-in method builtins.len}
```

| Column | Meaning |
|---|---|
| `ncalls` | how many times the function was called. `40724/40705` means 40,724 calls in total, of which 40,705 were not recursive ("primitive") |
| `tottime` | time spent **inside** the function itself, excluding the functions it called |
| first `percall` | `tottime / ncalls` |
| `cumtime` | cumulative time: the function **including** everything it called |
| second `percall` | `cumtime` per primitive call |
| last column | file, line and name. Names in braces, such as `{built-in method strptime}`, are written in C and have no Python line |

Now read it line by line:

1. **Header.** 9.4 million calls for 5,000 bank lines, about 1,900 per line. This alone suggests a nested loop. The 1.99 s include the profiler's own cost: without it the script takes 0.94 s.
2. **`match`**: called once, `tottime` 1.24 s, `cumtime` 1.88 s. So 1.24 s went into its own two loops, and the missing 0.64 s into functions it called.
3. **`close_enough`**: 9,041,550 calls and 0.641 s. That is exactly the difference in the line above. Each call is cheap (0.07 µs; the table shows 0.000). **The number of calls is the problem, not the function.**
4. **`_strptime`, `parse_day`, `strptime`**: three layers of the same work, parsing dates. Don't add their `cumtime`: 0.074 s contains 0.070 s, which contains 0.062 s.
5. **`<listcomp>`** is the comprehension inside `load`. Since Python 3.12 comprehensions are compiled into the surrounding function, so there you see `load` instead.

**Which sort order?** `-s tottime` finds the function that does the actual work. `-s cumtime` finds the expensive *path*: it starts at the top of the program (`<module>`, `main`, `match`, …) and shows which branch to follow. Start with `cumtime` in unfamiliar code, because `tottime` often shows a library function and you need to know which of your functions called it.

A function with a huge `ncalls` and a small time per call is the signature of work repeated in a loop. In a web handler the same pattern with `execute` as the function name is the N+1 query.

**Save the profile and ask questions.** `-o` writes the data to a file, and the `pstats` module reads it:

```python
import pstats

stats = pstats.Stats("recon.prof").strip_dirs()      # after: python -m cProfile -o recon.prof recon.py
stats.sort_stats("cumulative").print_stats(10)       # the first 10 rows
stats.print_callers("close_enough")                  # who calls it, and how often?
```

`strip_dirs` shortens the file paths. `print_callers` answers the "who called this library function?" question. `python -m pstats recon.prof` opens the same data interactively: type `sort cumtime`, then `stats 20`.

**Profile one part of a program**, for example a single request handler in a test, with the context manager:

```python
import cProfile
import pstats


def handle_request(payload: list[int]) -> int:
    return sum(sorted(payload))


with cProfile.Profile() as profile:
    handle_request(list(range(100_000, 0, -1)))
pstats.Stats(profile).sort_stats("cumulative").print_stats(5)
```

⚠️ **cProfile measures wall time.** If the function waits for the database, that wait appears as `tottime` of a socket or driver function such as `{method 'recv' of 'socket' objects}`. This is useful for a synchronous script. In `asyncio` code it is confusing, because a coroutine that is suspended at an `await` returns to the event loop, so its waiting time does not show up under its name.

### 2.4 The distortion of `cProfile`, measured

Each call and return costs the profiler a fraction of a microsecond. For a function that runs 10 ms, this is invisible. For one that runs 50 ns, the profiler costs more than the function. This program does the same calculation with and without a function call:

```python
import cProfile
import time
from collections.abc import Callable


def fee(cents: int) -> int:
    return cents * 29 // 1000 + 30


def with_calls(n: int) -> int:
    total = 0
    for cents in range(n):
        total += fee(cents)
    return total


def inlined(n: int) -> int:
    total = 0
    for cents in range(n):
        total += cents * 29 // 1000 + 30
    return total


def seconds(fn: Callable[[int], int], n: int) -> float:
    started = time.perf_counter()
    fn(n)
    return time.perf_counter() - started


for fn in (with_calls, inlined):
    plain = seconds(fn, 3_000_000)
    with cProfile.Profile():
        traced = seconds(fn, 3_000_000)
    print(f"{fn.__name__:<10} plain={plain:.2f} s  under cProfile={traced:.2f} s  x{traced / plain:.1f}")
```

```text
with_calls plain=0.23 s  under cProfile=0.52 s  x2.3
inlined    plain=0.15 s  under cProfile=0.19 s  x1.3
```

In reality the version with calls is 1.5× slower. Under the profiler it looks 2.7× slower. So use `cProfile` to find the hotspot, then measure the improvement **without** it.

The profile also has a blind spot: it reports functions, not loops or lines. If the comparison in `match` were written directly in the inner loop instead of in `close_enough`, you would see one row, `match`, with one call and a large `tottime`, and no nine million of anything. A high `tottime` with `ncalls` of 1 means "the work is in the body: look for loops".

### 2.5 A sampling profiler in thirty lines

You can build a small sampling profiler with the standard library, and it removes the mystery from `py-spy`. `sys._current_frames()` returns, for each thread, the **frame** it is executing. A frame is the interpreter's record of one running function call, and `f_back` points to the frame of the caller. Save this as `mini_sampler.py` next to `recon.py`:

```python
import sys
import threading
from collections import Counter
from collections.abc import Callable


def sample(target: Callable[[], object], hz: int = 200) -> Counter[str]:
    """Run target() while another thread photographs its call stack hz times per second."""
    stacks: Counter[str] = Counter()
    main_id = threading.get_ident()
    done = threading.Event()

    def photographer() -> None:
        while not done.wait(1 / hz):
            frame = sys._current_frames()[main_id]        # what is the main thread running now?
            names: list[str] = []
            while frame is not None:                      # walk from the running function to its callers
                names.append(frame.f_code.co_name)
                frame = frame.f_back
            stacks[";".join(reversed(names))] += 1

    thread = threading.Thread(target=photographer)
    thread.start()
    try:
        target()
    finally:
        done.set()
        thread.join()
    return stacks


def report(label: str, stacks: Counter[str]) -> None:
    print(f"{label}: {sum(stacks.values())} samples")
    for stack, count in stacks.most_common(12):
        print(f"{count:>4}  {stack}")


if __name__ == "__main__":
    import recon

    sys.setswitchinterval(0.0005)                         # let the photographer get the GIL quickly
    report("whole program", sample(recon.main))
```

```text
5000 bank lines, 3992 matched, 1008 unmatched
whole program: 150 samples
  75  <module>;sample;main;match;close_enough
  70  <module>;sample;main;match
   2  <module>;sample;main;load;<listcomp>;parse_day;_strptime_datetime;_strptime
   2  <module>;sample;main;load;<listcomp>
   1  <module>;sample;main;load;<listcomp>;parse_day;_strptime_datetime;_strptime;_getlang
```

Each line is one distinct stack, from the outermost function to the running one, with the number of times it was photographed. This format is called **collapsed stacks**, and most flame graph tools read it. The function at the end was running (its "own" time). All functions in the line were on the stack (their cumulative time). So `match` is on the stack in 145 of 150 samples, 97 %, and 75 of them were inside `close_enough`. The conclusion is the same as with `cProfile`, and the code of `recon.py` was not changed.

**How accurate is that?** It is an opinion poll: with few samples the error is large. For a share `q` measured with `n` samples, the 95 % margin is about `2 × √(q × (1 − q) / n)`. For 50 % and 150 samples that is ±8 points; with 10,000 samples it is ±1 point. Enough samples matter more than a high frequency.

This toy has a weakness: the photographer is a thread in the same process, so it needs the GIL and can take a picture only when the main thread gives it up. That happens at certain points in the bytecode, which favours some functions. Real sampling profilers run in a **separate process** and read the memory of the target from outside.

### 2.6 Flame graphs

A long list of stacks is hard to read, so tools draw it. A **flame graph** puts one box for each function in the stack, callers below and callees above, with a width proportional to the number of samples. Here is `load` on 100,000 rows, sampled with `sample(lambda: recon.load("bank.csv"), hz=400)`, 96 samples, redrawn as text with 1 character for 1.5 samples (`__next__` is the method of the CSV reader that delivers the next row):

```text
[###]  <- _getlang and the functions it calls, 8 samples (8 %)
[_strptime  41 (43 %) ....]
[_strptime_datetime  53 (55 %) ...]
[parse_day  54 (56 %) .............][__next__ 29 (30%)]
[<listcomp>  95 (99 %) .......................................]
[load  95 (99 %) .............................................]
```

How to read it:

- **The width is the share of samples, so the share of time.** The y-axis is the call stack: each box was called by the box below it.
- **The x-axis is not a timeline.** Equal stacks are merged and usually sorted by name. `parse_day` on the left of `__next__` does not mean it ran first: the two alternate 100,000 times.
- **Look at the top edge.** Where a box has nothing above it, that function was itself running. A **wide plateau at the top** is where the time is spent. Here the edge of `_strptime` that is not covered by `_getlang` is 33 samples, about a third of the time.
- **A wide box that is covered** by other boxes, such as `load`, only passes the time on to the functions it calls.
- **A tall narrow tower** is deep but cheap. Ignore it.

Ask of the picture: "which wide box surprises me?" Here, 56 % of loading a CSV file goes into parsing dates of the form `2026-11-05`. That is suspicious, and §4 uses it.

Some tools draw the root at the top and let the stacks grow downwards (an "icicle" graph). Then the plateaus are at the bottom edge. Check where `<module>` is before you read.

### 2.7 `py-spy` — sampling profiler for real processes

`py-spy` is a program written in Rust that samples a running Python process from outside. It finds the interpreter's data structures in the memory of the target and reads the stack of each thread, by default 100 times per second. The target needs **no code change and no restart**, and the overhead is low. That makes it the tool for a production process.

Install it with `uv tool install py-spy`. It has three commands. `4242` stands for the **PID**, the process ID, which you find with `ps aux | grep python`:

```bash
py-spy top --pid 4242                              # live table of functions, like the Unix command top
py-spy record -o profile.svg -d 30 --pid 4242      # sample for 30 seconds, write a flame graph
py-spy dump --pid 4242                             # one snapshot of every thread's stack
py-spy record -o profile.svg -- python recon.py    # start a program and profile it
```

`record` writes an SVG image that you open in a browser: hover over a box to see the numbers, click to zoom in.

**`dump` answers "where is it stuck?"** An illustrative example from a web worker that does not respond:

```text
Process 4242: python -m gunicorn app.wsgi --threads 4
Python v3.14.2 (/usr/local/bin/python3.14)

Thread 4242 (idle): "MainThread"
    wait (threading.py:373)
    ...
Thread 4251 (idle): "ThreadPoolExecutor-0_0"
    recv_into (socket.py:719)
    getresponse (http/client.py:1430)
    fetch_rate (rates/client.py:31)
    create_payment (payments/views.py:88)
```

Read a stack here from the top: the first line is the running function, its caller is below. Thread 4251 is waiting for bytes from a socket, inside an HTTP call to a rate service made by `create_payment`. If three dumps a few seconds apart show all worker threads on the same line, you have found the cause of the outage: a slow remote service and a missing timeout.

The options that change what you see:

| Option | Effect |
|---|---|
| (none) | threads that are asleep or waiting are left out, so the picture is close to CPU time |
| `--idle` | include waiting threads: the picture becomes wall time |
| `--gil` | only samples in which the thread holds the GIL: which code keeps the other threads out? |
| `--native` | include functions of C extensions |
| `--subprocesses` | also follow child processes, for example gunicorn workers |
| `--nonblocking` | don't pause the target while reading its stack. By default each sample stops it very briefly to get a consistent picture |

⚠️ **Permissions.** Reading another process's memory is a debugging right, so operating systems restrict it. On Linux you usually need root to attach to an existing process. In a container you also need the capability `SYS_PTRACE`, which Docker and Kubernetes do not grant by default. (A **capability** is a single piece of root's power that can be granted separately.) With Docker: `--cap-add SYS_PTRACE`. In Kubernetes, add it under `securityContext.capabilities.add`, or start a temporary debugging container next to the running one with `kubectl debug --profile=general --target=<container>`, which avoids restarting the pod. On macOS you always need `sudo`.

`scalene` is another sampling profiler. It reports per line and separates time in Python, time in native code and memory. It is useful when you want to know whether a NumPy-heavy function spends its time in C or in Python.

### 2.8 `profiling.sampling` — the one in the standard library

Python 3.15 added a package called **`profiling`** (PEP 799, where PEP means Python Enhancement Proposal, the design document for a change to Python). It has two modules:

- **`profiling.tracing`** is the new home of `cProfile`. `import cProfile` and `python -m cProfile` continue to work as an alias. The old pure-Python module `profile` is deprecated and will be removed in 3.17.
- **`profiling.sampling`**, nicknamed **Tachyon**, is a new sampling profiler that works like `py-spy`: from outside, without changing the target.

```bash
python -m profiling.sampling run recon.py                                 # table in the terminal
python -m profiling.sampling run --flamegraph -o profile.html recon.py    # interactive flame graph
python -m profiling.sampling attach --flamegraph -d 30 -o profile.html 4242
python -m profiling.sampling dump 4242                                    # one snapshot
python -m profiling.sampling run --live recon.py                          # live view, q to quit
```

The default output is a table. This excerpt is illustrative:

```text
Profile Stats (Mode: wall):
     nsamples  sample%    tottime (ms)  cumul%   cumtime (ms)  filename:lineno(function)
      610/940     61.0%       610.00     94.0%       940.00    recon.py:47(match)
      330/330     33.0%       330.00     33.0%       330.00    recon.py:43(close_enough)
```

`nsamples` is `direct/cumulative`: `match` was running in 610 samples and was somewhere on the stack in 940. At the default rate of 1,000 samples per second, one sample stands for 1 ms, and that is how the time columns are computed. They are estimates, not measurements.

What to remember:

- **`--mode`** chooses what a sample means: `wall` (default, waiting included), `cpu`, `gil` (only while holding the GIL) or `exception`. A function that is wide in `wall` and absent in `cpu` is waiting. Note the opposite defaults: `py-spy` hides idle threads, Tachyon shows them.
- Only the **main thread** is sampled unless you pass `-a`. For a threaded web server that is the difference between a useful profile and an empty one.
- **`--async-aware`** rebuilds the stack across `await`. By default it shows only the running task; add `--async-mode=all` to see also the waiting tasks and what they wait for.
- The profiler and the target must run the **same minor version** of Python (3.15 with 3.15). One `py-spy` release supports many Python versions, so it remains the tool for older services. The opposite limit: it must know the internals of each version, so a brand-new Python may need a newer `py-spy`.
- The permission rules are the same as for `py-spy`.

One sentence about it in an interview shows that you are current: "since 3.15 there's a sampling profiler in the standard library, `profiling.sampling`, so I can attach to a live process without installing anything."

### 2.9 `line_profiler` — which line inside the hot function

A function profiler stops at the function. If `reconcile` has 60 lines and a large `tottime`, `line_profiler` measures each line. It is a third-party package (`uv add --dev line_profiler`). Mark the function and run the program through its command `kernprof`:

```python
from line_profiler import profile


@profile
def reconcile(bank: list[str], ledger: list[str]) -> int:
    matched = 0
    for reference in bank:
        if reference in ledger:
            matched += 1
    return matched


if __name__ == "__main__":
    refs = [f"INV-{i:06d}" for i in range(3_000)]
    print(reconcile(refs, refs))
```

```bash
uv run kernprof -l -v reconcile.py    # -l: line by line, -v: print the result at the end
```

Illustrative output:

```text
Line #      Hits         Time  Per Hit   % Time  Line Contents
==============================================================
     4                                           @profile
     5                                           def reconcile(bank: list[str], ledger: list[str]) -> int:
     6         1          0.4      0.4      0.0      matched = 0
     7      3001        310.2      0.1      0.3      for reference in bank:
     8      3000     101480.6     33.8     99.4          if reference in ledger:
     9      3000        290.8      0.1      0.3              matched += 1
    10         1          0.2      0.2      0.0      return matched
```

`Hits` is how often the line ran, `Time` is the total in microseconds (the header of the output names the unit), and `% Time` is the share within the function. Line 8 has 99.4 %: `in` on a list scans it from the start each time.

Use it only **after** another profiler has told you which function. It slows the marked function a lot, and marking everything gives you a wall of numbers.

### 2.10 Memory: `tracemalloc` and `memray`

Time profilers don't explain a process that grows from 200 MB to 2 GB. `tracemalloc`, from the standard library, records for each block allocated by Python the source line that asked for it. A **snapshot** is a copy of that record. The difference between two snapshots shows what was allocated in between and is still alive:

```python
import gc
import tracemalloc

seen_payloads: dict[int, dict[str, object]] = {}          # module level: lives as long as the process


def handle(request_id: int) -> int:
    payload: dict[str, object] = {"id": request_id, "lines": list(range(50))}
    seen_payloads[request_id] = payload                   # "for debugging", never removed
    return len(payload)


tracemalloc.start()
for i in range(1_000):                                    # warm-up: imports, caches
    handle(i)
gc.collect()
before = tracemalloc.take_snapshot()
for i in range(1_000, 11_000):
    handle(i)
gc.collect()
after = tracemalloc.take_snapshot()

for stat in after.compare_to(before, "lineno")[:3]:
    print(stat)
current, peak = tracemalloc.get_traced_memory()
print(f"current={current / 1_048_576:.1f} MiB  peak={peak / 1_048_576:.1f} MiB")
```

```text
memdiff.py:8: size=7390 KiB (+6719 KiB), count=43994 (+40000), average=172 B
memdiff.py:9: size=576 KiB (+540 KiB), count=2 (+0), average=288 KiB
memdiff.py:18: size=273 KiB (+273 KiB), count=10000 (+10000), average=28 B
current=8.1 MiB  peak=8.3 MiB
```

Read the first line: memory allocated on line 8 (the `payload` dictionary and its list) and still alive is 7,390 KiB, which is 6,719 KiB more than at the first snapshot. The count grew by 40,000 blocks for 10,000 requests: exactly 4 per request. **A count that grows by a whole number per request is the signature of retention**: each request leaves something behind.

The tool names the line that *allocated* the memory, not the one that *keeps* it. Line 8 is innocent; line 9 stores the object in a global. Line 9 appears only with the 540 KiB by which the dictionary's own table grew. (Line 18 is the loop that creates the request numbers; they survive as keys.) So the next question is always "who holds a reference to these objects?".

`gc.collect()` before each snapshot removes unreachable cycles, so that you don't confuse garbage that has not been collected yet with a leak. The warm-up loop does the same for caches that are filled once.

`tracemalloc` slows the program noticeably and sees only memory requested through Python's allocator. **`memray`** also records allocations made by C extensions such as NumPy, draws flame graphs of memory, and can attach to a running process:

```bash
uv run memray run -o recon.bin recon.py     # record every allocation in a file
uv run memray flamegraph recon.bin          # write an HTML flame graph: width = bytes at the peak
```

The interview answer on leaks is in `week2_python/05_internals_memory.md` §2, and a complete leak hunt with the usual culprits in §3.10 of the same chapter.

### 2.11 The section in one minute

`timeit` compares two small statements: loop many times, take the best. `cProfile` traces every call: exact counts, `tottime` is the function's own time, `cumtime` includes callees; it exaggerates many small calls, so it is for finding, not for measuring. Sampling profilers look at the stack from outside at intervals: `py-spy` for many Python versions, `profiling.sampling` in the standard library since 3.15. They need no restart, only the right to read the process's memory (`SYS_PTRACE` in a container). In a flame graph width is time, the x-axis is not a timeline, and you look for wide plateaus at the top edge. `line_profiler` gives you the line inside the hot function. For memory, compare two `tracemalloc` snapshots, or use `memray` when C extensions are involved.

---

## 3. The optimisation ladder — biggest wins first

### 3.1 The ladder

You know where the time goes. These are the possible fixes, ordered by typical gain and by how little they complicate the code. Start at the top and go down only when a rung does not apply.

| # | Fix | Typical gain | Example |
|---|---|---|---|
| 1 | **Do less I/O** — batch, eliminate N+1, cache | 10–1000× | 500 queries → 2 with `selectinload`; 10 000 single INSERTs → one `COPY` or `executemany` in batches |
| 2 | **Better algorithm / data structure** | 10–1000× | list membership in a loop → `set` (O(n²) → O(n)); nested-loop matching → dict index (P6.1) |
| 3 | **Don't repeat work** | 2–100× | hoist invariant work out of loops; `functools.cache` for pure functions; precompile regexes |
| 4 | **Let C do the loop** | 2–20× | built-ins (`sum`, `sorted`, `min`, `str.join`, `collections.Counter`), comprehensions over manual `append` loops |
| 5 | **Vectorise** | 10–100× on numeric data | NumPy/pandas/polars operate on whole arrays in C |
| 6 | **Concurrency** | ≈ N× for waiting | threads/asyncio for I/O, processes (or the free-threaded build) for CPU (Days 8–9) |
| 7 | **Compile the hot path** | 2–50× | Cython, mypyc, Rust via PyO3, or run on PyPy |

The gains are orders of magnitude, not promises. Some of them, measured:

| Before | After | Factor |
|---|---|---|
| 2,000 `INSERT`s, one commit each (SQLite on disk): 7.8 s | one `executemany`, one commit: 9 ms | about 900× |
| 100,000 × `list.pop(0)`: 827 ms | `deque.popleft()`: 2.6 ms | about 320× |
| sum of 1,000,000 integers in a `for` loop: 16 ms | `sum(xs)`: 2.2 ms | about 8× |
| fee formula on 1,000,000 integers, comprehension: 30 ms | the same formula on a NumPy array: 1.9 ms | about 16× |

### 3.2 The rungs, one by one

**1. Do less I/O.** A database call inside one data centre costs roughly 0.5 to 1 ms for the network, which is as much as tens of thousands of simple Python operations. So the number of round trips matters more than the code around them. In SQLAlchemy, `selectinload(Order.lines)` tells the ORM to fetch the lines of *all* loaded orders in one extra query, which turns N+1 queries into 2. `executemany` sends many rows for one statement, and `COPY` is PostgreSQL's bulk-load command, the fastest way to insert many rows. In the table above, almost the whole 7.8 s went into commits: each commit waits until the data is safely on disk, about 4 ms here, and 2,000 × 4 ms ≈ 8 s. A **cache** avoids the call completely, at the price of possibly old data.

**2. Better algorithm or data structure.** This is the only rung whose gain *grows* with the input. Replacing O(n²) with O(n) gives 100× at one size and 1,000× at ten times that size. The pattern to recognise: a loop that *searches* inside another loop. Build a dictionary or set once, then look up. §4 does it.

**3. Don't repeat work.** Move everything that gives the same result in each iteration out of the loop: this is called *hoisting*. `@functools.cache` stores the result of a function for each argument. Use it only for **pure** functions (same arguments, same result, no side effects), and use `lru_cache(maxsize=…)` when the number of different arguments has no limit; otherwise the cache is a memory leak. `re.compile` once at module level avoids a lookup in the regex cache for each call.

**4. Let C do the loop.** In a Python `for` loop, the interpreter executes several bytecode instructions per element. `sum(xs)` runs the loop inside a compiled C function and saves most of that. The complexity stays O(n); the constant gets smaller.

**5. Vectorise.** A Python list holds pointers to separate integer objects. A NumPy array holds the raw numbers side by side in one block of memory, and `arr * 29 // 1000 + 30` runs one C loop per operation over that block. This works for numeric work on whole columns. Converting between lists and arrays costs time, so it doesn't pay for a few hundred elements. ⚠️ NumPy's `int64` overflows silently, unlike Python's `int`; be careful when you use it for money.

**6. Concurrency.** Ten HTTP calls of 100 ms take 1 s one after another and about 100 ms at the same time. For waiting, use threads or `asyncio`. For computing, threads don't help in the default build because of the GIL, so use processes. This rung is low on the ladder because it does not reduce the work and it adds failure modes. If the ten calls could be one batch call, rung 1 is better.

**7. Compile the hot path.** Cython compiles a Python-like language to C. mypyc compiles type-annotated Python. PyO3 is a Rust library for writing Python extension modules. PyPy is a different interpreter with a mature **JIT** (just-in-time compiler: it translates hot code to machine code while the program runs). All of them add a build step or limit which libraries you can use, so you use them for a small, stable, numeric core and only after the other rungs.

**Always measure the before and after with the same input** — and stop when it's fast enough for the requirement. Optimisation has a maintenance cost: the next reader must understand the faster version.

### 3.3 Python-specific facts that show up in profiles

- `x in list` is O(n); `x in set`/`dict` is O(1) on average.
- `list.insert(0, x)` and `list.pop(0)` are O(n), because all other elements move by one position — use `collections.deque`.
- **Building a string with `+=` in a loop can be quadratic** — collect pieces in a list and `"".join(pieces)`. Strings are immutable, so `s += piece` in principle copies everything so far. CPython has a shortcut: when `s` is a *local variable* and nothing else refers to the string, it extends it in place. Measured for 400,000 pieces: local `s += …` 12 ms, `"".join` 7 ms, but `self.s += …` on an attribute **8,300 ms**, because the shortcut does not apply there. With half as many pieces the attribute version took 2,035 ms: double the input, four times the time. `join` is fast in every case.
- Function calls and attribute lookups have a real cost in tight loops (a call costs tens of nanoseconds); local variables are faster than globals. This matters only inside loops that run millions of times. Since 3.11 the interpreter replaces frequently executed instructions with versions specialised for the types it sees, which has narrowed the gap.
- A `try` block costs almost nothing when no exception is raised. Raising and catching is several times slower: 100,000 dictionary lookups took 1.9 ms when the key existed and 8.8 ms when each raised `KeyError`. That is fine for the rare case and wasteful for the normal path.
- Logging calls that format strings eagerly (`log.debug(f"…{big_obj}")`) do the formatting even when DEBUG is off — use `log.debug("… %s", big_obj)`, which formats only if the message is written. For 1,000 disabled calls with a list of 1,000 numbers: 23 ms against 0.1 ms.
- `copy.deepcopy`, `json.dumps` of large objects, `datetime.strptime`, and Pydantic validation of large payloads are frequent surprise hotspots.

### 3.4 The section in one minute

First remove I/O: batch, eliminate N+1, cache. Then the algorithm: a search inside a loop becomes a dictionary or set. Then don't repeat work, let built-ins do the loop in C, vectorise numeric data. Concurrency hides waiting and does not reduce work. Compiled code comes last. Only the algorithm rung gets better as the data grows. Measure before and after with the same input and stop at the requirement.

---

## 4. Worked example

The reconciliation from §2.3 runs every night. With 5,000 bank lines it takes under a second. The customer has grown to 20,000 lines, and the step now takes 15 seconds. The requirement: 100,000 lines in under 2 seconds.

### 4.1 Reproduce and classify

```bash
python recon.py sample 20000
time python recon.py
```

The script prints `15.29 s`, and `user` in the output of `time` is almost equal to `real`. So it is computing, not waiting: a CPU profiler is the right tool.

Before that, compare sizes. 5,000 lines took 0.94 s and 20,000 took 15.29 s: four times the input, 16 times the time. `4² = 16`, so the growth is **quadratic**. At 100,000 lines (another factor of 5) it would need about `15.29 × 25 = 382 s`, more than six minutes. No constant-factor improvement of 2× or 5× can reach 2 seconds.

### 4.2 Profile

The profile from §2.3, on 5,000 lines so that you don't wait:

```text
$ python -m cProfile -s tottime recon.py
         9405187 function calls (9405010 primitive calls) in 1.986 seconds

   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
        1    1.240    1.240    1.881    1.881 recon.py:47(match)
  9041550    0.641    0.000    0.641    0.000 recon.py:43(close_enough)
    10000    0.035    0.000    0.062    0.000 _strptime.py:309(_strptime)
```

Reading it: 1.88 of 1.99 seconds, 95 %, are `match` and the function it calls. `close_enough` ran 9 million times for 5,000 bank lines, about 1,800 comparisons per line. This is a nested loop comparing each bank line with a large part of the ledger. The fix is the algorithm (rung 2), not micro-tuning: writing `close_enough` in Rust would leave the 9 million comparisons.

### 4.3 First fix: an index

Two entries can only match if amount **and** reference are equal. A dictionary with the key `(cents, reference)` gives the few candidates directly, and only the date is left to compare. Copy `recon.py` to `recon2.py`, add `from collections import defaultdict`, and replace `match`:

```python
def match(bank: list[Entry], ledger: list[Entry]) -> list[tuple[int, int]]:
    candidates: defaultdict[tuple[int, str], list[int]] = defaultdict(list)
    for j, entry in enumerate(ledger):
        candidates[entry.cents, entry.reference].append(j)      # positions, in ledger order

    pairs: list[tuple[int, int]] = []
    for i, line in enumerate(bank):
        free = candidates.get((line.cents, line.reference), [])
        for j in free:
            if abs((line.day - ledger[j].day).days) <= 1:
                free.remove(j)                                  # each ledger entry matches once
                pairs.append((i, j))
                break
    return pairs
```

The first loop visits each ledger entry once. The second visits each bank line once and looks at its candidates only. So the work is O(n + m) for `n` bank lines and `m` ledger entries, as long as few entries share the same key. If all entries had the same amount and reference, the inner loop would be quadratic again: know your data.

**Check the result, not only the time.** A fast wrong answer is worse than a slow right one:

```python
import recon
import recon2

bank, ledger = recon.load("bank.csv"), recon.load("ledger.csv")
assert recon.match(bank, ledger) == recon2.match(bank, ledger)
```

20,000 lines now take 0.16 s, and 100,000 lines take 0.90 s. The requirement is met, so you could stop here.

### 4.4 Profile again: the next hotspot

If the target were 0.5 s, you would go around the loop once more. The new profile, with 100,000 lines (the rows that matter):

```text
         7271928 function calls (7271751 primitive calls) in 2.235 seconds

   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
   200000    0.701    0.000    1.248    0.000 _strptime.py:309(_strptime)
   200002    0.199    0.000    0.332    0.000 csv.py:107(__next__)
        1    0.131    0.131    0.197    0.197 recon2.py:48(match)
   200000    0.063    0.000    1.474    0.000 recon2.py:32(parse_day)
```

`match` has fallen to 9 % of the time. Now `parse_day` leads with a `cumtime` of 1.47 of 2.24 s, about two thirds. The flame graph in §2.6 showed the same box. `strptime` interprets the format string and looks up the language settings on each call, because it can parse any format. Our dates always have the ISO format, and for that there is a specialised function written in C:

```python
from datetime import date


def parse_day(text: str) -> date:
    return date.fromisoformat(text)
```

This is rung 4. The result:

| Bank lines | Original | Dict index | + `fromisoformat` |
|---|---|---|---|
| 5,000 | 0.94 s | — | — |
| 20,000 | 15.29 s | 0.16 s | 0.07 s |
| 100,000 | about 380 s (calculated) | 0.90 s | 0.40 s |

### 4.5 What to conclude

- The first fix gave 96× at 20,000 lines and would give over 400× at 100,000. The second gave about 2× at every size. **An algorithm fix grows with the data; a constant-factor fix does not.**
- The order matters. If you had replaced `strptime` first, 5,000 lines would have gone from 0.94 s to about 0.9 s, and you might have decided that Python is too slow.
- After the second fix the profile is flat: reading CSV rows, building tuples, matching, each with a moderate share. A **flat profile** without a dominating function means that the cheap wins are finished. Stop, or change the approach (for example, do the match as a join in the database).

---

## 5. Performance in production

### 5.1 Percentiles, not averages

Suppose 98 of 100 requests take 50 ms and 2 take 3,000 ms. The average is `(98 × 50 + 2 × 3000) / 100 = 109 ms`, a number that no user experienced and that looks acceptable. The **p99**, the value that 99 % of the requests stay below, is 3,000 ms and shows the problem. A p99 regression hides inside a stable mean. It also affects more users than it seems: a page that makes 20 calls hits at least one p99 case with probability `1 − 0.99²⁰ ≈ 18 %`. Tooling Day 11 covers how to record latencies as histograms.

### 5.2 Continuous profiling

Attaching `py-spy` helps while the problem is happening. **Continuous profiling** runs a low-frequency sampler on every instance all the time and stores the results with labels such as version and region. Grafana Pyroscope and Datadog's profiler are examples. The value is the comparison: put the flame graphs of yesterday's and today's version side by side, and the box that became wider is the regression.

### 5.3 Tracing: which hop is slow

A **trace** follows one request through all services. It consists of **spans**, each with a name, a start time and a duration: "HTTP request", inside it "SELECT orders", inside it "call to fraud service". **OpenTelemetry** is the open standard and set of libraries for producing them. Tracing answers *which hop is slow* across services and the database. Profiling answers *which code inside this process*. (This tracing has nothing to do with the "tracing profiler" of §2.1; the word is used for both.)

An N+1 problem is easy to see in a trace:

```text
GET /orders                       |==================================================| 412 ms
  SELECT orders ... LIMIT 100     |=|                                                  6 ms
  SELECT lines WHERE order_id=1      |=|                                               4 ms
  SELECT lines WHERE order_id=2        |=|                                             4 ms
  ... 98 more                             |==========================================|
```

No single query is slow, so the slow-query log is empty. The number of spans is the problem.

### 5.4 Load tests: where the latency bends

A service that answers in 50 ms for one user may need 5 s for 200 users. A **load test** sends requests at an increasing rate and records throughput and percentiles. Up to some point the latency stays flat; then it bends sharply upwards, because requests arrive faster than some resource can serve them and a queue forms. That resource is usually a pool, a lock or the database, not Python's speed. Exercise P9.1 in `practice/U09_operations.md` finds this point with `practice/harness/hammer.py`.

### 5.5 A runbook for "it's slow now"

1. Did something change? Compare the start time with deployments, configuration changes and traffic.
2. Look at the percentiles per endpoint: one endpoint or all? One instance or all?
3. Check CPU, pool wait time and database load. Classify with the table in §1.3.
4. Low CPU: open a slow trace, then `pg_stat_statements`, then `py-spy dump` on a stuck worker.
5. High CPU: `py-spy record -d 30` on one instance and read the flame graph.
6. If users are affected and the cause is a deployment, **roll back first** and investigate with the saved profile.

---

## 6. 🎯 Interview answer

**Q: "An endpoint got slow. How do you find and fix the problem?"**

> "First I find out what kind of slow it is. If CPU is low, it's waiting — so I look at traces and the database first: N+1 queries, a missing index, a slow downstream call, or a pool that's exhausted. That's the most common case in web services.
>
> If it's CPU in Python, I profile instead of guessing: `py-spy` against the running process if it's in production, since it needs no code change; `cProfile` locally to rank functions by cumulative and own time; then `line_profiler` on the hot function. Typically one function dominates.
>
> Then I fix from the top of the ladder: less I/O first, then a better algorithm or data structure — a nested loop becoming a dict lookup is the classic — then avoiding repeated work, then pushing loops into C via built-ins or NumPy, and only then concurrency or compiled code. I measure before and after on the same input and stop when we meet the requirement."

*Follow-up: "Why not just use cProfile in production?"*

> "It has to run inside the process and it slows every function call, and it needs a code change or a restart. A sampling profiler reads the stack from outside, so the service keeps its speed. The cost is that I get shares of time and not exact call counts."

*Follow-up: "The flame graph is flat. What now?"*

> "Then no single function is worth optimising, and more micro-fixes won't reach the target. I question the design: can I do less work, cache a result, move the work to the database or to a background job, or add instances? If the load can be spread, more instances may be cheaper than engineering time."

---

## 7. Drill

Allow about 90 minutes for all four. You need `recon.py` from §2.3 for comparison, Python 3.12 or newer, and `uv`. Commands start in the root of this repo.

1. Profile `practice/harness/katas` brute-force `recon_match` on n = 2 000 with `cProfile`; identify the hotspot from `tottime` and `ncalls`; write the dict-index version and compare with `bench.py`.
2. Run a script with a deliberate `time.sleep` in one function and a CPU loop in another under `py-spy record`; read the flame graph and explain why the sleep is invisible unless you pass `--idle`.
3. Use `line_profiler` on a function that builds a string with `+=` in a loop; switch to `"".join` and compare.
4. Measure `x in list` vs `x in set` with `timeit` at 10³, 10⁵, 10⁶ elements.

<details markdown="1">
<summary><strong>Solution 1: profile, fix, compare</strong></summary>

The kata file defines `brute(bank, ledger)` and `gen(rng, n)`, which creates test data. Its rows are `(day_number, cents, reference)`. `bench.py` needs a file with a function `make(n, rng)` and the candidates. Save this as `recon_bench.py` in the root of the repo:

```python
import random
from collections import defaultdict

from practice.harness.katas.recon_match import brute, gen

Row = tuple[int, int, str]


def make(n: int, rng: random.Random) -> tuple[list[Row], list[Row]]:
    return gen(rng, n)                      # a tuple: bench.py passes it as two arguments


def indexed(bank: list[Row], ledger: list[Row]) -> list[tuple[int, int]]:
    free: defaultdict[tuple[int, str], list[int]] = defaultdict(list)
    for j, (_, cents, ref) in enumerate(ledger):
        free[cents, ref].append(j)
    out: list[tuple[int, int]] = []
    for i, (day, cents, ref) in enumerate(bank):
        candidates = free.get((cents, ref), [])
        for j in candidates:
            if abs(day - ledger[j][0]) <= 1:
                candidates.remove(j)
                out.append((i, j))
                break
    return out


if __name__ == "__main__":
    import cProfile

    bank, ledger = gen(random.Random(1), 2_000)
    assert brute(bank, ledger) == indexed(bank, ledger)
    cProfile.run("brute(bank, ledger)", sort="tottime")
```

`python recon_bench.py` prints:

```text
         4821 function calls in 0.137 seconds

   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
        1    0.136    0.136    0.137    0.137 recon_match.py:15(brute)
     2195    0.000    0.000    0.000    0.000 {built-in method builtins.abs}
     1311    0.000    0.000    0.000    0.000 {method 'add' of 'set' objects}
```

This time `ncalls` does not show the nested loop. `abs` is called only 2,195 times, because `and` stops at the first false condition and most pairs already differ in the amount. The evidence is `brute` with **one** call and 99 % of the time as its own `tottime`: the cost is in its body, so read the loops. Now compare the growth:

```bash
PYTHONPATH=. python practice/harness/bench.py recon_bench.py -f brute -f indexed --sizes 1e3,2e3,4e3,8e3
```

```text
n      brute      ×prev  indexed   ×prev
-----  ---------  -----  --------  -----
1,000   21.75 ms         322.8 µs
2,000   88.28 ms   4.1×  677.3 µs   2.1×
4,000  370.90 ms   4.2×   1.41 ms   2.1×
8,000     1.47 s   4.0×   3.07 ms   2.2×

               brute: time ∝ n^2.03   ≈ quadratic
             indexed: time ∝ n^1.08   ≈ n log n
```

Doubling the input multiplies the brute force by 4 and the index version by 2. (`bench.py` guesses the label from the exponent; 1.08 is linear with some noise.) If you get `ModuleNotFoundError: practice`, you are not in the root of the repo or `PYTHONPATH=.` is missing. Delete `recon_bench.py` afterwards.

</details>

<details markdown="1">
<summary><strong>Solution 2: the invisible sleep</strong></summary>

Save as `idle.py` in an empty folder:

```python
import time


def call_bank() -> None:
    time.sleep(2)                                   # waiting for a remote system


def compute_fees() -> int:
    return sum(c * 29 // 1000 + 30 for c in range(12_000_000))


for _ in range(5):
    call_bank()
    compute_fees()
```

```bash
uv tool install py-spy
py-spy record -o cpu.svg -- python idle.py              # on macOS: sudo py-spy ...
py-spy record --idle -o wall.svg -- python idle.py
```

Open both files in a browser. In `cpu.svg`, `compute_fees` and its generator expression fill almost the whole width, and `call_bank` is missing or very narrow. In `wall.svg`, `call_bank` is the widest box: the program sleeps for 10 seconds (5 × 2) and computes for only a few.

The reason: `py-spy` asks the operating system whether the thread is running. A thread in `sleep` is not on a CPU, so by default its samples are dropped. The program is not cheaper, you only see CPU time. For "why is this endpoint slow?" the waiting is usually the answer, so use `--idle` (or `dump`). For "why is the CPU at 100 %?" the default is right.

If `py-spy` says that it does not support your Python version, update it or use an older Python for this drill. With Python 3.15 you can repeat it without installing anything: `python -m profiling.sampling run --mode=cpu idle.py` and then `--mode=wall`. On macOS, if `py-spy` reports a permission problem even with `sudo`, use a Python installed by `uv` or Homebrew: the system Python is protected against being read.

</details>

<details markdown="1">
<summary><strong>Solution 3: string building, line by line</strong></summary>

```python
import time

from line_profiler import profile


class Report:
    def __init__(self) -> None:
        self.text = ""


@profile
def build_with_plus(n: int) -> str:
    report = Report()
    for i in range(n):
        line = f"{i};paid\n"
        report.text += line
    return report.text


@profile
def build_with_join(n: int) -> str:
    lines: list[str] = []
    for i in range(n):
        line = f"{i};paid\n"
        lines.append(line)
    return "".join(lines)


if __name__ == "__main__":
    assert build_with_plus(50_000) == build_with_join(50_000)
    for n in (50_000, 100_000):
        for fn in (build_with_plus, build_with_join):
            started = time.perf_counter()
            fn(n)
            print(f"{fn.__name__:<16} n={n:>7,}  {time.perf_counter() - started:.3f} s")
```

Run `uv init --bare`, `uv add --dev line_profiler`, then `uv run kernprof -l -v strings.py`. In `build_with_plus` the line `report.text += line` takes almost all of the time, and its `Per Hit` value is much larger than that of the line above. In `build_with_join` the time is spread over the loop, and the `join` line is a small share.

Then look at the two sizes. Run it without the line profiler (`uv run python strings.py`; the decorator does nothing then) and compare. Twice the input should cost at least four times as much with `+=`, and about twice as much with `join`. In one run `+=` went from 0.41 s to 4.1 s, which is even worse than quadratic, probably because the string no longer fits in the processor's fast cache memory. `join` went from 0.004 s to 0.009 s. If you use a local variable instead of `report.text`, the difference almost disappears, because of the CPython shortcut described in §3.3. Don't rely on it: it stops working as soon as somebody stores the string in an attribute.

</details>

<details markdown="1">
<summary><strong>Solution 4: list against set</strong></summary>

```bash
for n in 1_000 100_000 1_000_000; do
  python -m timeit -s "xs = list(range($n))" "$n - 1 in xs"
  python -m timeit -s "s = set(range($n))" "$n - 1 in s"
done
```

The shell replaces `$n` with each number. Results, one line per command:

| n | list | set |
|---|---|---|
| 1,000 | 3.95 µs | 16.5 ns |
| 100,000 | 410 µs | 16.3 ns |
| 1,000,000 | 4,130 µs | 16.2 ns |

The list time grows with `n`, about 4 ns per element. The set time does not change. The ratio is therefore not a property of the two types: it is 240× at a thousand elements and 250,000× at a million. Building the set costs O(n) once, so for a single lookup in a list you already have, `in` on the list is fine.

</details>

---

## 8. Self-check

1. Which question do you ask before opening a profiler, and why?
2. `tottime` vs `cumtime` — what does each tell you?
3. Why does `cProfile` exaggerate the cost of tiny functions?
4. What makes `py-spy` suitable for production, and what does it need in a container?
5. How do you read a flame graph — what does the width mean?
6. Order the optimisation ladder and give one example per rung.
7. Name three Python operations that are unexpectedly O(n).
8. A function takes 5 % of the request time and you make it 100× faster. How much faster is the request?
9. What is `profiling.sampling`, and how do its defaults differ from those of `py-spy`?
10. Two `tracemalloc` snapshots show +40,000 blocks on one line after 10,000 requests. What does that tell you, and what does it not tell you?
11. Doubling the input multiplies the time by four. What do you conclude, and which rung of the ladder applies?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** "Is it waiting or computing?" Compare CPU time with wall time. A CPU profiler shows nothing useful when the time goes to the database, a remote call, a lock or a pool, and in web services that is the most common case.

**2.** `tottime` is the time spent in the function's own body, without the functions it called: it finds the code doing the work. `cumtime` includes everything it called: it finds the expensive path from the top of the program.

**3.** It runs extra code at every call and return. That cost is about the same for each call, so it is invisible for a function that takes milliseconds and larger than the function itself when it takes 50 ns. In §2.4 a version with 3 million small calls became 2.3× slower and the version without calls 1.3×.

**4.** It runs as a separate process and reads the target's memory about 100 times per second, so there is no code change, no restart and little overhead. In a container it needs the `SYS_PTRACE` capability, because reading another process's memory is restricted.

**5.** Each box is a function, standing on the function that called it. The width is the share of samples in which it was on the stack, so its share of the time including callees. The horizontal position has no meaning in time. Look for wide plateaus at the top edge: functions that were themselves running.

**6.** Less I/O (one `selectinload` instead of N+1 queries); better algorithm (dictionary index instead of a nested loop); don't repeat work (`functools.cache`, hoisting); let C do the loop (`sum`, `"".join`); vectorise (NumPy); concurrency (`asyncio` for ten HTTP calls); compile (Cython, Rust).

**7.** Any three of: `x in list`; `list.insert(0, x)`; `list.pop(0)`; `list.remove(x)`; slicing `xs[1:]`, which copies; `self.text += piece`, which copies the whole string.

**8.** About 5 %. The new time is `0.95 + 0.05 / 100 = 0.9505` of the old one. This is Amdahl's law: the share limits the gain.

**9.** The sampling profiler in the standard library since Python 3.15, nicknamed Tachyon. It can run a script, attach to a PID, or dump the stack once. By default it measures wall time, including waiting, and only the main thread; `-a` adds the other threads. `py-spy` looks at all threads and leaves out the idle ones unless you pass `--idle`. Tachyon also needs the same minor Python version on both sides.

**10.** Each request leaves four blocks behind that were allocated on that line, so objects are being retained. It does not tell you who holds the references. Look for a global container, a cache without a limit, or a closure, for example with `gc.get_referrers()`.

**11.** The time grows as n², which usually means a loop inside a loop or an O(n) operation inside a loop. Rung 2: change the algorithm or the data structure. Constant-factor improvements only move the problem to a slightly larger input.

</details>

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
