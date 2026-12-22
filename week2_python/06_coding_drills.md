# Day 13 — Live Coding Drills

> **Your actual interview's coding tasks were:**
>
> 1. Function decorator implementation
> 2. Raising and handling exceptions challenge
> 3. Multi-Inheritance, Diamond problem & MRO
> 4. Valid palindrome
>
> You passed all four (*"Was coding task checked?: Yes"*). Today is about **speed and narration** — the two things that turn a pass into a strong pass. Senior live-coding is judged on how you think out loud, not just whether the code runs.

---

## 1. How to run a live-coding round (the meta-skill)

### 1.1 The sequence, every time

1. **Restate the problem.** "So I need a function that returns True if the string is a palindrome, considering only alphanumeric characters and ignoring case. Is that right?"
2. **Ask about edge cases before writing.** Empty string? Unicode? Very long input? What's the expected return type on invalid input? **This is the single highest-value habit** — it's the difference between a coder and an engineer.
3. **State your approach and its complexity out loud** before typing. "I'll use two pointers, O(n) time, O(1) space. The alternative is normalise-then-reverse, which is also O(n) time but O(n) space."
4. **Write it.** Narrate as you go, but don't narrate every character.
5. **Test it yourself** with the edge cases you named. Don't wait to be asked.
6. **Then discuss improvements.** "In production I'd add a property-based test. If this were called in a hot loop I'd consider…"

**Silence is the enemy.** A candidate who says "hmm, let me think about the empty-string case" is being evaluated well. A candidate who goes quiet for 90 seconds is not.

### 1.2 What the sequence sounds like

An example for "merge overlapping intervals" (drill 10). Read it aloud once, to get a feeling for the density of talking:

> **You:** "I get a list of start–end pairs and return the same coverage with overlaps joined. So `[1,3]` and `[2,6]` become `[1,6]`. Two questions: is the input sorted? And do `[1,2]` and `[2,3]` count as overlapping?"
>
> **Interviewer:** "Not sorted. Touching intervals should be merged."
>
> **You:** "Good. An empty list returns an empty list. My idea: if I sort by start, an interval can only overlap the last one I kept. So one pass after sorting is enough. O(n log n) for the sort, O(n) for the output. Comparing every pair would be O(n²). Shall I go with the sort?"
>
> *(writes six lines)* "Here I take the maximum of the two ends, because the second interval may lie completely inside the first."
>
> **You:** "Let me trace `[1,10], [2,3]`. Sorted already. I keep `[1,10]`. For `[2,3]`, 2 is less than or equal to 10, so the end is max of 10 and 3, which is 10. Correct. Without the max I would have returned `[1,3]`."

Four of the six rubric points in §4 were earned before or after the code, not in it.

### 1.3 When you are stuck

Say what you know and make the problem smaller. These sentences keep the conversation moving while you think:

- "Let me solve it the slow way first, so that we have something correct." A working O(n²) solution is worth more than half of an O(n) one.
- "Let me do a small example by hand and watch what I do."
- "What information am I computing again and again? I could keep it in a dict."
- "I'd like ten seconds to think about the loop condition." Announced silence is fine.

---

## 2. Valid palindrome — the one they gave you

### 2.1 The problem

A palindrome reads the same in both directions. Given a string, return `True` if it is a palindrome when you look only at letters and digits and ignore upper and lower case.

| Input | Result | Why |
|---|---|---|
| `"A man, a plan, a canal: Panama"` | `True` | `amanaplanacanalpanama` |
| `"race a car"` | `False` | `raceacar` |
| `""` or `".,"` | `True` | nothing to compare, so nothing is wrong |

### 2.2 The solution

Put one index at each end. Move each index inwards over characters that don't count. Compare the two characters. If they differ, the answer is `False`. When the indexes meet, every pair has matched.

```python
def is_palindrome(s: str) -> bool:
    """Two pointers. O(n) time, O(1) space."""
    left, right = 0, len(s) - 1
    while left < right:
        while left < right and not s[left].isalnum():
            left += 1
        while left < right and not s[right].isalnum():
            right -= 1
        if s[left].casefold() != s[right].casefold():
            return False
        left += 1
        right -= 1
    return True


assert is_palindrome("A man, a plan, a canal: Panama")
assert is_palindrome("") and is_palindrome("a") and is_palindrome(".,")
assert not is_palindrome("race a car")
```

The inner loops repeat the condition `left < right`. Without it, `".,"` would run the index past the end of the string and raise `IndexError`. When only punctuation is left, both indexes stop at the same position, the character is compared with itself, and the loop ends.

Trace of `"ab, a"` (say this kind of thing aloud):

| left | right | compared | action |
|---|---|---|---|
| 0 `a` | 4 `a` | equal | move both inwards |
| 1 `b` | 3 space → 2 `,` → 1 `b` | same position | equal, loop ends: `True` |

**Why O(n) with nested loops?** Each step of any loop moves `left` or `right` by one towards the other. Together they can move at most `n` times.

The other approach, in one line:

```python
def is_palindrome_simple(s: str) -> bool:
    """Normalise, then reverse. O(n) time, O(n) space."""
    cleaned = "".join(c.casefold() for c in s if c.isalnum())
    return cleaned == cleaned[::-1]


print(is_palindrome_simple("A man, a plan, a canal: Panama"))
```

```text
True
```

### 2.3 Talking points that raise your score

- **`casefold()` over `lower()`.** `casefold` is designed for caseless *matching* and handles cases `lower` misses — German `ß` casefolds to `ss`. Nobody expects this and it signals real care about text. Be precise if they continue: one character became two, so comparing character by character and comparing the cleaned strings can disagree. `"ßss"` is `ssss` after cleaning, which is a palindrome. The two-pointer version compares `ß` (`ss`) with `s` and says `False`. If such text matters, normalise first.
- **Why two pointers over `s == s[::-1]`:** the slice version is O(n) space and allocates a full copy. Both are O(n) time. In CPython the simple version is often *faster*, because the reversal and comparison run in C. For an interview, mention both and justify your pick: two pointers show the algorithm, the simple one is what you would merge.
- **`isalnum()` is Unicode-aware** — it returns True for `'á'` and `'٣'`. Ask whether that's the desired behaviour; for ASCII-only add `c.isascii()`.
- **Edge cases:** `""` → True. `"a"` → True. `".,"` → True (no alnum characters at all). Say these out loud and test them.

### 2.4 The usual follow-up: one deletion allowed

*"Return `True` if the string can become a palindrome by deleting at most one character."* Assume lowercase letters only.

Move inwards as before. At the first mismatch, one of the two characters must be the one to delete. Try both, and check the rest without further deletions.

