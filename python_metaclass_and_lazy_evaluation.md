# Python Mastery: From Functions to Metaprogramming

> From functions as values to code that creates classes. Each part uses only what the parts before it explained, so read them in order the first time.

`foundations/07_python_execution_model.md` §3 and §4 introduce scopes, closures and protocols. The short interview versions are the chapters `week2_python/03_decorators_exceptions.md`, `week2_python/04_oop_mro.md` and `week2_python/07_iterators_generators_context.md`. This document is the full reference.

The examples are complete programs with their printed results. They run on Python 3.10 and later, except where a newer version is named.

---

## Table of Contents

1. [Part 1: Foundations - Functions as First-Class Citizens](#part-1-foundations---functions-as-first-class-citizens)
2. [Part 2: Iterators, Generators & Lazy Evaluation](#part-2-iterators-generators--lazy-evaluation)
3. [Part 3: Decorators - The Wrapper Pattern](#part-3-decorators---the-wrapper-pattern)
4. [Part 4: Context Managers - Resource Management](#part-4-context-managers---resource-management)
5. [Part 5: Descriptors - The Hidden Power](#part-5-descriptors---the-hidden-power)
6. [Part 6: Metaclasses - The DNA of Classes](#part-6-metaclasses---the-dna-of-classes)
7. [Part 7: Advanced Metaprogramming](#part-7-advanced-metaprogramming)

---

## Part 1: Foundations - Functions as First-Class Citizens

Decorators, generators and metaclasses look like separate tricks. They all rest on one fact: **a function is an object**, like a string or a list. You can store it, pass it and return it.

### 1.1 What Does "First-Class" Mean?

A value is **first-class** if the language treats it like any other value. For functions this means that you can:

1. assign them to a name,
2. pass them as an argument,
3. return them from another function,
4. store them in a data structure.

```python
def domestic(amount: int) -> int:
    """Fee for a payment inside Switzerland."""
    return 0


def international(amount: int) -> int:
    """Fee for a payment abroad."""
    return max(5, amount // 100)


fees = {"CH": domestic, "XX": international}      # stored, not called

print(fees["XX"](2_000))                          # looked up, then called
print(international.__name__, "|", international.__doc__)
```

```text
20
international | Fee for a payment abroad.
```

The parentheses make the difference. `international` is the function object; `international(2_000)` calls it. The dictionary replaces a chain of `if country == ...` statements, and adding a country means adding an entry.

### 1.2 Higher-Order Functions

A **higher-order function** takes a function as an argument or returns one (or both). `sorted(rows, key=...)` is one you use every day: it calls your function to learn how to compare.

```python
from collections.abc import Callable


def apply_twice(func: Callable[[int], int], value: int) -> int:
    return func(func(value))


def make_multiplier(factor: int) -> Callable[[int], int]:
    def multiplier(x: int) -> int:
        return x * factor
    return multiplier


double = make_multiplier(2)
print(apply_twice(double, 5))
print(sorted(["bob", "Ana", "cleo"], key=str.lower))
```

```text
20
['Ana', 'bob', 'cleo']
```

`Callable[[int], int]` is the type of a function that takes one `int` and returns an `int`.

Look at `make_multiplier`. When `double(5)` runs, the call `make_multiplier(2)` has long finished. How does `double` still know that `factor` is 2? That is the next section.

### 1.3 Closures and Lexical Scoping

**Lexical scoping** means: which variable a name refers to is decided by where the function is **written**, not by where it is called. An inner function can use the variables of the function around it.

A **closure** is an inner function together with the outer variables it uses. Python stores such a variable in a small object called a **cell**. Both functions refer to the cell, so it survives when the outer function returns:

```python
from collections.abc import Callable


def make_multiplier(factor: int) -> Callable[[int], int]:
    def multiplier(x: int) -> int:
        return x * factor
    return multiplier


double = make_multiplier(2)
print(double.__code__.co_freevars)               # names taken from outside
print(double.__closure__[0].cell_contents)       # the value in the cell
```

```text
('factor',)
2
```

This is the mechanism behind every decorator in Part 3: the wrapper is a closure that remembers the original function.

#### The `nonlocal` Keyword

Reading an outer variable works without any keyword. **Assigning** to it doesn't, because an assignment makes a name local to the function. `nonlocal` says: use the variable of the enclosing function.

```python
from collections.abc import Callable


def make_counter() -> Callable[[], int]:
    count = 0

    def increment() -> int:
        nonlocal count          # without this line: UnboundLocalError
        count += 1
        return count

    return increment


first, second = make_counter(), make_counter()
print(first(), first(), second())
```

```text
1 2 1
```

Each call of `make_counter` creates a new cell, so the two counters are independent.

#### Common Closure Pitfall: Late Binding

A closure holds the **variable**, not the value it had at that moment:

```python
wrong = [lambda: i for i in range(3)]
right = [lambda i=i: i for i in range(3)]
print([f() for f in wrong], [f() for f in right])
```

```text
[2, 2, 2] [0, 1, 2]
```

All three functions in `wrong` share one variable `i`. When they are finally called, the loop has ended and `i` is 2. In `right`, `i=i` is a default argument. Defaults are evaluated when the function is **created**, so each function stores its own value. The bug appears in practice when callbacks or tasks are registered in a loop.

### 1.4 The LEGB Rule

When a function reads a name, Python searches four places in this order:

1. **L**ocal: names assigned in the function itself.
2. **E**nclosing: names of the functions around it.
3. **G**lobal: names of the module.
4. **B**uilt-in: `len`, `print` and so on.

Two details that surprise people:

- **Local is decided for the whole function, before it runs.** If there is an assignment to `x` anywhere in the function, `x` is local everywhere in it. Reading it before the assignment raises `UnboundLocalError`, even if a global `x` exists.
- **A class body is not an enclosing scope for its methods.** A method cannot read a class attribute by its bare name; it needs `self.name` or `ClassName.name`.

```python
class Service:
    timeout = 5

    def wait(self) -> str:
        try:
            return str(timeout)          # type: ignore[name-defined]
        except NameError as error:
            return f"{error}; self.timeout = {self.timeout}"


print(Service().wait())
```

```text
name 'timeout' is not defined; self.timeout = 5
```

More on names and scopes: `foundations/07_python_execution_model.md` §3.

---

## Part 2: Iterators, Generators & Lazy Evaluation

A settlement file has 10 GB, and your container has 512 MB of memory. Loading the file is impossible. But you never need all rows at once: you need one row, then the next. **Lazy evaluation** means producing each value only when somebody asks for it.

### 2.1 The Core Philosophy: Eager vs. Lazy

| | Eager (list) | Lazy (generator) |
|--------|--------------|------------------|
| When is the work done? | all at once, at creation | one value at a time, on request |
| Memory | grows with the number of items | constant |
| First result available | after everything is computed | immediately |
| Endless sequences | impossible | possible |
| Can be read twice, `len()`, index | yes | **no** |

```python
import sys

eager = [x * x for x in range(1_000_000)]
lazy = (x * x for x in range(1_000_000))
print(f"list object: {sys.getsizeof(eager):,} bytes (without the integers)")
print(f"generator:   {sys.getsizeof(lazy):,} bytes")
print(sum(lazy), sum(lazy))
```

Output on Python 3.10 (the size of a generator object varies between versions, about 100 to 250 bytes):

```text
list object: 8,448,728 bytes (without the integers)
generator:   104 bytes
333332833333500000 0
```

The last line shows the price. The first `sum` consumed the generator; the second found nothing and returned 0, **without an error**. If you need the values twice, build a list or create the generator again.

### 2.2 The Iterator Protocol

A `for` loop works with files, lists, dictionaries and database cursors, because they all follow one agreement, the **iterator protocol**. It has two roles:

- An **iterable** can be looped over. Its method `__iter__()` returns an iterator.
- An **iterator** remembers the position. Its method `__next__()` returns the next value, or raises `StopIteration` when there is none. Its `__iter__()` returns itself, so an iterator can also be used in a `for` loop.

A book is an iterable; a bookmark is an iterator. Several bookmarks can be in one book.

```python
amounts = [10, 20]

iterator = iter(amounts)             # calls amounts.__iter__()
while True:                          # this is what a for loop does
    try:
        amount = next(iterator)      # calls iterator.__next__()
    except StopIteration:
        break
    print(amount)

print(iter(amounts) is iter(amounts), iter(iterator) is iterator)
```

```text
10
20
False True
```

The last line shows the two roles: a list gives a new iterator each time; an iterator gives itself.

#### Building a Custom Iterator

```python
from collections.abc import Iterator


class CountDown:
    def __init__(self, start: int) -> None:
        self.current = start

    def __iter__(self) -> Iterator[int]:
        return self

    def __next__(self) -> int:
        if self.current < 0:
            raise StopIteration
        self.current -= 1
        return self.current + 1


countdown = CountDown(3)
print(next(countdown), list(countdown), list(countdown))
```

```text
3 [2, 1, 0] []
```

`list()` takes what is left after the first `next`. Then the iterator is exhausted and stays so.

#### Separating Iterable from Iterator (Best Practice)

A container that should be readable many times must return a **new** iterator from `__iter__`. The shortest way is to write `__iter__` as a generator (next section):

```python
from collections.abc import Iterator


class TransactionLog:
    def __init__(self, entries: list[str]) -> None:
        self._entries = entries

    def __iter__(self) -> Iterator[str]:
        for entry in self._entries:
            yield entry


log = TransactionLog(["tx1", "tx2"])
print(list(log), list(log))
```

```text
['tx1', 'tx2'] ['tx1', 'tx2']
```

### 2.3 Generators: The Lazy Powerhouse

A function that contains `yield` is a **generator function**. Calling it does not run its body. It returns a **generator**, an iterator that runs the body piece by piece: until the next `yield`, then it pauses and keeps its local variables and its position.

#### Generator State Machine

```python
from collections.abc import Iterator


def steps() -> Iterator[int]:
    print("  start")
    yield 1
    print("  continue")
    yield 2
    print("  end")


gen = steps()
print("created, nothing has run")
print(next(gen))
print(next(gen))
print(next(gen, "exhausted"))        # second argument: value instead of StopIteration
```

```text
created, nothing has run
  start
1
  continue
2
  end
exhausted
```

The typical use is reading a large file:

```python
import csv
import os
import tempfile
from collections.abc import Iterator


def read_rows(path: str) -> Iterator[dict[str, str]]:
    with open(path, newline="") as file:
        yield from csv.DictReader(file)      # one row at a time


with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as tmp:
    tmp.write("id,amount\n1,10.50\n2,-3.00\n3,7.25\n")

for row in read_rows(tmp.name):
    print(row)
    if row["id"] == "2":
        break                                # the rest is never read
os.unlink(tmp.name)
```

```text
{'id': '1', 'amount': '10.50'}
{'id': '2', 'amount': '-3.00'}
```

⚠️ **Errors come late.** `read_rows("missing.csv")` raises nothing. The `FileNotFoundError` comes at the first `next()`, perhaps in another part of the program. If you want the check at once, split the function: a normal function checks and then returns an inner generator.

⚠️ **The file stays open while the generator is paused.** After the `break`, it is closed when the generator is freed. If you stop early and need certainty, wrap the generator: `with contextlib.closing(read_rows(path)) as rows:`.

### 2.4 Generator Expressions

`(x * x for x in numbers)` is a generator written as an expression, like a list comprehension with round brackets. As the only argument of a function it needs no extra brackets:

```python
payments = [120, -5, 300]
print(sum(p for p in payments if p > 0))
print(any(p < 0 for p in payments))
```

```text
420
True
```

`any` stops at the first true value, so with a generator the remaining elements are never computed. With `any([...])` the whole list would be built first.

### 2.5 Advanced Generator Features

#### `yield from`: Delegating to Sub-generators

`yield from other` passes on every value of another iterable. It saves a loop, and it makes recursion readable:

```python
from collections.abc import Iterator


def flatten(items: list) -> Iterator[int]:
    for item in items:
        if isinstance(item, list):
            yield from flatten(item)
        else:
            yield item


print(list(flatten([1, [2, [3, 4]], 5])))
```

```text
[1, 2, 3, 4, 5]
```

It also forwards `send()` and `throw()` (below) to the inner generator, and its own value is the inner generator's `return` value. `await` was built on this mechanism.

#### `send()`: Two-Way Communication

`yield` is an expression: it can also **receive** a value. `gen.send(x)` continues the generator, and the paused `yield` returns `x`.

```python
from collections.abc import Generator


def running_average() -> Generator[float | None, float, None]:
    total, count = 0.0, 0
    average = None
    while True:
        value = yield average            # give out the average, wait for a value
        total += value
        count += 1
        average = total / count


avg = running_average()
next(avg)                                # run to the first yield
print(avg.send(10), avg.send(20), avg.send(30))
```

```text
10.0 15.0 20.0
```

`Generator[Y, S, R]` names three types: what is yielded, what is sent, what is returned. The first `next()` is needed because a generator that has not started has no `yield` to receive a value. You will rarely write such code today, since async functions replaced most uses. But it explains how an event loop hands results to a coroutine.

#### `throw()` and `close()`: Exception Handling

`gen.throw(error)` raises an exception at the paused `yield`. `gen.close()` raises the special exception `GeneratorExit` there, so that `finally` blocks run:

```python
from collections.abc import Iterator


def worker() -> Iterator[None]:
    try:
        while True:
            try:
                yield
            except ValueError as error:
                print("handled:", error)
    finally:
        print("cleanup")


gen = worker()
next(gen)
gen.throw(ValueError("bad row"))
gen.close()
```

```text
handled: bad row
cleanup
```

Pass an exception **object**. The old form with separate arguments, `throw(ValueError, "bad row")`, is deprecated since Python 3.12.

### 2.6 Async Generators (Python 3.6+)

An `async def` function with `yield` can `await` between its values. You read it with `async for`. It suits data that arrives page by page from the network:

```python
import asyncio
from collections.abc import AsyncIterator


async def fetch_pages(count: int) -> AsyncIterator[list[int]]:
    for page in range(count):
        await asyncio.sleep(0.01)          # stands for an HTTP request
        yield [page * 10, page * 10 + 1]


async def main() -> None:
    print([item async for page in fetch_pages(2) for item in page])


asyncio.run(main())
```

```text
[0, 1, 10, 11]
```

The pages are fetched one after the other. While one is loading, other tasks can run.

### 2.7 Functional Programming Influence

**Functional programming** is a style in which a program is built from functions that transform values and don't change shared state. Languages such as Lisp and Haskell made it popular. Python took over several ideas:

| Idea | Python | Usual spelling today |
|---------|-----------|----------------------|
| transform each element | `map(func, items)` | `(func(x) for x in items)` |
| keep some elements | `filter(pred, items)` | `(x for x in items if pred(x))` |
| combine all into one value | `functools.reduce(func, items, start)` | `sum`, `max`, `any`, or a loop |
| endless sequences | `itertools.count()` | – |

`map`, `filter` and `zip` return iterators, so they are lazy and can be read only once. A comprehension is usually easier to read than `map` with a `lambda`.

```python
from functools import reduce

numbers = [1, 2, 3, 4]
print(list(map(str, numbers)), list(filter(lambda n: n % 2 == 0, numbers)))
print(reduce(lambda acc, n: acc * n, numbers, 1))      # ((((1*1)*2)*3)*4)
```

```text
['1', '2', '3', '4'] [2, 4]
24
```

### 2.8 Generator Chaining (The "Fintech Pipeline")

Generators can feed each other. Each stage does one thing, and each row travels through the whole chain before the next row is read:

```python
from collections.abc import Iterable, Iterator
from decimal import Decimal


def parse(lines: Iterable[str]) -> Iterator[tuple[str, Decimal]]:
    for line in lines:
        print("  parse", line)
        payment_id, amount = line.split(",")
        yield payment_id, Decimal(amount)


def positive(rows: Iterable[tuple[str, Decimal]]) -> Iterator[tuple[str, Decimal]]:
    return (row for row in rows if row[1] > 0)


def with_fee(rows: Iterable[tuple[str, Decimal]]) -> Iterator[tuple[str, Decimal]]:
    for payment_id, amount in rows:
        yield payment_id, amount * Decimal("1.02")


pipeline = with_fee(positive(parse(["a,100", "b,-5", "c,50"])))
print("pipeline built")
for result in pipeline:
    print("save", result)
```

```text
pipeline built
  parse a,100
save ('a', Decimal('102.00'))
  parse b,-5
  parse c,50
save ('c', Decimal('51.00'))
```

Row `a` is parsed **and saved** before `b` is read. So memory stays constant for any file size. (Amounts use `Decimal`, because binary `float` cannot represent values like 0.10 exactly.)

Limits: a generator pipeline runs in one thread, and one row at a time. If the slow part is writing to a database, group the rows into batches (§2.10). An operation that needs all rows, such as sorting, breaks the laziness.

### 2.9 Mastering `itertools`

The standard module `itertools` contains tested building blocks for such pipelines. All of them are lazy.

#### Infinite Iterators

```python
from itertools import count, cycle, islice, repeat

print(list(islice(count(10, 5), 4)))                 # start 10, step 5
print(list(islice(cycle(["red", "green"]), 3)))      # repeats without end
print(list(repeat("retry", 2)))                      # a value n times (or endlessly)
```

```text
[10, 15, 20, 25]
['red', 'green', 'red']
['retry', 'retry']
```

`islice(iterable, n)` takes the first *n* values. Without it, `list(count())` would never end.

#### Finite Iterators

```python
from itertools import accumulate, chain, dropwhile, groupby, islice, pairwise, takewhile

squares = (x * x for x in range(100))
print(list(islice(squares, 3)), list(islice(squares, 3)))     # continues where it stopped
print(list(chain(["a"], ["b", "c"])))                         # several iterables as one
print(list(accumulate([100, -30, 50])))                       # running balance
print(list(pairwise([1, 4, 9])))                              # neighbours
print(list(takewhile(lambda x: x < 5, [1, 3, 7, 2])))         # stops at the first failure
print(list(dropwhile(lambda x: x < 5, [1, 3, 7, 2])))         # skips until the first failure

trades = [("BUY", 1), ("BUY", 2), ("SELL", 3), ("BUY", 4)]
print([(kind, len(list(group))) for kind, group in groupby(trades, key=lambda t: t[0])])
```

```text
[0, 1, 4] [9, 16, 25]
['a', 'b', 'c']
[100, 70, 120]
[(1, 4), (4, 9)]
[1, 3]
[7, 2]
[('BUY', 2), ('SELL', 1), ('BUY', 1)]
```

⚠️ `groupby` groups only **neighbours** with the same key. `BUY` appears twice above. For one group per key, sort by the same key first, or collect in a `dict` of lists.

#### Combinatoric Generators

```python
from itertools import combinations, combinations_with_replacement, permutations, product

print(list(product("AB", "12")))                       # every pair from two inputs
print(list(permutations("ABC", 2)))                    # order matters
print(list(combinations("ABC", 2)))                    # order does not matter
print(list(combinations_with_replacement("AB", 2)))    # an element may repeat
```

```text
[('A', '1'), ('A', '2'), ('B', '1'), ('B', '2')]
[('A', 'B'), ('A', 'C'), ('B', 'A'), ('B', 'C'), ('C', 'A'), ('C', 'B')]
[('A', 'B'), ('A', 'C'), ('B', 'C')]
[('A', 'A'), ('A', 'B'), ('B', 'B')]
```

Their number grows very fast: 10 elements have 3,628,800 full permutations.

### 2.10 Real-World Application: The 10GB CSV Challenge

A favourite interview question: *"Import a 10 GB CSV file into a database with little memory."* The answer has four parts: read lazily, validate and convert each row, insert in **batches**, and don't lose bad rows silently. A batch is a compromise: one insert per row means one network round trip per row; one insert for everything needs all the memory.

```python
import csv
import io
from collections.abc import Iterable, Iterator
from decimal import Decimal, InvalidOperation
from itertools import islice

Row = tuple[str, Decimal]
rejected: list[str] = []


def convert(rows: Iterable[dict[str, str]]) -> Iterator[Row]:
    for row in rows:
        try:
            yield row["id"], Decimal(row["amount"])
        except InvalidOperation:
            rejected.append(row["id"])            # in real code: write to a reject file


def batches(rows: Iterable[Row], size: int) -> Iterator[tuple[Row, ...]]:
    iterator = iter(rows)
    while batch := tuple(islice(iterator, size)):
        yield batch


file = io.StringIO("id,amount\np1,10.00\np2,oops\np3,5.50\np4,1.25\n")   # instead of open(path)
total = 0
for batch in batches(convert(csv.DictReader(file)), size=2):
    total += len(batch)                           # here: INSERT all rows of the batch
    print("insert", [row[0] for row in batch])
print("inserted", total, "rejected", rejected)
```

```text
insert ['p1', 'p3']
insert ['p4']
inserted 3 rejected ['p2']
```

- Memory holds one batch, never the file.
- Python 3.12 has `itertools.batched(rows, 1000)`, which does the same as `batches`.
- What the interviewer asks next: **what if it fails in the middle?** Commit after each batch and store the position, or make the insert repeatable with a unique ID and `INSERT ... ON CONFLICT DO NOTHING` (PostgreSQL skips rows whose key already exists). Then you can start again from the beginning.
- PostgreSQL's `COPY` command loads data much faster than `INSERT`. For a clean file, load it into a temporary table with `COPY` and validate there with SQL.
- pandas can also read in pieces: `pd.read_csv(path, chunksize=10_000)` returns an iterator of DataFrames.

---

## Part 3: Decorators - The Wrapper Pattern

Ten functions should be logged, timed or retried. Writing that code into each of them mixes two concerns and repeats it ten times. A **decorator** is a function that takes a function and returns a replacement, usually one that does something extra around the original.

### 3.1 Basic Function Decorators

```python
from collections.abc import Callable
from typing import Any


def logged(func: Callable[..., Any]) -> Callable[..., Any]:
    print("decorating", func.__name__)

    def wrapper(*args: Any, **kwargs: Any) -> Any:
        print("call", args, kwargs)
        result = func(*args, **kwargs)
        print("result", result)
        return result

    return wrapper


@logged
def add(a: int, b: int) -> int:
    return a + b


print("--- now calling")
add(3, b=4)
```

```text
decorating add
--- now calling
call (3,) {'b': 4}
result 7
```

`@logged` above `def add` is short for `add = logged(add)`. Read the output in that light:

- `logged` runs **once**, when the function is defined, usually at import.
- After that, the name `add` refers to `wrapper`. Every call goes to `wrapper`, which calls the original through its closure (§1.3).
- `*args, **kwargs` accept any arguments and pass them on. `return result` is easy to forget; without it, every decorated function returns `None`.

### 3.2 The Critical Role of `functools.wraps`

After decoration, `add.__name__` is `"wrapper"`, and its docstring is gone. Log messages, documentation tools and frameworks that read the signature then see the wrong function. `functools.wraps(func)` copies name, docstring and other metadata to the wrapper, and stores the original as `__wrapped__`:

```python
import functools
import inspect
from collections.abc import Callable


def traced[**P, R](func: Callable[P, R]) -> Callable[P, R]:
    @functools.wraps(func)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        return func(*args, **kwargs)
    return wrapper


@traced
def transfer(amount: int, currency: str = "CHF") -> bool:
    """Move money."""
    return True


print(transfer.__name__, "|", transfer.__doc__, "|", inspect.signature(transfer))
```

Expected output:

```text
transfer | Move money. | (amount: int, currency: str = 'CHF') -> bool
```

`[**P, R]` (Python 3.12 syntax) declares two type placeholders: `P` for all parameters and `R` for the return type. The annotation says "returns a function with the same signature", so a type checker still finds wrong calls. On older versions, use `ParamSpec("P")` and `TypeVar("R")` from `typing`.

### 3.3 Decorators with Arguments (Parameterized Decorators)

`@retry(attempts=3)` first **calls** `retry(attempts=3)`. Whatever that returns is used as the decorator. So there are three levels: the outer function takes the settings, the middle one takes the function, and the inner one takes the arguments of each call.

```python
import functools
import time
from collections.abc import Callable
from typing import Any


def retry(attempts: int, delay: float, on: type[Exception]) -> Callable[..., Any]:
    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            for attempt in range(1, attempts + 1):
                try:
                    return func(*args, **kwargs)
                except on as error:
                    print(f"attempt {attempt} failed: {error}")
                    if attempt == attempts:
                        raise                       # give up, keep the original error
                    time.sleep(delay * 2 ** (attempt - 1))
        return wrapper
    return decorator


calls = 0


@retry(attempts=3, delay=0.01, on=ConnectionError)
def fetch_rate() -> float:
    global calls
    calls += 1
    if calls < 3:
        raise ConnectionError("timeout")
    return 0.95


print(fetch_rate())
```

```text
attempt 1 failed: timeout
attempt 2 failed: timeout
0.95
```

What a reviewer will check in a retry decorator:

- It catches **only errors that can disappear by themselves**. Repeating after a `ValueError` is pointless.
- The waiting time grows after each failure (*exponential backoff*). In production add a random part, so that many clients don't repeat at the same moment.
- The repeated call must be **idempotent**: doing it twice has the same effect as once. A payment that is sent again after a timeout may be executed twice.

### 3.4 Decorators for Methods (Handling `self`)

A wrapper written as a **function** works on methods without changes. When you call `calc.add(3, 4)`, Python inserts the instance as the first argument, and `*args` receives `(calc, 3, 4)`. The mechanism that inserts it is a descriptor (§5.2).

A decorator for an `async def` function needs its own version: the wrapper must be `async def` and use `await func(...)`. A normal wrapper would measure only the creation of the coroutine, not its run.

### 3.5 Class Decorators

A decorator can also receive a **class**. It is called once after the class is created, may change it, and returns it. `@dataclass` works this way: it reads the annotations and adds `__init__`, `__repr__` and `__eq__`.

```python
handlers: dict[str, type] = {}


def register[T: type](cls: T) -> T:
    handlers[cls.__name__] = cls
    return cls


@register
class PaymentSettled: ...


print(handlers)
```

Expected output:

```text
{'PaymentSettled': <class '__main__.PaymentSettled'>}
```

⚠️ You often see a `@singleton` decorator that replaces the class with a function returning one stored instance. Then the name no longer refers to a class: `isinstance(x, Database)` raises a `TypeError`, and nobody can inherit from it. The plain Python solution for "one shared object" is a module-level instance, or a function with `@functools.cache` that creates it on first use.

### 3.6 Decorator Stacking and Order

```python
import functools
from collections.abc import Callable


def tag(name: str) -> Callable[[Callable[[], None]], Callable[[], None]]:
    def decorator(func: Callable[[], None]) -> Callable[[], None]:
        @functools.wraps(func)
        def wrapper() -> None:
            print(name, "before")
            func()
            print(name, "after")
        return wrapper
    return decorator


@tag("outer")
@tag("inner")
def work() -> None:
    print("work")


work()
```

```text
outer before
inner before
work
inner after
outer after
```

It means `work = tag("outer")(tag("inner")(work))`. Decorators are **applied** from bottom to top, and the call passes through them from top to bottom.

Order can be a security question. With `@cache` above `@require_login`, the cache answers first and may give a protected result to somebody who is not logged in. The check must be outermost.

### 3.7 Class-Based Decorators

An object with `__call__` can be called like a function, so a class can be a decorator. It is useful when the wrapper has state that others should read:

```python
import functools
from collections.abc import Callable
from types import MethodType
from typing import Any


class CountCalls:
    def __init__(self, func: Callable[..., Any]) -> None:
        functools.update_wrapper(self, func)      # what wraps() does, for an object
        self.func = func
        self.calls = 0

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        self.calls += 1
        return self.func(*args, **kwargs)

    def __get__(self, obj: object, owner: type | None = None) -> Any:
        return self if obj is None else MethodType(self, obj)


class Gateway:
    @CountCalls
    def charge(self, amount: int) -> str:
        return f"charged {amount}"


gateway = Gateway()
print(gateway.charge(10), gateway.charge(20), Gateway.charge.calls)
```

```text
charged 10 charged 20 2
```

⚠️ Without `__get__` this fails on methods with `missing 1 required positional argument`. Functions insert `self` by themselves; an ordinary object doesn't. `MethodType(self, obj)` builds the same kind of bound method. §5.2 explains `__get__`. If this seems too much, use a function as a decorator and store the counter as an attribute: `wrapper.calls = 0`.

### 3.8 Practical Decorator Patterns

#### Authentication Decorator

```python
import functools
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any


@dataclass
class User:
    name: str
    permissions: set[str] = field(default_factory=set)


@dataclass
class Request:
    user: User | None


def require(permission: str) -> Callable[..., Any]:
    def decorator(view: Callable[..., Any]) -> Callable[..., Any]:
        @functools.wraps(view)
        def wrapper(request: Request, *args: Any, **kwargs: Any) -> Any:
            if request.user is None:
                return 401                     # not logged in
            if permission not in request.user.permissions:
                return 403                     # logged in, but not allowed
            return view(request, *args, **kwargs)
        return wrapper
    return decorator


@require("refund")
def refund(request: Request, payment_id: int) -> int:
    return 200


print(refund(Request(None), 1), refund(Request(User("ana")), 1),
      refund(Request(User("ben", {"refund"})), 1))
```

```text
401 403 200
```

#### Memoization (Caching) Decorator

**Memoization** stores the result for each combination of arguments and returns it when the same call comes again. Write it once to understand it, then use the standard library:

```python
import functools
from collections.abc import Callable
from typing import Any


def memoize(func: Callable[..., Any]) -> Callable[..., Any]:
    cache: dict[Any, Any] = {}

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        key = (args, tuple(sorted(kwargs.items())))      # must be hashable
        if key not in cache:
            cache[key] = func(*args, **kwargs)
        return cache[key]
    return wrapper


@memoize
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)


@functools.lru_cache(maxsize=1000)
def country_of(iban: str) -> str:
    return iban[:2]


print(fib(90))
country_of("CH93"), country_of("CH93")
print(country_of.cache_info())
```

```text
2880067194370816120
CacheInfo(hits=1, misses=1, maxsize=1000, currsize=1)
```

Without the cache, `fib(90)` would need billions of billions of calls. `lru_cache` removes the **least recently used** entry when it is full; `functools.cache` has no limit. Four traps:

- The arguments must be hashable. A list raises `TypeError`.
- There is no expiry. An exchange rate would stay the same until the process restarts.
- Each process has its own cache. For a cache shared by several servers, use Redis.
- On a **method**, the cache also stores `self`, so instances are never freed until their entry leaves the cache. For a value per instance, use `functools.cached_property` (§5.4).

---

## Part 4: Context Managers - Resource Management

A connection must go back to the pool, a lock must be released, a transaction must end, **also when an exception occurs in between**. `try` / `finally` can do that, but it must be written correctly at every place. A **context manager** puts the pair "acquire, release" into one object, and `with` guarantees the second half.

### 4.1 The `with` Statement Protocol

An object works with `with` if its class has two methods: `__enter__()` runs at the start, and its return value goes to the name after `as`. `__exit__()` runs at the end, whatever happened.

`with expression as var: body` does the same as this:

```text
manager = expression
var = type(manager).__enter__(manager)
try:
    body
except BaseException as e:
    if not type(manager).__exit__(manager, type(e), e, e.__traceback__):
        raise                        # falsy return value: the exception continues
else:
    type(manager).__exit__(manager, None, None, None)
```

- `__exit__` receives the exception as three arguments (class, object, traceback), or three times `None`.
- If it returns a true value, the exception is **suppressed**, and the program continues after the block. Returning nothing means `None`, so the exception continues. That is what you want almost always.
- `return`, `break` and `continue` inside the block also run `__exit__`.
- If `__enter__` itself fails, `__exit__` is not called: nothing was acquired.

### 4.2 Implementing Custom Context Managers

#### Class-Based Implementation

A transaction either saves everything or nothing. `sqlite3` is a small database in the standard library, so the example runs without setup:

```python
import sqlite3
from types import TracebackType


class Transaction:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self.connection = connection

    def __enter__(self) -> sqlite3.Connection:
        self.connection.execute("BEGIN")
        return self.connection

    def __exit__(self, exc_type: type[BaseException] | None, exc: BaseException | None,
                 tb: TracebackType | None) -> None:
        if exc is None:
            self.connection.execute("COMMIT")
        else:
            print("rollback:", exc)
            self.connection.execute("ROLLBACK")


db = sqlite3.connect(":memory:", isolation_level=None)      # we manage transactions ourselves
db.execute("CREATE TABLE account (name TEXT, balance INTEGER CHECK (balance >= 0))")
db.execute("INSERT INTO account VALUES ('ana', 100), ('ben', 0)")

try:
    with Transaction(db) as conn:
        conn.execute("UPDATE account SET balance = balance + 150 WHERE name = 'ben'")
        conn.execute("UPDATE account SET balance = balance - 150 WHERE name = 'ana'")
except sqlite3.IntegrityError:
    print("transfer refused")
print(db.execute("SELECT * FROM account").fetchall())
```

```text
rollback: CHECK constraint failed: balance >= 0
transfer refused
[('ana', 100), ('ben', 0)]
```

Ben's update had already been executed. The rollback removed it, and the exception still reached the caller.

#### Generator-Based Implementation with `@contextmanager`

For simple cases a generator is shorter. `contextlib.contextmanager` turns it into a context manager: everything before `yield` is `__enter__`, the yielded value goes to `as`, everything after it is `__exit__`.

```python
import time
from collections.abc import Iterator
from contextlib import contextmanager


@contextmanager
def timer(label: str) -> Iterator[None]:
    start = time.perf_counter()
    try:
        yield
    finally:
        print(f"{label}: {time.perf_counter() - start:.1f}s")


try:
    with timer("query"):
        time.sleep(0.1)
        raise RuntimeError("connection lost")
except RuntimeError as error:
    print("caller sees:", error)
```

```text
query: 0.1s
caller sees: connection lost
```

⚠️ **The `try` / `finally` is not optional.** An exception in the block is raised inside the generator at the `yield`. Without `finally`, the code after `yield` is skipped, and the resource is never released.

The standard library has ready-made ones: `tempfile.TemporaryDirectory()`, `contextlib.closing(x)` (calls `x.close()`), and `contextlib.redirect_stdout(target)`.

### 4.3 Exception Handling in Context Managers

A context manager may handle an exception. In the generator form you catch it around the `yield`. The standard library offers the most common case:

```python
import os
from contextlib import suppress

with suppress(FileNotFoundError):
    os.remove("does_not_exist.txt")
    print("this line is skipped")
print("continues here")
```

```text
continues here
```

The rest of the block after the failing line is **not** executed. So keep such blocks to one statement, and name the exact exception. `suppress(Exception)` hides real bugs.

### 4.4 Async Context Managers

Opening a database connection needs the network, so entering and leaving must be able to `await`. `async with` uses `__aenter__` and `__aexit__`, and `@asynccontextmanager` is the generator form. A runnable example with a transaction is in `python_concurrency.md` §8.7.

One detail for shutdown and timeouts: when a task is cancelled inside the block, `CancelledError` is raised there, and the cleanup runs. If the cleanup itself awaits something slow, give it a timeout.

### 4.5 `ExitStack`: Dynamic Context Management

With a fixed number of resources, write `with open(a) as f, open(b) as g:`. If the number is known only at run time, use `ExitStack`. It collects context managers and callbacks and runs them in **reverse** order at the end, like a stack:

```python
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager


@contextmanager
def connection(name: str) -> Iterator[str]:
    if name == "db3":
        raise ConnectionError("db3 is down")
    print("open", name)
    try:
        yield name
    finally:
        print("close", name)


try:
    with ExitStack() as stack:
        stack.callback(print, "last action")
        connections = [stack.enter_context(connection(n)) for n in ("db1", "db2", "db3")]
except ConnectionError as error:
    print("error:", error)
```

```text
open db1
open db2
close db2
close db1
last action
error: db3 is down
```

This is the point of the tool: the third connection failed, and the two that were already open are closed correctly.

### 4.6 Reentrant vs Reusable Context Managers

How often may you enter the same object?

| Kind | Meaning | Example |
|---|---|---|
| single use | one `with`, then it is finished | objects from `@contextmanager`, open files |
| reusable | several `with` blocks, one after the other | `threading.Lock` |
| reentrant | also nested inside itself | `threading.RLock`, `contextlib.suppress` |

```python
from collections.abc import Iterator
from contextlib import contextmanager


@contextmanager
def step() -> Iterator[None]:
    print("step")
    yield


once = step()
with once:
    pass
try:
    with once:
        pass
except (RuntimeError, AttributeError) as error:
    print("second use fails:", type(error).__name__)
```

```text
step
second use fails: AttributeError
```

(The exact exception type depends on the version.) Call the function again for each `with`: `with step():`.

When you write a class, remember that a value stored in `self` during `__enter__` is overwritten by a nested use. A timer that keeps `self.start` is reusable but not reentrant.

---

## Part 5: Descriptors - The Hidden Power

`obj.name` looks like reading a value from a box. In fact it may run code: a `@property` computes, a method inserts `self`, a Django field gives you a database value. One mechanism is behind all of them.

### 5.1 The Descriptor Protocol

A **descriptor** is an object that is stored **in a class** and controls what happens when that attribute is accessed on an instance. It has at least one of these methods:

| Method | Called for |
|---|---|
| `__get__(self, obj, owner)` | reading `obj.attr`; `owner` is the class |
| `__set__(self, obj, value)` | `obj.attr = value` |
| `__delete__(self, obj)` | `del obj.attr` |
| `__set_name__(self, owner, name)` | once, when the class is created; tells the descriptor its attribute name |

The problem it solves: a rule for several attributes, without writing the same property three times.

```python
from typing import Any


class Positive:
    def __set_name__(self, owner: type, name: str) -> None:
        self.name = name

    def __get__(self, obj: Any, owner: type | None = None) -> Any:
        if obj is None:                       # accessed on the class: Payment.amount
            return self
        return obj.__dict__[self.name]

    def __set__(self, obj: Any, value: int) -> None:
        if value <= 0:
            raise ValueError(f"{self.name} must be positive, got {value}")
        obj.__dict__[self.name] = value


class Payment:
    amount = Positive()
    limit = Positive()

    def __init__(self, amount: int, limit: int) -> None:
        self.amount = amount                  # runs Positive.__set__
        self.limit = limit


payment = Payment(100, 500)
print(payment.amount, payment.__dict__)
try:
    payment.amount = -5
except ValueError as error:
    print("ValueError:", error)
```

```text
100 {'amount': 100, 'limit': 500}
ValueError: amount must be positive, got -5
```

There is **one** `Positive` object per attribute, shared by all payments. So the value must be stored in the instance (`obj.__dict__`), not in `self`. Storing it in `self` is the classic beginner's error: all instances would share one value.

### 5.2 Data vs Non-Data Descriptors

A **data descriptor** defines `__set__` or `__delete__`. A **non-data descriptor** defines only `__get__`. The difference decides who wins when the instance has an entry with the same name. For `obj.x`, Python searches in this order:

1. a **data descriptor** `x` in the class (or its base classes);
2. `x` in the instance's own `__dict__`;
3. a **non-data descriptor** or a plain value `x` in the class;
4. the method `__getattr__`, if the class defines one; otherwise `AttributeError`.

```python
class Data:
    def __get__(self, obj: object, owner: type) -> str:
        return "descriptor"

    def __set__(self, obj: object, value: str) -> None: ...


class NonData:
    def __get__(self, obj: object, owner: type) -> str:
        return "descriptor"


class Demo:
    a = Data()
    b = NonData()


demo = Demo()
demo.__dict__.update(a="instance", b="instance")
print(demo.a, demo.b)
```

```text
descriptor instance
```

**Functions are non-data descriptors.** This is how methods work. `obj.method` finds a function in the class and calls its `__get__`, which returns a **bound method**: the function together with `obj`, so that `obj` becomes the first argument.

```python
class Calc:
    def add(self, x: int) -> int:
        return x + 1


calc = Calc()
bound = Calc.__dict__["add"].__get__(calc, Calc)       # what calc.add does
print(bound(1), bound.__self__ is calc, type(Calc.__dict__["add"]).__name__)
```

```text
2 True function
```

`staticmethod` and `classmethod` are descriptors too. The first returns the function unchanged; the second binds the class instead of the instance.

### 5.3 How `@property` Works

`property` is a data descriptor, written in C. Its core in Python:

```python
from collections.abc import Callable
from typing import Any


class Property:
    def __init__(self, fget: Callable[[Any], Any],
                 fset: Callable[[Any, Any], None] | None = None) -> None:
        self.fget, self.fset = fget, fset

    def __get__(self, obj: Any, owner: type | None = None) -> Any:
        return self if obj is None else self.fget(obj)

    def __set__(self, obj: Any, value: Any) -> None:
        if self.fset is None:
            raise AttributeError("property has no setter")
        self.fset(obj, value)

    def setter(self, fset: Callable[[Any, Any], None]) -> "Property":
        return Property(self.fget, fset)          # a new object with both functions


class Account:
    def __init__(self) -> None:
        self._cents = 1050

    @Property
    def balance(self) -> float:
        return self._cents / 100

    @balance.setter
    def balance(self, value: float) -> None:
        self._cents = round(value * 100)


account = Account()
account.balance = 20.5
print(account.balance, account._cents)
```

```text
20.5 2050
```

`@Property` above the first `balance` means `balance = Property(balance)`. `@balance.setter` then calls the method `setter` of that object and stores the result under the same name.

Even a property without a setter is a data descriptor, because `__set__` exists and raises the error. That is why you cannot overwrite it through the instance.

### 5.4 Practical Descriptor Patterns

#### Type-Validated Attributes

Extend §5.1 with a type check: `if not isinstance(value, self.expected): raise TypeError(...)`. Know one trap: `isinstance(True, int)` is `True`, because `bool` is a subclass of `int`. For real input validation use a library such as Pydantic, which also reports all errors together.

#### Lazy/Cached Property

A non-data descriptor loses against the instance's `__dict__` (step 2 before step 3). That gives an elegant cache: compute at the first access, store the result in the instance under the **same name**, and the descriptor is never asked again.

```python
from collections.abc import Callable
from typing import Any


class lazy:
    def __init__(self, func: Callable[[Any], Any]) -> None:
        self.func = func

    def __set_name__(self, owner: type, name: str) -> None:
        self.name = name

    def __get__(self, obj: Any, owner: type | None = None) -> Any:
        if obj is None:
            return self
        value = obj.__dict__[self.name] = self.func(obj)
        return value


class Report:
    @lazy
    def total(self) -> int:
        print("computing")
        return sum(range(1000))


report = Report()
print(report.total, report.total)
```

```text
computing
499500 499500
```

The standard library has this as `functools.cached_property`. `del report.total` clears the cached value. It needs an instance `__dict__`, so it does not work with `__slots__`. Since Python 3.12 it no longer takes a lock, so two threads may compute the value twice.

#### Descriptors in ORMs

An **ORM** (object-relational mapper) maps classes to database tables. When you write `User.name == "Ana"` in SQLAlchemy, `User.name` is read on the class, so the descriptor's `__get__` receives `obj=None` and returns an object that can build SQL. On an instance, `user.name` returns the value. Django uses descriptors for foreign keys: `order.customer` runs a query at the first access and keeps the result. That is the origin of the "N+1 queries" problem: a loop over 100 orders that reads `order.customer` runs 100 extra queries. A small ORM follows in §7.8.

---

## Part 6: Metaclasses - The DNA of Classes

A framework wants to know every model you define, or wants to turn class attributes into table columns, without you calling a registration function. It needs code that runs **when a class is created**. Python offers three places for such code. From simple to powerful: a class decorator (§3.5), `__init_subclass__` (§6.5) and a metaclass.

### 6.1 Understanding `type()`

An object is created by calling its class: `Payment()`. A class is an object too. So what is called to create a class? Its **metaclass**: the class of a class. By default that is `type`.

`type` therefore has two uses. With one argument it returns the class of an object. With three it creates a class: name, base classes, and a dictionary of attributes.

```python
Payment = type("Payment", (), {"currency": "CHF", "label": lambda self: f"in {self.currency}"})

payment = Payment()
print(payment.label())
print(type(payment).__name__, "→", type(Payment).__name__, "→", type(type).__name__)
```

```text
in CHF
Payment → type → type
```

The instance's class is `Payment`, the class of `Payment` is `type`, and `type` is its own class. A `class` statement does the same as this call, with nicer syntax.

### 6.2 How Classes Are Created

For `class Payment(Base, metaclass=Meta): ...` Python does the following:

1. **Choose the metaclass:** the one given explicitly, or the one of the base classes, otherwise `type`.
2. **`Meta.__prepare__(name, bases)`** returns the dictionary, called the *namespace*, that will collect the attributes. Normally an empty `dict`.
3. **Run the class body** like a small function. Each assignment and each `def` becomes an entry in the namespace.
4. **Call `Meta(name, bases, namespace)`.** This runs `Meta.__new__`, which creates the class object, and then `Meta.__init__`.
5. While it creates the class, `type.__new__` calls **`__set_name__`** on every descriptor in the namespace, and then **`__init_subclass__`** of the parent class.
6. Class decorators are applied, and the result is stored under the class name.

Step 3 explains why you can use `if`, loops and function calls in a class body, and why they run at import time.

### 6.3 Creating a Custom Metaclass

A metaclass is a subclass of `type`. Its methods receive the **class** where normal methods receive the instance:

```python
from typing import Any


class Meta(type):
    def __new__(mcs, name: str, bases: tuple[type, ...], namespace: dict[str, Any]) -> "Meta":
        own = [key for key in namespace if not key.startswith("__")]
        print("1. __new__  creates", name, own)
        return super().__new__(mcs, name, bases, namespace)

    def __init__(cls, name: str, bases: tuple[type, ...], namespace: dict[str, Any]) -> None:
        super().__init__(name, bases, namespace)
        print("2. __init__ initialises", cls.__name__)

    def __call__(cls, *args: Any, **kwargs: Any) -> Any:
        print("3. __call__ makes an instance of", cls.__name__)
        return super().__call__(*args, **kwargs)


class Payment(metaclass=Meta):
    currency = "CHF"

    def __init__(self, amount: int) -> None:
        self.amount = amount


print("--- class is ready")
print(Payment(100).amount)
```

```text
1. __new__  creates Payment ['currency']
2. __init__ initialises Payment
--- class is ready
3. __call__ makes an instance of Payment
100
```

| Method of the metaclass | Runs | Use it to |
|---|---|---|
| `__new__` | once per class, before the class exists | change or check the namespace |
| `__init__` | once per class, after it exists | register the class |
| `__call__` | at **every** `Payment(...)` | control how instances are created |

`Payment(100)` is an ordinary call of the object `Payment`, so Python uses `__call__` of its class, the metaclass. `type.__call__` runs `Payment.__new__` and then `Payment.__init__`.

Subclasses inherit the metaclass. That is powerful and dangerous: whoever inherits from your class gets your metaclass too. If two base classes have unrelated metaclasses, creation fails:

```python
class MetaA(type): ...
class MetaB(type): ...
class A(metaclass=MetaA): ...
class B(metaclass=MetaB): ...


try:
    class Both(A, B): ...
except TypeError as error:
    print(str(error).split(":")[0])
```

```text
metaclass conflict
```

The repair is a metaclass that inherits from both. This conflict is the main practical argument for `__init_subclass__`.

⚠️ **Version note for code that reads annotations.** Since Python 3.14 annotations are evaluated lazily (PEP 649): they are computed only when somebody asks. So `namespace["__annotations__"]` no longer exists inside `Meta.__new__` (except in a module with `from __future__ import annotations`). Create the class first and then read `cls.__annotations__`, or use the module `annotationlib`.

### 6.4 `__prepare__`: Custom Class Namespaces

`__prepare__` can return a special dictionary, and so change what happens **while** the class body runs. Older articles use it to remember the order of attributes. That is unnecessary: a normal class namespace keeps the order since Python 3.6. A use that still makes sense is to forbid duplicates, which Python otherwise accepts silently:

```python
from typing import Any


class NoDuplicates(dict[str, Any]):
    def __setitem__(self, key: str, value: Any) -> None:
        if key in self and not key.startswith("__"):
            raise TypeError(f"{key!r} is defined twice")
        super().__setitem__(key, value)


class StrictMeta(type):
    @classmethod
    def __prepare__(mcs, name: str, bases: tuple[type, ...], **kwargs: Any) -> NoDuplicates:
        return NoDuplicates()

    def __new__(mcs, name: str, bases: tuple[type, ...], namespace: dict[str, Any]) -> "StrictMeta":
        return super().__new__(mcs, name, bases, dict(namespace))


try:
    class PaymentTest(metaclass=StrictMeta):
        def test_refund(self) -> None: ...
        def test_refund(self) -> None: ...      # copy and paste error
except TypeError as error:
    print("TypeError:", error)
```

```text
TypeError: 'test_refund' is defined twice
```

`enum.Enum` uses the same technique to reject duplicate member names.

### 6.5 `__init_subclass__`: The Modern Alternative

Since Python 3.6 a **normal base class** can react when somebody inherits from it. `__init_subclass__` is called with the new subclass. Extra words in the class line arrive as arguments:

```python
from typing import Any


class Exporter:
    registry: dict[str, type["Exporter"]] = {}

    def __init_subclass__(cls, *, format: str, **kwargs: Any) -> None:
        super().__init_subclass__(**kwargs)
        if not hasattr(cls, "export"):
            raise TypeError(f"{cls.__name__} must define export()")
        Exporter.registry[format] = cls


class CsvExporter(Exporter, format="csv"):
    def export(self) -> str:
        return "a,b"


print(Exporter.registry["csv"]().export())
try:
    class Broken(Exporter, format="xml"): ...
except TypeError as error:
    print("TypeError:", error)
```

```text
a,b
TypeError: Broken must define export()
```

The mistake is reported when the module is imported, not when the first customer asks for XML.

| Need | Tool |
|-----------------------------|--------------------|
| change one class | class decorator |
| react to every subclass: register, check, add attributes | `__init_subclass__` |
| let attributes know their own name | `__set_name__` in a descriptor |
| require methods | `abc.ABC` with `@abstractmethod` |
| change the namespace while the body runs | metaclass, `__prepare__` |
| change what `ClassName(...)` does, or behaviour of the class itself (`len(MyClass)`, iteration over it) | metaclass |

### 6.6 Metaclass Patterns

You should recognise these patterns in existing code, and know the simpler choice.

#### Pattern 1: Strict Interface Enforcer

A metaclass checks in `__new__` that all required methods exist. The standard library already has it: `abc.ABC` uses the metaclass `ABCMeta`. A class with unfinished abstract methods can be defined but not instantiated:

```python
from abc import ABC, abstractmethod


class Gateway(ABC):
    @abstractmethod
    def charge(self, amount: int) -> str: ...


class Incomplete(Gateway): ...


try:
    Incomplete()
except TypeError as error:
    print(error)
```

Output on Python 3.10 (the wording differs slightly in newer versions):

```text
Can't instantiate abstract class Incomplete with abstract method charge
```

#### Pattern 2: Automatic Registration (Framework Pattern)

`Meta.__init__` adds each new class to a dictionary. Django's `Model` works this way, which is how it knows all tables. For your own code, `__init_subclass__` (§6.5) is enough.

⚠️ With any automatic registration, a class is registered only when its module is **imported**. A plugin in a file that nobody imports doesn't exist. Frameworks therefore have a discovery step that imports all modules.

#### Pattern 3: Singleton

```python
import threading
from typing import Any


class SingletonMeta(type):
    _instances: dict[type, Any] = {}
    _lock = threading.Lock()

    def __call__(cls, *args: Any, **kwargs: Any) -> Any:
        with SingletonMeta._lock:
            if cls not in SingletonMeta._instances:
                SingletonMeta._instances[cls] = super().__call__(*args, **kwargs)
        return SingletonMeta._instances[cls]


class Config(metaclass=SingletonMeta):
    def __init__(self, env: str) -> None:
        self.env = env


print(Config("prod") is Config("test"), Config("dev").env)
```

```text
True prod
```

It overrides `__call__`, so `Config(...)` returns the stored instance. The lock prevents two threads from creating two. Look at the second value: the arguments `"test"` and `"dev"` were **silently ignored**. That, and the fact that tests cannot easily replace a global object, are the reasons to prefer a module-level instance or passing the object as an argument.

#### Pattern 4: Attribute Injection (Ghost Methods)

A metaclass can add methods that nobody wrote, for example a `find_by_<field>` for each field. It is technically easy (`namespace[name] = function`) and costly in daily work: editors cannot complete these methods, type checkers don't know them, and a search in the code finds nothing. If you create functions in a loop, remember late binding (§1.3).

#### Pattern 5: Method Naming Conventions

A metaclass could refuse class definitions that break a style rule. A linter such as Ruff does that without running the code, and it doesn't stop the production service from starting. Use metaclasses for behaviour, not for style.

### 6.7 Combining Decorators and Metaclasses

A question from interviews: *"Apply a decorator to all methods of a class."* `__init_subclass__` is sufficient:

```python
import functools
import inspect
from collections.abc import Callable
from typing import Any


def audited(func: Callable[..., Any]) -> Callable[..., Any]:
    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        print("audit:", func.__qualname__)
        return func(*args, **kwargs)
    return wrapper


class Audited:
    def __init_subclass__(cls, **kwargs: Any) -> None:
        super().__init_subclass__(**kwargs)
        for name, value in list(vars(cls).items()):
            if inspect.isfunction(value) and not name.startswith("_"):
                setattr(cls, name, audited(value))


class Refunds(Audited):
    fee = 5

    def approve(self, amount: int) -> int:
        return amount - self.fee

    @staticmethod
    def currency() -> str:
        return "CHF"


print(Refunds().approve(100), Refunds().currency())
```

```text
audit: Refunds.approve
95 CHF
```

`inspect.isfunction` matters. Many examples test `callable(value)`. That is also true for nested classes and, since Python 3.10, for `staticmethod` objects. Wrapping those in a plain function breaks them.

### 6.8 Runtime Type Validation with Metaclasses

Python does not check annotations at run time. The same technique can wrap each method with a check: `inspect.signature(func).bind(*args, **kwargs)` maps the arguments to their parameter names, and `typing.get_type_hints(func)` returns the annotations. A minimal decorator:

```python
import functools
import inspect
from collections.abc import Callable
from typing import Any, get_type_hints


def checked(func: Callable[..., Any]) -> Callable[..., Any]:
    signature = inspect.signature(func)

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        hints = get_type_hints(func)
        for name, value in signature.bind(*args, **kwargs).arguments.items():
            expected = hints.get(name)
            if isinstance(expected, type) and not isinstance(value, expected):
                raise TypeError(f"{name} must be {expected.__name__}, got {type(value).__name__}")
        return func(*args, **kwargs)
    return wrapper


@checked
def charge(amount: int, currency: str) -> str:
    return f"{amount} {currency}"


print(charge(100, "CHF"))
try:
    charge("100", "CHF")
except TypeError as error:
    print("TypeError:", error)
```

```text
100 CHF
TypeError: amount must be int, got str
```

It covers only simple classes. A type such as `list[int]` cannot be used with `isinstance` at all, and checking every element of a list on each call is slow. In real projects, validate at the **border** of the system (HTTP input, messages, files) with Pydantic, and let a static type checker such as mypy check the calls inside.

---

## Part 7: Advanced Metaprogramming

**Metaprogramming** means code that creates or changes code. The tools below are what test frameworks, linters and ORMs are made of. In application code you will rarely need them. In an interview it is enough to know what each does, what it is used for and what its danger is.

### 7.1 `exec()` and `compile()`: Dynamic Code Execution

- `eval(text)` computes one **expression** and returns its value.
- `exec(text, namespace)` runs **statements**. New names go into the dictionary `namespace`.
- `compile(text, filename, mode)` translates the text to a code object (bytecode) once, so that it can be run many times.

```python
from typing import Any

namespace: dict[str, Any] = {}
exec("def fee(amount): return amount * rate", namespace)
namespace["rate"] = 2                          # the function reads its globals from here
print(namespace["fee"](50))

rule = compile("amount > 1000 and country != 'CH'", "<rule>", "eval")
print([eval(rule, {"amount": a, "country": "DE"}) for a in (500, 5000)])
```

```text
100
[False, True]
```

The standard library uses `exec` with text that it builds itself: `@dataclass` generates the source of `__init__` and executes it, which makes the generated method as fast as a handwritten one.

⚠️ **Never pass user input to `eval` or `exec`.** It gives the user the full power of your process. Restricting the namespace, for example with `{"__builtins__": {}}`, does not make it safe; many ways around it are known. To read literal values (numbers, strings, lists, dicts) from text, use `ast.literal_eval` or JSON.

### 7.2 Abstract Syntax Tree (AST) Manipulation

Before Python creates bytecode, it turns the source into an **abstract syntax tree**: a tree of objects in which every node is a piece of syntax. `x = 1 + 2` becomes:

```text
Assign
├── targets: Name "x"
└── value:   BinOp
             ├── left:  Constant 1
             ├── op:    Add
             └── right: Constant 2
```

The module `ast` gives you this tree **without running the code**. Linters, formatters and security scanners work on it. A small check that finds `float(...)` calls in payment code:

```python
import ast

SOURCE = """
def total(rows):
    result = 0
    for row in rows:
        result += float(row["amount"])
    return result
"""


class FloatFinder(ast.NodeVisitor):
    def visit_Call(self, node: ast.Call) -> None:
        if isinstance(node.func, ast.Name) and node.func.id == "float":
            print(f"line {node.lineno}: use Decimal, not float: {ast.unparse(node)}")
        self.generic_visit(node)                 # continue with the children


FloatFinder().visit(ast.parse(SOURCE))
```

```text
line 5: use Decimal, not float: float(row['amount'])
```

`NodeVisitor` walks the tree and calls `visit_<NodeType>` for each node of that type. Without `generic_visit`, the search would not go into nested calls. `ast.dump(tree, indent=2)` prints the whole tree, which helps you to find the right node type.

#### AST Transformation

`ast.NodeTransformer` works in the same way, but each method returns the replacement for its node:

```python
import ast


class ConstantFolder(ast.NodeTransformer):
    def visit_BinOp(self, node: ast.BinOp) -> ast.expr:
        self.generic_visit(node)                 # children first
        match node:
            case ast.BinOp(ast.Constant(int(a)), ast.Mult(), ast.Constant(int(b))):
                return ast.copy_location(ast.Constant(a * b), node)
        return node


tree = ConstantFolder().visit(ast.parse("timeout = 60 * 60 * n"))
print(ast.unparse(tree))
```

```text
timeout = 3600 * n
```

`copy_location` copies the line number to the new node; `compile` requires one. The best-known user of this technique is **pytest**. It rewrites the `assert` statements in your tests, so that a failure shows the values on both sides.

### 7.3 Import Hooks

`import payments` does this:

1. Look into the dictionary `sys.modules`. If the module is there, use it. That is why a module's code runs only once per process.
2. Otherwise ask each **finder** in the list `sys.meta_path`: "do you know this name?" The standard finder searches the directories in `sys.path`.
3. The finder returns a *spec*, which names a **loader**. The loader creates the module and executes its code.

You can add your own finder. This one creates modules from a dictionary; a real one could read from an archive or decrypt files:

```python
import importlib.abc
import importlib.machinery
import sys
from collections.abc import Sequence
from types import ModuleType

SOURCES = {"virtual_fees": "def fee(x): return x // 100"}


class DictImporter(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name: str, path: Sequence[str] | None,
                  target: ModuleType | None = None) -> importlib.machinery.ModuleSpec | None:
        return importlib.machinery.ModuleSpec(name, self) if name in SOURCES else None

    def exec_module(self, module: ModuleType) -> None:
        exec(SOURCES[module.__name__], module.__dict__)


sys.meta_path.append(DictImporter())
import virtual_fees                              # type: ignore[import-not-found]  # noqa: E402

print(virtual_fees.fee(2500), "virtual_fees" in sys.modules)
```

```text
25 True
```

**Lazy imports.** Importing a large library can take a second, and a command-line tool may not need it in most calls. The classic solution is an `import` inside the function that needs it. Python 3.15 adds a keyword (PEP 810):

```text
lazy import pandas          # nothing is loaded here
...
pandas.read_csv(path)       # the module is loaded at its first use
```

It is allowed only at module level, not inside functions, class bodies or `try` blocks. Keep in mind that an import error, too, appears only at the first use.

### 7.4 Frame Introspection

A **frame** is the record of a running function call: its code, local variables, current line and a link to the caller. `sys._getframe(1)` returns the frame of the caller:

```python
import sys


def log(message: str) -> None:
    caller = sys._getframe(1)
    print(f"{caller.f_code.co_name}: {message} (locals: {caller.f_locals})")


def refund(payment_id: int) -> None:
    log("started")


refund(17)
```

```text
refund: started (locals: {'payment_id': 17})
```

The `logging` module finds the function name and line number for its messages this way. Debuggers and error trackers show local variables with it. Two warnings. Such tools can send **passwords or card numbers** from local variables to a log, so configure what they may collect. And a stored frame keeps all its local variables alive (`python_memory_management.md` §12). `inspect.currentframe()` and `inspect.stack()` are the documented functions for the same purpose; `stack()` is slow, because it also reads source files.

### 7.5 `__getattr__` and `__getattribute__` for Dynamic Attributes

- `__getattr__(self, name)` is called **only if** the normal search (§5.2) finds nothing. It is the right hook for proxies and dynamic clients.
- `__getattribute__(self, name)` is called for **every** access and replaces the search. You almost never need it. Any `self.x` inside it calls it again, which ends in endless recursion.

```python
class Client:
    def __init__(self, base_url: str) -> None:
        self.base_url = base_url

    def __getattr__(self, name: str) -> "Client":
        if name.startswith("__"):              # let Python's own questions fail normally
            raise AttributeError(name)
        return Client(f"{self.base_url}/{name}")

    def __call__(self, **params: object) -> str:
        return f"GET {self.base_url} {params}"


api = Client("https://api.example.com")
print(api.payments.refunds(id=7))
```

```text
GET https://api.example.com/payments/refunds {'id': 7}
```

`api.payments` does not exist, so `__getattr__` creates a new client with a longer path. The check for `__` matters: `copy` and `pickle` ask objects for special methods, and an object that answers "yes" to everything confuses them. The price of this style: a spelling mistake is not an error but a request to a wrong URL.

A **module** can define a function `__getattr__(name)` too. Libraries use it to show a deprecation warning for an old name, or to load a submodule at first use.

### 7.6 `__class_getitem__` for Generic Types

`list[int]` calls `list.__class_getitem__(int)`: square brackets on the **class**, not on an instance. The result is a description for type checkers. At run time a `list[int]` accepts any values.

You don't write this method yourself. Declare a generic class, and Python provides it:

```python
class Repository[T]:                     # Python 3.12+
    def __init__(self) -> None:
        self._rows: dict[int, T] = {}

    def add(self, key: int, row: T) -> None:
        self._rows[key] = row

    def get(self, key: int) -> T | None:
        return self._rows.get(key)


names = Repository[str]()
names.add(1, "ana")
print(names.get(1))                      # ana
```

`T` is a **type parameter**, a placeholder that the user of the class fills in. A type checker now knows that `names.get(1)` is `str | None`, and reports `names.add(2, 5)`. Before Python 3.12 the same class was written as `class Repository(Generic[T])` with `T = TypeVar("T")`.

### 7.7 Slots and `__slots__`

`__slots__ = ("x", "y")` in a class body fixes the set of attributes. Instances have no `__dict__`, need less memory, and an assignment to a misspelled name raises `AttributeError`. It belongs in this document because the implementation is a descriptor (Part 5): for each name, `type.__new__` puts a *member descriptor* into the class, which reads and writes a fixed position in the object.

```python
class Point:
    __slots__ = ("x", "y")


print(type(Point.__dict__["x"]).__name__, hasattr(Point.__dict__["x"], "__set__"))
```

```text
member_descriptor True
```

This also explains why `__slots__` must be there **when the class is created**. Adding it later has no effect, and so `@dataclass(slots=True)` has to build a second class. Measurements, inheritance rules and limits: `python_memory_management.md` §8.

### 7.8 Putting It All Together: A Mini ORM

The parts of this document in 60 lines: descriptors hold and check the values, `__set_name__` gives each field its name, `__init_subclass__` collects the fields when a model class is created, and a generator produces the rows.

```python
import sqlite3
from collections.abc import Iterator
from typing import Any, Self


class Field:
    def __init__(self, kind: type, sql: str) -> None:
        self.kind, self.sql = kind, sql

    def __set_name__(self, owner: type, name: str) -> None:
        self.name = name

    def __get__(self, obj: Any, owner: type | None = None) -> Any:
        return self if obj is None else obj.__dict__.get(self.name)

    def __set__(self, obj: Any, value: Any) -> None:
        if not isinstance(value, self.kind):
            raise TypeError(f"{self.name} must be {self.kind.__name__}")
        obj.__dict__[self.name] = value


class Model:
    fields: dict[str, Field] = {}
    table = ""

    def __init_subclass__(cls, **kwargs: Any) -> None:
        super().__init_subclass__(**kwargs)
        own = {name: f for name, f in vars(cls).items() if isinstance(f, Field)}
        cls.fields = {**cls.fields, **own}              # a new dict, parent's fields first
        cls.table = cls.__name__.lower()

    def __init__(self, **values: Any) -> None:
        for name in self.fields:
            setattr(self, name, values.pop(name))       # runs Field.__set__
        if values:
            raise TypeError(f"unknown fields: {sorted(values)}")

    @classmethod
    def create_table(cls, db: sqlite3.Connection) -> None:
        columns = ", ".join(f"{name} {f.sql}" for name, f in cls.fields.items())
        db.execute(f"CREATE TABLE {cls.table} ({columns})")

    def save(self, db: sqlite3.Connection) -> None:
        marks = ", ".join("?" for _ in self.fields)
        values = [getattr(self, name) for name in self.fields]
        db.execute(f"INSERT INTO {self.table} VALUES ({marks})", values)

    @classmethod
    def all(cls, db: sqlite3.Connection) -> Iterator[Self]:
        for row in db.execute(f"SELECT {', '.join(cls.fields)} FROM {cls.table}"):
            yield cls(**dict(zip(cls.fields, row)))


class Payment(Model):
    id = Field(int, "INTEGER PRIMARY KEY")
    creditor = Field(str, "TEXT")


db = sqlite3.connect(":memory:")
Payment.create_table(db)
Payment(id=1, creditor="Ana's shop").save(db)
for payment in Payment.all(db):
    print(payment.id, payment.creditor)
try:
    Payment(id="2", creditor="Ben")
except TypeError as error:
    print("TypeError:", error)
```

```text
1 Ana's shop
TypeError: id must be int
```

Four points to notice:

- **Values never go into the SQL text.** The `?` marks are parameters: the database receives statement and values separately. If the text were built with `repr(value)`, the quote in `Ana's shop` could break the statement, and a malicious value could change it (*SQL injection*). Table and column names come from our own code, not from users.
- **`cls.fields = {**cls.fields, **own}` creates a new dictionary per class.** Writing `cls.fields[name] = ...` would change the dictionary of `Model`, which all models share. This is the most common bug in registries.
- **`all` is lazy.** Rows are read one at a time.
- **No metaclass was needed.** Django's `Model` uses one for historical and additional reasons: `__init_subclass__` did not exist when Django was written.

What a real ORM adds: remembering which objects were loaded and changed, relations between tables, transactions, database migrations and different SQL dialects.

(`typing.Self`, "an instance of this class", needs Python 3.11.)

---

## Summary: When to Use What

Take the simplest tool in the table that solves the problem. Each row is harder to read and debug than the one above it.

| Technique | Use when | Watch out for |
|-----------|----------|---|
| Generator | data is large, endless or arrives piece by piece | can be read only once; errors come at the first use |
| Decorator | the same behaviour around many functions | `functools.wraps`, order, async functions |
| Context manager | acquire and release belong together | `try` / `finally` around the `yield` |
| Descriptor | a rule for several attributes | store values in the instance, not in the descriptor |
| `__init_subclass__` | react to every subclass | a class is registered only if its module is imported |
| Metaclass | change class creation or the class's own behaviour | metaclass conflicts; surprises for everyone who inherits |
| AST | analyse or rewrite source code | tools, not application code |
| Import hook | modules from unusual sources | hard to debug |
| `exec` / `eval` | code generated by your own program | never with user input |

> 🎯 *"When would you use a metaclass?"* "Rarely. A metaclass is the class of a class, so it controls how classes are created and called. Since `__init_subclass__` and `__set_name__` exist, they cover most cases, such as registration and validation of subclasses, without the risk of metaclass conflicts. I would write a metaclass only if I need `__prepare__` to control the namespace, or if the class object itself needs special behaviour. I meet them mostly in libraries: `ABCMeta`, `EnumMeta`, Django's models."

---

## Further Reading

Everything needed for an interview is above. These are the primary sources for details:

1. Data model reference: https://docs.python.org/3/reference/datamodel.html
2. Descriptor guide: https://docs.python.org/3/howto/descriptor.html
3. `itertools`, with a section of recipes: https://docs.python.org/3/library/itertools.html
4. `functools`: https://docs.python.org/3/library/functools.html
5. `contextlib`: https://docs.python.org/3/library/contextlib.html
6. PEP 487, `__init_subclass__` and `__set_name__`: https://peps.python.org/pep-0487/
7. PEP 3115, metaclass syntax and `__prepare__`: https://peps.python.org/pep-3115/
8. PEP 649, lazy annotations: https://peps.python.org/pep-0649/
9. PEP 810, lazy imports: https://peps.python.org/pep-0810/
