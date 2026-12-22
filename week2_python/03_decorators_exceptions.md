# Day 10 — Decorators, Closures, Exceptions

> Your interview's coding section included **"Function decorator implementation"** and **"Raising and handling exceptions challenge."** You passed both. Today is about being able to write them flawlessly *while talking*, and handling the follow-ups that separate 3/4 from 4/4.
>
> Everything you need for the interview is on this page. A second presentation of closures, scopes and decorators, with other examples, is in `python_metaclass_and_lazy_evaluation.md` (Parts 1 and 3).

**How this chapter is ordered.** A decorator is a function that returns a function, and the returned function remembers things. So §0 explains how a function remembers. §1 builds one decorator from a real problem. §2 covers every form you may be asked to write: with arguments, as a class, on methods, on `async` functions. §3 holds the follow-up questions, including caching. §4 is about exceptions. §5 is the timed drill, with tested solutions.

All examples need Python 3.12 or later. Save an example as `example.py` and run it with `python example.py`. If a subsection has several code blocks, they continue each other: put them in the same file.

---

## 0. Closures — the mechanism every decorator uses

### 0.1 The problem: a function that must remember something

A payment service charges each merchant a different fee. Somewhere in the code you need a function that takes an amount and returns the fee, and you want to hand that function to other code that knows nothing about merchants:

```python
from collections.abc import Callable

def make_fee_calculator(basis_points: int) -> Callable[[int], int]:
    def fee(amount_minor: int) -> int:
        return amount_minor * basis_points // 10_000
    return fee

swiss_shop = make_fee_calculator(120)     # 1.20 %
big_retailer = make_fee_calculator(45)    # 0.45 %

print(swiss_shop(10_000), big_retailer(10_000))
```

```text
120 45
```

Two facts make this work.

First, **a function is an object** like a list or a string. `def fee` creates one and binds the name `fee` to it. You can return it, store it or pass it as an argument. `fee` without parentheses is the function object; `fee(…)` calls it.

Second, `fee` uses `basis_points`, which is not its own variable. It belongs to `make_fee_calculator`, and that call finished long ago. Normally the local variables of a finished call are gone. Here the value survived, separately for each of the two functions.

A **closure** is a function together with the variables it uses from the function around it. The rest of this section explains where those variables live.

### 0.2 Where Python looks up a name: LEGB

When a function reads a name, Python searches four places in this order:

1. **L**ocal: names assigned inside this function, including its parameters.
2. **E**nclosing: the functions written around this one, from inside to outside.
3. **G**lobal: the top level of the module.
4. **B**uilt-in: `len`, `print`, `ValueError` and so on.

"Around" refers to the text of the program, not to who calls whom. `fee` finds `basis_points` because it is written inside `make_fee_calculator`. This is called *lexical scoping*.

The choice between these places is made by the compiler, before the code runs. The rule it uses: **if a name is assigned anywhere in a function, it is local in the whole function.** This rule causes the error in §0.4.

### 0.3 Cells: where the captured variable lives

```python
from collections.abc import Callable

def make_counter() -> Callable[[], int]:
    count = 0
    def increment() -> int:
        nonlocal count
        count += 1
        return count
    return increment

c = make_counter()
print(c(), c(), c())
print(c.__code__.co_freevars)
print(c.__closure__[0].cell_contents)

d = make_counter()
print(d(), c())
```

```text
1 2 3
('count',)
3
1 4
```

Step by step:

1. The compiler sees that `increment` uses `count`, a variable of the enclosing function. In `increment`, `count` is called a **free variable**: used here, but not owned here. The names are listed in `co_freevars`.
2. For such a variable Python does not store the value in the normal local storage of `make_counter`. It creates a **cell**, a small object with one slot, and puts the value there. Both functions reach the variable through this cell.
3. `def increment` runs and creates the function object. A tuple with the cells it needs is stored on it, as `__closure__`.
4. `make_counter` returns and its frame (the record of that one call) disappears. The cell stays alive, because the function object still refers to it.
5. Each call `c()` changes the content of the cell. That is why the count survives between calls.
6. The second `make_counter()` call creates a new cell. `d` counts from 1, and `c` continues at 4.

So a closure captures the **variable** (the cell), not a copy of the value. This has one useful consequence and one trap. The useful one: two inner functions of the same call share the cell, so one can write what the other reads. The trap is in §0.5.

### 0.4 `nonlocal`, and the error without it

Remove the `nonlocal` line and call the function:

```python
from collections.abc import Callable

def make_counter() -> Callable[[], int]:
    count = 0
    def increment() -> int:
        count += 1
        return count
    return increment

try:
    make_counter()()
except UnboundLocalError as error:
    print(type(error).__name__)
```

```text
UnboundLocalError
```

`count += 1` is an assignment. By the compiler's rule, `count` is now a local variable of `increment`. The statement first reads that local variable, and it has no value yet. Python does not fall back to the enclosing function, because the decision "local" was already made at compile time. The message in recent versions says so: `cannot access local variable 'count' where it is not associated with a value`.

- `nonlocal count` tells the compiler: this name belongs to the nearest enclosing function that has it. Assignments change that variable.
- `global count` does the same for a variable at module level.
- You need neither for *reading*, and neither for changing an object in place. `results.append(x)` does not assign the name `results`, so it works without a declaration.

### 0.5 The late-binding gotcha

This one is asked constantly. **Closures capture variables, not values.**

```python
readers = [lambda: i for i in range(3)]
print([read() for read in readers])

fixed = [lambda i=i: i for i in range(3)]
print([read() for read in fixed])
```

```text
[2, 2, 2]
[0, 1, 2]
```

In the first list there is one variable `i` and one cell. The three lambdas share it. They read it when they are *called*, and by then the loop has finished with `i == 2`.

In the second list, `i=i` declares a parameter `i` whose default value is the current value of the loop variable. Default values are evaluated once, when the function is created. So each lambda stores its own number.

The other fix is a factory function, as in §0.1: `make_reader(i)` creates a new call, therefore a new cell, for each value. `functools.partial(function, i)` also works, because it stores the value when it is created.

In a real backend the trap looks like this: you register callbacks in a loop (`for merchant in merchants: scheduler.add(lambda: sync(merchant))`), and every job synchronises the last merchant.

### 0.6 The section in one minute

A closure is a function that remembers variables from the scope where it was defined, even after that scope has finished. The variables live in *cells*, which the function object keeps in `__closure__`. Names are looked up Local → Enclosing → Global → Built-in. Assigning to a name makes it local to the function unless it is declared `nonlocal` or `global`, which is why `count += 1` without `nonlocal` raises `UnboundLocalError`. Closures capture variables, not values: `[lambda: i for i in range(3)]` gives three functions that return 2, and `lambda i=i: i` fixes it because defaults are evaluated at definition time.

---

## 1. The decorator you must be able to write blindfolded

### 1.1 The problem: the same lines around many functions

You want to know how long three functions take. Without a decorator, you edit each of them:

```python
import time

def load_orders() -> list[str]:
    start = time.perf_counter()
    orders = ["A-1", "A-2"]
    print(f"load_orders took {time.perf_counter() - start:.3f} s")
    return orders
```

`time.perf_counter()` returns the value of a precise clock in seconds. Only the difference between two readings has a meaning.

The timing lines are not about orders. They must be repeated in each function, and removed from each one later. Logging, retries, permission checks and caching have the same shape: *something before, the real call, something after*. We want to write that shape once.

### 1.2 Deriving the decorator in three steps

**Step 1: pass the function as an argument.** Functions are objects, so a helper can receive one and call it:

```python
import time
from collections.abc import Callable
from typing import Any

def timed_call(func: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
    start = time.perf_counter()
    result = func(*args, **kwargs)
    print(f"{func.__name__} took {time.perf_counter() - start:.1f} s")
    return result

def add(a: int, b: int) -> int:
    return a + b

print(timed_call(add, 2, b=3))
```

```text
add took 0.0 s
5
```