```python
def almost_palindrome(s: str) -> bool:
    def clean(left: int, right: int) -> bool:
        while left < right:
            if s[left] != s[right]:
                return False
            left, right = left + 1, right - 1
        return True

    left, right = 0, len(s) - 1
    while left < right:
        if s[left] != s[right]:
            return clean(left + 1, right) or clean(left, right - 1)
        left, right = left + 1, right - 1
    return True


print(almost_palindrome("abca"), almost_palindrome("abc"), almost_palindrome("aba"))
```

```text
True False True
```

Still O(n): the outer loop stops at the first mismatch, and then there are at most two more passes. Deleting each character in turn and testing would be O(n²).

---

## 3. The drill set

**Rules: 15 minutes each, out loud, no autocomplete, no search.** Do the four you were given first, then the extensions.

**How to work.** Use an empty file and Python 3.12 or newer. Read the problem and the examples. Say your questions and your approach before typing. If you are stuck for three minutes, open the hints and read *one* line. Open the solution only after your version passes your own tests, or when the 15 minutes are over. Then score yourself with §4. If you needed the solution, repeat the drill two days later.

### Tier 1 — the ones you were asked

#### Drill 1 — Retry decorator

**Problem.** Write `@retry(times=3, backoff=2)`. It calls the function again when it raises, at most `times` calls in total. Before the second call it waits `delay` seconds, before the third `delay × backoff`, and so on. If the last call fails, the caller gets that exception. The decorated function keeps its name and docstring (`functools.wraps`). Then make it work with *and* without parentheses.

**Example.** A function that fails twice and then returns `"ok"`: with `times=3, delay=0.1, backoff=2` the result is `"ok"` after waits of 0.1 s and 0.2 s. With `times=2` the caller gets the second exception.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. `@retry(times=3)` first *calls* `retry`, and the result of that call decorates the function. So you need three nested functions: one takes the options, one the function, one the arguments of each call.
2. Loop over the attempt numbers. `return` inside `try` leaves the loop on success. In `except`, a plain `raise` passes on the current exception if this was the last attempt.
3. Without parentheses, Python passes the *function* as the first argument. Give the first parameter the default `None` and allow the options by keyword only.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
import functools
import time
from collections.abc import Callable
from typing import ParamSpec, TypeVar

P = ParamSpec("P")
R = TypeVar("R")


