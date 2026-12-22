# Day 37 — Hash Maps, Sets, Heaps, Stacks & Queues

> **These four structures answer a large share of all interview problems.** More importantly for you: they map directly onto the Python standard library (`dict`, `set`, `heapq`, `deque`, `Counter`), and *knowing the stdlib cold* is what distinguishes a senior Python answer from a generic one. You already know how a dict works inside from `week2_python/05_internals_memory.md` §3.9 — today you use that knowledge.

**How to use this chapter.** Every section teaches one structure: the problem, how it works, a traced example, the cost, and then practice problems. Solve a problem on paper or in an editor first, then open the hints one at a time, then the solution. The code blocks build on each other (imports are written once), so keep one file open and add each block to it.

Each structure is fast at one thing. That one thing is what you must recognise in the problem text:

| Structure | Fast at | Slow at |
|---|---|---|
| hash map (`dict`, `set`) | "is this key there, and what belongs to it?" | anything about order: smallest, next larger, ranges |
| heap (`heapq`) | "what is the smallest one now?", while elements come and go | finding or removing any other element |
| stack (`list`) | "what came last?" | everything else |
| queue (`deque`) | "what came first?" | access in the middle |

---

## 1. Hash maps — the default answer

### 1.1 The problem and how to recognise it

A webhook handler receives event IDs and must ignore those it has already processed. With a list, every check compares against all earlier IDs: O(n). After n events the checks have cost O(n²) together. A set answers the same question with one jump.

**When you hear** "count", "have I seen this before", "group by", "find pairs", or "O(1) lookup" → hash map. The general trade is **memory for time**: you store what you have seen, so that you never search for it again.

### 1.2 How it works, in one minute

A **hash function** turns a key into a number. The table uses the last bits of the number as a **slot**, a position in an array. To store a key, compute its slot and write there. To look it up, compute the slot again and read there. The size of the table does not matter, so the cost is O(1).

Two different keys can get the same slot: a **collision**. Python then tries another slot, determined by a fixed formula, until it finds the key or an empty slot. This is called *open addressing*. To keep collisions rare, the table grows when it is about two thirds full. In numbers: a failed search in 100,000 integers took 0.4 ms in a list and 0.00003 ms in a set, measured on one machine.

So lookup, insert and delete are **O(1) on average**. If very many keys collide, the search visits them one after another, and an operation costs **O(n)**.

A **set** is a hash table with keys and no values.

### 1.3 Two-sum: the canonical warm-up

*Problem.* Given a list of integers and a target, return the indices of two different elements that add up to the target, or `None`. The list is not sorted. `xs = [8, 3, 5, 5], target = 10` → `(2, 3)`.

The brute force compares all pairs, O(n²). For each element `x`, the inner loop searches for one exact value, `target - x`, the *complement*. Searching for an exact value is what a hash map is for.

```python
def two_sum(xs: list[int], target: int) -> tuple[int, int] | None:
    seen: dict[int, int] = {}            # value -> index
    for i, x in enumerate(xs):
        if target - x in seen:
            return seen[target - x], i
        seen[x] = i                      # store after checking: handles x == target - x
    return None


print(two_sum([8, 3, 5, 5], 10))
```

```text
(2, 3)
```

| i | x | complement | in `seen`? | `seen` afterwards |
|---|---|---|---|---|
| 0 | 8 | 2 | no | {8: 0} |
| 1 | 3 | 7 | no | {8: 0, 3: 1} |
| 2 | 5 | 5 | **no** | {8: 0, 3: 1, 5: 2} |
| 3 | 5 | 5 | yes, index 2 | return (2, 3) |

**Invariant:** before step i, `seen` contains exactly the elements left of i. Every pair has a right element, and when we reach it, the left one is already stored. So one pass is enough. In row 2, storing *before* checking would find the 5 itself and return (2, 2).

O(n) time, O(n) space.