In the definition, `*args` collects all positional arguments in a tuple and `**kwargs` collects all keyword arguments in a dictionary. In the call `func(*args, **kwargs)` the same signs do the opposite: they spread the tuple and the dictionary out again. So the helper forwards any arguments without knowing them.

The weakness: every caller must change from `add(2, b=3)` to `timed_call(add, 2, b=3)`.

**Step 2: return a new function instead of calling at once.** The new function remembers `func`, which is exactly a closure:

```python
def timer(func: Callable[..., Any]) -> Callable[..., Any]:
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        start = time.perf_counter()
        result = func(*args, **kwargs)
        print(f"{func.__name__} took {time.perf_counter() - start:.1f} s")
        return result
    return wrapper

add = timer(add)
print(add(2, b=3))
```

```text
add took 0.0 s
5
```

`timer(add)` runs `timer` once. It creates `wrapper`, whose cell `func` holds the original function, and returns it. Then the name `add` is bound to `wrapper`. The callers write `add(2, b=3)` as before and reach the wrapper. The wrapper still reaches the original function, because the cell points to the function *object*, not to the name `add`.

**Step 3: use the syntax.** `@timer` above a `def` is an abbreviation for the last assignment:

```python
@timer
def multiply(a: int, b: int) -> int:
    return a * b

# the same as: define multiply, then  multiply = timer(multiply)
print(multiply(4, 5))
```

```text
multiply took 0.0 s
20
```

That is the complete idea. **A decorator is a callable that receives a function and returns the object that will be bound to the function's name.** Usually it returns a wrapper. It may also return the same function unchanged, after noting it somewhere: a web framework's `@app.get("/orders")` does that. It stores the function in a routing table and returns it.

### 1.3 Three mistakes in the wrapper

- **Forgetting `return result`.** Every decorated function then returns `None`. This is the most frequent bug in live coding. Say aloud: "I return the result of the original."
- **Losing the measurement when the function fails.** In the `timer` above, if `func` raises, the `print` line is skipped: the exception leaves `wrapper` at the line `result = func(…)`. If you also want the time of failed calls, put the measurement in `finally` (§4.3), as the template in §1.7 does.
- **Doing work at the wrong level.** Code in the body of `timer` runs once per decorated function. Code in `wrapper` runs at every call. The next section shows the difference.

### 1.4 When does the code run?

```python
from collections.abc import Callable
from typing import Any

def announce(func: Callable[..., Any]) -> Callable[..., Any]:
    print(f"decorating {func.__name__}")
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        print(f"calling {func.__name__}")
        return func(*args, **kwargs)
    return wrapper

@announce
def ship(order: str) -> str:
    return f"shipped {order}"

print("module loaded")
print(ship("A-1"))
```

```text
decorating ship
module loaded
calling ship
shipped A-1
```

`def` is an executable statement, and the decorator runs immediately after it. For a function at module level, that is when the module is **imported**. So a decorator that opens a database connection in its body does it at import time, even in a test that never calls the function. Keep the outer body cheap.

### 1.5 `functools.wraps`: the detail interviewers watch for

After decoration, the name `greet` refers to the wrapper. Everything that inspects it sees the wrapper:

```python
import functools
import inspect
from collections.abc import Callable
from typing import Any

def without_wraps(func: Callable[..., Any]) -> Callable[..., Any]:
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        return func(*args, **kwargs)
    return wrapper

def with_wraps(func: Callable[..., Any]) -> Callable[..., Any]:
    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        return func(*args, **kwargs)
    return wrapper

def greet(name: str) -> str:
    """Return a greeting."""
    return f"Hello {name}"

for decorated in (without_wraps(greet), with_wraps(greet)):
    print(decorated.__name__, "|", decorated.__doc__, "|", list(inspect.signature(decorated).parameters))

print(with_wraps(greet).__wrapped__ is greet)
```

```text
wrapper | None | ['args', 'kwargs']
greet | Return a greeting. | ['name']
True
```

`inspect.signature(f)` returns the parameters of a function as an object. Documentation tools, FastAPI and pytest use it to find out what a function needs.

`functools.wraps(func)` is itself a decorator, applied to the wrapper. It does three things:

1. It copies `__module__`, `__name__`, `__qualname__` (the name with its class, such as `Order.ship`), `__doc__`, the annotations and, since 3.12, `__type_params__` from the original to the wrapper.
2. It merges the original's `__dict__`, the attributes somebody attached to the function.
3. It sets `__wrapped__`, a reference to the original. `inspect.signature` follows this reference, which is why it printed `['name']`.

What breaks without it: logs and metrics that use `func.__name__` show `wrapper` everywhere, `help()` shows no docstring, and frameworks that use the name as a key fail. Flask refuses to register two different view functions that are both called `wrapper`. FastAPI reads the signature, so it would treat `args` and `kwargs` as request parameters.

What `wraps` does **not** change: the code object. A traceback contains one extra line for the wrapper, still labelled `in wrapper`, because the wrapper really is a separate call.

### 1.6 Types: keeping the signature for the type checker

`Callable[..., Any]` is easy to write, but it erases information: after `@timer`, a type checker such as mypy or pyright accepts `add("x", nonsense=1)`. The precise version, in the syntax of Python 3.12:

```python
import functools
import time
from collections.abc import Callable

def timer[**P, R](func: Callable[P, R]) -> Callable[P, R]:
    @functools.wraps(func)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        start = time.perf_counter()
        result = func(*args, **kwargs)
        print(f"{func.__name__} took {time.perf_counter() - start:.1f} s")
        return result
    return wrapper
```

- `R` is a **type variable**: a placeholder for "the return type, whatever it is".
- `P` is a **parameter specification** (`ParamSpec`): a placeholder for a complete parameter list, with names, types and defaults. The two stars in `[**P, R]` mark it.
- `Callable[P, R]` in the argument and in the result says: the decorated function has the same parameters and the same return type as the original.
- `P.args` and `P.kwargs` are the types of the forwarded arguments. They may only be used together, on `*args` and `**kwargs`.

If the wrapper *adds* a first argument, for example a database session that the decorator supplies, the original has the type `Callable[Concatenate[Session, P], R]` and the result is `Callable[P, R]`. `Concatenate` (from `typing`) means "this parameter, followed by the rest". Before 3.12 you declared `P = ParamSpec("P")` and `R = TypeVar("R")` at module level; you will still see that in libraries.

These annotations have no effect at runtime. In an interview, write the untyped or `Any` version first, then offer: "I would type this with a `ParamSpec`, so that callers keep the real signature."

### 1.7 The section in one minute

The template, with the version of `timer` that also measures failed calls:

```python
import functools
import time
from collections.abc import Callable
from typing import Any

def timer(func: Callable[..., Any]) -> Callable[..., Any]:
    @functools.wraps(func)                      # never omit this
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        start = time.perf_counter()             # before
        try:
            return func(*args, **kwargs)        # the call; its result goes back to the caller
        finally:                                # after, on success and on failure
            print(f"{func.__name__} took {time.perf_counter() - start:.3f} s")
    return wrapper
```

> 🎯 **Say this while typing:** "A decorator takes a function and returns a replacement. The wrapper accepts any arguments, calls the original, and returns its result. `functools.wraps` copies the name, docstring and annotations and sets `__wrapped__`; without it every decorated function looks like `wrapper` in logs, `help()` and `inspect.signature()`, and frameworks that use the function name break."

---

## 2. The four decorator forms — know all four

The first three forms decorate functions, the fourth decorates a class. §2.6 adds the case your backend meets every day: `async` functions.

### 2.1 Simple

```text
@timer                      load = timer(load)
def load(): ...
```

One level of wrapping: `timer` receives the function and returns the wrapper. This is the form derived in §1.

### 2.2 With arguments (three levels of nesting): `retry` in stages

**The problem.** Your service calls a card acquirer (the bank that processes card payments for the shop) over the network. One call in a thousand fails because a connection is reset. The same call would succeed a moment later. You want to repeat it a few times before you give up.

**Stage 1: a fixed retry.** This is a simple decorator with a loop:

```python
import functools
from collections.abc import Callable
from typing import Any

def retry_three_times(func: Callable[..., Any]) -> Callable[..., Any]:
    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        for attempt in range(1, 4):
            try:
                return func(*args, **kwargs)
            except ConnectionError:
                if attempt == 3:
                    raise
    return wrapper
```

On success, `return` leaves the loop. On a `ConnectionError`, the loop continues, except on the last attempt: there a bare `raise` sends the same exception on to the caller. Without that line, three failures would end the loop and the wrapper would return `None`. The caller would take a failed payment for an empty result.

**Stage 2: arguments.** Now you want to write `@retry(times=5)`. What follows the `@` is an expression. Python evaluates it first, and then calls *the result* with the function:

```text
@retry(times=5)             decorator = retry(times=5)      # 1. evaluate the expression
def call_api(): ...         call_api  = decorator(call_api) # 2. apply the result
```

So `retry(times=5)` must return a decorator. That gives three levels: the outer function receives the **settings**, the middle one receives the **function**, the inner one receives the **call arguments**.

**Stage 3: wait between attempts.** Retrying at once is a bad idea if the other side is overloaded: it adds load at the worst moment. Two techniques are standard.

- **Exponential backoff**: double the pause after each failure. With `delay=1.0` the pauses are 1 s, 2 s, 4 s: `delay * 2 ** (attempt - 1)`.
- **Jitter**: make the pause random. If 500 clients fail in the same second and all wait exactly 1 s, all 500 return together. A random pause between 0 and the calculated maximum spreads them out. This variant is called *full jitter*.

The complete decorator:

```python
import functools
import random
import time
from collections.abc import Callable
from typing import Any

def retry(
    times: int = 3,
    delay: float = 1.0,
    exceptions: tuple[type[Exception], ...] = (ConnectionError, TimeoutError),
    sleep: Callable[[float], None] = time.sleep,
) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    if times < 1:
        raise ValueError("times must be at least 1")

    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            for attempt in range(1, times + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions:
                    if attempt == times:
                        raise
                    maximum = delay * 2 ** (attempt - 1)
                    sleep(random.uniform(0, maximum))
        return wrapper
    return decorator

calls = 0

@retry(times=4, sleep=lambda seconds: print(f"  waiting, at most {2 ** (calls - 1)} s"))
def authorize(amount_minor: int) -> str:
    global calls
    calls += 1
    print(f"attempt {calls}")
    if calls < 3:
        raise ConnectionError("connection reset")
    return f"authorized {amount_minor}"

print(authorize(5_000))
```

```text
attempt 1
  waiting, at most 1 s
attempt 2
  waiting, at most 2 s
attempt 3
authorized 5000
```

Read the choices, because each one is a follow-up question:

- **`exceptions` is a tuple** because `except` accepts a tuple of classes. The default contains only errors that a second attempt can fix. `(Exception,)` would also retry a `TypeError` from a bug, three times, and hide it behind a delay.
- **`times` counts all attempts**, not the repetitions. Say which meaning you chose.
- **`sleep` is a parameter** so that a test can replace it and finish in milliseconds.
- **The check of `times` is at the outer level**, so a wrong setting fails at import and not at the first payment.

⚠️ **A retry repeats the side effects.** A timeout does not tell you whether the acquirer executed the payment. If you repeat it, the customer may pay twice. Retry only operations that are **idempotent**: doing them twice has the same effect as doing them once. For payments you achieve that by sending the same idempotency key with every attempt, so the acquirer can recognise the repetition. `foundations/06_distributed_systems.md` §5 covers timeouts, retries and idempotency in depth.

### 2.3 With and without parentheses

> **The trip-up:** `@retry` (no parentheses) and `@retry()` are different. The first passes the *function* as `times`.

With the version above, `@retry` calls `retry(func)`. That compares a function with a number (`times < 1`) and raises `TypeError` at import. To accept both forms, let the first parameter be an optional function and make the settings keyword-only:

```python
import functools
from collections.abc import Callable
from typing import Any

def repeat(func: Callable[..., Any] | None = None, /, *, times: int = 2) -> Callable[..., Any]:
    def decorator(inner: Callable[..., Any]) -> Callable[..., Any]:
        @functools.wraps(inner)
        def wrapper(*args: Any, **kwargs: Any) -> list[Any]:
            return [inner(*args, **kwargs) for _ in range(times)]
        return wrapper
    return decorator if func is None else decorator(func)

@repeat
def ping() -> str:
    return "pong"

@repeat(times=3)
def hello() -> str:
    return "hi"

print(ping(), hello())
```

```text
['pong', 'pong'] ['hi', 'hi', 'hi']
```

- `@repeat` calls `repeat(ping)`. `func` is the function, so we decorate it at once and return the wrapper.
- `@repeat(times=3)` calls `repeat(times=3)`. `func` is `None`, so we return `decorator`, and Python applies it.
- The `*` makes `times` keyword-only. Therefore a positional argument can only be the function, and the test `func is None` is never ambiguous. The `/` makes `func` positional-only, so nobody can pass it by name.

A shorter spelling of the same idea starts with `if func is None: return functools.partial(repeat, times=times)`. `partial(f, …)` returns a callable that is `f` with some arguments already filled in.

### 2.4 Class-based (when you need state)

If the decorator has data that others must read, such as a counter, or several operations, such as a reset, a class is clearer than a closure. An object can be called like a function if its class defines `__call__`:

```python
import functools
from collections.abc import Callable
from typing import Any

class CountCalls:
    def __init__(self, func: Callable[..., Any]) -> None:
        functools.update_wrapper(self, func)      # what @wraps does, for an object
        self.func = func
        self.count = 0

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        self.count += 1
        return self.func(*args, **kwargs)

@CountCalls
def ping() -> str:
    return "pong"

ping()
ping()
print(ping.count, ping.__name__)

class Order:
    @CountCalls
    def ship(self) -> str:
        return "shipped"

try:
    Order().ship()
except TypeError as error:
    print(error)
```

```text
2 ping
Order.ship() missing 1 required positional argument: 'self'
```

On a function it works: `@CountCalls` calls `CountCalls(ping)`, so `ping` is now an instance, and `ping()` runs `__call__`. On a method it fails. To see why, you need to know where `self` comes from.

When you write `order.ship()`, Python first evaluates `order.ship`. It finds a function in the class `Order`. A function object has a method `__get__`, and Python calls it: `ship.__get__(order, Order)`. The result is a **bound method**, a small object that remembers `order` and inserts it as the first argument. An object stored in a class whose type defines `__get__` is called a **descriptor**. The chapter `week2_python/04_oop_mro.md` §5 explains the full lookup.

A `CountCalls` instance has no `__get__`. So Python returns it unchanged, nothing remembers `order`, and `__call__` runs without `self`. The repair is to provide `__get__`:

```python
import types

class CountCallsOnMethods(CountCalls):
    def __get__(self, instance: object | None, owner: type | None = None) -> Any:
        if instance is None:                      # Order.ship: accessed on the class
            return self
        return types.MethodType(self, instance)   # order.ship: bind the instance

class Parcel:
    @CountCallsOnMethods
    def ship(self, city: str) -> str:
        return f"to {city}"

print(Parcel().ship("Bern"), Parcel().ship("Basel"), Parcel.ship.count)
```

```text
to Bern to Basel 2
```

`types.MethodType(self, instance)` creates a bound method: calling it with `("Bern")` calls `self(instance, "Bern")`. `functools.partial(self.__call__, instance)` has the same effect.

Note the count: 2, although there were two parcels. The decorator runs once, when the class body is executed, so there is **one** `CountCalls` object for all instances. If you need one counter per instance, store it on the instance.

### 2.5 Decorating a class

A decorator above a `class` statement receives the finished class and returns the object to bind to its name:

```python
from typing import Any

def add_repr(cls: type) -> type:
    def __repr__(self: Any) -> str:
        fields = ", ".join(f"{name}={value!r}" for name, value in vars(self).items())
        return f"{type(self).__name__}({fields})"
    cls.__repr__ = __repr__
    return cls

@add_repr
class Payment:
    def __init__(self, amount_minor: int, currency: str) -> None:
        self.amount_minor = amount_minor
        self.currency = currency

print(Payment(5_000, "CHF"))
```