def retry(
    times: int = 3,
    backoff: float = 2.0,
    delay: float = 0.1,
    exceptions: tuple[type[Exception], ...] = (Exception,),
    sleep: Callable[[float], None] = time.sleep,
) -> Callable[[Callable[P, R]], Callable[P, R]]:
    if times < 1:
        raise ValueError("times must be at least 1")

    def decorator(func: Callable[P, R]) -> Callable[P, R]:
        @functools.wraps(func)
        def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
            for attempt in range(1, times + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions:
                    if attempt == times:
                        raise
                    sleep(delay * backoff ** (attempt - 1))
            raise AssertionError("unreachable")

        return wrapper

    return decorator


waits: list[float] = []
calls = 0


@retry(times=3, backoff=2, sleep=waits.append)
def fetch() -> str:
    """Fetch the rate."""
    global calls
    calls += 1
    if calls < 3:
        raise ConnectionError(f"attempt {calls}")
    return "ok"


print(fetch(), "after", calls, "calls, waits:", waits)
print(fetch.__name__, "-", fetch.__doc__)
```

```text
ok after 3 calls, waits: [0.1, 0.2]
fetch - Fetch the rate.
```

**Reasoning.** The options live in the closure of `retry`, the function in the closure of `decorator`, and `wrapper` runs at each call. `ParamSpec` tells the type checker that `wrapper` accepts the same parameters as `func`. The `sleep` parameter exists for the test: `waits.append` records the times, so the test takes no time. Say that aloud; designing for tests is a senior signal. Cost: at most `times` calls, O(1) memory.

**With and without parentheses.** If `func` is given, decorate it now. If not, return a decorator that remembers the options:

```python
import functools
from collections.abc import Callable
from typing import Any


def flexible_retry(func: Callable[..., Any] | None = None, *, times: int = 3) -> Callable[..., Any]:
    if func is None:                                          # used as @flexible_retry(times=5)
        return functools.partial(flexible_retry, times=times)

    @functools.wraps(func)                                    # used as @flexible_retry
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        for attempt in range(1, times + 1):
            try:
                return func(*args, **kwargs)
            except Exception:
                if attempt == times:
                    raise

    return wrapper


@flexible_retry
def a() -> str:
    return "bare"


@flexible_retry(times=5)
def b() -> str:
    return "with options"


print(a(), "/", b(), "/", a.__name__, b.__name__)
```

```text
bare / with options / a b
```

`functools.partial(f, times=5)` returns a new callable that is `f` with `times=5` already filled in.

**Follow-ups**

- *"Is it safe to retry a payment?"* Only if the operation is idempotent, meaning that doing it twice has the same effect as once. A timeout doesn't tell you whether the server did the work. Send an idempotency key with each request, so that the server recognises the repetition.
- *"A thousand clients fail at the same moment. What happens?"* They all wait 0.1 s and return together. Add **jitter**, a random part of the wait: `sleep(random.uniform(0, delay * backoff ** (attempt - 1)))`.
- *"Which exceptions would you retry?"* Temporary ones: timeouts, connection errors, HTTP 429 and 503. A validation error fails the same way each time. Hence the `exceptions` parameter.
- *"Does it work on an `async def` function?"* No. Calling it only creates a coroutine, so `try` sees no exception. It needs a second version with `await func(...)` and `await asyncio.sleep(...)`.

</details>

#### Drill 2 — Payment exceptions

**Problem.** Build a small exception hierarchy for payments, in which the caller can distinguish errors that are worth retrying from final ones. Write `charge(gateway, amount)`, which

- translates a low-level `TimeoutError` into your own exception and keeps the original (`raise ... from e`),
- writes a log line only on success (`else`),
- releases a lock in every case (`finally`).

Then explain `__cause__` and `__context__`.

**Example.** With a gateway that times out, the caller catches `GatewayUnavailable`, whose `__cause__` is the `TimeoutError`, and the lock has been released.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. One base class `PaymentError(Exception)`, so callers can catch everything of yours with one line. Put a class attribute `retryable` on it.
2. Order of the parts: `try` (only the risky call), `except` (translate), `else` (runs if there was no exception), `finally` (always).
3. `raise New() from old` sets `__cause__`. A `raise` inside an `except` block without `from` sets only `__context__`.

</details>

<details markdown="1">
<summary><strong>Solution and follow-ups</strong></summary>

```python
from collections.abc import Callable


class PaymentError(Exception):
    """Base class: every error this module raises."""

    retryable = False


class CardDeclined(PaymentError):
    def __init__(self, reason: str) -> None:
        super().__init__(f"card declined: {reason}")
        self.reason = reason


class GatewayUnavailable(PaymentError):
    retryable = True


events: list[str] = []


def charge(gateway: Callable[[int], str], amount: int) -> str:
    events.append("lock")
    try:
        reference = gateway(amount)
    except TimeoutError as exc:
        raise GatewayUnavailable(f"no answer for {amount}") from exc
    else:
        events.append("log success")
        return reference
    finally:
        events.append("unlock")


def good(amount: int) -> str:
    return f"ref-{amount}"


def slow(amount: int) -> str:
    raise TimeoutError("read timed out")


def declined(amount: int) -> str:
    raise CardDeclined("insufficient funds")


for gateway in (good, slow, declined):
    events.clear()
    try:
        result = charge(gateway, 500)
    except PaymentError as exc:
        result = f"{type(exc).__name__}, retryable={exc.retryable}, cause={exc.__cause__!r}"
    print(result, events)
```

```text
ref-500 ['lock', 'log success', 'unlock']
GatewayUnavailable, retryable=True, cause=TimeoutError('read timed out') ['lock', 'unlock']
CardDeclined, retryable=False, cause=None ['lock', 'unlock']
```

**Reasoning.** The caller should not need to know that the gateway uses sockets, so the low-level error is translated at the border of the module. The original is kept, because the person who reads the log needs it. `finally` runs even though `else` contains a `return`. Only the risky call is inside `try`; a bug in the success path must not be mistaken for a gateway timeout.

**`__cause__` and `__context__`**

| Code inside `except` | `__cause__` | `__context__` | Text in the traceback |
|---|---|---|---|
| `raise New() from exc` | `exc` | `exc` | "The above exception was the direct cause of the following exception" |
| `raise New()` | `None` | `exc` | "During handling of the above exception, another exception occurred" |
| `raise New() from None` | `None` | `exc`, but hidden | only the new one |

`__cause__` is a statement by the programmer: this led to that. `__context__` is set automatically, and the second text often means a bug in the handler itself.

**Follow-ups**

- *"Why not catch `Exception` in `charge`?"* A `TypeError` from a programming mistake would look like a payment problem and might be retried.
- *"When do you use `from None`?"* When the original would confuse the reader or expose internals, for example a `KeyError` from an internal dict behind an "unknown currency" error.
- *"What if `finally` itself raises?"* The new exception replaces the first one, which remains only as `__context__`. Keep cleanup code minimal.

</details>

#### Drill 3 — The diamond and the MRO

**Problem.** Without running it, write down the output. Then explain why `A.__init__` runs exactly once.

```python
class A:
    def __init__(self) -> None:
        print("A")


class B(A):
    def __init__(self) -> None:
        print("B")
        super().__init__()


class C(A):
    def __init__(self) -> None:
        print("C")
        super().__init__()


class D(B, C):
    def __init__(self) -> None:
        print("D")
        super().__init__()


D()
print([cls.__name__ for cls in D.__mro__])
```

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. The MRO (method resolution order) is one flat list of classes. Python searches attributes in that order.
2. Two rules cover most cases: a class comes before its parents, and parents keep the order in which you wrote them.
3. `super()` means "the next class after this one in the MRO of the *object's* class".

</details>

<details markdown="1">
<summary><strong>Solution and follow-ups</strong></summary>

```text
D
B
C
A
['D', 'B', 'C', 'A', 'object']
```

**By hand.** Python merges the lists of the parents, plus the list of the parents themselves. It repeatedly takes the first class of a list, if that class does not appear *later* in another list (this is the C3 algorithm):

```text
MRO(B) = B A object      MRO(C) = C A object      parents = B C

merge([B A object], [C A object], [B C])
  B: not later in any list             → take B
  A: appears later in [C A object]     → skip this list for now
  C: not later in any list             → take C
  A                                    → take A
  object                               → take object
```

`A` must wait until all its subclasses are in the list. That is why it appears once, after both `B` and `C`.

**Why `A.__init__` runs once.** Each `super().__init__()` calls the *next* class in this one list. In `B`, the next class is `C`, although `C` is not a parent of `B`. The version without `super()` shows the problem it solves: if `D` called `B.__init__(self)` and `C.__init__(self)`, and each of them called `A.__init__(self)`, the output would be `D B A C A`. `A` would run twice.

**Follow-ups**

- *"What if `B` forgets `super().__init__()`?"* The chain stops there. `C` and `A` are never initialised, and the error appears later as a missing attribute.
- *"How do you pass arguments through?"* Each class takes its own keyword arguments and passes the rest on: `def __init__(self, *, limit, **kwargs): super().__init__(**kwargs)`.
- *"Can the MRO fail?"* Yes. `class X(A, B)` with `B` a subclass of `A` raises `TypeError: Cannot create a consistent method resolution order`: the written order asks for `A` first, and the inheritance asks for `B` first.
- *"Would you design it like this?"* Usually not. Small mixins that each add one capability are fine; for the rest, give the object a collaborator (composition).

</details>

#### Drill 4 — Palindrome, timed

**Problem.** The one from §2. Write both approaches from an empty file in under six minutes, state the complexity of each, and then do the one-deletion follow-up. The solutions are in §2.2 and §2.4.

### Tier 2 — high-probability follow-ups for a senior round

#### Drill 5 — Context manager, two ways

**Problem.** Write a context manager `override(settings, key, value)` for tests. Inside the `with` block, `settings[key]` has the new value. Afterwards the old state is back, also if the block raised, and also if the key did not exist before. Write it as a class with `__enter__`/`__exit__`, and with `@contextlib.contextmanager`. Explain what returning `True` from `__exit__` does.

**Example.** `settings = {"currency": "CHF"}`; inside `with override(settings, "currency", "EUR")` it is `EUR`; after it, `CHF`.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. `__enter__` saves the old value and sets the new one. `__exit__(self, exc_type, exc, tb)` restores.
2. "Key was missing" and "value was `None`" are different. Use a sentinel: `MISSING = object()`.
3. In the generator version, the `yield` is the place where the block runs. An exception in the block is raised *at the yield*, so you need `try/finally`.

</details>

<details markdown="1">
<summary><strong>Solution and follow-ups</strong></summary>

```python
from collections.abc import Iterator
from contextlib import contextmanager
from types import TracebackType
from typing import Any

MISSING: Any = object()


def restore(settings: dict[str, Any], key: str, old: Any) -> None:
    if old is MISSING:
        settings.pop(key, None)
    else:
        settings[key] = old


class Override:
    def __init__(self, settings: dict[str, Any], key: str, value: Any) -> None:
        self.settings, self.key, self.value = settings, key, value

    def __enter__(self) -> dict[str, Any]:
        self.old = self.settings.get(self.key, MISSING)
        self.settings[self.key] = self.value
        return self.settings

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        restore(self.settings, self.key, self.old)


@contextmanager
def override(settings: dict[str, Any], key: str, value: Any) -> Iterator[dict[str, Any]]:
    old = settings.get(key, MISSING)
    settings[key] = value
    try:
        yield settings
    finally:
        restore(settings, key, old)


settings: dict[str, Any] = {"currency": "CHF"}
for manager in (Override, override):
    try:
        with manager(settings, "currency", "EUR"), manager(settings, "debug", True):
            print("inside:", settings)
            raise RuntimeError("test failed")
    except RuntimeError as exc:
        print("after: ", settings, "-", exc)
```

```text
inside: {'currency': 'EUR', 'debug': True}
after:  {'currency': 'CHF'} - test failed
inside: {'currency': 'EUR', 'debug': True}
after:  {'currency': 'CHF'} - test failed
```

**What `True` from `__exit__` does.** It *suppresses* the exception: the program continues after the `with` block as if nothing had happened. That is a classic gotcha. This `__exit__` returns `None`, which is false, so the error continues to the caller. In the generator version, you suppress by catching the exception around the `yield` and not raising it again.

**Follow-ups**

- *"What happens without `try/finally` in the generator?"* If the block raises, the exception appears at the `yield`, and the lines after it never run. The setting stays changed for all following tests.
- *"Is it thread-safe?"* No. The dictionary is shared, so other threads see the override. For a value per thread or per request use `contextvars`.

</details>

#### Drill 6 — LRU cache from scratch

**Problem.** Build a cache with a fixed capacity. `get(key)` returns the value or `None`. `put(key, value)` stores it. When the cache is full, the *least recently used* entry is removed; both `get` and `put` count as use. Both operations must be O(1).

**Example.** Capacity 2: `put(a)`, `put(b)`, `get(a)`, `put(c)` removes `b`, because `a` was used more recently.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. A dict finds a key in O(1) but does not know the order of use. Which structure can move an element from the middle to the end in O(1)?
2. A doubly linked list: each node knows its neighbours, so it can be removed without searching. The dict maps each key to its *node*.
3. Use two dummy nodes, one at each end. Then every real node always has two neighbours, and no operation has a special case.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
from typing import Generic, TypeVar

K = TypeVar("K")
V = TypeVar("V")


class Node:
    __slots__ = ("key", "value", "prev", "next")

    def __init__(self, key: object = None, value: object = None) -> None:
        self.key, self.value = key, value
        self.prev: "Node" = self
        self.next: "Node" = self


class LRUCache(Generic[K, V]):
    def __init__(self, capacity: int) -> None:
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        self.capacity = capacity
        self._nodes: dict[K, Node] = {}
        self._old, self._new = Node(), Node()          # dummy ends
        self._old.next, self._new.prev = self._new, self._old

    def _unlink(self, node: Node) -> None:
        node.prev.next, node.next.prev = node.next, node.prev

    def _append(self, node: Node) -> None:             # in front of the "new" end
        last = self._new.prev
        last.next = self._new.prev = node
        node.prev, node.next = last, self._new

    def get(self, key: K) -> V | None:
        node = self._nodes.get(key)
        if node is None:
            return None
        self._unlink(node)
        self._append(node)
        return node.value  # type: ignore[return-value]

    def put(self, key: K, value: V) -> None:
        node = self._nodes.get(key)
        if node is not None:
            node.value = value
            self._unlink(node)
        else:
            if len(self._nodes) == self.capacity:
                oldest = self._old.next
                self._unlink(oldest)
                del self._nodes[oldest.key]  # type: ignore[arg-type]
            node = self._nodes[key] = Node(key, value)
        self._append(node)


cache: LRUCache[str, int] = LRUCache(2)
cache.put("a", 1)
cache.put("b", 2)
cache.get("a")
cache.put("c", 3)
print(cache.get("a"), cache.get("b"), cache.get("c"))
cache.put("a", 10)
cache.put("d", 4)
print(cache.get("a"), cache.get("c"), cache.get("d"))
```

```text
1 None 3
10 None 4
```

The list after `put(a)`, `put(b)`, `get(a)`:

```text
[old end] <-> b <-> a <-> [new end]        the next victim is b, right after the old end
```

**Complexity.** Each operation does one dict lookup and changes a fixed number of pointers: O(1) time, O(capacity) memory. The node stores its key, because on eviction you start from the node and must delete the dict entry.

**The shortcut.** `collections.OrderedDict` contains this same combination:

```python
from collections import OrderedDict


class ShortLRU:
    def __init__(self, capacity: int) -> None:
        self.capacity = capacity
        self.data: OrderedDict[str, int] = OrderedDict()

    def get(self, key: str) -> int | None:
        if key not in self.data:
            return None
        self.data.move_to_end(key)
        return self.data[key]

    def put(self, key: str, value: int) -> None:
        self.data[key] = value
        self.data.move_to_end(key)
        if len(self.data) > self.capacity:
            self.data.popitem(last=False)          # False: from the old end


short = ShortLRU(2)
short.put("a", 1)
short.put("b", 2)
short.get("a")
short.put("c", 3)
print(list(short.data))
```

```text
['a', 'c']
```

**Follow-ups**

- *"What would you use in production?"* `functools.lru_cache(maxsize=…)` for the results of a pure function in one process. Redis, if several processes must share the cache.
- *"Make it thread-safe."* One `threading.Lock` around the body of `get` and `put`. Even `get` changes the list, so a "read" needs the lock too.
- *"`None` is a valid value for me."* Then `get` is ambiguous. Raise `KeyError`, or accept a `default` argument.
- *"Entries should also expire."* Store an expiry time in the node, and treat an expired node as missing in `get`.

</details>

#### Drill 7 — Flatten a nested list

**Problem.** Given lists nested to any depth, produce all non-list elements from left to right. Write it recursively, then iteratively. Discuss the recursion limit.

**Example.** `[1, [2, [3, "ab"], []], 4]` → `1, 2, 3, "ab", 4`.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. Recursive generator: for each item, if it is a list, `yield from flatten(item)`, otherwise `yield item`.
2. Test for `list`, not for "is iterable". A string is iterable, and its elements are strings again, without end.
3. Iterative: recursion remembers "where was I in the outer list". Keep a stack of *iterators*, because an iterator remembers its position.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
from collections.abc import Iterator
from typing import Any


def flatten(items: list[Any]) -> Iterator[Any]:
    for item in items:
        if isinstance(item, list):
            yield from flatten(item)
        else:
            yield item


def flatten_iter(items: list[Any]) -> Iterator[Any]:
    stack = [iter(items)]
    while stack:
        for item in stack[-1]:              # continues where this iterator stopped
            if isinstance(item, list):
                stack.append(iter(item))
                break                       # go into the inner list first
            yield item
        else:                               # the loop ended without break: exhausted
            stack.pop()


data = [1, [2, [3, "ab"], []], 4]
print(list(flatten(data)))
print(list(flatten_iter(data)))

deep: list[Any] = [0]
for _ in range(50_000):
    deep = [deep]
print(list(flatten_iter(deep)))
try:
    list(flatten(deep))
except RecursionError:
    print("RecursionError")
```

```text
[1, 2, 3, 'ab', 4]
[1, 2, 3, 'ab', 4]
[0]
RecursionError
```

The `else` of a `for` loop runs only if the loop ended without `break`. Here it means "this list is finished, return to the one outside".

**Complexity.** For `n` elements in total and depth `d`, the iterative version takes O(n) time and O(d) memory. The recursive one passes each value through all enclosing generators, so it is O(n × d) in the worst case.

**Follow-ups**

- *"What is the recursion limit?"* 1000 Python calls by default (`sys.getrecursionlimit()`). For data that comes from outside, raising the limit is not a fix, because an attacker can always nest deeper. Use the iterative version or reject input above a certain depth.
- *"What if a list contains itself?"* Both versions run forever, or until an error. Keep the `id()` of the lists on the current path in a set, and raise an error when you meet one again.
- *"And if there is only one level?"* `itertools.chain.from_iterable(items)`.

</details>

#### Drill 8 — Iterator and generator

**Problem.** Write an iterator class `Batches(iterable, size)` that yields lists of up to `size` items. You need it to insert rows into a database in groups. Then write the generator equivalent in three lines, and explain why it is better.

**Example.** `Batches("abcde", 2)` → `['a', 'b']`, `['c', 'd']`, `['e']`.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. The input can be any iterable, also a generator. So don't use `len` or slices. Call `iter()` once and keep the result.
2. `itertools.islice(it, size)` takes at most `size` items from an iterator.
3. An empty batch means that the input is finished: raise `StopIteration`.

</details>

<details markdown="1">
<summary><strong>Solution and follow-ups</strong></summary>

```python
from collections.abc import Iterable, Iterator
from itertools import islice
from typing import Generic, TypeVar

T = TypeVar("T")


class Batches(Generic[T]):
    def __init__(self, iterable: Iterable[T], size: int) -> None:
        if size < 1:
            raise ValueError("size must be at least 1")
        self._it = iter(iterable)
        self._size = size

    def __iter__(self) -> "Batches[T]":
        return self

    def __next__(self) -> list[T]:
        batch = list(islice(self._it, self._size))
        if not batch:
            raise StopIteration
        return batch


def batches(iterable: Iterable[T], size: int) -> Iterator[list[T]]:
    it = iter(iterable)
    while batch := list(islice(it, size)):
        yield batch


print(list(Batches("abcde", 2)))
print(list(batches((n * n for n in range(5)), 3)))
print(list(batches([], 3)))
```

```text
[['a', 'b'], ['c', 'd'], ['e']]
[[0, 1, 4], [9, 16]]
[]
```

`:=` assigns and returns the value in one expression, so the loop stops at the first empty list.

**Why the generator is better.** Python writes `__iter__`, `__next__` and `StopIteration` for you, and local variables keep the state. There is less code in which to make a mistake. The class is worth it when the object needs further methods, for example `remaining()`. Both hold one batch in memory at a time.

**Follow-ups**

- *"Where is the bug if I write `iter(iterable)` inside the loop?"* For a list, each call starts again from the beginning: an endless loop over the first batch.
- *"The generator does not check `size`. Add the check. When does it run?"* At the first `next()`, not at the call, because the body of a generator starts only then. To check early, put the check in a normal function that returns the inner generator.
- *"Does the standard library have this?"* `itertools.batched(iterable, n)` since 3.12. It yields tuples.

</details>

#### Drill 9 — Rate limiter

**Problem.** Write `TokenBucket(rate, capacity)` with a method `allow() -> bool`. On average it permits `rate` calls per second, but a client that was quiet may send up to `capacity` calls at once. It must be testable without waiting. Mention a sliding window as the alternative. This drill leads directly into the system design conversation.

**Example.** `rate=1, capacity=3`: at time 0, three calls pass and the fourth is refused. At time 2, two more pass.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. Imagine a bucket with tokens. Each call takes one. The bucket is refilled at a constant rate, up to its capacity.
2. You need no timer. At each call, compute how many tokens were added since the last call: `elapsed × rate`.
3. Pass the clock in as a function, so that a test can control the time. Use `time.monotonic` as the default: the wall clock can jump when it is synchronised.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
import threading
import time
from collections.abc import Callable


class TokenBucket:
    def __init__(
        self, rate: float, capacity: int, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.rate = rate
        self.capacity = capacity
        self._clock = clock
        self._tokens = float(capacity)                 # start full
        self._last = clock()
        self._lock = threading.Lock()

    def allow(self) -> bool:
        with self._lock:
            now = self._clock()
            self._tokens = min(self.capacity, self._tokens + (now - self._last) * self.rate)
            self._last = now
            if self._tokens < 1:
                return False
            self._tokens -= 1
            return True


now = 0.0
bucket = TokenBucket(rate=1, capacity=3, clock=lambda: now)
print("t=0: ", [bucket.allow() for _ in range(4)])
now = 2.0
print("t=2: ", [bucket.allow() for _ in range(3)])
now = 100.0
print("t=100:", [bucket.allow() for _ in range(4)])
```

```text
t=0:  [True, True, True, False]
t=2:  [True, True, False]
t=100: [True, True, True, False]
```

**Reasoning.** At t=100 there are three tokens and not 98, because `min` limits the refill. The lock makes "read tokens, compare, subtract" one step; without it, two threads could both take the last token. O(1) time and memory per client.

**The alternative: sliding window log.** Keep the timestamps of the accepted calls in a `deque`. Remove those older than the window, and accept if fewer than the limit remain. It is exact ("never more than 100 in any 60 seconds"), but it stores one timestamp per call.

**Follow-ups**

- *"One limit per customer?"* A dict from customer ID to bucket. Remember to remove the buckets of inactive customers, or it is a memory leak (`week2_python/05_internals_memory.md` §3.10).
- *"Ten servers behind a load balancer?"* Each would have its own bucket, so the real limit is ten times higher. Keep the bucket in Redis and do the calculation in a Lua script, which Redis executes as one atomic step.
- *"What do you return to the client?"* HTTP 429 (Too Many Requests) with a `Retry-After` header that says how many seconds to wait: here `(1 − tokens) / rate`, rounded up, because the header takes whole seconds.

</details>

#### Drill 10 — Merge overlapping intervals

**Problem.** Given `[start, end]` pairs in any order, join all that overlap or touch, and return them sorted.

**Example.** `[[8, 10], [1, 3], [2, 6], [10, 12]]` → `[[1, 6], [8, 12]]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. After sorting by start, which intervals can the next one overlap?
2. Only the last merged one. Compare the new start with the last end.
3. If they overlap, the new end is the *maximum* of both ends.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
def merge(intervals: list[list[int]]) -> list[list[int]]:
    merged: list[list[int]] = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged


print(merge([[8, 10], [1, 3], [2, 6], [10, 12]]))
print(merge([[1, 10], [2, 3]]), merge([]))
```

```text
[[1, 6], [8, 12]]
[[1, 10]] []
```

**Why only the last one matters.** The earlier merged intervals end before the last one starts, and the new interval starts at or after the last one's start. So it can't reach them.

**Complexity.** O(n log n) time for sorting, O(n) memory. `merged.append([start, end])` creates new lists, so the caller's data is not changed.

**Follow-ups**

- *"Touching intervals should stay separate."* Change `<=` to `<`.
- *"How many meeting rooms do you need?"* A different question: the maximum number of intervals open at one time. Sort all starts and ends as events, +1 at a start and −1 at an end, and take the highest running sum.
- *"Intervals arrive one at a time."* Keep the merged list sorted, find the position with `bisect`, and merge with the neighbours: O(log n) for the search, O(n) for the insertion.

</details>

#### Drill 11 — Group by, and word frequency

**Problem.** (a) `group_by(items, key)` returns a dict from each key to the list of its items. (b) `top_words(text, n)` returns the `n` most frequent words, ignoring case and punctuation. Words with equal counts are in alphabetical order.

**Example.** `top_words("The cat. The dog! A cat?", 2)` → `[("cat", 2), ("the", 2)]`.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. `defaultdict(list)` creates an empty list when a key is missing.
2. `re.findall(r"\w+", text.casefold())` returns the words. `Counter` counts them.
3. `Counter.most_common(n)` keeps the order of first appearance when counts are equal. For alphabetical order, sort with the key `(-count, word)`.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
import re
from collections import Counter, defaultdict
from collections.abc import Callable, Hashable, Iterable
from typing import TypeVar

T = TypeVar("T")
K = TypeVar("K", bound=Hashable)


def group_by(items: Iterable[T], key: Callable[[T], K]) -> dict[K, list[T]]:
    groups: defaultdict[K, list[T]] = defaultdict(list)
    for item in items:
        groups[key(item)].append(item)
    return dict(groups)


def top_words(text: str, n: int) -> list[tuple[str, int]]:
    counts = Counter(re.findall(r"\w+", text.casefold()))
    return sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))[:n]


