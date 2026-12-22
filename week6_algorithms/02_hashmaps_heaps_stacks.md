# Day 37 — Hash Maps, Sets, Heaps, Stacks & Queues

> **These four structures answer ~40% of all interview problems.** More importantly for you: they map directly onto Python stdlib (`dict`, `set`, `heapq`, `deque`, `Counter`), and *knowing the stdlib cold* is what distinguishes a senior Python answer from a generic one. You already know dict internals from `python_memory_management.md` — today weaponizes that.

---

## 1. Hash maps — the default answer

**When you hear:** "count", "have I seen this before", "group by", "find pairs", "O(1) lookup" → hash map.

**Two-sum, unsorted (the canonical warm-up — know it cold):**

```python
def two_sum(xs: list[int], target: int) -> tuple[int, int] | None:
    seen: dict[int, int] = {}          # value -> index
    for i, x in enumerate(xs):
        if target - x in seen:
            return seen[target - x], i
        seen[x] = i                    # store after checking: handles x == target - x
    return None
```

**The one-pass insight to narrate:** "I check for the complement *before* inserting, so an element can't pair with itself, and I get O(n) time / O(n) space instead of the sorted two-pointer's O(n log n) time / O(1) space. Which trade-off wins depends on whether the input is already sorted and whether I may mutate it — I'd ask."

**Group anagrams — the canonical-key idiom:**

```python
from collections import defaultdict
def group_anagrams(words: list[str]) -> list[list[str]]:
    groups = defaultdict(list)
    for w in words:
        groups["".join(sorted(w))].append(w)   # canonical form as key
    return list(groups.values())
```

Key insight: **when grouping, design the key.** Sorted string (O(k log k) per word), a 26-slot count tuple for O(k) keys (`tuple(counts)` where `counts[ord(c) - 97] += 1`), `(row, col)` tuples… Keys must be hashable — hence `tuple`, not `list`, and `frozenset`, not `set`.

**The internals questions that follow (from your own deep-dive notes):**

- dict is open-addressing with perturbation probing, resizes at 2/3 load; insertion order preserved since 3.7 (guaranteed) via a compact entries array + sparse index.
- **Collisions:** two keys whose hashes map to the same slot — the dict probes onward to the next candidate slot. With a good hash that's rare and lookups stay O(1) *on average*; if many keys collide (a bad `__hash__`, or crafted input) lookups degrade toward **O(n)**. That's why `str`/`bytes` hashing is randomised per process (`PYTHONHASHSEED`) — to stop attackers sending keys that all collide (hash-flooding DoS).
- **What makes a good `__hash__`?** Equal objects must hash equal; hash should spread bits. If you define `__eq__` without `__hash__`, the class becomes unhashable (`__hash__` set to None).
- **Why can't lists be keys?** Mutable → hash would change after insertion → lookup breaks.
- `Counter` extras: `most_common(k)` (heap under the hood for small k), arithmetic (`c1 - c2` drops non-positive counts), `total()` (3.10+).

---

## 2. Heaps — "top K", "K-way", "scheduling"

`heapq` is a **min-heap on a plain list**. `heap[0]` is the min; push/pop are O(log n); `heapify` is O(n).

| Need | Idiom |
|---|---|
| max-heap | push negated values, or invert the key |
| top-K largest | **min**-heap of size K (evict the smallest) — O(n log K) |
| priority + payload | push tuples `(priority, tiebreak, item)` |
| K-way merge | `heapq.merge(*iters)` — lazy, O(total log K) |
| tiny K, static data | `heapq.nlargest(k, xs, key=...)` — and *say* `sorted(xs)[:k]` is fine when n is small |

**Top-K frequent elements — two structures composed:**

```python
import heapq
from collections import Counter
def top_k_frequent(xs: list[int], k: int) -> list[int]:
    counts = Counter(xs)                                   # O(n)
    return [x for x, _ in heapq.nlargest(k, counts.items(), key=lambda kv: kv[1])]
```

**The size-K min-heap speech:** "For top-K largest out of n, I keep a min-heap of K elements. Each new element compares against the heap's minimum — the weakest of my current top K. Evict-and-push is O(log K), total O(n log K), space O(K). That beats full sorting (O(n log n)) precisely when K ≪ n, and it *streams* — I never need all n in memory. Same shape as 'top 10 queries in a 100 GB log'." ← this last sentence is the senior move: connect the toy to the system.

**The tuple-comparison trap:** `(priority, item)` breaks when priorities tie and items aren't comparable (e.g., dicts). Fix: `(priority, counter, item)` with an incrementing counter. This *will* come up if you build a task scheduler live.

**Meeting rooms II (min rooms to hold all intervals) — heap of end times:** sort by start; for each meeting, if the earliest-ending room is free (`heap[0] <= start`), reuse it (`heapreplace`), else push. Answer is final heap size. O(n log n).

