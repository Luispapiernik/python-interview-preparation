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

**The sequence, every time:**

1. **Restate the problem.** "So I need a function that returns True if the string is a palindrome, considering only alphanumeric characters and ignoring case. Is that right?"
2. **Ask about edge cases before writing.** Empty string? Unicode? Very long input? What's the expected return type on invalid input? **This is the single highest-value habit** — it's the difference between a coder and an engineer.
3. **State your approach and its complexity out loud** before typing. "I'll use two pointers, O(n) time, O(1) space. The alternative is normalise-then-reverse, which is also O(n) time but O(n) space."
4. **Write it.** Narrate as you go, but don't narrate every character.
5. **Test it yourself** with the edge cases you named. Don't wait to be asked.
6. **Then discuss improvements.** "In production I'd add type hints and a docstring. If this were called in a hot loop I'd consider…"

**Silence is the enemy.** A candidate who says "hmm, let me think about the empty-string case" is being evaluated well. A candidate who goes quiet for 90 seconds is not.

---

## 2. Valid palindrome — the one they gave you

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
```

**Talking points that raise your score:**

- **`casefold()` over `lower()`.** `casefold` is designed for caseless *matching* and handles cases `lower` misses — German `ß` casefolds to `ss`. Nobody expects this and it signals real care about text.
- **Why two pointers over `s == s[::-1]`:** the slice version is O(n) space and allocates a full copy. Both are O(n) time. For an interview, mention both and justify your pick.
- **`isalnum()` is Unicode-aware** — it returns True for `'á'` and `'٣'`. Ask whether that's the desired behaviour; ASCII-only would need a different check.
- **Edge cases:** `""` → True. `"a"` → True. `".,"` → True (no alnum characters at all). Say these out loud and test them.

```python
assert is_palindrome("A man, a plan, a canal: Panama")
assert is_palindrome("") and is_palindrome("a") and is_palindrome(".,")
assert not is_palindrome("race a car")
```

---

## 3. The drill set

**Rules: 15 minutes each, out loud, no autocomplete, no search.** Do the four you were given first, then the extensions.

### Tier 1 — the ones you were asked

1. **Decorator** — write `@retry(times=3, backoff=2)` with `functools.wraps`. Then make it work with *and* without parentheses.
2. **Exceptions** — build a payment domain hierarchy; demonstrate `raise ... from e`, a `finally` cleanup, and `else`. Explain `__cause__` vs `__context__`.
3. **MRO** — given a diamond, predict `__mro__` by hand, then verify. Explain why `A.__init__` runs once.
4. **Palindrome** — as above, both approaches, complexity stated.

### Tier 2 — high-probability follow-ups for a senior round

5. **Context manager, two ways** — as a class with `__enter__`/`__exit__`, and with `@contextlib.contextmanager`. Explain what returning `True` from `__exit__` does *(it suppresses the exception — a classic gotcha)*.
6. **LRU cache from scratch** — dict + doubly-linked list, O(1) get and put. Then mention `OrderedDict.move_to_end` as the shortcut and `functools.lru_cache` as the real answer.
7. **Flatten a nested list** — recursive and iterative. Discuss recursion depth limits.
8. **Custom iterator + generator** — implement `__iter__`/`__next__`, then the generator equivalent in three lines. Explain why the generator is better.
9. **Rate limiter** — token bucket or sliding window. Bridges into the system design conversation.
10. **Merge overlapping intervals** — sort by start, merge. Classic, and it comes up constantly.
11. **`group_by` / word frequency** — `collections.defaultdict` and `Counter`. Know `Counter.most_common`.
12. **Thread-safe singleton** — double-checked locking, then explain why a module-level instance or `functools.cache` is more Pythonic.
13. **Async fetch with bounded concurrency** — `Semaphore` + `TaskGroup`. Directly relevant given their AsyncIO focus.
14. **Binary search** — must be bug-free on the first try. Know `bisect`.
15. **Producer/consumer** — with `queue.Queue`, and with `asyncio.Queue`. Explain the sentinel-value shutdown pattern.

### Tier 3 — Python-specific "do you really know this" questions

16. What does this print, and why?

```python
def f(x, acc=[]):
    acc.append(x); return acc
print(f(1), f(2), f(3))
```

17. Why does this print `[2, 2, 2]`?

```python
fns = [lambda: i for i in range(3)]
print([f() for f in fns])
```

*(Late binding. Fix: `lambda i=i: i`.)*

18. Difference between `list.sort()` and `sorted()`. Which is stable? *(Both — Timsort.)*
19. `a = [[0]*3]*3; a[0][0] = 1` — what happens and why?
20. What's the output order of `try/except/else/finally` with a `return` in each?

**Answers to Tier 3** — check yourself only after answering out loud:

- **16** prints `[1, 2, 3] [1, 2, 3] [1, 2, 3]`. The default list is created **once**, when `def` runs, and shared by every call; all three arguments are evaluated before `print` runs, and they're the same list object. Fix: `acc=None` then `acc = [] if acc is None else acc`.
- **17** late binding: each lambda looks up `i` when called, after the loop ended with `i == 2` (Day 10, §0).
- **18** `list.sort()` sorts in place and returns `None`; `sorted()` returns a new list from any iterable. Both use Timsort and both are **stable** — equal keys keep their original order, which is what makes multi-key sorting by successive passes work.
- **19** `[[1, 0, 0], [1, 0, 0], [1, 0, 0]]` — `[[0]*3]*3` repeats the *reference* to one inner list three times. Fix: `[[0] * 3 for _ in range(3)]`.
- **20** If `try` returns, `else` is skipped (it only runs when `try` finishes without an exception **and** without leaving early); `finally` always runs, and a `return` in `finally` **overrides** whatever was being returned — or raised (Day 10). Without a `return` in `finally`, the `try`'s value is returned after `finally` executes.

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

**6/6 is the target.** Note that only *one* of those six points is "wrote working code." That ratio is deliberate, and it reflects how senior coding rounds are actually scored.

---

## 5. Common self-inflicted wounds

- **Jumping straight to code.** Signals junior.
- **Silence while thinking.** The interviewer can't grade what they can't hear.
- **Not testing.** Say "let me trace through with 'racecar'" and do it.
- **Over-engineering.** Don't add an abstract base class to a palindrome checker.
- **Under-engineering.** Do add type hints and a docstring — it costs 10 seconds.
- **Refusing hints.** If they nudge you, take it graciously. Stubbornness is scored badly.
- **Not saying "I don't know."** "I'd have to check the exact signature, but the approach would be…" is a perfectly strong answer.

---

# ➡️ Next: `07_iterators_generators_context.md` and `08_profiling_performance.md`, then the practice day (`practice/U02_python.md`) and `exams/EXAM_week2.md`