print(group_by([("coop", 5), ("sbb", 9), ("coop", 2)], key=lambda p: p[0]))
print(top_words("The cat. The dog! A cat?", 2))
print(Counter("the cat the dog a cat".split()).most_common(2))
```

```text
{'coop': [('coop', 5), ('coop', 2)], 'sbb': [('sbb', 9)]}
[('cat', 2), ('the', 2)]
[('the', 2), ('cat', 2)]
```

`group_by` returns `dict(groups)`, because with a `defaultdict` a later `result["typo"]` would silently create an empty group.

**Complexity.** `group_by` is O(n). `top_words` is O(w) for counting `w` words plus O(u log u) for sorting the `u` different ones.

**Follow-ups**

- *"Only the top 10 of 50 million different words?"* `heapq.nsmallest(10, counts.items(), key=…)` with the same key. It keeps only ten items in a heap: O(u log 10) instead of a full sort.
- *"The file is larger than memory."* Read it line by line and call `counts.update(words)`. Then only the distinct words must fit.
- *"Why not `itertools.groupby`?"* It groups only *neighbouring* items, so the input must be sorted by the key first.

</details>

#### Drill 12 — Thread-safe singleton

**Problem.** A class must have exactly one instance per process, also when several threads ask for it at the same moment. Write it with double-checked locking. Then explain why a module-level instance is more Pythonic, and what is wrong with `functools.cache` here.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. Without a lock: thread 1 sees "no instance", is paused, thread 2 creates one, thread 1 continues and creates a second one.
2. Taking the lock at each access is correct but unnecessary once the instance exists. Check first without the lock.
3. After taking the lock you must check *again*: another thread may have created the instance while you were waiting.

</details>

<details markdown="1">
<summary><strong>Solution and follow-ups</strong></summary>

```python
import functools
import threading
import time
from collections.abc import Callable