```text
Payment(amount_minor=5000, currency='CHF')
```

`vars(obj)` returns the dictionary of the object's attributes. The decorator changes the class and returns the same class, so there is no wrapper and no metadata to copy. `@dataclass` works like this: it reads the annotations and adds `__init__`, `__repr__` and `__eq__`. Other uses are registering a class in a table of plugins and checking that it defines the required methods.

### 2.6 Decorating `async` functions

Put the ordinary `timer` on a coroutine function (a function defined with `async def`) and it reports nonsense:

```python
import asyncio
import functools
import inspect
import time
from collections.abc import Callable
from typing import Any

def sync_timer(func: Callable[..., Any]) -> Callable[..., Any]:
    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        start = time.perf_counter()
        try:
            return func(*args, **kwargs)
        finally:
            print(f"{func.__name__}: {time.perf_counter() - start:.1f} s")
    return wrapper

@sync_timer
async def fetch_rate() -> float:
    await asyncio.sleep(0.3)
    return 0.97

print(asyncio.run(fetch_rate()))
```

```text
fetch_rate: 0.0 s
0.97
```

Calling a coroutine function does not run its body. It creates a coroutine object, in microseconds, and the body runs later, when somebody awaits it. The wrapper measured the creation. For the same reason, `retry` from §2.2 never catches anything on an `async` function: the exception is raised at the `await`, after the wrapper has returned.

The wrapper must be a coroutine function too, and must `await` the original. One decorator can serve both kinds by choosing the wrapper once, at decoration time:

```python
def timer(func: Callable[..., Any]) -> Callable[..., Any]:
    if inspect.iscoroutinefunction(func):
        @functools.wraps(func)
        async def async_wrapper(*args: Any, **kwargs: Any) -> Any:
            start = time.perf_counter()
            try:
                return await func(*args, **kwargs)
            finally:
                print(f"{func.__name__}: {time.perf_counter() - start:.1f} s")
        return async_wrapper
    return sync_timer(func)

@timer
async def fetch_balance() -> int:
    await asyncio.sleep(0.3)
    return 120

print(asyncio.run(fetch_balance()))
```

```text
fetch_balance: 0.3 s
120
```

`inspect.iscoroutinefunction(func)` is true for functions defined with `async def`. In an async `retry`, also replace `time.sleep` by `await asyncio.sleep(…)`. `time.sleep` would stop the whole event loop and every other request in it (`week2_python/02_asyncio.md` §4).

`lru_cache` on an `async` function is another trap. It caches the coroutine *object*, and a coroutine can be awaited only once. The second caller gets `RuntimeError: cannot reuse already awaited coroutine`. Cache the awaited result instead.

### 2.7 The section in one minute

| Form | Levels | What `@…` receives | Use it for |
|---|---|---|---|
| Simple | 2 functions | the function | timing, logging |
| With arguments | 3 functions | settings, then the function | `retry(times=5)` |
| Class-based | `__init__`, `__call__` | the function | state you can read; needs `__get__` for methods |
| Class decorator | 1 function | the class | `@dataclass`, registries |

For `async def` functions, the wrapper must be `async def` and must `await`. To support both `@d` and `@d(…)`, take an optional positional function and keyword-only settings.

---

## 3. The follow-ups that distinguish a senior answer

### 3.1 "What's the difference between a decorator and a closure?"

> 🎯 "A closure is a function that captures variables from an enclosing scope. A decorator is a *design pattern*: a callable that takes a function and returns a replacement. Most decorators are implemented *with* closures, but they are different concepts. A decorator is about the `@` transformation, a closure is about variable capture."

Two examples prove that they are independent. `make_fee_calculator` in §0.1 is a closure and not a decorator. `CountCalls` in §2.4 is a decorator and not a closure.

### 3.2 "Why do decorators on methods sometimes break?"

> 🎯 "Because a plain function is a descriptor: it implements `__get__`, which is what binds `self`. If the decorator returns a *class instance* instead of a function, that instance isn't a descriptor unless I implement `__get__` myself, so `self` never gets bound. Function-based decorators avoid this entirely, which is one reason I default to them."

The demonstration and the repair are in §2.4.

### 3.3 "How do you access the original function?"

> 🎯 "`functools.wraps` sets `__wrapped__`, so `decorated.__wrapped__` is the original. `inspect.signature()` follows it automatically."

You use this in tests: `authorize.__wrapped__(5_000)` tests the logic without the retries. With several decorators, each `__wrapped__` removes one layer; `inspect.unwrap(f)` removes all of them.

### 3.4 "In what order do stacked decorators run?"

```python
import functools
from collections.abc import Callable
from typing import Any

def tag(name: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        print(f"apply {name}")
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            print(f"enter {name}")
            result = func(*args, **kwargs)
            print(f"leave {name}")
            return result
        return wrapper
    return decorator

@tag("a")
@tag("b")
def f() -> None:
    print("body")

f()
```

```text
apply b
apply a
enter a
enter b
body
leave b
leave a
```

The stack is equivalent to `f = a(b(f))`. The innermost call is evaluated first, so the decorators are **applied from bottom to top**. The result is the wrapper of `a`, which contains the wrapper of `b`, which contains the body. So a call **runs from top to bottom**, and comes back in reverse. Think of an onion: the top decorator is the outer skin.

The order changes behaviour:

- `@timer` above `@retry` measures all attempts and the pauses together. `@retry` above `@timer` prints one time per attempt.
- `@app.get("/orders")` must be on top. The framework registers the function it receives. An authentication decorator placed *above* it wraps the function afterwards, and the framework never sees that wrapper: the route is unprotected.
- `@staticmethod`, `@classmethod` and `@property` go above your own decorator, because your decorator expects a function and they return descriptor objects.

### 3.5 Caching: from a dictionary to `lru_cache`

**Memoisation** means storing the result of a call and returning the stored value when the same arguments come again. It is only correct for functions whose result depends on nothing but the arguments.

```python
import functools
from collections.abc import Callable, Hashable
from typing import Any

def memoize(func: Callable[..., Any]) -> Callable[..., Any]:
    results: dict[Hashable, Any] = {}
    @functools.wraps(func)
    def wrapper(*args: Hashable, **kwargs: Hashable) -> Any:
        key = (args, tuple(sorted(kwargs.items())))
        if key not in results:
            results[key] = func(*args, **kwargs)
        return results[key]
    return wrapper

@memoize
def fibonacci(n: int) -> int:
    return n if n < 2 else fibonacci(n - 1) + fibonacci(n - 2)

print(fibonacci(80))
```

```text
23416728348467685
```

`results` is one dictionary per decorated function, kept alive by the closure. The key contains all arguments, so they must be **hashable**: usable as a dictionary key, which excludes lists and dictionaries. `kwargs` is sorted so that `f(a=1, b=2)` and `f(b=2, a=1)` share an entry. Without the cache, `fibonacci(80)` needs more than 10¹⁶ calls; with it, each value is computed once.

The test is `key not in results`, not `if results.get(key)`. The second form would recompute every result that is `0`, `None` or empty.

`functools` has a better version:

```python
@functools.lru_cache(maxsize=1024)
def country_of(iban: str) -> str:
    return iban[:2]

for iban in ("CH93", "DE44", "CH93"):
    country_of(iban)
print(country_of.cache_info())
```

```text
CacheInfo(hits=1, misses=2, maxsize=1024, currsize=2)
```

- **LRU** means *least recently used*. When the cache holds `maxsize` entries, the next new entry removes the one that was not used for the longest time. The memory is therefore limited. `@functools.cache` (3.9+) is `lru_cache(maxsize=None)`: no limit.
- `cache_info()` shows hits and misses, so you can see whether the cache helps. `cache_clear()` empties it, which you need between tests.
- It is implemented in C and is thread-safe in this sense: concurrent calls never damage the cache. It does **not** promise that the function runs only once per key. Two threads that miss at the same time both compute the value.
- It has no expiry time. For data that changes, such as exchange rates, you need a **TTL** (*time to live*): store the time with each value and recompute when it is too old. It is also local to one process. Four worker processes have four different caches, which is when teams move the cache to Redis.