**The one-pass insight to narrate:** "I check for the complement *before* inserting, so an element can't pair with itself, and I get O(n) time / O(n) space instead of the sorted two-pointer's O(n log n) time / O(1) space. Which trade-off wins depends on whether the input is already sorted and whether I may mutate it — I'd ask." (If the input is already sorted, two pointers need only O(n) time. If you sort, you also lose the original indices, and Python's sort may itself use O(n) temporary memory.)

### 1.4 Grouping: design the key

*Problem.* Group words that are anagrams of each other. `["listen", "silent", "rat", "tar", "a"]` → `[["listen", "silent"], ["rat", "tar"], ["a"]]`.

Comparing each word with every group is slow. Instead, find something that is **equal for all members of a group and different between groups**, a *canonical form*, and use it as the dict key. For anagrams, the sorted letters are such a form.

```python
from collections import defaultdict


def group_anagrams(words: list[str]) -> list[list[str]]:
    groups: defaultdict[str, list[str]] = defaultdict(list)
    for w in words:
        groups["".join(sorted(w))].append(w)      # canonical form as key
    return list(groups.values())


print(group_anagrams(["listen", "silent", "rat", "tar", "a"]))
```

```text
[['listen', 'silent'], ['rat', 'tar'], ['a']]
```

`defaultdict(list)` creates an empty list when a key is used for the first time. For n words of length k: O(n · k log k) time. If the words contain only a–z, a tuple of 26 counts is a key you can build in O(k): `counts[ord(c) - 97] += 1` for each letter (`ord` gives the character's number, and `ord("a")` is 97), then `tuple(counts)`.

Key insight: **when grouping, design the key.** For transactions it could be `(merchant_id, currency, day)`. Keys must be hashable — hence `tuple`, not `list`, and `frozenset`, not `set`.

### 1.5 The internals questions that follow

- **How does `dict` keep insertion order?** The entries sit in an ordinary array in the order of insertion. The hash table itself holds only positions in that array. The order is guaranteed since Python 3.7. A `set` does not have this array and keeps no order.
- **Why can't lists be keys?** The hash decides the slot. If a list changed after insertion, its hash would change too, and the lookup would search in the wrong slot. So mutable built-ins have no hash: `hash([])` raises `TypeError`. A tuple is hashable only if all its elements are.
- **What makes a good `__hash__`?** Equal objects must have equal hashes, or a lookup misses. Different objects should mostly have different hashes, or lookups become slow. The usual way is to hash a tuple of the fields that `__eq__` compares. If you define `__eq__` without `__hash__`, Python sets `__hash__` to `None` and the objects can't be keys. `@dataclass(frozen=True)` writes both methods for you and forbids changing the fields later.
- **What is hash flooding?** An attacker sends many JSON keys that all collide, and the server spends its time in O(n) operations. This is a denial-of-service attack. Python therefore mixes a random value into the hash of every `str` and `bytes`, new for each process, so the attacker can't prepare such keys. The environment variable `PYTHONHASHSEED` fixes the value, for repeatable tests. Integers are not randomised: `hash(42)` is 42.

You can see the effect of a bad hash. Here all keys collide:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class GoodKey:
    account: int


class BadKey:
    comparisons = 0

    def __init__(self, account: int) -> None:
        self.account = account

    def __hash__(self) -> int:
        return 1                         # legal, but every key gets the same slot

    def __eq__(self, other: object) -> bool:
        BadKey.comparisons += 1
        return isinstance(other, BadKey) and self.account == other.account


print(len({GoodKey(7), GoodKey(7), GoodKey(8)}))
for n in (1000, 2000):
    BadKey.comparisons = 0
    table = {BadKey(i): i for i in range(n)}
    print(n, "inserts:", BadKey.comparisons, "comparisons")
```

```text
2
1000 inserts: 499500 comparisons
2000 inserts: 1999000 comparisons
```

Twice the keys, four times the comparisons: n(n−1)/2, so O(n²) in total.

**`Counter` extras:** `Counter(xs)` counts in one pass. `most_common(k)` returns the k most frequent pairs and uses a heap for it. `c1 - c2` subtracts and drops counts of zero or less. `c.total()` (3.10+) is the sum of all counts. A missing key counts as 0 and raises no error.

### 1.6 Problem 1-A: Longest run of consecutive numbers

Given an unsorted list of invoice numbers, return the length of the longest run of consecutive numbers. The order in the list does not matter. `[100, 4, 200, 1, 3, 2]` → 4 (1, 2, 3, 4). `[]` → 0. Aim for O(n), so no sorting.

<details markdown="1">
<summary><strong>Hints</strong> (read one, then try again)</summary>

**Hint 1.** Put all numbers into a set. For a number x, you can count upwards: is x + 1 there, x + 2, …?

**Hint 2.** Counting upwards from *every* number is O(n²) for one long run. From which numbers is it useful to start?

**Hint 3.** Only from the first number of a run: x where x − 1 is not in the set.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def longest_run(xs: list[int]) -> int:
    numbers = set(xs)
    best = 0
    for x in numbers:                    # the set, so duplicates are visited once
        if x - 1 in numbers:
            continue                     # not the start of a run
        end = x
        while end + 1 in numbers:
            end += 1
        best = max(best, end - x + 1)
    return best


print(longest_run([100, 4, 200, 1, 3, 2]), longest_run([]), longest_run([5, 5]))
```

```text
4 0 1
```

There is a loop in a loop, but the inner one runs only from the start of a run, so it visits each number once in total: O(n) average time, O(n) space. Iterating over `xs` instead of `numbers` is a hidden bug: with n/2 copies of the run's first number, the same run is counted n/2 times, and the time becomes O(n²).

</details>

### 1.7 The section in one minute

A hash map goes from the key to its slot in one step: O(1) average, O(n) if many keys collide. It spends memory to remove an inner search loop. Two-sum: look for `target - x` among the earlier elements, then store x. Grouping: choose a hashable canonical key. Keys must not change, equal keys must have equal hashes, and defining `__eq__` alone makes a class unhashable. `str` hashes are randomised per process against hash flooding.

---

## 2. Heaps — "top K", "K-way", "scheduling"

### 2.1 The problem and how to recognise it

A scheduler holds jobs with a due time. It must always take the job that is due first, while new jobs arrive. A sorted list gives the first job at once, but every insertion moves elements, O(n). An unsorted list takes insertions in O(1), but finding the smallest is O(n).

A **heap** does both in O(log n). It keeps the elements only *partly* ordered: enough to know the smallest, and no more.

**When you hear** "top K", "Kth largest", "closest K", "merge K sorted …", "always process the most urgent", or "minimum number of rooms/workers" → heap. "Priority queue" is the name for the behaviour (take out by priority), and a heap is the usual way to build one.

### 2.2 How it works

A **min-heap** is a binary tree with two rules:

- **Order:** every parent is less than or equal to its children. So the root is the minimum. Between two children of the same parent there is no order.
- **Shape:** all levels are full, except the last, which is filled from the left. So the height is about log₂ n.

Because of the shape rule, no node objects are needed. The tree is stored level by level in a plain list, and positions are calculated: the children of index `i` are at `2i + 1` and `2i + 2`, its parent is at `(i - 1) // 2`.

```text
        1            index   0  1  2  3
      /   \          value   1  3  8  5
     3     8
    /                children of index 1: 2*1+1 = 3 (value 5)
   5
```

**Push:** append the new element at the end, then swap it with its parent as long as it is smaller. Pushing 5, 3, 8, 1 one after another:

```text
push 5: [5]
push 3: [5, 3]        3 < 5, swap      -> [3, 5]
push 8: [3, 5, 8]     8 >= 3, stay
push 1: [3, 5, 8, 1]  1 < 5, swap      -> [3, 1, 8, 5]
                      1 < 3, swap      -> [1, 3, 8, 5]
```

**Pop:** the root is the answer. Move the *last* element to the root, then swap it with its smaller child until both children are bigger. From `[1, 3, 8, 5]`: take 1, put 5 at the root, `[5, 3, 8]`, swap with 3, `[3, 5, 8]`.

An element moves at most from the last level to the root or back, so both operations are **O(log n)**. Reading the minimum, `heap[0]`, is O(1). The list is **not sorted**: `[1, 3, 8, 5]` is a valid heap.

**`heapify`** turns any list into a heap in **O(n)**, less than the O(n log n) of n pushes. It works from the bottom up and lets each element sink. Half of the elements are on the last level and don't move. A quarter can sink one level, an eighth two levels. The sum n/4 · 1 + n/8 · 2 + n/16 · 3 + … is at most n.

### 2.3 `heapq`

`heapq` is a set of functions that work on a plain list.

```python
import heapq

jobs = [5, 3, 8, 1]
heapq.heapify(jobs)                      # in place, returns None
print(jobs[0])                           # peek: the smallest
heapq.heappush(jobs, 2)
print(heapq.heappop(jobs), heapq.heappop(jobs), jobs[0])
print(heapq.heapreplace(jobs, 10))       # pop the smallest, then push 10
print(heapq.heappushpop(jobs, 0))        # push 0, then pop the smallest
```

```text
1
1 2 3
3
0
```

| Need | Idiom |
|---|---|
| max-heap | Python 3.14+: `heapify_max`, `heappush_max`, `heappop_max`, `heapreplace_max`. Before: push negated values and negate again after the pop |
| top-K largest | **min**-heap of size K (evict the smallest) — O(n log K) |
| priority + payload | push tuples `(priority, tiebreak, item)` |
| K-way merge | `heapq.merge(*iters)` — lazy, O(total log K) |
| tiny K, static data | `heapq.nlargest(k, xs, key=...)` — and *say* `sorted(xs, reverse=True)[:k]` is fine when n is small |

⚠️ Two mistakes: changing the list yourself (`jobs.append(…)`, `jobs[0] = …`) breaks the order rule without an error, and calling `heappop` on a list that was never heapified gives wrong results.

### 2.4 Top K

*Problem.* Return the k largest of n numbers, where n is large or the numbers arrive one by one.

Keep the best k seen so far. A new number matters only if it is better than the **worst** of these k. So you need quick access to the worst, the smallest, of your group. That is why a *min*-heap finds the *largest* elements.

```python
from collections.abc import Iterable


def top_k(stream: Iterable[int], k: int) -> list[int]:
    if k <= 0:
        return []
    heap: list[int] = []                 # the k largest so far; heap[0] is the weakest
    for x in stream:
        if len(heap) < k:
            heapq.heappush(heap, x)
        elif x > heap[0]:
            heapq.heapreplace(heap, x)   # throw out the weakest, take x in
    return sorted(heap, reverse=True)


print(top_k([5, 1, 9, 3, 7, 8], 3))
```

```text
[9, 8, 7]
```

| x | action | the group (sorted for reading) |
|---|---|---|
| 5, 1, 9 | fill up | 1 5 9 |
| 3 | 3 > 1: replace 1 | 3 5 9 |
| 7 | 7 > 3: replace 3 | 5 7 9 |
| 8 | 8 > 5: replace 5 | 7 8 9 |

O(n log k) time, O(k) space.

**The size-K min-heap speech:** "For top-K largest out of n, I keep a min-heap of K elements. Each new element compares against the heap's minimum — the weakest of my current top K. Evict-and-push is O(log K), total O(n log K), space O(K). That beats full sorting (O(n log n)) precisely when K ≪ n, and it *streams* — I never need all n in memory. Same shape as 'top 10 queries in a 100 GB log'." ← this last sentence is the senior move: connect the toy to the system. (For the most *frequent* queries you must count first. The counter needs memory for every different query. If that is too much, split the log by a hash of the query into files, and count each file separately: equal queries are always in the same file.)

In one measurement with a million random numbers and k = 100, `heapq.nlargest` took 15 ms and sorting took 144 ms. For k = 100,000 the heap needed 325 ms and lost. K must be small.

**Top-K frequent elements — two structures composed.** *Problem:* return the k values that occur most often. `[1, 1, 1, 2, 2, 3], k = 2` → `[1, 2]`.

```python
from collections import Counter


def top_k_frequent(xs: list[int], k: int) -> list[int]:
    counts = Counter(xs)                                   # O(n)
    return [x for x, _ in heapq.nlargest(k, counts.items(), key=lambda kv: kv[1])]


print(top_k_frequent([1, 1, 1, 2, 2, 3], 2))
```

```text
[1, 2]
```

`counts.items()` gives `(value, count)` pairs, and the key selects the count. O(n + m log k) for m different values. `counts.most_common(k)` does the same. An O(n) alternative is a *bucket* list, where `buckets[c]` holds the values that occur c times. No count is larger than n, so read the buckets from the end.

### 2.5 The tuple-comparison trap

Python compares tuples from left to right and looks at the second element only if the first ones are equal. With `(priority, item)` this works until two priorities are equal and the items can't be compared:

```python
from itertools import count

queue: list[tuple[int, dict[str, str]]] = []
heapq.heappush(queue, (1, {"job": "payout"}))
try:
    heapq.heappush(queue, (1, {"job": "refund"}))
except TypeError as error:
    print("TypeError:", error)

ticket = count()                         # 0, 1, 2, ...
safe: list[tuple[int, int, dict[str, str]]] = []
for priority, name in [(1, "payout"), (1, "refund"), (0, "alert")]:
    heapq.heappush(safe, (priority, next(ticket), {"job": name}))
print([heapq.heappop(safe)[2]["job"] for _ in range(3)])
```

```text
TypeError: '<' not supported between instances of 'dict' and 'dict'
['alert', 'payout', 'refund']
```

The fix is a counter in the second place. It is never equal, so the comparison never reaches the item. It also makes the queue fair: equal priorities come out in the order of arrival. This *will* come up if you build a task scheduler live. It is a nasty production bug as well, because it appears only when two priorities happen to be equal.

### 2.6 Problems

#### Problem 2-A: Kth largest in a stream

Write a class with a fixed k and a method `add(value)` that adds a value and returns the kth largest of all values so far, or `None` while there are fewer than k. With k = 2, adding 4, 6, 5, 9 returns `None`, 4, 5, 6.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Can a value that is smaller than k others ever become the kth largest again?

**Hint 2.** Keep a min-heap with the k largest. Where is the kth largest in it?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class KthLargest:
    def __init__(self, k: int) -> None:
        if k < 1:
            raise ValueError("k must be at least 1")
        self._k = k
        self._heap: list[int] = []

    def add(self, value: int) -> int | None:
        if len(self._heap) < self._k:
            heapq.heappush(self._heap, value)
        else:
            heapq.heappushpop(self._heap, value)      # drops the smallest of k + 1
        return self._heap[0] if len(self._heap) == self._k else None


tracker = KthLargest(2)
print([tracker.add(v) for v in (4, 6, 5, 9)])
```

```text
[None, 4, 5, 6]
```

Values only arrive and never leave, so a value with k larger ones is out for ever. The kth largest is the smallest of the k largest: `heap[0]`. O(log k) per `add`, O(k) space.

</details>

#### Problem 2-B: Merge K sorted lists

Given K sorted lists, for example log files sorted by time, return one sorted list. `[[1, 4, 7], [2, 5], [], [3]]` → `[1, 2, 3, 4, 5, 7]`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Which elements can be the next smallest? Only the first unread one of each list: at most K candidates.

**Hint 2.** You need the smallest of K changing candidates again and again.

**Hint 3.** When you take a candidate, you must know from which list it came. What must be in the tuple?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def merge_k(lists: list[list[int]]) -> list[int]:
    heap = [(xs[0], i, 0) for i, xs in enumerate(lists) if xs]   # (value, list, position)
    heapq.heapify(heap)
    out: list[int] = []
    while heap:
        value, i, pos = heap[0]
        out.append(value)
        if pos + 1 < len(lists[i]):
            heapq.heapreplace(heap, (lists[i][pos + 1], i, pos + 1))
        else:
            heapq.heappop(heap)                                  # this list is finished
    return out


print(merge_k([[1, 4, 7], [2, 5], [], [3]]))
```

```text
[1, 2, 3, 4, 5, 7]
```

Invariant: the heap holds the first unread element of every unfinished list, so its root is the smallest unread element of all. With N elements in total: O(N log K) time, O(K) extra space. Putting everything together and sorting is O(N log N).

The list number `i` is also the tie-break. If the values were objects that can't be compared, equal keys would be decided by `i` and never reach the object. `heapq.merge(*lists)` does the same lazily: it returns an iterator and reads each input only as far as needed, so the inputs can be files bigger than memory.

</details>

#### Problem 2-C: Meeting rooms (often listed as "Meeting rooms II")

Given meetings as `(start, end)`, return the smallest number of rooms so that no two meetings overlap in one room. A room is free again exactly at the end time. `[(9, 12), (10, 11), (11, 13)]` → 2. `[]` → 0.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Go through the meetings in order of start time, as a receptionist would.

**Hint 2.** For a new meeting there is one question: is any room free now? Which room should you ask first?

**Hint 3.** The one that becomes free first. Keep the end times in a min-heap.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def min_rooms(meetings: list[tuple[int, int]]) -> int:
    ends: list[int] = []                 # one end time per room in use
    for start, end in sorted(meetings):
        if ends and ends[0] <= start:
            heapq.heapreplace(ends, end) # reuse the room that is free first
        else:
            heapq.heappush(ends, end)    # all rooms are busy: open a new one
    return len(ends)


print(min_rooms([(9, 12), (10, 11), (11, 13)]), min_rooms([]))
```

```text
2 0
```

| Meeting | earliest end | action | heap |
|---|---|---|---|
| 9–12 | – | new room | [12] |
| 10–11 | 12 > 10 | new room | [11, 12] |
| 11–13 | 11 ≤ 11 | reuse | [12, 13] |

The heap never shrinks, so its final size is the largest number of rooms needed at one time. A new room is opened only when all others are busy at that moment, so fewer rooms are impossible. O(n log n) time, O(n) space. With `<` instead of `<=`, a room would not be free at the exact end time. Ask which rule applies.

</details>

### 2.7 The section in one minute

A heap is a complete binary tree in a list, where every parent is ≤ its children. The minimum is at index 0, push and pop are O(log n), `heapify` is O(n). For the K largest use a min-heap of size K: compare with the weakest, replace if better, O(n log K) time and O(K) memory, and it works on a stream. Merge K sorted inputs: heap of the K front elements. Meeting rooms: heap of end times. Put a counter into the tuple, `(priority, counter, item)`. `heapq` has real max-heap functions since 3.14; before that, negate.

---

## 3. Stacks — LIFO, matching, monotonic

### 3.1 The problem and how to recognise it

A parser reads `{"items": [1, 2` and then `]`. Which opening bracket does it close? Always the **most recent one that is still open**. Older ones must wait. A **stack** gives you exactly this: the last element put in is the first one out (LIFO, last in, first out).

**When you hear** "matching", "nested", "undo", "most recent", or "next greater/smaller element" → stack.

**Python stack = `list`**: `append` pushes, `pop()` takes the last, `st[-1]` looks at it. All are O(1) (`append` is amortized). Use `deque` only when you also need the other end. `pop()` and `st[-1]` on an empty list raise `IndexError`, so check `if st` first.

### 3.2 Matching: valid parentheses

*Problem.* A string contains only the characters `()[]{}`. Return `True` if every bracket is closed by the same type and in the right order. `"([]{})"` → `True`. `"([)]"` → `False`. `"(("` → `False`. `""` → `True`.

Counting the brackets is not enough: `"([)]"` has the right counts and the wrong order.

```python
def valid(s: str) -> bool:
    pairs = {")": "(", "]": "[", "}": "{"}
    st: list[str] = []                   # brackets that are still open
    for ch in s:
        if ch in "([{":
            st.append(ch)
        elif not st or st.pop() != pairs[ch]:
            return False
    return not st


print(valid("([]{})"), valid("([)]"), valid("(("), valid(")"), valid(""))
```

```text
True False False False True
```

For `"([)]"`:

| ch | stack before | action |
|---|---|---|
| `(` | empty | push |
| `[` | `(` | push |
| `)` | `( [` | pop gives `[`, but `)` needs `(` → `False` |

Besides the wrong type, narrate the two failure modes that people forget: closing with an empty stack, and leftovers at the end. The first is `not st`, the second is `return not st`. Forgetting the second is the most common bug: `"(("` would be valid. O(n) time, O(n) space.

### 3.3 Monotonic stack: the next greater element

*Problem.* For each day, how many days do you have to wait for a warmer temperature? 0 if there is none. `[70, 73, 71, 69, 74]` → `[1, 3, 2, 1, 0]`.

The brute force looks ahead from every day: O(n²). Turn it around. Go through the days once and keep a list of the days that are **still waiting** for an answer. When a warm day comes, it answers every waiting day that is colder. Which ones are these? From the first waiting day to the last, the temperature never goes up: if a later one were warmer than an earlier one, it would have answered the earlier one already. So the coldest is at the end, and we take days from the end until one is not colder.

A stack that is kept in order this way is called a **monotonic stack**.

```python
def daily_temperatures(temps: list[int]) -> list[int]:
    ans = [0] * len(temps)
    st: list[int] = []                   # indices of days still waiting; temps not increasing
    for i, t in enumerate(temps):
        while st and temps[st[-1]] < t:  # today answers those days
            j = st.pop()
            ans[j] = i - j
        st.append(i)
    return ans


print(daily_temperatures([70, 73, 71, 69, 74]))
```

```text
[1, 3, 2, 1, 0]
```

| i | temp | popped (answered) | stack afterwards, as index:temp |
|---|---|---|---|
| 0 | 70 | | 0:70 |
| 1 | 73 | day 0 → 1 | 1:73 |
| 2 | 71 | | 1:73, 2:71 |
| 3 | 69 | | 1:73, 2:71, 3:69 |
| 4 | 74 | day 3 → 1, day 2 → 2, day 1 → 3 | 4:74 |

The stack stores indices and not temperatures, because the answer is a distance. The temperature is available through the index.

**Why O(n) despite nested loops (the invariant speech):** each index is pushed once and popped at most once — the `while` loop's total work across the whole run is bounded by n. This "each element enters/leaves once" amortization argument is the same one as sliding window; noticing that pattern *out loud* scores points.

**Equal values:** with `<`, equal temperatures stay on the stack, because an equal day is not *warmer*. For "greater or equal", use `<=`. For "next *smaller*", turn the comparison around. For "*previous* greater", use `<=` in the `while`, so that equal values are popped too, and look at `st[-1]` after the `while` and before the push: that is the nearest greater element on the left. (With `<` it could be an equal one.)

### 3.4 Where else stacks are the answer

- **Undo/redo:** two stacks. Undo pops an action from the first and pushes it on the second. Redo goes back. A new action clears the second.
- **Expression evaluation:** Problem 3-C.
- **Depth-first search without recursion:** the nodes still to visit are on a stack (Day 38 §3, Day 39).
- **Python's own call stack.** Each call adds a frame, each return removes it. The default limit is about 1,000 nested calls, then `RecursionError`. For deeper data, rewrite the function with your own list as the stack. `sys.setrecursionlimit` raises the limit, but a stack of your own is limited only by memory.

### 3.5 Problems

#### Problem 3-A: Min-stack

Design a stack with `push(x)`, `pop()` and `get_min()`, the smallest element currently in the stack. All three in O(1). After pushing 5, 2, 7, the minimum is 2. After two pops it is 5.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** One variable `minimum` works for `push`. What happens when you pop the minimum?

**Hint 2.** The minimum of a stack depends only on the elements below and including the top. So it can be stored *with* each element.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class MinStack:
    def __init__(self) -> None:
        self._items: list[tuple[int, int]] = []       # (value, minimum up to here)

    def push(self, x: int) -> None:
        minimum = min(x, self._items[-1][1]) if self._items else x
        self._items.append((x, minimum))

    def pop(self) -> int:
        return self._items.pop()[0]                   # IndexError if empty, like list

    def get_min(self) -> int:
        return self._items[-1][1]


ms = MinStack()
for v in (5, 2, 7):
    ms.push(v)
first = ms.get_min()
ms.pop(), ms.pop()
print(first, ms.get_min())
```

```text
2 5
```

When an element is popped, its stored minimum disappears with it, and the top again has the right value. O(1) per operation, O(n) space.

</details>

#### Problem 3-B: Next greater element

For each element, return the first *larger value* to its right, or −1. `[2, 1, 2, 4, 3]` → `[4, 2, 4, -1, -1]`.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** It is §3.3. What do you store in the answer, a distance or a value?

**Hint 2.** What about the elements that are still on the stack at the end?

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def next_greater(xs: list[int]) -> list[int]:
    ans = [-1] * len(xs)                 # those never answered keep -1
    st: list[int] = []
    for i, x in enumerate(xs):
        while st and xs[st[-1]] < x:
            ans[st.pop()] = x
        st.append(i)
    return ans


print(next_greater([2, 1, 2, 4, 3]))
```

```text
[4, 2, 4, -1, -1]
```

O(n) time and space, by the same argument. Elements still on the stack have no larger element to their right, and the default −1 is right for them.

</details>

#### Problem 3-C: Evaluate a postfix expression

In postfix notation the operator comes after its two operands: `3 + 4 * 2` is written `3 4 2 * +`. Evaluate a list of tokens with `+ - * /` and integers. Division cuts off towards zero. `["3", "4", "2", "*", "+"]` → 11. `["7", "-2", "/"]` → −3.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** An operator applies to the two *most recent* values.

**Hint 2.** The first `pop` gives the *right* operand. This matters for `-` and `/`.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def eval_postfix(tokens: list[str]) -> int:
    st: list[int] = []
    for token in tokens:
        if token not in {"+", "-", "*", "/"}:
            st.append(int(token))
            continue
        right, left = st.pop(), st.pop()
        if token == "+":
            st.append(left + right)
        elif token == "-":
            st.append(left - right)
        elif token == "*":
            st.append(left * right)
        else:
            quotient = abs(left) // abs(right)        # // alone rounds down, not to zero
            st.append(quotient if (left < 0) == (right < 0) else -quotient)
    return st.pop()


print(eval_postfix(["3", "4", "2", "*", "+"]), eval_postfix(["7", "-2", "/"]))
```

```text
11 -3
```

In Python `7 // -2` is −4, because `//` rounds down. O(n) time and space. For the usual notation with brackets, use two stacks, one for values and one for operators: before you push an operator, first apply those on the stack with the same or higher priority. Mention it; it is rarely asked in full.

</details>

#### Problem 3-D: Largest rectangle in a histogram

Bars of width 1 stand side by side. Return the area of the largest rectangle that fits inside them. `[2, 1, 5, 6, 2, 3]` → 10 (height 5 over the bars 5 and 6). This is a hard one.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** The largest rectangle has the full height of some bar. So find, for each bar, how far a rectangle of its height can extend to both sides.

**Hint 2.** It stops at the nearest *smaller* bar on the left and on the right. Which structure finds the next smaller element?

**Hint 3.** Keep a stack of increasing heights. When a bar is popped, the current bar is its smaller one on the right, and the bar below it on the stack is its smaller one on the left.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
def largest_rectangle(heights: list[int]) -> int:
    best = 0
    st: list[int] = []                   # indices, heights increasing
    for i in range(len(heights) + 1):
        h = heights[i] if i < len(heights) else 0     # a final 0 empties the stack
        while st and heights[st[-1]] >= h:
            height = heights[st.pop()]
            left = st[-1] + 1 if st else 0            # first bar behind the smaller one
            best = max(best, height * (i - left))
        st.append(i)
    return best


print(largest_rectangle([2, 1, 5, 6, 2, 3]))
```

```text
10
```

At i = 4 (height 2) the stack holds the bars 1, 5, 6 at indices 1, 2, 3. Pop 6: from index 3 to 3, area 6. Pop 5: the smaller bar on the left is at index 1, so it reaches from 2 to 3, area 10. The bar of height 1 stays.

Each index is pushed and popped once: O(n) time, O(n) space, against O(n²) for extending every bar separately. The usual bugs are forgetting the final 0, so that bars left on the stack are never measured, and taking the width from the popped index instead of from the bar below it.

</details>

### 3.6 The section in one minute

A stack gives you the most recent open item in O(1): brackets, undo, nested calls. Valid parentheses fails in three ways: wrong type, closing with an empty stack, leftovers. A monotonic stack holds elements that wait for a larger (or smaller) one. A new element answers all it beats and is pushed. Each index enters once and leaves once, so O(n). Store indices, and decide whether equal values count.

---

## 4. Queues & deques — BFS's engine

### 4.1 The problem: the first in line

A **queue** serves in the order of arrival (FIFO, first in, first out). A `list` can do it with `append` and `pop(0)`, but `pop(0)` moves all other elements one place, O(n). `collections.deque` (say "deck", double-ended queue) is built for this: a doubly linked chain of blocks with 64 places each. Adding and removing at **both** ends is O(1). Access in the middle, `d[i]`, is O(n), so don't use it as a list.

Emptying a queue, measured on one machine:

| elements | `list.pop(0)` | `deque.popleft()` |
|---|---|---|
| 50,000 | 0.21 s | 0.001 s |
| 100,000 | 0.84 s | 0.003 s |
| 200,000 | 3.40 s | 0.006 s |

Twice the elements, four times the time: the list version is O(n²) in total.

### 4.2 BFS in one example

**Breadth-first search (BFS)** visits a graph in the order of distance from the start: first the start, then everything one step away, then two steps, and so on. A **graph** is a set of nodes and connections. The queue produces this order: neighbours of near nodes enter before neighbours of far ones, and leave first.

```python
from collections import deque


def steps_from(graph: dict[str, list[str]], start: str) -> dict[str, int]:
    steps = {start: 0}                   # also serves as "already seen"
    q = deque([start])
    while q:
        node = q.popleft()               # O(1). list.pop(0) here can make BFS O(V²)
        for neighbour in graph[node]:
            if neighbour not in steps:
                steps[neighbour] = steps[node] + 1
                q.append(neighbour)
    return steps


services = {"api": ["ledger", "auth"], "ledger": ["db"], "auth": ["db"], "db": []}
print(steps_from(services, "api"))
```

```text
{'api': 0, 'ledger': 1, 'auth': 1, 'db': 2}
```

With V nodes and E connections this is O(V + E): each node enters the queue once, each connection is looked at once. With `pop(0)`, each of the V removals can cost up to V moves, so the class changes to O(V² + E) with no visible error. This is the #1 Python-specific trap in BFS solutions. Day 39 (`week6_algorithms/04_graphs.md` §2) teaches BFS in full.

### 4.3 Sliding-window maximum: the monotonic deque

*Problem.* Return the maximum of every window of k consecutive elements. `[1, 3, -1, -3, 5, 3], k = 3` → `[3, 3, 5, 5]`.

A sum can be updated when an element leaves the window. A maximum can't: if the maximum leaves, what is the next largest? So keep *candidates*. When a new element enters, every smaller element before it is finished: it will leave the window earlier, and until then it is beaten. Drop these. What remains is decreasing from front to back, and **the front is the maximum**.

Elements are dropped at the back (beaten) and at the front (too old). Two ends → deque.

```python
def window_max(xs: list[int], k: int) -> list[int]:
    if k < 1:
        raise ValueError("k must be at least 1")
    dq: deque[int] = deque()             # indices; their values decrease from front to back
    out: list[int] = []
    for i, x in enumerate(xs):
        while dq and xs[dq[-1]] <= x:
            dq.pop()                     # beaten by x, which also stays longer
        dq.append(i)
        if dq[0] <= i - k:
            dq.popleft()                 # left the window
        if i >= k - 1:
            out.append(xs[dq[0]])
    return out


print(window_max([1, 3, -1, -3, 5, 3], 3))
```

```text
[3, 3, 5, 5]
```

| i | x | dropped at the back | dropped at the front | deque (values) | output |
|---|---|---|---|---|---|
| 0 | 1 | | | 1 | |
| 1 | 3 | 1 | | 3 | |
| 2 | −1 | | | 3 −1 | 3 |
| 3 | −3 | | | 3 −1 −3 | 3 |
| 4 | 5 | −3, −1, 3 | | 5 | 5 |
| 5 | 3 | | | 5 3 | 5 |

O(n) time, since each index enters and leaves once, and O(k) space. Computing `max` for each window is O(n · k). A heap gives O(n log n), if you leave old entries inside and throw them away only when they reach the top (*lazy removal*). Storing values instead of indices is the usual bug: then you can't tell when the front is too old. If you can derive this on a whiteboard, you are ready for stack and queue questions.

### 4.4 Two more facts

- **`deque(maxlen=k)`** keeps the last k elements: when it is full, an `append` drops one at the other end. Good for "the last 100 errors".
- **`queue.Queue` is a different tool.** It passes work between threads: `get()` waits until something is there, and `put()` waits if a maximum size is reached (Week 2). In an algorithm it only adds the cost of locking. A single `append` or `popleft` on a `deque` is thread-safe too, but a deque can't wait: `popleft` on an empty one raises `IndexError`.

### 4.5 Problem 4-A: Moving average

Write a class with a fixed window size k and a method `add(value)` that returns the average of the last k values, or of all values while there are fewer. O(1) per call. With k = 3, adding 3, 6, 9, 12 returns 3, 4.5, 6, 9.

<details markdown="1">
<summary><strong>Hints</strong></summary>

**Hint 1.** Adding up the window every time is O(k). What changes from one call to the next?

**Hint 2.** With `maxlen`, the oldest value disappears silently. Subtract it before that.

</details>

<details markdown="1">
<summary><strong>Solution</strong></summary>

```python
class MovingAverage:
    def __init__(self, k: int) -> None:
        if k < 1:
            raise ValueError("k must be at least 1")
        self._window: deque[float] = deque(maxlen=k)
        self._total = 0.0

    def add(self, value: float) -> float:
        if len(self._window) == self._window.maxlen:
            self._total -= self._window[0]            # about to be pushed out
        self._window.append(value)
        self._total += value
        return self._total / len(self._window)


average = MovingAverage(3)
print([average.add(v) for v in (3, 6, 9, 12)])
```

```text
[3.0, 4.5, 6.0, 9.0]
```

O(1) time per call, O(k) space. A good follow-up to mention yourself: with floats, small rounding errors add up in `_total` over millions of calls. Use integers (cents), or recompute the sum from time to time.

</details>

### 4.6 The section in one minute

`deque` for queues: O(1) at both ends, while `list.pop(0)` is O(n) and silently changes BFS from O(V + E) to O(V²). `deque(maxlen=k)` is a history of the last k. Window maximum: a deque of indices with decreasing values; drop beaten elements at the back and old ones at the front, and the front is the maximum, O(n). `queue.Queue` is for threads, not for algorithms.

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
| "O(1) get+put with eviction" | dict + doubly linked list (`OrderedDict`) | LRU — see Day 38 |

(*Frontier*: the nodes that BFS has discovered and not yet visited. *LRU*: least recently used, a cache that throws out the entry that was not used for the longest time.)

If no phrase fits, ask this: **which question does my brute force ask again and again?** The structure that answers this question fast is the one you need.

| The inner loop asks… | Structure |
|---|---|
| "is this exact value there?" | hash map |
| "which one is the smallest?", and the set changes | heap |
| "what is the most recent unfinished one?" | stack |
| "what is the first value ≥ x?", and the data does not change | sorted list + `bisect` (Day 36 §5) |

Many problems combine two. Top-K frequent is a map plus a heap. An LRU cache is a map plus a linked list. Say which structure answers which question.

---

## 6. Self-check

1. One-pass two-sum: why must you insert *after* checking the complement?
2. Why are lists unhashable, and what happens to `__hash__` when you define `__eq__`?
3. Top-K largest of a 100 GB stream: structure, complexity, memory — and why not sort?
4. `heapq` had only min-heap functions before Python 3.14. Two ways to get max-heap behavior?
5. The `(priority, item)` heap tuple crashes at runtime — when, and what's the fix?
6. Prove daily-temperatures is O(n) despite the nested while.
7. Why does `list.pop(0)` in BFS change the complexity class, and to what?
8. Design a min-stack: `push`, `pop`, `get_min` all O(1).
9. `queue.Queue` vs `collections.deque` — when is each the right answer?
10. Meeting rooms II: what does the heap hold, and what does `heap[0]` mean?
11. Why is `heapify` O(n) and not O(n log n)?
12. In sliding-window maximum, why may you drop a smaller element as soon as a larger one arrives?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** So that an element can't be paired with itself. With target 10 and x = 5, storing first would find the same 5. Checking first means `seen` holds only elements to the left. No pair is lost, because each pair is found when its right element is reached.

**2.** The hash decides the slot. If a list could be a key and then changed, its hash would change and the lookup would go to the wrong slot. When a class defines `__eq__` but not `__hash__`, Python sets `__hash__` to `None`, and its objects are unhashable. The default hash is based on identity and would not fit the new equality.

**3.** A min-heap with K elements. Compare each new element with `heap[0]`, the weakest of the current best, and replace it if the new one is larger. O(n log K) time, O(K) memory, one pass over the stream. Sorting needs all data at once (or an external sort: sort pieces that fit in memory, write them to disk, merge them) and O(n log n), and it orders 100 GB of which you need K elements.

**4.** Python 3.14 and later: `heappush_max`, `heappop_max` and the other `_max` functions. In any version: push `-x` and negate after the pop. For items that can't be negated, use a wrapper class with a reversed `__lt__`, the method behind `<`, which is the only comparison `heapq` uses.

**5.** When two priorities are equal, the tuples are compared on the second element, and items such as dicts don't support `<`: `TypeError`. Fix: `(priority, next(counter), item)`. The counter is unique, so the item is never compared, and equal priorities come out in order of arrival.

**6.** Each index is pushed exactly once. The `while` body pops one index each time, and an index that is not on the stack can't be popped. So the body runs at most n times during the whole run. n pushes and at most n pops: O(n).

**7.** `pop(0)` moves all remaining references by one place, O(length of the queue). The queue can hold up to V nodes and there are V removals, so up to O(V²) instead of O(V + E). `deque.popleft()` is O(1).

**8.** Store `(value, minimum so far)` for each element. `push` computes `min(x, minimum of the previous top)`, `pop` removes both together, `get_min` reads the top.

**9.** `queue.Queue` for passing work between threads: `get` waits for an item, `put` waits when the queue is full. `deque` for algorithms in one thread: no locking, O(1) at both ends.

**10.** The end times of the rooms in use, one entry per room. `heap[0]` is the earliest end time: the room that becomes free first. If it is not free at the start of the next meeting, no room is, and you need a new one.

**11.** `heapify` lets elements sink, starting from the bottom. Half of them are leaves and move 0 levels, a quarter move at most 1, an eighth at most 2. The sum n/4 + 2n/8 + 3n/16 + … is at most n. With n pushes, the many elements on the last level may each climb the full height.

**12.** The smaller element is older, so it leaves the window earlier. As long as it is in the window, the larger one is there too. So it can never be the maximum again.

</details>

---

## 7. Talking through a problem in the interview

### 7.1 Say which question each structure answers

The six steps from Day 36 (`week6_algorithms/01_complexity_arrays_strings.md` §9) stay the same: restate, ask, brute force, name the wasted work, code with the invariant, trace. For data-structure problems, step 4 has a fixed sentence: *"My inner loop keeps asking …, and a … answers that in …."*

### 7.2 A worked example

*"You get a stream of card transactions, each with a merchant and an amount. At any time I want the K merchants with the highest total volume."*

> **Restate.** "Two operations: add a transaction, and report the top K by total. A merchant's total grows over time."
>
> **Ask.** "How many merchants, how large is K, and how often is the report compared with new transactions? Can amounts be negative, for refunds? How should ties be ordered?" *(100,000 merchants, K = 10, one report per minute, thousands of transactions per second, refunds possible, ties by name.)*
>
> **Brute force.** "Store all transactions and add them up for each report. That gets slower every day."
>
> **Structure.** "Adding asks 'what is this merchant's total?': a dict, O(1). The report asks 'which K are the largest?': a heap of size K over the totals, O(m log K) for m merchants. That's 100,000 cheap steps once a minute, so I don't need to keep a heap up to date all the time."
>
> **The trap I avoid.** "A permanent heap of size K would be wrong here. The totals change, and with refunds a merchant that I threw out could come back."

```python
from collections import defaultdict


class TopMerchants:
    def __init__(self) -> None:
        self._totals: defaultdict[str, int] = defaultdict(int)     # merchant -> cents

    def add(self, merchant: str, cents: int) -> None:
        self._totals[merchant] += cents

    def top(self, k: int) -> list[tuple[str, int]]:
        # smallest by (-total, name) = highest total first, ties by name
        return heapq.nsmallest(k, self._totals.items(), key=lambda kv: (-kv[1], kv[0]))


board = TopMerchants()
for merchant, cents in [("kiosk", 500), ("bakery", 900), ("cinema", 900), ("kiosk", 300)]:
    board.add(merchant, cents)
print(board.top(2))
```

```text
[('bakery', 900), ('cinema', 900)]
```

> **Trace and edges.** "Bakery and cinema both have 900, bakery comes first by name, kiosk has 800. With K larger than the number of merchants, `nsmallest` returns all of them. With no data, an empty list."
>
> **Close.** "O(1) per transaction, O(m log K) per report, O(m) memory. If the totals don't fit on one machine, I split by merchant, take the top K of each part, and merge these lists. That is exact, because each merchant is in one part only."

### 7.3 The answer to have ready

**Q: "When would you use a heap instead of sorting?"**
→ "When I only need the K best of n and K is small — O(n log K) beats O(n log n) and uses O(K) memory, which matters when the data streams and can't all fit in memory. Also for anything *online*: schedulers and priority queues where items arrive continuously, and K-way merging of sorted streams. If I need everything ordered once, and it fits in memory, I just sort — Timsort is extremely good, and simpler code wins."
