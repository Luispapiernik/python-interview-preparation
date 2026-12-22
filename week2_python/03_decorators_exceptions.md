# Day 10 — Decorators, Closures, Exceptions

> Your interview's coding section included **"Function decorator implementation"** and **"Raising and handling exceptions challenge."** You passed both. Today is about being able to write them flawlessly *while talking*, and handling the follow-ups that separate 3/4 from 4/4.
>
> The long-form reference for closures, the LEGB rule and decorators is `python_metaclass_and_lazy_evaluation.md` (Parts 1 and 3). Everything you need for the interview is below.

---

## 0. Closures — the mechanism every decorator uses

A **closure** is a function that remembers variables from the scope where it was defined, even after that scope has finished:

```python
def make_counter():
    count = 0                      # lives in make_counter's scope
    def increment():
        nonlocal count             # rebind the enclosing variable, not create a local one
        count += 1
        return count
    return increment

c = make_counter()
c(), c(), c()                      # 1, 2, 3 — `count` survives between calls
c.__closure__[0].cell_contents     # 3 — the captured variable lives in a "cell"
```

Name lookup follows **LEGB**: Local → Enclosing function → Global (module) → Built-in. Assigning to a name makes it local to the function unless declared `nonlocal` (enclosing) or `global` — which is why `count += 1` without `nonlocal` raises `UnboundLocalError`.

**The late-binding gotcha** (asked constantly): closures capture *variables*, not *values*.

```python
fns = [lambda: i for i in range(3)]
[f() for f in fns]                 # [2, 2, 2] — all three see the final value of i
fns = [lambda i=i: i for i in range(3)]
[f() for f in fns]                 # [0, 1, 2] — a default argument is evaluated at definition time
```

---

## 1. The decorator you must be able to write blindfolded

```python
import functools

def my_decorator(func):
    @functools.wraps(func)                    # ← never omit this
    def wrapper(*args, **kwargs):
        # before
        result = func(*args, **kwargs)
        # after
        return result
    return wrapper
```

**`functools.wraps` is the detail interviewers watch for.** It copies `__module__`, `__name__`, `__qualname__`, `__doc__` and `__annotations__` from the original onto the wrapper, merges its `__dict__`, and sets `__wrapped__` pointing back to the original. Without it every decorated function *looks like* `wrapper`: logs and tracebacks show the wrong name, `help()` shows no docstring, `inspect.signature()` shows `(*args, **kwargs)`, and frameworks that key on the function name break — Flask, for example, refuses to register two routes whose view functions are both called `wrapper`.

```python
def bad(f):
    def w(*a, **k): return f(*a, **k)
    return w

@bad
def greet(): """docstring"""

print(greet.__name__)   # 'w'   ← every decorated function is now named 'w'
print(greet.__doc__)    # None
```

---

## 2. The four decorator forms — know all four

### 1. Simple
```python
@timer
def f(): ...
```

### 2. With arguments (three levels of nesting)
```python
import functools
def retry(times=3, delay=1.0, exceptions=(Exception,)):
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            for attempt in range(times):
                try:
                    return func(*args, **kwargs)
                except exceptions:
                    if attempt == times - 1:
                        raise
                    time.sleep(delay * (2 ** attempt))   # exponential backoff
        return wrapper
    return decorator

@retry(times=5, exceptions=(ConnectionError,))
def call_api(): ...
```

> **The trip-up:** `@retry` (no parens) and `@retry()` (with parens) are different. The first passes the *function* as `times`. Handle both if you want to be thorough:
> ```python
> def retry(_func=None, *, times=3):
>     def decorator(func): ...
>     return decorator if _func is None else decorator(_func)
> ```
> Note the `*` — it forces `times` to be keyword-only, which is what makes the dispatch unambiguous.

### 3. Class-based (when you need state)
```python
class CountCalls:
    def __init__(self, func):
        functools.update_wrapper(self, func)   # the class equivalent of @wraps
        self.func = func
        self.count = 0
    def __call__(self, *args, **kwargs):
        self.count += 1
        return self.func(*args, **kwargs)
    def __get__(self, obj, objtype=None):
        # Required to work on METHODS — see §3
        if obj is None:                        # accessed on the class, not an instance
            return self
        return functools.partial(self.__call__, obj)   # bind the instance as the first argument
```

