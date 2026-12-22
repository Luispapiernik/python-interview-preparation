# Day 13a — Iterators, Generators and Context Managers

> Two protocols you use every hour without naming them: **iteration** (`for`, comprehensions, `sum`, `zip`, unpacking) and **context management** (`with`). Interviewers ask about them because they reveal whether you understand Python's design — laziness, deterministic cleanup — or only its syntax. They're also the foundation of `asyncio` (coroutines grew out of generators) and of memory-efficient data processing. The long-form reference is `python_metaclass_and_lazy_evaluation.md` (Parts 2 and 4); this session is what you need for the interview.

---

## 1. The iterator protocol

Two roles, two methods:

| Role | Has | Meaning |
|---|---|---|
| **Iterable** | `__iter__()` returning an iterator | "You can loop over me" — lists, dicts, files, ranges |
| **Iterator** | `__next__()` returning the next item or raising `StopIteration`, and `__iter__()` returning itself | "I remember where you are" — single-use |

What `for x in items:` really does:

```python
it = iter(items)              # calls items.__iter__()
while True:
    try:
        x = next(it)          # calls it.__next__()
    except StopIteration:
        break
    ...                       # loop body
```

**The distinction that matters:** an iterable can be looped over many times (each `iter()` gives a fresh iterator); an iterator is **exhausted** after one pass.

```python
nums = [1, 2, 3]
sum(nums), sum(nums)          # 6, 6 — a list is iterable
gen = (n for n in nums)
sum(gen), sum(gen)            # 6, 0 — a generator is an iterator: the second pass sees nothing
```

That second line is a classic production bug: a function receives "something iterable", iterates it once to validate, and then processes an empty stream.

---

## 2. Generators: iterators written as functions

A function containing `yield` returns a **generator** when called; its body runs only as you ask for values, pausing at each `yield` with all local state preserved.

```python
def read_payments(path):
    with open(path) as f:
        for line in f:                       # the file itself is a lazy iterator of lines
            if line.strip():
                yield parse(line)            # pause here; resume on the next next()

def captured(payments):
    return (p for p in payments if p.status == "captured")   # generator expression

total = sum(p.amount_minor for p in captured(read_payments("day.csv")))
```

This pipeline handles a 50 GB file in constant memory: at any moment only **one** line is in flight through all three stages. The list-based version (`[parse(l) for l in f]`) would load everything first.

**What you can say about generators:**