class Config:
    _instance: "Config | None" = None
    _lock = threading.Lock()

    @classmethod
    def get(cls) -> "Config":
        if cls._instance is None:                  # fast path, no lock
            with cls._lock:
                if cls._instance is None:          # someone may have been faster
                    time.sleep(0.05)               # a slow setup, to provoke the race
                    cls._instance = cls()
        return cls._instance


@functools.cache
def cached_config() -> object:
    time.sleep(0.05)
    return object()


def distinct(get: Callable[[], object], threads: int = 8) -> int:
    found: list[object] = []
    workers = [threading.Thread(target=lambda: found.append(get())) for _ in range(threads)]
    for w in workers:
        w.start()
    for w in workers:
        w.join()
    return len({id(x) for x in found})


print("double-checked lock:", distinct(Config.get), "instance")
print("functools.cache:    ", distinct(cached_config), "instances")
```

```text
double-checked lock: 1 instance
functools.cache:     8 instances
```

**Reasoning.** The second check is the point of the pattern. Remove it, and every thread that waited for the lock creates its own instance.

**What to use instead.** Put `config = Config()` at the bottom of a module `config.py` and import it. Python runs a module only once, protected by an import lock, and stores it in `sys.modules`. This is thread-safe without any code of yours.

`@functools.cache` on a function without parameters is popular too, and it creates the object only when needed. But note the second line of the output. Its internal dictionary is safe, yet it does not hold a lock *while your function runs*. Threads that arrive during the first call all execute it. That is fine for a settings object, and wrong for something that must exist once. Call it once at startup, before the threads exist, or use a lock.

**Follow-ups**

- *"Is it one instance with four Gunicorn workers?"* No, one per process: four. For exactly one in the whole system you need something outside, for example a database lock.
- *"Why do people dislike singletons?"* They are global state: hidden dependencies, and tests that influence each other. Create the object once in `main` and pass it to those who need it (dependency injection).

</details>

#### Drill 13 — Async fetch with bounded concurrency

**Problem.** `fetch_all(urls, fetch, limit)` calls the async function `fetch` for each URL, with at most `limit` calls running at once. It returns the results in the order of the input. If one call fails, the others are cancelled and the error reaches the caller. Use `Semaphore` and `TaskGroup`. This is directly relevant given their AsyncIO focus.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. A semaphore is a counter with waiting: `async with semaphore:` takes a place, and if none is free, it waits until one is returned.
2. `async with asyncio.TaskGroup() as tg:` waits at its end for all tasks, and cancels the rest if one fails.
3. Keep the task objects in a list. After the block, read `task.result()` in the same order.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
import asyncio
from collections.abc import Awaitable, Callable, Sequence


async def fetch_all(
    urls: Sequence[str], fetch: Callable[[str], Awaitable[str]], limit: int
) -> list[str]:
    semaphore = asyncio.Semaphore(limit)

    async def one(url: str) -> str:
        async with semaphore:
            return await fetch(url)

    async with asyncio.TaskGroup() as tg:
        tasks = [tg.create_task(one(url)) for url in urls]
    return [task.result() for task in tasks]


async def main() -> None:
    running = peak = 0

    async def fake_fetch(url: str) -> str:
        nonlocal running, peak
        running += 1
        peak = max(peak, running)
        await asyncio.sleep(0.01)                  # stands for the network
        running -= 1
        return url.upper()

    results = await fetch_all([f"u{i}" for i in range(20)], fake_fetch, limit=5)
    print(results[:3], len(results), "peak:", peak)


asyncio.run(main())
```