### 4. Decorating a class
```python
def add_repr(cls):
    cls.__repr__ = lambda self: f"{cls.__name__}({self.__dict__})"
    return cls
```

---

## 3. The follow-ups that distinguish a senior answer

**Q: "What's the difference between a decorator and a closure?"**
> A closure is a function that captures variables from an enclosing scope. A decorator is a *design pattern* — a callable that takes a function and returns a replacement. Most decorators are implemented *with* closures, but they're different concepts: a decorator is about the `@` transformation, a closure is about variable capture.

**Q: "Why do decorators on methods sometimes break?"**
> Because a plain function is a descriptor — it implements `__get__`, which is what binds `self`. If your decorator returns a *class instance* instead of a function, that instance isn't a descriptor unless you implement `__get__` yourself, so `self` never gets bound. Function-based decorators avoid this entirely, which is one reason I default to them.

**Q: "How do you access the original function?"**
> `@functools.wraps` sets `__wrapped__`, so `decorated.__wrapped__` gets you the original. `inspect.signature()` follows it automatically. That's another reason `wraps` matters.

**Q: "Decorator execution order?"**
```python
@a
@b
def f(): ...
# equivalent to f = a(b(f)) — bottom-up application, top-down execution
```

**Q: "What's in `functools` that you use?"**

| Tool | Use |
|---|---|
| `wraps` / `update_wrapper` | Metadata preservation |
| `lru_cache` / `cache` | Memoisation. **`cache` (3.9+) is `lru_cache(maxsize=None)`.** |
| `cached_property` | Compute once per instance, store in `__dict__` |
| `partial` | Freeze arguments |
| `singledispatch` | Type-based function overloading |
| `reduce` | Fold |
| `total_ordering` | Derive all comparisons from `__eq__` + one other |

> ⚠️ **`lru_cache` on a method keeps instances alive** — `self` is part of every cache key, so the cache holds a strong reference to each instance it has seen. With `maxsize=None` (or `@cache`) that's an unbounded leak; with the default `maxsize=128` it pins up to 128 instances. Use `cached_property` (per-instance, dies with the instance), or cache a module-level function taking only hashable values.

**Useful real-world decorators to have ready:** timing, retry with backoff, `lru_cache`, validation, `@contextmanager`, `@property`, `@staticmethod`/`@classmethod`, and — in a web context — auth checks and rate limiting.

---

## 4. Exceptions

### The hierarchy (know the top of it)

```
BaseException
├── SystemExit
├── KeyboardInterrupt
├── GeneratorExit
├── asyncio.CancelledError        (3.8+ — deliberately outside Exception)
└── Exception                     ← catch THIS, never BaseException
    ├── ArithmeticError → ZeroDivisionError, OverflowError
    ├── LookupError    → IndexError, KeyError
    ├── OSError        → FileNotFoundError, PermissionError, ConnectionError...
    ├── ValueError     → UnicodeError
    ├── TypeError, AttributeError, NameError, RuntimeError, StopIteration
```

**Why `SystemExit`, `KeyboardInterrupt`, and `CancelledError` sit outside `Exception`:** so that a broad `except Exception:` doesn't accidentally prevent your program from exiting or a task from being cancelled. That's a deliberate design decision and a good thing to be able to explain.

### The full statement — including the part people forget

```python
try:
    risky()
except ValueError as e:
    handle(e)
except (TypeError, KeyError) as e:
    handle_other(e)
else:
    # runs ONLY if no exception — keeps the try block minimal
    commit()
finally:
    # ALWAYS runs, including on return/break/exception
    cleanup()
```

**The `else` clause is underused and worth mentioning.** It keeps the `try` block narrow so you don't accidentally catch an exception from code you didn't mean to guard.

### Exception chaining — a real senior marker

```python
try:
    parse(data)
except ValueError as e:
    raise ConfigError("invalid config") from e     # explicit cause → __cause__
    # raise ConfigError("...")                     # implicit    → __context__
    # raise ConfigError("...") from None           # suppress the chain
```