> ⚠️ **`lru_cache` on a method keeps instances alive.** `self` is one of the arguments, so it is part of every key, and the cache belongs to the class. The cache therefore holds a strong reference to each instance it has seen. With `maxsize=None` this is an unbounded leak. With the default `maxsize=128`, up to 128 entries keep their instances alive.

```python
import weakref

class Report:
    @functools.cache
    def total(self) -> int:
        return 42

    @functools.cached_property
    def average(self) -> float:
        return 4.2

leaked, freed = Report(), Report()
leaked.total()
freed.average
leaked_ref, freed_ref = weakref.ref(leaked), weakref.ref(freed)
del leaked, freed
print(leaked_ref() is not None, freed_ref() is not None)
```

```text
True False
```

A **weak reference** points to an object without keeping it alive; calling it returns the object, or `None` if the object is gone. After `del`, no variable refers to either report. The first one still exists, because the cache of `total` holds it. The second one is gone. `cached_property` computes the value once and stores it in the instance's own `__dict__`, so it dies with the instance. Alternatives: cache a module-level function that takes only the values it needs, such as an id.

### 3.6 "What's in `functools` that you use?"

| Tool | What it does | Example |
|---|---|---|
| `wraps` / `update_wrapper` | Copies metadata to the wrapper | §1.5 |
| `lru_cache` / `cache` | Memoisation, with and without a limit | §3.5 |
| `cached_property` | Computes once per instance, stores in `__dict__` | §3.5 |
| `partial` | Returns the function with some arguments already set | `to_int = partial(int, base=2)`; `to_int("101")` is 5 |
| `singledispatch` | Chooses an implementation by the type of the first argument | below |
| `reduce` | Combines a sequence to one value, two items at a time | `reduce(operator.mul, [2, 3, 4])` is 24 |
| `total_ordering` | Class decorator: from `__eq__` and one of `__lt__`, `__le__`, `__gt__`, `__ge__`, derives the others | sortable value objects |

`singledispatch` is the one that surprises people. It replaces a chain of `isinstance` tests, and other modules can add a type without changing the function:

```python
import functools
from datetime import date
from decimal import Decimal

@functools.singledispatch
def to_json(value: object) -> object:
    raise TypeError(f"cannot serialise {type(value).__name__}")

@to_json.register
def _(value: Decimal) -> str:
    return str(value)

@to_json.register
def _(value: date) -> str:
    return value.isoformat()

print(to_json(Decimal("9.90")), to_json(date(2026, 12, 22)))
```

```text
9.90 2026-12-22
```

The function decorated with `@singledispatch` is the fallback. Each `register` reads the annotation of the first parameter and stores the function in a table by type. A call looks at the type of the first argument and, if there is no exact entry, at its base classes.

### 3.7 Decorators to have ready

- **Timing, retry, caching**: written above.
- **`@property`, `@classmethod`, `@staticmethod`**: explained in `week2_python/04_oop_mro.md` §5.
- **`@contextlib.contextmanager`**: turns a generator with one `yield` into a context manager for `with`. See `week2_python/07_iterators_generators_context.md` §4.5.
- **Validation**: check the arguments before the call. Exercise 5 in §5.
- **Authorisation** in a web application: read the current user, raise "forbidden" if a permission is missing, otherwise call the view. In FastAPI the same need is usually covered by a dependency (`Depends(…)`), because a dependency appears in the signature and in the API documentation.
- **Rate limiting**: count calls per user and time window, and refuse above a limit. With more than one server process the counter must be shared, for example in Redis.

💡 When not to use a decorator: if the behaviour needs values that only exist in the middle of the function, or if a reader must know about it to understand the function. A visible call or a `with` block is then more honest. A stack of five decorators is hard to debug.

---

## 4. Exceptions

### 4.1 The problem, and how an exception travels

A function that cannot do its job must tell its caller. Without exceptions it returns a special value, for example `None` or `-1`. Every caller must then test for it, and one forgotten test lets a wrong value travel through the system.

An **exception** is an object that describes a failure. `raise` stops the normal flow and starts a search for a handler:

```python
def parse_amount(text: str) -> int:
    return int(text)

def read_payment(row: dict[str, str]) -> int:
    return parse_amount(row["amount"])

def import_file(rows: list[dict[str, str]]) -> None:
    for row in rows:
        try:
            print("imported", read_payment(row))
        except ValueError as error:
            print("skipped:", error)

import_file([{"amount": "100"}, {"amount": "abc"}, {"amount": "250"}])
```

```text
imported 100
skipped: invalid literal for int() with base 10: 'abc'
imported 250
```

For the second row:

1. `int("abc")` creates a `ValueError` and raises it.
2. `parse_amount` has no handler. Python ends the call and continues in its caller, at the line of the call. This is called **propagation**, or unwinding the stack.
3. `read_payment` has no handler either. It ends too.
4. In `import_file` the call is inside a `try`. Python compares the exception with each `except` clause from top to bottom, using the rule of `isinstance`: a clause matches the named class **and its subclasses**. `ValueError` matches, the handler runs, and the loop continues.

If no caller has a handler, the program prints a **traceback** and exits with status 1. Read a traceback from the bottom: the last line is the error, the lines above it are the calls, with the most recent call last.

The first matching clause wins, so put the specific class before the general one. `except Exception` followed by `except ValueError` makes the second clause unreachable.

### 4.2 The hierarchy (know the top of it)

```text
BaseException
├── SystemExit                    raised by sys.exit()
├── KeyboardInterrupt             the user pressed Ctrl-C
├── GeneratorExit                 a generator is being closed
├── asyncio.CancelledError        a task is being cancelled (here since 3.8)
├── BaseExceptionGroup            3.11+, see 4.7
└── Exception                     ← catch THIS, never BaseException
    ├── ArithmeticError → ZeroDivisionError, OverflowError
    ├── LookupError    → IndexError, KeyError
    ├── OSError        → FileNotFoundError, PermissionError, TimeoutError, ConnectionError → ConnectionResetError…
    ├── ValueError     → UnicodeError       right type, wrong value: int("abc")
    ├── RuntimeError   → NotImplementedError, RecursionError
    ├── TypeError                           wrong type: len(5)
    └── AttributeError, NameError → UnboundLocalError, StopIteration, …
```

**Why do the first four sit outside `Exception`?** They are not errors. They are requests to stop. A broad `except Exception:` in a worker loop should log a failed job and continue with the next one. If it also caught `SystemExit`, `sys.exit()` would not end the program. If it caught `CancelledError`, a task could not be cancelled, and the shutdown of the server would hang. Placing them beside `Exception` makes the common broad handler safe.

If you catch `BaseException` for a cleanup, always end the handler with a bare `raise`.

### 4.3 The full statement, including the part people forget

```python
def process(order: str) -> None:
    print(f"--- {order}")
    try:
        if order == "bad":
            raise ValueError("no address")
        if order == "bug":
            raise KeyError("price")
        print("try: validated")
    except ValueError as error:
        print("except:", error)
    else:
        print("else: committed")
    finally:
        print("finally: connection returned")

for order in ("good", "bad", "bug"):
    try:
        process(order)
    except KeyError as error:
        print("caller received KeyError", error)
```

```text
--- good
try: validated
else: committed
finally: connection returned
--- bad
except: no address
finally: connection returned
--- bug
finally: connection returned
caller received KeyError 'price'
```

- **`try`** holds the code that may fail.
- **`except`** runs if a matching exception was raised. Several classes go in a tuple: `except (TypeError, KeyError) as error:`. Since 3.14 the parentheses may be left out if there is no `as` part. The name after `as` is deleted at the end of the handler; assign it to another variable if you need it later.
- **`else`** runs only if the `try` block finished without an exception. Exceptions raised *in* `else` are not caught by the `except` clauses above.
- **`finally`** runs in all cases: success, handled exception, unhandled exception, `return`, `break`. The third order shows it. There is no handler for `KeyError`, but `finally` runs before the exception continues to the caller.

