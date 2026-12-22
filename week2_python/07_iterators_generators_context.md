# Day 13a — Iterators, Generators and Context Managers

> Two protocols you use every hour without naming them: **iteration** (`for`, comprehensions, `sum`, `zip`, unpacking) and **context management** (`with`). Interviewers ask about them because they reveal whether you understand Python's design (laziness, deterministic cleanup) or only its syntax. They are also the foundation of `asyncio`, because coroutines grew out of generators, and of memory-efficient data processing. The long-form reference is `python_metaclass_and_lazy_evaluation.md` (Parts 2 and 4). This session is self-contained: you can answer every question at the end without opening another file.
>
> **How to study it.** §1 and §2 in one sitting, §3 and §4 in another. Run every block, with Python 3.12 or newer. Times and memory figures come from a small Linux machine with Python 3.10, so expect similar ratios and different absolute numbers.

---

## 1. The iterator protocol

### 1.1 The problem: one loop, many kinds of source

You write `for payment in payments:`. The source might be a list in memory, a dictionary, a file of ten million lines, a database cursor, or an HTTP API that returns results in pages. These things have nothing in common internally. A list can jump to position 7; a file can only read forward; a paged API must make a network call from time to time.

Python could have required an index (`payments[0]`, `payments[1]`, …), but most of these sources have no cheap index. Instead it asks each source for one ability: *give me the next item, or tell me there are no more*. That small agreement is the **iterator protocol**. A **protocol** here means a set of methods with an agreed meaning. Any object that has the methods can take part, and it doesn't need to inherit from anything.

### 1.2 Two roles, two methods

| Role | Has | Meaning |
|---|---|---|
| **Iterable** | `__iter__()` returning an iterator | "You can loop over me": lists, dicts, files, ranges |
| **Iterator** | `__next__()` returning the next item or raising `StopIteration`, and `__iter__()` returning itself | "I remember where you are": single-use |

The built-in functions `iter(x)` and `next(it)` call these methods for you: `iter(x)` calls `x.__iter__()`, and `next(it)` calls `it.__next__()`. **`StopIteration`** is an ordinary exception class that Python reserves for one message: "there are no more items".

A book is a good comparison. The book is the iterable: ten people can read it. A bookmark is the iterator: it belongs to one reader and only moves forward.

### 1.3 What `for` really does

What `for x in items:` really does:

```python
items = ["auth", "capture"]

it = iter(items)              # calls items.__iter__()
while True:
    try:
        x = next(it)          # calls it.__next__()
    except StopIteration:
        break
    print(x)                  # the loop body
```

```text
auth
capture
```

Read it in order:

1. `iter(items)` asks the iterable for a **new** iterator, positioned before the first item.
2. Each `next(it)` returns one item and moves the position.
3. When nothing is left, the iterator raises `StopIteration`. The loop catches it and ends normally. You never see this exception in a `for` loop.

Everything else that consumes items uses the same two steps: `list(x)`, `sum(x)`, `max(x)`, `", ".join(x)`, `a, b = x`, `zip`, `in` on an object without `__contains__`, and every comprehension.

Why does an iterator also have `__iter__`, returning itself? Because then a `for` loop accepts both roles. `for x in some_list` and `for x in iter(some_list)` both work, and you can pass a half-consumed iterator to another loop that continues from there.

### 1.4 Writing the protocol by hand

Here is a client for a paged API. The calling code wants to loop over payments and must not care about pages. `fetch_page` stands in for the HTTP call.

```python
from collections.abc import Iterator

PAGES: dict[int, list[str]] = {1: ["pay_1", "pay_2"], 2: ["pay_3"], 3: []}


def fetch_page(number: int) -> list[str]:
    print(f"  GET /payments?page={number}")
    return list(PAGES[number])


class PaymentIterator:
    """The iterator: it owns the position."""

    def __init__(self) -> None:
        self._page = 1
        self._buffer: list[str] = []
        self._finished = False

    def __iter__(self) -> "PaymentIterator":
        return self

    def __next__(self) -> str:
        if not self._buffer and not self._finished:
            self._buffer = fetch_page(self._page)
            self._page += 1
            self._finished = not self._buffer      # an empty page means the end
        if not self._buffer:
            raise StopIteration
        return self._buffer.pop(0)


class PaymentList:
    """The iterable: it has no position, so it can be looped over many times."""

    def __iter__(self) -> Iterator[str]:
        return PaymentIterator()


for payment in PaymentList():
    print(payment)
```

```text
  GET /payments?page=1
pay_1
pay_2
  GET /payments?page=2
pay_3
  GET /payments?page=3
```

Step by step:

1. The `for` loop calls `PaymentList.__iter__`, which builds a fresh `PaymentIterator`. Nothing has been fetched yet.
2. The first `next` finds an empty buffer, fetches page 1 and returns `pay_1`.
3. The second `next` finds `pay_2` in the buffer. No network call happens.
4. The third `next` finds an empty buffer and fetches page 2. **Page 2 is requested only because somebody asked for a third item.** This is **laziness**: work happens when a value is demanded, not before.
5. After `pay_3`, page 3 is empty. The iterator remembers that it is finished and raises `StopIteration`. If somebody calls `next` again it raises again. The protocol requires this: once exhausted, always exhausted.

The three fields `_page`, `_buffer` and `_finished` are the position. Writing them by hand is the boring and error-prone part, and §2 removes it.

### 1.5 The distinction that matters: exhaustion

**An iterable can be looped over many times**, because each `iter()` gives a fresh iterator. **An iterator is exhausted after one pass**, because `iter()` on an iterator returns the same object at the same position.

```python
nums = [1, 2, 3]
print(sum(nums), sum(nums))      # a list is an iterable: two independent passes

gen = (n for n in nums)          # a generator is an iterator (§2)
print(sum(gen), sum(gen))        # the second pass sees nothing

print(iter(nums) is iter(nums), iter(gen) is iter(gen))
```

```text
6 6
6 0
False True
```

The second line is a classic production bug. A function receives "something iterable", loops over it once to validate, and then processes an empty stream. No exception is raised, so nothing tells you.

```python
from collections.abc import Iterable


def settle(amounts: Iterable[int]) -> int:
    if any(a <= 0 for a in amounts):
        raise ValueError("amounts must be positive")
    return sum(amounts)


print(settle([500, 700]))
print(settle(a for a in [500, 700]))
```

```text
1200
0
```

The settlement of 1,200 became 0. The type hint `Iterable[int]` allowed both calls, because a generator is a valid iterable. You have three ways to fix it:

- **Do it in one pass.** Check each amount inside the loop that adds it. This keeps the memory advantage and is the best choice for large streams. The cost is that an error is found after some items were already processed.
- **Materialise first:** `amounts = list(amounts)` at the top of the function. Correct for any input, but it holds everything in memory.
- **Ask for more in the signature.** Annotate the parameter as `Collection[int]` or `Sequence[int]` (from `collections.abc`). A `Collection` has a length and can be iterated repeatedly. A generator is not one, so a type checker rejects the second call. Python itself does not check this at runtime.

A quick test when you are not sure what you received: `iter(x) is x` is true for iterators and false for re-iterable containers.