```text
['U0', 'U1', 'U2'] 20 peak: 5
```

**Reasoning.** All 20 tasks exist at once, but only five are past the semaphore. Total time is about `n / limit × latency`. The test proves the limit by measuring the peak, not by believing it.

**Follow-ups**

- *"One failing URL should not stop the others."* Catch the expected exception inside `one` and return it as a value, so the group never sees it.
- *"A million URLs?"* Then a million tasks exist at once and take a very large amount of memory while they wait. Start `limit` worker tasks that take URLs from an `asyncio.Queue(maxsize=…)` (drill 15).
- *"What does the caller see on failure?"* An `ExceptionGroup`, handled with `except*`. `TaskGroup` needs Python 3.11+. On older versions, `asyncio.gather` returns ordered results but does not cancel the remaining calls.
- *"What limit do you choose?"* It depends on the server: its rate limit and its connection pool. Start low, measure, and increase until latency rises.

</details>

#### Drill 14 — Binary search

**Problem.** `find(xs, target)` returns the index of the *first* occurrence of `target` in a sorted list, or −1. It must be correct at the first attempt.

**Example.** `find([1, 3, 3, 3, 8], 3)` → `1`; `find([], 3)` → `-1`.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. Search for a *position*: the first index whose value is not smaller than the target. Check for equality only at the end.
2. Keep one invariant: everything before `lo` is smaller than the target, everything from `hi` on is not. Start with `lo = 0, hi = len(xs)`.
3. `xs[mid] < target` → `lo = mid + 1`. Otherwise → `hi = mid`. Stop when `lo == hi`.