**`else` is underused and worth mentioning.** Suppose `commit()` stood inside the `try` block and raised a `ValueError` of its own. The handler would report "no address", which is false. With `else`, the `try` contains only the lines whose errors the handler understands.

### 4.4 The traps of `finally`

A `return` in `finally` discards the exception that is on its way:

```python
def charge() -> str:
    try:
        raise ConnectionError("acquirer unreachable")
    finally:
        return "ok"

def next_number() -> int:
    number = 1
    try:
        return number
    finally:
        number = 99

print(charge(), next_number())
```

```text
ok 1
```

`charge` reports success for a payment that failed, and nothing is logged. Python has to leave the function for one reason only. The `return` in `finally` comes last and replaces the exception. It also replaces an earlier `return`. `break` and `continue` that leave the `finally` block do the same. Since Python 3.14 the compiler emits a `SyntaxWarning` for these cases (PEP 765; a PEP is a Python Enhancement Proposal, the design document of a language change). Rule: **`finally` cleans up, it never decides the result.**

`next_number` shows a second detail. The value of `return number` is computed *before* `finally` runs. Binding the name to 99 afterwards changes nothing. If the returned object were a list and `finally` appended to it, the caller would see the change, because it is the same object.

If the cleanup itself raises, the new exception replaces the original one, which remains visible only as its context (§4.5). For files, locks, connections and transactions, prefer `with`: the context manager contains a `finally` that somebody has already written and tested (`week2_python/07_iterators_generators_context.md` §4).

### 4.5 Exception chaining: a real senior marker

**The problem.** Your order service reads settings. If the port is not a number, the caller should get a `ConfigError`, not a `ValueError` from the depths of a parser. But the person who debugs it needs the original error.

```python
class ConfigError(Exception):
    """The application configuration is invalid."""

def load_port(text: str) -> int:
    try:
        return int(text)
    except ValueError as error:
        raise ConfigError(f"invalid port: {text!r}") from error

try:
    load_port("80a")
except ConfigError as error:
    print("error:  ", error)
    print("cause:  ", repr(error.__cause__))
```

```text
error:   invalid port: '80a'
cause:   ValueError("invalid literal for int() with base 10: '80a'")
```

If nobody catches it, both errors appear in the traceback. Shortened (paths, line numbers and the `^^^^` marker lines will differ):

```text
Traceback (most recent call last):
  File "example.py", line 6, in load_port
    return int(text)
ValueError: invalid literal for int() with base 10: '80a'

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  File "example.py", line 11, in <module>
    load_port("80a")
  File "example.py", line 8, in load_port
    raise ConfigError(f"invalid port: {text!r}") from error
ConfigError: invalid port: '80a'
```

There are three ways to raise inside a handler:

| You write | What is set | The line between the two tracebacks | Meaning |
|---|---|---|---|
| `raise New(…) from error` | `__cause__` and `__context__` | "The above exception was the direct cause of the following exception" | I translated the error on purpose |
| `raise New(…)` | `__context__` only | "During handling of the above exception, another exception occurred" | often: the handler itself has a bug |
| `raise New(…) from None` | `__context__`, but hidden | none; only the new traceback is printed | the original is noise for the reader |

Python sets `__context__` automatically whenever an exception is raised while another one is being handled. `from` adds the explicit statement about the cause.

> 🎯 "`raise … from e` sets `__cause__` and says 'direct cause' in the traceback. Raising a new exception inside an `except` block without `from` only sets the implicit `__context__`, and the traceback says 'during handling of the above exception, another exception occurred'. I use `from e` when I deliberately translate a low-level error into a domain error: it keeps the diagnostic trail and gives callers a stable API. And `from None` when the underlying error would only confuse the caller."

**This translation pattern is exactly Hexagonal Architecture at the exception layer**, which connects directly to your CV. In that architecture the business code defines the interfaces it needs (ports), and adapters implement them with a concrete technology. The adapter for the acquirer catches `httpx.ConnectError` and raises your `AcquirerUnavailable from error`. The business code then never imports `httpx`, and you can replace the HTTP library without touching a single `except` in the core. Say that.

A bare `raise`, with nothing after it, is something else: it sends the *current* exception on, unchanged. Use it after logging or cleanup. `raise error` does almost the same, but adds the present line to the traceback, so prefer the bare form.

### 4.6 Custom exceptions: designing the hierarchy

Design from the caller's side. Ask: which *different reactions* do callers need? Each reaction is a class or an attribute.

```python
class AppError(Exception):
    """Base for everything this application raises on purpose."""

class PaymentError(AppError):
    retryable = False

    def __init__(self, message: str, *, transaction_id: str | None = None) -> None:
        super().__init__(message)
        self.transaction_id = transaction_id

class CardDeclined(PaymentError):
    """The issuer said no. Asking again will not help."""

class AcquirerUnavailable(PaymentError):
    """The acquirer was not reached. A later attempt may work."""
    retryable = True

def next_step(error: PaymentError) -> str:
    if error.retryable:
        return f"queue {error.transaction_id} for retry"
    return f"tell the customer: {error}"

for failure in (
    CardDeclined("card declined", transaction_id="tx-1"),
    AcquirerUnavailable("no connection", transaction_id="tx-2"),
):
    try:
        raise failure
    except PaymentError as error:
        print(next_step(error))
```

```text
tell the customer: card declined
queue tx-2 for retry
```

- **One base class per application.** `except AppError:` means "our expected failures". A `KeyError` from a bug is not caught by it and stays visible.
- **Data in attributes, not only in the message.** The caller reads `error.transaction_id`. It must not parse a sentence to decide whether to retry, because somebody will reword the sentence.
- **`super().__init__(message)`** stores the message in `args`, which `str(error)` and the traceback use.
- **Few classes.** A class that no caller handles differently is not needed. Two or three levels are enough.
- **Extra data as keyword arguments with defaults.** Exceptions travel between processes in pickled form (converted to bytes and back), for example from a `ProcessPoolExecutor` worker. Unpickling calls the class with `args` only and restores the attributes afterwards. If `__init__` requires a second positional argument, that call fails with a `TypeError`, and the real error is lost.

At the edge of a web application, one handler maps these classes to HTTP status codes, for example `CardDeclined` to 402 and `AcquirerUnavailable` to 503. The business code knows nothing about HTTP. An unknown exception becomes a 500 with a logged traceback and a neutral message: never send internal details to the client.

> 🎯 **The design point:** "A single base class per application means a caller can write `except AppError:` and know they're catching *our* errors and not swallowing a `KeyError` from a bug. And I put structured attributes on the exception instead of formatting everything into the message, because the caller shouldn't have to parse text to decide whether to retry."

### 4.7 Exception groups (3.11+): several failures at once

A `try` statement was designed for one exception at a time. Concurrent code can produce more. You call three services in parallel, and two of them fail. Which exception should be raised? An `ExceptionGroup` is an exception that contains a list of others, and `except*` handles the part of the group that matches:

```python
def check_payment() -> None:
    raise ExceptionGroup("checks failed", [
        ValueError("bad IBAN"),
        TimeoutError("risk service"),
        ValueError("bad currency"),
    ])

try:
    check_payment()
except* ValueError as group:
    print("invalid input:", [str(error) for error in group.exceptions])
except* TimeoutError as group:
    print("try later:", [str(error) for error in group.exceptions])
```

Expected output:

```text
invalid input: ['bad IBAN', 'bad currency']
try later: ['risk service']
```

- With `except`, at most one handler runs. With `except*`, **several handlers can run for one raise**: each receives a smaller group with the matching exceptions.
- What no clause matches is raised again as a group. Nothing is lost silently.
- The variable is always a group, even if it contains one exception. Read `group.exceptions`.
- One `try` cannot mix `except` and `except*`, and an `except*` block may not contain `return`, `break` or `continue`.

You meet this through `asyncio.TaskGroup`, which runs several tasks and waits for all of them. If one fails, it cancels the others and raises an `ExceptionGroup` with the failures. So `except ValueError:` around a `TaskGroup` does **not** catch a `ValueError` from a task: the raised object is a group. Use `except* ValueError`. `week2_python/02_asyncio.md` §2 has the full comparison with `gather`.