### 1.6 Three details interviewers like

**`next` with a default.** `next(it, None)` returns `None` instead of raising when the iterator is empty. The common idiom "first match or nothing" is `next((p for p in payments if p.is_fraud), None)`.

**Two-argument `iter`.** `iter(function, sentinel)` calls `function()` repeatedly and stops when it returns the value `sentinel`. Reading a binary file in blocks looks like this: `for block in iter(lambda: f.read(65536), b""):`. An empty `bytes` object means end of file.

**Changing a container while looping over it.** Adding or removing dictionary keys during iteration raises `RuntimeError: dictionary changed size during iteration`. A list gives no error; it silently skips items, because the list iterator is only an index that keeps moving:

```python
statuses = ["failed", "failed", "ok"]
for s in statuses:
    if s == "failed":
        statuses.remove(s)
print(statuses)
```

```text
['failed', 'ok']
```

After removing index 0, the second `"failed"` moves to index 0 while the iterator moves to index 1. Build a new list instead: `[s for s in statuses if s != "failed"]`.

### 1.7 The section in one minute

`for` calls `iter()` once, then `next()` until `StopIteration`. An **iterable** has `__iter__` and hands out iterators; an **iterator** has `__next__`, returns itself from `__iter__`, holds the position, and is single-use. Lists, dicts and ranges are iterables; files, generators, `zip`, `map` and database cursors are iterators. The bug to name in an interview is a function that iterates its argument twice and silently processes nothing the second time.

---

## 2. Generators: iterators written as functions

### 2.1 From a class with state to a function with `yield`

`PaymentIterator` in §1.4 needed a class, three fields and careful conditions. The same behaviour as a **generator function** (a function whose body contains `yield`):

```python
from collections.abc import Iterator

PAGES: dict[int, list[str]] = {1: ["pay_1", "pay_2"], 2: ["pay_3"], 3: []}


def fetch_page(number: int) -> list[str]:
    print(f"  GET /payments?page={number}")
    return list(PAGES[number])


def iter_payments() -> Iterator[str]:
    page = 1
    while batch := fetch_page(page):     # := assigns and tests; an empty list is false
        yield from batch                 # yield each item of the batch (§2.8)
        page += 1


for payment in iter_payments():
    print(payment)
```

```text
  GET /payments?page=1
pay_1
pay_2
  GET /payments?page=2
pay_3
  GET /payments?page=3
```

The output is identical, including the lazy page requests. The position is now an ordinary local variable, `page`, plus the place in the code where the function is paused.

Calling a generator function does **not** run its body. It returns a **generator**, an object with `__iter__` and `__next__`, so it is an iterator. The body runs only as values are requested, and pauses at each `yield` with all local state preserved.

### 2.2 What is suspended: the frame, traced

A normal function call creates a **frame**: the record of one execution, holding the local variables and the current instruction (`foundations/07_python_execution_model.md` §1). When the function returns, the frame is thrown away. A generator keeps its frame alive between calls. `yield` hands a value to the caller and leaves the frame where it is; the next `next()` continues in the same frame.

You can watch it. `inspect.getgeneratorstate` names the state, and `gi_frame` is the suspended frame.

```python
import inspect
from collections.abc import Iterator


def numbered(lines: list[str]) -> Iterator[str]:
    print("  body: started")
    count = 0
    for line in lines:
        count += 1
        yield f"{count}: {line}"
        print(f"  body: resumed after #{count}")
    print("  body: falling off the end")


gen = numbered(["auth", "capture"])
print("created  ", inspect.getgeneratorstate(gen))
print("got      ", next(gen))
print("paused   ", inspect.getgeneratorstate(gen), gen.gi_frame.f_locals)
print("got      ", next(gen))
try:
    next(gen)
except StopIteration:
    print("StopIteration")
print("finished ", inspect.getgeneratorstate(gen), gen.gi_frame)
```

```text
created   GEN_CREATED
  body: started
got       1: auth
paused    GEN_SUSPENDED {'lines': ['auth', 'capture'], 'count': 1, 'line': 'auth'}
  body: resumed after #1
got       2: capture
  body: resumed after #2
  body: falling off the end
StopIteration
finished  GEN_CLOSED None
```

The same run as a timeline:

```text
caller                                generator frame
------                                ---------------
gen = numbered([...])                 created, no line executed
next(gen)  ------------------------>  runs from the top: count = 1
           <------ "1: auth" -------  PAUSED at yield   (count=1, line='auth' kept)
next(gen)  ------------------------>  continues after yield, loops: count = 2
           <------ "2: capture" ----  PAUSED at yield   (count=2, line='capture' kept)
next(gen)  ------------------------>  continues, loop ends, body ends
           <---- StopIteration -----  frame discarded, gi_frame is None
```

Three observations:

- `"body: started"` appears after `created`. Creating a generator runs nothing. If you call a generator function and forget to iterate, your code silently does nothing.
- The locals survive between calls. This is why a generator replaces a hand-written state machine.
- The frame disappears at the end. The generator cannot be restarted; call the function again to get a new one.

### 2.3 How a generator ends

There are three ways out of the body:

1. **The body ends or executes `return`.** Python raises `StopIteration` for the caller. A value given to `return value` travels as `StopIteration.value`. A `for` loop ignores it, but `yield from` uses it (§2.8).
2. **An exception escapes the body.** It surfaces at the consumer's `next()`, that is, in the loop that consumes the generator and not where the generator was created. The generator is then finished: another `next()` raises `StopIteration`.
3. **The consumer closes it** (§2.7).

One special case: if `StopIteration` itself escapes *inside* a generator body, Python converts it to `RuntimeError: generator raised StopIteration` (the rule comes from PEP 479 and has applied to all code since 3.7). PEP means Python Enhancement Proposal, the design document for a change to Python. Without the rule, a bare `next(it)` on an empty iterator inside your generator would look like a normal end, and data would be lost silently. So inside a generator write `next(it, default)` or catch the exception.

### 2.4 Pipelines, with the memory measured

Generators compose. Each stage takes an iterable and yields a transformed stream. This is the standard way to process files that do not fit in memory. The input is the `amounts.csv` file made by the repo's data generator:

```bash
python practice/harness/datagen.py money --n 1000000 --out data/money
```

The command writes one million rows with the columns `id,amount,currency` (about 19 MB), plus `expected.json` with the correct totals. Save the following as `pipeline.py`. It computes the total of the CHF rows twice, once with generators and once with lists.