- `yield` turns a function into a state machine — no explicit class with `__next__` and fields.
- **Lazy:** nothing runs until iteration starts; work you never consume is never done (`next(x for x in rows if x.is_fraud)` stops at the first match).
- **`yield from sub`** delegates to another iterator (and forwards `send`/`throw` to it) — the cleanest way to flatten or compose generators.
- **`gen.send(value)`** resumes the generator and makes `yield` evaluate to `value` — two-way communication. This is exactly the mechanism coroutines were built on before `async def` existed (Day 9's Task calls `send()`).
- **`gen.close()`** raises `GeneratorExit` at the paused `yield`, so a `try/finally` or `with` inside the generator runs its cleanup — the file in `read_payments` is closed even if the consumer stops early.
- Exceptions inside a generator surface at the consumer's `next()`.

### `itertools` — the six worth knowing by heart

| Function | Does | Typical use |
|---|---|---|
| `islice(it, n)` | first `n` items of any iterator | preview a stream, pagination |
| `chain(a, b)` / `chain.from_iterable(xs)` | concatenate iterables | flatten one level |
| `groupby(it, key)` | consecutive runs with the same key — **input must be sorted by that key** | group rows already sorted by merchant |
| `batched(it, n)` (3.12+) | tuples of `n` | bulk inserts of 500 rows at a time |
| `pairwise(it)` (3.10+) | `(a, b), (b, c), …` | deltas between consecutive events |
| `accumulate(it)` | running totals | balances |

`groupby` on unsorted input is a classic bug: it groups *consecutive* equal keys, so an unsorted list yields the same key several times.

---

## 3. Comprehensions and generator expressions

```python
squares_list = [x * x for x in range(10)]        # builds the list now
squares_gen  = (x * x for x in range(10))        # builds nothing; produces on demand
lookup       = {p.id: p for p in payments}       # dict comprehension
merchants    = {p.merchant_id for p in payments} # set comprehension
```

- Use a **list** when you need to iterate more than once, index, or know the length; a **generator expression** when you consume once (`sum`, `any`, `max`, `"".join`, writing to a file).
- Comprehensions have their own scope: the loop variable doesn't leak into the enclosing function (it did in Python 2).
- Readability limit: one `for`, at most one `if`. Beyond that, write a loop or a generator function.

---

## 4. Context managers: guaranteed cleanup

`with` guarantees that a cleanup step runs whether the block finishes normally, returns early, or raises. It's the protocol behind closing files, releasing locks, committing or rolling back transactions, and resetting temporary state.

```python
with open("out.csv", "w") as f:        # f = the value returned by __enter__
    f.write(row)
# here __exit__ has run: the file is closed — even if write() raised
```

Under the hood:

```python
mgr = open("out.csv", "w")
f = mgr.__enter__()
try:
    f.write(row)
except BaseException as e:
    if not mgr.__exit__(type(e), e, e.__traceback__):   # True would SUPPRESS the exception
        raise
else:
    mgr.__exit__(None, None, None)
```

### Writing one — as a class

```python
import time

class Timer:
    def __enter__(self):
        self.start = time.perf_counter()
        return self                                   # bound by `as`
    def __exit__(self, exc_type, exc, tb):
        self.elapsed = time.perf_counter() - self.start
        return False                                  # don't swallow exceptions
```

**Returning `True` from `__exit__` suppresses the exception** — a classic gotcha. Return `False` (or `None`) unless suppression is the whole point, like `contextlib.suppress(FileNotFoundError)`.

### Writing one — with a generator (usually shorter)

```python
from contextlib import contextmanager

@contextmanager
def transaction(conn):
    cur = conn.cursor()
    try:
        yield cur                 # the body of the `with` runs here
    except Exception:
        conn.rollback()
        raise                     # re-raise: callers must see the failure
    else:
        conn.commit()
    finally:
        cur.close()

with transaction(conn) as cur:
    cur.execute("UPDATE accounts SET balance = balance - 100 WHERE id = %s", (a,))
    cur.execute("UPDATE accounts SET balance = balance + 100 WHERE id = %s", (b,))
```

Everything before `yield` is `__enter__`; everything after is `__exit__`. If the body raises, the exception is thrown **into** the generator at the `yield`, which is why the `try/except` around `yield` works.

### Tools from `contextlib`

| Tool | Use |
|---|---|
| `suppress(*excs)` | ignore specific exceptions in a block |
| `ExitStack` | enter a **variable number** of context managers (open N files, acquire N locks) and unwind them all in reverse order |
| `closing(obj)` | call `obj.close()` on exit for objects that aren't context managers |
| `nullcontext()` | a do-nothing manager when one branch needs a `with` and the other doesn't |
| `asynccontextmanager` | the `async with` version (`async def` + `yield`) |

```python
from contextlib import ExitStack

with ExitStack() as stack:
    files = [stack.enter_context(open(p)) for p in paths]   # all closed at the end, even on error
    merge(files)
```

---

## 5. 🎯 Interview answers

**Q: "What's the difference between an iterable and an iterator?"**
> "An iterable can produce an iterator — it has `__iter__`. An iterator produces values — it has `__next__` and raises `StopIteration` at the end — and it's single-use. A list is iterable and can be looped many times; a generator is an iterator and is exhausted after one pass, which is a real bug source when a function iterates its input twice."

**Q: "Why use a generator?"**
> "Laziness and constant memory. A generator pipeline processes one item at a time through every stage, so I can stream a multi-gigabyte file or a database cursor without loading it. It also stops early for free — `next()` on a filtered generator does only the work needed for the first match. And `yield` replaces a hand-written iterator class with a few lines."

**Q: "How does `with` work, and how would you write a context manager?"**
> "`with` calls `__enter__`, binds its result, runs the block, and calls `__exit__` with the exception details if anything was raised — so cleanup is guaranteed. I usually write them with `@contextmanager`: setup before the `yield`, cleanup in a `finally` after it. The gotcha is that returning `True` from `__exit__` swallows the exception. For a dynamic number of resources I use `ExitStack`."

---

## 6. Drill

1. Write a class-based iterator `Countdown(n)` and its 3-line generator equivalent. Show that the class instance can be made re-iterable (return a fresh iterator from `__iter__`) and the generator can't.
2. Build the `read_payments → captured → sum` pipeline over `practice/harness/datagen.py money` output (`amounts.csv`) and compare peak memory with `tracemalloc` against a list-based version.
3. Write `transaction()` with `@contextmanager` against `sqlite3` and prove the rollback happens when the body raises.
4. Use `ExitStack` to open a variable list of files and show they're all closed after an exception in the middle.
5. Use `itertools.groupby` on unsorted data, observe the duplicate groups, then sort first.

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