---

## 3. Stacks — LIFO, matching, monotonic

**Python stack = `list`** (`append`/`pop`). Use `deque` only when you also need the other end.

**Valid parentheses — the gateway problem:**

```python
def valid(s: str) -> bool:
    pairs = {")": "(", "]": "[", "}": "{"}
    st: list[str] = []
    for ch in s:
        if ch in "([{":
            st.append(ch)
        elif not st or st.pop() != pairs[ch]:
            return False
    return not st
```

Narrate the two failure modes: closing with an empty stack, and leftovers at the end.

**Monotonic stack — the senior differentiator.** When you hear **"next greater element"**, "days until warmer", "largest rectangle in histogram" → maintain a stack whose elements are strictly decreasing; an incoming larger element *resolves* everything smaller on the stack:

```python
def daily_temperatures(temps: list[int]) -> list[int]:
    ans = [0] * len(temps)
    st: list[int] = []                     # indices; temps[st] strictly decreasing
    for i, t in enumerate(temps):
        while st and temps[st[-1]] < t:    # today answers those days
            j = st.pop()
            ans[j] = i - j
        st.append(i)
    return ans
```

**Why O(n) despite nested loops (the invariant speech):** each index is pushed once and popped at most once — the `while` loop's total work across the whole run is bounded by n. This "each element enters/leaves once" amortization argument is the same one as sliding window; noticing that pattern *out loud* scores points.

Where else stacks are the answer: undo/redo, DFS iteratively, expression evaluation (two stacks or postfix), `min-stack` (store `(value, running_min)` pairs), and — meta-answer — **Python's own call stack** (`RecursionError` at default limit ~1000; iterative rewrite or `sys.setrecursionlimit` with caution).

---

## 4. Queues & deques — BFS's engine

`collections.deque`: O(1) append/pop at **both** ends (doubly-linked blocks), vs list's O(n) `pop(0)`. This is the #1 Python-specific correctness-of-complexity trap in BFS solutions.

```python
from collections import deque
q = deque([start])
while q:
    node = q.popleft()          # O(1). list.pop(0) here silently makes BFS O(V²)
    ...
```

- **Fixed-size recent history:** `deque(maxlen=k)` — old items fall off the far end. One-liner for "moving average of last k".
- **Sliding-window maximum** — the monotonic *deque*: front holds the current max's index; pop smaller elements from the back before pushing, pop the front when it leaves the window. O(n). If you can derive this on a whiteboard you are done with stack/queue questions.
- `queue.Queue` is the **thread-safe** one with locking/blocking semantics — interview trap: it's for producer-consumer threading (you know it from Week 2), not for algorithms; `deque` is the algorithmic tool (its append/popleft are atomic/thread-safe too, but no blocking `get`).

---

## 5. Choosing the structure — the decision table

| Problem says | Structure | Why |
|---|---|---|
| "seen before?", "count", "group" | `dict` / `set` / `Counter` | O(1) lookup |
| "top K", "Kth largest", "closest K" | heap of size K | O(n log K), streams |
| "next greater/smaller" | monotonic stack | amortized O(n) |
| "matching/nesting/undo" | stack | LIFO mirrors nesting |
| "level by level", "shortest steps (unweighted)" | `deque` + BFS | FIFO = frontier order |
| "max/min of each window" | monotonic deque | O(n) |
| "K-way merge", "streams" | heap | O(log K) per element |
| "O(1) get+put with eviction" | dict + DLL (`OrderedDict`) | LRU — see Day 38 |

---

## 6. Self-check

1. One-pass two-sum: why must you insert *after* checking the complement?
2. Why are lists unhashable, and what happens to `__hash__` when you define `__eq__`?
3. Top-K largest of a 100 GB stream: structure, complexity, memory — and why not sort?
4. `heapq` is min-only. Two ways to get max-heap behavior?
5. The `(priority, item)` heap tuple crashes at runtime — when, and what's the fix?
6. Prove daily-temperatures is O(n) despite the nested while.
7. Why does `list.pop(0)` in BFS change the complexity class, and to what?
8. Design a min-stack: `push`, `pop`, `get_min` all O(1).
9. `queue.Queue` vs `collections.deque` — when is each the right answer?
10. Meeting rooms II: what does the heap hold, and what does `heap[0]` mean?

**Q: "When would you use a heap instead of sorting?"**
→ "When I only need the K best of n and K is small — O(n log K) beats O(n log n) and uses O(K) memory, which matters when the data streams and can't all fit in memory. Also for anything *online*: schedulers and priority queues where items arrive continuously, and K-way merging of sorted streams. If I need everything ordered once, and it fits in memory, I just sort — Timsort is extremely good, and simpler code wins."