```python
import csv
import sys
import time
import tracemalloc
from collections.abc import Callable, Iterable, Iterator
from decimal import Decimal
from typing import NamedTuple


class Payment(NamedTuple):
    id: int
    amount: Decimal
    currency: str


def read_payments(path: str) -> Iterator[Payment]:
    with open(path, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):                 # the reader is itself a lazy iterator
            yield Payment(int(row["id"]), Decimal(row["amount"]), row["currency"])


def only(currency: str, payments: Iterable[Payment]) -> Iterator[Payment]:
    return (p for p in payments if p.currency == currency)      # generator expression (§3)


def lazy_total(path: str) -> Decimal:
    return sum((p.amount for p in only("CHF", read_payments(path))), Decimal(0))


def eager_total(path: str) -> Decimal:
    payments = list(read_payments(path))
    chf = [p for p in payments if p.currency == "CHF"]
    amounts = [p.amount for p in chf]
    return sum(amounts, Decimal(0))


def measure(fn: Callable[[str], Decimal], path: str) -> None:
    started = time.perf_counter()
    total = fn(path)
    seconds = time.perf_counter() - started
    tracemalloc.start()                                # second run, only to measure memory
    fn(path)
    _, peak = tracemalloc.get_traced_memory()          # (current, peak) in bytes
    tracemalloc.stop()
    print(f"{fn.__name__:<12} total={total}  time={seconds:5.2f} s  peak={peak / 1024:>8,.0f} KiB")


if __name__ == "__main__" and len(sys.argv) == 2:
    measure(eager_total, sys.argv[1])
    measure(lazy_total, sys.argv[1])
```

`tracemalloc` is a standard-library module that records every memory block Python allocates. It slows the program, so the script measures time in a separate run without it. Run the script with `python pipeline.py data/money/amounts.csv`:

```text
eager_total  total=1050472326.57  time= 1.37 s  peak= 268,551 KiB
lazy_total   total=1050472326.57  time= 1.07 s  peak=      47 KiB
```

Both totals match `expected.json`. With 100,000 rows the peaks were 26,757 KiB and 47 KiB. So the list version grows with the input, about 0.27 KiB per row, while the generator version stays at 47 KiB for any file size. For a 50 GB file the first is impossible and the second still works.

Why is it constant? Because the last stage **pulls**. One request travels up through the stages and one row travels down:

```text
sum()  --next()-->  p.amount for p  --next()-->  only("CHF")  --next()-->  read_payments  --> file
sum()  <--amount--                  <--Payment--              <--Payment--                <-- one line

At any moment one row is in flight. The row before it is already garbage and has been freed.
```

If the filter rejects a row, `only` asks for another one without telling `sum`. If `sum` stops asking, nothing upstream runs. That gives you **early exit for free**: `next(p for p in rows if p.is_fraud)` stops reading at the first match.

### 2.5 What laziness costs

Generators are not automatically better. Know the price:

- **Single use, no `len`, no index.** If you need two passes, build a list or call the generator function again.
- **Errors appear late.** `read_payments("missing.csv")` succeeds. `FileNotFoundError` is raised at the first `next()`, perhaps in another module. If you want an immediate failure, do the checks in a normal function that then returns a generator from an inner function.
- **Resources stay open while the generator is paused.** In `read_payments` the file is open from the first `next()` until the end or until the generator is closed (§2.7). With a database this means a connection and perhaps a transaction stay busy for as long as the consumer is slow.
- **Speed is about the same.** The generator version above was somewhat faster because it did not allocate 268 MB. For small in-memory data a list comprehension is often slightly faster, because each `next()` has a cost.

⚠️ **A lazy loop over a non-lazy source saves nothing.** Most PostgreSQL drivers fetch the complete result into client memory when the query executes, and iterating the cursor then walks through rows you already hold. To stream, ask for it: a named (server-side) cursor in psycopg, `yield_per` in SQLAlchemy, `.iterator(chunk_size=…)` on a Django queryset. A **server-side cursor** keeps the result on the server and sends it in portions. It normally lives inside one transaction, so it needs a connection pooler that does not switch connections between queries.

### 2.6 `send`: values travelling in the other direction

`yield` is an expression, so it can also *receive*. `gen.send(value)` resumes the generator, and the paused `yield` evaluates to `value`. `next(gen)` is the same as `gen.send(None)`.

```python
from collections.abc import Generator


def running_average() -> Generator[float, float, str]:
    total = 0.0
    count = 0
    average = 0.0
    try:
        while True:
            value = yield average        # give the average out, wait for the next sample
            total += value
            count += 1
            average = total / count
    except ValueError as exc:
        print("  inside: caught", exc)
        return f"{count} samples"
    finally:
        print("  inside: cleanup")


avg = running_average()
print(next(avg))           # run to the first yield ("priming")
print(avg.send(10.0))
print(avg.send(20.0))
```

```text
0.0
10.0
15.0
```

Reading `value = yield average` is the difficult part, because one line does two things at two different moments:

```text
next(avg)       runs to the yield, hands out 0.0 .............. PAUSED, nothing assigned yet
avg.send(10.0)  the yield becomes 10.0, value = 10.0
                total=10, count=1, average=10.0, loop,
                hands out 10.0 ................................ PAUSED again
avg.send(20.0)  value = 20.0, average = 15.0, hands out 15.0 .. PAUSED again
```

The first call must be `next()` (or `send(None)`), because before the first `yield` nothing is waiting to receive a value. `running_average().send(1.0)` raises `TypeError: can't send non-None value to a just-started generator`.

The annotation `Generator[float, float, str]` lists the type **yielded**, the type **sent** and the type **returned**. For a generator that only yields, `Iterator[T]` is enough.

### 2.7 `throw` and `close`: ending from outside

`gen.throw(exc)` resumes the generator by raising `exc` at the paused `yield`. The body can catch it, as an ordinary exception. Continuing the example above:

```python
try:
    avg.throw(ValueError("sensor offline"))
except StopIteration as stop:
    print("returned:", stop.value)
```

```text
  inside: caught sensor offline
  inside: cleanup
returned: 2 samples
```

The generator caught the `ValueError` and returned, so the caller sees `StopIteration` with the return value. If the body had not caught it, the `ValueError` would have come back out of `avg.throw`.

**`gen.close()`** raises a special exception, `GeneratorExit`, at the paused `yield`. Its only purpose is to run the cleanup code. You don't normally catch it. `try/finally` and `with` blocks inside the generator run, and `close()` returns quietly.

```python
from collections.abc import Iterator
from itertools import islice


def rows() -> Iterator[int]:
    print("open file")
    try:
        for n in range(1_000_000):
            yield n
    finally:
        print("close file")


stream = rows()
print(list(islice(stream, 2)))       # take two items, then stop
print("still open")
stream.close()
print("done")
```

```text
open file
[0, 1]
still open
close file
done
```

After the two items the file is **still open**, because the generator is only paused. This matters for `read_payments`: if the consumer stops early, the `with open(...)` inside the generator finishes when `close()` is called. CPython also calls `close()` when the generator object is destroyed, which happens as soon as the last reference to it disappears. For a temporary generator in a `for` loop with `break`, that is almost immediately. If somebody keeps a reference, or the interpreter is PyPy (which has no reference counting), it happens later or much later. When the resource matters, be explicit:

```python
from contextlib import closing

with closing(rows()) as stream:      # calls stream.close() at the end of the block
    print(next(stream))
```

```text
open file
0
close file
```

| Call | What the paused `yield` does | Typical use |
|---|---|---|
| `next(gen)` | evaluates to `None` | ordinary iteration |
| `gen.send(v)` | evaluates to `v` | two-way communication, coroutines |
| `gen.throw(e)` | raises `e` | report an error into the generator (`@contextmanager`, §4.5) |
| `gen.close()` | raises `GeneratorExit` | stop early and release resources |