### 4.8 Exception practice: what to say, and why

- **EAFP over LBYL.** EAFP means "easier to ask forgiveness than permission": do the operation and handle the failure. LBYL means "look before you leap": test first. `try: value = d[key]` with `except KeyError` is idiomatic Python. For files and shared data it is also safer. Between `if path.exists():` and `open(path)`, another process can delete the file. That is a **TOCTOU** race (*time of check to time of use*). For a plain default, `d.get(key, default)` is shorter than both.
- **Never a bare `except:`.** It means `except BaseException:` and also catches `KeyboardInterrupt`, `SystemExit` and `CancelledError`.
- **Never `except Exception: pass`.** The program continues with wrong data, and there is no trace of the reason. If you really want to ignore an error, name it: `with contextlib.suppress(FileNotFoundError): path.unlink()`.
- **Catch narrow.** `except KeyError` around one line, not `except Exception` around thirty. A typo inside the block raises `NameError`, and a broad handler would report it as "payment provider error".
- **Handle where you can do something about it.** Lower layers let the exception pass or translate it. The layer that can retry, choose a default or answer the user handles it. A broad `except Exception` belongs in one place: the outermost loop of a worker or the framework's error handler, where it logs and keeps the process alive.
- **Log once.** `logger.exception("payment failed")` inside a handler logs the message with the traceback. If each layer logs and re-raises, one failure appears five times. Either handle and log, or let it pass.
- **Add context without changing the type:** `error.add_note(f"while processing payment {pid}")` followed by a bare `raise` (3.11+). The note is printed below the message in the traceback. It is better than a wrapper exception whose only purpose is a longer message.
- **Don't validate input with `assert`.** `python -O` removes all assertions. Raise `ValueError` instead.

What does a `try` cost? Since Python 3.11, entering a `try` block costs practically nothing if no exception is raised. Raising and catching is much slower than an `if`, because an object and a traceback are built. That matters only in a tight loop in which the failure is the normal case.

### 4.9 The section in one minute

An exception propagates up the call stack until an `except` clause matches its class or a parent class. Catch `Exception` at most, never `BaseException`, because exit, Ctrl-C and cancellation live outside `Exception` on purpose. `else` runs on success and keeps the `try` small; `finally` always runs and must never `return`. Translate at layer boundaries with `raise Domain(…) from e`. Use one base class per application with structured attributes. `ExceptionGroup` and `except*` handle several concurrent failures. Handle an error where you can act on it, log it once, and never swallow it.

---

## 5. Coding drill (do this today, timed, out loud)

**Goal:** write each one from scratch in **under 5 minutes**, narrating as you type.

**Setup:** create an empty folder with one file per exercise, `ex1.py` to `ex9.py`. You need only the standard library. Write your code, paste the *check* below it, and run `python ex1.py`. If the check prints `ok`, it passed. An `AssertionError` names the line of the check that failed. Open the solution only after your attempt. If you were stuck for more than ten minutes, read it, close it and write it again.

### 5.1 `@timer`

Write a `@timer` decorator that prints the execution time, also when the function raises, and preserves the metadata.

```text
@timer
def add(a, b):
    """Add."""
    return a + b

assert add(2, b=3) == 5
assert (add.__name__, add.__doc__) == ("add", "Add.")
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

It is the template of §1.7. Say while typing: "`wraps` keeps the name, `finally` also times failures, and I return the result."

```python
import functools
import time
from collections.abc import Callable
from typing import Any

def timer(func: Callable[..., Any]) -> Callable[..., Any]:
    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        start = time.perf_counter()
        try:
            return func(*args, **kwargs)
        finally:
            print(f"{func.__name__}: {time.perf_counter() - start:.6f} s")
    return wrapper
```

Follow-up: "And in production?" Use `logger.info` or a metrics histogram instead of `print`, so that you can see percentiles.

</details>

### 5.2 `@retry(times, delay, exceptions)`

Exponential backoff with full jitter. Other exceptions must pass through at once, and the last failure must reach the caller.

```text
calls = []

@retry(times=3, delay=0.001, exceptions=(ConnectionError,))
def flaky(error):
    calls.append(1)
    if len(calls) < 3:
        raise error
    return "done"

assert flaky(ConnectionError()) == "done" and len(calls) == 3
calls.clear()
try:
    flaky(KeyError("bug"))
except KeyError:
    assert len(calls) == 1
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import functools
import random
import time
from collections.abc import Callable
from typing import Any