> "`raise ... from e` sets `__cause__` and prints 'The above exception was the direct cause.' A bare `raise` inside an except block sets `__context__` and prints 'During handling of the above exception, another occurred.' I use `from e` when I'm deliberately translating a low-level error into a domain error — it preserves the diagnostic trail while giving callers a stable API. And `from None` when the underlying error is noise that would confuse the caller."

**This translation pattern is exactly Hexagonal Architecture at the exception layer** — which connects directly to your CV. Say that.

### Custom exceptions

```python
class AppError(Exception):
    """Base for everything this application raises."""

class PaymentError(AppError):
    def __init__(self, message, *, transaction_id=None, retryable=False):
        super().__init__(message)
        self.transaction_id = transaction_id
        self.retryable = retryable      # ← lets callers decide, without parsing strings
```

> **The design point:** "A single base class per application means a caller can write `except AppError:` and know they're catching *our* errors and not swallowing a `KeyError` from a bug. And I put structured attributes on the exception rather than formatting everything into the message string, because the caller shouldn't have to parse text to decide whether to retry."

### Exception groups (3.11+) — currency signal

```python
raise ExceptionGroup("multiple failures", [ValueError("a"), TypeError("b")])

try:
    async with asyncio.TaskGroup() as tg: ...
except* ValueError as eg:      # note the star — handles a SUBSET of the group
    ...
except* TypeError as eg:
    ...
```

**`except*` can run multiple handlers for one raise** — that's what makes it different. Introduced for `TaskGroup`, where several concurrent tasks can fail independently.

### Things to say about exception practice

- **EAFP over LBYL** in Python: `try: d[k] except KeyError:` rather than `if k in d:`. It's idiomatic and avoids a TOCTOU race.
- **Never `except:` bare** — it catches `KeyboardInterrupt` and `SystemExit`.
- **Never `except Exception: pass`** — silent failure is the worst debugging outcome. Log at minimum.
- **Catch narrow, catch late.** Handle at the layer that can actually do something about it.
- **`finally` runs even on `return`** — and a `return` inside `finally` *swallows the in-flight exception*, which is a nasty bug (Python 3.14 now emits a `SyntaxWarning` for `return`/`break`/`continue` in `finally`, PEP 765):

```python
def f():
    try:
        raise ValueError()
    finally:
        return "ok"           # ← the ValueError vanishes silently
```

- **Add context without changing the exception type:** `e.add_note(f"while processing payment {pid}")` (3.11+) appends a line to the traceback — better than wrapping just to add a message.
- **Prefer `with` to `finally`** for resource cleanup — context managers are covered in `07_iterators_generators_context.md`.

---

## 5. Coding drill (do this today, timed, out loud)

Write each from scratch in **under 5 minutes**, narrating as you type:

1. A `@timer` decorator that logs execution time, preserving metadata.
2. A `@retry(times, delay, exceptions)` decorator with exponential backoff and jitter.
3. A decorator that works with **and** without parentheses.
4. A `@memoize` decorator using a dict — then explain why `functools.cache` is better (thread safety, `maxsize`, `cache_info()`).
5. A `@validate_types` decorator using `inspect.signature` and `__annotations__`.
6. A class-based decorator that counts calls **and works on methods** (implement `__get__`).
7. A custom exception hierarchy for a payment domain, with a retryable flag.
8. A function demonstrating `try/except/else/finally` where all four branches are meaningfully used.
9. Show what `raise X from e` vs `raise X` produces in the traceback — run both.

---

## 6. Self-check

1. What does `functools.wraps` preserve, and what breaks without it?
2. Write a parameterised decorator's three nesting levels from memory.
3. Why can a class-based decorator break on methods?
4. `@a @b def f` — what's the equivalent call, and in what order do they run?
5. Why is `lru_cache` on a method a memory leak?
6. Why does `CancelledError` inherit from `BaseException`?
7. `__cause__` vs `__context__` — how do you set each?
8. What's the `else` clause of `try` for?
9. What happens if you `return` inside `finally`?
10. What's `except*` and why was it added?
11. EAFP vs LBYL — which is Pythonic and why?
12. Why does `[lambda: i for i in range(3)]` produce three functions that all return 2, and how do you fix it?
13. What does `nonlocal` do, and what error do you get without it?

**Tomorrow: MRO and the diamond problem — also on your coding list.**