### 2.8 `yield from`: delegating to another iterator

`yield from sub` yields every item of `sub`. For simple flattening it replaces `for x in sub: yield x`. It does two more things that the loop does not:

- It forwards `send`, `throw` and `close` from the outer caller directly to `sub`.
- Its own value is the `return` value of `sub`.

```python
from collections.abc import Generator


def day_report(day: str, amounts: list[int]) -> Generator[str, None, int]:
    for amount in amounts:
        yield f"{day}  {amount:>6}"
    return sum(amounts)                        # becomes the value of `yield from`


def month_report(days: dict[str, list[int]]) -> Generator[str, None, None]:
    total = 0
    for day, amounts in days.items():
        total += yield from day_report(day, amounts)
    yield f"total       {total:>6}"


for line in month_report({"2026-11-02": [500, 1200], "2026-11-03": [800]}):
    print(line)
```

```text
2026-11-02     500
2026-11-02    1200
2026-11-03     800
total         2500
```

While `day_report` is running, the outer generator is only a transparent pipe between it and the `for` loop.

**This is how coroutines began.** A coroutine is also a function that can pause and be resumed. In `asyncio`, `await` does the job of `yield from`: it passes a request to the outside and receives the answer. An event loop is a program that calls `send()` on many paused coroutines. You can play the event loop by hand:

```python
import types
from collections.abc import Generator


@types.coroutine                       # lets a plain generator be used with `await`
def wait_for(what: str) -> Generator[str, str, str]:
    reply = yield what                 # tell the "event loop" what we are waiting for
    return reply


async def checkout() -> str:
    status = await wait_for("answer from the PSP")
    return f"payment {status}"


coro = checkout()
print("waiting for:", coro.send(None))     # start it, as the event loop's Task does
try:
    coro.send("authorised")                # the answer arrived: resume with it
except StopIteration as stop:
    print("result:", stop.value)
```

```text
waiting for: answer from the PSP
result: payment authorised
```

PSP means payment service provider. In real `asyncio` the yielded object is a `Future`, not a string, and the loop resumes the task when the socket is ready. The suspend-and-`send` mechanism is this one. `week2_python/02_asyncio.md` §1 explains the loop itself.

### 2.9 `itertools` — the six worth knowing by heart

`itertools` is the standard library's set of fast, lazy building blocks written in C.

| Function | Does | Typical use |
|---|---|---|
| `islice(it, n)` | first `n` items of any iterator | preview a stream, pagination |
| `chain(a, b)` / `chain.from_iterable(xs)` | concatenate iterables | flatten one level |
| `groupby(it, key)` | consecutive runs with the same key; **input must be sorted by that key** | group rows already sorted by merchant |
| `batched(it, n)` (3.12+) | tuples of `n` | bulk inserts of 500 rows at a time |
| `pairwise(it)` (3.10+) | `(a, b), (b, c), …` | deltas between consecutive events |
| `accumulate(it)` | running totals | balances |

All six in one small settlement job:

```python
from itertools import accumulate, batched, chain, groupby, islice, pairwise
from operator import itemgetter

monday = [("coop", 500), ("migros", 300)]
tuesday = [("coop", 200), ("sbb", 900), ("migros", 100)]

all_rows = list(chain(monday, tuesday))                     # two files as one stream
print("preview ", list(islice(all_rows, 2)))

by_merchant = itemgetter(0)                                 # same as lambda row: row[0]
for merchant, group in groupby(sorted(all_rows, key=by_merchant), key=by_merchant):
    print("total   ", merchant, sum(amount for _, amount in group))

for batch in batched(all_rows, 2):                          # one INSERT per batch
    print("insert  ", batch)

print("balance ", list(accumulate(amount for _, amount in all_rows)))

arrivals = [0, 4, 5, 65]                                    # seconds
print("gaps    ", [b - a for a, b in pairwise(arrivals)])
```

```text
preview  [('coop', 500), ('migros', 300)]
total    coop 700
total    migros 400
total    sbb 900
insert   (('coop', 500), ('migros', 300))
insert   (('coop', 200), ('sbb', 900))
insert   (('migros', 100),)
balance  [500, 800, 1000, 1900, 2000]
gaps     [4, 1, 60]
```

Two traps with `groupby`:

- **It groups *consecutive* equal keys**, so it only compares each item with the one before. It behaves this way to stay lazy: with unsorted input it cannot know whether a key will come back later. An unsorted list therefore yields the same key several times. If you can't sort, use a `dict` or `collections.Counter`, which need memory for one entry per key and no sorting.
- **The `group` object is lazy and shares the underlying iterator.** When you move to the next key, the previous group becomes empty. Consume it inside the loop, or save it with `list(group)`.

The last batch is shorter (one row above). `batched(rows, n, strict=True)` (3.13+) raises `ValueError` instead. On versions before 3.12, `iter(lambda: tuple(islice(it, n)), ())` with `it = iter(rows)` does the same as `batched`: it uses the two-argument `iter` of §1.6 with the empty tuple as the stop value.

Two more that appear often: `zip(a, b, strict=True)` (a builtin, 3.10+) raises if the lengths differ instead of silently dropping the rest, and `itertools.tee(it, 2)` splits one iterator into two. `tee` keeps every item that one side has read and the other has not, so if one side runs to the end first, all items are in memory and a `list` would have been simpler.

### 2.10 Asynchronous iteration

Sometimes producing the next item requires waiting: for a socket, a message queue, a database round trip. An ordinary `__next__` cannot `await`, so it would block the whole event loop. The asynchronous version of the protocol has the same shape:

| Synchronous | Asynchronous |
|---|---|
| `__iter__`, `__next__` | `__aiter__`, `__anext__` (the second is awaited) |
| `StopIteration` | `StopAsyncIteration` |
| `for x in xs` | `async for x in xs` |
| `def` + `yield` = generator | `async def` + `yield` = **async generator** |
| `close()`, `contextlib.closing` | `aclose()`, `contextlib.aclosing` |

```python
import asyncio
from collections.abc import AsyncIterator
from contextlib import aclosing


async def stream_events(source: str, count: int) -> AsyncIterator[str]:
    try:
        for n in range(1, count + 1):
            await asyncio.sleep(0.01)              # stands for "wait for the next message"
            yield f"{source}-{n}"
    finally:
        print(f"  {source}: connection closed")


async def main() -> None:
    print([event async for event in stream_events("bank", 2)])     # async comprehension

    async with aclosing(stream_events("fx", 100)) as events:
        async for event in events:
            print("got", event)
            break                                   # stop early
    print("after the block")


asyncio.run(main())
```

```text
  bank: connection closed
['bank-1', 'bank-2']
got fx-1
  fx: connection closed
after the block
```

⚠️ `async for` processes items **one after another**. While it waits for the next item, *other tasks* can run, but the items of this loop are not processed concurrently. For concurrency, start a task per item (`week2_python/02_asyncio.md` §4).

⚠️ **Use `aclosing` when you may stop early.** The cleanup of an async generator may itself need to `await`, so Python cannot run it at the moment the object is destroyed. The event loop has to schedule it later, in a different task. `aclosing` runs it at a known point.