</details>

<details markdown="1">
<summary><strong>Solution, complexity and follow-ups</strong></summary>

```python
from bisect import bisect_left


def find(xs: list[int], target: int) -> int:
    lo, hi = 0, len(xs)
    while lo < hi:
        mid = (lo + hi) // 2
        if xs[mid] < target:
            lo = mid + 1
        else:
            hi = mid
    return lo if lo < len(xs) and xs[lo] == target else -1


def find_bisect(xs: list[int], target: int) -> int:
    i = bisect_left(xs, target)
    return i if i < len(xs) and xs[i] == target else -1


print(find([1, 3, 3, 3, 8], 3), find([], 3), find([1, 2], 9), find([1, 2], 0))

for size in range(8):                              # compare with the obvious version
    xs = [i // 2 * 2 for i in range(size)]
    for t in range(-1, 9):
        expected = xs.index(t) if t in xs else -1
        assert find(xs, t) == find_bisect(xs, t) == expected
print("all checked")
```

```text
1 -1 -1 -1
all checked
```

Trace of `find([1, 3, 3, 3, 8], 3)`:

| lo | hi | mid | `xs[mid]` | action |
|---|---|---|---|---|
| 0 | 5 | 2 | 3, not smaller | `hi = 2` |
| 0 | 2 | 1 | 3, not smaller | `hi = 1` |
| 0 | 1 | 0 | 1, smaller | `lo = 1` |
| 1 | 1 | | | stop: position 1 |

**Why it ends.** `mid` is always at least `lo` and smaller than `hi`, so each step makes the range smaller. Writing `lo = mid` instead of `mid + 1` is the classic endless loop. O(log n) time, O(1) memory: a million elements need at most 20 steps.

**Follow-ups**

- *"How many occurrences?"* `bisect_right(xs, t) - bisect_left(xs, t)`. `bisect_right` gives the position *after* the last one.
- *"Search a list of objects by one field."* `bisect_left(rows, target, key=lambda r: r.amount)`; `key` exists since 3.10.
- *"Is a sorted list a good index if data arrives all the time?"* `bisect.insort` finds the place in O(log n) but moves elements in O(n). That is why databases use B-trees.

</details>

#### Drill 15 — Producer and consumer

**Problem.** One producer creates jobs, several consumers process them. The queue has a maximum size, so a fast producer must wait. After the last job, all consumers must end cleanly. Write it with threads and `queue.Queue`, then with `asyncio.Queue`. Explain the sentinel pattern.

<details markdown="1">
<summary><strong>Hints</strong> (read one line at a time)</summary>

1. `queue.put()` blocks when the queue is full, and `queue.get()` blocks when it is empty. You need no locks of your own.
2. A consumer that waits in `get()` can't know that nothing more will come. Tell it through the queue itself.
3. A *sentinel* is a special object that means "end". One consumer takes one sentinel, so you need one per consumer.

</details>

<details markdown="1">
<summary><strong>Solution and follow-ups</strong></summary>

```python
import asyncio
import queue
import threading

DONE = object()
CONSUMERS = 3


def with_threads(jobs: int) -> int:
    q: queue.Queue[object] = queue.Queue(maxsize=5)
    results: queue.Queue[int] = queue.Queue()

    def consume() -> None:
        while (job := q.get()) is not DONE:
            assert isinstance(job, int)
            results.put(job * job)

    workers = [threading.Thread(target=consume) for _ in range(CONSUMERS)]
    for w in workers:
        w.start()
    for job in range(jobs):
        q.put(job)                                 # waits while the queue is full
    for _ in workers:
        q.put(DONE)
    for w in workers:
        w.join()
    return sum(results.get() for _ in range(jobs))


async def with_asyncio(jobs: int) -> int:
    q: asyncio.Queue[object] = asyncio.Queue(maxsize=5)
    total = 0

    async def consume() -> None:
        nonlocal total
        while (job := await q.get()) is not DONE:
            assert isinstance(job, int)
            await asyncio.sleep(0)                 # stands for real asynchronous work
            total += job * job

    workers = [asyncio.create_task(consume()) for _ in range(CONSUMERS)]
    for job in range(jobs):
        await q.put(job)
    for _ in workers:
        await q.put(DONE)
    await asyncio.gather(*workers)
    return total


print(with_threads(100), asyncio.run(with_asyncio(100)), sum(n * n for n in range(100)))
```