def retry(times: int, delay: float, exceptions: tuple[type[Exception], ...]) -> Callable[..., Any]:
    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            for attempt in range(1, times + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions:
                    if attempt == times:
                        raise
                    time.sleep(random.uniform(0, delay * 2 ** (attempt - 1)))
        return wrapper
    return decorator
```

Say: "Only for idempotent operations, and only for errors that can go away." The reasoning is in §2.2.

</details>

### 5.3 With and without parentheses

Write `@log_calls` that also accepts `@log_calls(prefix="API")`. The default prefix is `"call"`.

```text
@log_calls
def one(): return 1

@log_calls(prefix="API")
def two(): return 2

assert one() + two() == 3        # prints "call one" and "API two"
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import functools
from collections.abc import Callable
from typing import Any

def log_calls(func: Callable[..., Any] | None = None, /, *, prefix: str = "call") -> Callable[..., Any]:
    if func is None:
        return functools.partial(log_calls, prefix=prefix)

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        print(prefix, func.__name__)
        return func(*args, **kwargs)
    return wrapper
```

With parentheses, the first call has no function. It returns `log_calls` with the prefix filled in, and Python calls that with the function.

</details>

### 5.4 `@memoize`

Use a dictionary. Then explain why `functools.lru_cache` or `functools.cache` is better.

```text
runs = []

@memoize
def square(n):
    runs.append(n)
    return n * n

assert [square(3), square(3), square(4)] == [9, 9, 16] and runs == [3, 4]
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import functools
from collections.abc import Callable, Hashable
from typing import Any

def memoize(func: Callable[..., Any]) -> Callable[..., Any]:
    results: dict[Hashable, Any] = {}
    @functools.wraps(func)
    def wrapper(*args: Hashable, **kwargs: Hashable) -> Any:
        key = (args, tuple(sorted(kwargs.items())))
        if key not in results:
            results[key] = func(*args, **kwargs)
        return results[key]
    return wrapper
```

Why the library is better: `lru_cache` can limit the memory with `maxsize`; it has `cache_info()` and `cache_clear()`; it is written in C and faster; and its internal structure stays correct under concurrent calls. Neither version guarantees one execution per key when two threads miss together. `functools.cache` has no limit, exactly like this dictionary.

</details>

### 5.5 `@validate_types`

Check the arguments against the annotations at each call and raise `TypeError` with the parameter's name. Handle plain classes only (`int`, `str`).

Two tools from `inspect` do the work. `signature(func).bind(*args, **kwargs)` assigns the arguments to the parameters as a call would, and its `.arguments` is a dictionary from name to value. `typing.get_type_hints(func)` returns the annotations as real classes, even if they were written as strings.

```text
@validate_types
def charge(amount_minor: int, currency: str = "CHF") -> str:
    return f"{amount_minor} {currency}"

assert charge(100) == "100 CHF"
try:
    charge(100, currency=756)
except TypeError as error:
    assert "currency" in str(error)
else:
    raise AssertionError("no error raised")
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import functools
import inspect
import typing
from collections.abc import Callable
from typing import Any

def validate_types(func: Callable[..., Any]) -> Callable[..., Any]:
    signature = inspect.signature(func)
    hints = typing.get_type_hints(func)

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        for name, value in signature.bind(*args, **kwargs).arguments.items():
            expected = hints.get(name)
            if isinstance(expected, type) and not isinstance(value, expected):
                raise TypeError(f"{name} must be {expected.__name__}, got {type(value).__name__}")
        return func(*args, **kwargs)
    return wrapper
```

The signature and the hints are read once, at decoration time, because that is slow. `isinstance(expected, type)` skips parameters without an annotation and forms such as `int | None`. Two limits to mention: `list[int]` needs its own handling, and `True` passes as an `int`, because `bool` is a subclass of `int`. In production you would use pydantic's `@validate_call`.

</details>

### 5.6 A class-based call counter that works on methods

```text
class Cart:
    @CountCalls
    def add(self, item):
        return f"added {item}"

assert Cart().add("pen") == "added pen"
assert Cart().add(item="ink") == "added ink"
assert Cart.add.count == 2
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
import functools
import types
from collections.abc import Callable
from typing import Any

class CountCalls:
    def __init__(self, func: Callable[..., Any]) -> None:
        functools.update_wrapper(self, func)
        self.func = func
        self.count = 0

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        self.count += 1
        return self.func(*args, **kwargs)

    def __get__(self, instance: object | None, owner: type | None = None) -> Any:
        return self if instance is None else types.MethodType(self, instance)
```

`Cart.add` goes through `__get__` with `instance=None` and returns the counter itself. `Cart().add` returns a bound method.

</details>

### 5.7 A payment exception hierarchy

One base class, a retryable flag, a transaction id. Then write `should_retry(error: Exception) -> bool` that returns false for exceptions it does not know.

```text
assert should_retry(AcquirerTimeout("no answer", transaction_id="tx-1"))
assert not should_retry(CardDeclined("declined", transaction_id="tx-2"))
assert not should_retry(KeyError("bug"))
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class PaymentError(Exception):
    """Base class of all expected payment failures."""
    retryable = False

    def __init__(self, message: str, *, transaction_id: str | None = None) -> None:
        super().__init__(message)
        self.transaction_id = transaction_id

class CardDeclined(PaymentError):
    """Final: the issuer refused."""

class AcquirerTimeout(PaymentError):
    """Outcome unknown: retry only with the same idempotency key."""
    retryable = True

def should_retry(error: Exception) -> bool:
    return isinstance(error, PaymentError) and error.retryable
```

The strong remark here: a timeout is not a failure. The payment may have been executed, so the retry must be idempotent.

</details>

### 5.8 All four branches

Write `transfer(connection, amount)`. In `try` it debits and credits, on a `ValueError` it rolls back and raises again, in `else` it commits, in `finally` it closes the connection. Use this fake connection, which records what happens:

```text
class FakeConnection:
    def __init__(self): self.log = []
    def execute(self, action, amount):
        if amount <= 0: raise ValueError("amount must be positive")
        self.log.append(action)
    def commit(self): self.log.append("commit")
    def rollback(self): self.log.append("rollback")
    def close(self): self.log.append("close")

good, bad = FakeConnection(), FakeConnection()
transfer(good, 100)
try:
    transfer(bad, 0)
except ValueError:
    pass
assert good.log == ["debit", "credit", "commit", "close"]
assert bad.log == ["rollback", "close"]
print("ok")
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
from typing import Any

def transfer(connection: Any, amount: int) -> None:
    try:
        connection.execute("debit", amount)
        connection.execute("credit", amount)
    except ValueError:
        connection.rollback()
        raise
    else:
        connection.commit()
    finally:
        connection.close()
```

`commit` stands in `else`, so an error in the commit does not run the handler for invalid amounts. With a real database, catch `Exception` for the rollback, because any failure must undo the debit, and use the driver's context manager, which does exactly this.

</details>

### 5.9 `raise X from e` against `raise X`

Write one function that converts text to a number and raises `ConfigError` in both ways, depending on a parameter. Run it twice without catching the error, and compare the line between the two tracebacks.

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class ConfigError(Exception):
    pass

def load(text: str, explicit: bool) -> int:
    try:
        return int(text)
    except ValueError as error:
        if explicit:
            raise ConfigError("bad value") from error
        raise ConfigError("bad value")

for explicit in (True, False):
    try:
        load("x", explicit)
    except ConfigError as error:
        print(explicit, error.__cause__ is not None, error.__context__ is not None)
```

```text
True True True
False False True
```

Call `load("x", True)` alone at the end of the file: the traceback says "The above exception was the direct cause of the following exception". With `False` it says "During handling of the above exception, another exception occurred". The original error is visible in both cases. The difference is what you tell the reader: a deliberate translation, or a possible bug in the handler.

</details>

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
14. What is a closure cell, and how can you look at its content?
15. What goes wrong if you put an ordinary timing or retry decorator on an `async def` function?
16. When does the body of a decorator run, and when does the body of the wrapper run?
17. When is a retry dangerous, and what do backoff and jitter each solve?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** It copies `__module__`, `__name__`, `__qualname__`, `__doc__`, the annotations and the type parameters, merges `__dict__`, and sets `__wrapped__` to the original. Without it, logs and `help()` show `wrapper`, `inspect.signature` shows `(*args, **kwargs)`, FastAPI reads wrong parameters, and Flask refuses a second view with the same name.

**2.** Settings → function → call: `def retry(times): def decorator(func): def wrapper(*args, **kwargs): …`. The first returns `decorator`, the second returns `wrapper`, the third calls `func` and returns its result. `@retry(times=3)` first calls `retry(times=3)`, then applies the result to the function.

**3.** The decorated name holds an instance of the decorator class. Plain functions have `__get__`, which creates a bound method with `self`. The instance has no `__get__`, so `order.ship()` calls it without `self`. Implement `__get__` and return `types.MethodType(self, instance)`.

**4.** `f = a(b(f))`. They are applied from bottom to top: first `b`, then `a`. A call runs from top to bottom: `a`'s wrapper, `b`'s wrapper, the body, and back in reverse order.

**5.** The cache belongs to the function in the class, and `self` is part of each key. So the cache holds strong references to the instances and they are never freed while their entries exist. With `maxsize=None` that is unlimited; with 128 it is limited to 128 entries. Use `cached_property`, or cache a module-level function with simple arguments.

**6.** Cancellation is a request to stop, not an error. If it were an `Exception`, a common `except Exception:` would swallow it and the task would continue. It has been a `BaseException` since Python 3.8.

**7.** `raise New() from error` sets `__cause__`. `__context__` is set automatically whenever you raise while another exception is being handled. `from None` hides the context in the traceback.

**8.** Code that should run only if `try` succeeded, but whose own exceptions must not be caught by the handlers above. It keeps the `try` block small.

**9.** The function returns that value. An exception in flight is discarded silently, and an earlier `return` value is replaced. Python 3.14 and later emit a `SyntaxWarning`.

**10.** It handles the matching part of an `ExceptionGroup`, and several `except*` clauses can run for one raise. The rest is raised again. It was added in 3.11 together with `asyncio.TaskGroup`, where several concurrent tasks can fail independently.

**11.** EAFP: try the operation and handle the specific exception. It states the intention directly and avoids the race between the test and the use. LBYL is fine when the test is cheap, clear and free of races.

**12.** All three lambdas share one variable `i` and read it when they are called. The loop has ended with `i == 2`. Fix: `lambda i=i: i`, which stores the current value as a default, or a factory function that creates a new scope.

**13.** It declares that a name belongs to the enclosing function, so an assignment changes that variable. Without it, the assignment makes the name local, and `count += 1` reads the local variable before it has a value: `UnboundLocalError`.

**14.** A small object with one slot that holds a captured variable, shared by the outer function and all inner functions that use the variable. `f.__code__.co_freevars` gives the names and `f.__closure__[0].cell_contents` the value.

**15.** Calling an `async def` function only creates a coroutine. The timer measures that creation, about zero seconds, and the retry never sees the exception, which is raised later at the `await`. The wrapper must be `async def` and must `await` the call.

**16.** The decorator body runs once, when the `def` statement is executed; for module-level functions that is at import. The wrapper body runs at every call.

**17.** When the operation is not idempotent: a timeout doesn't say whether the first attempt was executed, so a second one can charge twice. Backoff gives an overloaded service time to recover. Jitter prevents many clients from returning at the same moment.

</details>

**Tomorrow: MRO and the diamond problem — also on your coding list.**