### 2.11 The section in one minute

- `yield` turns a function into a state machine: no class with `__next__` and fields. The **frame** (locals plus position) stays alive between `next()` calls.
- **Lazy:** nothing runs until iteration starts, and work you never consume is never done. A pipeline holds one item at a time: 47 KiB against 268 MiB in the measurement above.
- **`yield from sub`** delegates to another iterator, forwards `send`/`throw`/`close` to it, and evaluates to its return value.
- **`gen.send(value)`** resumes the generator and makes the paused `yield` evaluate to `value`. Coroutines were built on this mechanism before `async def` existed, and an `asyncio` Task still drives its coroutine with `send()`.
- **`gen.close()`** raises `GeneratorExit` at the paused `yield`, so `try/finally` and `with` blocks inside the generator run their cleanup when the consumer stops early.
- Exceptions inside a generator surface at the consumer's `next()`.
- The costs: single use, late errors, resources held while paused, no benefit if the source has already loaded everything.

---

## 3. Comprehensions and generator expressions

### 3.1 Four forms of one idea

A **comprehension** builds a collection from a loop written as one expression. With round brackets it becomes a **generator expression**: the same syntax, but it returns a generator and builds nothing.

```python
from typing import NamedTuple


class Payment(NamedTuple):
    id: str
    merchant_id: str
    amount: int


payments = [Payment("p1", "coop", 500), Payment("p2", "sbb", 900), Payment("p3", "coop", 200)]

amounts   = [p.amount for p in payments if p.amount >= 500]   # list: built now
lookup    = {p.id: p for p in payments}                       # dict comprehension
merchants = {p.merchant_id for p in payments}                 # set comprehension: no duplicates
lazy      = (p.amount for p in payments)                      # generator: produces on demand

print(amounts, lookup["p2"].amount, sorted(merchants))
print(type(lazy).__name__, sum(lazy))
```

```text
[500, 900] 900 ['coop', 'sbb']
generator 1600
```

There is no tuple comprehension. Round brackets give a generator; for a tuple write `tuple(x for x in xs)`. When a generator expression is the only argument of a call you can drop the extra brackets: `sum(p.amount for p in payments)`.

### 3.2 List or generator?

- Use a **list** when you need to iterate more than once, index, sort, or know the length.
- Use a **generator expression** when you consume once: `sum`, `any`, `max`, `min`, writing to a file. `any` and `all` also stop early, so they may read only a few items.

Measured with `sum` over the squares of one million integers:

| Expression | Time (best of 7) | Peak memory |
|---|---|---|
| `sum([x * x for x in range(1_000_000)])` | 32.7 ms | 39,372 KiB |
| `sum(x * x for x in range(1_000_000))` | 32.4 ms | 0.3 KiB |

The time is equal; the memory is not. So the reason to choose a generator here is memory, not speed. For a hundred items neither matters, and you should pick the one that reads better.

One exception: `"".join(...)` gains nothing from a generator. `join` needs two passes (one to compute the total length, one to copy), so it first turns the generator into a list internally.

### 3.3 Scope and timing

**The loop variable does not leak.** After `[p for p in payments]`, the name `p` is not defined in the enclosing function (in Python 2 it was). Since 3.12, CPython no longer creates a hidden function call for each list, dict or set comprehension (PEP 709), which makes them faster; the isolation of the variable is unchanged.

**A generator expression evaluates the first `for` source immediately and everything else later.** This surprises people when a variable changes in between:

```python
rate = 2
prices = [10, 20]
converted = (price * rate for price in prices)    # `prices` is read now, `rate` later
prices = [1, 1]                                   # rebinding: too late to matter
rate = 100                                        # read when the generator runs
print(list(converted))
```

```text
[1000, 2000]
```

The generator still walks over the original list `[10, 20]`, but multiplies by the new rate. If a generator expression depends on variables that can change, consume it immediately or pass the values to a generator function as arguments.

### 3.4 Readability, and unpacking in 3.15

Readability limit: one `for`, at most one `if`. Beyond that, write a loop or a generator function with a name.

Flattening one level needs two `for` clauses, which many people read in the wrong order: `[x for batch in batches for x in batch]` (outer loop first). **Python 3.15** added unpacking inside comprehensions (PEP 798), so the same operation is `[*batch for batch in batches]`, and `{**d for d in dicts}` merges dictionaries, with later values winning. On older versions use the two-`for` form or `list(chain.from_iterable(batches))`.

### 3.5 The section in one minute

Square and curly brackets build a collection now; round brackets give a generator that produces on demand. List if you need several passes, an index or a length; generator if you consume once. The loop variable stays inside. In a generator expression the first source is evaluated at creation, everything else when it runs.

---

## 4. Context managers: guaranteed cleanup

### 4.1 The problem: cleanup that is skipped

Suppose a worker takes a lock, updates a balance and releases the lock:

```python
import threading

lock = threading.Lock()


def update(balance: dict[str, int], amount: int) -> None:
    lock.acquire()
    balance["total"] += amount        # raises KeyError if "total" is missing
    lock.release()


try:
    update({}, 100)
except KeyError:
    print("lock still held:", lock.locked())
```

```text
lock still held: True
```

The exception jumped over `release()`. Every other thread that needs this lock now waits forever. The same bug exists with an early `return`, and with files, database connections and transactions. You can repair it with `try: … finally: lock.release()`, but then every caller must remember to write it.

`with` moves the cleanup into the object that needs it. The author of the lock writes it once and every user gets it: `with lock: balance["total"] += amount`.

### 4.2 The protocol

`with` guarantees that a cleanup step runs whether the block finishes normally, returns early, or raises. It is the protocol behind closing files, releasing locks, committing or rolling back transactions, and resetting temporary state. A **context manager** is any object with two methods:

- `__enter__(self)` prepares, and returns the value that `as` binds. This is often `self`, but not always.
- `__exit__(self, exc_type, exc, tb)` cleans up. If the block raised, the three arguments are the exception's class, the exception object and the traceback. If it did not, all three are `None`.

```python
row = "p1;500\n"

with open("out.csv", "w", encoding="utf-8") as f:     # f = the value returned by __enter__
    f.write(row)

print(f.closed)       # __exit__ has run: the file is closed, even if write() had raised
```

```text
True
```

The name `f` still exists after the block, because `with` does not create a scope. The object is closed, so using it raises `ValueError: I/O operation on closed file`.

### 4.3 Under the hood

The `with` statement above behaves like this:

```python
mgr = open("out.csv", "w", encoding="utf-8")
f = mgr.__enter__()
try:
    f.write(row)
except BaseException as e:
    if not mgr.__exit__(type(e), e, e.__traceback__):   # a true value SUPPRESSES the exception
        raise
else:
    mgr.__exit__(None, None, None)
```

Four consequences:

- `__enter__` is called **outside** the `try`. If it raises, `__exit__` is not called. So a manager that fails halfway through `__enter__` must clean up after itself.
- `__exit__` runs for **every** exception, including `KeyboardInterrupt` and `asyncio.CancelledError`, which do not inherit from `Exception`. A `return`, `break` or `continue` in the block also runs it.
- The return value of `__exit__` decides what happens to the exception (§4.6).
- Even `with` has limits. If the process is killed with SIGKILL or the machine loses power, no Python code runs. That is why a lock in Redis needs an expiry time and a database must roll back by itself when a connection disappears.

### 4.4 Writing one — as a class

```python
import time


class Timer:
    def __enter__(self) -> "Timer":
        self.start = time.perf_counter()
        return self                                   # bound by `as`

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        self.elapsed = time.perf_counter() - self.start      # returns None: don't swallow


with Timer() as t:
    time.sleep(0.05)
print(f"{t.elapsed:.2f} s")
```

```text
0.05 s
```

`time.perf_counter()` is the clock for measuring durations: it has high resolution and never jumps backwards, unlike `time.time()`, which follows the system date. `t` is still usable after the block, which is how the caller reads the result.

Choose a class when the manager has state or methods that callers use, as here, or when it must be reusable. (On 3.11+ you can annotate the return type of `__enter__` as `Self` from `typing`, which stays correct in subclasses.)

### 4.5 Writing one — with a generator (usually shorter)

The decorator `contextlib.contextmanager` builds a context manager from a generator function that yields **exactly once**. Everything before `yield` is `__enter__`; the yielded value is what `as` binds; everything after is `__exit__`.

A money transfer is the classic example, because half of it must never be saved. This version runs on SQLite, the small SQL database included with Python. `isolation_level=None` tells the `sqlite3` module not to open transactions by itself, so our own `BEGIN`, `COMMIT` and `ROLLBACK` are in control.

```python
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager


@contextmanager
def transaction(conn: sqlite3.Connection) -> Iterator[sqlite3.Cursor]:
    cur = conn.cursor()
    cur.execute("BEGIN")
    try:
        yield cur                 # the body of the `with` runs here
    except BaseException:
        cur.execute("ROLLBACK")
        raise                     # re-raise: callers must see the failure
    else:
        cur.execute("COMMIT")
    finally:
        cur.close()


conn = sqlite3.connect(":memory:", isolation_level=None)
conn.execute("CREATE TABLE accounts (id TEXT PRIMARY KEY, balance INTEGER NOT NULL)")
conn.executemany("INSERT INTO accounts VALUES (?, ?)", [("alice", 500), ("bob", 0)])


def transfer(source: str, target: str, amount: int, *, crash: bool = False) -> None:
    with transaction(conn) as cur:
        cur.execute("UPDATE accounts SET balance = balance - ? WHERE id = ?", (amount, source))
        if crash:
            raise RuntimeError("worker died between the two updates")
        cur.execute("UPDATE accounts SET balance = balance + ? WHERE id = ?", (amount, target))


transfer("alice", "bob", 100)
print(dict(conn.execute("SELECT id, balance FROM accounts")))
try:
    transfer("alice", "bob", 100, crash=True)
except RuntimeError as exc:
    print("failed:", exc)
print(dict(conn.execute("SELECT id, balance FROM accounts")))
```

```text
{'alice': 400, 'bob': 100}
failed: worker died between the two updates
{'alice': 400, 'bob': 100}
```

The second transfer had already taken 100 from Alice when it failed. The rollback restored her balance, and the caller still received the error.

How does the exception get inside the generator? `contextmanager` calls `next()` on it to enter. If the block raises, it calls `gen.throw(exc)` (§2.7), so the exception appears **at the `yield`**, and your `try/except` around `yield` works as if the block's code were written there.

```text
with transaction(conn) as cur:   ->  next(gen)        runs BEGIN, pauses at yield, returns cur
    ...block...                      (generator is paused)
block ends normally              ->  next(gen)        runs else: COMMIT, finally: close
block raises RuntimeError        ->  gen.throw(exc)   exception raised at yield: ROLLBACK, raise
```

Why `except BaseException` and not `except Exception`? If the user presses Ctrl-C (`KeyboardInterrupt`) or an async task is cancelled (`CancelledError`), the exception is not an `Exception`. With the narrower clause neither commit nor rollback would run, and the transaction would stay open on the connection. Catching `BaseException` is acceptable here because we always re-raise.

⚠️ **The most common mistake is leaving out `try/finally`:**

```python
@contextmanager
def feature_enabled(flags: dict[str, bool], name: str) -> Iterator[None]:
    flags[name] = True
    yield                       # ❌ if the block raises, the next line never runs
    flags[name] = False


flags: dict[str, bool] = {}
try:
    with feature_enabled(flags, "new_checkout"):
        raise RuntimeError("test failed")
except RuntimeError:
    print(flags)
```

```text
{'new_checkout': True}
```

The exception is raised at the `yield`, leaves the function, and skips the reset. The flag stays on for every test that follows. Put `yield` in a `try` and the reset in `finally`.

Two more rules:

- An object made by `@contextmanager` is **single-use**, because a generator is. Call the function again for each `with`.
- It also works as a decorator: `@transaction_scope()` above a function wraps every call in the manager. ⚠️ Up to 3.14, if the decorated function is a generator function or `async def`, the manager exits as soon as the generator or coroutine object is *created*, before the body runs. Python 3.15 fixed this; on older versions put the `with` inside the function.

### 4.6 Suppressing exceptions

**Returning `True` from `__exit__` suppresses the exception**, and execution continues after the `with` block. This is a classic gotcha, because the failure disappears without a trace. Return `False` or `None` unless suppression is the whole point.

```python
class Careless:
    def __enter__(self) -> None:
        return None

    def __exit__(self, exc_type: object, exc: object, tb: object) -> bool:
        return True             # ❌ hides every error, including typos


with Careless():
    print(undefined_name)
print("we never learned about the NameError")
```

```text
we never learned about the NameError
```

In a `@contextmanager` generator the equivalent mistake is catching the exception around `yield` and not re-raising it.

The legitimate use is `contextlib.suppress(FileNotFoundError)`, which ignores named exceptions: `with suppress(FileNotFoundError): os.remove(path)` means "delete it if it exists". Keep the block to one line. Everything after the failing statement in the block is skipped.

### 4.7 Tools from `contextlib`

| Tool | Use |
|---|---|
| `suppress(*excs)` | ignore specific exceptions in a block |
| `ExitStack` | enter a **variable number** of context managers (open N files, acquire N locks) and unwind them all in reverse order |
| `closing(obj)` | call `obj.close()` on exit for objects that aren't context managers |
| `nullcontext(x)` | a do-nothing manager when one branch needs a `with` and the other doesn't |
| `asynccontextmanager` | the `async with` version (`async def` + `yield`) |

For a fixed number, one `with` takes several managers: `with open(a) as src, open(b, "w") as dst:`. They are closed in reverse order, and if the second fails to open, the first is closed.

When the number is known only at runtime, you can't write that line. A list comprehension of `open(p)` leaks: if the third `open` fails, the first two are never closed. **`ExitStack`** is a context manager that keeps a stack of others. `stack.enter_context(cm)` enters `cm`, remembers its exit, and returns what `as` would have bound.