```text
328350 328350 328350
```

**Reasoning.** The queue is first in, first out. All jobs were put before the sentinels, so they are taken first and none is lost. `maxsize` gives **backpressure**: the producer slows down to the speed of the consumers, instead of filling the memory. The comparison uses `is`, because the sentinel is identified by identity; `None` as a sentinel would fail if `None` could be a job.

`total += job * job` needs no lock in the asyncio version, because there is no `await` between reading and writing `total`. The threads don't share a total for the same reason: there, it would need one.

**Follow-ups**

- *"What if a consumer raises an exception?"* In the thread version that thread dies. If all die, the producer waits forever in `put`. Catch exceptions per job, log them, and continue.
- *"Why three sentinels?"* With one, only one consumer ends, and the others wait forever.
- *"Is there something built in?"* Since 3.13 both queues have `shutdown()`. After it, `get` still returns the remaining items and then raises `ShutDown` (for asyncio, `QueueShutDown`).
- *"And if the process crashes?"* The jobs in memory are lost. If that matters, use a durable queue: RabbitMQ, or a table in PostgreSQL.

</details>

### Tier 3 — Python-specific "do you really know this" questions

Say your answer aloud before you open the block. Two minutes each.

**16.** What does this print, and why?

```python
def f(x, acc=[]):
    acc.append(x); return acc
print(f(1), f(2), f(3))
```

**17.** Why does this print `[2, 2, 2]`?

```python
fns = [lambda: i for i in range(3)]
print([f() for f in fns])
```

**18.** What is the difference between `list.sort()` and `sorted()`? Which is stable?

**19.** `a = [[0]*3]*3; a[0][0] = 1` — what happens and why?

**20.** What's the output order of `try/except/else/finally` with a `return` in each?

<details markdown="1">
<summary><strong>Answers to Tier 3</strong></summary>

**16** prints `[1, 2, 3] [1, 2, 3] [1, 2, 3]`. The default list is created **once**, when `def` runs, and shared by every call. All three arguments are evaluated before `print` runs, and they're the same list object, so you see its final state three times. The fix creates a new list at each call:

```python
def f(x: int, acc: list[int] | None = None) -> list[int]:
    acc = [] if acc is None else acc
    acc.append(x)
    return acc


print(f(1), f(2), f(3))
```

```text
[1] [2] [3]
```

**17** is late binding. A lambda stores the *variable* `i`, not its value, and looks it up when it is called. By then the loop has ended with `i == 2` (`week2_python/03_decorators_exceptions.md` §0). The fix, `lambda i=i: i`, uses the rule of question 16 in your favour: a default value is evaluated when the lambda is created, so each lambda keeps its own number. `functools.partial(func, i)` does the same more visibly.

**18** `list.sort()` sorts in place and returns `None`, so `xs = xs.sort()` is a classic bug. `sorted()` returns a new list and accepts any iterable. Both use the same algorithm, a merge sort that makes use of parts that are already sorted (Timsort), and both are **stable**: equal keys keep their original order. Stability is what makes sorting by several keys in successive passes work. Sort by the *less* important key first:

```python
rows = [("sbb", 5), ("coop", 9), ("coop", 5), ("sbb", 9)]
rows.sort(key=lambda r: r[0])                      # second criterion: name, ascending
rows.sort(key=lambda r: r[1], reverse=True)        # first criterion: amount, descending
print(rows)
```

```text
[('coop', 9), ('sbb', 9), ('coop', 5), ('sbb', 5)]
```

**19** gives `[[1, 0, 0], [1, 0, 0], [1, 0, 0]]`. `[row] * 3` repeats the *reference* to one inner list three times, so there is one row with three positions pointing to it. `[0] * 3` has no such problem, because `a[0][0] = 1` replaces a reference and does not change the number 0. Fix: `[[0] * 3 for _ in range(3)]`, which evaluates `[0] * 3` once per row.

**20** If `try` returns, `else` is skipped: it only runs when `try` finishes without an exception **and** without leaving early. `finally` always runs, and a `return` in `finally` **overrides** whatever was being returned — or raised:

```python
def normal(fail: bool) -> str:
    try:
        print("try", end=" ")
        if fail:
            raise ValueError
    except ValueError:
        print("except", end=" ")
        return "from except"
    else:
        print("else", end=" ")
        return "from else"
    finally:
        print("finally", end=" ")


def early() -> str:
    try:
        return "from try"
    except ValueError:
        return "from except"
    else:
        return "from else"
    finally:
        print("finally", end=" ")


def swallow() -> str:
    try:
        raise ValueError("lost")
    finally:
        return "from finally"


print("->", normal(fail=False))
print("->", normal(fail=True))
print("->", early())
print("->", swallow())
```

```text
try else finally -> from else
try except finally -> from except
finally -> from try
-> from finally
```

In `early`, the return value is computed first, then `finally` runs, then the value is returned. In `swallow` the `ValueError` disappears without a trace. That is why `return` in `finally` is considered a bug, and since Python 3.14 the compiler prints a `SyntaxWarning` for it (PEP 765).

</details>

---

## 4. Self-assessment rubric

After each problem, score yourself:

| | 1 pt each |
|---|---|
| ☐ | Restated the problem and asked at least one clarifying question **before** coding |
| ☐ | Stated approach and complexity before typing |
| ☐ | Narrated continuously — no silent gaps over 15 seconds |
| ☐ | Wrote working code within the time limit |
| ☐ | Tested edge cases **unprompted** |
| ☐ | Offered a trade-off or alternative afterwards |

**6/6 is the target.** Note that only *one* of those six points is "wrote working code." That ratio is deliberate: a senior round looks at how you clarify, decide and verify, and at whether others could work with you.

Record yourself for at least two drills. You can't judge silent gaps from memory. Play the recording and look at a clock: each pause longer than 15 seconds costs the third point. Write the score with the date next to each drill, and repeat those below 5.

---

## 5. Common self-inflicted wounds

- **Jumping straight to code.** Signals junior. Two questions first, even if you know the problem.
- **Silence while thinking.** The interviewer can't grade what they can't hear. Use the sentences in §1.3.
- **Not testing.** Say "let me trace through with 'racecar'" and do it, line by line, with the values of the variables.
- **Over-engineering.** Don't add an abstract base class to a palindrome checker.
- **Under-engineering.** Do add type hints and a docstring — it costs 10 seconds.
- **Refusing hints.** If they nudge you, take it graciously: "Good point, that would break for an empty list. Let me fix it." Stubbornness is scored badly.
- **Not saying "I don't know."** "I'd have to check the exact signature, but the approach would be…" is a perfectly strong answer.

---

# ➡️ Next: `07_iterators_generators_context.md` and `08_profiling_performance.md`, then the practice day (`practice/U02_python.md`) and `exams/EXAM_week2.md`
