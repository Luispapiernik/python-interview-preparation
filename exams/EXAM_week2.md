# Week 2 Checkpoint Exam — Python Core

**Time: 90 minutes. No notes. Answer Sections A–C out loud first, then write.**
**Total: 100 points.** Target ≥ 85 — this is your strongest area and should score highest.

---

## Section A — Concurrency (35 pts) ⚠️ *the flagged weakness*

**A1. (10 pts)** Explain the GIL. Structure your answer as: what it is, why it exists, what it means practically. Then state what changed in Python 3.13 and 3.14.

**A2. (5 pts)** Name three circumstances under which the GIL is released.

**A3. (5 pts)** Does the GIL make `counter += 1` thread-safe? Justify your answer at the bytecode level.

**A4. (5 pts)** Threads vs processes vs asyncio — give the decision rule and one concrete scenario for each.

**A5. (5 pts)** What are the three multiprocessing start methods? Which is the default on Linux as of Python 3.14, what was it before, and why did it change?

**A6. (5 pts)** Why is `if __name__ == "__main__":` required with multiprocessing? What are the two costs of `Manager().dict()`?

---

## Section B — asyncio (25 pts)

**B1. (5 pts)** Coroutine vs Task vs Future. Why does `for u in urls: await fetch(u)` give no concurrency?

**B2. (8 pts)** **When would you create two event loops?** State the default rule, then give three legitimate scenarios and one anti-pattern, with reasoning.

**B3. (4 pts)** `gather` vs `TaskGroup` — what happens to sibling tasks when one raises? Which do you default to and why?

**B4. (4 pts)** You have a CPU-bound function inside a coroutine. Where do you offload it and why is a thread pool the wrong answer?

**B5. (4 pts)** Why must you re-raise `asyncio.CancelledError`? Why does it inherit from `BaseException` rather than `Exception`?

---

## Section C — Language mechanics (25 pts)

**C1. (6 pts)** Write a parameterised decorator with retry and exponential backoff, from memory. What does `functools.wraps` preserve and what breaks without it?

**C2. (5 pts)** `raise X from e` vs a bare `raise X` inside an except block — which dunder does each set, and when do you use each?

**C3. (8 pts)** Given `class A`, `class B(A)`, `class C(A)`, `class D(B, C)`: state `D.__mro__` and **show the C3 merge steps**. Then explain why `super()` in `B.method` calls `C`, not `A`.

**C4. (3 pts)** What silently defeats `__slots__`? What happens to `__hash__` when you define `__eq__`?

**C5. (3 pts)** Full attribute lookup precedence, including data vs non-data descriptors.

---

## Section D — Internals & debugging (15 pts)

**D1. (5 pts)** Why does Python need both reference counting and a cycle collector? Why does the GC only track container types?

**D2. (5 pts)** Walk through how you'd debug a memory leak in a long-running Python service. Name the tools and what each tells you.

**D3. (5 pts)** Write down each output, then explain it:

```python
def f(x, acc=[]):
    acc.append(x)
    return acc

print(f(1), f(2))                       # ?
fns = [lambda: i for i in range(3)]
print([g() for g in fns])               # ?
m = [[0]*3]*3; m[0][0] = 1; print(m)    # ?
```

Then the trick one — **explain why these two disagree**:

```pycon
# In a .py file, run as a script:
a = 5000; b = 5000; print(a is b)       # ?
# Typed as separate lines in the REPL (the interactive prompt):
>>> a = 5000
>>> b = 5000
>>> a is b                              # ?
```

*(Hint: the small-int cache is only half the story. What else reuses objects?)*

---

## Section E — Live coding (do this under observation, or recorded)

Set a **15-minute timer per problem.** Narrate continuously.

**E1.** A decorator `retry` with the keyword settings `times` (all attempts, default 3) and `delay` (seconds, doubled after each failure). It must work as `@retry` and as `@retry(times=5, delay=0.2)`, retry only `ConnectionError` and `TimeoutError`, and raise the last error.

**E2.** Valid palindrome, two pointers: `is_palindrome(text: str) -> bool` ignores case and every character that is not a letter or digit. State complexity before coding. Test edge cases unprompted.

**E3.** A context manager that measures how long its block took, written both ways (class and `@contextmanager`). An exception in the block must reach the caller. Explain what returning `True` from `__exit__` does.

**E4.** `async def fetch_all(urls, fetch, limit=10)`: call the async function `fetch(url)` for 200 URLs, with at most 10 calls running at once, and return the results in input order. Use a fake `fetch` with `asyncio.sleep` to test it.

**Score each on the 6-point rubric from `week2_python/06_coding_drills.md` §4.** Target 6/6.

---

## Section F — Generators, context managers, profiling (Bonus, 10 pts)

**F1. (4 pts)** Iterable vs iterator — define both. A function receives `payments` and does `if not all(p.valid for p in payments): raise …` then `for p in payments: process(p)`. It works with a list and silently processes nothing with a generator. Explain, and fix it.

**F2. (3 pts)** Write a context manager with `@contextmanager` that commits a DB transaction on success and rolls back on exception. What happens if the body raises — where does the exception appear inside your generator? What would returning `True` from a class-based `__exit__` do?

**F3. (3 pts)** An endpoint got slow after a deploy. CPU is at 8 %. Where do you look first, and why not `cProfile`? If CPU had been at 100 % on one core, which tools would you use and in what order?

---

## Grading

| Range | Verdict |
|---|---|
| 90–100 | Python is a clear strength. Lean on it in the interview. |
| 85–89 | On target. Re-drill Section A misses only. |
| 70–84 | Redo Day 8 and Day 9. **Concurrency is the named weakness — it must be airtight.** |
| < 70 | Redo Week 2. |

**Hard rule:** any hesitation on A1 means redo Day 8's rehearsal block. The feedback word was *"struggled"* — fluency is the deliverable, not correctness.

Answers: `exams/EXAM_week2_ANSWERS.md` (model answer, reasoning, point-by-point marking and where to re-read; Section E has reference solutions).