```python
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager


@contextmanager
def shard_lock(name: str) -> Iterator[str]:
    if name == "shard-3":
        raise TimeoutError(f"{name} is busy")
    print("locked  ", name)
    try:
        yield name
    finally:
        print("released", name)


def rebalance(names: list[str]) -> None:
    with ExitStack() as stack:
        held = [stack.enter_context(shard_lock(name)) for name in names]
        print("working on", held)


rebalance(["shard-1", "shard-2"])
try:
    rebalance(["shard-1", "shard-2", "shard-3"])
except TimeoutError as exc:
    print("error:", exc)
```

```text
locked   shard-1
locked   shard-2
working on ['shard-1', 'shard-2']
released shard-2
released shard-1
locked   shard-1
locked   shard-2
released shard-2
released shard-1
error: shard-3 is busy
```

In the second call the third lock failed, and the two already held were released in reverse order. Reverse order matters because later resources often depend on earlier ones.

`ExitStack` can also register plain functions: `stack.callback(os.remove, tmp_path)` runs `os.remove(tmp_path)` on exit. And `stack.pop_all()` moves all the exits to a new stack. Use it when an `__enter__` opens several resources and must keep them open on success but close them on failure.

### 4.8 The asynchronous version

If setup or cleanup must wait for the network (get a connection from a pool, send `COMMIT`), the methods must be awaitable. `async with` calls `__aenter__` and `__aexit__` and awaits both. `@asynccontextmanager` works like `@contextmanager` with `async def`.

```python
import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager


@asynccontextmanager
async def connection(pool: asyncio.Queue[str]) -> AsyncIterator[str]:
    conn = await pool.get()              # waits here if every connection is in use
    try:
        yield conn
    finally:
        pool.put_nowait(conn)            # always give it back


async def query(pool: asyncio.Queue[str], n: int) -> None:
    async with connection(pool) as conn:
        print(f"query {n} on {conn}")
        await asyncio.sleep(0.01)
        if n == 1:
            raise ValueError("bad SQL")


async def main() -> None:
    pool: asyncio.Queue[str] = asyncio.Queue()
    pool.put_nowait("conn-A")
    results = await asyncio.gather(*(query(pool, n) for n in (1, 2)), return_exceptions=True)
    print(results, "free connections:", pool.qsize())


asyncio.run(main())
```

```text
query 1 on conn-A
query 2 on conn-A
[ValueError('bad SQL'), None] free connections: 1
```

The pool has one connection. Query 2 waits until query 1 has failed and returned it. Without the `finally`, the failed query would have kept the connection and query 2 would wait forever. That is a **pool leak**: in production you see it as requests timing out while waiting for a connection, although the database itself is idle.

You use `async with` with asynchronous database sessions, HTTP clients, `asyncio.Lock`, `asyncio.timeout(2)` and `asyncio.TaskGroup()` (the last two from 3.11). `asyncio.Lock` supports only `async with`; `threading.Lock` supports only `with`.

⚠️ Inside an async **generator**, avoid a `yield` within `asyncio.timeout()` or a `TaskGroup`. While the generator is paused, the consumer's code runs, and the timeout or cancellation can hit the consumer instead of the block you meant.

### 4.9 The section in one minute

`with` calls `__enter__`, binds its result, runs the block, then calls `__exit__` on every path out, with the exception details if there was one. A true return value from `__exit__` swallows the exception. Usually you write a manager with `@contextmanager`: setup, `try: yield value`, cleanup in `finally`; the block's exception appears at the `yield`. For transactions: commit in `else`, roll back and re-raise in `except BaseException`. `ExitStack` handles a number of resources known only at runtime. `async with` is the same protocol with awaitable enter and exit.

---

## 5. 🎯 Interview answers

**Q: "What's the difference between an iterable and an iterator?"**

> "An iterable can produce an iterator: it has `__iter__`. An iterator produces values: it has `__next__`, raises `StopIteration` at the end, and is single-use. A list is iterable and can be looped many times; a generator is an iterator and is exhausted after one pass, which is a real bug source when a function iterates its input twice."

**Q: "Why use a generator?"**

> "Laziness and constant memory. A generator pipeline processes one item at a time through every stage, so I can stream a multi-gigabyte file or a database cursor without loading it. It also stops early for free: `next()` on a filtered generator does only the work needed for the first match. And `yield` replaces a hand-written iterator class with a few lines."

*Follow-up: "And the downsides?"*

> "Single use, no length, and errors appear when you consume it, not when you create it. It also keeps its file or connection open while it's paused. And if the database driver already loaded all rows, iterating lazily saves nothing; I need a server-side cursor."

**Q: "How does `with` work, and how would you write a context manager?"**

> "`with` calls `__enter__`, binds its result, runs the block, and calls `__exit__` with the exception details if anything was raised, so cleanup is guaranteed. I usually write them with `@contextmanager`: setup before the `yield`, cleanup in a `finally` after it. The gotcha is that returning `True` from `__exit__` swallows the exception. For a dynamic number of resources I use `ExitStack`."

**Q: "How are generators related to async/await?"**

> "Both are functions whose frame can be suspended and resumed. A generator is resumed by whoever calls `next()`. A coroutine is resumed by the event loop, which calls `send()` on it when the thing it awaited is ready. Before `async def` existed, asyncio coroutines were literally generators using `yield from`."

---

## 6. Drill

Do these with Python 3.12 or newer, in an empty folder, one file per exercise. Write your version before opening the solution. Allow about ten minutes each.

1. Write a class-based iterator `Countdown(n)` and its 3-line generator equivalent. Show that the class instance can be made re-iterable (return a fresh iterator from `__iter__`) and the generator can't.
2. Build the `read_payments → captured → sum` pipeline over `practice/harness/datagen.py money` output (`amounts.csv`) and compare peak memory with `tracemalloc` against a list-based version. The file has no status column, so filter on `currency == "CHF"` instead of "captured".
3. Write `transaction()` with `@contextmanager` against `sqlite3` and prove the rollback happens when the body raises.
4. Use `ExitStack` to open a variable list of files and show they're all closed after an exception in the middle.
5. Use `itertools.groupby` on unsorted data, observe the duplicate groups, then sort first.

<details markdown="1">
<summary><strong>Solution 1: Countdown, three ways</strong></summary>

```python
from collections.abc import Iterator


class CountdownIterator:
    def __init__(self, n: int) -> None:
        self._n = n

    def __iter__(self) -> "CountdownIterator":
        return self

    def __next__(self) -> int:
        if self._n <= 0:
            raise StopIteration
        self._n -= 1
        return self._n + 1


class Countdown:
    """Re-iterable: every __iter__ call makes a new iterator."""

    def __init__(self, n: int) -> None:
        self._n = n

    def __iter__(self) -> Iterator[int]:
        return CountdownIterator(self._n)


def countdown(n: int) -> Iterator[int]:
    while n > 0:
        yield n
        n -= 1


c = Countdown(3)
print(list(c), list(c))
g = countdown(3)
print(list(g), list(g))
```

```text
[3, 2, 1] [3, 2, 1]
[3, 2, 1] []
```

`Countdown` keeps the starting number and never changes it. The position lives in the separate `CountdownIterator`. The generator holds the position itself, and `iter(g)` returns `g`, so the second pass finds it finished. A shorter re-iterable version writes `__iter__` as a generator method: `def __iter__(self): yield from countdown(self._n)`. Each `for` loop calls the method again and gets a new generator.

</details>

<details markdown="1">
<summary><strong>Solution 2: the pipeline</strong></summary>

The complete program is `pipeline.py` in §2.4. Generate the data, then run it:

```bash
python practice/harness/datagen.py money --n 1000000 --out data/money
python pipeline.py data/money/amounts.csv
```

Check three things. Both totals must equal `total_by_currency["CHF"]` in `data/money/expected.json` (1050472326.57 with the default seed). The list version should peak at a few hundred MiB. The generator version should stay well under 1 MiB. Then run it with `--n 100000`: the list peak falls by a factor of ten and the generator peak does not move. That is what "constant memory" means.

If the generator version also shows hundreds of MiB, you have a `list(...)` or square brackets in one of the stages.

</details>

<details markdown="1">
<summary><strong>Solution 3: the transaction</strong></summary>

The full program is in §4.5. The proof has two parts: the balances are unchanged after the failed transfer, and the caller still receives the `RuntimeError`.

Now break it on purpose. Remove the `raise` after `ROLLBACK`. The balances are still correct, but `failed: …` is no longer printed: the context manager has swallowed the error, and the caller believes the transfer succeeded. In a payment system this is worse than the crash.

</details>

<details markdown="1">
<summary><strong>Solution 4: ExitStack with files</strong></summary>

```python
import tempfile
from contextlib import ExitStack
from pathlib import Path
from typing import TextIO

folder = Path(tempfile.mkdtemp())
for name in ("a.txt", "b.txt"):
    (folder / name).write_text("data\n", encoding="utf-8")

opened: list[TextIO] = []
try:
    with ExitStack() as stack:
        for name in ("a.txt", "b.txt", "missing.txt"):
            opened.append(stack.enter_context(open(folder / name, encoding="utf-8")))
except FileNotFoundError as exc:
    print("failed on", Path(exc.filename).name)

print([f.closed for f in opened])
```

```text
failed on missing.txt
[True, True]
```

`opened` exists only so that you can inspect the files afterwards. Two files had been opened when the third failed, and both are closed.

</details>

<details markdown="1">
<summary><strong>Solution 5: groupby on unsorted data</strong></summary>

```python
from itertools import groupby

rows = [("coop", 500), ("sbb", 900), ("coop", 200)]

print([(k, sum(a for _, a in g)) for k, g in groupby(rows, key=lambda r: r[0])])
print([(k, sum(a for _, a in g)) for k, g in groupby(sorted(rows), key=lambda r: r[0])])
```

```text
[('coop', 500), ('sbb', 900), ('coop', 200)]
[('coop', 700), ('sbb', 900)]
```

In the first line `coop` appears twice, with partial totals. If you had written these into a dictionary, the second `coop` would have overwritten the first and 500 would have disappeared without an error.

</details>

---

## 7. Self-check

1. What two methods make an iterator, and what does `for` call?
2. Why does `sum(gen)` return 0 the second time?
3. What happens to a generator's local state between `next()` calls?
4. What do `yield from` and `gen.send()` do, and how do they relate to coroutines?
5. When would you choose a list comprehension over a generator expression?
6. What does `__exit__` receive, and what happens if it returns `True`?
7. Where does an exception raised inside a `with` body appear in a `@contextmanager` generator?
8. What problem does `ExitStack` solve?
9. Why must input to `itertools.groupby` be sorted?
10. A consumer stops reading a generator halfway. When is the file inside the generator closed?
11. Name three costs or risks of using a generator instead of a list.
12. Why do `async for` and `async with` exist, and what does `aclosing` add?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** `__next__`, which returns the next item or raises `StopIteration`, and `__iter__`, which returns the iterator itself. `for` calls `iter(x)` once to get an iterator, then `next()` repeatedly until `StopIteration`.

**2.** A generator is an iterator and holds one position. The first `sum` moved it to the end. `iter(gen)` returns the same object, so the second `sum` gets `StopIteration` at once and returns its start value, 0. A list gives a new iterator each time.

**3.** It is kept. The generator's frame, with its local variables and the current position in the code, stays alive while the generator is paused. The next `next()` continues after the `yield`. The frame is discarded when the body ends or the generator is closed.

**4.** `yield from sub` yields all items of `sub`, forwards `send`, `throw` and `close` to it, and evaluates to its return value. `gen.send(v)` resumes the generator and makes the paused `yield` evaluate to `v`. Together they let nested functions suspend and receive answers from outside, which is what a coroutine needs. `await` plays the role of `yield from`, and the event loop calls `send()`.

**5.** When you need more than one pass, an index, sorting or the length, or when the data is small and the list reads better. For one pass over large data, use the generator.

**6.** The exception class, the exception object and the traceback, or three times `None` if the block did not raise. A true return value suppresses the exception: execution continues after the `with` block as if nothing had happened.

**7.** At the `yield`. `contextmanager` calls `gen.throw(exc)`, so a `try/except/finally` around `yield` sees it. Without a `finally`, the code after `yield` is skipped. If you catch it and don't re-raise, you suppress it.

**8.** Entering a number of context managers that is known only at runtime, with correct cleanup if one of them fails halfway. It exits all of them in reverse order.

**9.** It only compares each item with the previous one, so it groups consecutive runs. A key that appears in two separate places gives two groups. Sort by the same key first, or use a `dict`.

**10.** When the generator is closed. That happens when somebody calls `gen.close()` (directly or through `contextlib.closing`), or when the generator object is destroyed. In CPython that is as soon as the last reference disappears; elsewhere it can be much later. `close()` raises `GeneratorExit` at the paused `yield`, which makes the inner `with open(...)` exit.

**11.** Any three of: single use; no `len` or indexing; exceptions surface at consumption, far from the creation; a file or connection stays open while it is paused; no memory benefit if the source already loaded everything; free variables are read late.

**12.** Because producing an item, or entering and leaving a resource, may have to wait for I/O, and an ordinary method cannot `await`. Without them the event loop would be blocked. `aclosing` guarantees that an async generator's cleanup runs at the end of the block when you stop early, and not at some later time chosen by the event loop.

</details>

```quiz
Q: `gen = (x for x in range(3))`. What does `list(gen) + list(gen)` return?
- [ ] `[0, 1, 2, 0, 1, 2]`
- [x] `[0, 1, 2]`
- [ ] It raises `StopIteration`
> A generator is an iterator: the first `list()` exhausts it, the second gets nothing. `StopIteration` is caught by `list()`, not raised to you.
```

```quiz
Q: A context manager's `__exit__` returns `True` after an exception in the block. What happens?
- [ ] The exception propagates normally
- [x] The exception is suppressed and execution continues after the `with` block
- [ ] Python raises `RuntimeError`
> A truthy return value from `__exit__` tells Python the exception was handled. That's how `contextlib.suppress` works — and why returning `True` by accident hides real errors.
```
